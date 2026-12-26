module.exports = {
  apps: [{
    name: 'knit-server',
    script: './src/server.js',
    exec_mode: 'fork',
    instances: 1, // Socket.IO presence is owned by one process.
    autorestart: true,
    watch: false
  }]
};
