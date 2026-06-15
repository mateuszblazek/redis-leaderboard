/* ── State ── */
let currentPlayer = null;   // { id, nick, avatar }
let selectedAvatar = '🎮';
let activeTab = 'global';
let lastPayload = null;
let ttlInterval = null;
let ttlLocked = false;   // true while demo TTL is counting down

// Quiz state
let questions = [];         // loaded from /api/quiz/questions
let quizIndex = 0;
let quizScore = 0;
let quizCorrect = 0;
let timerInterval = null;
let timerSeconds = 0;
const QUESTION_TIME = 15;   // seconds per question
const LETTERS = ['A', 'B', 'C', 'D'];

/* ── Socket.IO ── */
const socket = io();

socket.on('connect', () => {
  setConnectionBadge('connected');
  logCmd('SUBSCRIBE', 'channel: leaderboard:updates');
});
socket.on('disconnect', () => setConnectionBadge('disconnected'));

socket.on('leaderboard', (payload) => {
  lastPayload = payload;
  renderLeaderboard(activeTab === 'global' ? payload.global : payload.weekly);
  if (currentPlayer) refreshMyStats(payload);
  if (payload.weeklyTTL && !ttlLocked) startTTLCountdown(payload.weeklyTTL.ttlSeconds);
  document.getElementById('last-update').textContent =
    `Ostatnia aktualizacja: ${new Date().toLocaleTimeString()}`;
  logCmd('EVENT', `broadcast leaderboard (${payload.global.length} globalny / ${payload.weekly.length} tygodniowy)`);
});

/* ── Connection badge ── */
function setConnectionBadge(state) {
  const el = document.getElementById('connection-badge');
  el.className = `badge badge-${state}`;
  el.textContent = state === 'connected'    ? '🟢 Połączono'
                 : state === 'disconnected' ? '🔴 Rozłączono'
                                            : '⏳ Łączenie...';
}

/* ── Emoji picker ── */
document.querySelectorAll('.emoji-opt').forEach((el) => {
  el.addEventListener('click', () => {
    document.querySelectorAll('.emoji-opt').forEach((e) => e.classList.remove('selected'));
    el.classList.add('selected');
    selectedAvatar = el.dataset.emoji;
  });
});

/* ── Register ── */
document.getElementById('btn-register').addEventListener('click', async () => {
  const nick = document.getElementById('inp-nick').value.trim();
  if (!nick) return alert('Podaj nick!');

  const btn = document.getElementById('btn-register');
  btn.disabled = true;

  try {
    logCmd('HMSET', `player:{id} nick="${nick}" avatar="${selectedAvatar}" gamesPlayed=0 wins=0`);
    const res = await fetch('/api/players', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nick, avatar: selectedAvatar }),
    });
    const data = await res.json();
    if (!res.ok) { alert(data.error); btn.disabled = false; return; }

    currentPlayer = { id: data.id, nick: data.nick, avatar: data.avatar };

    document.getElementById('stat-avatar').textContent = data.avatar;
    document.getElementById('stat-nick').textContent = data.nick;
    document.getElementById('stat-score').textContent = '0';
    document.getElementById('stat-games').textContent = '0';
    document.getElementById('stat-wins').textContent = '0';
    document.getElementById('stat-global-rank').textContent = '—';
    document.getElementById('stat-weekly-rank').textContent = '—';
    document.getElementById('my-stats').style.display = 'block';
    document.getElementById('section-quiz').style.display = 'block';

    btn.textContent = '✓ Zarejestrowano';

    // Pre-load questions
    await loadQuestions();
  } catch (err) {
    alert('Błąd: ' + err.message);
    btn.disabled = false;
  }
});

/* ── Load questions from server ── */
async function loadQuestions() {
  const res = await fetch('/api/quiz/questions');
  questions = await res.json();
}

/* ── Quiz start ── */
document.getElementById('btn-start-quiz').addEventListener('click', startQuiz);
document.getElementById('btn-restart-quiz').addEventListener('click', startQuiz);

async function startQuiz() {
  if (!questions.length) await loadQuestions();

  quizIndex = 0;
  quizScore = 0;
  quizCorrect = 0;

  document.getElementById('quiz-start').style.display = 'none';
  document.getElementById('quiz-results').style.display = 'none';
  document.getElementById('quiz-active').style.display = 'block';

  showQuestion();
}

/* ── Show current question ── */
function showQuestion() {
  const q = questions[quizIndex];

  document.getElementById('quiz-category').textContent = q.category;
  document.getElementById('quiz-progress').textContent = `${quizIndex + 1} / ${questions.length}`;
  document.getElementById('quiz-question').textContent = q.question;
  document.getElementById('quiz-feedback').style.display = 'none';

  // Render option buttons
  const container = document.getElementById('quiz-options');
  container.innerHTML = q.options.map((opt, i) => `
    <button class="quiz-opt" data-index="${i}" onclick="submitAnswer(${i})">
      <span class="opt-letter">${LETTERS[i]}</span>
      ${escHtml(opt)}
    </button>
  `).join('');

  // Start timer
  startTimer();
}

/* ── Timer ── */
function startTimer() {
  clearInterval(timerInterval);
  timerSeconds = QUESTION_TIME;
  updateTimerBar();

  timerInterval = setInterval(() => {
    timerSeconds--;
    updateTimerBar();
    if (timerSeconds <= 0) {
      clearInterval(timerInterval);
      submitAnswer(-1); // time's up → wrong
    }
  }, 1000);
}

function updateTimerBar() {
  const bar = document.getElementById('timer-bar');
  const pct = (timerSeconds / QUESTION_TIME) * 100;
  bar.style.width = pct + '%';
  bar.className = 'timer-bar' +
    (timerSeconds <= 5  ? ' danger'  :
     timerSeconds <= 9  ? ' warning' : '');
}

/* ── Submit answer ── */
async function submitAnswer(answerIndex) {
  clearInterval(timerInterval);

  // Disable all buttons immediately
  document.querySelectorAll('.quiz-opt').forEach((btn) => {
    btn.disabled = true;
    btn.onclick = null;
  });

  try {
    logCmd('POST', `/api/quiz/answer { questionIndex: ${quizIndex}, answerIndex: ${answerIndex} }`);

    const res = await fetch('/api/quiz/answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: currentPlayer.id,
        questionIndex: quizIndex,
        answerIndex,
      }),
    });
    const data = await res.json();

    if (data.correct) {
      logCmd('ZINCRBY', `leaderboard:global ${data.pointsEarned} ${currentPlayer.id}`);
      logCmd('PUBLISH', `leaderboard:updates {"type":"score_increment","points":${data.pointsEarned}}`);
      quizScore += data.pointsEarned;
      quizCorrect++;
    }

    // Highlight correct / wrong options
    document.querySelectorAll('.quiz-opt').forEach((btn) => {
      const idx = parseInt(btn.dataset.index);
      if (idx === data.correctAnswer) btn.classList.add(answerIndex === -1 ? 'reveal' : 'correct');
      else if (idx === answerIndex)   btn.classList.add('wrong');
    });

    // Feedback bar
    const fb = document.getElementById('quiz-feedback');
    fb.textContent = answerIndex === -1 ? `⏰ Czas minął! ${data.explanation}` : data.explanation;
    fb.className = `quiz-feedback ${data.correct ? 'correct' : 'wrong'}`;
    fb.style.display = 'block';

    // Advance after 1.5s
    setTimeout(() => {
      quizIndex++;
      if (quizIndex < questions.length) {
        showQuestion();
      } else {
        showResults();
      }
    }, 1500);
  } catch (err) {
    console.error(err);
  }
}

/* ── Results screen ── */
async function showResults() {
  document.getElementById('quiz-active').style.display = 'none';
  document.getElementById('quiz-results').style.display = 'block';

  const total = questions.length;
  const pct = Math.round((quizCorrect / total) * 100);
  const emoji = pct === 100 ? '🏆' : pct >= 70 ? '🥇' : pct >= 40 ? '🥈' : '🎯';

  document.getElementById('results-emoji').textContent = emoji;
  document.getElementById('results-pts').textContent = `${quizScore} pkt`;
  document.getElementById('results-detail').innerHTML =
    `<span>✅ Poprawne: <span class="r-correct">${quizCorrect}/${total}</span></span>
     <span>❌ Błędne: <span class="r-wrong">${total - quizCorrect}/${total}</span></span>
     <span>📊 Wynik: <span class="r-correct">${pct}%</span></span>
     <span>🏅 Punkty: <span class="r-correct">${quizScore} pkt</span></span>`;

  // HINCRBY gamesPlayed + 1 via /complete endpoint, then refresh stats panel
  try {
    logCmd('HINCRBY', `player:${currentPlayer.id} gamesPlayed 1`);
    await fetch('/api/quiz/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerId: currentPlayer.id }),
    });
    // Refresh stats panel now that gamesPlayed is updated in Redis
    if (lastPayload) refreshMyStats(lastPayload);
  } catch (err) {
    console.error('complete error:', err);
  }
}

/* ── Refresh my stats from leaderboard payload ── */
function refreshMyStats(payload) {
  const list = activeTab === 'global' ? payload.global : payload.weekly;
  const entry = list.find((e) => e.playerId === currentPlayer?.id);
  if (entry) {
    document.getElementById('stat-score').textContent = entry.score.toLocaleString();
  }
  if (currentPlayer) {
    fetch(`/api/players/${currentPlayer.id}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.gamesPlayed !== undefined) {
          document.getElementById('stat-games').textContent = d.gamesPlayed;
          document.getElementById('stat-wins').textContent = d.wins;
          if (d.globalRank?.rank) document.getElementById('stat-global-rank').textContent = `#${d.globalRank.rank}`;
          if (d.weeklyRank?.rank)  document.getElementById('stat-weekly-rank').textContent = `#${d.weeklyRank.rank}`;
          if (d.globalRank?.score) document.getElementById('stat-score').textContent = d.globalRank.score.toLocaleString();
        }
      })
      .catch(() => {});
  }
}

/* ── Tabs ── */
document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    activeTab = tab.dataset.tab;
    if (lastPayload) {
      renderLeaderboard(activeTab === 'global' ? lastPayload.global : lastPayload.weekly);
    }
    logCmd('ZREVRANGE', `leaderboard:${activeTab} 0 9 WITHSCORES`);
  });
});

/* ── Render leaderboard table ── */
function renderLeaderboard(entries) {
  const tbody = document.getElementById('leaderboard-body');
  if (!entries || !entries.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty">Brak graczy — zarejestruj się i zagraj quiz!</td></tr>';
    return;
  }

  const prevScores = {};
  tbody.querySelectorAll('tr[data-player]').forEach((row) => {
    prevScores[row.dataset.player] = row.querySelector('.score-cell')?.textContent;
  });

  tbody.innerHTML = entries.map((e) => {
    const isMe = currentPlayer && e.playerId === currentPlayer.id;
    const rankLabel = e.rank === 1 ? '🥇' : e.rank === 2 ? '🥈' : e.rank === 3 ? '🥉' : `#${e.rank}`;
    const rankClass = e.rank <= 3 ? `rank-${e.rank}` : '';
    const profile = e.profile || {};
    const changed = prevScores[e.playerId] && prevScores[e.playerId] !== e.score.toLocaleString();

    return `<tr data-player="${e.playerId}" class="${changed ? 'row-updated' : ''}">
      <td class="rank-cell ${rankClass}">${rankLabel}</td>
      <td class="player-avatar">${profile.avatar || '❓'}</td>
      <td class="player-nick ${isMe ? 'is-me' : ''}">${escHtml(profile.nick || 'Unknown')}</td>
      <td class="score-cell">${e.score.toLocaleString()}</td>
      <td>${profile.gamesPlayed ?? '—'}</td>
      <td>${profile.wins ?? '—'}</td>
    </tr>`;
  }).join('');
}

/* ── Weekly TTL countdown ── */
function startTTLCountdown(ttlSeconds) {
  if (ttlInterval) clearInterval(ttlInterval);
  let remaining = ttlSeconds;

  function render() {
    if (remaining <= 0) {
      document.getElementById('ttl-display').textContent = 'Wygasło!';
      clearInterval(ttlInterval);
      ttlLocked = false;
      return;
    }
    const d = Math.floor(remaining / 86400);
    const h = Math.floor((remaining % 86400) / 3600);
    const m = Math.floor((remaining % 3600) / 60);
    const s = remaining % 60;
    document.getElementById('ttl-display').textContent =
      `${d}d ${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
    remaining--;
  }
  render();
  ttlInterval = setInterval(render, 1000);
}

/* ── Redis command log ── */
function logCmd(cmd, args) {
  const ul = document.getElementById('cmd-log');
  const li = document.createElement('li');
  li.innerHTML = `<span class="cmd-time">${new Date().toLocaleTimeString()}</span>
                  <span class="cmd-text">${escHtml(cmd)} <span style="color:#e2e8f0">${escHtml(args)}</span></span>`;
  ul.prepend(li);
  while (ul.children.length > 50) ul.removeChild(ul.lastChild);
}

/* ── Demo TTL buttons ── */
document.querySelectorAll('.btn-ttl').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const seconds = parseInt(btn.dataset.seconds);
    try {
      logCmd('EXPIRE', `leaderboard:weekly:... ${seconds}`);
      const res = await fetch('/api/demo/set-ttl', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seconds }),
      });
      const data = await res.json();
      if (!res.ok) return alert(data.error);
      ttlLocked = true;
      startTTLCountdown(seconds);
    } catch (err) {
      alert('Błąd: ' + err.message);
    }
  });
});

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
