const jwt = require('jsonwebtoken');
const { randomUUID } = require('node:crypto');
const redis = require('../../config/redis');
require('dotenv').config();

const accessTTL = 1800;
const refreshTTL = 7 * 86400;
const key = sid => 'knit:session:' + sid;
function sign({ userId, sid }, type, expiresIn) {
  return jwt.sign({ userId: String(userId), sid, type }, process.env.JWT_SECRET, { expiresIn, algorithm: 'HS256' });
}
async function generateTokens({ userId }) {
  const session = { userId, sid: randomUUID() };
  const accessToken = sign(session, 'access', accessTTL);
  const refreshToken = sign(session, 'refresh', refreshTTL);
  await redis.set(key(session.sid), String(userId), 'EX', refreshTTL);
  return { accessToken, refreshToken };
}
function decode(token) {
  const data = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  if (!data.sid || !data.userId) throw Error('Invalid session');
  return data;
}
async function verifyToken(token, type = 'access') {
  const data = decode(token);
  if (data.type !== type || await redis.get(key(data.sid)) !== data.userId) throw Error('Invalid session');
  return data;
}
async function refresh(token) {
  return sign(await verifyToken(token, 'refresh'), 'access', accessTTL);
}
async function revoke(token) {
  const { sid } = decode(token);
  await redis.del(key(sid));
  return sid;
}
module.exports = { generateTokens, verifyToken, refresh, revoke };
