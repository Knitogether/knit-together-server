const bcrypt = require('bcrypt');
const CustomError = require('../websocket/customError');
const Room = require('../../models/Room');

// One Socket.IO process owns all writes to a given room.
const pending = new Map();
async function withRoom(id, task) {
  if (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id)) {
    throw new CustomError('ROOM_001', '잘못된 방 번호입니다.');
  }
  const job = (pending.get(id) || Promise.resolve()).then(task);
  const tail = job.catch(() => {});
  pending.set(id, tail);
  try { return await job; }
  finally { if (pending.get(id) === tail) pending.delete(id); }
}

function privacy(value = false) {
  if ([true, 'true'].includes(value)) return true;
  if ([false, 'false'].includes(value)) return false;
  throw new CustomError('ROOM_002', 'Invalid privacy flag');
}

async function join(id, userId, password) {
  const room = await Room.findById(id).select('+password');
  if (!room) throw new CustomError('ROOM_001', '방이 없습니다.');
  if (room.blocked.some(p => p.userId === userId)) {
    throw new CustomError('JOIN_003', '차단된 회원입니다.');
  }
  const member = room.participants.find(p => p.userId === userId);
  if (member) return { room, member, existing: true };
  if (room.isPrivate && password === undefined) throw new CustomError('JOIN_001', '비밀번호가 필요합니다.');
  if (room.isPrivate && !(typeof password === 'string' && await bcrypt.compare(password, room.password))) {
    throw new CustomError('JOIN_002', '비밀번호가 올바르지 않습니다.');
  }
  room.participants.push({ userId, role: 'Member' });
  await room.save();
  return { room, member: room.participants.at(-1), existing: false };
}

function promote(room) {
  if (room.participants.some(p => p.role === 'Host')) return;
  const next = [...room.participants].sort((a,b) => a.joinedAt - b.joinedAt)[0];
  if (next) next.role = 'Host';
  return next;
}

async function leave(id, userId, kickedBy) {
  const room = await Room.findById(id);
  if (!room || !room.participants.some(p => p.userId === userId)) {
    throw new CustomError('USER_003', '참여 중인 회원이 아닙니다.');
  }
  if (kickedBy) {
    if (kickedBy === userId || typeof userId !== 'string' ||
        !room.participants.some(p => p.role === 'Host' && p.userId === kickedBy)) {
      throw new CustomError('USER_002', '강퇴 권한이 없습니다.');
    }
    room.blocked.push({ userId });
  }
  room.participants = room.participants.filter(p => p.userId !== userId);
  if (!room.participants.length) {
    const result = await Room.deleteOne({ _id: id, __v: room.__v });
    if (!result.deletedCount) throw new Error('Room changed');
    return null;
  }
  promote(room);
  await room.save();
  return room;
}

module.exports = { withRoom, privacy, join, promote, leave };
