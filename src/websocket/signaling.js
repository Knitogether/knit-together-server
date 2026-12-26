module.exports = function registerSignaling({ handle, socket }) {
  for (const event of ['offer','answer','ICE']) {
    handle(event, (data, peers) => {
      const field = event === 'ICE' ? 'ice' : event;
      const target = peers.get(data.targetId);
      if (!target || !data[field]) throw Error('Invalid signal');
      target.emit(event, { [field]:data[field], senderId:socket.userId });
    });
  }
};
