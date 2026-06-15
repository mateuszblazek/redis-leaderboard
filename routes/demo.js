/**
 * Demo route — seeds the leaderboard with sample players so you can
 * see the UI working immediately without manual data entry.
 */
const { Router } = require('express');
const { createPlayer } = require('../services/playerService');
const { incrementScore } = require('../services/leaderboard');

const router = Router();

const DEMO_PLAYERS = [
  { nick: 'ProGamer99', avatar: '🎮' },
  { nick: 'QuizMaster', avatar: '🧠' },
  { nick: 'SpeedRunner', avatar: '⚡' },
  { nick: 'PixelKnight', avatar: '⚔️' },
  { nick: 'NightOwl', avatar: '🦉' },
  { nick: 'CryptoWizard', avatar: '🧙' },
  { nick: 'LaserFocus', avatar: '🎯' },
  { nick: 'IronClad', avatar: '🛡️' },
];

// POST /api/demo/init — create demo players with random scores
router.post('/init', async (req, res) => {
  try {
    const created = [];
    for (const p of DEMO_PLAYERS) {
      const player = await createPlayer(p.nick, p.avatar);
      const score = Math.floor(Math.random() * 4500) + 500;
      await incrementScore(player.id, score);
      created.push({ ...player, score });
    }
    res.json({ success: true, players: created });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/demo/set-ttl — set a custom TTL on the weekly key (for live demos)
router.post('/set-ttl', async (req, res) => {
  try {
    const { redisClient } = require('../redis');
    const { getWeeklyTTL } = require('../services/leaderboard');
    const seconds = Math.min(parseInt(req.body.seconds) || 30, 3600);

    const { key } = await getWeeklyTTL();
    const exists = await redisClient.exists(key);
    if (!exists) return res.status(404).json({ error: 'Weekly leaderboard is empty — play a quiz first' });

    await redisClient.expire(key, seconds);
    res.json({ success: true, key, ttlSeconds: seconds });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
