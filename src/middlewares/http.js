const multer = require('multer');
const CustomError = require('../websocket/customError');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const route = fn => (req, res, next) => Promise.resolve()
  .then(() => fn(req, res)).catch(next);

function errors(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof CustomError) return res.status(400).json({ message: err.message, code: err.code });
  if (err instanceof multer.MulterError || err.type === 'entity.too.large') {
    const large = err.code === 'LIMIT_FILE_SIZE' || err.type === 'entity.too.large';
    return res.status(large ? 413 : 400).json({ error: 'Invalid upload or payload' });
  }
  if (err.type === 'entity.parse.failed' || err.name === 'ValidationError' || err.name === 'CastError') {
    return res.status(400).json({ error: 'Invalid request' });
  }
  if (err.name === 'VersionError') return res.status(409).json({ error: 'Room changed' });
  console.error('Request failed', req.method, err.name);
  return res.status(500).json({ error: 'Internal server error' });
}

module.exports = { route, errors, HttpError };
