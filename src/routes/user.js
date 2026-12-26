/**
 * @swagger
 * /api/user/me:
 *   get:
 *     summary: My profile
 *     tags: [User]
 *     responses:
 *       200:
 *         description: return user profile(id, email, name, image, role, level, exp)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 id:
 *                   type: string
 *                 email:
 *                   type: string
 *                 name:
 *                   type: string
 *                 profileImage:
 *                   type: string
 *                 role:
 *                   type: string
 *                 level:
 *                   type: number
 *       401:
 *         description: Invalid credentials
 * 
 * /api/user/wip:
 *   get:
 *     summary: My work in progress
 *     tags: [User]
 *     responses:
 *       200:
 *         description: return participating room (title, thumbnail, description, isPrivate, knitters)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 userRooms:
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
 *       401:
 *         description: Invalid credentials
 * 
 * /api/user/edit:
 *   patch:
 *     summary: Edit user profile
 *     tags: [User]
 *     responses:
 *       200:
 *         description: Successfully edit profile
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *       400:
 *         description: Fail to edit
 *       401:
 *         description: Invalid credentials
 */

const router = require('express').Router();
const { route } = require('../middlewares/http');
const auth = require('../middlewares/authMiddleware');
const { uploadHandler } = require('../../config/storage');
const rooms = require('../services/rooms');
const profile = require('../services/profile');

router.use(auth);
router.get('/me', route(async (req, res) => {
  res.json(await profile.read(req.user.userId));
}));
router.get('/wip', route(async (req, res) => {
  res.json({ userRooms: await rooms.list(req.user.userId) });
}));
router.patch('/edit', uploadHandler.single('profileImage'), route(async (req, res) => {
  const changed = await profile.edit(req.user.userId, req.body, req.file);
  res.json({ message: changed ? 'Profile updated successfully' : 'No changes detected' });
}));

module.exports = router;
