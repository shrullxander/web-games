// Penalty Shootout — aim + timing arcade game.
// Five rounds: you shoot, then you keep goal against the CPU. Sudden death
// if tied. Hold to charge power (sweet spot glows), mind the wind, pick your
// corner — then read the CPU shooter and dive. Canvas + WebAudio, no deps.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const W = 960, H = 540;
const GOAL = { x: 230, y: 118, w: 500, h: 212 };
const BALL_HOME = { x: 480, y: 472 };
const REDUCED = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();

const DIFFS = {
  amateur: { label: 'Amateur', read: 0.22, err: 92, reach: 54, aiMiss: 0.16, aiCorner: 0.45, runup: 2.6 },
  pro:     { label: 'Pro',     read: 0.42, err: 64, reach: 62, aiMiss: 0.09, aiCorner: 0.68, runup: 2.2 },
  legend:  { label: 'Legend',  read: 0.60, err: 42, reach: 70, aiMiss: 0.04, aiCorner: 0.86, runup: 1.8 },
};
const BEST_KEY = 'penalty-shootout-best-v1';
const MUTE_KEY = 'penalty-shootout-muted';

let view = { scale: 1, ox: 0, oy: 0, dpr: 1 };
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
  view.dpr = dpr;
  view.scale = Math.min(innerWidth / W, innerHeight / H);
  view.ox = (innerWidth - W * view.scale) / 2;
  view.oy = (innerHeight - H * view.scale) / 2;
}
addEventListener('resize', resize); resize();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function loadBest() { try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch { return {}; } }
function saveBest(b) { try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch { /* private mode */ } }

// ---------------- audio (all synthesized) ----------------
let audio = null, muted = false;
try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { muted = false; }
function ensureAudio() {
  if (audio) { if (audio.state === 'suspended') audio.resume(); return; }
  try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; }
}
function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
  if (!audio || muted) return;
  const t0 = audio.currentTime + delay;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(audio.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noiseBurst(dur, vol, filterFreq, delay = 0, type = 'lowpass') {
  if (!audio || muted) return;
  const t0 = audio.currentTime + delay;
  const len = Math.max(1, Math.floor(audio.sampleRate * dur));
  const buf = audio.createBuffer(1, len, audio.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audio.createBufferSource(); src.buffer = buf;
  const f = audio.createBiquadFilter(); f.type = type; f.frequency.value = filterFreq;
  const g = audio.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(audio.destination); src.start(t0);
}
const sfx = {
  click: () => tone(660, 0.07, 'triangle', 0.10),
  kick: () => { tone(120, 0.16, 'sine', 0.34, 48); noiseBurst(0.09, 0.20, 900); },
  post: () => { tone(1180, 0.5, 'triangle', 0.16, 1140); tone(1770, 0.34, 'sine', 0.08); },
  goal: () => { noiseBurst(1.1, 0.30, 1600); [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.28, 'triangle', 0.13, null, i * 0.09)); },
  save: () => { noiseBurst(0.7, 0.24, 1300); tone(392, 0.2, 'triangle', 0.12); tone(587, 0.3, 'triangle', 0.12, null, 0.1); },
  groan: () => { noiseBurst(0.8, 0.16, 600); tone(220, 0.45, 'sawtooth', 0.045, 165); },
  whistle: (n = 1) => { for (let i = 0; i < n; i++) tone(2350, 0.16, 'square', 0.05, 2280, i * 0.22); },
  charge: (p) => tone(240 + p * 520, 0.06, 'sine', 0.045),
};
function toggleMute() {
  muted = !muted;
  try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* ignore */ }
  announce(muted ? 'Sound off' : 'Sound on');
}
function announce(msg) { if (statusEl) statusEl.textContent = msg; }

// ---------------- state ----------------
const S = {
  mode: 'menu',           // menu | aim | charge | flight | result | saveAim | saveFlight | over
  paused: false,
  diff: 'pro',
  round: 1,
  you: 0, cpu: 0,
  points: 0, streak: 0,
  history: [],            // {who:'you'|'cpu', scored:bool}
  aim: { x: 330, y: 175 },
  power: 0, charging: false, chargeDir: 1,
  wind: 0,
  ball: { x: BALL_HOME.x, y: BALL_HOME.y, r: 26, rot: 0 },
  flight: null,           // {from,to,t,dur,outcome,who,keeperTo,perfect}
  keeper: { x: 480, y: 330, diveX: 480, diveY: 250, diveT: 0, kit: '#ffcf3f' },
  runupT: 0, aiTarget: null, playerDive: null, telegraph: 0,
  banner: '', bannerSub: '', bannerT: 0, bannerKind: '',
  particles: [], shake: 0, netRipple: 0, time: 0,
  lastResult: '', newBest: false,
};
let buttons = [];

// crowd: pre-generated twinkling dots + a few flags
const crowd = [];
for (let i = 0; i < 900; i++) {
  crowd.push({ x: Math.random() * W, y: 26 + Math.random() * 74, r: rand(1.1, 2.4),
    hue: pick(['#ffd9a0', '#a8c8ff', '#ffb3c8', '#c6f232', '#ffffff', '#8b7cff']),
    ph: Math.random() * Math.PI * 2 });
}
const confettiColors = ['#c6f232', '#ffd23f', '#ff5a7a', '#4ac8ff', '#8b7cff', '#ffffff'];

function burst(x, y, n, colors, speed = 260, grav = 520, life = 0.9) {
  if (REDUCED) n = Math.min(n, 8);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = rand(speed * 0.25, speed);
    S.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120,
      life: rand(life * 0.5, life), maxLife: life, r: rand(2, 4.6),
      color: pick(colors), grav, rect: Math.random() < 0.5, rot: Math.random() * 6.28 });
  }
}

function resetKick() {
  S.ball = { x: BALL_HOME.x, y: BALL_HOME.y, r: 26, rot: 0 };
  S.keeper = { x: 480, y: GOAL.y + GOAL.h, diveX: 480, diveY: 250, diveT: 0,
    kit: S.mode === 'saveAim' || S.mode === 'saveFlight' ? '#c6f232' : '#ffcf3f' };
  S.power = 0; S.charging = false; S.flight = null; S.playerDive = null;
}
function newWind() { S.wind = pick([-2, -1, -1, 0, 0, 0, 1, 1, 2]); }

function startMatch(diff) {
  if (diff && DIFFS[diff]) S.diff = diff;
  S.round = 1; S.you = 0; S.cpu = 0; S.points = 0; S.streak = 0;
  S.history = []; S.paused = false; S.newBest = false; S.lastResult = '';
  S.aim = { x: 330, y: 175 };
  newWind(); S.mode = 'aim'; resetKick();
  S.keeper.kit = '#ffcf3f';
  sfx.whistle(1);
  announce('Match started. Round 1: your kick. Aim, hold to charge, release to shoot.');
}
function toMenu() { S.mode = 'menu'; S.paused = false; resetKick(); S.keeper.kit = '#ffcf3f'; }

function zoneCenter(zx, zy) {
  return { x: GOAL.x + GOAL.w * (zx + 0.5) / 3, y: GOAL.y + GOAL.h * (zy + 0.5) / 2 };
}

// ---------------- shooting (player) ----------------
function beginCharge() {
  if (S.mode !== 'aim' || S.paused) return;
  ensureAudio();
  S.mode = 'charge'; S.charging = true; S.power = 0; S.chargeDir = 1;
}
function releaseShot() {
  if (S.mode !== 'charge') return;
  S.charging = false;
  const d = DIFFS[S.diff], p = S.power;
  // wind drift + overpower sky / weak dip
  const target = { x: S.aim.x + S.wind * 16 * p, y: S.aim.y };
  if (p > 0.92) { target.y -= (p - 0.92) * 620; target.x += rand(-26, 26); }
  if (p < 0.30) target.y += (0.30 - p) * 90;
  const perfect = p >= 0.55 && p <= 0.82;
  // keeper read
  let dive;
  if (Math.random() < d.read) {
    dive = { x: target.x + rand(-d.err, d.err), y: target.y + rand(-d.err * 0.7, d.err * 0.7) };
  } else {
    dive = zoneCenter(Math.floor(rand(0, 3)), Math.floor(rand(0, 2)));
    dive.x += rand(-40, 40); dive.y += rand(-26, 26);
  }
  dive.x = clamp(dive.x, GOAL.x - 30, GOAL.x + GOAL.w + 30);
  dive.y = clamp(dive.y, GOAL.y - 10, GOAL.y + GOAL.h);
  const outcome = judgeShot(target, dive, d.reach - p * 16 + (perfect ? -8 : 0));
  S.flight = { from: { ...BALL_HOME }, to: target, t: 0, dur: lerp(0.78, 0.42, p),
    outcome, who: 'you', keeperTo: dive, perfect, power: p };
  S.mode = 'flight';
  sfx.kick();
  burst(BALL_HOME.x, BALL_HOME.y + 16, 16, ['#b8e986', '#7ec850', '#e8ffd0'], 180, 420, 0.6);
}
function judgeShot(target, glove, reach) {
  const inX = target.x > GOAL.x + 8 && target.x < GOAL.x + GOAL.w - 8;
  const inY = target.y > GOAL.y + 8 && target.y < GOAL.y + GOAL.h;
  const nearPost = (Math.abs(target.x - GOAL.x) < 13 || Math.abs(target.x - (GOAL.x + GOAL.w)) < 13) && target.y < GOAL.y + GOAL.h + 6 && target.y > GOAL.y - 14;
  const nearBar = Math.abs(target.y - GOAL.y) < 13 && target.x > GOAL.x - 10 && target.x < GOAL.x + GOAL.w + 10;
  if ((nearPost || nearBar) && !(inX && inY && Math.abs(target.y - GOAL.y) > 16)) return 'post';
  if (!inX || !inY) return 'miss';
  // top bins / corners are harder to reach
  const cornerness = Math.abs(target.x - 480) / 250 * 0.6 + (1 - (target.y - GOAL.y) / GOAL.h) * 0.4;
  if (dist(target, glove) < reach * (1 - cornerness * 0.38)) return 'saved';
  return 'goal';
}

// ---------------- saving (CPU shoots) ----------------
function startSavePhase() {
  const d = DIFFS[S.diff];
  S.mode = 'saveAim'; resetKick(); S.keeper.kit = '#c6f232';
  S.runupT = d.runup; S.telegraph = rand(-1, 1);
  // AI placement: corners by difficulty, occasional miss/post
  const roll = Math.random();
  if (roll < d.aiMiss * 0.55) {
    S.aiTarget = { x: pick([GOAL.x - rand(24, 70), GOAL.x + GOAL.w + rand(24, 70)]), y: rand(GOAL.y + 30, GOAL.y + 150) };
  } else if (roll < d.aiMiss) {
    S.aiTarget = { x: pick([GOAL.x + rand(-6, 6), GOAL.x + GOAL.w + rand(-6, 6)]), y: rand(GOAL.y + 24, GOAL.y + 130) };
  } else if (Math.random() < d.aiCorner) {
    const left = Math.random() < 0.5, top = Math.random() < 0.55;
    S.aiTarget = { x: left ? GOAL.x + rand(26, 92) : GOAL.x + GOAL.w - rand(26, 92),
                   y: top ? GOAL.y + rand(24, 74) : GOAL.y + GOAL.h - rand(24, 66) };
  } else {
    S.aiTarget = { x: rand(GOAL.x + 90, GOAL.x + GOAL.w - 90), y: rand(GOAL.y + 40, GOAL.y + GOAL.h - 30) };
  }
  announce('CPU to shoot. Move to your spot and click, tap or press Space to dive.');
}
function commitDive(point) {
  if (S.mode !== 'saveAim' || S.paused) return;
  ensureAudio();
  S.playerDive = { x: clamp(point.x, GOAL.x - 40, GOAL.x + GOAL.w + 40),
                   y: clamp(point.y, GOAL.y - 16, GOAL.y + GOAL.h) };
  launchAiShot();
}
function launchAiShot() {
  const glove = S.playerDive || { x: 480, y: 252 };
  const outcome = judgeShot(S.aiTarget, glove, 84);
  S.flight = { from: { ...BALL_HOME }, to: { ...S.aiTarget }, t: 0, dur: 0.5,
    outcome, who: 'cpu', keeperTo: glove, perfect: false, power: 0.75 };
  S.mode = 'saveFlight';
  sfx.kick();
}

// ---------------- resolution ----------------
function resolveFlight() {
  const f = S.flight; if (!f) return;
  const scored = f.outcome === 'goal';
  S.history.push({ who: f.who, scored });
  if (f.who === 'you') {
    if (scored) {
      S.you++; S.streak++;
      const corner = Math.round(Math.abs(f.to.x - 480) / 250 * 60);
      const gained = 100 + corner + (f.perfect ? 40 : 0) + Math.min(50, (S.streak - 1) * 15);
      S.points += gained;
      showBanner(f.perfect ? 'TOP CLASS!' : pick(['GOAL!', 'BURIED IT!', 'NO CHANCE!']),
        '+' + gained + ' pts' + (f.perfect ? ' · perfect power' : ''), 'goal');
      sfx.goal(); S.netRipple = 1;
      burst(f.to.x, f.to.y, 90, confettiColors, 340, 460, 1.25);
      if (!REDUCED) S.shake = 5;
    } else {
      S.streak = 0;
      showBanner(f.outcome === 'saved' ? 'SAVED!' : f.outcome === 'post' ? 'OFF THE WOODWORK!' : 'WIDE!',
        f.outcome === 'saved' ? 'The keeper read it' : f.power > 0.92 ? 'Too much power!' : 'So close', 'bad');
      if (f.outcome === 'post') { sfx.post(); burst(f.to.x, f.to.y, 22, ['#ffffff', '#ffd23f'], 220, 380, 0.6); }
      sfx.groan();
    }
  } else {
    if (scored) {
      S.cpu++; S.streak = 0;
      showBanner('CPU SCORES', 'Pick a side earlier next time', 'bad');
      sfx.groan(); S.netRipple = 1;
    } else if (f.outcome === 'saved') {
      S.streak++;
      const gained = 90 + Math.min(50, (S.streak - 1) * 15);
      S.points += gained;
      showBanner(pick(['WHAT A SAVE!', 'DENIED!', 'STRONG WRISTS!']), '+' + gained + ' pts', 'goal');
      sfx.save();
      burst(f.to.x, f.to.y, 70, ['#c6f232', '#ffffff', '#4ac8ff'], 300, 440, 1.1);
    } else {
      showBanner(f.outcome === 'post' ? 'OFF THE POST!' : 'CPU MISSES!', 'No points, but no damage', 'goal');
      if (f.outcome === 'post') sfx.post();
      sfx.save();
    }
  }
  S.lastResult = f.who + ':' + f.outcome;
  announce(S.banner + ' Score: you ' + S.you + ', CPU ' + S.cpu + '.');
  S.mode = 'result'; S.bannerT = 1.55;
}
function showBanner(main, sub, kind) { S.banner = main; S.bannerSub = sub; S.bannerKind = kind; }

function nextStep() {
  const last = S.history[S.history.length - 1];
  if (last && last.who === 'you') { startSavePhase(); return; }
  // both kicked this round
  if (S.round >= 5 && S.you !== S.cpu) { endMatch(); return; }
  S.round++;
  newWind();
  S.mode = 'aim'; resetKick(); S.keeper.kit = '#ffcf3f';
  announce((S.round > 5 ? 'Sudden death, round ' + S.round : 'Round ' + S.round) + ': your kick.');
}
function endMatch() {
  S.mode = 'over';
  const won = S.you > S.cpu;
  if (won) S.points += 250;
  const best = loadBest();
  const key = S.diff;
  if (!best[key] || S.points > best[key]) { best[key] = S.points; saveBest(best); S.newBest = true; }
  sfx.whistle(3);
  if (won) { sfx.goal(); for (let i = 0; i < 3; i++) burst(240 + i * 240, 190, 80, confettiColors, 380, 420, 1.5); }
  announce(won ? 'You win the shootout ' + S.you + ' to ' + S.cpu + '!' : 'CPU wins ' + S.cpu + ' to ' + S.you + '.');
}

// ---------------- update ----------------
function update(dt) {
  S.time += dt;
  S.particles = S.particles.filter(p => (p.life -= dt) > 0);
  for (const p of S.particles) { p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += dt * 6; }
  if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 14);
  if (S.netRipple > 0) S.netRipple = Math.max(0, S.netRipple - dt * 1.6);
  if (S.paused) return;

  if (S.mode === 'charge') {
    S.power += S.chargeDir * dt / 1.05;
    if (S.power >= 1) { S.power = 1; S.chargeDir = -1; }
    if (S.power <= 0) { S.power = 0; S.chargeDir = 1; }
    if (Math.random() < 0.35) sfx.charge(S.power);
  }
  if (S.mode === 'saveAim') {
    S.runupT -= dt;
    if (S.runupT <= 0) launchAiShot();
  }
  if ((S.mode === 'flight' || S.mode === 'saveFlight') && S.flight) {
    const f = S.flight;
    f.t += dt / f.dur;
    const t = clamp(f.t, 0, 1), e = 1 - Math.pow(1 - t, 2.2);
    // slight curve against the wind for player shots
    const curve = f.who === 'you' ? Math.sin(t * Math.PI) * S.wind * 7 : Math.sin(t * Math.PI) * S.telegraph * 10;
    S.ball.x = lerp(f.from.x, f.to.x, e) + curve;
    S.ball.y = lerp(f.from.y, f.to.y, e) - Math.sin(t * Math.PI) * 26;
    S.ball.r = lerp(26, 11.5, e);
    S.ball.rot += dt * 14;
    S.keeper.diveT = clamp(t * 1.25, 0, 1);
    S.keeper.diveX = f.keeperTo.x; S.keeper.diveY = f.keeperTo.y;
    if (t > 0.25 && Math.random() < 0.8)
      S.particles.push({ x: S.ball.x, y: S.ball.y, vx: rand(-16, 16), vy: rand(-8, 26),
        life: 0.34, maxLife: 0.34, r: rand(1.6, 3.2), color: '#ffffff', grav: 0, rect: false, rot: 0 });
    if (f.t >= 1) {
      // deflection / net settle
      if (f.outcome === 'saved') burst(f.to.x, f.to.y, 18, ['#ffffff', '#c6f232'], 200, 360, 0.55);
      resolveFlight();
    }
  }
  if (S.mode === 'result') {
    S.bannerT -= dt;
    if (S.bannerT <= 0) nextStep();
  }
}

// ---------------- drawing helpers ----------------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(str, x, y, size, color, align = 'center', weight = 800, font = 'system-ui,sans-serif') {
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.font = weight + ' ' + size + 'px ' + font;
  ctx.fillText(str, x, y);
}
function button(id, x, y, w, h, label, opts = {}) {
  buttons.push({ id, x, y, w, h });
  const active = !!opts.active;
  ctx.save();
  ctx.shadowColor = active ? 'rgba(198,242,50,.55)' : 'rgba(0,0,0,.4)';
  ctx.shadowBlur = active ? 18 : 8; ctx.shadowOffsetY = 3;
  const g = ctx.createLinearGradient(x, y, x, y + h);
  if (active) { g.addColorStop(0, '#d9ff5e'); g.addColorStop(1, '#a8d81e'); }
  else if (opts.primary) { g.addColorStop(0, '#8b7cff'); g.addColorStop(1, '#6a4fe0'); }
  else { g.addColorStop(0, 'rgba(38,42,58,.95)'); g.addColorStop(1, 'rgba(24,27,40,.95)'); }
  rr(x, y, w, h, h / 2); ctx.fillStyle = g; ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = active ? '#eaffb0' : 'rgba(255,255,255,.22)'; ctx.lineWidth = 1.4; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, opts.size || 17, active ? '#16210a' : '#ffffff');
  ctx.restore();
}

function drawStadium() {
  // night sky + stands
  let g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0a1026'); g.addColorStop(0.28, '#14224a'); g.addColorStop(0.55, '#0d2b26'); g.addColorStop(1, '#071a12');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // roof arc + floodlight glows
  ctx.fillStyle = 'rgba(10,14,30,.85)';
  ctx.beginPath(); ctx.ellipse(480, -120, 720, 190, 0, 0, Math.PI * 2); ctx.fill();
  for (const fx of [96, 864]) {
    const rg = ctx.createRadialGradient(fx, 52, 4, fx, 52, 300);
    rg.addColorStop(0, 'rgba(255,246,200,.55)'); rg.addColorStop(0.25, 'rgba(255,240,180,.16)'); rg.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = rg; ctx.fillRect(fx - 300, 0, 600, 380);
    ctx.fillStyle = '#fff6d8';
    for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) { ctx.beginPath(); ctx.arc(fx - 27 + c * 18, 44 + r * 16, 5, 0, 6.29); ctx.fill(); }
    // light cone
    ctx.fillStyle = 'rgba(255,246,200,.05)';
    ctx.beginPath(); ctx.moveTo(fx - 34, 60); ctx.lineTo(fx + 34, 60);
    ctx.lineTo(fx + (fx < 480 ? 330 : -330), 430); ctx.lineTo(fx + (fx < 480 ? 60 : -60), 430); ctx.closePath(); ctx.fill();
  }
  // crowd
  for (const c of crowd) {
    const tw = 0.45 + 0.55 * Math.abs(Math.sin(S.time * 2.2 + c.ph));
    ctx.globalAlpha = tw * 0.85; ctx.fillStyle = c.hue;
    ctx.beginPath(); ctx.arc(c.x, c.y + Math.sin(S.time * 3 + c.ph) * 1.2, c.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // ad boards
  const boards = [['WEB GAMES', '#8b7cff'], ['PENALTY', '#c6f232'], ['SHOOTOUT', '#ff5a7a'], ['TOP BINS', '#4ac8ff'], ['WEB GAMES', '#ffb27a']];
  boards.forEach(([label, col], i) => {
    const x = i * 192;
    ctx.fillStyle = 'rgba(12,14,24,.92)'; ctx.fillRect(x, 100, 192, 30);
    ctx.fillStyle = col; ctx.fillRect(x, 100, 192, 3);
    text(label, x + 96, 117, 15, col, 'center', 900);
  });
  // pitch with mow stripes in perspective
  const horizon = 330;
  for (let i = 0; i < 9; i++) {
    const y0 = horizon + (H - horizon) * Math.pow(i / 9, 1.35);
    const y1 = horizon + (H - horizon) * Math.pow((i + 1) / 9, 1.35);
    ctx.fillStyle = i % 2 ? '#177245' : '#1b814e';
    ctx.fillRect(0, y0, W, y1 - y0 + 1);
  }
  const pg = ctx.createLinearGradient(0, horizon, 0, H);
  pg.addColorStop(0, 'rgba(0,0,0,.30)'); pg.addColorStop(0.45, 'rgba(255,255,220,.05)'); pg.addColorStop(1, 'rgba(0,0,0,.34)');
  ctx.fillStyle = pg; ctx.fillRect(0, horizon, W, H - horizon);
  // pitch markings: box + penalty spot + arc
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(150, H); ctx.lineTo(262, 352); ctx.lineTo(698, 352); ctx.lineTo(810, H);
  ctx.stroke();
  ctx.beginPath(); ctx.ellipse(480, 486, 150, 30, 0, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  ctx.beginPath(); ctx.ellipse(BALL_HOME.x, BALL_HOME.y + 24, 9, 3.4, 0, 0, 6.29); ctx.fill();
}

function drawGoal() {
  const { x, y, w, h } = GOAL;
  // net (back + ripple)
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = 'rgba(8,18,28,.55)'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,.20)'; ctx.lineWidth = 1;
  const rip = S.netRipple * 7;
  for (let nx = x + 16; nx < x + w; nx += 22) {
    ctx.beginPath();
    for (let ny = y; ny <= y + h; ny += 18)
      ctx.lineTo(nx + Math.sin(ny * 0.06 + S.time * 9) * rip * ((ny - y) / h), ny);
    ctx.stroke();
  }
  for (let ny = y + 16; ny < y + h; ny += 20) {
    ctx.beginPath(); ctx.moveTo(x, ny); ctx.lineTo(x + w, ny + Math.sin(S.time * 8) * rip * 0.4); ctx.stroke();
  }
  ctx.restore();
  // frame with glow
  ctx.save();
  ctx.shadowColor = 'rgba(255,255,255,.75)'; ctx.shadowBlur = 12;
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h); ctx.stroke();
  ctx.restore();
  // stanchions
  ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y); ctx.lineTo(x - 26, y + 30); ctx.lineTo(x - 26, y + h);
  ctx.moveTo(x + w, y); ctx.lineTo(x + w + 26, y + 30); ctx.lineTo(x + w + 26, y + h);
  ctx.stroke();
}

function drawKeeper() {
  const k = S.keeper, t = k.diveT;
  const e = 1 - Math.pow(1 - t, 2);
  const idle = t === 0 ? Math.sin(S.time * 3.2) * 7 : 0;
  const cx = lerp(480 + idle, k.diveX, e);
  const feetY = GOAL.y + GOAL.h;
  const cy = lerp(feetY - 62, clamp(k.diveY + 26, GOAL.y + 40, feetY - 30), e);
  const lean = clamp((k.diveX - 480) / 260, -1, 1) * e * 1.15;
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  ctx.beginPath(); ctx.ellipse(cx, feetY + 6, 44 - e * 12, 8, 0, 0, 6.29); ctx.fill();
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(lean);
  // legs
  ctx.strokeStyle = '#1a1d2b'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  const spread = 20 + e * 26;
  ctx.beginPath(); ctx.moveTo(-6, 34); ctx.lineTo(-spread, 66); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(6, 34); ctx.lineTo(spread, 66); ctx.stroke();
  // boots
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.ellipse(-spread - 3, 69, 10, 5, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(spread + 3, 69, 10, 5, 0, 0, 6.29); ctx.fill();
  // torso (kit gradient)
  const g = ctx.createLinearGradient(0, -34, 0, 40);
  g.addColorStop(0, k.kit); g.addColorStop(1, '#20242f');
  ctx.fillStyle = g; rr(-24, -34, 48, 74, 15); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillRect(-24, 2, 48, 6);
  text('1', 0, -12, 24, 'rgba(10,12,20,.8)');
  // arms reaching toward dive side
  const reach = 34 + e * 44, lift = lerp(6, -34, e);
  ctx.strokeStyle = k.kit; ctx.lineWidth = 12;
  ctx.beginPath(); ctx.moveTo(-20, -22); ctx.lineTo(-reach, lift); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(20, -22); ctx.lineTo(reach, lift); ctx.stroke();
  // gloves
  for (const s of [-1, 1]) {
    const gx = s * reach, gy = lift;
    const rg = ctx.createRadialGradient(gx - 3, gy - 3, 2, gx, gy, 15);
    rg.addColorStop(0, '#ffffff'); rg.addColorStop(1, '#ff5a7a');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(gx, gy, 13, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1.6; ctx.stroke();
  }
  // head
  ctx.fillStyle = '#f2c49b'; ctx.beginPath(); ctx.arc(0, -50, 16, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#2a1d16'; ctx.beginPath(); ctx.arc(0, -56, 16, Math.PI, 6.29); ctx.fill();
  ctx.fillStyle = '#1a1d2b';
  ctx.beginPath(); ctx.arc(-5.5, -49, 1.9, 0, 6.29); ctx.arc(5.5, -49, 1.9, 0, 6.29); ctx.fill();
  ctx.restore();
}

function drawBall() {
  const b = S.ball;
  // shadow (shrinks as ball rises toward goal)
  const shScale = clamp(b.r / 26, 0.35, 1);
  ctx.fillStyle = 'rgba(0,0,0,.38)';
  ctx.beginPath(); ctx.ellipse(b.x, Math.min(H - 12, b.y + b.r + 14), b.r * 1.05 * shScale + 4, 6 * shScale + 2, 0, 0, 6.29); ctx.fill();
  ctx.save();
  ctx.translate(b.x, b.y); ctx.rotate(b.rot);
  const g = ctx.createRadialGradient(-b.r * 0.35, -b.r * 0.4, b.r * 0.15, 0, 0, b.r);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.75, '#eef2f7'); g.addColorStop(1, '#b9c4d4');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, b.r, 0, 6.29); ctx.fill();
  ctx.clip();
  ctx.fillStyle = '#171a26';
  const pent = (px, py, pr, rot) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = rot + i * Math.PI * 2 / 5;
      const vx = px + Math.cos(a) * pr, vy = py + Math.sin(a) * pr;
      i === 0 ? ctx.moveTo(vx, vy) : ctx.lineTo(vx, vy);
    }
    ctx.closePath(); ctx.fill();
  };
  pent(0, 0, b.r * 0.42, -Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + i * Math.PI * 2 / 5 + 0.63;
    pent(Math.cos(a) * b.r * 0.92, Math.sin(a) * b.r * 0.92, b.r * 0.34, a);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(20,24,38,.35)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 6.29); ctx.stroke();
}

function drawAim() {
  if (S.mode !== 'aim' && S.mode !== 'charge') return;
  const a = S.aim, pulse = 1 + Math.sin(S.time * 6) * 0.12;
  // dotted trajectory hint (shortens as power grows)
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  const steps = 9;
  for (let i = 1; i <= steps; i++) {
    const t = i / (steps + 3);
    const x = lerp(BALL_HOME.x, a.x, t) + Math.sin(t * Math.PI) * S.wind * 7;
    const y = lerp(BALL_HOME.y, a.y, t) - Math.sin(t * Math.PI) * 26;
    ctx.globalAlpha = 0.5 * (1 - t * 0.6);
    ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 6.29); ctx.fill();
  }
  ctx.restore();
  ctx.save();
  ctx.shadowColor = '#c6f232'; ctx.shadowBlur = 14;
  ctx.strokeStyle = '#c6f232'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(a.x, a.y, 17 * pulse, 0, 6.29); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(a.x - 26 * pulse, a.y); ctx.lineTo(a.x - 8, a.y);
  ctx.moveTo(a.x + 8, a.y); ctx.lineTo(a.x + 26 * pulse, a.y);
  ctx.moveTo(a.x, a.y - 26 * pulse); ctx.lineTo(a.x, a.y - 8);
  ctx.moveTo(a.x, a.y + 8); ctx.lineTo(a.x, a.y + 26 * pulse);
  ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(a.x, a.y, 3.4, 0, 6.29); ctx.fill();
  ctx.restore();
}

function drawPower() {
  if (S.mode !== 'aim' && S.mode !== 'charge') return;
  const x = 330, y = 508, w = 300, h = 16;
  ctx.fillStyle = 'rgba(8,10,18,.72)'; rr(x - 12, y - 26, w + 24, 56, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 1.2; ctx.stroke();
  text(S.mode === 'charge' ? 'RELEASE IN THE GREEN!' : 'HOLD to charge · release to shoot', 480, y - 13, 12.5, '#dfe6f5');
  // track + sweet spot
  ctx.fillStyle = 'rgba(255,255,255,.14)'; rr(x, y, w, h, 8); ctx.fill();
  ctx.fillStyle = 'rgba(198,242,50,.85)';
  rr(x + w * 0.55, y, w * (0.82 - 0.55), h, 4); ctx.fill();
  ctx.fillStyle = 'rgba(255,90,122,.8)';
  rr(x + w * 0.92, y, w * 0.08, h, 4); ctx.fill();
  if (S.mode === 'charge' || S.power > 0) {
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, '#4ac8ff'); g.addColorStop(0.55, '#c6f232'); g.addColorStop(0.85, '#ffd23f'); g.addColorStop(1, '#ff5a7a');
    ctx.fillStyle = g; rr(x, y, Math.max(10, w * S.power), h, 8); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x + w * S.power, y + h / 2, 10, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.stroke();
  }
}

function drawScoreboard() {
  if (S.mode === 'menu') return;
  const x = 480, y = 40;
  ctx.fillStyle = 'rgba(8,10,20,.78)'; rr(x - 238, y - 27, 476, 54, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1.2; ctx.stroke();
  text('YOU', x - 168, y - 9, 13, '#c6f232');
  text(String(S.you), x - 168, y + 13, 25, '#ffffff');
  text('CPU', x + 168, y - 9, 13, '#ff8fb0');
  text(String(S.cpu), x + 168, y + 13, 25, '#ffffff');
  text(S.round > 5 ? 'SUDDEN DEATH · R' + S.round : 'ROUND ' + S.round + ' / 5', x, y - 10, 13, '#aeb8d0');
  text(S.points + ' pts', x, y + 13, 19, '#ffd23f');
  // kick pips: you (left of centre) / cpu (right)
  const rounds = Math.max(5, S.round);
  for (let i = 0; i < rounds; i++) {
    const yk = S.history.filter(h => h.who === 'you')[i];
    const ck = S.history.filter(h => h.who === 'cpu')[i];
    const px = x - 152 + i * 16, qx = x + 152 - i * 16;
    ctx.fillStyle = yk ? (yk.scored ? '#c6f232' : '#ff5a7a') : 'rgba(255,255,255,.18)';
    ctx.beginPath(); ctx.arc(px, y + 20, 5, 0, 6.29); ctx.fill();
    ctx.fillStyle = ck ? (ck.scored ? '#ff5a7a' : '#4ac8ff') : 'rgba(255,255,255,.18)';
    ctx.beginPath(); ctx.arc(qx, y + 20, 5, 0, 6.29); ctx.fill();
  }
  // wind + streak chips
  if (S.mode === 'aim' || S.mode === 'charge') {
    const label = S.wind === 0 ? 'WIND · calm' : 'WIND ' + (S.wind > 0 ? '→'.repeat(S.wind) : '←'.repeat(-S.wind));
    ctx.fillStyle = 'rgba(8,10,20,.72)'; rr(756, 76, 150, 30, 15); ctx.fill();
    text(label, 831, 92, 13.5, '#aee6ff');
  }
  if (S.streak >= 2) {
    ctx.fillStyle = 'rgba(60,30,4,.8)'; rr(54, 76, 150, 30, 15); ctx.fill();
    text('STREAK ×' + S.streak, 129, 92, 13.5, '#ffd23f');
  }
  // mute + pause hints
  text((muted ? 'M sound off' : 'M sound on') + ' · P pause', 480, H - 14, 11.5, 'rgba(255,255,255,.55)', 'center', 600);
}

function drawSavePrompt() {
  if (S.mode !== 'saveAim') return;
  const d = DIFFS[S.diff];
  // run-up timer bar
  const frac = clamp(S.runupT / d.runup, 0, 1);
  ctx.fillStyle = 'rgba(8,10,20,.72)'; rr(330, 478, 300, 46, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.stroke();
  text('CPU RUN-UP — CLICK / TAP / SPACE TO DIVE!', 480, 493, 12.5, '#ffffff');
  ctx.fillStyle = 'rgba(255,255,255,.15)'; rr(350, 506, 260, 9, 5); ctx.fill();
  ctx.fillStyle = frac < 0.3 ? '#ff5a7a' : '#4ac8ff';
  rr(350, 506, Math.max(9, 260 * frac), 9, 5); ctx.fill();
  // shooter lean telegraph (subtle): arrow ghost near ball
  const lean = S.telegraph;
  ctx.save();
  ctx.globalAlpha = 0.35 + 0.3 * Math.sin(S.time * 7);
  ctx.fillStyle = '#ffd23f';
  ctx.beginPath();
  const bx = BALL_HOME.x + lean * 44, by = BALL_HOME.y - 44;
  ctx.moveTo(bx + lean * 16, by); ctx.lineTo(bx - lean * 8, by - 9); ctx.lineTo(bx - lean * 8, by + 9);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // dive target ghost at pointer aim
  ctx.save();
  ctx.strokeStyle = 'rgba(198,242,50,.9)'; ctx.lineWidth = 2.6;
  ctx.setLineDash([6, 5]);
  ctx.beginPath(); ctx.arc(S.aim.x, S.aim.y, 26, 0, 6.29); ctx.stroke();
  ctx.setLineDash([]);
  text('DIVE', S.aim.x, S.aim.y, 11, '#c6f232');
  ctx.restore();
}

function drawBanner() {
  if (S.mode !== 'result') return;
  const pop = 1 + Math.max(0, S.bannerT - 1.25) * 0.9;
  ctx.save();
  ctx.translate(480, 232); ctx.scale(pop, pop);
  ctx.shadowColor = S.bannerKind === 'goal' ? 'rgba(198,242,50,.8)' : 'rgba(255,90,122,.8)';
  ctx.shadowBlur = 26;
  text(S.banner, 0, 0, 52, S.bannerKind === 'goal' ? '#c6f232' : '#ff8fb0', 'center', 900, 'Georgia,serif');
  ctx.shadowBlur = 0;
  text(S.bannerSub, 0, 42, 18, '#ffffff');
  ctx.restore();
}

function panel(x, y, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 10;
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, 'rgba(22,26,42,.96)'); g.addColorStop(1, 'rgba(13,16,28,.97)');
  rr(x, y, w, h, 22); ctx.fillStyle = g; ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(139,124,255,.45)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
}

function drawMenu() {
  ctx.fillStyle = 'rgba(5,8,16,.45)'; ctx.fillRect(0, 0, W, H);
  panel(250, 74, 460, 396);
  text('PENALTY', 480, 126, 46, '#c6f232', 'center', 900, 'Georgia,serif');
  text('SHOOTOUT', 480, 168, 46, '#ffffff', 'center', 900, 'Georgia,serif');
  text('Five rounds. You shoot, then you save.', 480, 204, 15.5, '#c9d2e8', 'center', 600);
  text('Aim for the corners, release power in the green,', 480, 228, 13.5, '#8f9bb8', 'center', 600);
  text('mind the wind — then read the CPU and dive.', 480, 248, 13.5, '#8f9bb8', 'center', 600);
  const best = loadBest();
  ['amateur', 'pro', 'legend'].forEach((key, i) => {
    button('diff:' + key, 330 + i * 104, 272, 96, 40, DIFFS[key].label, { active: S.diff === key, size: 15 });
  });
  if (best[S.diff]) text('Best on ' + DIFFS[S.diff].label + ': ' + best[S.diff] + ' pts', 480, 334, 14, '#ffd23f');
  button('start', 390, 356, 180, 52, '▶  KICK OFF', { primary: true, size: 19 });
  text('Mouse / touch aim · hold + release shoot · arrows + Space work too', 480, 434, 12, '#7c87a3', 'center', 600);
  text('P pause · R restart · M mute', 480, 454, 12, '#7c87a3', 'center', 600);
}

function drawOver() {
  ctx.fillStyle = 'rgba(5,8,16,.5)'; ctx.fillRect(0, 0, W, H);
  panel(270, 96, 420, 348);
  const won = S.you > S.cpu;
  text(won ? '🏆 YOU WIN!' : 'CPU WINS', 480, 152, 42, won ? '#c6f232' : '#ff8fb0', 'center', 900, 'Georgia,serif');
  text(S.you + ' — ' + S.cpu, 480, 202, 40, '#ffffff', 'center', 900);
  text((won ? 'Shootout champion on ' : 'Beaten on ') + DIFFS[S.diff].label + (S.round > 5 ? ' · sudden death' : ''), 480, 238, 15, '#c9d2e8', 'center', 600);
  text(S.points + ' points', 480, 272, 26, '#ffd23f');
  if (S.newBest) text('★ New best score! ★', 480, 302, 16, '#c6f232');
  else {
    const best = loadBest();
    if (best[S.diff]) text('Best on ' + DIFFS[S.diff].label + ': ' + best[S.diff] + ' pts', 480, 302, 14, '#8f9bb8', 'center', 600);
  }
  button('again', 356, 330, 248, 50, '↻  PLAY AGAIN', { primary: true, size: 18 });
  button('menu', 396, 392, 168, 40, 'Main menu', { size: 15 });
}

function drawPaused() {
  ctx.fillStyle = 'rgba(5,8,16,.62)'; ctx.fillRect(0, 0, W, H);
  panel(330, 150, 300, 240);
  text('PAUSED', 480, 196, 34, '#ffffff', 'center', 900, 'Georgia,serif');
  button('resume', 390, 232, 180, 46, '▶  Resume', { primary: true });
  button('restart', 390, 288, 180, 42, '↻  Restart', {});
  button('menu', 390, 340, 180, 42, 'Main menu', {});
}

function draw() {
  buttons = [];
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.fillStyle = '#071018'; ctx.fillRect(0, 0, innerWidth, innerHeight);
  ctx.translate(view.ox, view.oy); ctx.scale(view.scale, view.scale);
  if (S.shake > 0 && !REDUCED) ctx.translate(rand(-S.shake, S.shake), rand(-S.shake, S.shake));
  // clip to virtual stage
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  drawStadium();
  drawGoal();
  drawKeeper();
  drawAim();
  drawBall();
  // particles
  for (const p of S.particles) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    if (p.rect) { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.r, -p.r * 0.6, p.r * 2, p.r * 1.2); ctx.restore(); }
    else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  drawScoreboard();
  drawPower();
  drawSavePrompt();
  drawBanner();
  if (S.mode === 'menu') drawMenu();
  if (S.mode === 'over') drawOver();
  if (S.paused && S.mode !== 'menu' && S.mode !== 'over') drawPaused();
  ctx.restore();
}

// ---------------- input ----------------
function toVirtual(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left - view.ox) / view.scale, y: (e.clientY - r.top - view.oy) / view.scale };
}
function setAim(p) {
  S.aim.x = clamp(p.x, GOAL.x - 90, GOAL.x + GOAL.w + 90);
  S.aim.y = clamp(p.y, GOAL.y - 70, GOAL.y + GOAL.h + 24);
}
function hitButton(p) {
  for (const b of buttons) if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return b.id;
  return null;
}
function pressButton(id) {
  ensureAudio(); sfx.click();
  if (id.startsWith('diff:')) { S.diff = id.slice(5); return; }
  if (id === 'start' || id === 'again') startMatch();
  else if (id === 'resume') S.paused = false;
  else if (id === 'restart') startMatch();
  else if (id === 'menu') toMenu();
}
canvas.addEventListener('pointermove', (e) => { setAim(toVirtual(e)); });
canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  const p = toVirtual(e); setAim(p);
  const id = hitButton(p);
  if (id && (S.mode === 'menu' || S.mode === 'over' || S.paused)) { pressButton(id); return; }
  if (S.paused) return;
  if (S.mode === 'aim') beginCharge();
  else if (S.mode === 'saveAim') commitDive(p);
});
addEventListener('pointerup', () => { if (S.mode === 'charge') releaseShot(); });
canvas.addEventListener('pointercancel', () => { if (S.mode === 'charge') releaseShot(); });

const keys = {};
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys[k] = true;
  ensureAudio();
  if (k === 'm') { toggleMute(); return; }
  if (k === 'p' || k === 'escape') {
    if (S.mode !== 'menu' && S.mode !== 'over') S.paused = !S.paused;
    return;
  }
  if (k === 'r' && S.mode !== 'menu') { startMatch(); return; }
  if (S.paused) return;
  if (k === ' ' || k === 'enter') {
    if (S.mode === 'menu' || S.mode === 'over') startMatch();
    else if (S.mode === 'aim') beginCharge();
    else if (S.mode === 'saveAim') commitDive(S.aim);
  }
  if (S.mode === 'menu' && ['1', '2', '3'].includes(k)) S.diff = ['amateur', 'pro', 'legend'][Number(k) - 1];
});
addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  keys[k] = false;
  if (k === ' ' && S.mode === 'charge') releaseShot();
});
function pollKeys(dt) {
  if (S.paused || (S.mode !== 'aim' && S.mode !== 'charge' && S.mode !== 'saveAim')) return;
  const sp = 340 * dt;
  if (keys['arrowleft'] || keys['a']) S.aim.x -= sp;
  if (keys['arrowright'] || keys['d']) S.aim.x += sp;
  if (keys['arrowup'] || keys['w']) S.aim.y -= sp;
  if (keys['arrowdown'] || keys['s']) S.aim.y += sp;
  setAim(S.aim);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && S.mode !== 'menu' && S.mode !== 'over' && S.mode !== 'result') S.paused = true;
});

// ---------------- main loop ----------------
let last = performance.now(), firstFrame = true;
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  pollKeys(dt);
  update(dt);
  draw();
  if (firstFrame) { firstFrame = false; window.__shotReady = true; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__state = function () {
  return { mode: S.mode, paused: S.paused, diff: S.diff, round: S.round,
    you: S.you, cpu: S.cpu, points: S.points, streak: S.streak,
    history: S.history.map(h => ({ ...h })), power: S.power, wind: S.wind,
    lastResult: S.lastResult, banner: S.banner, muted };
};
window.__penalty = {
  state: window.__state,
  start: (diff) => startMatch(diff),
  aimAt: (x, y) => setAim({ x, y }),
  shoot: (power) => { if (S.mode === 'aim') { S.mode = 'charge'; S.power = clamp(power, 0, 1); releaseShot(); } },
  dive: (x, y) => commitDive({ x, y }),
  aiTarget: () => (S.aiTarget ? { ...S.aiTarget } : null),
};
