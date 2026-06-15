require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const { redisClient, redisSubscriber } = require('./redis');
const { getTopPlayers, getWeeklyTTL, PUBSUB_CHANNEL } = require('./services/leaderboard');
const { getPlayers } = require('./services/playerService');

const playersRouter = require('./routes/players');
const scoresRouter = require('./routes/scores');
const quizRouter = require('./routes/quiz');
const demoRouter = require('./routes/demo');

// -------------------------
// Express + Socket.IO setup
// -------------------------
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

app.use(cors());
app.use(express.json());
app.use(express.static(require('path').join(__dirname, 'public')));

app.use('/api/players', playersRouter);
app.use('/api/scores', scoresRouter);
app.use('/api/quiz', quizRouter);
app.use('/api/demo', demoRouter);

// -------------------------
// Helper: build enriched leaderboard snapshot
// -------------------------
async function buildLeaderboardPayload() {
  const [globalEntries, weeklyEntries] = await Promise.all([
    getTopPlayers(10, 'global'),
    getTopPlayers(10, 'weekly'),
  ]);

  const allIds = [...new Set([
    ...globalEntries.map((e) => e.playerId),
    ...weeklyEntries.map((e) => e.playerId),
  ])];
  const profileMap = await getPlayers(allIds);

  const enrich = (entries) =>
    entries.map((e) => ({
      ...e,
      profile: profileMap[e.playerId] || { nick: 'Unknown', avatar: '❓' },
    }));

  const ttl = await getWeeklyTTL();

  return { global: enrich(globalEntries), weekly: enrich(weeklyEntries), weeklyTTL: ttl };
}

// -------------------------
// WebSocket: send snapshot on connect
// -------------------------
io.on('connection', async (socket) => {
  console.log(`[WS] client connected: ${socket.id}`);

  try {
    const payload = await buildLeaderboardPayload();
    socket.emit('leaderboard', payload);
  } catch (err) {
    console.error('[WS] error sending initial snapshot:', err.message);
  }

  socket.on('disconnect', () => {
    console.log(`[WS] client disconnected: ${socket.id}`);
  });
});

// -------------------------
// Redis Pub/Sub → broadcast updated leaderboard to all WebSocket clients
//
// Flow:
//   Score update → PUBLISH leaderboard:updates → subscriber receives message
//   → rebuild snapshot → io.emit('leaderboard', ...) → all browsers update live
// -------------------------
redisSubscriber.subscribe(PUBSUB_CHANNEL, (err) => {
  if (err) console.error('[Redis] subscribe error:', err.message);
  else console.log(`[Redis] subscribed to channel: ${PUBSUB_CHANNEL}`);
});

redisSubscriber.on('message', async (channel, message) => {
  if (channel !== PUBSUB_CHANNEL) return;

  try {
    const event = JSON.parse(message);
    console.log('[Redis Pub/Sub] received:', event);

    const payload = await buildLeaderboardPayload();
    io.emit('leaderboard', payload);  // push to ALL connected WebSocket clients
  } catch (err) {
    console.error('[Redis Pub/Sub] handler error:', err.message);
  }
});

// -------------------------
// Start
// -------------------------
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\nLeaderboard server running → http://localhost:${PORT}\n`);
});
