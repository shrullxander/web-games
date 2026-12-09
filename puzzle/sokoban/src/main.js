// SOKOBAN — a push-box puzzle. Push every crate onto a glowing goal pad.
// 10 hand-designed levels (solver-verified), undo, restart, level select,
// best-per-level stars saved in localStorage, WebAudio sound effects.
// ?selftest=1 solves all levels with the shipped BFS solver, replays level
// 1's solution through the real move code, and reports JSON in #selftest-result.
// ?shot=menu|play|win stages a scene (for screenshots).
import { LEVELS, parseLevel } from './levels.js';
import { solveLevel } from './solver.js';

const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const BEST_KEY = 'sokoban.best.v1';
const MUTE_KEY = 'sokoban.muted';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const GOLD = '#f5d67a';
const EMERALD = '#34d399';

const SOUNDS = {
  move: { type: 'sine', from: 300, to: 360, gain: 0.035, time: 0.05 },
  push: { type: 'triangle', from: 170, to: 110, gain: 0.09, time: 0.1 },
  bump: { type: 'square', from: 90, to: 70, gain: 0.05, time: 0.07 },
  goal: { type: 'sine', from: 660, to: 990, gain: 0.07, time: 0.14 },
  undo: { type: 'sine', from: 420, to: 260, gain: 0.05, time: 0.08 },
  click: { type: 'sine', from: 520, to: 700, gain: 0.05, time: 0.06 },
  win: { type: 'triangle', from: 523, to: 1046, gain: 0.09, time: 0.35 },
};
const WIN_NOTES = [523, 659, 784, 1046, 1318];

function createAudio() {
  let ctx = null, muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { muted = false; }
  function unlock() {
    if (ctx) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    } catch { ctx = null; }
  }
  function tone(spec, when = 0) {
    if (muted || !ctx) return;
    try {
      const t = ctx.currentTime + when;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = spec.type;
      o.frequency.setValueAtTime(spec.from, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(1, spec.to), t + spec.time);
      g.gain.setValueAtTime(spec.gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + spec.time);
      o.connect(g).connect(ctx.destination);
      o.start(t); o.stop(t + spec.time + 0.02);
    } catch { /* audio is best-effort */ }
  }
  return {
    unlock,
    play(name) { tone(SOUNDS[name] || SOUNDS.click); },
    jingle() { WIN_NOTES.forEach((f, i) => tone({ type: 'triangle', from: f, to: f, gain: 0.08, time: 0.22 }, i * 0.11)); },
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* ignore */ }
      return muted;
    },
  };
}

function loadBest() {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    if (!raw) return { levels: {}, unlocked: 0 };
    const b = JSON.parse(raw);
    return { levels: b.levels || {}, unlocked: b.unlocked || 0 };
  } catch { return { levels: {}, unlocked: 0 }; }
}
function saveBest(b) {
  try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch { /* ignore */ }
}
function starsFor(pushes, par) {
  if (pushes <= par) return 3;
  if (pushes <= Math.ceil(par * 1.5)) return 2;
  return 1;
}
function fmtTime(s) {
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  return m + ':' + String(ss).padStart(2, '0');
}

const canvas = document.getElementById('game');
const ctx2d = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const selftestEl = document.getElementById('selftest-result');
const audio = createAudio();
const params = new URLSearchParams(location.search);

// ---------- game state ----------
const best = loadBest();
let screen = 'menu'; // menu | levels | play | pause | win | done
let levelIndex = 0;
let board = null; // {rows,cols,walls:Set,goals:Set,crates:[{x,y,rx,ry}],worker:{x,y,rx,ry,fdx,fdy}}
let moves = 0, pushes = 0, seconds = 0, timerOn = false;
let undoStack = [];
let won = false, winTimer = 0, winShown = false;
let particles = [];
let toast = null; // {text, until}
let showHelp = false;
let mouse = { x: -1, y: -1 };
let buttons = [];
let time = 0;
let dust = [];
for (let i = 0; i < 70; i++) {
  dust.push({ x: Math.random() * FIELD.w, y: Math.random() * FIELD.h, r: 0.6 + Math.random() * 1.8, s: 4 + Math.random() * 10, a: 0.15 + Math.random() * 0.35 });
}
let bgStars = [];
for (let i = 0; i < 90; i++) bgStars.push({ x: Math.random() * FIELD.w, y: Math.random() * FIELD.h, r: 0.6 + Math.random() * 1.4, tw: Math.random() * TAU });

function totalStars() {
  return Object.values(best.levels).reduce((s, l) => s + (l.stars || 0), 0);
}
function firstUnfinished() {
  for (let i = 0; i < LEVELS.length; i++) if (!best.levels[i]) return i;
  return LEVELS.length - 1;
}

function loadLevel(i) {
  levelIndex = i;
  const parsed = parseLevel(LEVELS[i]);
  board = {
    rows: parsed.rows, cols: parsed.cols,
    walls: parsed.walls, goals: parsed.goals,
    crates: parsed.crates.map((c) => ({ x: c.x, y: c.y, rx: c.x, ry: c.y })),
    worker: { x: parsed.worker.x, y: parsed.worker.y, rx: parsed.worker.x, ry: parsed.worker.y, fdx: 0, fdy: 1 },
  };
  moves = 0; pushes = 0; seconds = 0; timerOn = false;
  undoStack = [];
  won = false; winTimer = 0; winShown = false;
  particles = [];
  toast = null;
  screen = 'play';
  announce('Level ' + (i + 1) + ': ' + LEVELS[i].name + '. Push all crates onto the green pads.');
}

function announce(msg) { if (statusEl) statusEl.textContent = msg; }

function snapshot() {
  return {
    worker: { x: board.worker.x, y: board.worker.y },
    crates: board.crates.map((c) => ({ x: c.x, y: c.y })),
    moves, pushes, seconds, timerOn,
  };
}
function restore(s) {
  board.worker.x = s.worker.x; board.worker.y = s.worker.y;
  board.worker.rx = s.worker.x; board.worker.ry = s.worker.y;
  s.crates.forEach((c, i) => { board.crates[i].x = c.x; board.crates[i].y = c.y; board.crates[i].rx = c.x; board.crates[i].ry = c.y; });
  moves = s.moves; pushes = s.pushes; seconds = s.seconds; timerOn = s.timerOn;
}

function isWall(x, y) { return board.walls.has(x + ',' + y); }
function isGoal(x, y) { return board.goals.has(x + ',' + y); }
function crateAt(x, y) { return board.crates.find((c) => c.x === x && c.y === y) || null; }

function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, v = (0.4 + Math.random() * 0.6) * speed;
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: 0.7 + Math.random() * 0.5, t: 0, color, r: 2 + Math.random() * 3.5 });
  }
}
function confetti() {
  const colors = [GOLD, EMERALD, '#60a5fa', '#fb7185', '#a78bfa', '#fbbf24'];
  for (let i = 0; i < 140; i++) {
    particles.push({
      x: Math.random() * FIELD.w, y: -20 - Math.random() * 120,
      vx: (Math.random() - 0.5) * 60, vy: 90 + Math.random() * 140,
      life: 2.2 + Math.random() * 1.2, t: 0,
      color: colors[i % colors.length], r: 3 + Math.random() * 4, spin: Math.random() * TAU,
    });
  }
}

function checkDeadlock() {
  // Corner deadlock: crate in a non-goal corner (walls on two perpendicular sides).
  for (const c of board.crates) {
    if (isGoal(c.x, c.y)) continue;
    const up = isWall(c.x, c.y - 1), down = isWall(c.x, c.y + 1);
    const left = isWall(c.x - 1, c.y), right = isWall(c.x + 1, c.y);
    if ((up || down) && (left || right)) {
      toast = { text: 'A crate is stuck in a corner — press U to undo', until: time + 3 };
      return;
    }
  }
  // 2x2 block of crates, none on a goal, can never move.
  for (const c of board.crates) {
    if (isGoal(c.x, c.y)) continue;
    const a = crateAt(c.x + 1, c.y), b = crateAt(c.x, c.y + 1), d = crateAt(c.x + 1, c.y + 1);
    if (a && b && d && !isGoal(a.x, a.y) && !isGoal(b.x, b.y) && !isGoal(d.x, d.y)) {
      toast = { text: 'Crates locked in a 2×2 block — press U to undo', until: time + 3 };
      return;
    }
  }
}

function tryMove(dx, dy) {
  if (!board || won || screen !== 'play') return false;
  const w = board.worker;
  const nx = w.x + dx, ny = w.y + dy;
  if (isWall(nx, ny)) { audio.play('bump'); return false; }
  const crate = crateAt(nx, ny);
  undoStack.push(snapshot());
  if (undoStack.length > 500) undoStack.shift();
  if (crate) {
    const bx = nx + dx, by = ny + dy;
    if (isWall(bx, by) || crateAt(bx, by)) { undoStack.pop(); audio.play('bump'); return false; }
    crate.x = bx; crate.y = by;
    pushes++;
    audio.play('push');
    if (isGoal(bx, by)) {
      const pos = cellToPx(bx, by);
      burst(pos.cx, pos.cy, EMERALD, 16, 120);
      audio.play('goal');
    }
    checkDeadlock();
  } else {
    audio.play('move');
  }
  w.x = nx; w.y = ny; w.fdx = dx; w.fdy = dy;
  moves++;
  if (!timerOn) timerOn = true;
  if (board.crates.every((c) => isGoal(c.x, c.y))) {
    won = true;
    winTimer = 0.7;
    timerOn = false;
    audio.jingle();
    confetti();
    const stars = starsFor(pushes, LEVELS[levelIndex].par);
    const prev = best.levels[levelIndex];
    if (!prev || pushes < prev.pushes || stars > prev.stars) {
      best.levels[levelIndex] = {
        pushes, moves, time: Math.round(seconds),
        stars: Math.max(stars, prev ? prev.stars : 0),
      };
    }
    best.unlocked = Math.max(best.unlocked, Math.min(levelIndex + 1, LEVELS.length - 1));
    saveBest(best);
    announce('Level complete! ' + stars + ' stars, ' + pushes + ' pushes.');
  }
  return true;
}

function undo() {
  if (!board || screen !== 'play' || undoStack.length === 0) return;
  const wasWon = won;
  restore(undoStack.pop());
  if (wasWon) { won = false; winShown = false; }
  toast = null;
  audio.play('undo');
}
function restartLevel() {
  if (!board) return;
  loadLevel(levelIndex);
  audio.play('click');
}

// BFS walk path for the worker (crates are obstacles). Returns dir keys.
function walkPath(tx, ty) {
  const w = board.worker;
  const crateSet = new Set(board.crates.map((c) => c.y * board.cols + c.x));
  const start = w.y * board.cols + w.x, target = ty * board.cols + tx;
  const prev = new Map([[start, null]]);
  const q = [start];
  const DIRS = [[0, -1, 'U'], [0, 1, 'D'], [-1, 0, 'L'], [1, 0, 'R']];
  for (let h = 0; h < q.length; h++) {
    const p = q[h];
    if (p === target) break;
    const x = p % board.cols, y = Math.floor(p / board.cols);
    for (const [dx, dy, k] of DIRS) {
      const nx = x + dx, ny = y + dy, np = ny * board.cols + nx;
      if (isWall(nx, ny) || crateSet.has(np) || prev.has(np)) continue;
      prev.set(np, { from: p, key: k });
      q.push(np);
    }
  }
  if (!prev.has(target)) return null;
  const out = [];
  let p = target;
  while (prev.get(p)) { out.push(prev.get(p).key); p = prev.get(p).from; }
  return out.reverse();
}

// ---------- layout ----------
function boardLayout() {
  const cell = Math.max(28, Math.min(64, Math.floor(Math.min(920 / board.cols, 540 / board.rows))));
  const bw = cell * board.cols, bh = cell * board.rows;
  return { cell, ox: (FIELD.w - bw) / 2, oy: 78 + (548 - bh) / 2 };
}
function cellToPx(cx, cy) {
  const L = boardLayout();
  return { x: L.ox + cx * L.cell, y: L.oy + cy * L.cell, cx: L.ox + (cx + 0.5) * L.cell, cy: L.oy + (cy + 0.5) * L.cell, cell: L.cell };
}

// ---------- drawing helpers ----------
function rr(x, y, w, h, r) {
  ctx2d.beginPath();
  ctx2d.moveTo(x + r, y);
  ctx2d.arcTo(x + w, y, x + w, y + h, r);
  ctx2d.arcTo(x + w, y + h, x, y + h, r);
  ctx2d.arcTo(x, y + h, x, y, r);
  ctx2d.arcTo(x, y, x + w, y, r);
  ctx2d.closePath();
}
function text(str, x, y, size, color, weight = 700, align = 'left', font = FONT) {
  ctx2d.font = weight + ' ' + size + 'px ' + font;
  ctx2d.fillStyle = color;
  ctx2d.textAlign = align;
  ctx2d.textBaseline = 'middle';
  ctx2d.fillText(str, x, y);
}
function drawButton(b) {
  const hover = mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h;
  ctx2d.save();
  if (b.primary) {
    const g = ctx2d.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    g.addColorStop(0, '#ffe9a8'); g.addColorStop(0.5, '#f5c542'); g.addColorStop(1, '#d99a12');
    ctx2d.fillStyle = g;
    ctx2d.shadowColor = 'rgba(245,197,66,0.55)';
    ctx2d.shadowBlur = hover ? 26 : 14;
  } else {
    ctx2d.fillStyle = hover ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.07)';
    ctx2d.strokeStyle = 'rgba(245,214,122,0.45)';
    ctx2d.lineWidth = 1.5;
  }
  rr(b.x, b.y, b.w, b.h, 12);
  ctx2d.fill();
  if (!b.primary) ctx2d.stroke();
  ctx2d.restore();
  text(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, b.size || 19, b.primary ? '#241a02' : '#f4efe4', 800, 'center');
}
function addButton(x, y, w, h, label, action, opts = {}) {
  const b = { x, y, w, h, label, action, primary: !!opts.primary, size: opts.size };
  buttons.push(b);
  drawButton(b);
  return b;
}
function drawStars(cx, y, stars, size = 26, gap = 8) {
  const total = size * 3 + gap * 2;
  for (let i = 0; i < 3; i++) {
    const x = cx - total / 2 + size / 2 + i * (size + gap);
    drawStar(x, y, size / 2, i < stars ? GOLD : 'rgba(255,255,255,0.18)', i < stars);
  }
}
function drawStar(x, y, r, color, glow) {
  ctx2d.save();
  if (glow) { ctx2d.shadowColor = 'rgba(245,214,122,0.8)'; ctx2d.shadowBlur = 12; }
  ctx2d.fillStyle = color;
  ctx2d.beginPath();
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? r : r * 0.45;
    const px = x + Math.cos(ang) * rad, py = y + Math.sin(ang) * rad;
    if (i === 0) ctx2d.moveTo(px, py); else ctx2d.lineTo(px, py);
  }
  ctx2d.closePath();
  ctx2d.fill();
  ctx2d.restore();
}

// ---------- screens ----------
function drawBackground() {
  const g = ctx2d.createLinearGradient(0, 0, 0, FIELD.h);
  g.addColorStop(0, '#0b1026');
  g.addColorStop(0.55, '#121a3d');
  g.addColorStop(1, '#0a0d20');
  ctx2d.fillStyle = g;
  ctx2d.fillRect(0, 0, FIELD.w, FIELD.h);
  // nebula glows
  const glow = (x, y, r, color) => {
    const rg = ctx2d.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, color);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx2d.fillStyle = rg;
    ctx2d.fillRect(x - r, y - r, r * 2, r * 2);
  };
  glow(220, 130, 320, 'rgba(96,165,250,0.10)');
  glow(1080, 600, 340, 'rgba(245,214,122,0.08)');
  glow(640, 360, 420, 'rgba(52,211,153,0.05)');
  for (const s of bgStars) {
    ctx2d.globalAlpha = 0.35 + 0.3 * Math.sin(time * 1.4 + s.tw);
    ctx2d.fillStyle = '#e8ecff';
    ctx2d.beginPath(); ctx2d.arc(s.x, s.y, s.r, 0, TAU); ctx2d.fill();
  }
  ctx2d.globalAlpha = 1;
  for (const d of dust) {
    ctx2d.globalAlpha = d.a * (0.7 + 0.3 * Math.sin(time + d.x));
    ctx2d.fillStyle = '#cdd7ff';
    ctx2d.beginPath(); ctx2d.arc(d.x, d.y, d.r, 0, TAU); ctx2d.fill();
  }
  ctx2d.globalAlpha = 1;
}

function drawHud() {
  const lvl = LEVELS[levelIndex];
  const b = best.levels[levelIndex];
  ctx2d.fillStyle = 'rgba(6,8,20,0.55)';
  ctx2d.fillRect(0, 0, FIELD.w, 56);
  ctx2d.fillStyle = 'rgba(245,214,122,0.25)';
  ctx2d.fillRect(0, 56, FIELD.w, 1);
  text('◈ ' + (levelIndex + 1) + '/10 · ' + lvl.name, 124, 29, 20, '#f4efe4', 800);
  text('Moves ' + moves, 420, 29, 17, '#cdd7ff', 700);
  text('Pushes ' + pushes + '  ·  par ' + lvl.par, 540, 29, 17, '#cdd7ff', 700);
  text('⏱ ' + fmtTime(seconds), 700, 29, 17, '#cdd7ff', 700);
  if (b) text('Best ★' + b.stars + ' · ' + b.pushes + ' pushes', 800, 29, 16, GOLD, 700);
  else text('Best —', 800, 29, 16, 'rgba(205,215,255,0.6)', 700);
  addButton(972, 10, 70, 36, '↩ Undo', () => undo(), { size: 15 });
  addButton(1050, 10, 70, 36, '⟳ Retry', () => restartLevel(), { size: 15 });
  addButton(1128, 10, 44, 36, audio.muted ? '🔇' : '🔊', () => { audio.toggleMute(); audio.play('click'); }, { size: 15 });
  addButton(1180, 10, 76, 36, '❚❚ Pause', () => { if (screen === 'play') screen = 'pause'; }, { size: 15 });
}

function drawBoard() {
  const L = boardLayout();
  const { cell, ox, oy } = L;
  // board shadow panel
  ctx2d.save();
  ctx2d.shadowColor = 'rgba(0,0,0,0.6)';
  ctx2d.shadowBlur = 30;
  ctx2d.fillStyle = '#0d1129';
  rr(ox - 14, oy - 14, cell * board.cols + 28, cell * board.rows + 28, 16);
  ctx2d.fill();
  ctx2d.restore();
  ctx2d.strokeStyle = 'rgba(245,214,122,0.35)';
  ctx2d.lineWidth = 1.5;
  rr(ox - 14, oy - 14, cell * board.cols + 28, cell * board.rows + 28, 16);
  ctx2d.stroke();
  // floor tiles
  for (let y = 0; y < board.rows; y++) {
    for (let x = 0; x < board.cols; x++) {
      if (isWall(x, y)) continue;
      ctx2d.fillStyle = (x + y) % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.015)';
      ctx2d.fillRect(ox + x * cell, oy + y * cell, cell, cell);
    }
  }
  // goals
  const pulse = 0.5 + 0.5 * Math.sin(time * 3);
  for (const key of board.goals) {
    const [gx, gy] = key.split(',').map(Number);
    const p = cellToPx(gx, gy);
    const onGoal = !!crateAt(gx, gy);
    ctx2d.save();
    ctx2d.strokeStyle = onGoal ? EMERALD : 'rgba(52,211,153,' + (0.55 + 0.35 * pulse) + ')';
    ctx2d.lineWidth = 3;
    ctx2d.shadowColor = 'rgba(52,211,153,0.7)';
    ctx2d.shadowBlur = onGoal ? 18 : 8 + 8 * pulse;
    ctx2d.beginPath();
    ctx2d.arc(p.cx, p.cy, cell * 0.3, 0, TAU);
    ctx2d.stroke();
    ctx2d.fillStyle = onGoal ? 'rgba(52,211,153,0.35)' : 'rgba(52,211,153,' + (0.10 + 0.08 * pulse) + ')';
    ctx2d.beginPath();
    ctx2d.arc(p.cx, p.cy, cell * 0.3, 0, TAU);
    ctx2d.fill();
    ctx2d.restore();
  }
  // walls
  for (const key of board.walls) {
    const [wx, wy] = key.split(',').map(Number);
    const x = ox + wx * cell, y = oy + wy * cell;
    const g = ctx2d.createLinearGradient(x, y, x, y + cell);
    g.addColorStop(0, '#3d4a7a');
    g.addColorStop(0.5, '#26305a');
    g.addColorStop(1, '#171d3d');
    ctx2d.fillStyle = g;
    rr(x + 1.5, y + 1.5, cell - 3, cell - 3, 6);
    ctx2d.fill();
    ctx2d.fillStyle = 'rgba(255,255,255,0.14)';
    ctx2d.fillRect(x + 4, y + 3, cell - 8, 3);
    ctx2d.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx2d.lineWidth = 1;
    rr(x + 1.5, y + 1.5, cell - 3, cell - 3, 6);
    ctx2d.stroke();
  }
  // crates (render positions lerp toward logic positions)
  for (const c of board.crates) {
    const p = cellToPx(c.rx, c.ry);
    const onGoal = isGoal(c.x, c.y);
    const x = p.x + 2, y = p.y + 2, s = cell - 4;
    ctx2d.save();
    if (onGoal) { ctx2d.shadowColor = 'rgba(245,197,66,0.9)'; ctx2d.shadowBlur = 18; }
    const g = ctx2d.createLinearGradient(x, y, x, y + s);
    if (onGoal) { g.addColorStop(0, '#ffe9a8'); g.addColorStop(0.5, '#f5c542'); g.addColorStop(1, '#b97e0e'); }
    else { g.addColorStop(0, '#e8a34c'); g.addColorStop(0.5, '#c47a1e'); g.addColorStop(1, '#7c4a08'); }
    ctx2d.fillStyle = g;
    rr(x, y, s, s, 7);
    ctx2d.fill();
    ctx2d.restore();
    ctx2d.strokeStyle = onGoal ? '#8a5c05' : 'rgba(60,30,0,0.7)';
    ctx2d.lineWidth = 2;
    rr(x, y, s, s, 7);
    ctx2d.stroke();
    // planks
    ctx2d.strokeStyle = onGoal ? 'rgba(138,92,5,0.8)' : 'rgba(60,30,0,0.55)';
    ctx2d.lineWidth = 2.5;
    ctx2d.beginPath();
    ctx2d.moveTo(x + 4, y + 4); ctx2d.lineTo(x + s - 4, y + s - 4);
    ctx2d.moveTo(x + s - 4, y + 4); ctx2d.lineTo(x + 4, y + s - 4);
    ctx2d.stroke();
    ctx2d.strokeStyle = onGoal ? 'rgba(138,92,5,0.5)' : 'rgba(60,30,0,0.35)';
    ctx2d.strokeRect(x + 7, y + 7, s - 14, s - 14);
    if (onGoal) {
      ctx2d.fillStyle = '#fff7d6';
      ctx2d.font = '800 ' + Math.floor(cell * 0.34) + 'px ' + FONT;
      ctx2d.textAlign = 'center';
      ctx2d.textBaseline = 'middle';
      ctx2d.fillText('✓', p.cx, p.cy + 1);
    }
  }
  // worker
  const w = board.worker;
  const p = cellToPx(w.rx, w.ry);
  const s = cell;
  const cx = p.cx, cy = p.cy;
  const bob = Math.sin(time * 6) * 1.5;
  ctx2d.save();
  ctx2d.shadowColor = 'rgba(45,212,191,0.7)';
  ctx2d.shadowBlur = 14;
  // body (overalls)
  const bg = ctx2d.createLinearGradient(cx - s * 0.26, cy, cx + s * 0.26, cy);
  bg.addColorStop(0, '#2dd4bf'); bg.addColorStop(1, '#0d9488');
  ctx2d.fillStyle = bg;
  rr(cx - s * 0.26, cy - s * 0.05 + bob, s * 0.52, s * 0.42, 8);
  ctx2d.fill();
  ctx2d.restore();
  // head
  ctx2d.fillStyle = '#ffd9b3';
  ctx2d.beginPath(); ctx2d.arc(cx, cy - s * 0.2 + bob, s * 0.21, 0, TAU); ctx2d.fill();
  // helmet
  ctx2d.fillStyle = '#fbbf24';
  ctx2d.beginPath(); ctx2d.arc(cx, cy - s * 0.22 + bob, s * 0.22, Math.PI, 0); ctx2d.fill();
  ctx2d.fillRect(cx - s * 0.22, cy - s * 0.24 + bob, s * 0.44, s * 0.06);
  // eyes (look toward facing)
  ctx2d.fillStyle = '#1f2937';
  const ex = w.fdx * s * 0.05, ey = w.fdy * s * 0.05;
  ctx2d.beginPath(); ctx2d.arc(cx - s * 0.07 + ex, cy - s * 0.2 + ey + bob, s * 0.028, 0, TAU); ctx2d.fill();
  ctx2d.beginPath(); ctx2d.arc(cx + s * 0.07 + ex, cy - s * 0.2 + ey + bob, s * 0.028, 0, TAU); ctx2d.fill();
  // boots
  ctx2d.fillStyle = '#5b3a1a';
  rr(cx - s * 0.24, cy + s * 0.34 + bob, s * 0.18, s * 0.09, 3); ctx2d.fill();
  rr(cx + s * 0.06, cy + s * 0.34 + bob, s * 0.18, s * 0.09, 3); ctx2d.fill();
}

function drawDpad() {
  const s = 52, gap = 6;
  const bx = FIELD.w - 30 - s * 3 - gap * 2, by = FIELD.h - 30 - s * 3 - gap * 2;
  const defs = [
    { dx: 0, dy: -1, label: '▲', x: bx + s + gap, y: by },
    { dx: 0, dy: 1, label: '▼', x: bx + s + gap, y: by + s * 2 + gap * 2 },
    { dx: -1, dy: 0, label: '◀', x: bx, y: by + s + gap },
    { dx: 1, dy: 0, label: '▶', x: bx + s * 2 + gap * 2, y: by + s + gap },
  ];
  for (const d of defs) {
    addButton(d.x, d.y, s, s, d.label, () => { audio.unlock(); tryMove(d.dx, d.dy); }, { size: 20 });
  }
}

function drawToast() {
  if (!toast || time > toast.until) return;
  const w = ctx2d.measureText(toast.text).width;
  ctx2d.font = '700 16px ' + FONT;
  const tw = ctx2d.measureText(toast.text).width + 32;
  ctx2d.fillStyle = 'rgba(10,10,25,0.85)';
  rr(FIELD.w / 2 - tw / 2, FIELD.h - 78, tw, 36, 18);
  ctx2d.fill();
  ctx2d.strokeStyle = 'rgba(245,214,122,0.5)';
  ctx2d.stroke();
  text(toast.text, FIELD.w / 2, FIELD.h - 59, 16, '#ffe9a8', 700, 'center');
}

function overlayPanel(x, y, w, h) {
  ctx2d.fillStyle = 'rgba(4,6,18,0.72)';
  ctx2d.fillRect(0, 0, FIELD.w, FIELD.h);
  ctx2d.save();
  ctx2d.shadowColor = 'rgba(0,0,0,0.7)';
  ctx2d.shadowBlur = 40;
  const g = ctx2d.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, '#1a2148');
  g.addColorStop(1, '#0e1330');
  ctx2d.fillStyle = g;
  rr(x, y, w, h, 20);
  ctx2d.fill();
  ctx2d.restore();
  ctx2d.strokeStyle = 'rgba(245,214,122,0.5)';
  ctx2d.lineWidth = 1.5;
  rr(x, y, w, h, 20);
  ctx2d.stroke();
}

function drawMenu() {
  text('SOKOBAN', FIELD.w / 2, 150, 84, GOLD, 900, 'center');
  ctx2d.save();
  ctx2d.shadowColor = 'rgba(245,214,122,0.6)';
  ctx2d.shadowBlur = 30;
  text('SOKOBAN', FIELD.w / 2, 150, 84, GOLD, 900, 'center');
  ctx2d.restore();
  text('Push every crate onto a glowing pad. Think ahead — every push counts.', FIELD.w / 2, 210, 21, '#cdd7ff', 600, 'center');
  // mini board illustration: a crate sliding onto a goal
  const ix = FIELD.w / 2 - 90, iy = 250, c = 60;
  ctx2d.fillStyle = '#0d1129';
  rr(ix - 14, iy - 14, c * 3 + 28, c + 28, 14);
  ctx2d.fill();
  ctx2d.strokeStyle = 'rgba(245,214,122,0.35)';
  ctx2d.stroke();
  ctx2d.save();
  ctx2d.strokeStyle = 'rgba(52,211,153,0.9)';
  ctx2d.lineWidth = 3;
  ctx2d.shadowColor = 'rgba(52,211,153,0.8)';
  ctx2d.shadowBlur = 14;
  ctx2d.beginPath(); ctx2d.arc(ix + c * 2.5, iy + c / 2, c * 0.28, 0, TAU); ctx2d.stroke();
  ctx2d.restore();
  const g = ctx2d.createLinearGradient(ix + c, iy, ix + c * 2, iy + c);
  g.addColorStop(0, '#e8a34c'); g.addColorStop(1, '#7c4a08');
  ctx2d.fillStyle = g;
  rr(ix + c + 3, iy + 3, c - 6, c - 6, 8);
  ctx2d.fill();
  ctx2d.strokeStyle = 'rgba(60,30,0,0.7)';
  ctx2d.lineWidth = 2;
  rr(ix + c + 3, iy + 3, c - 6, c - 6, 8);
  ctx2d.stroke();
  ctx2d.fillStyle = '#ffd9b3';
  ctx2d.beginPath(); ctx2d.arc(ix + c / 2, iy + c / 2, c * 0.2, 0, TAU); ctx2d.fill();
  ctx2d.fillStyle = '#fbbf24';
  ctx2d.beginPath(); ctx2d.arc(ix + c / 2, iy + c / 2 - 2, c * 0.21, Math.PI, 0); ctx2d.fill();
  text('→', ix + c * 2.5 - 78, iy + c / 2, 26, GOLD, 800, 'center');
  const stars = totalStars();
  text('★ ' + stars + ' / 30 stars earned', FIELD.w / 2, 360, 18, GOLD, 700, 'center');
  const next = firstUnfinished();
  // The help overlay covers the menu buttons: do not register them while
  // it is open, or clicks on the panel would fire the buttons underneath.
  if (!showHelp) {
    addButton(FIELD.w / 2 - 130, 396, 260, 56, best.levels[next] || next > 0 ? '▶  Continue — Level ' + (next + 1) : '▶  Play — Level 1', () => { audio.unlock(); audio.play('click'); loadLevel(next); }, { primary: true, size: 20 });
    addButton(FIELD.w / 2 - 130, 466, 126, 48, 'Levels', () => { audio.play('click'); screen = 'levels'; }, { size: 18 });
    addButton(FIELD.w / 2 + 4, 466, 126, 48, 'How to play', () => { audio.play('click'); showHelp = !showHelp; }, { size: 18 });
  }
  if (showHelp) {
    overlayPanel(FIELD.w / 2 - 330, 120, 660, 420);
    text('How to play', FIELD.w / 2, 160, 28, GOLD, 800, 'center');
    const lines = [
      'Move with Arrow keys / WASD, swipe, or the on-screen pad.',
      'Walk into a crate to push it — crates cannot be pulled.',
      'Park every crate on a green pad to clear the level.',
      'A crate in a corner (not on a pad) is stuck forever.',
      '',
      'U — undo a move      R — restart the level',
      'P — pause      M — mute      Esc — pause / back',
      '',
      'Stars: 3★ for par pushes, 2★ up to 1.5× par, else 1★.',
      'Best results are saved in your browser.',
    ];
    lines.forEach((l, i) => text(l, FIELD.w / 2, 205 + i * 30, l ? 18 : 10, '#e8ecff', 600, 'center'));
    addButton(FIELD.w / 2 - 70, 480, 140, 44, 'Got it', () => { showHelp = false; audio.play('click'); }, { primary: true, size: 18 });
  }
  text('Arrows / WASD move · U undo · R restart · P pause · M mute', FIELD.w / 2, 560, 15, 'rgba(205,215,255,0.65)', 600, 'center');
  text('10 levels · best scores saved in your browser', FIELD.w / 2, 588, 15, 'rgba(205,215,255,0.65)', 600, 'center');
}

function drawLevels() {
  text('Choose a level', FIELD.w / 2, 84, 40, GOLD, 900, 'center');
  text('★ ' + totalStars() + ' / 30 stars', FIELD.w / 2, 122, 18, GOLD, 700, 'center');
  const cols = 5, cw = 190, ch = 130, gx = (FIELD.w - cols * cw - (cols - 1) * 20) / 2, gy = 160;
  LEVELS.forEach((lvl, i) => {
    const x = gx + (i % cols) * (cw + 20), y = gy + Math.floor(i / cols) * (ch + 20);
    const locked = i > best.unlocked;
    const b = best.levels[i];
    ctx2d.save();
    ctx2d.fillStyle = locked ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.07)';
    ctx2d.strokeStyle = b ? 'rgba(245,214,122,0.55)' : 'rgba(245,214,122,0.25)';
    ctx2d.lineWidth = 1.5;
    rr(x, y, cw, ch, 14);
    ctx2d.fill();
    ctx2d.stroke();
    ctx2d.restore();
    if (locked) {
      text('🔒', x + cw / 2, y + 44, 30, 'rgba(205,215,255,0.5)', 700, 'center');
      text('Level ' + (i + 1), x + cw / 2, y + 88, 17, 'rgba(205,215,255,0.5)', 700, 'center');
    } else {
      text('Level ' + (i + 1), x + cw / 2, y + 30, 18, '#f4efe4', 800, 'center');
      text(lvl.name, x + cw / 2, y + 58, 16, '#cdd7ff', 600, 'center');
      if (b) drawStars(x + cw / 2, y + 92, b.stars, 18, 5);
      else text('— not cleared —', x + cw / 2, y + 92, 14, 'rgba(205,215,255,0.5)', 600, 'center');
      buttons.push({
        x, y, w: cw, h: ch, label: '', action: () => { audio.unlock(); audio.play('click'); loadLevel(i); },
      });
    }
  });
  addButton(FIELD.w / 2 - 70, 480, 140, 48, '← Menu', () => { screen = 'menu'; audio.play('click'); }, { size: 18 });
  text('Clear a level to unlock the next one.', FIELD.w / 2, 560, 15, 'rgba(205,215,255,0.65)', 600, 'center');
}

function drawPause() {
  drawBoard();
  drawHud();
  overlayPanel(FIELD.w / 2 - 260, 170, 520, 360);
  text('Paused', FIELD.w / 2, 220, 36, GOLD, 900, 'center');
  text(LEVELS[levelIndex].name + ' — Level ' + (levelIndex + 1), FIELD.w / 2, 258, 18, '#cdd7ff', 600, 'center');
  addButton(FIELD.w / 2 - 110, 290, 220, 48, '▶  Resume', () => { screen = 'play'; audio.play('click'); }, { primary: true, size: 19 });
  addButton(FIELD.w / 2 - 110, 348, 220, 48, '⟳  Restart level', () => { restartLevel(); }, { size: 18 });
  addButton(FIELD.w / 2 - 110, 406, 220, 48, 'Levels', () => { screen = 'levels'; audio.play('click'); }, { size: 18 });
  addButton(FIELD.w / 2 - 110, 464, 220, 48, audio.muted ? '🔇  Sound: off' : '🔊  Sound: on', () => { audio.toggleMute(); audio.play('click'); }, { size: 18 });
}

function drawWin() {
  drawBoard();
  drawHud();
  const lvl = LEVELS[levelIndex];
  const b = best.levels[levelIndex];
  const stars = starsFor(pushes, lvl.par);
  const isLast = levelIndex === LEVELS.length - 1;
  overlayPanel(FIELD.w / 2 - 300, 140, 600, 420);
  text(isLast ? '🏆 All levels complete!' : 'Level complete!', FIELD.w / 2, 190, 34, GOLD, 900, 'center');
  const pop = winShown ? 1 : Math.min(1, (0.7 - winTimer) / 0.25);
  ctx2d.save();
  ctx2d.translate(FIELD.w / 2, 252);
  ctx2d.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop);
  drawStars(0, 0, stars, 40, 14);
  ctx2d.restore();
  text(LEVELS[levelIndex].name + '  ·  Level ' + (levelIndex + 1) + ' of 10', FIELD.w / 2, 300, 18, '#cdd7ff', 600, 'center');
  text('Moves ' + moves + '   ·   Pushes ' + pushes + '  (par ' + lvl.par + ')', FIELD.w / 2, 336, 19, '#f4efe4', 700, 'center');
  text('Time ' + fmtTime(seconds) + (b && b.pushes < pushes ? '   ·   Best ' + b.pushes + ' pushes ★' + b.stars : ''), FIELD.w / 2, 366, 18, '#cdd7ff', 600, 'center');
  if (isLast) {
    text('Total stars: ' + totalStars() + ' / 30', FIELD.w / 2, 400, 18, GOLD, 700, 'center');
    addButton(FIELD.w / 2 - 220, 440, 140, 50, '↻  Replay', () => { restartLevel(); }, { size: 18 });
    addButton(FIELD.w / 2 - 70, 440, 140, 50, 'Levels', () => { screen = 'levels'; audio.play('click'); }, { size: 18 });
    addButton(FIELD.w / 2 + 80, 440, 140, 50, 'Menu', () => { screen = 'menu'; audio.play('click'); }, { size: 18 });
  } else {
    addButton(FIELD.w / 2 - 230, 440, 140, 50, '↻  Replay', () => { restartLevel(); }, { size: 18 });
    addButton(FIELD.w / 2 - 80, 440, 160, 50, '▶  Next level', () => { audio.play('click'); loadLevel(levelIndex + 1); }, { primary: true, size: 19 });
    addButton(FIELD.w / 2 + 90, 440, 140, 50, 'Levels', () => { screen = 'levels'; audio.play('click'); }, { size: 18 });
  }
  text('Enter — next level · R — replay', FIELD.w / 2, 520, 15, 'rgba(205,215,255,0.65)', 600, 'center');
}

function drawParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.t += dt;
    if (p.t >= p.life) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 60 * dt;
    p.spin = (p.spin || 0) + dt * 3;
    ctx2d.globalAlpha = 1 - p.t / p.life;
    ctx2d.fillStyle = p.color;
    ctx2d.save();
    ctx2d.translate(p.x, p.y);
    ctx2d.rotate(p.spin);
    ctx2d.fillRect(-p.r / 2, -p.r / 2, p.r, p.r);
    ctx2d.restore();
  }
  ctx2d.globalAlpha = 1;
}

function render(dt) {
  ctx2d.clearRect(0, 0, FIELD.w, FIELD.h);
  buttons = [];
  drawBackground();
  if (screen === 'menu') drawMenu();
  else if (screen === 'levels') drawLevels();
  else if (screen === 'play') {
    drawBoard();
    drawHud();
    drawDpad();
    drawToast();
    text('Arrows / WASD move · U undo · R restart · P pause', FIELD.w / 2, FIELD.h - 18, 14, 'rgba(205,215,255,0.55)', 600, 'center');
  } else if (screen === 'pause') drawPause();
  else if (screen === 'win') drawWin();
  drawParticles(dt);
}

// ---------- update ----------
function update(dt) {
  time += dt;
  for (const d of dust) {
    d.y -= d.s * dt;
    if (d.y < -4) { d.y = FIELD.h + 4; d.x = Math.random() * FIELD.w; }
  }
  if (board && (screen === 'play')) {
    if (timerOn) seconds += dt;
    // smooth render positions
    const k = 1 - Math.exp(-dt * 16);
    const w = board.worker;
    w.rx += (w.x - w.rx) * k;
    w.ry += (w.y - w.ry) * k;
    for (const c of board.crates) {
      c.rx += (c.x - c.rx) * k;
      c.ry += (c.y - c.ry) * k;
    }
    if (won && !winShown) {
      winTimer -= dt;
      if (winTimer <= 0) { winShown = true; screen = 'win'; }
    }
  }
}

// ---------- input ----------
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  const sx = FIELD.w / r.width, sy = FIELD.h / r.height;
  return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
}
canvas.addEventListener('click', (e) => {
  audio.unlock();
  const p = canvasPos(e);
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      b.action();
      return;
    }
  }
});
canvas.addEventListener('mousemove', (e) => { mouse = canvasPos(e); });
let touchStart = null;
canvas.addEventListener('touchstart', (e) => {
  audio.unlock();
  const t = e.changedTouches[0];
  touchStart = { x: t.clientX, y: t.clientY };
}, { passive: true });
canvas.addEventListener('touchend', (e) => {
  if (!touchStart) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touchStart.x, dy = t.clientY - touchStart.y;
  touchStart = null;
  if (screen !== 'play' || Math.abs(dx) < 24 && Math.abs(dy) < 24) return;
  if (Math.abs(dx) > Math.abs(dy)) tryMove(dx > 0 ? 1 : -1, 0);
  else tryMove(0, dy > 0 ? 1 : -1);
}, { passive: true });

const KEYMAP = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};
window.addEventListener('keydown', (e) => {
  audio.unlock();
  if (KEYMAP[e.code]) {
    e.preventDefault();
    if (screen === 'play') {
      const [dx, dy] = KEYMAP[e.code];
      tryMove(dx, dy);
    }
    return;
  }
  if (e.code === 'KeyU') { if (screen === 'play') undo(); }
  else if (e.code === 'KeyR') { if (screen === 'play' || screen === 'win') restartLevel(); }
  else if (e.code === 'KeyM') { audio.toggleMute(); }
  else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (screen === 'play') screen = 'pause';
    else if (screen === 'pause') screen = 'play';
    else if (screen === 'levels') screen = 'menu';
    else if (showHelp) showHelp = false;
  } else if (e.code === 'Enter' || e.code === 'Space') {
    e.preventDefault();
    if (screen === 'menu' && showHelp) showHelp = false;
    else if (screen === 'menu') loadLevel(firstUnfinished());
    else if (screen === 'win') {
      if (levelIndex < LEVELS.length - 1) loadLevel(levelIndex + 1);
      else screen = 'levels';
    } else if (screen === 'pause') screen = 'play';
  }
});

// ---------- main loop ----------
function resize() {
  const scale = Math.min(window.innerWidth / FIELD.w, window.innerHeight / FIELD.h);
  canvas.width = FIELD.w;
  canvas.height = FIELD.h;
  canvas.style.width = Math.floor(FIELD.w * scale) + 'px';
  canvas.style.height = Math.floor(FIELD.h * scale) + 'px';
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || STEP);
  last = now;
  update(dt);
  render(dt);
  requestAnimationFrame(frame);
}

// ---------- self-test (?selftest=1) ----------
async function selftest() {
  const out = { levels: [], replay: null, undo: null, restart: null, errors: [] };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  try {
    for (let i = 0; i < LEVELS.length; i++) {
      const r = solveLevel(LEVELS[i]);
      out.levels.push({
        level: i + 1, name: LEVELS[i].name, solvable: r.solvable,
        pushes: r.pushes ?? null, moves: r.moves ?? null,
        par: LEVELS[i].par, parMatches: r.pushes === LEVELS[i].par,
        expanded: r.expanded, reason: r.reason || null,
      });
      await tick();
    }
    // Replay level 1's solution through the real move code.
    const sol = solveLevel(LEVELS[0]);
    loadLevel(0);
    const DIRS = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] };
    let ok = true, failAt = null;
    for (const pk of sol.path) {
      const [dx, dy] = DIRS[pk];
      const crate = crateAt(board.worker.x + dx, board.worker.y + dy);
      // The push key means the worker must end up pushing in that direction:
      // find the crate adjacent in that direction from the worker's region.
      // Walk to the cell behind the crate, then step into it.
      let target = null;
      for (const c of board.crates) {
        const bx = c.x - dx, by = c.y - dy;
        if (!isWall(bx, by) && !crateAt(bx, by)) {
          // is this crate pushable in direction (dx,dy)?
          const tx = c.x + dx, ty = c.y + dy;
          if (!isWall(tx, ty) && !crateAt(tx, ty)) { target = { c, bx, by }; break; }
        }
      }
      if (!target) { ok = false; failAt = 'no pushable crate for ' + pk; break; }
      const path = walkPath(target.bx, target.by);
      if (!path) { ok = false; failAt = 'no walk path for ' + pk; break; }
      for (const k of path) { const [wx, wy] = DIRS[k]; tryMove(wx, wy); }
      if (!tryMove(dx, dy)) { ok = false; failAt = 'push failed for ' + pk; break; }
      await tick();
    }
    out.replay = {
      level: 1, solutionPushes: sol.path.length, moves, pushes,
      won, ok, failAt,
    };
    // Undo once: win must clear and moves must drop by one.
    const movesBefore = moves;
    undo();
    out.undo = { movesBefore, movesAfter: moves, wonAfterUndo: won, ok: !won && moves === movesBefore - 1 };
    // Restart: counters reset.
    restartLevel();
    out.restart = { moves, pushes, seconds: Math.round(seconds), ok: moves === 0 && pushes === 0 };
  } catch (err) {
    out.errors.push(String(err && err.message || err));
  }
  out.allSolvable = out.levels.every((l) => l.solvable);
  out.allParMatch = out.levels.every((l) => l.parMatches);
  if (selftestEl) selftestEl.textContent = JSON.stringify(out);
  document.title = 'SELFTEST DONE';
  window.__selftest = out;
  screen = 'menu';
}

// ---------- boot ----------
if (params.has('selftest')) {
  loadLevel(0);
  screen = 'menu';
  requestAnimationFrame(frame);
  selftest();
} else if (params.has('shot')) {
  const shot = params.get('shot');
  if (shot === 'play') loadLevel(2);
  else if (shot === 'win') { loadLevel(0); board.crates.forEach((c) => { c.x = 3; c.y = 2; c.rx = 3; c.ry = 2; }); won = true; winShown = true; screen = 'win'; }
  else screen = 'menu';
  requestAnimationFrame(frame);
} else {
  requestAnimationFrame(frame);
}
window.__sokoban = { loadLevel, tryMove, undo, restartLevel, get screen() { return screen; }, LEVELS };
