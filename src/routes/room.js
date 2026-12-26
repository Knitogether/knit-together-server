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

const router = require('express').Router();
const { route } = require('../middlewares/http');
const auth = require('../middlewares/authMiddleware');
const { uploadHandler } = require('../../config/storage');
const rooms = require('../services/rooms');

router.get('/list', route(async (req, res) => {
  res.json({ roomInfo: await rooms.list() });
}));

router.post('/create', auth, uploadHandler.single('thumbnail'), route(async (req, res) => {
  const roomId = await rooms.create(req.user.userId, req.body, req.file);
  res.status(201).json({ roomId, message: 'Room created successfully.' });
}));

router.post('/verify/:roomId', auth, route(async (req, res) => {
  await rooms.verify(req.params.roomId, req.user.userId, req.body.password);
  res.json({ message: 'Password Verified.' });
}));

router.patch('/leave/:roomId', auth, route(async (req, res) => {
  const room = await rooms.leave(req.params.roomId, req.user.userId);
  if (!room) return res.sendStatus(204);
  res.json({ message: 'Left the room.' });
}));

module.exports = router;
