require('dotenv').config();
const http = require('node:http');
const mongoose = require('mongoose');
const redis = require('../config/redis');
const connectDB = require('../config/db');
const createApp = require('./app');
const { initWebSocket } = require('./websocket/websocket');

for (const key of ['DB_URI', 'JWT_SECRET']) {
  if (!process.env[key]) throw new Error('Missing ' + key);
}
const app = createApp(() => mongoose.connection.readyState === 1 && redis.status === 'ready');
const server = http.createServer(app);
app.locals.io = initWebSocket(server);
connectDB();
redis.connect().catch(() => console.error('Redis connection failed'));
const port = Number(process.env.PORT || 8000);
server.listen(port, process.env.HOST_BIND || '127.0.0.1', () => console.log('Listening on', port));
