/**
 * @swagger
 * /api/auth/google:
 *   post:
 *     summary: User google login
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               code:
 *                 type: string
 *                 example: weAklDdf....
 *     responses:
 *       200:
 *         description: Login successful from google
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 accessToken:
 *                   type: string
 *                   example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 *       401:
 *         description: Invalid credentials
 * 
 * /api/auth/naver:
 *   post:
 *     summary: User naver login
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               code:
 *                 type: string
 *                 example: weAklDdf....
 *     responses:
 *       200:
 *         description: Login successful from naver
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 accessToken:
 *                   type: string
 *                   example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 *       401:
 *         description: Invalid credentials
 * 
 * /api/auth/refresh:
 *   post:
 *     summary: access token expired. Refresh
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               refreshToken:
 *                 type: string
 *                 example: weAklDdf....
 *     responses:
 *       200:
 *         description: refreshed access token
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 accessToken:
 *                   type: string
 *                   example: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
 *       401:
 *         description: Invalid credentials
 *       403: 
 *         description: Session expired. Please log in again
 * 
 * /api/auth/logout:
 *   post:
 *     summary: Logout
 *     tags: [Auth]
 *     requestBody:
 *       required: false
 *     responses:
 *       200:
 *         description: Cookie out, Logout complete
 *       400:
 *         description: Logout failed
 */

const express = require('express');
const router = express.Router();
const googleAuth = require('../services/googleAuth');
const naverAuth = require('../services/naverAuth');
const jwtService = require('../services/jwtService');

// Google 로그인 엔드포인트
// The deployed frontend uses JSON tokens and Bearer authentication.
function clearLegacyCookies(res) {
  for (const name of ['accessToken', 'refreshToken']) {
    res.clearCookie(name, { httpOnly: true, secure: true, sameSite: 'lax' });
  }
}
for (const [provider, login] of [['google', googleAuth.googleLogin], ['naver', naverAuth.naverLogin]]) {
  router.post('/' + provider, async (req, res) => {
    const { code, state } = req.body;
    if (typeof code !== 'string' || !code) return res.sendStatus(400);
    try {
      const tokens = await login(code, state);
      clearLegacyCookies(res);
      res.set('Cache-Control', 'no-store').json({ message: 'Login successful', ...tokens });
    } catch {
      res.status(400).json({ error: 'Login failed' });
    }
  });
}

router.post('/refresh', async (req, res) => {
  try {
    const accessToken = await jwtService.refresh(req.body.refreshToken);
    res.set('Cache-Control', 'no-store').json({ accessToken });
  } catch {
    res.status(403).json({ error: 'Session expired. Please log in again.' });
  }
});

router.post('/logout', async (req, res) => {
  clearLegacyCookies(res);
  try {
    const token = req.body.refreshToken || req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return res.sendStatus(401);
    const sid = await jwtService.revoke(token);
    req.app.locals.io?.in('session:' + sid).disconnectSockets(true);
    res.json({ message: 'Logout complete' });
  } catch {
    res.sendStatus(401);
  }
});
module.exports = router;
