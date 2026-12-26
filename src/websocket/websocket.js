const { Server } = require('socket.io');
const jwt = require('../services/jwtService');
const CustomError = require('./customError');
const { rooms, enter, detach, removeMember } = require('./presence');
const registerChat = require('./chat');
const registerSignaling = require('./signaling');

function initWebSocket(server) {
  const io = new Server(server, {
    cors: { origin: [require('../../config/web').origin], methods:['GET','POST'], credentials:true }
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
    registerSignaling({ handle, socket });
    registerChat({ handle, socket, io });
  });
  return io;
}

module.exports = { initWebSocket };
