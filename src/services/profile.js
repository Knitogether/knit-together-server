const User = require('../../models/User');
const { HttpError } = require('../middlewares/http');
const { uploadToGCS } = require('../../config/storage');

async function read(userId) {
  const user = await User.findById(userId).select('email name profileImage role level exp').lean();
  if (!user) throw new HttpError(404, 'User not found');
  const { _id, ...fields } = user;
  return { id: String(_id), ...fields };
}

async function edit(userId, body, file) {
  const user = await read(userId);
  const changes = {};
  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 100) {
      throw new HttpError(400, 'Invalid name');
    }
    if (body.name.trim() !== user.name) changes.name = body.name.trim();
  }
  if (file) changes.profileImage = await uploadToGCS(file, 'profileImage');
  else if (body.profileImage === 'null') changes.profileImage = null;
  if (!Object.keys(changes).length) return false;
  await User.updateOne({ _id: userId }, { $set: changes }, { runValidators: true });
  return true;
}

module.exports = { read, edit };
