// SLIDING PUZZLE — the classic 15-puzzle (and its 3x3 / 5x5 cousins).
// Slide the numbered tiles into order, blank at the end. 3 sizes, shuffle
// guaranteed solvable (random walk from solved), undo, best records per
// size in localStorage, WebAudio sounds, particles, confetti on win.
// ?selftest=1 runs logic checks and reports JSON in #selftest-result.
// ?shot=menu|play|win stages a scene (for screenshots).
const FIELD = { w: 1280, h: 720 };
const BEST_KEY = 'sliding-puzzle.best.v1';
const MUTE_KEY = 'sliding-puzzle.muted';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const GOLD = '#f5d67a';
const VIOLET = '#8b7cff';
const LIME = '#c6f232';

const SOUNDS = {
  slide: { type: 'sine', from: 340, to: 520, gain: 0.06, time: 0.07 },
  bump: { type: 'square', from: 90, to: 70, gain: 0.04, time: 0.06 },
  undo: { type: 'sine', from: 420, to: 260, gain: 0.05, time: 0.08 },
  click: { type: 'sine', from: 520, to: 700, gain: 0.05, time: 0.06 },
  shuffle: { type: 'triangle', from: 220, to: 440, gain: 0.06, time: 0.12 },
  win: { type: 'triangle', from: 523, to: 1046, gain: 0.09, time: 0.35 },
};
const WIN_NOTES = [523, 659, 784, 1046, 1318, 1568];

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
    if (!raw) return {};
    const b = JSON.parse(raw);
    return (b && typeof b === 'object') ? b : {};
  } catch { return {}; }
}
function saveBest(b) {
  try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch { /* ignore */ }
}
function fmtTime(s) {
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  return m + ':' + String(ss).padStart(2, '0');
}
function fmtTimeShort(s) {
  return s == null ? '—' : fmtTime(s);
}

const canvas = document.getElementById('game');
const ctx2d = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const selftestEl = document.getElementById('selftest-result');
const audio = createAudio();
const params = new URLSearchParams(location.search);

// ---------- puzzle logic (pure, testable) ----------
function solvedTiles(n) {
  const t = [];
  for (let i = 1; i < n * n; i++) t.push(i);
  t.push(0);
  return t;
}
function isSolved(tiles) {
  for (let i = 0; i < tiles.length - 1; i++) if (tiles[i] !== i + 1) return false;
  return tiles[tiles.length - 1] === 0;
}
// Classic parity rule: odd width -> inversions even; even width -> blank row
// from the bottom (1-based) + inversions must be odd.
function isSolvable(tiles, n) {
  let inv = 0;
  const flat = tiles.filter((v) => v !== 0);
  for (let i = 0; i < flat.length; i++)
    for (let j = i + 1; j < flat.length; j++)
      if (flat[i] > flat[j]) inv++;
  if (n % 2 === 1) return inv % 2 === 0;
  const blankRowFromBottom = n - Math.floor(tiles.indexOf(0) / n);
  return (inv + blankRowFromBottom) % 2 === 1;
}
function blankNeighbors(idx, n) {
  const r = Math.floor(idx / n), c = idx % n;
  const out = [];
  if (r > 0) out.push({ idx: idx - n, dx: 0, dy: -1 });
  if (r < n - 1) out.push({ idx: idx + n, dx: 0, dy: 1 });
  if (c > 0) out.push({ idx: idx - 1, dx: -1, dy: 0 });
  if (c < n - 1) out.push({ idx: idx + 1, dx: 1, dy: 0 });
  return out;
}
// Shuffle by a random walk of legal blank moves from the solved state —
// every shuffle is solvable by construction.
function shuffledTiles(n, strength) {
  const tiles = solvedTiles(n);
  let blank = tiles.indexOf(0);
  let prev = -1;
  const moves = strength || 60 * n;
  for (let i = 0; i < moves; i++) {
    const opts = blankNeighbors(blank, n).filter((o) => o.idx !== prev);
    const pick = opts[Math.floor(Math.random() * opts.length)];
    prev = blank;
    tiles[blank] = tiles[pick.idx];
    tiles[pick.idx] = 0;
    blank = pick.idx;
  }
  if (isSolved(tiles)) return shuffledTiles(n, strength); // vanishingly rare
  return tiles;
}

// ---------- game state ----------
const best = loadBest();
let screen = 'menu'; // menu | play | pause | win
let selfTesting = false;
let size = 4;
let tiles = solvedTiles(4);
let tilePos = {}; // value -> {x, y} current pixel centre (for slide animation)
let moves = 0, seconds = 0, timerOn = false;
let undoStack = [];
let winInfo = null; // {moves, time, newBestMoves, newBestTime}
let showHelp = false;
let particles = []; // confetti + sparkles
let toast = null; // {text, until}
let buttons = [];
let mouse = { x: -1, y: -1 };
let time = 0, lastTs = 0;
let dust = [];
for (let i = 0; i < 70; i++) {
  dust.push({ x: Math.random() * FIELD.w, y: Math.random() * FIELD.h, r: 0.6 + Math.random() * 1.8, s: 3 + Math.random() * 9, a: 0.12 + Math.random() * 0.3 });
}
let bgStars = [];
for (let i = 0; i < 80; i++) bgStars.push({ x: Math.random() * FIELD.w, y: Math.random() * FIELD.h, r: 0.6 + Math.random() * 1.4, tw: Math.random() * TAU });
let scale = 1, offX = 0, offY = 0, dpr = 1;

function boardGeom(n) {
  const gap = 10;
  const boardPx = 540;
  const tile = (boardPx - (n + 1) * gap) / n;
  const bx = (FIELD.w - boardPx) / 2;
  const by = 138;
  return { gap, tile, bx, by, boardPx };
}
function tileTarget(v, n) {
  const idx = tiles.indexOf(v);
  const g = boardGeom(n);
  const r = Math.floor(idx / n), c = idx % n;
  return {
    x: g.bx + g.gap + c * (g.tile + g.gap) + g.tile / 2,
    y: g.by + g.gap + r * (g.tile + g.gap) + g.tile / 2,
  };
}
function syncTilePos(snap) {
  for (let v = 1; v < size * size; v++) {
    const t = tileTarget(v, size);
    if (snap || !tilePos[v]) tilePos[v] = { x: t.x, y: t.y };
    else { tilePos[v].tx = t.x; tilePos[v].ty = t.y; }
  }
}
function tilesSettled() {
  for (let v = 1; v < size * size; v++) {
    const p = tilePos[v];
    if (!p) return false;
    const t = tileTarget(v, size);
    if (Math.abs(p.x - t.x) > 1.5 || Math.abs(p.y - t.y) > 1.5) return false;
  }
  return true;
}
function bestFor(n) { return best[String(n)] || null; }
function setStatus(msg) { if (statusEl) statusEl.textContent = msg; }
function showToast(text, ms) { toast = { text, until: time + (ms || 1600) / 1000 }; }
function burst(x, y, n, colors) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, sp = 60 + Math.random() * 220;
    particles.push({
      kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
      life: 0.5 + Math.random() * 0.4, age: 0,
      color: colors[Math.floor(Math.random() * colors.length)], r: 2 + Math.random() * 3,
    });
  }
}
function confettiBurst() {
  const colors = [GOLD, VIOLET, LIME, '#ff8fb0', '#60a5fa', '#ffffff'];
  for (let i = 0; i < 170; i++) {
    particles.push({
      kind: 'confetti', x: 120 + Math.random() * (FIELD.w - 240), y: -20 - Math.random() * 160,
      vx: (Math.random() - 0.5) * 120, vy: 90 + Math.random() * 160,
      life: 2.2 + Math.random() * 1.6, age: 0, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 8,
      color: colors[Math.floor(Math.random() * colors.length)],
      w: 7 + Math.random() * 7, h: 4 + Math.random() * 6,
    });
  }
}

// ---------- actions ----------
function newGame(n) {
  size = n || size;
  tiles = shuffledTiles(size);
  tilePos = {};
  syncTilePos(true);
  moves = 0; seconds = 0; timerOn = false;
  undoStack = [];
  winInfo = null;
  screen = 'play';
  layoutButtons();
  audio.play('shuffle');
  setStatus('New ' + size + ' by ' + size + ' puzzle shuffled. Slide the tiles into order.');
}
function moveBlank(dx, dy, silent) {
  if (screen !== 'play') return false;
  const blank = tiles.indexOf(0);
  const r = Math.floor(blank / size), c = blank % size;
  const nr = r + dy, nc = c + dx;
  if (nr < 0 || nr >= size || nc < 0 || nc >= size) {
    if (!silent) { audio.play('bump'); }
    return false;
  }
  const target = nr * size + nc;
  undoStack.push(tiles.slice());
  if (undoStack.length > 500) undoStack.shift();
  const v = tiles[target];
  tiles[blank] = v;
  tiles[target] = 0;
  moves++;
  if (!timerOn) timerOn = true;
  const p = tilePos[v];
  if (p) burst(p.x, p.y, 5, [GOLD, '#ffffff']);
  audio.play('slide');
  syncTilePos(false);
  checkWin();
  return true;
}
function clickTileAt(fx, fy) {
  if (screen !== 'play') return false;
  const g = boardGeom(size);
  const c = Math.floor((fx - g.bx - g.gap / 2) / (g.tile + g.gap));
  const r = Math.floor((fy - g.by - g.gap / 2) / (g.tile + g.gap));
  if (r < 0 || r >= size || c < 0 || c >= size) return false;
  const idx = r * size + c;
  if (tiles[idx] === 0) return false;
  const blank = tiles.indexOf(0);
  const br = Math.floor(blank / size), bc = blank % size;
  if (Math.abs(r - br) + Math.abs(c - bc) !== 1) { audio.play('bump'); return false; }
  // move the blank toward the clicked tile
  return moveBlank(c - bc, r - br);
}
function undoMove() {
  if (screen !== 'play') return;
  const prev = undoStack.pop();
  if (!prev) { audio.play('bump'); showToast('Nothing to undo'); return; }
  tiles = prev;
  moves = Math.max(0, moves - 1);
  audio.play('undo');
  syncTilePos(false);
}
function checkWin() {
  if (!isSolved(tiles) || selfTesting) return;
  // wait for the slide animation to settle, then celebrate
  const iv = setInterval(() => {
    if (!tilesSettled() || screen !== 'play') { if (screen !== 'play') clearInterval(iv); return; }
    clearInterval(iv);
    doWin();
  }, 60);
}
function doWin() {
  if (screen !== 'play' || !isSolved(tiles)) return;
  timerOn = false;
  const b = bestFor(size);
  const newBestMoves = !b || moves < b.moves;
  const newBestTime = !b || seconds < b.time;
  if (newBestMoves || newBestTime) {
    best[String(size)] = {
      moves: newBestMoves ? moves : (b ? b.moves : moves),
      time: newBestTime ? Math.round(seconds) : (b ? b.time : Math.round(seconds)),
    };
    saveBest(best);
  }
  winInfo = { moves, time: Math.round(seconds), newBestMoves, newBestTime };
  screen = 'win';
  confettiBurst();
  audio.jingle();
  layoutButtons();
  setStatus('Puzzle solved in ' + moves + ' moves and ' + fmtTime(seconds) + '.');
}
function pauseGame() {
  if (screen !== 'play') return;
  screen = 'pause';
  layoutButtons();
  audio.play('click');
  setStatus('Paused.');
}
function resumeGame() {
  if (screen !== 'pause') return;
  screen = 'play';
  layoutButtons();
  audio.play('click');
}
function toMenu() {
  screen = 'menu';
  showHelp = false;
  layoutButtons();
  audio.play('click');
}

// ---------- buttons ----------
function btn(x, y, w, h, label, action, opts) {
  const b = Object.assign({ x, y, w, h, label, action, kind: 'primary', font: 17 }, opts || {});
  buttons.push(b);
  return b;
}
function layoutButtons() {
  buttons = [];
  const cx = FIELD.w / 2;
  if (screen === 'menu') {
    // size pills
    [3, 4, 5].forEach((n, i) => {
      btn(cx - 195 + i * 135, 348, 120, 52, n + ' × ' + n, () => { size = n; audio.play('click'); layoutButtons(); }, { kind: n === size ? 'primary' : 'ghost', font: 19 });
    });
    btn(cx - 150, 420, 300, 58, '▶  Play', () => newGame(size), { kind: 'primary', font: 21 });
    btn(cx - 150, 492, 145, 48, '?  How to play', () => { showHelp = true; audio.play('click'); layoutButtons(); }, { kind: 'ghost', font: 15 });
    btn(cx + 5, 492, 145, 48, audio.muted ? '🔇 Muted' : '♪ Sound on', () => { audio.toggleMute(); layoutButtons(); }, { kind: 'ghost', font: 15 });
  } else if (screen === 'play') {
    btn(1056, 24, 96, 40, '↩ Undo', () => undoMove(), { kind: 'ghost', font: 15 });
    btn(1056, 72, 96, 40, '⟳ Shuffle', () => newGame(size), { kind: 'ghost', font: 15 });
    btn(1162, 24, 96, 40, '❚❚ Pause', () => pauseGame(), { kind: 'ghost', font: 15 });
    btn(1162, 72, 96, 40, audio.muted ? '🔇 Muted' : '♪ Sound', () => { audio.toggleMute(); layoutButtons(); }, { kind: 'ghost', font: 15 });
  } else if (screen === 'pause') {
    btn(cx - 150, 300, 300, 56, '▶  Resume', () => resumeGame(), { kind: 'primary', font: 20 });
    btn(cx - 150, 370, 300, 52, '⟳  Restart (reshuffle)', () => newGame(size), { kind: 'ghost', font: 16 });
    btn(cx - 150, 434, 300, 52, '☰  Main menu', () => toMenu(), { kind: 'ghost', font: 16 });
  } else if (screen === 'win') {
    btn(cx - 160, 470, 320, 58, '▶  Play again', () => newGame(size), { kind: 'primary', font: 20 });
    if (size < 5) btn(cx - 160, 542, 320, 50, 'Try ' + (size + 1) + ' × ' + (size + 1) + ' next', () => newGame(size + 1), { kind: 'ghost', font: 16 });
    btn(cx - 160, size < 5 ? 604 : 542, 320, 50, '☰  Main menu', () => toMenu(), { kind: 'ghost', font: 16 });
  }
  if (showHelp && screen !== 'menu') {
    btn(cx - 110, 560, 220, 50, 'Got it ✓', () => { showHelp = false; layoutButtons(); }, { kind: 'primary', font: 17 });
  } else if (showHelp) {
    btn(cx - 110, 560, 220, 50, 'Got it ✓', () => { showHelp = false; layoutButtons(); }, { kind: 'primary', font: 17 });
  }
}
function hitButton(fx, fy) {
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (fx >= b.x && fx <= b.x + b.w && fy >= b.y && fy <= b.y + b.h) {
      audio.unlock();
      b.action();
      return true;
    }
  }
  return false;
}

// ---------- input ----------
function toField(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  return { x: (clientX - r.left - offX) / scale, y: (clientY - r.top - offY) / scale };
}
canvas.addEventListener('pointermove', (e) => {
  const p = toField(e.clientX, e.clientY);
  mouse.x = p.x; mouse.y = p.y;
});
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  const p = toField(e.clientX, e.clientY);
  if (showHelp) { if (hitButton(p.x, p.y)) return; showHelp = false; layoutButtons(); return; }
  if (hitButton(p.x, p.y)) return;
  clickTileAt(p.x, p.y);
});
let touchStart = null;
canvas.addEventListener('touchstart', (e) => {
  const t = e.touches[0];
  touchStart = { x: t.clientX, y: t.clientY, t: performance.now() };
}, { passive: true });
canvas.addEventListener('touchend', (e) => {
  if (!touchStart) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touchStart.x, dy = t.clientY - touchStart.y;
  const adx = Math.abs(dx), ady = Math.abs(dy);
  if (Math.max(adx, ady) > 28 && screen === 'play') {
    if (adx > ady) moveBlank(dx > 0 ? 1 : -1, 0);
    else moveBlank(0, dy > 0 ? 1 : -1);
  }
  touchStart = null;
}, { passive: true });
window.addEventListener('keydown', (e) => {
  const k = e.key;
  if (k === 'm' || k === 'M') { audio.toggleMute(); layoutButtons(); return; }
  if (showHelp) { if (k === 'Escape' || k === 'Enter' || k === ' ') { showHelp = false; layoutButtons(); } return; }
  if (screen === 'menu') {
    if (k === 'Enter' || k === ' ') { e.preventDefault(); newGame(size); }
    else if (k === '1') { size = 3; layoutButtons(); }
    else if (k === '2') { size = 4; layoutButtons(); }
    else if (k === '3') { size = 5; layoutButtons(); }
    else if (k === 'h' || k === 'H') { showHelp = true; layoutButtons(); }
    return;
  }
  if (k === 'p' || k === 'P' || k === 'Escape') {
    e.preventDefault();
    if (screen === 'play') pauseGame();
    else if (screen === 'pause') resumeGame();
    return;
  }
  if (screen === 'pause') {
    if (k === 'Enter') resumeGame();
    return;
  }
  if (screen === 'win') {
    if (k === 'Enter' || k === 'r' || k === 'R') newGame(size);
    return;
  }
  if (screen !== 'play') return;
  const dirs = {
    ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
    w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
    W: [0, -1], S: [0, 1], A: [-1, 0], D: [1, 0],
  };
  if (dirs[k]) { e.preventDefault(); moveBlank(dirs[k][0], dirs[k][1]); return; }
  if (k === 'u' || k === 'U') undoMove();
  else if (k === 'r' || k === 'R') newGame(size);
  else if (k === 'h' || k === 'H') { showHelp = true; layoutButtons(); }
});

// ---------- rendering ----------
function roundRect(x, y, w, h, r) {
  ctx2d.beginPath();
  ctx2d.moveTo(x + r, y);
  ctx2d.arcTo(x + w, y, x + w, y + h, r);
  ctx2d.arcTo(x + w, y + h, x, y + h, r);
  ctx2d.arcTo(x, y + h, x, y, r);
  ctx2d.arcTo(x, y, x + w, y, r);
  ctx2d.closePath();
}
function tileColor(v, n) {
  // golden-violet gradient across the numbers
  const t = (v - 1) / Math.max(1, n * n - 2);
  const hue = 46 - t * 14; // gold -> warm amber
  return { top: 'hsl(' + hue + ', 88%, 66%)', bot: 'hsl(' + (hue - 8) + ', 82%, 46%)', edge: 'hsl(' + hue + ', 90%, 78%)' };
}
function drawBackground() {
  const g = ctx2d.createLinearGradient(0, 0, 0, FIELD.h);
  g.addColorStop(0, '#0b1026'); g.addColorStop(0.55, '#141a38'); g.addColorStop(1, '#0a0d20');
  ctx2d.fillStyle = g;
  ctx2d.fillRect(0, 0, FIELD.w, FIELD.h);
  const glow = ctx2d.createRadialGradient(640, 330, 40, 640, 330, 520);
  glow.addColorStop(0, 'rgba(139,124,255,0.16)'); glow.addColorStop(1, 'rgba(139,124,255,0)');
  ctx2d.fillStyle = glow;
  ctx2d.fillRect(0, 0, FIELD.w, FIELD.h);
  const gold = ctx2d.createRadialGradient(200, 120, 10, 200, 120, 320);
  gold.addColorStop(0, 'rgba(245,214,122,0.10)'); gold.addColorStop(1, 'rgba(245,214,122,0)');
  ctx2d.fillStyle = gold;
  ctx2d.fillRect(0, 0, FIELD.w, FIELD.h);
  // twinkling stars + drifting dust
  for (const s of bgStars) {
    ctx2d.globalAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 1.4 + s.tw));
    ctx2d.fillStyle = '#ffffff';
    ctx2d.beginPath(); ctx2d.arc(s.x, s.y, s.r, 0, TAU); ctx2d.fill();
  }
  ctx2d.globalAlpha = 1;
  for (const d of dust) {
    const y = (d.y + time * d.s) % FIELD.h;
    ctx2d.globalAlpha = d.a;
    ctx2d.fillStyle = GOLD;
    ctx2d.beginPath(); ctx2d.arc(d.x, y, d.r, 0, TAU); ctx2d.fill();
  }
  ctx2d.globalAlpha = 1;
}
function drawButton(b) {
  const hov = mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h;
  ctx2d.save();
  if (b.kind === 'primary') {
    const g = ctx2d.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    g.addColorStop(0, '#ffe9a8'); g.addColorStop(0.5, '#f5c542'); g.addColorStop(1, '#d99a12');
    ctx2d.fillStyle = g;
    ctx2d.shadowColor = 'rgba(245,197,66,0.55)';
    ctx2d.shadowBlur = hov ? 26 : 14;
    roundRect(b.x, b.y, b.w, b.h, 12); ctx2d.fill();
    ctx2d.shadowBlur = 0;
    ctx2d.fillStyle = '#241a02';
  } else {
    ctx2d.fillStyle = hov ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.06)';
    ctx2d.strokeStyle = 'rgba(245,214,122,0.4)';
    ctx2d.lineWidth = 1.5;
    roundRect(b.x, b.y, b.w, b.h, 12); ctx2d.fill(); ctx2d.stroke();
    ctx2d.fillStyle = '#f4efe4';
  }
  ctx2d.font = '700 ' + b.font + 'px ' + FONT;
  ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'middle';
  ctx2d.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx2d.restore();
}
function drawBoard() {
  const g = boardGeom(size);
  // board panel
  ctx2d.save();
  ctx2d.fillStyle = '#0d1129';
  ctx2d.strokeStyle = 'rgba(245,214,122,0.35)';
  ctx2d.lineWidth = 2;
  ctx2d.shadowColor = 'rgba(0,0,0,0.5)';
  ctx2d.shadowBlur = 24;
  roundRect(g.bx - 6, g.by - 6, g.boardPx + 12, g.boardPx + 12, 18);
  ctx2d.fill(); ctx2d.stroke();
  ctx2d.restore();
  // cells: blank slot first (faint target number), then tiles
  for (let i = 0; i < size * size; i++) {
    const r = Math.floor(i / size), c = i % size;
    const x = g.bx + g.gap + c * (g.tile + g.gap);
    const y = g.by + g.gap + r * (g.tile + g.gap);
    if (tiles[i] === 0) {
      ctx2d.save();
      ctx2d.fillStyle = 'rgba(255,255,255,0.045)';
      roundRect(x, y, g.tile, g.tile, 12); ctx2d.fill();
      ctx2d.strokeStyle = 'rgba(255,255,255,0.10)';
      ctx2d.setLineDash([5, 6]);
      ctx2d.lineWidth = 1.5;
      roundRect(x + 3, y + 3, g.tile - 6, g.tile - 6, 10); ctx2d.stroke();
      ctx2d.setLineDash([]);
      ctx2d.fillStyle = 'rgba(255,255,255,0.16)';
      ctx2d.font = '700 ' + Math.round(g.tile * 0.34) + 'px ' + FONT;
      ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'middle';
      ctx2d.fillText(String(i + 1), x + g.tile / 2, y + g.tile / 2 + 1);
      ctx2d.restore();
    }
  }
  for (let v = 1; v < size * size; v++) {
    const p = tilePos[v];
    if (!p) continue;
    const correct = tiles.indexOf(v) === v - 1;
    const col = tileColor(v, size);
    const x = p.x - g.tile / 2, y = p.y - g.tile / 2;
    ctx2d.save();
    const tg = ctx2d.createLinearGradient(x, y, x, y + g.tile);
    tg.addColorStop(0, col.top); tg.addColorStop(1, col.bot);
    ctx2d.fillStyle = tg;
    ctx2d.shadowColor = correct ? 'rgba(198,242,50,0.55)' : 'rgba(245,197,66,0.35)';
    ctx2d.shadowBlur = correct ? 20 : 10;
    roundRect(x, y, g.tile, g.tile, 13); ctx2d.fill();
    ctx2d.shadowBlur = 0;
    ctx2d.strokeStyle = correct ? 'rgba(198,242,50,0.85)' : 'rgba(255,255,255,0.35)';
    ctx2d.lineWidth = correct ? 2.5 : 1.5;
    roundRect(x + 1, y + 1, g.tile - 2, g.tile - 2, 12); ctx2d.stroke();
    // top sheen
    ctx2d.fillStyle = 'rgba(255,255,255,0.22)';
    roundRect(x + 5, y + 4, g.tile - 10, g.tile * 0.30, 9); ctx2d.fill();
    ctx2d.fillStyle = correct ? '#12210a' : '#241a02';
    ctx2d.font = '800 ' + Math.round(g.tile * 0.42) + 'px ' + FONT;
    ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'middle';
    ctx2d.fillText(String(v), p.x, p.y + 2);
    if (correct) {
      ctx2d.fillStyle = '#12210a';
      ctx2d.font = '800 ' + Math.round(g.tile * 0.16) + 'px ' + FONT;
      ctx2d.fillText('✓', x + g.tile - 16, y + 16);
    }
    ctx2d.restore();
  }
}
function drawHud() {
  ctx2d.save();
  ctx2d.textAlign = 'left'; ctx2d.textBaseline = 'alphabetic';
  ctx2d.fillStyle = GOLD;
  ctx2d.font = '800 30px ' + FONT;
  ctx2d.fillText('SLIDING PUZZLE', 24, 52);
  ctx2d.fillStyle = 'rgba(205,215,255,0.75)';
  ctx2d.font = '600 14px ' + FONT;
  ctx2d.fillText(size + ' × ' + size + '  ·  slide the tiles into order 1–' + (size * size - 1), 24, 78);
  // stat chips
  const chips = [
    { label: 'MOVES', value: String(moves) },
    { label: 'TIME', value: fmtTime(seconds) },
    { label: 'BEST ' + size + '×' + size, value: bestFor(size) ? bestFor(size).moves + ' moves · ' + fmtTime(bestFor(size).time) : '—' },
  ];
  let cx = 24;
  ctx2d.font = '800 13px ' + FONT;
  for (const ch of chips) {
    const w = 26 + ctx2d.measureText(ch.label + '  ' + ch.value).width + 34;
    ctx2d.fillStyle = 'rgba(255,255,255,0.06)';
    ctx2d.strokeStyle = 'rgba(245,214,122,0.3)';
    ctx2d.lineWidth = 1.5;
    roundRect(cx, 92, w, 34, 17); ctx2d.fill(); ctx2d.stroke();
    ctx2d.fillStyle = GOLD;
    ctx2d.fillText(ch.label, cx + 14, 114);
    ctx2d.fillStyle = '#f4efe4';
    ctx2d.fillText(ch.value, cx + 14 + ctx2d.measureText(ch.label + '  ').width, 114);
    cx += w + 10;
  }
  // solved-state preview (top-right, above buttons)
  const px = 700, py = 96, cell = 13, gapP = 3;
  ctx2d.fillStyle = 'rgba(255,255,255,0.55)';
  ctx2d.font = '700 11px ' + FONT;
  ctx2d.fillText('GOAL', px, py - 6);
  for (let i = 0; i < size * size; i++) {
    const r = Math.floor(i / size), c = i % size;
    ctx2d.fillStyle = i === size * size - 1 ? 'rgba(255,255,255,0.10)' : 'rgba(245,214,122,0.55)';
    roundRect(px + c * (cell + gapP), py + r * (cell + gapP), cell, cell, 3);
    ctx2d.fill();
  }
  ctx2d.restore();
}
function drawMenu() {
  ctx2d.save();
  ctx2d.textAlign = 'center';
  // logo tile motif
  const gy = 84;
  for (let i = 0; i < 9; i++) {
    const r = Math.floor(i / 3), c = i % 3;
    const x = 640 - 78 + c * 54, y = gy + r * 54;
    if (i === 8) {
      ctx2d.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx2d.setLineDash([4, 5]);
      roundRect(x, y, 46, 46, 10); ctx2d.stroke();
      ctx2d.setLineDash([]);
    } else {
      const col = tileColor(i + 1, 3);
      const tg = ctx2d.createLinearGradient(x, y, x, y + 46);
      tg.addColorStop(0, col.top); tg.addColorStop(1, col.bot);
      ctx2d.fillStyle = tg;
      ctx2d.shadowColor = 'rgba(245,197,66,0.4)'; ctx2d.shadowBlur = 12;
      roundRect(x, y, 46, 46, 10); ctx2d.fill();
      ctx2d.shadowBlur = 0;
      ctx2d.fillStyle = '#241a02';
      ctx2d.font = '800 24px ' + FONT;
      ctx2d.textBaseline = 'middle';
      ctx2d.fillText(String(i + 1), x + 23, y + 25);
    }
  }
  ctx2d.textBaseline = 'alphabetic';
  ctx2d.fillStyle = GOLD;
  ctx2d.shadowColor = 'rgba(245,197,66,0.6)'; ctx2d.shadowBlur = 26;
  ctx2d.font = '800 58px ' + FONT;
  ctx2d.fillText('SLIDING PUZZLE', 640, 292);
  ctx2d.shadowBlur = 0;
  ctx2d.fillStyle = '#cdd7ff';
  ctx2d.font = '600 19px ' + FONT;
  ctx2d.fillText('The classic 15-puzzle — slide the tiles home, blank last.', 640, 322);
  // best records row
  ctx2d.font = '700 15px ' + FONT;
  let bx = 640 - 270;
  [3, 4, 5].forEach((n) => {
    const b = bestFor(n);
    ctx2d.fillStyle = 'rgba(255,255,255,0.06)';
    ctx2d.strokeStyle = 'rgba(245,214,122,0.3)';
    roundRect(bx, 556, 170, 56, 12); ctx2d.fill(); ctx2d.stroke();
    ctx2d.fillStyle = GOLD;
    ctx2d.fillText(n + ' × ' + n + '  BEST', bx + 85, 578);
    ctx2d.fillStyle = '#f4efe4';
    ctx2d.font = '700 16px ' + FONT;
    ctx2d.fillText(b ? b.moves + ' moves · ' + fmtTime(b.time) : 'not solved yet', bx + 85, 602);
    ctx2d.font = '700 15px ' + FONT;
    bx += 185;
  });
  ctx2d.fillStyle = 'rgba(205,215,255,0.7)';
  ctx2d.font = '600 14px ' + FONT;
  ctx2d.fillText('Click a tile · Arrow keys / WASD move the empty space · Swipe on touch · U undo · R shuffle · P pause', 640, 640);
  ctx2d.fillText('Every shuffle is guaranteed solvable. Pick a size and press Play.', 640, 664);
  for (const b of buttons) drawButton(b);
  ctx2d.restore();
}
function drawPause() {
  ctx2d.save();
  ctx2d.fillStyle = 'rgba(5,6,16,0.72)';
  ctx2d.fillRect(0, 0, FIELD.w, FIELD.h);
  ctx2d.fillStyle = '#141830';
  ctx2d.strokeStyle = 'rgba(245,214,122,0.5)';
  ctx2d.lineWidth = 2;
  ctx2d.shadowColor = 'rgba(0,0,0,0.6)'; ctx2d.shadowBlur = 30;
  roundRect(390, 140, 500, 380, 18); ctx2d.fill(); ctx2d.stroke();
  ctx2d.shadowBlur = 0;
  ctx2d.textAlign = 'center';
  ctx2d.fillStyle = GOLD;
  ctx2d.font = '800 52px ' + FONT;
  ctx2d.fillText('PAUSED', 640, 220);
  ctx2d.fillStyle = '#cdd7ff';
  ctx2d.font = '600 18px ' + FONT;
  ctx2d.fillText(size + ' × ' + size + '  ·  ' + moves + ' moves  ·  ' + fmtTime(seconds), 640, 256);
  for (const b of buttons) drawButton(b);
  ctx2d.restore();
}
function drawWin() {
  ctx2d.save();
  ctx2d.fillStyle = 'rgba(5,6,16,0.62)';
  ctx2d.fillRect(0, 0, FIELD.w, FIELD.h);
  ctx2d.fillStyle = '#141830';
  ctx2d.strokeStyle = 'rgba(245,214,122,0.55)';
  ctx2d.lineWidth = 2;
  ctx2d.shadowColor = 'rgba(0,0,0,0.6)'; ctx2d.shadowBlur = 30;
  roundRect(330, 100, 620, 560, 18); ctx2d.fill(); ctx2d.stroke();
  ctx2d.shadowBlur = 0;
  ctx2d.textAlign = 'center';
  ctx2d.fillStyle = GOLD;
  ctx2d.shadowColor = 'rgba(245,197,66,0.7)'; ctx2d.shadowBlur = 30;
  ctx2d.font = '800 56px ' + FONT;
  ctx2d.fillText('★  PUZZLE SOLVED!  ★', 640, 210);
  ctx2d.shadowBlur = 0;
  ctx2d.fillStyle = '#f4efe4';
  ctx2d.font = '700 24px ' + FONT;
  ctx2d.fillText(size + ' × ' + size + '  ·  ' + winInfo.moves + ' moves  ·  ' + fmtTime(winInfo.time), 640, 258);
  if (winInfo.newBestMoves || winInfo.newBestTime) {
    ctx2d.fillStyle = LIME;
    ctx2d.font = '800 20px ' + FONT;
    const bits = [];
    if (winInfo.newBestMoves) bits.push('NEW BEST MOVES');
    if (winInfo.newBestTime) bits.push('NEW BEST TIME');
    ctx2d.fillText('✦  ' + bits.join('  +  ') + '  ✦', 640, 296);
  }
  ctx2d.fillStyle = '#cdd7ff';
  ctx2d.font = '600 16px ' + FONT;
  const b = bestFor(size);
  ctx2d.fillText('Best ' + size + '×' + size + ': ' + (b ? b.moves + ' moves · ' + fmtTime(b.time) : '—') + '   ·   Enter = play again', 640, 330);
  for (const b of buttons) drawButton(b);
  ctx2d.restore();
}
function drawHelp() {
  ctx2d.save();
  ctx2d.fillStyle = 'rgba(5,6,16,0.78)';
  ctx2d.fillRect(0, 0, FIELD.w, FIELD.h);
  const x = 340, y = 110, w = 600, h = 420;
  ctx2d.fillStyle = '#141830';
  ctx2d.strokeStyle = 'rgba(245,214,122,0.5)';
  ctx2d.lineWidth = 2;
  ctx2d.shadowColor = 'rgba(0,0,0,0.6)'; ctx2d.shadowBlur = 30;
  roundRect(x, y, w, h, 18); ctx2d.fill(); ctx2d.stroke();
  ctx2d.shadowBlur = 0;
  ctx2d.textAlign = 'center';
  ctx2d.fillStyle = GOLD;
  ctx2d.font = '800 30px ' + FONT;
  ctx2d.fillText('HOW TO PLAY', 640, y + 52);
  ctx2d.fillStyle = '#e8ecff';
  ctx2d.font = '600 17px ' + FONT;
  const lines = [
    'Slide the numbered tiles into order, 1 to ' + (size * size - 1) + ',',
    'with the empty space in the bottom-right corner.',
    '',
    '•  Click / tap a tile next to the empty space to slide it in.',
    '•  Arrow keys or WASD move the empty space.',
    '•  Swipe on touch to slide tiles.',
    '•  U — undo a move   ·   R — reshuffle   ·   P — pause',
    '',
    'Tiles glowing green are already in their correct spot.',
    'The faint number in the empty space shows where it belongs.',
    'Every shuffle is guaranteed solvable — no dead ends.',
  ];
  let ly = y + 96;
  for (const ln of lines) { ctx2d.fillText(ln, 640, ly); ly += 28; }
  for (const b of buttons) drawButton(b);
  ctx2d.restore();
}
function drawParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.life) { particles.splice(i, 1); continue; }
    if (p.kind === 'confetti') {
      p.vy += 260 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      ctx2d.save();
      ctx2d.globalAlpha = Math.max(0, 1 - p.age / p.life);
      ctx2d.translate(p.x, p.y); ctx2d.rotate(p.rot);
      ctx2d.fillStyle = p.color;
      ctx2d.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx2d.restore();
    } else {
      p.vy += 160 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx2d.save();
      ctx2d.globalAlpha = Math.max(0, 1 - p.age / p.life);
      ctx2d.fillStyle = p.color;
      ctx2d.beginPath(); ctx2d.arc(p.x, p.y, p.r, 0, TAU); ctx2d.fill();
      ctx2d.restore();
    }
  }
}
function drawToast() {
  if (!toast || time > toast.until) { toast = null; return; }
  ctx2d.save();
  ctx2d.font = '700 16px ' + FONT;
  const w = ctx2d.measureText(toast.text).width + 32;
  ctx2d.fillStyle = 'rgba(10,10,20,0.85)';
  ctx2d.strokeStyle = 'rgba(245,214,122,0.5)';
  roundRect(640 - w / 2, 668, w, 38, 19); ctx2d.fill(); ctx2d.stroke();
  ctx2d.fillStyle = '#f4efe4';
  ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'middle';
  ctx2d.fillText(toast.text, 640, 688);
  ctx2d.restore();
}
function render(dt) {
  ctx2d.setTransform(1, 0, 0, 1, 0, 0);
  ctx2d.fillStyle = '#0a0a12';
  ctx2d.fillRect(0, 0, canvas.width, canvas.height);
  ctx2d.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offX, dpr * offY);
  drawBackground();
  if (screen === 'menu') {
    drawMenu();
  } else {
    drawHud();
    drawBoard();
    for (const b of buttons) if (screen === 'play') drawButton(b);
    if (screen === 'pause') drawPause();
    else if (screen === 'win') drawWin();
  }
  drawParticles(dt);
  if (showHelp) drawHelp();
  drawToast();
}

// ---------- main loop ----------
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth, h = window.innerHeight;
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  scale = Math.min(w / FIELD.w, h / FIELD.h);
  offX = (w - FIELD.w * scale) / 2;
  offY = (h - FIELD.h * scale) / 2;
}
window.addEventListener('resize', resize);
resize();

function frame(ts) {
  requestAnimationFrame(frame);
  const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
  lastTs = ts;
  time += dt;
  if (screen === 'play' && timerOn) seconds += dt;
  // ease tile positions toward their targets
  for (let v = 1; v < size * size; v++) {
    const p = tilePos[v];
    if (!p) continue;
    const t = tileTarget(v, size);
    p.x += (t.x - p.x) * Math.min(1, dt * 14);
    p.y += (t.y - p.y) * Math.min(1, dt * 14);
    if (Math.abs(t.x - p.x) < 0.4) p.x = t.x;
    if (Math.abs(t.y - p.y) < 0.4) p.y = t.y;
  }
  // render uses its own transform; reset it each frame from stored values
  render(dt);
}
requestAnimationFrame(frame);

// ---------- self-test + shot staging + debug hooks ----------
function runSelfTest() {
  const checks = {};
  selfTesting = true;
  try {
    // 1. random-walk shuffles are always solvable (parity rule)
    let bad = 0;
    for (let n = 3; n <= 5; n++) {
      for (let i = 0; i < 200; i++) {
        if (!isSolvable(shuffledTiles(n), n)) bad++;
      }
    }
    checks.shuffleSolvable600 = bad === 0;
    // 2. parity rule itself: known unsolvable 3x3 (swap 1 and 2) must fail
    const unsolv = [2, 1, 3, 4, 5, 6, 7, 8, 0];
    checks.parityRejectsUnsolvable = !isSolvable(unsolv, 3) && isSolvable(solvedTiles(3), 3);
    // 3. one move away from solved -> move -> win
    tiles = [1, 2, 3, 4, 5, 6, 7, 0, 8];
    size = 3; tilePos = {}; syncTilePos(true);
    moves = 4; seconds = 12; timerOn = true; screen = 'play';
    const moved = moveBlank(1, 0); // blank right, tile 8 slides in
    checks.moveWins = moved && isSolved(tiles);
    // 4. undo restores the pre-win state
    undoMove();
    checks.undoRestores = !isSolved(tiles) && tiles.join(',') === '1,2,3,4,5,6,7,0,8';
    // 5. illegal move is refused
    tiles = solvedTiles(3); tilePos = {}; syncTilePos(true); screen = 'play';
    checks.illegalRefused = moveBlank(0, 1) === false; // blank already bottom row
    // 6. best-record round-trip
    const probe = 'sliding-puzzle.selftest';
    try {
      localStorage.setItem(probe, JSON.stringify({ 4: { moves: 99, time: 88 } }));
      const got = JSON.parse(localStorage.getItem(probe));
      checks.bestRoundTrip = got[4].moves === 99 && got[4].time === 88;
      localStorage.removeItem(probe);
    } catch { checks.bestRoundTrip = false; }
    checks.allOk = Object.values(checks).every(Boolean);
  } catch (err) {
    checks.error = String(err);
    checks.allOk = false;
  }
  selfTesting = false;
  // restore a clean menu state (self-test must not save best records)
  size = 4; tiles = solvedTiles(4); tilePos = {}; syncTilePos(true);
  moves = 0; seconds = 0; timerOn = false; undoStack = []; winInfo = null;
  screen = 'menu'; layoutButtons();
  if (selftestEl) selftestEl.textContent = JSON.stringify(checks);
  window.__shotReady = true;
  return checks;
}
window.__state = function () {
  return {
    screen, size, moves, seconds: Math.round(seconds), solved: isSolved(tiles),
    tiles: tiles.slice(), undoDepth: undoStack.length,
    best: bestFor(size),
  };
};
window.__sliding = {
  newGame, moveBlank, clickTileAt, undoMove, pauseGame, resumeGame, toMenu,
  state: window.__state,
};

layoutButtons();
syncTilePos(true);
if (params.get('selftest') === '1') {
  runSelfTest();
} else if (params.get('shot') === 'play') {
  newGame(4);
  window.__shotReady = true;
} else if (params.get('shot') === 'win') {
  size = 4; tiles = solvedTiles(4); tilePos = {}; syncTilePos(true);
  moves = 87; seconds = 142;
  winInfo = { moves: 87, time: 142, newBestMoves: true, newBestTime: true };
  screen = 'win';
  confettiBurst();
  layoutButtons();
  window.__shotReady = true;
} else {
  window.__shotReady = true;
}
