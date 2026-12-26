const bcrypt = require('bcrypt');
const Room = require('../../models/Room');
const membership = require('./membership');
const presence = require('../websocket/presence');
const { uploadToGCS } = require('../../config/storage');
const { HttpError } = require('../middlewares/http');

async function list(userId) {
  const filter = userId ? { 'participants.userId': userId } : {};
  const rooms = await Room.find(filter).select('title thumbnail description isPrivate').lean();
  return rooms.map(({ _id, ...fields }) => ({ id: String(_id), ...fields, knitters: presence.count(_id) }));
}

async function create(userId, body, file) {
  const { title, password, description = '', thumbnail } = body;
  if (typeof title !== 'string' || !title.trim() || title.length > 20 ||
      typeof description !== 'string' || description.length > 30 ||
      (thumbnail != null && typeof thumbnail !== 'string')) {
    throw new HttpError(400, 'Invalid room details');
  }
  const isPrivate = membership.privacy(body.isPrivate);
  if (isPrivate && (typeof password !== 'string' || !password.trim() || Buffer.byteLength(password) > 72)) {
    throw new HttpError(400, 'Invalid password');
  }
  const room = await Room.create({
    title: title.trim(), description, isPrivate,
    password: isPrivate ? await bcrypt.hash(password, 10) : null,
    thumbnail: file ? await uploadToGCS(file, 'thumbnail') : thumbnail,
    createdBy: userId, participants: [{ userId, role: 'Host' }]
  });
  return room.id;
}

async function verify(id, userId, password) {
  const { existing } = await membership.withRoom(id, () => membership.join(id, userId, password));
  if (existing) throw new HttpError(400, 'You are already in the room.');
}

module.exports = { list, create, verify, leave: presence.removeMember };
