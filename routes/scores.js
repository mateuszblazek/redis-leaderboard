const { Router } = require('express');
const { setScore, incrementScore, getTopPlayers, getPlayerRank, getWeeklyTTL } = require('../services/leaderboard');
const { getPlayer, getPlayers, updateStats } = require('../services/playerService');

const router = Router();

// POST /api/scores/set — ZADD: set absolute score for a player
router.post('/set', async (req, res) => {
  try {
    const { playerId, score } = req.body;
    if (!playerId || score === undefined) {
      return res.status(400).json({ error: 'playerId and score are required' });
    }
    const player = await getPlayer(playerId);
    if (!player) return res.status(404).json({ error: 'Player not found' });

    await setScore(playerId, Number(score));
    const rank = await getPlayerRank(playerId);
    res.json({ success: true, score: Number(score), rank });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/scores/increment — ZINCRBY: add points to a player
router.post('/increment', async (req, res) => {
  try {
    const { playerId, points } = req.body;
    if (!playerId || points === undefined) {
      return res.status(400).json({ error: 'playerId and points are required' });
    }
    const player = await getPlayer(playerId);
    if (!player) return res.status(404).json({ error: 'Player not found' });

    const pts = Number(points);
    const newScore = await incrementScore(playerId, pts);
    await updateStats(playerId, { gamesPlayed: 1, wins: pts > 0 ? 1 : 0 });
    const rank = await getPlayerRank(playerId);

    res.json({ success: true, newScore, rank });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/scores/top?limit=10&type=global|weekly
// ZREVRANGE WITHSCORES — get top players, enriched with profile data
router.get('/top', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 10, 100);
    const type = req.query.type === 'weekly' ? 'weekly' : 'global';

    const entries = await getTopPlayers(limit, type);
    const profileMap = await getPlayers(entries.map((e) => e.playerId));

    const result = entries.map((e) => ({
      ...e,
      profile: profileMap[e.playerId] || { nick: 'Unknown', avatar: '❓' },
    }));

    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/scores/rank/:playerId?type=global|weekly
// ZREVRANK + ZSCORE — get a single player's rank
router.get('/rank/:playerId', async (req, res) => {
  try {
    const type = req.query.type === 'weekly' ? 'weekly' : 'global';
    const rank = await getPlayerRank(req.params.playerId, type);
    res.json(rank);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/scores/weekly-ttl — show remaining TTL on the weekly key
router.get('/weekly-ttl', async (req, res) => {
  try {
    const info = await getWeeklyTTL();
    res.json(info);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
