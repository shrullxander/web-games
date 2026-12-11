// WORD SEARCH — find the hidden words in a letter grid.
// 3 difficulties (8x8 / 10x10 / 12x12), 4 word themes, drag or click-click
// selection in 8 directions, timer, hints, score + best records per
// difficulty in localStorage, WebAudio sounds, particles, confetti on win.
// ?selftest=1 runs logic checks and reports JSON in #selftest-result.
// ?shot=menu|play|win stages a scene (for screenshots).
const FIELD = { w: 1280, h: 720 };
const BEST_KEY = 'word-search.best.v1';
const MUTE_KEY = 'word-search.muted';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const GOLD = '#f5d67a';
const VIOLET = '#8b7cff';
const LIME = '#c6f232';
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const DIFFS = [
  { id: 'easy',   name: 'Easy',   size: 8,  words: 8,  par: 160, label: '8 × 8 · 8 words' },
  { id: 'medium', name: 'Medium', size: 10, words: 10, par: 220, label: '10 × 10 · 10 words' },
  { id: 'hard',   name: 'Hard',   size: 12, words: 12, par: 300, label: '12 × 12 · 12 words' },
];
const THEMES = [
  { id: 'space', name: 'Space', emoji: '🚀', words: ['GALAXY','NEBULA','ORBIT','COMET','ROCKET','PLANET','STAR','COSMOS','LUNAR','SOLAR','ASTEROID','METEOR','SATURN','VENUS','MARS','JUPITER','ECLIPSE','QUASAR','PULSAR','NOVA'] },
  { id: 'nature', name: 'Nature', emoji: '🌿', words: ['FOREST','RIVER','MOUNTAIN','OCEAN','DESERT','MEADOW','VALLEY','CANYON','GLACIER','VOLCANO','JUNGLE','SAVANNA','TUNDRA','LAGOON','ISLAND','CORAL','BAMBOO','WILLOW','CEDAR','MAPLE'] },
  { id: 'animals', name: 'Animals', emoji: '🦁', words: ['TIGER','ELEPHANT','DOLPHIN','PENGUIN','LEOPARD','GIRAFFE','PANTHER','COUGAR','FALCON','OCTOPUS','JAGUAR','BADGER','COYOTE','WALRUS','BUFFALO','CHEETAH','GORILLA','PYTHON','RAVEN','OTTER'] },
  { id: 'food', name: 'Food', emoji: '🍕', words: ['PIZZA','PASTA','BURGER','SUSHI','TACOS','RAMEN','CURRY','SALAD','CHEESE','BREAD','HONEY','APPLE','MANGO','GRAPES','CARROT','POTATO','GARLIC','GINGER','PEPPER','BUTTER'] },
];
const DIRS = [[0,1],[0,-1],[1,0],[-1,0],[1,1],[-1,-1],[-1,1],[1,-1]];
const HINTS_PER_GAME = 3;
const HINT_COST = 25;

const SOUNDS = {
  select: { type: 'sine', from: 520, to: 700, gain: 0.04, time: 0.05 },
  found: { type: 'triangle', from: 523, to: 784, gain: 0.08, time: 0.14 },
  wrong: { type: 'square', from: 160, to: 90, gain: 0.05, time: 0.12 },
  click: { type: 'sine', from: 480, to: 640, gain: 0.05, time: 0.06 },
  hint: { type: 'sine', from: 660, to: 990, gain: 0.06, time: 0.12 },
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
const audio = createAudio();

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
function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- game state ----------
const canvas = document.getElementById('game');
const ctx2d = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const selftestEl = document.getElementById('selftest-result');
const params = new URLSearchParams(location.search);

let screen = 'menu'; // menu | play | paused | win
let diffIdx = 1; // medium default
let themeIdx = 0;
let size = 10;
let grid = []; // size x size letters
let placements = []; // {word, cells:[{r,c}], dr, dc}
let found = new Set();
let score = 0;
let seconds = 0;
let hintsLeft = HINTS_PER_GAME;
let hintFlash = null; // {word, until}
let winInfo = null;
let best = loadBest();
let time = 0, lastTs = 0;
let scale = 1, offX = 0, offY = 0, dpr = 1;
let buttons = []; // {id, x, y, w, h}
let anchor = null; // click-click / drag anchor cell {r,c}
let selection = []; // currently highlighted cells [{r,c}]
let dragging = false;
let downPos = null, downCell = null, movedFar = false;
let flashWrong = null; // {cells, until}
let particles = [];
let popups = []; // {x, y, text, until, color}
let dust = [];
let bgStars = [];
let selfTesting = false;

for (let i = 0; i < 70; i++) dust.push({ x: Math.random() * FIELD.w, y: Math.random() * FIELD.h, r: 0.6 + Math.random() * 1.8, s: 3 + Math.random() * 9, a: 0.10 + Math.random() * 0.28 });
for (let i = 0; i < 90; i++) bgStars.push({ x: Math.random() * FIELD.w, y: Math.random() * FIELD.h, r: 0.6 + Math.random() * 1.5, tw: Math.random() * TAU });

// ---------- layout ----------
function gridGeom() {
  const n = size;
  const gridPx = n <= 8 ? 520 : n <= 10 ? 560 : 580;
  const cell = gridPx / n;
  return { x: 70, y: 118, px: gridPx, cell };
}
function cellCenter(r, c) {
  const g = gridGeom();
  return { x: g.x + (c + 0.5) * g.cell, y: g.y + (r + 0.5) * g.cell };
}
function cellAt(lx, ly) {
  const g = gridGeom();
  if (lx < g.x || ly < g.y || lx >= g.x + g.px || ly >= g.y + g.px) return null;
  const c = Math.floor((lx - g.x) / g.cell), r = Math.floor((ly - g.y) / g.cell);
  if (r < 0 || c < 0 || r >= size || c >= size) return null;
  return { r, c };
}
function toLogical(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: (e.clientX - rect.left - offX) / scale, y: (e.clientY - rect.top - offY) / scale };
}

// ---------- word placement ----------
function placeWords(words, n) {
  for (let attempt = 0; attempt < 300; attempt++) {
    const g = Array.from({ length: n }, () => Array.from({ length: n }, () => LETTERS[Math.floor(Math.random() * 26)]));
    const placed = [];
    let ok = true;
    for (const word of shuffle(words.slice())) {
      let done = false;
      for (let t = 0; t < 120 && !done; t++) {
        const [dr, dc] = DIRS[Math.floor(Math.random() * DIRS.length)];
        const r0 = Math.floor(Math.random() * n), c0 = Math.floor(Math.random() * n);
        const r1 = r0 + dr * (word.length - 1), c1 = c0 + dc * (word.length - 1);
        if (r1 < 0 || r1 >= n || c1 < 0 || c1 >= n) continue;
        // a cell may be shared only if the letter matches
        let clash = false;
        for (let i = 0; i < word.length; i++) {
          if (g[r0 + dr * i][c0 + dc * i] !== word[i]) {
            // cell holds a random filler letter; only allow overwrite if no placed word uses it
            const used = placed.some(p => p.cells.some(cell => cell.r === r0 + dr * i && cell.c === c0 + dc * i));
            if (used) { clash = true; break; }
          }
        }
        if (clash) continue;
        const cells = [];
        for (let i = 0; i < word.length; i++) {
          g[r0 + dr * i][c0 + dc * i] = word[i];
          cells.push({ r: r0 + dr * i, c: c0 + dc * i });
        }
        placed.push({ word, cells, dr, dc });
        done = true;
      }
      if (!done) { ok = false; break; }
    }
    if (ok) return { grid: g, placements: placed };
  }
  return null;
}

function pickWords(theme, diff) {
  const pool = theme.words.filter(w => w.length >= 3 && w.length <= diff.size);
  return shuffle(pool.slice()).slice(0, diff.words);
}

function newGame(dIdx, tIdx) {
  if (dIdx !== undefined) diffIdx = dIdx;
  if (tIdx !== undefined) themeIdx = tIdx;
  const diff = DIFFS[diffIdx], theme = THEMES[themeIdx];
  size = diff.size;
  const words = pickWords(theme, diff);
  const res = placeWords(words, size);
  if (!res) { // extremely unlikely; retry once with a fresh shuffle
    const res2 = placeWords(words, size);
    grid = res2.grid; placements = res2.placements;
  } else {
    grid = res.grid; placements = res.placements;
  }
  found = new Set();
  score = 0; seconds = 0; hintsLeft = HINTS_PER_GAME;
  hintFlash = null; winInfo = null; anchor = null; selection = [];
  flashWrong = null; particles = []; popups = [];
  screen = 'play';
  layoutButtons();
  setStatus(`Find ${placements.length} ${theme.name} words — ${diff.name} ${size}×${size}. Drag across letters or click two ends.`);
}

function bestFor(diffId) {
  return best[diffId] || null;
}

function setStatus(msg) {
  if (statusEl) statusEl.textContent = msg;
}

// ---------- selection ----------
function pathCells(a, b) {
  const dr = b.r - a.r, dc = b.c - a.c;
  if (dr === 0 && dc === 0) return [{ r: a.r, c: a.c }];
  const adr = Math.abs(dr), adc = Math.abs(dc);
  let sr, sc, len;
  if (adr === 0) { sr = 0; sc = Math.sign(dc); len = adc; }
  else if (adc === 0) { sr = Math.sign(dr); sc = 0; len = adr; }
  else if (adr === adc) { sr = Math.sign(dr); sc = Math.sign(dc); len = adr; }
  else if (adr > adc) { sr = Math.sign(dr); sc = 0; len = adr; }
  else { sr = 0; sc = Math.sign(dc); len = adc; }
  const cells = [];
  for (let i = 0; i <= len; i++) cells.push({ r: a.r + sr * i, c: a.c + sc * i });
  return cells;
}
function cellsWord(cells) {
  return cells.map(cell => grid[cell.r][cell.c]).join('');
}
function validateSelection(cells) {
  if (!cells.length) return false;
  const fwd = cellsWord(cells);
  const rev = fwd.split('').reverse().join('');
  const hit = placements.find(p => !found.has(p.word) && (p.word === fwd || p.word === rev));
  if (!hit) {
    flashWrong = { cells: cells.slice(), until: time + 0.45 };
    audio.play('wrong');
    return false;
  }
  found.add(hit.word);
  const pts = hit.word.length * 100;
  score += pts;
  audio.play('found');
  const mid = hit.cells[Math.floor(hit.cells.length / 2)];
  const cc = cellCenter(mid.r, mid.c);
  burst(cc.x, cc.y, GOLD, 26);
  popups.push({ x: cc.x, y: cc.y - 20, text: '+' + pts, until: time + 1.1, color: GOLD });
  setStatus(`${hit.word} found! ${found.size} of ${placements.length}.`);
  if (found.size === placements.length) doWin();
  return true;
}
function doWin() {
  const diff = DIFFS[diffIdx];
  const timeBonus = Math.max(0, Math.round((diff.par - seconds) * 5));
  score += timeBonus;
  const prev = best[diff.id];
  const newBestScore = !prev || score > prev.score;
  const newBestTime = !prev || seconds < prev.time;
  if (newBestScore || newBestTime) {
    best[diff.id] = {
      score: Math.max(score, prev ? prev.score : 0),
      time: newBestTime ? Math.round(seconds) : (prev ? prev.time : Math.round(seconds)),
    };
    if (!selfTesting) saveBest(best);
  }
  winInfo = { time: Math.round(seconds), score, timeBonus, newBestScore, newBestTime };
  screen = 'win';
  audio.jingle();
  confettiBurst();
  layoutButtons();
  setStatus(`Puzzle complete! Score ${score} in ${fmtTime(seconds)}.`);
}
function useHint() {
  if (screen !== 'play') return;
  if (hintsLeft <= 0) { setStatus('No hints left.'); return; }
  const remaining = placements.filter(p => !found.has(p.word));
  if (!remaining.length) return;
  const pick = remaining[Math.floor(Math.random() * remaining.length)];
  hintsLeft--;
  score = Math.max(0, score - HINT_COST);
  hintFlash = { word: pick.word, cells: pick.cells, until: time + 2.6 };
  audio.play('hint');
  setStatus(`Hint: ${pick.word} is glowing — ${hintsLeft} hint${hintsLeft === 1 ? '' : 's'} left (−${HINT_COST} pts).`);
  layoutButtons();
}

// ---------- particles ----------
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, sp = 60 + Math.random() * 220;
    particles.push({ kind: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.7 + Math.random() * 0.5, t: 0, color, r: 1.5 + Math.random() * 2.5 });
  }
}
function confettiBurst() {
  const colors = [GOLD, VIOLET, LIME, '#ff8fb0', '#7dd3fc'];
  for (let i = 0; i < 140; i++) {
    particles.push({
      kind: 'confetti', x: 120 + Math.random() * (FIELD.w - 240), y: -20 - Math.random() * 160,
      vx: (Math.random() - 0.5) * 60, vy: 90 + Math.random() * 140,
      life: 2.6 + Math.random() * 1.4, t: 0, color: colors[i % colors.length],
      r: 3 + Math.random() * 3, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 8,
    });
  }
}
function stepParticles(dt) {
  for (const p of particles) {
    p.t += dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind === 'spark') p.vy += 260 * dt;
    if (p.kind === 'confetti') { p.vy += 30 * dt; p.rot += p.vr * dt; }
  }
  particles = particles.filter(p => p.t < p.life);
  popups = popups.filter(p => time < p.until);
}

// ---------- buttons ----------
function layoutButtons() {
  buttons = [];
  const pill = (id, x, y, w, h) => buttons.push({ id, x, y, w, h });
  if (screen === 'menu') {
    // difficulty cards
    DIFFS.forEach((d, i) => pill('diff-' + i, 300 + i * 240, 300, 220, 118));
    // theme pills
    THEMES.forEach((t, i) => pill('theme-' + i, 340 + i * 160, 452, 140, 46));
    pill('start', 510, 540, 260, 64);
  } else if (screen === 'play') {
    pill('hint', 830, 34, 96, 40);
    pill('pause', 938, 34, 96, 40);
    pill('sound', 1046, 34, 96, 40);
    pill('menu', 1154, 34, 96, 40);
  } else if (screen === 'paused') {
    pill('resume', 490, 330, 300, 56);
    pill('restart', 490, 400, 300, 56);
    pill('menu', 490, 470, 300, 56);
  } else if (screen === 'win') {
    pill('again', 430, 510, 200, 56);
    pill('menu', 650, 510, 200, 56);
  }
}
function hitButton(lx, ly) {
  return buttons.find(b => lx >= b.x && lx <= b.x + b.w && ly >= b.y && ly <= b.y + b.h) || null;
}
function doButton(id) {
  audio.unlock();
  if (id.startsWith('diff-')) { diffIdx = +id.slice(5); audio.play('click'); layoutButtons(); return; }
  if (id.startsWith('theme-')) { themeIdx = +id.slice(6); audio.play('click'); layoutButtons(); return; }
  switch (id) {
    case 'start': audio.play('click'); newGame(); break;
    case 'hint': useHint(); break;
    case 'pause': pauseGame(); break;
    case 'resume': resumeGame(); break;
    case 'restart': audio.play('click'); newGame(); break;
    case 'again': audio.play('click'); newGame(); break;
    case 'sound': audio.toggleMute(); audio.play('click'); break;
    case 'menu': toMenu(); break;
  }
}
function pauseGame() {
  if (screen !== 'play') return;
  screen = 'paused'; anchor = null; selection = []; dragging = false;
  layoutButtons();
  setStatus('Paused.');
}
function resumeGame() {
  if (screen !== 'paused') return;
  screen = 'play'; layoutButtons();
  setStatus('Resumed — keep hunting.');
}
function toMenu() {
  screen = 'menu'; anchor = null; selection = []; dragging = false;
  particles = []; popups = []; hintFlash = null; flashWrong = null;
  layoutButtons();
  setStatus('Pick a difficulty and a theme, then start.');
}

// ---------- pointer input ----------
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  const p = toLogical(e);
  downPos = p; movedFar = false;
  const b = hitButton(p.x, p.y);
  if (b) { downCell = null; return; } // button handled on pointerup
  if (screen === 'play') {
    downCell = cellAt(p.x, p.y); // anchor set on move (drag) or up (click)
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (!downPos) return;
  const p = toLogical(e);
  if (Math.hypot(p.x - downPos.x, p.y - downPos.y) > 10) movedFar = true;
  if (screen === 'play' && downCell && movedFar && !dragging) {
    anchor = downCell; dragging = true;
    selection = [{ r: anchor.r, c: anchor.c }];
  }
  if (dragging && anchor && screen === 'play') {
    const cell = cellAt(p.x, p.y);
    if (cell) {
      const next = pathCells(anchor, cell);
      if (next.length !== selection.length || next.some((c, i) => c.r !== selection[i].r || c.c !== selection[i].c)) {
        selection = next;
        if (selection.length > 1) audio.play('select');
      }
    }
  }
});
canvas.addEventListener('pointerup', (e) => {
  const p = toLogical(e);
  const wasDragging = dragging;
  dragging = false;
  if (downPos && !movedFar) {
    const b = hitButton(p.x, p.y);
    if (b) { doButton(b.id); downPos = null; downCell = null; return; }
  }
  if (screen === 'play' && downCell) {
    if (wasDragging && movedFar) {
      // drag-select: validate the swept path
      if (selection.length > 1) validateSelection(selection);
      anchor = null; selection = [];
    } else if (!movedFar) {
      // click-click: first click anchors, second click completes
      const cell = cellAt(p.x, p.y);
      if (cell) {
        if (!anchor) { anchor = cell; selection = [{ r: cell.r, c: cell.c }]; audio.play('select'); }
        else if (anchor.r === cell.r && anchor.c === cell.c) { anchor = null; selection = []; }
        else {
          const path = pathCells(anchor, cell);
          validateSelection(path);
          anchor = null; selection = [];
        }
      } else { anchor = null; selection = []; }
    }
  }
  downPos = null; downCell = null;
});
canvas.addEventListener('pointercancel', () => {
  dragging = false; downPos = null; downCell = null;
  if (screen === 'play') { anchor = null; selection = []; }
});

// ---------- keyboard ----------
window.addEventListener('keydown', (e) => {
  const k = e.key;
  if (k === ' ' || k.startsWith('Arrow')) e.preventDefault();
  audio.unlock();
  if (screen === 'menu') {
    if (k === '1' || k === '2' || k === '3') { diffIdx = +k - 1; audio.play('click'); layoutButtons(); }
    else if (k === 't' || k === 'T') { themeIdx = (themeIdx + 1) % THEMES.length; audio.play('click'); layoutButtons(); }
    else if (k === 'Enter' || k === ' ') newGame();
    else if (k === 'm' || k === 'M') audio.toggleMute();
  } else if (screen === 'play') {
    if (k === 'p' || k === 'P' || k === 'Escape') pauseGame();
    else if (k === 'h' || k === 'H') useHint();
    else if (k === 'm' || k === 'M') audio.toggleMute();
    else if (k === 'r' || k === 'R') newGame();
  } else if (screen === 'paused') {
    if (k === 'p' || k === 'P' || k === 'Escape' || k === 'Enter' || k === ' ') resumeGame();
    else if (k === 'r' || k === 'R') newGame();
    else if (k === 'm' || k === 'M') audio.toggleMute();
  } else if (screen === 'win') {
    if (k === 'Enter' || k === ' ' || k === 'r' || k === 'R') newGame();
    else if (k === 'Escape') toMenu();
    else if (k === 'm' || k === 'M') audio.toggleMute();
  }
});


// ---------- rendering ----------
function rr(x, y, w, h, r) {
  ctx2d.beginPath();
  ctx2d.moveTo(x + r, y);
  ctx2d.arcTo(x + w, y, x + w, y + h, r);
  ctx2d.arcTo(x + w, y + h, x, y + h, r);
  ctx2d.arcTo(x, y + h, x, y, r);
  ctx2d.arcTo(x, y, x + w, y, r);
  ctx2d.closePath();
}
function drawBackground() {
  const g = ctx2d.createLinearGradient(0, 0, 0, FIELD.h);
  g.addColorStop(0, '#0b1026'); g.addColorStop(0.55, '#141a38'); g.addColorStop(1, '#0a0d20');
  ctx2d.fillStyle = g;
  ctx2d.fillRect(0, 0, FIELD.w, FIELD.h);
  // violet + gold ambient glows
  let rg = ctx2d.createRadialGradient(200, 120, 0, 200, 120, 420);
  rg.addColorStop(0, 'rgba(139,124,255,0.20)'); rg.addColorStop(1, 'rgba(139,124,255,0)');
  ctx2d.fillStyle = rg; ctx2d.fillRect(0, 0, FIELD.w, FIELD.h);
  rg = ctx2d.createRadialGradient(1120, 620, 0, 1120, 620, 420);
  rg.addColorStop(0, 'rgba(245,214,122,0.14)'); rg.addColorStop(1, 'rgba(245,214,122,0)');
  ctx2d.fillStyle = rg; ctx2d.fillRect(0, 0, FIELD.w, FIELD.h);
  // twinkling stars
  for (const s of bgStars) {
    const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 1.6 + s.tw));
    ctx2d.globalAlpha = a;
    ctx2d.fillStyle = '#ffffff';
    ctx2d.beginPath(); ctx2d.arc(s.x, s.y, s.r, 0, TAU); ctx2d.fill();
  }
  ctx2d.globalAlpha = 1;
  // drifting dust
  for (const d of dust) {
    const y = (d.y + time * d.s) % FIELD.h;
    ctx2d.globalAlpha = d.a;
    ctx2d.fillStyle = GOLD;
    ctx2d.beginPath(); ctx2d.arc(d.x, y, d.r, 0, TAU); ctx2d.fill();
  }
  ctx2d.globalAlpha = 1;
}
function drawPill(b, label, active) {
  const hover = false;
  ctx2d.save();
  rr(b.x, b.y, b.w, b.h, b.h / 2);
  ctx2d.fillStyle = active ? LIME : 'rgba(255,255,255,0.08)';
  ctx2d.fill();
  ctx2d.strokeStyle = active ? LIME : 'rgba(255,255,255,0.22)';
  ctx2d.lineWidth = 1.5;
  ctx2d.stroke();
  ctx2d.fillStyle = active ? '#131a05' : '#e8eaf2';
  ctx2d.font = '700 15px ' + FONT;
  ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'middle';
  ctx2d.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx2d.restore();
}
function drawHeader() {
  ctx2d.textAlign = 'left'; ctx2d.textBaseline = 'alphabetic';
  ctx2d.font = '800 34px ' + FONT;
  ctx2d.fillStyle = '#ffffff';
  ctx2d.fillText('WORD SEARCH', 70, 62);
  ctx2d.font = '600 15px ' + FONT;
  ctx2d.fillStyle = '#b8bcc9';
  const diff = DIFFS[diffIdx], theme = THEMES[themeIdx];
  ctx2d.fillText(`${theme.emoji} ${theme.name}  ·  ${diff.name} ${size}×${size}`, 72, 90);
  // pills: hint / pause / sound / menu
  const labels = { hint: `💡 Hint (${hintsLeft})`, pause: '⏸ Pause', sound: audio.muted ? '🔇 Muted' : '🔊 Sound', menu: '☰ Menu' };
  for (const b of buttons) drawPill(b, labels[b.id] || b.id, false);
}
function foundCellsSet() {
  const s = new Set();
  for (const p of placements) if (found.has(p.word)) for (const c of p.cells) s.add(c.r + ',' + c.c);
  return s;
}
function drawGrid() {
  const g = gridGeom();
  const foundSet = foundCellsSet();
  // board panel
  ctx2d.save();
  ctx2d.shadowColor = 'rgba(139,124,255,0.45)'; ctx2d.shadowBlur = 32;
  rr(g.x - 14, g.y - 14, g.px + 28, g.px + 28, 18);
  ctx2d.fillStyle = 'rgba(13,17,41,0.92)';
  ctx2d.fill();
  ctx2d.restore();
  ctx2d.strokeStyle = 'rgba(245,214,122,0.35)'; ctx2d.lineWidth = 2;
  rr(g.x - 14, g.y - 14, g.px + 28, g.px + 28, 18); ctx2d.stroke();
  // hint flash (pulsing outline over the hinted word)
  if (hintFlash && time < hintFlash.until) {
    const pulse = 0.45 + 0.35 * Math.sin(time * 8);
    ctx2d.save();
    ctx2d.globalAlpha = pulse;
    ctx2d.fillStyle = '#7dd3fc';
    for (const c of hintFlash.cells) {
      rr(g.x + c.c * g.cell + 2, g.y + c.r * g.cell + 2, g.cell - 4, g.cell - 4, 8);
      ctx2d.fill();
    }
    ctx2d.restore();
  }
  // found cells: gold
  ctx2d.save();
  for (const p of placements) {
    if (!found.has(p.word)) continue;
    const grad = ctx2d.createLinearGradient(g.x, g.y, g.x, g.y + g.px);
    grad.addColorStop(0, '#ffe9a8'); grad.addColorStop(0.5, '#f5c542'); grad.addColorStop(1, '#d99a12');
    ctx2d.fillStyle = grad;
    for (const c of p.cells) {
      rr(g.x + c.c * g.cell + 2, g.y + c.r * g.cell + 2, g.cell - 4, g.cell - 4, 8);
      ctx2d.fill();
    }
  }
  ctx2d.restore();
  // wrong flash: red
  if (flashWrong && time < flashWrong.until) {
    ctx2d.save(); ctx2d.globalAlpha = 0.55; ctx2d.fillStyle = '#ef4444';
    for (const c of flashWrong.cells) {
      rr(g.x + c.c * g.cell + 2, g.y + c.r * g.cell + 2, g.cell - 4, g.cell - 4, 8);
      ctx2d.fill();
    }
    ctx2d.restore();
  }
  // live selection: violet
  if (selection.length) {
    ctx2d.save(); ctx2d.globalAlpha = 0.5; ctx2d.fillStyle = VIOLET;
    for (const c of selection) {
      rr(g.x + c.c * g.cell + 2, g.y + c.r * g.cell + 2, g.cell - 4, g.cell - 4, 8);
      ctx2d.fill();
    }
    ctx2d.restore();
    if (selection.length > 1) {
      const a = cellCenter(selection[0].r, selection[0].c);
      const b2 = cellCenter(selection[selection.length - 1].r, selection[selection.length - 1].c);
      ctx2d.save();
      ctx2d.strokeStyle = 'rgba(198,242,50,0.9)'; ctx2d.lineWidth = 3; ctx2d.lineCap = 'round';
      ctx2d.beginPath(); ctx2d.moveTo(a.x, a.y); ctx2d.lineTo(b2.x, b2.y); ctx2d.stroke();
      ctx2d.restore();
    }
    // anchor ring
    const ac = cellCenter(selection[0].r, selection[0].c);
    ctx2d.save();
    ctx2d.strokeStyle = LIME; ctx2d.lineWidth = 2.5;
    ctx2d.beginPath(); ctx2d.arc(ac.x, ac.y, g.cell * 0.42, 0, TAU); ctx2d.stroke();
    ctx2d.restore();
  }
  // letters
  ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'middle';
  const fs = Math.max(17, Math.min(30, g.cell * 0.52));
  ctx2d.font = '800 ' + fs + 'px ' + FONT;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const key = r + ',' + c;
      const cx = g.x + (c + 0.5) * g.cell, cy = g.y + (r + 0.5) * g.cell;
      const isFound = foundSet.has(key);
      const isHint = hintFlash && time < hintFlash.until && hintFlash.cells.some(cell => cell.r === r && cell.c === c);
      ctx2d.fillStyle = isFound ? '#241a02' : isHint ? '#082f49' : 'rgba(255,255,255,0.92)';
      ctx2d.fillText(grid[r][c], cx, cy + 1);
    }
  }
}
function drawWordPanel() {
  const px = 700, py = 118, pw = 510, ph = 580;
  ctx2d.save();
  ctx2d.shadowColor = 'rgba(245,214,122,0.25)'; ctx2d.shadowBlur = 24;
  rr(px, py, pw, ph, 18);
  ctx2d.fillStyle = 'rgba(13,17,41,0.92)';
  ctx2d.fill();
  ctx2d.restore();
  ctx2d.strokeStyle = 'rgba(255,255,255,0.14)'; ctx2d.lineWidth = 1.5;
  rr(px, py, pw, ph, 18); ctx2d.stroke();
  ctx2d.textAlign = 'left'; ctx2d.textBaseline = 'alphabetic';
  ctx2d.font = '800 20px ' + FONT;
  ctx2d.fillStyle = GOLD;
  ctx2d.fillText('FIND THESE WORDS', px + 26, py + 40);
  // score / timer / progress row
  ctx2d.font = '700 17px ' + FONT;
  ctx2d.fillStyle = '#ffffff';
  ctx2d.fillText(`Score  ${score.toLocaleString()}`, px + 26, py + 76);
  ctx2d.fillStyle = '#b8bcc9';
  ctx2d.fillText(`⏱  ${fmtTime(seconds)}`, px + 210, py + 76);
  ctx2d.fillStyle = LIME;
  ctx2d.fillText(`${found.size}/${placements.length} found`, px + 330, py + 76);
  // progress bar
  const bw = pw - 52;
  ctx2d.fillStyle = 'rgba(255,255,255,0.10)';
  rr(px + 26, py + 90, bw, 10, 5); ctx2d.fill();
  if (placements.length) {
    const fg = ctx2d.createLinearGradient(px + 26, 0, px + 26 + bw, 0);
    fg.addColorStop(0, VIOLET); fg.addColorStop(1, LIME);
    ctx2d.fillStyle = fg;
    rr(px + 26, py + 90, Math.max(10, bw * found.size / placements.length), 10, 5); ctx2d.fill();
  }
  // word list, two columns
  const cols = 2, rows = Math.ceil(placements.length / cols);
  ctx2d.font = '700 21px ' + FONT;
  placements.forEach((p, i) => {
    const col = Math.floor(i / rows), row = i % rows;
    const x = px + 26 + col * 245, y = py + 140 + row * 40;
    const isFound = found.has(p.word);
    const isHint = hintFlash && time < hintFlash.until && hintFlash.word === p.word;
    ctx2d.fillStyle = isFound ? LIME : isHint ? '#7dd3fc' : '#e8eaf2';
    ctx2d.fillText((isFound ? '✓ ' : '· ') + p.word, x, y);
    if (isFound) {
      const w = ctx2d.measureText('✓ ' + p.word).width;
      ctx2d.strokeStyle = LIME; ctx2d.lineWidth = 2.5;
      ctx2d.beginPath(); ctx2d.moveTo(x, y - 7); ctx2d.lineTo(x + w, y - 7); ctx2d.stroke();
    }
  });
  // footer tips
  ctx2d.font = '600 14.5px ' + FONT;
  ctx2d.fillStyle = '#7c8194';
  ctx2d.fillText('Drag across letters — or click a start letter, then an end letter.', px + 26, py + ph - 52);
  ctx2d.fillText('Words run → ← ↑ ↓ and diagonally, forwards or backwards.', px + 26, py + ph - 28);
  const b = bestFor(DIFFS[diffIdx].id);
  if (b) {
    ctx2d.fillStyle = GOLD;
    ctx2d.fillText(`Best ${DIFFS[diffIdx].name}: ${b.score.toLocaleString()} pts · ${fmtTime(b.time)}`, px + 26, py + ph - 76);
  }
}
function drawMenu() {
  ctx2d.save();
  ctx2d.fillStyle = 'rgba(5,7,18,0.55)';
  ctx2d.fillRect(0, 0, FIELD.w, FIELD.h);
  ctx2d.restore();
  // panel
  ctx2d.save();
  ctx2d.shadowColor = 'rgba(139,124,255,0.5)'; ctx2d.shadowBlur = 40;
  rr(240, 66, 800, 588, 22);
  ctx2d.fillStyle = 'rgba(13,17,41,0.96)';
  ctx2d.fill();
  ctx2d.restore();
  ctx2d.strokeStyle = 'rgba(245,214,122,0.4)'; ctx2d.lineWidth = 2;
  rr(240, 66, 800, 588, 22); ctx2d.stroke();
  ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'alphabetic';
  const tg = ctx2d.createLinearGradient(0, 110, 0, 175);
  tg.addColorStop(0, '#ffe9a8'); tg.addColorStop(1, '#f5c542');
  ctx2d.fillStyle = tg;
  ctx2d.font = '800 58px ' + FONT;
  ctx2d.fillText('WORD SEARCH', 640, 158);
  ctx2d.font = '600 17px ' + FONT;
  ctx2d.fillStyle = '#b8bcc9';
  ctx2d.fillText('Hidden words, golden letters — drag or click-click to find them all.', 640, 192);
  ctx2d.font = '800 15px ' + FONT;
  ctx2d.fillStyle = GOLD;
  ctx2d.fillText('D I F F I C U L T Y', 640, 268);
  // difficulty cards
  DIFFS.forEach((d, i) => {
    const b = buttons.find(x => x.id === 'diff-' + i);
    if (!b) return;
    const sel = i === diffIdx;
    ctx2d.save();
    rr(b.x, b.y, b.w, b.h, 14);
    ctx2d.fillStyle = sel ? 'rgba(198,242,50,0.16)' : 'rgba(255,255,255,0.06)';
    ctx2d.fill();
    ctx2d.strokeStyle = sel ? LIME : 'rgba(255,255,255,0.2)';
    ctx2d.lineWidth = sel ? 2.5 : 1.5;
    ctx2d.stroke();
    ctx2d.restore();
    ctx2d.fillStyle = sel ? LIME : '#ffffff';
    ctx2d.font = '800 22px ' + FONT;
    ctx2d.fillText(d.name, b.x + b.w / 2, b.y + 42);
    ctx2d.fillStyle = '#b8bcc9';
    ctx2d.font = '600 15px ' + FONT;
    ctx2d.fillText(d.label, b.x + b.w / 2, b.y + 70);
    ctx2d.fillStyle = '#7c8194';
    ctx2d.font = '600 13px ' + FONT;
    const bb = bestFor(d.id);
    ctx2d.fillText(bb ? `Best ${bb.score.toLocaleString()} · ${fmtTime(bb.time)}` : 'No best yet — press 1 / 2 / 3', b.x + b.w / 2, b.y + 96);
  });
  ctx2d.font = '800 15px ' + FONT;
  ctx2d.fillStyle = GOLD;
  ctx2d.fillText('T H E M E', 640, 440);
  THEMES.forEach((t, i) => {
    const b = buttons.find(x => x.id === 'theme-' + i);
    if (!b) return;
    drawPill(b, `${t.emoji} ${t.name}`, i === themeIdx);
  });
  // start button
  const sb = buttons.find(x => x.id === 'start');
  if (sb) {
    ctx2d.save();
    ctx2d.shadowColor = 'rgba(245,214,122,0.6)'; ctx2d.shadowBlur = 22;
    const sg = ctx2d.createLinearGradient(sb.x, sb.y, sb.x + sb.w, sb.y);
    sg.addColorStop(0, '#ffe9a8'); sg.addColorStop(1, '#f5c542');
    rr(sb.x, sb.y, sb.w, sb.h, 32);
    ctx2d.fillStyle = sg; ctx2d.fill();
    ctx2d.restore();
    ctx2d.fillStyle = '#241a02';
    ctx2d.font = '800 24px ' + FONT;
    ctx2d.fillText('▶  START', sb.x + sb.w / 2, sb.y + sb.h / 2 + 9);
  }
  ctx2d.font = '600 14px ' + FONT;
  ctx2d.fillStyle = '#7c8194';
  ctx2d.fillText('Enter to start · T cycles theme · H hint · P pause · M mute', 640, 634);
}
function drawOverlayPanel(x, y, w, h, title, titleColor) {
  ctx2d.save();
  ctx2d.fillStyle = 'rgba(5,7,18,0.6)';
  ctx2d.fillRect(0, 0, FIELD.w, FIELD.h);
  ctx2d.restore();
  ctx2d.save();
  ctx2d.shadowColor = 'rgba(139,124,255,0.5)'; ctx2d.shadowBlur = 36;
  rr(x, y, w, h, 20);
  ctx2d.fillStyle = 'rgba(13,17,41,0.97)';
  ctx2d.fill();
  ctx2d.restore();
  ctx2d.strokeStyle = 'rgba(245,214,122,0.4)'; ctx2d.lineWidth = 2;
  rr(x, y, w, h, 20); ctx2d.stroke();
  ctx2d.textAlign = 'center';
  ctx2d.font = '800 40px ' + FONT;
  ctx2d.fillStyle = titleColor;
  ctx2d.fillText(title, x + w / 2, y + 78);
}
function drawBigButton(b, label, gold) {
  ctx2d.save();
  if (gold) { ctx2d.shadowColor = 'rgba(245,214,122,0.55)'; ctx2d.shadowBlur = 16; }
  rr(b.x, b.y, b.w, b.h, 28);
  if (gold) {
    const g = ctx2d.createLinearGradient(b.x, b.y, b.x + b.w, b.y);
    g.addColorStop(0, '#ffe9a8'); g.addColorStop(1, '#f5c542');
    ctx2d.fillStyle = g;
  } else {
    ctx2d.fillStyle = 'rgba(255,255,255,0.09)';
  }
  ctx2d.fill();
  ctx2d.restore();
  if (!gold) { ctx2d.strokeStyle = 'rgba(255,255,255,0.25)'; ctx2d.lineWidth = 1.5; rr(b.x, b.y, b.w, b.h, 28); ctx2d.stroke(); }
  ctx2d.fillStyle = gold ? '#241a02' : '#ffffff';
  ctx2d.font = '800 19px ' + FONT;
  ctx2d.textAlign = 'center'; ctx2d.textBaseline = 'middle';
  ctx2d.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx2d.textBaseline = 'alphabetic';
}
function drawPaused() {
  drawOverlayPanel(380, 170, 520, 380, 'PAUSED', '#ffffff');
  ctx2d.textAlign = 'center';
  ctx2d.font = '600 16px ' + FONT;
  ctx2d.fillStyle = '#b8bcc9';
  ctx2d.fillText(`${found.size} of ${placements.length} words found · ${fmtTime(seconds)}`, 640, 290);
  const rb = buttons.find(x => x.id === 'resume');
  const sb = buttons.find(x => x.id === 'restart');
  const mb = buttons.find(x => x.id === 'menu');
  if (rb) drawBigButton(rb, '▶  Resume', true);
  if (sb) drawBigButton(sb, '↻  Restart', false);
  if (mb) drawBigButton(mb, '☰  Main Menu', false);
}
function drawWin() {
  drawOverlayPanel(320, 130, 640, 480, 'PUZZLE COMPLETE!', GOLD);
  ctx2d.textAlign = 'center';
  ctx2d.font = '600 18px ' + FONT;
  ctx2d.fillStyle = '#e8eaf2';
  const diff = DIFFS[diffIdx], theme = THEMES[themeIdx];
  ctx2d.fillText(`${theme.emoji} ${theme.name} · ${diff.name} ${size}×${size} · ${placements.length} words`, 640, 250);
  ctx2d.font = '800 30px ' + FONT;
  ctx2d.fillStyle = '#ffffff';
  ctx2d.fillText(`${winInfo.score.toLocaleString()} pts`, 640, 300);
  ctx2d.font = '600 17px ' + FONT;
  ctx2d.fillStyle = '#b8bcc9';
  ctx2d.fillText(`Time ${fmtTime(winInfo.time)}  ·  Time bonus +${winInfo.timeBonus}`, 640, 332);
  if (winInfo.newBestScore || winInfo.newBestTime) {
    ctx2d.fillStyle = LIME;
    ctx2d.font = '800 18px ' + FONT;
    ctx2d.fillText('★ NEW BEST ★', 640, 366);
  }
  const ab = buttons.find(x => x.id === 'again');
  const mb = buttons.find(x => x.id === 'menu');
  if (ab) drawBigButton(ab, '↻  Play Again', true);
  if (mb) drawBigButton(mb, '☰  Main Menu', false);
  ctx2d.font = '600 14px ' + FONT;
  ctx2d.fillStyle = '#7c8194';
  ctx2d.fillText('Enter for a new puzzle · Esc for menu', 640, 592);
}
function drawParticles() {
  for (const p of particles) {
    const a = Math.max(0, 1 - p.t / p.life);
    ctx2d.save();
    ctx2d.globalAlpha = a;
    if (p.kind === 'confetti') {
      ctx2d.translate(p.x, p.y);
      ctx2d.rotate(p.rot);
      ctx2d.fillStyle = p.color;
      ctx2d.fillRect(-p.r, -p.r * 0.6, p.r * 2, p.r * 1.2);
    } else {
      ctx2d.fillStyle = p.color;
      ctx2d.beginPath(); ctx2d.arc(p.x, p.y, p.r, 0, TAU); ctx2d.fill();
    }
    ctx2d.restore();
  }
  for (const p of popups) {
    const a = Math.max(0, 1 - (time - (p.until - 1.1)) / 1.1);
    ctx2d.save();
    ctx2d.globalAlpha = Math.min(1, a * 1.4);
    ctx2d.font = '800 26px ' + FONT;
    ctx2d.textAlign = 'center';
    ctx2d.fillStyle = p.color;
    ctx2d.fillText(p.text, p.x, p.y - (1.1 - (p.until - time)) * 30);
    ctx2d.restore();
  }
}
function render() {
  ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx2d.clearRect(0, 0, canvas.width, canvas.height);
  ctx2d.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * offX, dpr * offY);
  drawBackground();
  if (screen === 'menu') {
    drawMenu();
  } else {
    drawHeader();
    drawGrid();
    drawWordPanel();
    if (screen === 'paused') drawPaused();
    if (screen === 'win') drawWin();
  }
  drawParticles();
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
  if (screen === 'play') seconds += dt;
  stepParticles(dt);
  render();
}
requestAnimationFrame(frame);

// ---------- self-test + shot staging + debug hooks ----------
function runSelfTest() {
  const checks = {};
  selfTesting = true;
  const origEasy = best['easy'] ? { ...best['easy'] } : undefined;
  try {
    // 1. placement: 150 random grids across all difficulties place every word
    //    and every placed letter matches the grid along its path
    let bad = 0, placedTotal = 0;
    for (let d = 0; d < DIFFS.length; d++) {
      for (let i = 0; i < 50; i++) {
        const diff = DIFFS[d], theme = THEMES[i % THEMES.length];
        const words = pickWords(theme, diff);
        const res = placeWords(words, diff.size);
        if (!res || res.placements.length !== words.length) { bad++; continue; }
        placedTotal += res.placements.length;
        for (const p of res.placements) {
          for (let j = 0; j < p.word.length; j++) {
            const cell = p.cells[j];
            if (res.grid[cell.r][cell.c] !== p.word[j]) bad++;
            if (cell.r < 0 || cell.r >= diff.size || cell.c < 0 || cell.c >= diff.size) bad++;
          }
          // path direction is consistent
          for (let j = 1; j < p.cells.length; j++) {
            if (p.cells[j].r - p.cells[j - 1].r !== p.dr || p.cells[j].c - p.cells[j - 1].c !== p.dc) bad++;
          }
        }
      }
    }
    checks.place150 = bad === 0 && placedTotal === 50 * (8 + 10 + 12);
    // 2. pathCells: straight-line snapping in all 8 directions
    const pc = (a, b) => pathCells(a, b).map(c => c.r + ',' + c.c).join('|');
    checks.pathLines =
      pc({ r: 2, c: 2 }, { r: 2, c: 5 }) === '2,2|2,3|2,4|2,5' &&
      pc({ r: 5, c: 5 }, { r: 2, c: 5 }) === '5,5|4,5|3,5|2,5' &&
      pc({ r: 1, c: 1 }, { r: 4, c: 4 }) === '1,1|2,2|3,3|4,4' &&
      pc({ r: 4, c: 4 }, { r: 1, c: 1 }) === '4,4|3,3|2,2|1,1' &&
      pc({ r: 3, c: 3 }, { r: 3, c: 3 }) === '3,3';
    // 3. find a word by its exact path -> found + score, then win on last word
    newGame(0, 0);
    const first = placements[0];
    const before = score;
    const okFind = validateSelection(first.cells.slice());
    checks.findWord = okFind && found.has(first.word) && score === before + first.word.length * 100;
    // wrong selection is refused and does not score
    const wrongCells = [{ r: 0, c: 0 }];
    if (placements.some(p => p.cells.some(c => c.r === 0 && c.c === 0))) wrongCells.push({ r: 0, c: 1 });
    const scoreBeforeWrong = score;
    const okWrong = validateSelection(wrongCells);
    checks.wrongRefused = okWrong === false && score === scoreBeforeWrong;
    // 4. hint spends one hint and flashes the word
    const hintsBefore = hintsLeft;
    useHint();
    checks.hintWorks = hintsLeft === hintsBefore - 1 && !!hintFlash && hintFlash.cells.length > 0;
    // 5. completing all words wins and records a best
    for (const p of placements) if (!found.has(p.word)) validateSelection(p.cells.slice());
    checks.winOnLast = screen === 'win' && !!winInfo && winInfo.score > 0;
    checks.bestSaved = !!bestFor('easy') && bestFor('easy').score === winInfo.score;
    // 6. best-record round-trip
    const probe = 'word-search.selftest';
    try {
      localStorage.setItem(probe, JSON.stringify({ hard: { score: 1234, time: 99 } }));
      const got = JSON.parse(localStorage.getItem(probe));
      checks.bestRoundTrip = got.hard.score === 1234 && got.hard.time === 99;
      localStorage.removeItem(probe);
    } catch { checks.bestRoundTrip = false; }
    checks.allOk = Object.values(checks).every(Boolean);
  } catch (err) {
    checks.error = String(err);
    checks.allOk = false;
  }
  selfTesting = false;
  // restore a clean menu state (self-test must not keep a test best)
  if (origEasy) best.easy = origEasy; else delete best.easy;
  screen = 'menu'; grid = []; placements = []; found = new Set();
  score = 0; seconds = 0; hintsLeft = HINTS_PER_GAME;
  hintFlash = null; winInfo = null; anchor = null; selection = [];
  layoutButtons();
  if (selftestEl) selftestEl.textContent = JSON.stringify(checks);
  window.__shotReady = true;
  return checks;
}
window.__state = function () {
  return {
    screen, difficulty: DIFFS[diffIdx].id, theme: THEMES[themeIdx].id, size,
    found: found.size, total: placements.length, score,
    seconds: Math.round(seconds), hintsLeft,
    words: placements.map(p => ({ word: p.word, found: found.has(p.word) })),
    best: bestFor(DIFFS[diffIdx].id),
  };
};
window.__wordsearch = {
  newGame, useHint, pauseGame, resumeGame, toMenu, validateSelection,
  state: window.__state,
  placements: () => placements.map(p => ({ word: p.word, cells: p.cells.map(c => ({ r: c.r, c: c.c })) })),
  cellCenter, toClient: (x, y) => ({ x: offX + x * scale, y: offY + y * scale }),
};

layoutButtons();
if (params.get('selftest') === '1') {
  runSelfTest();
} else if (params.get('shot') === 'play') {
  newGame(1, 0);
  // stage a mid-game state: two words already found
  validateSelection(placements[0].cells.slice());
  validateSelection(placements[1].cells.slice());
  window.__shotReady = true;
} else if (params.get('shot') === 'win') {
  newGame(0, 0);
  for (const p of placements) if (!found.has(p.word)) validateSelection(p.cells.slice());
  window.__shotReady = true;
} else {
  window.__shotReady = true;
}
