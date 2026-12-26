require('dotenv').config();
const mongoose = require('mongoose');
const Room = require('../models/Room');
const User = require('../models/User');
const { promote } = require('../src/services/membership');
async function repair() {
  await mongoose.connect(process.env.DB_URI, { autoIndex: false });
  const rooms = await Room.find({ 'participants.role': { $ne: 'Host' } });
  let count = 0;
  for (const room of rooms) {
    const next = promote(room);
    if (!next || !await User.exists({ _id: next.userId })) throw Error('Manual review needed');
    if (process.argv.includes('--apply')) {
      const result = await Room.updateOne({
        _id: room._id, __v: room.__v, 'participants.role': { $ne: 'Host' },
        'participants.userId': next.userId
      }, { $set: { 'participants.$[target].role': 'Host' }, $inc: { __v: 1 } },
      { arrayFilters: [{ 'target.userId': next.userId }] });
      if (result.modifiedCount !== 1) throw Error('Room changed during repair');
    }
    count++;
  }
  console.log(process.argv.includes('--apply') ? 'Updated' : 'Candidates', count);
}
repair().catch(e => { console.error(e.name); process.exitCode = 1; }).finally(() => mongoose.disconnect());
