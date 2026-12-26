const Redis = require('ioredis');
module.exports = new Redis({ lazyConnect: true, maxRetriesPerRequest: 1 });
