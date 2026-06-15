const { Router } = require('express');
const QUESTIONS = require('../data/questions');
const { incrementScore } = require('../services/leaderboard');
const { getPlayer, updateStats } = require('../services/playerService');

const router = Router();

// GET /api/quiz/questions — return all questions WITHOUT the answer field
router.get('/questions', (req, res) => {
  const safe = QUESTIONS.map(({ answer, ...q }, i) => ({ ...q, index: i, total: QUESTIONS.length }));
  res.json(safe);
});

// POST /api/quiz/answer — validate answer, award points via ZINCRBY
router.post('/answer', async (req, res) => {
  try {
    const { playerId, questionIndex, answerIndex } = req.body;

    if (!playerId || questionIndex === undefined || answerIndex === undefined) {
      return res.status(400).json({ error: 'playerId, questionIndex and answerIndex are required' });
    }

    const q = QUESTIONS[questionIndex];
    if (!q) return res.status(400).json({ error: 'Invalid question index' });

    const player = await getPlayer(playerId);
    if (!player) return res.status(404).json({ error: 'Player not found' });

    const correct = answerIndex === q.answer;
    let newScore = null;

    if (correct) {
      // ZINCRBY — add points to both global and weekly sorted sets
      newScore = await incrementScore(playerId, q.points);
      // HINCRBY — increment wins counter in player Hash
      await updateStats(playerId, { wins: 1 });
    }

    res.json({
      correct,
      correctAnswer: q.answer,
      pointsEarned: correct ? q.points : 0,
      newScore,
      explanation: correct ? `Brawo! +${q.points} pkt` : `Niestety. Poprawna odpowiedź: ${q.options[q.answer]}`,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/quiz/complete — called when quiz finishes; increments gamesPlayed in Hash
router.post('/complete', async (req, res) => {
  try {
    const { playerId } = req.body;
    if (!playerId) return res.status(400).json({ error: 'playerId is required' });

    const player = await getPlayer(playerId);
    if (!player) return res.status(404).json({ error: 'Player not found' });

    // HINCRBY — atomically increment gamesPlayed counter
    await updateStats(playerId, { gamesPlayed: 1 });

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
