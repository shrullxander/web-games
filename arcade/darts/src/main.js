// Darts — Velvet Lounge Championship.
// Aim + timing on a real 20-segment board: your hand sways, hold to charge
// power, release in the gold zone. 5 rounds x 3 darts, trebles/doubles/bull.
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const ROUNDS = 5, DARTS_PER_ROUND = 3;
const SWEET_LO = 62, SWEET_HI = 82;
const BEST_KEY = 'webgames-darts-best';
const MUTE_KEY = 'webgames-darts-muted';
const FLIGHT_COLORS = ['#e63950', '#2ec4b6', '#f4b942'];

let W = 0, H = 0, dpr = 1;
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
}
addEventListener('resize', resize); resize();

// Board geometry (recomputed per frame from viewport).
function geom() {
  const wide = W >= 900;
  const R = Math.min(H * 0.295, wide ? W * 0.235 : W * 0.335);
  return { wide, R, cx: wide ? W * 0.40 : W * 0.5, cy: H * 0.515 };
}

// ---------- persistence ----------
function loadBest() { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } }
function saveBest(v) { try { localStorage.setItem(BEST_KEY, String(v)); } catch { /* private mode */ } }
let best = loadBest();
let muted = false;
try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { muted = false; }

// ---------- audio (WebAudio, all synthesized) ----------
let audio = null;
function ensureAudio() {
  if (!audio) { try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch { audio = null; } }
  if (audio && audio.state === 'suspended') audio.resume();
}
function tone(freq, dur, type = 'sine', vol = 0.18, slideTo = null, delay = 0) {
  if (!audio || muted) return;
  const t0 = audio.currentTime + delay;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(audio.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noiseBurst(dur, vol, filterFreq, type = 'lowpass', delay = 0, sweepTo = null) {
  if (!audio || muted) return;
  const t0 = audio.currentTime + delay;
  const len = Math.max(1, Math.floor(audio.sampleRate * dur));
  const buf = audio.createBuffer(1, len, audio.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audio.createBufferSource(); src.buffer = buf;
  const f = audio.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(filterFreq, t0);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur);
  const g = audio.createGain();
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(audio.destination); src.start(t0);
}
const sfx = {
  click: () => tone(660, 0.07, 'triangle', 0.12),
  sweet: () => tone(1180, 0.09, 'sine', 0.10),
  whoosh: () => noiseBurst(0.32, 0.16, 500, 'bandpass', 0, 2600),
  thud: () => { tone(120, 0.16, 'sine', 0.32, 48); noiseBurst(0.08, 0.14, 700); },
  wall: () => { tone(82, 0.22, 'sine', 0.30, 40); noiseBurst(0.12, 0.18, 420); },
  bull: () => { [880, 1174, 1568].forEach((f, i) => tone(f, 0.22, 'triangle', 0.16, null, i * 0.07)); },
  big: () => { [659, 880, 1318].forEach((f, i) => tone(f, 0.2, 'triangle', 0.15, null, i * 0.06)); },
  fanfare: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.17, null, i * 0.11)); },
};
function toggleMute() {
  muted = !muted;
  try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* ignore */ }
  announce(muted ? 'Sound off' : 'Sound on');
}
function announce(msg) { if (statusEl) statusEl.textContent = msg; }

// ---------- game state ----------
let state = 'menu'; // menu | aim | fly | pause | over
let pausedFrom = 'aim';
let round = 1, total = 0;
let throws = [];        // {x,y,score,label,round,color} normalized to board R
let roundScores = [];   // per-round totals
let lastLabel = '', lastScore = null;
let aim = { x: 0, y: -0.55 };   // normalized aim centre (treble-20 area)
let charging = false, power = 0, powerDir = 1, sweetPinged = false;
let fly = null;         // {x,y,t,dur,score,label,color}
let settleTimer = 0;    // pause after impact before next dart / round
let banner = '', bannerTimer = 0;
let shake = 0, flash = 0;
let particles = [], floaters = [], motes = [];
let buttons = [];       // {id,x,y,w,h,label}
let keys = new Set();
let time = 0, newBest = false;

for (let i = 0; i < 46; i++) motes.push({ x: Math.random(), y: Math.random(), s: 0.6 + Math.random() * 1.8, v: 0.004 + Math.random() * 0.01, p: Math.random() * 6.28 });

function dartsThisRound() { return throws.filter(t => t.round === round).length; }
function currentRoundScore() { return throws.filter(t => t.round === round).reduce((s, t) => s + t.score, 0); }

function startGame() {
  round = 1; total = 0; throws = []; roundScores = [];
  lastLabel = ''; lastScore = null; fly = null; charging = false; power = 0;
  aim = { x: 0, y: -0.55 }; banner = 'Round 1 — good luck!'; bannerTimer = 1.4;
  newBest = false; state = 'aim';
  announce('Game started. Round 1 of 5. Aim, hold to charge, release in the gold zone.');
}
function toMenu() { state = 'menu'; charging = false; fly = null; }

// Sway of the throwing hand (normalized to R). Grows each round and while
// over-charging; timing your release against it is half the game.
function sway() {
  let amp = 0.040 + round * 0.011;
  if (charging && power > SWEET_HI) amp *= 1 + (power - SWEET_HI) / 26;
  return {
    x: Math.sin(time * 1.65) * amp + Math.sin(time * 4.1 + 1.3) * amp * 0.34,
    y: Math.cos(time * 1.28 + 0.6) * amp * 0.9 + Math.sin(time * 3.4) * amp * 0.30,
  };
}

// Score a landing point (normalized, board double-ring outer edge = 1).
function scoreAt(x, y) {
  const r = Math.hypot(x, y);
  if (r <= 0.072) return { score: 50, label: 'BULLSEYE!' };
  if (r <= 0.152) return { score: 25, label: 'Outer bull' };
  if (r > 1.0) return { score: 0, label: r <= 1.24 ? 'Off the scoring area' : 'Into the wall!' };
  let ang = Math.atan2(x, -y); // 0 = straight up (20), clockwise positive
  if (ang < 0) ang += Math.PI * 2;
  const idx = Math.floor(((ang + Math.PI / 20) % (Math.PI * 2)) / (Math.PI / 10));
  const base = ORDER[idx];
  if (r >= 0.885) return { score: base * 2, label: `Double ${base}` };
  if (r >= 0.515 && r <= 0.625) return { score: base * 3, label: `Treble ${base}` };
  return { score: base, label: `${base}` };
}

function throwDart() {
  const sw = sway();
  let x = aim.x + sw.x, y = aim.y + sw.y, scatter = 0.006;
  if (power < SWEET_LO) { y += (SWEET_LO - power) * 0.0075; scatter += (SWEET_LO - power) * 0.0016; }
  else if (power > SWEET_HI) { y -= (power - SWEET_HI) * 0.0060; scatter += (power - SWEET_HI) * 0.0016; }
  x += (Math.random() + Math.random() - 1) * scatter;
  y += (Math.random() + Math.random() - 1) * scatter;
  const res = scoreAt(x, y);
  fly = { x, y, t: 0, dur: 0.42, score: res.score, label: res.label, color: FLIGHT_COLORS[dartsThisRound() % 3] };
  charging = false; power = 0; state = 'fly';
  sfx.whoosh();
}

function landDart() {
  const f = fly; fly = null;
  throws.push({ x: f.x, y: f.y, score: f.score, label: f.label, round, color: f.color });
  total += f.score; lastLabel = f.label; lastScore = f.score;
  shake = f.score === 0 ? 7 : 4; flash = f.score >= 50 ? 0.5 : 0;
  const g = geom();
  burst(g.cx + f.x * g.R, g.cy + f.y * g.R, f.score >= 50 ? 42 : f.score >= 40 ? 26 : 12,
        f.score === 0 ? ['#9a8f7a', '#6e6455'] : ['#f4b942', '#ffe9b0', '#e63950', '#2ec4b6']);
  floaters.push({ x: g.cx + f.x * g.R, y: g.cy + f.y * g.R - g.R * 0.16,
                  text: f.score > 0 ? `+${f.score}` : 'MISS', t: 0, big: f.score >= 50 });
  if (f.score === 50) sfx.bull(); else if (f.score >= 40) sfx.big();
  if (f.score === 0) sfx.wall(); else sfx.thud();
  announce(`${f.label}, ${f.score} points. Total ${total}.`);
  settleTimer = 0.95; state = 'aim';
}

function advanceAfterSettle() {
  if (dartsThisRound() < DARTS_PER_ROUND) return;
  const rs = currentRoundScore();
  roundScores.push(rs);
  if (round >= ROUNDS) { gameOver(); return; }
  banner = rs === 180 ? 'ONE HUNDRED AND EIGHTY!' : `Round ${round} — ${rs} pts`;
  if (rs === 180) { sfx.fanfare(); confetti(); }
  bannerTimer = 1.6;
  round += 1;
  announce(`Round ${round} of ${ROUNDS}.`);
}
function gameOver() {
  state = 'over';
  newBest = total > best;
  if (newBest) { best = total; saveBest(best); }
  if (total >= 300) { sfx.fanfare(); confetti(); }
  announce(`Game over. Final score ${total}. Best ${best}.`);
}
function grade() {
  if (total >= 500) return ['S', 'World Champion form!'];
  if (total >= 400) return ['A', 'Premier League class'];
  if (total >= 300) return ['B', 'Pub team captain'];
  if (total >= 200) return ['C', 'Solid arrows'];
  if (total >= 100) return ['D', 'Keep practising'];
  return ['E', 'The wall took a beating'];
}

// ---------- particles ----------
function burst(x, y, n, colors) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 220;
    particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
                     life: 0, max: 0.5 + Math.random() * 0.6, s: 1.5 + Math.random() * 3,
                     c: colors[(Math.random() * colors.length) | 0], grav: 320 });
  }
}
function confetti() {
  const colors = ['#f4b942', '#e63950', '#2ec4b6', '#ffe9b0', '#7bd88f'];
  for (let i = 0; i < 130; i++) {
    particles.push({ x: Math.random() * W, y: -20 - Math.random() * H * 0.3,
                     vx: (Math.random() - 0.5) * 90, vy: 90 + Math.random() * 170,
                     life: 0, max: 2.2 + Math.random() * 1.4, s: 2.5 + Math.random() * 3.5,
                     c: colors[(Math.random() * colors.length) | 0], grav: 26 });
  }
}

// ---------- drawing ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(str, x, y, size, color, align = 'center', weight = 700, font = 'system-ui, sans-serif') {
  ctx.fillStyle = color; ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(str, x, y);
}

function drawBackground(g) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#12291f'); grad.addColorStop(0.55, '#0c1d16'); grad.addColorStop(1, '#060f0b');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  // wall panels
  ctx.strokeStyle = 'rgba(244,185,66,0.07)'; ctx.lineWidth = 1;
  const step = Math.max(90, W / 12);
  for (let x = step; x < W; x += step) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H * 0.86); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, H * 0.86); ctx.lineTo(W, H * 0.86); ctx.stroke();
  // wooden floor
  const fg = ctx.createLinearGradient(0, H * 0.86, 0, H);
  fg.addColorStop(0, '#3a2417'); fg.addColorStop(1, '#1c110a');
  ctx.fillStyle = fg; ctx.fillRect(0, H * 0.86, W, H * 0.14);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1;
  for (let i = 1; i < 5; i++) { const y = H * 0.86 + (H * 0.14 * i) / 5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  // hanging lamps
  for (const lx of [W * 0.14, W * 0.86]) {
    const ly = H * 0.13;
    const glow = ctx.createRadialGradient(lx, ly, 4, lx, ly, H * 0.34);
    glow.addColorStop(0, 'rgba(255,196,86,0.30)'); glow.addColorStop(1, 'rgba(255,196,86,0)');
    ctx.fillStyle = glow; ctx.fillRect(lx - H * 0.34, ly - H * 0.34, H * 0.68, H * 0.68);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, ly - 14); ctx.stroke();
    ctx.fillStyle = '#1d2b23';
    ctx.beginPath(); ctx.moveTo(lx - 30, ly + 8); ctx.lineTo(lx + 30, ly + 8); ctx.lineTo(lx + 12, ly - 16); ctx.lineTo(lx - 12, ly - 16); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(244,185,66,0.55)'; ctx.lineWidth = 1.5; ctx.stroke();
    const bulb = ctx.createRadialGradient(lx, ly + 8, 1, lx, ly + 8, 16);
    bulb.addColorStop(0, '#fff3cf'); bulb.addColorStop(1, 'rgba(255,196,86,0)');
    ctx.fillStyle = bulb; ctx.beginPath(); ctx.arc(lx, ly + 8, 16, 0, 7); ctx.fill();
  }
  // spotlight cone onto the board
  const cone = ctx.createRadialGradient(g.cx, g.cy, g.R * 0.2, g.cx, g.cy, g.R * 2.1);
  cone.addColorStop(0, 'rgba(255,224,150,0.16)'); cone.addColorStop(1, 'rgba(255,224,150,0)');
  ctx.fillStyle = cone; ctx.fillRect(g.cx - g.R * 2.1, g.cy - g.R * 2.1, g.R * 4.2, g.R * 4.2);
  // dust motes
  ctx.fillStyle = 'rgba(255,233,176,0.35)';
  for (const m of motes) {
    const mx = (m.x + Math.sin(time * 0.3 + m.p) * 0.008) * W;
    const my = ((m.y + time * m.v) % 1) * H;
    ctx.beginPath(); ctx.arc(mx, my, m.s, 0, 7); ctx.fill();
  }
}

function wedge(cx, cy, r0, r1, a0, a1, fill) {
  ctx.beginPath();
  ctx.arc(cx, cy, r1, a0, a1);
  ctx.arc(cx, cy, r0, a1, a0, true);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}

function drawBoard(g) {
  const { cx, cy, R } = g;
  // cabinet shadow + wooden surround
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 42; ctx.shadowOffsetY = 16;
  const wood = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.4, R * 0.2, cx, cy, R * 1.42);
  wood.addColorStop(0, '#5d3a22'); wood.addColorStop(0.75, '#3d2415'); wood.addColorStop(1, '#241408');
  ctx.fillStyle = wood; ctx.beginPath(); ctx.arc(cx, cy, R * 1.40, 0, 7); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(244,185,66,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, R * 1.40, 0, 7); ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = Math.max(2, R * 0.012);
  ctx.beginPath(); ctx.arc(cx, cy, R * 1.30, 0, 7); ctx.stroke();
  // number ring
  ctx.fillStyle = '#14151a'; ctx.beginPath(); ctx.arc(cx, cy, R * 1.24, 0, 7); ctx.fill();
  // segments
  for (let i = 0; i < 20; i++) {
    const mid = -Math.PI / 2 + i * (Math.PI / 10);
    const a0 = mid - Math.PI / 20, a1 = mid + Math.PI / 20;
    const dark = i % 2 === 0;
    wedge(cx, cy, R * 0.152, R * 1.0, a0, a1, dark ? '#1e1f26' : '#e9d6ae');
    const ring = dark ? '#c1273f' : '#1d7a4f';
    wedge(cx, cy, R * 0.885, R * 1.0, a0, a1, ring);      // double
    wedge(cx, cy, R * 0.515, R * 0.625, a0, a1, ring);    // treble
  }
  // sisal texture speckle (deterministic-ish, cheap)
  ctx.fillStyle = 'rgba(0,0,0,0.10)';
  for (let i = 0; i < 130; i++) {
    const a = i * 2.39996, r = R * (0.18 + 0.8 * ((i * 37 % 100) / 100));
    ctx.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1.6, 1.6);
  }
  // bull
  ctx.fillStyle = '#1d7a4f'; ctx.beginPath(); ctx.arc(cx, cy, R * 0.152, 0, 7); ctx.fill();
  const bull = ctx.createRadialGradient(cx - R * 0.02, cy - R * 0.02, 1, cx, cy, R * 0.072);
  bull.addColorStop(0, '#ff5d73'); bull.addColorStop(1, '#a1162c');
  ctx.fillStyle = bull; ctx.beginPath(); ctx.arc(cx, cy, R * 0.072, 0, 7); ctx.fill();
  // spider wires
  ctx.strokeStyle = 'rgba(210,215,225,0.55)'; ctx.lineWidth = Math.max(1, R * 0.004);
  for (const rr2 of [0.152, 0.515, 0.625, 0.885, 1.0]) { ctx.beginPath(); ctx.arc(cx, cy, R * rr2, 0, 7); ctx.stroke(); }
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.072, 0, 7); ctx.stroke();
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI / 2 + i * (Math.PI / 10) + Math.PI / 20;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * R * 0.152, cy + Math.sin(a) * R * 0.152);
    ctx.lineTo(cx + Math.cos(a) * R * 1.0, cy + Math.sin(a) * R * 1.0);
    ctx.stroke();
  }
  // numbers
  for (let i = 0; i < 20; i++) {
    const a = -Math.PI / 2 + i * (Math.PI / 10);
    const nx = cx + Math.cos(a) * R * 1.125, ny = cy + Math.sin(a) * R * 1.125;
    text(String(ORDER[i]), nx, ny, Math.max(11, R * 0.085), ORDER[i] === 20 ? '#f4b942' : '#e8e2d2', 'center', 800);
  }
  // sheen
  const sheen = ctx.createRadialGradient(cx - R * 0.45, cy - R * 0.55, R * 0.1, cx, cy, R * 1.25);
  sheen.addColorStop(0, 'rgba(255,255,255,0.10)'); sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen; ctx.beginPath(); ctx.arc(cx, cy, R * 1.24, 0, 7); ctx.fill();
}

function drawDart(x, y, len, color, angle = -0.62) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const tx = x + dx * len, ty = y + dy * len;
  ctx.save();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = Math.max(2, len * 0.05); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x + 3, y + 5); ctx.lineTo(tx + 3, ty + 5); ctx.stroke();
  // shaft + barrel
  const grad = ctx.createLinearGradient(x, y, tx, ty);
  grad.addColorStop(0, '#d7dce6'); grad.addColorStop(0.45, '#8b93a5'); grad.addColorStop(1, '#e8ecf4');
  ctx.strokeStyle = grad; ctx.lineWidth = Math.max(2.4, len * 0.055);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tx, ty); ctx.stroke();
  ctx.strokeStyle = '#3c4252'; ctx.lineWidth = Math.max(3.4, len * 0.085);
  ctx.beginPath(); ctx.moveTo(x + dx * len * 0.30, y + dy * len * 0.30);
  ctx.lineTo(x + dx * len * 0.58, y + dy * len * 0.58); ctx.stroke();
  // flights
  const px = -dy, py = dx, fl = len * 0.30, fw = len * 0.20;
  const bx = tx - dx * fl, by = ty - dy * fl;
  for (const s of [1, -1]) {
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(tx + px * fw * s, ty + py * fw * s);
    ctx.lineTo(tx - dx * fl * 0.25 + px * fw * 0.55 * s, ty - dy * fl * 0.25 + py * fw * 0.55 * s);
    ctx.closePath();
    ctx.fillStyle = color; ctx.globalAlpha = s > 0 ? 0.95 : 0.72; ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

function pill(x, y, w, label, value, accent = '#f4b942') {
  ctx.fillStyle = 'rgba(8,18,14,0.72)'; rr(x, y, w, 46, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(244,185,66,0.35)'; ctx.lineWidth = 1; ctx.stroke();
  text(label, x + w / 2, y + 13, 10, '#b9c9bd', 'center', 700);
  text(value, x + w / 2, y + 32, 19, accent, 'center', 800);
}

function drawHUD(g) {
  const y = g.wide ? 14 : 46, gap = 10, w = Math.min(104, (W - 134 - gap * 3) / 4);
  const totalW = w * 4 + gap * 3;
  let x = g.wide ? Math.max(56, g.cx - totalW / 2) : 10;
  pill(x, y, w, 'SCORE', String(total)); x += w + gap;
  pill(x, y, w, 'BEST', String(Math.max(best, total)), '#ffe9b0'); x += w + gap;
  pill(x, y, w, 'ROUND', `${Math.min(round, ROUNDS)} / ${ROUNDS}`, '#7bd88f'); x += w + gap;
  // darts left pill with dart pips
  ctx.fillStyle = 'rgba(8,18,14,0.72)'; rr(x, y, w, 46, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(244,185,66,0.35)'; ctx.lineWidth = 1; ctx.stroke();
  text('DARTS', x + w / 2, y + 13, 10, '#b9c9bd', 'center', 700);
  const left = state === 'over' ? 0 : DARTS_PER_ROUND - dartsThisRound() - (fly ? 1 : 0);
  for (let i = 0; i < DARTS_PER_ROUND; i++) {
    const px = x + w / 2 + (i - 1) * 26, py = y + 33;
    ctx.save(); ctx.globalAlpha = i < left ? 1 : 0.22;
    drawDart(px - 7, py + 6, 20, FLIGHT_COLORS[i], -0.8);
    ctx.restore();
  }
  // mute / pause buttons (top-right)
  buttons.push({ id: 'mute', x: W - 108, y, w: 44, h: 44 });
  buttons.push({ id: 'pause', x: W - 56, y, w: 44, h: 44 });
  for (const b of buttons.slice(-2)) {
    ctx.fillStyle = 'rgba(8,18,14,0.72)'; rr(b.x, b.y, b.w, b.h, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(244,185,66,0.35)'; ctx.stroke();
  }
  text(muted ? '✕' : '♪', W - 86, y + 23, 20, muted ? '#8a9a8e' : '#f4b942');
  text(state === 'pause' ? '▶' : '❚❚', W - 34, y + 23, 15, '#f4b942');
}

function drawScorecard(g) {
  if (!g.wide) {
    if (lastLabel) text(`${lastLabel}  ·  +${lastScore}`, W / 2, H - 86, 20, '#ffe9b0', 'center', 800);
    return;
  }
  const pw = 252, px = W - pw - 28, py = 84, ph = Math.min(H - 190, 452);
  ctx.fillStyle = 'rgba(8,18,14,0.66)'; rr(px, py, pw, ph, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(244,185,66,0.4)'; ctx.lineWidth = 1.2; ctx.stroke();
  text('SCORECARD', px + pw / 2, py + 28, 14, '#f4b942', 'center', 800);
  ctx.strokeStyle = 'rgba(244,185,66,0.25)';
  ctx.beginPath(); ctx.moveTo(px + 18, py + 46); ctx.lineTo(px + pw - 18, py + 46); ctx.stroke();
  for (let r = 1; r <= ROUNDS; r++) {
    const ry = py + 74 + (r - 1) * 52;
    const darts = throws.filter(t => t.round === r);
    const isCurrent = r === round && state !== 'over';
    if (isCurrent) { ctx.fillStyle = 'rgba(244,185,66,0.10)'; rr(px + 10, ry - 20, pw - 20, 44, 10); ctx.fill(); }
    text(`R${r}`, px + 30, ry, 15, isCurrent ? '#f4b942' : '#b9c9bd', 'center', 800);
    for (let i = 0; i < DARTS_PER_ROUND; i++) {
      const d = darts[i];
      const dx = px + 78 + i * 44;
      ctx.fillStyle = d ? 'rgba(255,233,176,0.14)' : 'rgba(255,255,255,0.05)';
      rr(dx - 18, ry - 16, 36, 32, 8); ctx.fill();
      text(d ? String(d.score) : '·', dx, ry + 1, 16, d && d.score >= 50 ? '#f4b942' : '#e8e2d2', 'center', 800);
    }
    const rTotal = darts.reduce((s, d) => s + d.score, 0);
    text(darts.length ? String(rTotal) : '—', px + pw - 30, ry, 16, '#7bd88f', 'center', 800);
  }
  const ly = py + 74 + ROUNDS * 52 + 6;
  ctx.strokeStyle = 'rgba(244,185,66,0.25)';
  ctx.beginPath(); ctx.moveTo(px + 18, ly - 22); ctx.lineTo(px + pw - 18, ly - 22); ctx.stroke();
  text(lastLabel ? `Last: ${lastLabel} (+${lastScore})` : 'Treble 20 = 60 · Bull = 50',
       px + pw / 2, ly + 2, 14.5, '#ffe9b0', 'center', 700);
  text('Aim · hold to charge · release in gold', px + pw / 2, ly + 28, 12.5, '#b9c9bd', 'center', 600);
  text('P pause · R restart · M mute', px + pw / 2, ly + 50, 12.5, '#8a9a8e', 'center', 600);
}

function drawPowerBar(g) {
  const bw = Math.min(520, W * 0.72), bh = 20;
  const bx = (g.wide ? g.cx : W / 2) - bw / 2, by = H - 52;
  text(charging ? (power >= SWEET_LO && power <= SWEET_HI ? 'RELEASE!' : 'CHARGING…')
                : 'HOLD TO CHARGE — RELEASE IN THE GOLD',
       bx + bw / 2, by - 18, 13, charging && power >= SWEET_LO && power <= SWEET_HI ? '#7bd88f' : '#e8e2d2', 'center', 800);
  ctx.fillStyle = 'rgba(8,18,14,0.78)'; rr(bx - 4, by - 4, bw + 8, bh + 8, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(244,185,66,0.4)'; ctx.lineWidth = 1; ctx.stroke();
  // track zones
  ctx.save(); rr(bx, by, bw, bh, 8); ctx.clip();
  ctx.fillStyle = '#274b3a'; ctx.fillRect(bx, by, bw * SWEET_LO / 100, bh);
  ctx.fillStyle = '#8a6a1c'; ctx.fillRect(bx + bw * SWEET_LO / 100, by, bw * (SWEET_HI - SWEET_LO) / 100, bh);
  ctx.fillStyle = '#5c2430'; ctx.fillRect(bx + bw * SWEET_HI / 100, by, bw * (100 - SWEET_HI) / 100, bh);
  if (charging || power > 0) {
    const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    grad.addColorStop(0, '#2ec4b6'); grad.addColorStop(0.62, '#f4b942'); grad.addColorStop(1, '#e63950');
    ctx.fillStyle = grad; ctx.fillRect(bx, by, bw * power / 100, bh);
  }
  ctx.restore();
  ctx.strokeStyle = '#ffe9b0'; ctx.lineWidth = 2;
  ctx.strokeRect(bx + bw * SWEET_LO / 100, by, bw * (SWEET_HI - SWEET_LO) / 100, bh);
}

function drawCrosshair(g) {
  if (state !== 'aim' || settleTimer > 0) return;
  const sw = sway();
  const x = g.cx + (aim.x + sw.x) * g.R, y = g.cy + (aim.y + sw.y) * g.R;
  const inSweet = charging && power >= SWEET_LO && power <= SWEET_HI;
  const col = inSweet ? '#7bd88f' : '#f4b942';
  const pulse = 1 + Math.sin(time * 5) * 0.06;
  ctx.save();
  ctx.strokeStyle = col; ctx.lineWidth = 2.2;
  ctx.shadowColor = col; ctx.shadowBlur = 10;
  ctx.beginPath(); ctx.arc(x, y, 17 * pulse, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 7); ctx.fillStyle = col; ctx.fill();
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    ctx.beginPath();
    ctx.moveTo(x + dx * 21 * pulse, y + dy * 21 * pulse);
    ctx.lineTo(x + dx * 30 * pulse, y + dy * 30 * pulse);
    ctx.stroke();
  }
  ctx.restore();
  // faint aim-centre marker (where you are pointing before sway)
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.arc(g.cx + aim.x * g.R, g.cy + aim.y * g.R, 2, 0, 7); ctx.fill();
}

function panel(w, h) {
  const x = (W - w) / 2, y = (H - h) / 2;
  ctx.fillStyle = 'rgba(4,10,8,0.55)'; ctx.fillRect(0, 0, W, H);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, 'rgba(18,41,31,0.97)'); grad.addColorStop(1, 'rgba(9,22,16,0.97)');
  ctx.fillStyle = grad; rr(x, y, w, h, 22); ctx.fill();
  ctx.strokeStyle = 'rgba(244,185,66,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.strokeStyle = 'rgba(244,185,66,0.22)'; rr(x + 7, y + 7, w - 14, h - 14, 17); ctx.stroke();
  return { x, y };
}
function bigButton(id, cx, cy, w, label, primary = true) {
  const h = 52, x = cx - w / 2, y = cy - h / 2;
  buttons.push({ id, x, y, w, h });
  if (primary) {
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, '#ffd166'); grad.addColorStop(1, '#e09a1f');
    ctx.fillStyle = grad;
  } else ctx.fillStyle = 'rgba(255,255,255,0.08)';
  rr(x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = primary ? 'rgba(255,233,176,0.9)' : 'rgba(244,185,66,0.5)';
  ctx.lineWidth = 1.4; ctx.stroke();
  text(label, cx, cy + 1, 19, primary ? '#2a1a04' : '#ffe9b0', 'center', 800);
}

function drawMenu() {
  const w = Math.min(560, W - 32), h = Math.min(520, H - 32);
  const { x, y } = panel(w, h);
  const cx = W / 2;
  text('🎯', cx, y + 58, 40, '#fff');
  text('DARTS', cx, y + 112, 54, '#ffe9b0', 'center', 900, 'Georgia, serif');
  text('VELVET LOUNGE CHAMPIONSHIP', cx, y + 148, 14, '#f4b942', 'center', 800);
  const lines = [
    '5 rounds · 3 darts each · real 20-segment board',
    'Your hand sways — time the throw!',
    'Hold to charge power, release in the gold zone.',
    'Treble 20 = 60 · Bullseye = 50 · 180 in a round!',
  ];
  lines.forEach((l, i) => text(l, cx, y + 192 + i * 27, 16, '#d8e4da', 'center', 600));
  if (best > 0) text(`Best score: ${best}`, cx, y + 192 + lines.length * 27 + 8, 16, '#f4b942', 'center', 800);
  bigButton('start', cx, y + h - 92, 240, '▶  START GAME');
  text('Mouse / touch aim · hold + release throw · Arrows + Space · P pause · M mute',
       cx, y + h - 38, 12.5, '#8a9a8e', 'center', 600);
}
function drawPause() {
  const w = Math.min(420, W - 32), h = 340;
  const { y } = panel(w, h);
  text('PAUSED', W / 2, y + 64, 36, '#ffe9b0', 'center', 900, 'Georgia, serif');
  text(`Score ${total} · Round ${round} of ${ROUNDS}`, W / 2, y + 104, 16, '#b9c9bd', 'center', 600);
  bigButton('resume', W / 2, y + 162, 230, '▶  RESUME');
  bigButton('restart', W / 2, y + 228, 230, '↻  RESTART', false);
  bigButton('menu', W / 2, y + 292, 230, '☰  MAIN MENU', false);
}
function drawOver() {
  const w = Math.min(520, W - 32), h = Math.min(500, H - 32);
  const { y } = panel(w, h);
  const [gLetter, gText] = grade();
  text('GAME OVER', W / 2, y + 56, 36, '#ffe9b0', 'center', 900, 'Georgia, serif');
  text(String(total), W / 2, y + 122, 64, '#f4b942', 'center', 900);
  text(newBest ? '★ NEW BEST! ★' : `Best: ${best}`, W / 2, y + 168, 17, newBest ? '#7bd88f' : '#b9c9bd', 'center', 800);
  // grade badge
  ctx.fillStyle = 'rgba(244,185,66,0.14)';
  ctx.beginPath(); ctx.arc(W / 2 - 152, y + 222, 30, 0, 7); ctx.fill();
  ctx.strokeStyle = '#f4b942'; ctx.lineWidth = 2; ctx.stroke();
  text(gLetter, W / 2 - 152, y + 224, 32, '#f4b942', 'center', 900, 'Georgia, serif');
  text(gText, W / 2 - 108, y + 214, 19, '#e8e2d2', 'left', 700);
  text(roundScores.map((s, i) => `R${i + 1} ${s}`).join('  ·  '), W / 2 - 108, y + 242, 14.5, '#b9c9bd', 'left', 600);
  bigButton('restart', W / 2, y + h - 118, 240, '↻  PLAY AGAIN');
  bigButton('menu', W / 2, y + h - 52, 240, '☰  MAIN MENU', false);
}

// ---------- update ----------
function update(dt) {
  time += dt;
  if (shake > 0) shake = Math.max(0, shake - dt * 26);
  if (flash > 0) flash = Math.max(0, flash - dt * 1.6);
  if (bannerTimer > 0) bannerTimer -= dt;
  for (const p of particles) {
    p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.grav * dt;
  }
  particles = particles.filter(p => p.life < p.max);
  for (const f of floaters) { f.t += dt; f.y -= dt * 44; }
  floaters = floaters.filter(f => f.t < 1.15);
  if (state === 'pause' || state === 'menu' || state === 'over') return;

  // keyboard aiming
  const sp = 1.15 * dt;
  if (keys.has('arrowleft') || keys.has('a')) aim.x -= sp;
  if (keys.has('arrowright') || keys.has('d')) aim.x += sp;
  if (keys.has('arrowup') || keys.has('w')) aim.y -= sp;
  if (keys.has('arrowdown') || keys.has('s')) aim.y += sp;
  const ar = Math.hypot(aim.x, aim.y);
  if (ar > 1.32) { aim.x *= 1.32 / ar; aim.y *= 1.32 / ar; }

  if (charging) {
    power += powerDir * dt * 95;
    if (power >= 100) { power = 100; powerDir = -1; }
    if (power <= 0) { power = 0; powerDir = 1; }
    const inSweet = power >= SWEET_LO && power <= SWEET_HI;
    if (inSweet && !sweetPinged) { sweetPinged = true; sfx.sweet(); }
    if (!inSweet) sweetPinged = false;
  }
  if (state === 'fly' && fly) {
    fly.t += dt / fly.dur;
    if (fly.t >= 1) landDart();
  } else if (state === 'aim' && settleTimer > 0) {
    settleTimer -= dt;
    if (settleTimer <= 0) advanceAfterSettle();
  }
}

function render() {
  buttons = [];
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const g = geom();
  drawBackground(g);
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  drawBoard(g);
  // stuck darts (current round only; cleared between rounds visually by round tag)
  for (const t of throws) {
    if (t.round !== round && state !== 'over') continue;
    if (state === 'over' && t.round !== ROUNDS) continue;
    drawDart(g.cx + t.x * g.R, g.cy + t.y * g.R, g.R * 0.34, t.color);
  }
  // flying dart: from lower-right foreground, shrinking into the board
  if (fly) {
    const t = Math.min(1, fly.t), e = 1 - Math.pow(1 - t, 2.4);
    const sx = g.cx + g.R * 0.85, sy = H + 30;
    const ex = g.cx + fly.x * g.R, ey = g.cy + fly.y * g.R;
    const x = sx + (ex - sx) * e, y = sy + (ey - sy) * e - Math.sin(e * Math.PI) * g.R * 0.22;
    const len = g.R * (0.95 - 0.61 * e);
    drawDart(x, y, len, fly.color, -0.62 - (1 - e) * 0.5);
  }
  ctx.restore();
  if (flash > 0) { ctx.fillStyle = `rgba(255,214,110,${flash * 0.35})`; ctx.fillRect(0, 0, W, H); }
  // particles + floaters
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
    ctx.fillStyle = p.c; ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
  }
  ctx.globalAlpha = 1;
  for (const f of floaters) {
    ctx.globalAlpha = Math.max(0, 1 - f.t / 1.15);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 8;
    text(f.text, f.x, f.y, f.big ? 40 : 28, f.text === 'MISS' ? '#c9c2b2' : '#ffe9b0', 'center', 900);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  drawCrosshair(g);
  drawHUD(g);
  drawScorecard(g);
  if (state === 'aim' || state === 'fly') drawPowerBar(g);
  if (bannerTimer > 0 && (state === 'aim' || state === 'fly')) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, bannerTimer / 0.4);
    ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 16;
    text(banner, g.wide ? g.cx : W / 2, Math.max(82, g.cy - g.R * 1.52), Math.max(22, g.R * 0.13), '#ffe9b0', 'center', 900, 'Georgia, serif');
    ctx.restore();
  }
  if (state === 'menu') drawMenu();
  else if (state === 'pause') drawPause();
  else if (state === 'over') drawOver();
  // vignette
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
}

// ---------- input ----------
function pointerAim(e) {
  const g = geom();
  aim.x = (e.clientX - g.cx) / g.R;
  aim.y = (e.clientY - g.cy) / g.R;
  const ar = Math.hypot(aim.x, aim.y);
  if (ar > 1.32) { aim.x *= 1.32 / ar; aim.y *= 1.32 / ar; }
}
function hitButton(x, y) {
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.id;
  }
  return null;
}
function pressButton(id) {
  ensureAudio(); sfx.click();
  if (id === 'start' || id === 'restart') startGame();
  else if (id === 'resume') state = pausedFrom;
  else if (id === 'menu') toMenu();
  else if (id === 'mute') toggleMute();
  else if (id === 'pause') togglePause();
}
function togglePause() {
  if (state === 'aim' || state === 'fly') { pausedFrom = state; state = 'pause'; charging = false; power = 0; }
  else if (state === 'pause') state = pausedFrom;
}
canvas.addEventListener('pointermove', (e) => { if (state === 'aim') pointerAim(e); });
canvas.addEventListener('pointerdown', (e) => {
  ensureAudio();
  const id = hitButton(e.clientX, e.clientY);
  if (id) { pressButton(id); return; }
  if (state === 'aim' && settleTimer <= 0) {
    pointerAim(e);
    charging = true; power = 0; powerDir = 1; sweetPinged = false;
  }
});
addEventListener('pointerup', () => {
  if (charging && state === 'aim') throwDart();
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys.add(k);
  ensureAudio();
  if (k === 'm') toggleMute();
  else if (k === 'p' || k === 'escape') togglePause();
  else if (k === 'r' && state !== 'menu') startGame();
  else if (k === 'enter' && (state === 'menu' || state === 'over')) startGame();
  else if (k === ' ' && state === 'menu') startGame();
  else if (k === ' ' && state === 'over') startGame();
  else if (k === ' ' && state === 'aim' && settleTimer <= 0 && !charging) {
    charging = true; power = 0; powerDir = 1; sweetPinged = false;
  }
});
addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  keys.delete(k);
  if (k === ' ' && charging && state === 'aim') throwDart();
});

// ---------- main loop ----------
let lastTs = 0, firstFrame = true;
function frame(ts) {
  const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  update(dt);
  render();
  if (firstFrame) { firstFrame = false; window.__shotReady = true; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Test hooks (headless verification).
window.__state = function () {
  return { state, round, total, best, throws: throws.length, lastLabel, lastScore, charging, power: Math.round(power) };
};
window.__darts = {
  state: window.__state,
  start: startGame,
  scoreAt,
  setAim: (x, y) => { aim.x = x; aim.y = y; },
  throwAt: (x, y, p = 72) => { // deterministic-ish throw for tests: no sway
    if (state !== 'aim' || settleTimer > 0) return false;
    const res = scoreAt(x, y);
    fly = { x, y, t: 0, dur: 0.05, score: res.score, label: res.label, color: FLIGHT_COLORS[dartsThisRound() % 3] };
    state = 'fly'; settleTimer = 0; return true;
  },
};
