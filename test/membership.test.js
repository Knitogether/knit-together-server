const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Room = require('../models/Room');
const m = require('../src/services/membership');

test('privacy, host selection and queue', async () => {
  for (const value of [true, 'true']) assert.equal(m.privacy(value), true);
  assert.throws(() => m.privacy('yes'));
  const r = { participants: [{ joinedAt: 2 }, { joinedAt: 1 }] };
  assert.equal(m.promote(r), r.participants[1]);
  const order = [];
  await Promise.all([1,2].map(n => m.withRoom('a'.repeat(24), async () => {
    order.push(n);
    await new Promise(resolve => setImmediate(resolve));
    order.push(n);
  })));
  assert.deepEqual(order,[1,1,2,2]);
});

test('private membership, kick, promotion and deletion', { skip: !process.env.KNIT_TEST_PORT }, async t => {
  const port = Number(process.env.KNIT_TEST_PORT);
  await mongoose.connect('mongodb://127.0.0.1:'+port+'/knit_test_'+process.pid);
  t.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
  const { id } = await Room.create({ title:'a', participants:[{userId:'a',role:'Host'}],
    isPrivate:true, password:await require('bcrypt').hash('pw',4) });
  await assert.rejects(m.join(id,'b','bad'));
  await m.join(id,'b','pw');
  await m.join(id,'c','pw');
  await assert.rejects(m.leave(id,'a','b'));
  await m.leave(id,'c','a');
  await assert.rejects(m.join(id,'c','pw'));
  assert.equal((await m.leave(id,'a')).participants[0].role,'Host');
  await m.leave(id,'b');
  assert.equal(await Room.findById(id), null);
});
