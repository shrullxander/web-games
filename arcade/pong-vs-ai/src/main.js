// PONG VS AI — a neon rally game. You (left, lime) against the machine
// (right, magenta). First to 7 takes the match. The ball gets faster every
// rally, and the AI gets sharper as the score climbs — pick your difficulty
// on the menu: 1 Chill, 2 Classic, 3 Pro. One file, no libraries, no network.
// ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const WIN_SCORE = 7;
const PADDLE_W = 16, PADDLE_H = 118;
const PLAYER_X = 56, AI_X = FIELD.w - 56 - PADDLE_W;
const BALL_R = 11;
const WINS_KEY = 'pongvsai.wins', LOSSES_KEY = 'pongvsai.losses', RALLY_KEY = 'pongvsai.bestRally';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const DIFFS = {
  chill:   { label: 'CHILL',   aiSpeed: 390, aiError: 96, aiReact: 0.24, ballStart: 470, aiColor: '#ff8fb0' },
  classic: { label: 'CLASSIC', aiSpeed: 530, aiError: 48, aiReact: 0.13, ballStart: 540, aiColor: '#ff5ad0' },
  pro:     { label: 'PRO',     aiSpeed: 680, aiError: 18, aiReact: 0.06, ballStart: 610, aiColor: '#ff2e88' },
};
const DIFF_ORDER = ['chill', 'classic', 'pro'];
const SHAPES = {
  paddle: { type: 'square', from: 340, to: 520, gain: 0.09, time: 0.07 },
  wall:   { type: 'sine', from: 520, to: 380, gain: 0.05, time: 0.06 },
  score:  { type: 'sawtooth', from: 420, to: 90, gain: 0.13, time: 0.45 },
  concede:{ type: 'sawtooth', from: 300, to: 60, gain: 0.11, time: 0.4 },
  tick:   { type: 'square', from: 880, to: 880, gain: 0.06, time: 0.06 },
  go:     { type: 'triangle', from: 660, to: 1320, gain: 0.1, time: 0.22 },
  fanfare:{ type: 'triangle', from: 523, to: 1046, gain: 0.1, time: 0.6 },
};
function createAudio() {
  let ctx = null, muted = false;
  function unlock() { if (ctx) return; try { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); } catch { ctx = null; } }
  function play(name, pitch) {
    const sh = SHAPES[name]; if (!sh || !ctx || muted) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    const mul = pitch || 1;
    o.type = sh.type; o.frequency.setValueAtTime(sh.from * mul, now);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, sh.to * mul), now + sh.time);
    g.gain.setValueAtTime(sh.gain, now); g.gain.exponentialRampToValueAtTime(0.0001, now + sh.time);
    o.connect(g).connect(ctx.destination); o.start(now); o.stop(now + sh.time + 0.02);
  }
  function fanfare(win) {
    if (!ctx || muted) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const notes = win ? [523, 659, 784, 1046] : [392, 330, 262, 196];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = f;
      const t = now + i * 0.12;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.55);
    });
  }
  return { unlock, play, fanfare, toggleMute() { muted = !muted; return muted; }, isMuted: () => muted };
}
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function createWorld() {
  const state = {
    player: { y: FIELD.h / 2 - PADDLE_H / 2, vy: 0, targetY: null },
    ai: { y: FIELD.h / 2 - PADDLE_H / 2, targetY: FIELD.h / 2, reactT: 0, err: 0 },
    ball: { x: FIELD.w / 2, y: FIELD.h / 2, vx: 0, vy: 0, speed: 0, spin: 0 },
    trail: [], particles: [], texts: [], stars: [], confetti: [],
    pScore: 0, aScore: 0, rally: 0, bestRally: 0, topSpeed: 0,
    serveT: 0, serveDir: 1, serveCount: 0, lastScorer: 'player',
    shake: 0, flash: 0, flashColor: '255,255,255',
    banner: 0, bannerText: '', time: 0, over: false, winner: null,
    difficulty: 'classic', serveAnnounce: '',
  };
  for (let i = 0; i < 70; i++) {
    state.stars.push({ x: Math.random() * FIELD.w, y: Math.random() * FIELD.h, r: 0.6 + Math.random() * 1.8, ph: Math.random() * TAU, sp: 0.4 + Math.random() * 1.4 });
  }
  return state;
}
function diffOf(w) { return DIFFS[w.difficulty]; }
function burst(w, x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, v = speed * (0.4 + Math.random() * 0.8);
    w.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 2 + Math.random() * 3.5, color, life: 0.5 + Math.random() * 0.35, max: 0.85, kind: 'spark' });
  }
}
function addText(w, x, y, str, color, big) {
  w.texts.push({ x, y, str, color, life: 1.0, max: 1.0, big: !!big });
}
function serveBall(w, audio) {
  const d = diffOf(w);
  w.ball.x = FIELD.w / 2; w.ball.y = FIELD.h / 2;
  const ang = (Math.random() - 0.5) * 0.7;
  w.ball.speed = d.ballStart;
  w.ball.vx = Math.cos(ang) * w.ball.speed * w.serveDir;
  w.ball.vy = Math.sin(ang) * w.ball.speed;
  w.ball.spin = 0;
  w.rally = 0;
  w.serveT = 0;
  w.trail.length = 0;
}
function startServe(w, dir, announce) {
  w.serveDir = dir;
  w.serveAnnounce = announce;
  w.serveCount = 3;
  w.serveT = 0.9;
  w.ball.x = FIELD.w / 2; w.ball.y = FIELD.h / 2; w.ball.vx = 0; w.ball.vy = 0;
  w.trail.length = 0;
}
function paddleHit(w, audio, paddle, isPlayer) {
  const p = w.ball;
  const py = paddle.y + PADDLE_H / 2;
  const rel = clamp((p.y - py) / (PADDLE_H / 2), -1, 1);
  const maxAng = Math.PI / 3; // 60 degrees
  const ang = rel * maxAng;
  p.speed = Math.min(p.speed * 1.045 + 12, 1180);
  w.topSpeed = Math.max(w.topSpeed, p.speed);
  const dir = isPlayer ? 1 : -1;
  p.vx = Math.cos(ang) * p.speed * dir;
  p.vy = Math.sin(ang) * p.speed + paddle.vy * 0.25;
  // keep a healthy horizontal component so rallies never go vertical
  if (Math.abs(p.vx) < p.speed * 0.45) {
    p.vx = Math.sign(p.vx || dir) * p.speed * 0.45;
    const vyMax = Math.sqrt(Math.max(0, p.speed * p.speed - p.vx * p.vx));
    p.vy = clamp(p.vy, -vyMax, vyMax);
  }
  w.rally++;
  w.bestRally = Math.max(w.bestRally, w.rally);
  const hx = isPlayer ? PLAYER_X + PADDLE_W + BALL_R : AI_X - BALL_R;
  burst(w, hx, p.y, isPlayer ? '#b6ff5a' : '#ff5ad0', isPlayer ? 14 : 10, 240);
  audio.play('paddle', 1 + Math.min(w.rally, 16) * 0.035);
  if (w.rally > 0 && w.rally % 10 === 0) {
    w.banner = 1.5; w.bannerText = w.rally + ' HIT RALLY!';
  }
}
function scorePoint(w, audio, scorer) {
  const d = diffOf(w);
  if (scorer === 'player') {
    w.pScore++;
    w.flash = 0.3; w.flashColor = '182,255,90'; w.shake = 10;
    burst(w, FIELD.w / 2, FIELD.h / 2, '#b6ff5a', 26, 320);
    addText(w, FIELD.w / 2, FIELD.h / 2 - 60, 'POINT!  ' + w.pScore + ' – ' + w.aScore, '#b6ff5a', true);
    audio.play('score');
  } else {
    w.aScore++;
    w.flash = 0.3; w.flashColor = '255,42,136'; w.shake = 10;
    burst(w, FIELD.w / 2, FIELD.h / 2, '#ff5ad0', 26, 320);
    addText(w, FIELD.w / 2, FIELD.h / 2 - 60, 'AI SCORES  ' + w.pScore + ' – ' + w.aScore, '#ff5ad0', true);
    audio.play('concede');
  }
  w.lastScorer = scorer;
  if (w.pScore >= WIN_SCORE || w.aScore >= WIN_SCORE) {
    w.over = true;
    w.winner = scorer;
    return;
  }
  // serve toward the player who just conceded
  startServe(w, scorer === 'player' ? -1 : 1, scorer === 'player' ? 'YOUR SERVE' : 'AI SERVE');
  void d;
}
function predictY(w, fromX, fromY, vx, vy) {
  // where the ball will cross the AI paddle line, bouncing off top/bottom
  if (vx <= 0) return FIELD.h / 2;
  let x = fromX, y = fromY, t = (AI_X - fromX) / vx;
  if (t < 0) return FIELD.h / 2;
  y = fromY + vy * t;
  const span = FIELD.h - BALL_R * 2;
  let m = ((y - BALL_R) % (span * 2) + span * 2) % (span * 2);
  if (m > span) m = span * 2 - m;
  return BALL_R + m;
}
function updateAI(w, dt) {
  const d = diffOf(w);
  const ai = w.ai, b = w.ball;
  ai.reactT -= dt;
  const ballComing = b.vx > 0;
  if (ballComing && ai.reactT <= 0) {
    ai.reactT = d.aiReact;
    const errScale = 1 + w.rally * 0.02;
    ai.err = (Math.random() - 0.5) * 2 * d.aiError * errScale;
    ai.targetY = predictY(w, b.x, b.y, b.vx, b.vy) + ai.err;
  } else if (!ballComing) {
    // drift back to centre while the ball is on the player's side
    ai.targetY = FIELD.h / 2 + Math.sin(w.time * 0.8) * 40;
  }
  const center = ai.y + PADDLE_H / 2;
  const diff = ai.targetY - center;
  const step = clamp(diff, -d.aiSpeed * dt, d.aiSpeed * dt);
  ai.y = clamp(ai.y + step, 8, FIELD.h - PADDLE_H - 8);
}
function update(w, dt, audio, status) {
  w.time += dt;
  if (w.shake > 0) w.shake = Math.max(0, w.shake - dt * 34);
  if (w.flash > 0) w.flash = Math.max(0, w.flash - dt * 1.8);
  if (w.banner > 0) w.banner -= dt;
  for (const s of w.stars) s.ph += dt * s.sp;
  // serve countdown
  if (w.serveT > 0) {
    const prev = Math.ceil(w.serveT * 3.33);
    w.serveT -= dt;
    const now = Math.ceil(Math.max(0, w.serveT) * 3.33);
    if (now !== prev && now > 0) audio.play('tick');
    if (w.serveT <= 0) { serveBall(w, audio); audio.play('go'); }
  }
  // player paddle: keyboard velocity + mouse/touch target
  const p = w.player;
  const prevY = p.y;
  if (p.targetY != null) {
    const diff = p.targetY - PADDLE_H / 2 - p.y;
    p.y = clamp(p.y + clamp(diff, -900 * dt, 900 * dt), 8, FIELD.h - PADDLE_H - 8);
  }
  if (w.keys) {
    const kSpeed = 640;
    if (w.keys.up) p.y = clamp(p.y - kSpeed * dt, 8, FIELD.h - PADDLE_H - 8);
    if (w.keys.down) p.y = clamp(p.y + kSpeed * dt, 8, FIELD.h - PADDLE_H - 8);
  }
  p.vy = dt > 0 ? (p.y - prevY) / dt : 0;
  // AI paddle
  updateAI(w, dt);
  // ball
  const b = w.ball;
  if (b.vx !== 0) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.spin += dt * 6;
    w.trail.push({ x: b.x, y: b.y, life: 0.28, max: 0.28 });
    if (w.trail.length > 22) w.trail.shift();
    // top / bottom walls
    if (b.y - BALL_R < 8) { b.y = 8 + BALL_R; b.vy = Math.abs(b.vy); audio.play('wall'); burst(w, b.x, 8, '#8fd8ff', 6, 120); }
    if (b.y + BALL_R > FIELD.h - 8) { b.y = FIELD.h - 8 - BALL_R; b.vy = -Math.abs(b.vy); audio.play('wall'); burst(w, b.x, FIELD.h - 8, '#8fd8ff', 6, 120); }
    // player paddle
    if (b.vx < 0 && b.x - BALL_R <= PLAYER_X + PADDLE_W && b.x - BALL_R >= PLAYER_X - 14
      && b.y >= p.y - 4 && b.y <= p.y + PADDLE_H + 4) {
      b.x = PLAYER_X + PADDLE_W + BALL_R;
      paddleHit(w, audio, p, true);
    }
    // AI paddle
    const ai = w.ai;
    if (b.vx > 0 && b.x + BALL_R >= AI_X && b.x + BALL_R <= AI_X + PADDLE_W + 14
      && b.y >= ai.y - 4 && b.y <= ai.y + PADDLE_H + 4) {
      b.x = AI_X - BALL_R;
      paddleHit(w, audio, { y: ai.y, vy: 0 }, false);
    }
    // goals
    if (b.x < -30) scorePoint(w, audio, 'ai');
    else if (b.x > FIELD.w + 30) scorePoint(w, audio, 'player');
  }
  // particles
  for (const pt of w.particles) {
    pt.life -= dt;
    pt.x += (pt.vx || 0) * dt; pt.y += (pt.vy || 0) * dt;
    pt.vy = (pt.vy || 0) + 320 * dt;
  }
  w.particles = w.particles.filter((pt) => pt.life > 0);
  for (const t of w.trail) t.life -= dt;
  w.trail = w.trail.filter((t) => t.life > 0);
  for (const t of w.texts) { t.life -= dt; t.y -= 40 * dt; }
  w.texts = w.texts.filter((t) => t.life > 0);
  for (const c of w.confetti) {
    c.life -= dt; c.y += c.vy * dt; c.x += c.vx * dt; c.rot += c.vr * dt;
  }
  w.confetti = w.confetti.filter((c) => c.life > 0);
  if (w.over) return;
  void status;
}
function spawnConfetti(w, color) {
  for (let i = 0; i < 140; i++) {
    w.confetti.push({
      x: Math.random() * FIELD.w, y: -20 - Math.random() * 160,
      vx: (Math.random() - 0.5) * 60, vy: 90 + Math.random() * 160,
      rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 8,
      w: 6 + Math.random() * 8, h: 4 + Math.random() * 6,
      color: color || ['#b6ff5a', '#ff5ad0', '#8fd8ff', '#ffd23c'][i % 4],
      life: 3 + Math.random() * 2, max: 5,
    });
  }
}
function drawBackground(ctx, w) {
  const sky = ctx.createLinearGradient(0, 0, 0, FIELD.h);
  sky.addColorStop(0, '#0a0618'); sky.addColorStop(0.5, '#120a2e'); sky.addColorStop(1, '#0a0618');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  // stars
  for (const s of w.stars) {
    ctx.globalAlpha = 0.25 + 0.45 * Math.abs(Math.sin(s.ph));
    ctx.fillStyle = '#cfe8ff';
    ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // neon floor grid (perspective-ish glow lines)
  ctx.strokeStyle = 'rgba(139,124,255,0.10)'; ctx.lineWidth = 1;
  for (let i = 0; i < 12; i++) {
    const y = 90 + i * 52;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(FIELD.w, y); ctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const x = i * 80 + 40;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, FIELD.h); ctx.stroke();
  }
  // side glows: player lime (left) vs AI magenta (right)
  let g = ctx.createRadialGradient(0, FIELD.h / 2, 10, 0, FIELD.h / 2, 420);
  g.addColorStop(0, 'rgba(182,255,90,0.14)'); g.addColorStop(1, 'rgba(182,255,90,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 420, FIELD.h);
  g = ctx.createRadialGradient(FIELD.w, FIELD.h / 2, 10, FIELD.w, FIELD.h / 2, 420);
  g.addColorStop(0, 'rgba(255,42,136,0.14)'); g.addColorStop(1, 'rgba(255,42,136,0)');
  ctx.fillStyle = g; ctx.fillRect(FIELD.w - 420, 0, 420, FIELD.h);
  // centre line
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 3;
  ctx.setLineDash([18, 16]);
  ctx.beginPath(); ctx.moveTo(FIELD.w / 2, 84); ctx.lineTo(FIELD.w / 2, FIELD.h - 16); ctx.stroke();
  ctx.restore();
  // centre circle
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(FIELD.w / 2, FIELD.h / 2, 74, 0, TAU); ctx.stroke();
  // table frame
  ctx.strokeStyle = 'rgba(139,124,255,0.55)'; ctx.lineWidth = 3;
  ctx.shadowColor = '#8b7cff'; ctx.shadowBlur = 16;
  ctx.beginPath(); ctx.roundRect(6, 6, FIELD.w - 12, FIELD.h - 12, 18); ctx.stroke();
  ctx.shadowBlur = 0;
}
function drawPaddle(ctx, x, y, color, glow) {
  ctx.save();
  ctx.shadowColor = glow; ctx.shadowBlur = 22;
  const grad = ctx.createLinearGradient(x, y, x + PADDLE_W, y);
  grad.addColorStop(0, color); grad.addColorStop(1, '#ffffff');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.roundRect(x, y, PADDLE_W, PADDLE_H, 8); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.roundRect(x + 3, y + 8, 4, PADDLE_H - 16, 2); ctx.fill();
  ctx.restore();
}
function drawBall(ctx, w) {
  const b = w.ball;
  // trail
  for (const t of w.trail) {
    ctx.globalAlpha = clamp(t.life / t.max, 0, 1) * 0.45;
    ctx.fillStyle = '#8fd8ff';
    ctx.beginPath(); ctx.arc(t.x, t.y, BALL_R * (0.4 + 0.6 * (t.life / t.max)), 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (b.vx === 0 && w.serveT <= 0) return;
  ctx.save();
  ctx.shadowColor = '#8fd8ff'; ctx.shadowBlur = 26;
  const grad = ctx.createRadialGradient(b.x - 3, b.y - 4, 1, b.x, b.y, BALL_R + 2);
  grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.45, '#cfeeff'); grad.addColorStop(1, '#4aa8ff');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(b.x, b.y, BALL_R, 0, TAU); ctx.fill();
  ctx.restore();
  // spin seam
  ctx.save();
  ctx.translate(b.x, b.y); ctx.rotate(b.spin);
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(-BALL_R + 2, 0); ctx.lineTo(BALL_R - 2, 0); ctx.stroke();
  ctx.restore();
}
function drawHUD(ctx, w, career, muted) {
  // scoreboard bar
  ctx.fillStyle = 'rgba(8,6,20,0.6)';
  ctx.beginPath(); ctx.roundRect(FIELD.w / 2 - 250, 12, 500, 74, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(139,124,255,0.45)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(FIELD.w / 2 - 250, 12, 500, 74, 16); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = '900 40px ' + FONT;
  ctx.fillStyle = '#b6ff5a';
  ctx.fillText(String(w.pScore), FIELD.w / 2 - 150, 72);
  ctx.fillStyle = '#ff5ad0';
  ctx.fillText(String(w.aScore), FIELD.w / 2 + 150, 72);
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.font = '900 22px ' + FONT;
  ctx.fillText('–', FIELD.w / 2, 68);
  ctx.fillStyle = '#b9b3a4'; ctx.font = '700 13px ' + FONT;
  ctx.fillText('YOU', FIELD.w / 2 - 150, 30);
  ctx.fillText('AI · ' + diffOf(w).label, FIELD.w / 2 + 150, 30);
  ctx.fillStyle = '#f4efe4'; ctx.font = '700 15px ' + FONT;
  ctx.fillText('FIRST TO ' + WIN_SCORE, FIELD.w / 2, 30);
  // rally + speed
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8fd8ff'; ctx.font = '800 16px ' + FONT;
  ctx.fillText('RALLY ' + w.rally + (w.bestRally > 0 ? '   ·   BEST ' + w.bestRally : ''), 28, 44);
  ctx.fillStyle = '#b9b3a4'; ctx.font = '600 14px ' + FONT;
  ctx.fillText('BALL ' + Math.round(w.ball.speed) + ' px/s', 28, 66);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#b9b3a4'; ctx.font = '700 14px ' + FONT;
  ctx.fillText('W ' + career.wins + '  ·  L ' + career.losses, FIELD.w - 28, 44);
  ctx.fillText(muted ? 'M · sound off' : 'M · sound on', FIELD.w - 28, 66);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8b8578'; ctx.font = '600 13px ' + FONT;
  ctx.fillText('Mouse / touch / ↑ ↓ move · P pause · R restart', 28, FIELD.h - 16);
}
function drawServe(ctx, w) {
  if (w.serveT <= 0) return;
  const n = Math.ceil(w.serveT * 3.33);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4efe4'; ctx.font = '700 20px ' + FONT;
  ctx.fillText(w.serveAnnounce, FIELD.w / 2, FIELD.h / 2 - 90);
  ctx.fillStyle = '#ffd23c'; ctx.font = '900 72px Georgia, serif';
  ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = 24;
  ctx.fillText(String(Math.max(1, n)), FIELD.w / 2, FIELD.h / 2 + 20);
  ctx.shadowBlur = 0;
}
function drawMenu(ctx, w, career) {
  ctx.fillStyle = 'rgba(5,4,16,0.62)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#b6ff5a'; ctx.font = '900 72px Georgia, serif';
  ctx.shadowColor = '#b6ff5a'; ctx.shadowBlur = 30;
  ctx.fillText('PONG', FIELD.w / 2, 150);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ff5ad0'; ctx.font = '900 40px Georgia, serif';
  ctx.shadowColor = '#ff2e88'; ctx.shadowBlur = 22;
  ctx.fillText('— VS AI —', FIELD.w / 2, 200);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f4efe4'; ctx.font = '600 21px ' + FONT;
  ctx.fillText('Neon rally under the lights. First to ' + WIN_SCORE + ' takes the match —', FIELD.w / 2, 244);
  ctx.fillText('the ball gets faster with every return.', FIELD.w / 2, 272);
  // difficulty cards
  DIFF_ORDER.forEach((key, i) => {
    const d = DIFFS[key];
    const cx = FIELD.w / 2 + (i - 1) * 260;
    const cy = 330, cw = 230, ch = 118;
    const sel = w.difficulty === key;
    ctx.save();
    if (sel) { ctx.shadowColor = d.aiColor; ctx.shadowBlur = 24; }
    ctx.fillStyle = sel ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.04)';
    ctx.beginPath(); ctx.roundRect(cx - cw / 2, cy, cw, ch, 16); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = sel ? d.aiColor : 'rgba(255,255,255,0.25)'; ctx.lineWidth = sel ? 2.5 : 1.5;
    ctx.beginPath(); ctx.roundRect(cx - cw / 2, cy, cw, ch, 16); ctx.stroke();
    ctx.fillStyle = sel ? '#ffffff' : '#cfd3de'; ctx.font = '900 22px ' + FONT;
    ctx.fillText((i + 1) + '  ' + d.label, cx, cy + 36);
    ctx.fillStyle = '#b9b3a4'; ctx.font = '600 14px ' + FONT;
    ctx.fillText('AI speed ' + d.aiSpeed, cx, cy + 66);
    ctx.fillText('AI error ±' + d.aiError + 'px', cx, cy + 88);
    ctx.restore();
  });
  ctx.fillStyle = '#f5d67a'; ctx.font = '800 19px ' + FONT;
  ctx.fillText('Click a difficulty, or press 1 / 2 / 3 — then Space to start', FIELD.w / 2, 492);
  ctx.fillStyle = '#b9b3a4'; ctx.font = '600 16px ' + FONT;
  ctx.fillText('Mouse, touch drag, or ↑ / ↓ (W / S) to move your paddle', FIELD.w / 2, 522);
  ctx.fillText('P pause · R restart · M mute', FIELD.w / 2, 548);
  if (career.wins + career.losses > 0) {
    ctx.fillStyle = '#ffd23c'; ctx.font = '900 19px ' + FONT;
    ctx.fillText('CAREER  ' + career.wins + ' W – ' + career.losses + ' L   ·   BEST RALLY ' + career.bestRally, FIELD.w / 2, 592);
  }
  // pulsing start button
  const pulse = 1 + 0.04 * Math.sin(w.time * 3);
  ctx.save(); ctx.translate(FIELD.w / 2, 648); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#b6ff5a';
  ctx.beginPath(); ctx.roundRect(-160, -28, 320, 56, 28); ctx.fill();
  ctx.fillStyle = '#0d1a05'; ctx.font = '900 23px ' + FONT;
  ctx.fillText('▶  START  (Space)', 0, 8);
  ctx.restore();
}
function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(5,4,16,0.62)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4efe4'; ctx.font = '900 54px Georgia, serif';
  ctx.fillText('PAUSED', FIELD.w / 2, 330);
  ctx.fillStyle = '#b9b3a4'; ctx.font = '600 19px ' + FONT;
  ctx.fillText('P or Esc to resume · R to restart', FIELD.w / 2, 372);
}
function drawGameOver(ctx, w, career) {
  ctx.fillStyle = 'rgba(5,4,16,0.66)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  // confetti behind the panel
  for (const c of w.confetti) {
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
    ctx.globalAlpha = clamp(c.life / c.max, 0, 1);
    ctx.fillStyle = c.color; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  const won = w.winner === 'player';
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#b6ff5a' : '#ff5ad0'; ctx.font = '900 58px Georgia, serif';
  ctx.shadowColor = won ? '#b6ff5a' : '#ff2e88'; ctx.shadowBlur = 26;
  ctx.fillText(won ? 'YOU WIN!' : 'AI WINS', FIELD.w / 2, 190);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f4efe4'; ctx.font = '900 46px ' + FONT;
  ctx.fillText(w.pScore + '  –  ' + w.aScore, FIELD.w / 2, 262);
  ctx.fillStyle = '#b9b3a4'; ctx.font = '700 19px ' + FONT;
  ctx.fillText('Best rally ' + w.bestRally + ' hits   ·   Top ball speed ' + Math.round(w.topSpeed) + ' px/s   ·   ' + diffOf(w).label + ' difficulty', FIELD.w / 2, 306);
  ctx.fillText('Career  ' + career.wins + ' W – ' + career.losses + ' L', FIELD.w / 2, 336);
  if (won) {
    ctx.fillStyle = '#ffd23c'; ctx.font = '900 22px ' + FONT;
    ctx.fillText('★ THE MACHINE BOWS TO YOU ★', FIELD.w / 2, 384);
  } else {
    ctx.fillStyle = '#8fd8ff'; ctx.font = '700 19px ' + FONT;
    ctx.fillText('Rematch? The AI is already warming up…', FIELD.w / 2, 384);
  }
  const pulse = 1 + 0.04 * Math.sin(w.time * 3);
  ctx.save(); ctx.translate(FIELD.w / 2, 470); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#b6ff5a';
  ctx.beginPath(); ctx.roundRect(-160, -30, 320, 60, 30); ctx.fill();
  ctx.fillStyle = '#0d1a05'; ctx.font = '900 23px ' + FONT;
  ctx.fillText('↻  REMATCH  (R)', 0, 8);
  ctx.restore();
  ctx.fillStyle = '#8b8578'; ctx.font = '600 15px ' + FONT;
  ctx.fillText('or click anywhere to play again · 1 / 2 / 3 changes difficulty', FIELD.w / 2, 530);
}
function drawBanner(ctx, w) {
  if (w.banner <= 0) return;
  const a = clamp(w.banner / 0.4, 0, 1) * clamp((1.5 - w.banner) / 0.3 + 0.2, 0, 1);
  ctx.save(); ctx.globalAlpha = clamp(a, 0, 1); ctx.textAlign = 'center';
  ctx.font = '900 36px Georgia, serif';
  ctx.fillStyle = '#ffd23c'; ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = 18;
  ctx.fillText(w.bannerText, FIELD.w / 2, 150);
  ctx.restore();
}
function draw(ctx, w, scene, career, muted) {
  ctx.save();
  if (w.shake > 0) ctx.translate((Math.random() - 0.5) * w.shake, (Math.random() - 0.5) * w.shake);
  drawBackground(ctx, w);
  drawPaddle(ctx, PLAYER_X, w.player.y, '#b6ff5a', '#b6ff5a');
  drawPaddle(ctx, AI_X, w.ai.y, '#ff5ad0', '#ff2e88');
  drawBall(ctx, w);
  // particles
  for (const pt of w.particles) {
    ctx.globalAlpha = clamp(pt.life / pt.max, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // floating texts
  ctx.save(); ctx.textAlign = 'center';
  for (const t of w.texts) {
    ctx.globalAlpha = clamp(t.life / t.max, 0, 1);
    ctx.fillStyle = t.color;
    ctx.font = t.big ? '900 30px ' + FONT : '800 20px ' + FONT;
    ctx.fillText(t.str, t.x, t.y);
  }
  ctx.restore();
  if (w.flash > 0) {
    ctx.fillStyle = 'rgba(' + w.flashColor + ',' + (w.flash * 0.45).toFixed(3) + ')';
    ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  }
  ctx.restore();
  if (scene === 'play') { drawHUD(ctx, w, career, muted); drawServe(ctx, w); drawBanner(ctx, w); }
  else if (scene === 'menu') drawMenu(ctx, w, career);
  else if (scene === 'paused') { drawHUD(ctx, w, career, muted); drawPaused(ctx); }
  else if (scene === 'over') drawGameOver(ctx, w, career);
}
function loadNum(key) { try { return Number(window.localStorage.getItem(key)) || 0; } catch { return 0; } }
function saveNum(key, v) { try { window.localStorage.setItem(key, String(v)); } catch { /* private mode */ } }
function main() {
  const canvas = document.getElementById('game');
  const status = document.getElementById('status');
  const ctx = canvas.getContext('2d');
  const params = new URLSearchParams(window.location.search);
  const audio = createAudio();
  const career = { wins: loadNum(WINS_KEY), losses: loadNum(LOSSES_KEY), bestRally: loadNum(RALLY_KEY) };
  let scene = 'menu';
  const world = createWorld();
  world.keys = { up: false, down: false };
  let scale = 1, ox = 0, oy = 0;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    scale = Math.min(canvas.width / FIELD.w, canvas.height / FIELD.h);
    ox = (canvas.width - FIELD.w * scale) / 2;
    oy = (canvas.height - FIELD.h * scale) / 2;
  }
  window.addEventListener('resize', resize);
  resize();
  function toField(cx, cy) {
    const r = canvas.getBoundingClientRect();
    const px = (cx - r.left) * (canvas.width / r.width);
    const py = (cy - r.top) * (canvas.height / r.height);
    return { x: (px - ox) / scale, y: (py - oy) / scale };
  }
  function resetMatch() {
    const keepDiff = world.difficulty;
    const fresh = createWorld();
    for (const k of Object.keys(fresh)) world[k] = fresh[k];
    world.difficulty = keepDiff;
    world.keys = { up: false, down: false };
    world.bestRally = career.bestRally;
  }
  function startMatch() {
    resetMatch();
    scene = 'play';
    startServe(world, Math.random() < 0.5 ? 1 : -1, 'FIRST TO ' + WIN_SCORE);
    status.textContent = 'Rally! First to ' + WIN_SCORE + ' wins.';
  }
  function togglePause() {
    if (scene === 'play') { scene = 'paused'; status.textContent = 'Paused.'; }
    else if (scene === 'paused') { scene = 'play'; status.textContent = 'Rally!'; }
  }
  function finishMatch() {
    scene = 'over';
    career.bestRally = Math.max(career.bestRally, world.bestRally);
    saveNum(RALLY_KEY, career.bestRally);
    if (world.winner === 'player') { career.wins++; saveNum(WINS_KEY, career.wins); spawnConfetti(world); }
    else { career.losses++; saveNum(LOSSES_KEY, career.losses); }
    audio.fanfare(world.winner === 'player');
    status.textContent = (world.winner === 'player' ? 'You win ' : 'AI wins ') + world.pScore + '–' + world.aScore + '. Press R for a rematch.';
  }
  function pickDifficulty(cx, cy) {
    const f = toField(cx, cy);
    for (let i = 0; i < DIFF_ORDER.length; i++) {
      const cxCard = FIELD.w / 2 + (i - 1) * 260;
      if (f.x >= cxCard - 115 && f.x <= cxCard + 115 && f.y >= 330 && f.y <= 448) {
        world.difficulty = DIFF_ORDER[i];
        audio.unlock(); audio.play('tick');
        return true;
      }
    }
    return false;
  }
  function pointerMove(cx, cy) {
    const f = toField(cx, cy);
    world.player.targetY = clamp(f.y, 8 + PADDLE_H / 2, FIELD.h - 8 - PADDLE_H / 2);
  }
  canvas.addEventListener('mousedown', (e) => {
    e.preventDefault();
    audio.unlock();
    if (scene === 'menu') { if (!pickDifficulty(e.clientX, e.clientY)) startMatch(); return; }
    if (scene === 'over') { startMatch(); return; }
    if (scene !== 'play') return;
    pointerMove(e.clientX, e.clientY);
  });
  canvas.addEventListener('mousemove', (e) => { if (scene === 'play') pointerMove(e.clientX, e.clientY); });
  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    audio.unlock();
    const t = e.touches[0];
    if (scene === 'menu') { if (!pickDifficulty(t.clientX, t.clientY)) startMatch(); return; }
    if (scene === 'over') { startMatch(); return; }
    if (scene === 'play') pointerMove(t.clientX, t.clientY);
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    if (scene === 'play') { const t = e.touches[0]; pointerMove(t.clientX, t.clientY); }
  }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    if (e.code === 'ArrowUp' || e.code === 'KeyW') world.keys.up = true;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') world.keys.down = true;
    if (e.repeat) return;
    if (e.code === 'Space' || e.code === 'Enter') {
      audio.unlock();
      if (scene === 'menu' || scene === 'over') startMatch();
      return;
    }
    if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); return; }
    if (e.code === 'KeyR') { if (scene !== 'menu') startMatch(); return; }
    if (e.code === 'KeyM') { const m = audio.toggleMute(); status.textContent = m ? 'Sound off.' : 'Sound on.'; return; }
    if (scene === 'menu' && /^Digit[123]$/.test(e.code)) {
      world.difficulty = DIFF_ORDER[Number(e.code.slice(5)) - 1];
      audio.unlock(); audio.play('tick');
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') world.keys.up = false;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') world.keys.down = false;
  });
  // staged scenes for screenshots / tests
  const shot = params.get('shot');
  if (shot === 'play') {
    scene = 'play';
    world.pScore = 4; world.aScore = 3; world.rally = 12; world.bestRally = 12;
    world.ball.x = 760; world.ball.y = 300; world.ball.vx = 620; world.ball.vy = -180; world.ball.speed = 645;
    world.player.y = 300; world.ai.y = 260;
    world.trail.push({ x: 700, y: 330, life: 0.2, max: 0.28 }, { x: 640, y: 360, life: 0.12, max: 0.28 });
    burst(world, 780, 300, '#b6ff5a', 10, 200);
  } else if (shot === 'end') {
    scene = 'over'; world.pScore = 7; world.aScore = 5; world.winner = 'player';
    world.bestRally = 18; world.topSpeed = 940; world.over = true;
    spawnConfetti(world);
  }
  let last = performance.now();
  let acc = 0;
  let firstFrame = true;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    if (scene === 'play') {
      acc += dt;
      while (acc >= STEP) { update(world, STEP, audio, status); acc -= STEP; if (world.over) { finishMatch(); break; } }
    } else if (scene === 'menu' || scene === 'over' || scene === 'paused') {
      world.time += dt;
      for (const c of world.confetti) { c.life -= dt; c.y += c.vy * dt; c.x += c.vx * dt; c.rot += c.vr * dt; }
      world.confetti = world.confetti.filter((c) => c.life > 0);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#04060f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    draw(ctx, world, scene, career, audio.isMuted());
    if (firstFrame) { firstFrame = false; window.__shotReady = true; }
  }
  window.__state = function () {
    return {
      scene, pScore: world.pScore, aScore: world.aScore,
      rally: world.rally, bestRally: Math.max(career.bestRally, world.bestRally),
      ballSpeed: Math.round(world.ball.speed),
      ballX: Math.round(world.ball.x), ballY: Math.round(world.ball.y),
      difficulty: world.difficulty, serveT: Math.round(world.serveT * 100) / 100,
      wins: career.wins, losses: career.losses, over: world.over, winner: world.winner,
    };
  };
  requestAnimationFrame(frame);
}
main();
