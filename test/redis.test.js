const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

test('real Redis session creation, expiry and revocation', { skip: !process.env.KNIT_REDIS_PORT }, async t => {
  process.env.REDIS_URL = 'redis://127.0.0.1:' + Number(process.env.KNIT_REDIS_PORT);
  process.env.JWT_SECRET = randomUUID();
  const redis = require('../config/redis');
  const jwt = require('../src/services/jwtService');
  t.after(() => redis.disconnect());
  const { accessToken, refreshToken } = await jwt.generateTokens({ userId: randomUUID() });
  const { sid } = await jwt.verifyToken(accessToken);
  assert.ok(await redis.ttl('knit:session:' + sid) > 0);
  await jwt.revoke(refreshToken);
  await assert.rejects(jwt.verifyToken(accessToken));
});
