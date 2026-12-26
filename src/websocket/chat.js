const { randomUUID } = require('node:crypto');
const { sender } = require('./presence');

module.exports = function registerChat({ handle, socket, io }) {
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
};
