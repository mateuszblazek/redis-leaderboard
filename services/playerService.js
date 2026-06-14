const { redisClient } = require('../redis');
const { v4: uuidv4 } = require('uuid');

const playerKey = (id) => `player:${id}`;

/**
 * HSET — create a new player profile stored as a Redis Hash.
 * Hash fields: id, nick, avatar, gamesPlayed, wins, createdAt
 */
async function createPlayer(nick, avatar = '🎮') {
  const id = uuidv4();
  const now = Date.now();

  // HMSET — sets multiple fields at once (HSET multi-field syntax requires Redis 4.0+;
  // HMSET works on Redis 3.x and all later versions)
  await redisClient.hmset(playerKey(id), {
    id,
    nick,
    avatar,
    gamesPlayed: 0,
    wins: 0,
    createdAt: now,
  });

  return { id, nick, avatar, gamesPlayed: 0, wins: 0, createdAt: now };
}

/**
 * HGETALL — retrieve all fields of a player's Hash.
 */
async function getPlayer(id) {
  const data = await redisClient.hgetall(playerKey(id)); // HGETALL key
  if (!data || !data.id) return null;

  return {
    ...data,
    gamesPlayed: parseInt(data.gamesPlayed) || 0,
    wins: parseInt(data.wins) || 0,
    createdAt: parseInt(data.createdAt) || 0,
  };
}

/**
 * HINCRBY — atomically increment numeric hash fields.
 */
async function updateStats(id, { gamesPlayed = 0, wins = 0 } = {}) {
  const key = playerKey(id);
  const pipeline = redisClient.pipeline();
  if (gamesPlayed) pipeline.hincrby(key, 'gamesPlayed', gamesPlayed); // HINCRBY
  if (wins) pipeline.hincrby(key, 'wins', wins);
  await pipeline.exec();
}

/**
 * Fetch multiple players at once using a pipeline (one round-trip).
 */
async function getPlayers(ids) {
  if (!ids.length) return {};
  const pipeline = redisClient.pipeline();
  ids.forEach((id) => pipeline.hgetall(playerKey(id)));
  const results = await pipeline.exec();

  const map = {};
  ids.forEach((id, i) => {
    const data = results[i][1];
    if (data && data.id) {
      map[id] = {
        ...data,
        gamesPlayed: parseInt(data.gamesPlayed) || 0,
        wins: parseInt(data.wins) || 0,
        createdAt: parseInt(data.createdAt) || 0,
      };
    }
  });
  return map;
}

module.exports = { createPlayer, getPlayer, getPlayers, updateStats };
