const { randomUUID } = require('node:crypto');
const User = require('../../models/User');
const membership = require('../services/membership');
const { credit } = require('../services/experience');
const CustomError = require('./customError');

// Single PM2 worker. Live membership ends with the socket, including after restart.
const rooms = new Map();
const count = id => rooms.get(String(id))?.size || 0;
const sender = ({ id, username, isHost }) => ({ id, username, isHost });

function notify(peers) {
  if (!peers) return;
  const members = [...peers.values()].map(s => s.profile);
  for (const socket of peers.values()) {
    socket.emit('participants-info', {
      user: socket.profile,
      members: members.filter(p => p.id !== socket.userId)
    });
  }
}

function detach(socket) {
  const id = socket.currentRoom;
  const peers = rooms.get(id);
  if (!peers || peers.get(socket.userId) !== socket) return;
  peers.delete(socket.userId);
  if (!peers.size) rooms.delete(id);
  socket.currentRoom = null;
  if (socket.connected) socket.leave(id);
  socket.nsp.to(id).emit('bye', { id: randomUUID(), sender: sender(socket.profile) });
  socket.nsp.to(id).emit('disconnect-member', socket.userId);
  credit(socket.userId, (Date.now() - socket.joinedAt) / 1000)
    .catch(err => console.error('Experience update failed', err.name));
  notify(peers);
}

async function removeMember(id, userId, actor) {
  return membership.withRoom(id, async () => {
    const peers = rooms.get(id);
    if (actor && peers?.get(actor.userId) !== actor) throw Error('Not connected');
    const room = await membership.leave(id, userId, actor?.userId);
    const target = peers?.get(userId);
    for (const socket of peers?.values() || []) {
      socket.profile.isHost = !!room?.participants.some(p => p.userId === socket.userId && p.role === 'Host');
    }
    if (target) {
      if (actor) target.emit('kicked');
      detach(target);
      target.disconnect(true);
    } else notify(peers);
    return room;
  });
}

async function enter(socket, { roomId, password, connectionId } = {}) {
  if (socket.currentRoom || socket.joining) throw new CustomError('JOIN_005', '이미 입장 중입니다.');
  socket.joining = true;
  try {
    await membership.withRoom(roomId, async () => {
      if (!socket.connected) return;
      // During a network switch the previous transport may not have timed out yet.
      const previous = rooms.get(roomId)?.get(socket.userId);
      const key = typeof connectionId === 'string' && /^[a-f0-9-]{36}$/i.test(connectionId)
        ? connectionId : null;
      if (previous && (!key || previous.connectionId !== key || previous.sid !== socket.sid)) {
        throw new CustomError('JOIN_005', '이미 접속 중입니다.');
      }
      if (!previous && count(roomId) >= 4) throw new CustomError('JOIN_004', '정원 초과입니다.');
      const user = await User.findById(socket.userId).select('name profileImage').lean();
      if (!user) throw new CustomError('USER_001', '없는 회원입니다.');
      const { room, member } = await membership.join(roomId, socket.userId, password);
      if (!socket.connected) return;
      const peers = rooms.get(roomId) || new Map();
      socket.profile = { id:socket.userId, username:user.name, profileImage:user.profileImage,
        isHost:member.role === 'Host' };
      socket.join(roomId);
      socket.currentRoom = roomId;
      socket.connectionId = key;
      const replacing = previous && peers.get(socket.userId) === previous;
      socket.joinedAt = replacing ? previous.joinedAt : Date.now();
      if (replacing) {
        peers.delete(socket.userId);
        previous.currentRoom = null;
        previous.disconnect(true);
        socket.to(roomId).emit('disconnect-member', socket.userId);
      }
      socket.emit('connect-members', [...peers.values()].map(s => s.profile));
      peers.set(socket.userId, socket);
      rooms.set(roomId, peers);
      if (!replacing) socket.nsp.to(roomId).emit('welcome', { id: randomUUID(), sender: sender(socket.profile) });
      socket.to(roomId).emit('new-user', socket.userId);
      socket.nsp.to(roomId).emit('room-info', { roomId, title:room.title, description:room.description, isPrivate:room.isPrivate });
      notify(peers);
    });
  } finally {
    socket.joining = false;
  }
}

module.exports = { rooms, count, removeMember, detach, enter, sender };
