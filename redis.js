const Redis = require('ioredis');

const config = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT) || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
  lazyConnect: true,
};

// Main client for commands
const redisClient = new Redis(config);

// Dedicated subscriber client — a connection in subscribe mode
// cannot issue regular commands on the same connection
const redisSubscriber = new Redis(config);

redisClient.on('error', (err) => console.error('[Redis] client error:', err.message));
redisSubscriber.on('error', (err) => console.error('[Redis] subscriber error:', err.message));

redisClient.on('connect', () => console.log('[Redis] client connected'));
redisSubscriber.on('connect', () => console.log('[Redis] subscriber connected'));

module.exports = { redisClient, redisSubscriber };
