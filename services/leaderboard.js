const { redisClient } = require('../redis');

const GLOBAL_KEY = 'leaderboard:global';
const PUBSUB_CHANNEL = 'leaderboard:updates';

// -------------------------
// Weekly key helpers
// -------------------------

/**
 * Returns the Redis key for the current week's leaderboard.
 * Key format: leaderboard:weekly:YYYY-MM-DD  (Monday of current week)
 */
function getWeeklyKey() {
  const now = new Date();
  const day = now.getDay(); // 0 = Sunday
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMonday);
  const iso = monday.toISOString().split('T')[0];
  return `leaderboard:weekly:${iso}`;
}

/** Seconds remaining until Sunday 23:59:59 (end of current ISO week). */
function secondsUntilEndOfWeek() {
  const now = new Date();
  const day = now.getDay();
  const daysLeft = day === 0 ? 0 : 7 - day;
  const endOfWeek = new Date(now);
  endOfWeek.setDate(now.getDate() + daysLeft);
  endOfWeek.setHours(23, 59, 59, 0);
  return Math.max(1, Math.floor((endOfWeek - now) / 1000));
}

// -------------------------
// Leaderboard operations
// -------------------------

/**
 * ZADD — set a player's absolute score on both leaderboards.
 * Use when you know the final score (e.g. quiz finished with 850 pts).
 */
async function setScore(playerId, score) {
  const weeklyKey = getWeeklyKey();
  const ttl = secondsUntilEndOfWeek();

  const pipeline = redisClient.pipeline();
  // ZADD key score member
  pipeline.zadd(GLOBAL_KEY, score, playerId);
  pipeline.zadd(weeklyKey, score, playerId);
  // EXPIRE — weekly ranking disappears at the end of the week
  pipeline.expire(weeklyKey, ttl);
  await pipeline.exec();

  await redisClient.publish(
    PUBSUB_CHANNEL,
    JSON.stringify({ type: 'score_set', playerId, score })
  );
}

/**
 * ZINCRBY — add `points` to a player's current score.
 * Use for incremental games (e.g. +10 pts per correct answer).
 */
async function incrementScore(playerId, points) {
  const weeklyKey = getWeeklyKey();
  const ttl = secondsUntilEndOfWeek();

  const pipeline = redisClient.pipeline();
  // ZINCRBY key increment member — returns new score
  pipeline.zincrby(GLOBAL_KEY, points, playerId);
  pipeline.zincrby(weeklyKey, points, playerId);
  pipeline.expire(weeklyKey, ttl);
  const results = await pipeline.exec();

  const newScore = parseFloat(results[0][1]);

  await redisClient.publish(
    PUBSUB_CHANNEL,
    JSON.stringify({ type: 'score_increment', playerId, points, newScore })
  );

  return newScore;
}

/**
 * ZREVRANGE WITHSCORES — fetch top N players, highest score first.
 * type: 'global' | 'weekly'
 */
async function getTopPlayers(limit = 10, type = 'global') {
  const key = type === 'weekly' ? getWeeklyKey() : GLOBAL_KEY;

  // ZREVRANGE key 0 (limit-1) WITHSCORES
  // Returns interleaved array: [member, score, member, score, ...]
  const raw = await redisClient.zrevrange(key, 0, limit - 1, 'WITHSCORES');

  const players = [];
  for (let i = 0; i < raw.length; i += 2) {
    players.push({
      rank: i / 2 + 1,
      playerId: raw[i],
      score: parseFloat(raw[i + 1]),
    });
  }
  return players;
}

/**
 * ZREVRANK + ZSCORE — get a specific player's rank and score.
 * ZREVRANK returns 0-indexed position from highest; we add 1 for 1-indexed rank.
 */
async function getPlayerRank(playerId, type = 'global') {
  const key = type === 'weekly' ? getWeeklyKey() : GLOBAL_KEY;

  const pipeline = redisClient.pipeline();
  pipeline.zrevrank(key, playerId); // ZREVRANK key member
  pipeline.zscore(key, playerId);   // ZSCORE key member
  const [[, rank], [, score]] = await pipeline.exec();

  return {
    rank: rank !== null ? rank + 1 : null,
    score: score !== null ? parseFloat(score) : 0,
  };
}

/**
 * TTL — check remaining seconds on the weekly leaderboard key.
 */
async function getWeeklyTTL() {
  const weeklyKey = getWeeklyKey();
  const ttl = await redisClient.ttl(weeklyKey); // TTL key
  return { key: weeklyKey, ttlSeconds: ttl };
}

module.exports = {
  setScore,
  incrementScore,
  getTopPlayers,
  getPlayerRank,
  getWeeklyTTL,
  PUBSUB_CHANNEL,
};
