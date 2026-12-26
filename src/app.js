const express = require('express');
const cors = require('cors');
const { errors } = require('./middlewares/http');
const { swaggerUi, swaggerDocs } = require('../swagger/swagger');
const { origin } = require('../config/web');

function createApp(isReady) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: [origin], methods: 'GET,POST,PUT,DELETE,PATCH', credentials: true }));
  app.use(express.json());
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocs));
  app.use(['/health', '/api'], (req, res, next) => {
    if (!isReady()) return res.status(503).json({ status: 'unavailable' });
    next();
  });
  app.get('/health', (req, res) => res.json({ status: 'ok', revision: process.env.RELEASE_SHA }));
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/user', require('./routes/user'));
  app.use('/api/room', require('./routes/room'));
  app.use(errors);
  return app;
}

module.exports = createApp;
