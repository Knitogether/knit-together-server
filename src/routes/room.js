/**
 * @swagger
 * /api/room/create:
 *   post:
 *     summary: Create knitting room
 *     tags: [Room]
 *     responses:
 *       201:
 *         description: return created room id
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 roomId:
 *                   type: string
 *       400:
 *         description: Fail 
 *       401:
 *         description: Invalid credentials
 * 
 * /api/room/list:
 *   get:
 *     summary: Load knitting room list
 *     tags: [Room]
 *     responses:
 *       200:
 *         description: return room list(id, title, thumbnail, description, isPrivate, knitters)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 rooms:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       _id:
 *                         type: string
 *                       title:
 *                         type: string
 *                       thumbnail:
 *                         type: string
 *                       description:
 *                         type: string
 *                       isPrivate:
 *                         type: boolean
 *                       knitters:
 *                         type: number
 *       400:
 *         description: Fail 
 * 
 * /api/room/verify/:roomId:
 *   post:
 *     summary: Join in the private room(verify password)
 *     tags: [Room]
 *     responses:
 *       200:
 *         description: Password verified.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *       400:
 *         description: Already in room or Invalid password
 *       401:
 *         description: Invalid credentials
 * 
 * /api/room/leave/:roomId:
 *   patch:
 *     summary: Leave room completely(delete from wip)
 *     tags: [Room]
 *     responses:
 *       200:
 *         description: Left the room.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *       204:
 *         description: Delete the room as last host left.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *       400:
 *         description: Fail to leave??no user??no room??
 *       401:
 *         description: Invalid credentials
 */

const express = require('express');
const router = express.Router();
const authMiddleware = require('../middlewares/authMiddleware');
const Room = require('../../models/Room');
const bcrypt = require('bcrypt');
const { uploadHandler, uploadToGCS } = require('../../config/storage');
const { redis } = require('../websocket/websocket');
const membership = require('../services/membership');

router.post('/create', authMiddleware, uploadHandler.single('thumbnail'), async (req, res) => {
  console.log('room/create');
  try {
    const { title, thumbnail, description, isPrivate, password } = req.body;
    
    const isPrivateBoolean = membership.privacy(isPrivate);
    if (isPrivateBoolean && (typeof password !== 'string' || !password.trim() || Buffer.byteLength(password) > 72)) {
      return res.status(400).json({ message: 'Invalid password' });
    }
    const hashedPassword = isPrivateBoolean
      ? await bcrypt.hash(password, 10)
      : null;

    let thumbnailUrl;
    if (req.file) thumbnailUrl = await uploadToGCS(req.file, 'thumbnail');
    else thumbnailUrl = thumbnail;

    const newRoom = await Room.create({
      title,
      thumbnail: thumbnailUrl,
      description,
      isPrivate: isPrivateBoolean,
      password: hashedPassword,
      createdBy: req.user.userId,
      participants: [{
        userId: req.user.userId,
        role: 'Host',
      }],
    });


    res.status(201).json({
      roomId: newRoom._id,
      message: 'Room created successfully.',
    });
  } catch (error) {
    console.error('Room create error: ' + error.message);
    res.status(400).json({ message: 'Failed to create room.' });
  }
});

router.get('/list', async (req, res) => {
  console.log('room/list');
  try {
    const rooms = await Room.find();
    const roomInfo = await Promise.all(
      rooms.map(async (room) => {
        return {
          id: room._id.toString(),
          title: room.title,
          thumbnail: room.thumbnail,
          description: room.description,
          isPrivate: room.isPrivate,
          knitters: await redis.llen(`room:${room._id.toString()}`), // 현재 소켓 연결 수
        };
      })
    );
    res.status(200).json({ roomInfo });

  } catch (error) {
    console.error('Room list error: ' + error.message);
    res.status(400).json({ message: 'Failed to load room list' });
  }
});

router.post('/verify/:roomId', authMiddleware, async (req, res) => {
  console.log('room/verify');
  try {
    const userId = req.user.userId;
    const { roomId } = req.params;
    const { existing } = await membership.withRoom(roomId, () =>
      membership.join(roomId, userId, req.body.password));
    if (existing) return res.status(400).json({ message: 'You are already in the room.' });
    res.status(200).json({
      message: 'Password Verified.',
    });
  } catch (error) {
    console.error('Room join error: ' + error.message);
    res.status(400).json({ message: 'Failed to join room' });
  }
});

router.patch('/leave/:roomId', authMiddleware, async (req, res) => {
  console.log('room/leave');
  try {
    const userId = req.user.userId;
    const { roomId } = req.params;
    const room = await membership.withRoom(roomId, () => membership.leave(roomId, userId));
    if (!room) return res.sendStatus(204);
    res.status(200).json({ message: 'Left the room.'});

  } catch (error) {
    console.error('Leave room error: ' + error.message);
    res.status(400).json({ message: 'Failed to leave room' });
  }
});

module.exports = router;