const { Router } = require('express');
const { createPlayer, getPlayer } = require('../services/playerService');
const { getPlayerRank } = require('../services/leaderboard');

const router = Router();

// POST /api/players — register a new player
router.post('/', async (req, res) => {
  try {
    const { nick, avatar } = req.body;
    if (!nick || typeof nick !== 'string' || !nick.trim()) {
      return res.status(400).json({ error: 'nick is required' });
    }
    const player = await createPlayer(nick.trim(), avatar || '🎮');
    res.status(201).json(player);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/players/:id — get player profile + their current ranks
router.get('/:id', async (req, res) => {
  try {
    const player = await getPlayer(req.params.id);
    if (!player) return res.status(404).json({ error: 'Player not found' });

    const [globalRank, weeklyRank] = await Promise.all([
      getPlayerRank(req.params.id, 'global'),
      getPlayerRank(req.params.id, 'weekly'),
    ]);

    res.json({ ...player, globalRank, weeklyRank });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
