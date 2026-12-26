const User = require('../../models/User');

// 100 XP per level. Level n requires 3 * (n + 1) hours.
function advance({ level = 0, exp = 0 }, seconds) {
  let remaining = Math.max(0, seconds);
  while (remaining > 0 || exp >= 100) {
    const secondsPerPoint = 108 * (level + 1);
    const untilNext = (100 - exp) * secondsPerPoint;
    if (remaining < untilNext) {
      exp += remaining / secondsPerPoint;
      break;
    }
    remaining -= untilNext;
    level++;
    exp = 0;
  }
  return { level, exp };
}

async function credit(userId, seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  for (let attempt = 0; attempt < 5; attempt++) {
    const user = await User.findById(userId).select('level exp').lean();
    if (!user) return;
    const result = await User.updateOne(
      { _id: userId, level: user.level ?? null, exp: user.exp ?? null },
      { $set: advance(user, seconds) });
    if (result.matchedCount) return;
  }
  throw Error('Concurrent experience update');
}
module.exports = { advance, credit };
