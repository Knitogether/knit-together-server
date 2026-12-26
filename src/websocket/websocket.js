const { Server } = require('socket.io');
const { randomUUID } = require('node:crypto');
const User = require('../../models/User');
const jwt = require('../services/jwtService');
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

async function enter(socket, { roomId, password } = {}) {
  if (socket.currentRoom || socket.joining) throw new CustomError('JOIN_005', '이미 입장 중입니다.');
  socket.joining = true;
  try {
    await membership.withRoom(roomId, async () => {
      if (!socket.connected) return;
      if (rooms.get(roomId)?.has(socket.userId)) throw new CustomError('JOIN_005', '이미 접속 중입니다.');
      if (count(roomId) >= 4) throw new CustomError('JOIN_004', '정원 초과입니다.');
      const user = await User.findById(socket.userId).select('name profileImage').lean();
      if (!user) throw new CustomError('USER_001', '없는 회원입니다.');
      const { room, member } = await membership.join(roomId, socket.userId, password);
      if (!socket.connected) return;
      const peers = rooms.get(roomId) || new Map();
      socket.profile = { id:socket.userId, username:user.name, profileImage:user.profileImage,
        isHost:member.role === 'Host' };
      socket.join(roomId);
      socket.currentRoom = roomId;
      socket.joinedAt = Date.now();
      socket.emit('connect-members', [...peers.values()].map(s => s.profile));
      peers.set(socket.userId, socket);
      rooms.set(roomId, peers);
      socket.nsp.to(roomId).emit('welcome', { id: randomUUID(), sender: sender(socket.profile) });
      socket.to(roomId).emit('new-user', socket.userId);
      socket.nsp.to(roomId).emit('room-info', { roomId, title:room.title, description:room.description });
      notify(peers);
    });
  } finally {
    socket.joining = false;
  }
}

function initWebSocket(server) {
  const io = new Server(server, {
    cors: { origin: ['https://knittogether.online'], methods:['GET','POST'], credentials:true }
  });
  io.use(async (socket, next) => {
    try {
      const { userId, sid } = await jwt.verifyToken(socket.handshake.auth.token);
      socket.userId = userId;
      socket.sid = sid;
      next();
    } catch { next(new Error('Invalid session')); }
  });
  io.on('connection', socket => {
    socket.join('session:' + socket.sid);
    socket.on('disconnect', () => detach(socket));
    function handle(event, fn) {
      socket.on(event, async data => {
        try {
          const peers = rooms.get(socket.currentRoom);
          if (event !== 'join' && peers?.get(socket.userId) !== socket) throw Error('Not joined');
          await fn(data, peers);
        } catch (err) {
          socket.emit('error', err instanceof CustomError
            ? { code:err.code, message:err.message }
            : { code:'REQUEST_FAILED', message:'요청을 처리할 수 없습니다.' });
          if (event === 'join' && !socket.currentRoom && !socket.joining) socket.disconnect(true);
        }
      });
    }
    handle('join', data => enter(socket, data));
    handle('kick', target => removeMember(socket.currentRoom, target, socket));
    for (const event of ['offer','answer','ICE']) {
      handle(event, (data, peers) => {
        const field = event === 'ICE' ? 'ice' : event;
        const target = peers.get(data.targetId);
        if (!target || !data[field]) throw Error('Invalid signal');
        target.emit(event, { [field]:data[field], senderId:socket.userId });
      });
    }
    for (const event of ['send-broadcast','send-dm']) {
      handle(event, ({ content, recipientId }, peers) => {
        if (typeof content !== 'string' || !content.trim() || content.length > 4000) throw Error('Invalid message');
        const isPrivate = event === 'send-dm';
        const message = { id:randomUUID(), sender:sender(socket.profile), content, isPrivate, timestamp:new Date() };
        if (!isPrivate) return io.to(socket.currentRoom).emit('new-message', message);
        const target = peers.get(recipientId);
        if (!target) throw Error('Unknown recipient');
        message.recipientName = target.profile.username;
        if (target !== socket) target.emit('new-message', message);
        socket.emit('new-message', message);
      });
    }
  });
  return io;
}

module.exports = { initWebSocket, count, removeMember };
