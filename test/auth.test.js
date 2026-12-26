const test = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET = require('node:crypto').randomUUID();
const jwt = require('../src/services/jwtService');
const redis = require('../config/redis');
test('tokens cannot exchange roles and logout invalidates both', async t => {
  const sessions = new Map();
  for (const [method,name] of [['set','set'],['get','get'],['del','delete']]) {
    t.mock.method(redis, method, (...args) => sessions[name](...args));
  }
  const { accessToken, refreshToken } = await jwt.generateTokens({userId:'a'});
  await assert.rejects(jwt.verifyToken(refreshToken));
  await assert.rejects(jwt.refresh(accessToken));
  const next = await jwt.refresh(refreshToken);
  assert.equal((await jwt.verifyToken(next)).userId,'a');
  await jwt.revoke(accessToken);
  await assert.rejects(jwt.refresh(refreshToken));
  await assert.rejects(jwt.verifyToken(next));
});
