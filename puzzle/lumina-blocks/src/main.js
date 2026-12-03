// LUMINA BLOCKS — a Tetris-style falling-blocks puzzle. Seven glowing
// tetrominoes fall into a 10x20 well: move, rotate, hold and hard-drop them
// to clear lines. Clear 4 at once for a Tetris, chain clears for combos,
// and climb levels as the fall speeds up. One file, no libraries, no network.
// ?seed=N fixes the piece bags. ?shot=start|play|over stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const BEST_KEY = 'lumina-blocks.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const COLS = 10, ROWS = 20, CELL = 30;
const BOARD_W = COLS * CELL, BOARD_H = ROWS * CELL;
const GX = (FIELD.w - BOARD_W) / 2, GY = 58;
const LOCK_DELAY = 0.5, MAX_LOCK_RESETS = 15;
const LINE_SCORES = [0, 100, 300, 500, 800];
const CLEAR_TIME = 0.22;
const COLORS = {
  I: '#22d3ee', O: '#fbbf24', T: '#a78bfa', S: '#34d399',
  Z: '#fb7185', J: '#60a5fa', L: '#fb923c',
};
const SHAPES = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  O: [[1, 1], [1, 1]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
};
const KICKS = [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1], [-1, -1], [1, -1]];
function rotateMatrix(m) {
  const n = m.length;
  const out = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) out[c][n - 1 - r] = m[r][c];
  return out;
}
const ROTATIONS = {};
for (const k of Object.keys(SHAPES)) {
  ROTATIONS[k] = [SHAPES[k]];
  for (let i = 1; i < 4; i++) ROTATIONS[k].push(rotateMatrix(ROTATIONS[k][i - 1]));
}
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SOUNDS = {
  move: { type: 'sine', from: 320, to: 380, gain: 0.04, time: 0.05 },
  rotate: { type: 'sine', from: 420, to: 640, gain: 0.05, time: 0.07 },
  lock: { type: 'triangle', from: 180, to: 120, gain: 0.07, time: 0.08 },
  hold: { type: 'sine', from: 520, to: 780, gain: 0.05, time: 0.09 },
  clear1: { type: 'sine', from: 523, to: 784, gain: 0.08, time: 0.16 },
  clear2: { type: 'sine', from: 587, to: 880, gain: 0.08, time: 0.18 },
  clear3: { type: 'sine', from: 659, to: 988, gain: 0.08, time: 0.2 },
  level: { type: 'triangle', from: 523, to: 1046, gain: 0.08, time: 0.3 },
  over: { type: 'sawtooth', from: 220, to: 55, gain: 0.09, time: 0.7 },
};
const TETRIS_NOTES = [523, 659, 784, 1046, 784, 1046];
function createAudio() {
  let ctx = null, muted = false;
  function unlock() { if (ctx) return; try { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); } catch { ctx = null; } }
  function tone(freq, type, gain, dur, when = 0) {
    if (!ctx || muted) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(gain, now); g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g).connect(ctx.destination); o.start(now); o.stop(now + dur + 0.02);
  }
  function play(name) {
    const sh = SOUNDS[name]; if (!sh || !ctx || muted) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = sh.type; o.frequency.setValueAtTime(sh.from, now);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, sh.to), now + sh.time);
    g.gain.setValueAtTime(sh.gain, now); g.gain.exponentialRampToValueAtTime(0.0001, now + sh.time);
    o.connect(g).connect(ctx.destination); o.start(now); o.stop(now + sh.time + 0.02);
  }
  function playTetris() { TETRIS_NOTES.forEach((f, i) => tone(f, 'triangle', 0.08, 0.16, i * 0.07)); }
  return { unlock, play, playTetris, toggleMute() { muted = !muted; return muted; }, get muted() { return muted; } };
}
function gravityInterval(level) { return Math.max(0.06, 0.8 * Math.pow(0.85, level - 1)); }
function createWorld(random) {
  const state = {
    grid: [], // ROWS x COLS, 0 = empty else piece key
    bag: [], queue: [], cur: null, hold: null, canHold: true,
    score: 0, lines: 0, level: 1, combo: -1, b2b: false,
    over: false, time: 0, pieces: 0,
    fallT: 0, lockT: 0, lockResets: 0, softDrop: false,
    clearing: null, // { rows: [], t: number }
    particles: [], floats: [], shake: 0, flashT: 0,
    lastClear: 0, lastClearT: 0,
  };
  function emptyGrid() { return Array.from({ length: ROWS }, () => new Array(COLS).fill(0)); }
  function refillBag() {
    const keys = Object.keys(SHAPES);
    for (let i = keys.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]]; }
    state.bag = keys;
  }
  function drawPiece() {
    if (state.bag.length === 0) refillBag();
    const key = state.bag.pop();
    while (state.queue.length < 5) {
      if (state.bag.length === 0) refillBag();
      state.queue.push(state.bag.pop());
    }
    return key;
  }
  function spawn() {
    const key = state.queue.shift();
    while (state.queue.length < 5) {
      if (state.bag.length === 0) refillBag();
      state.queue.push(state.bag.pop());
    }
    const size = ROTATIONS[key].length;
    state.cur = { key, rot: 0, x: Math.floor((COLS - size) / 2), y: key === 'I' ? -1 : 0 };
    state.fallT = 0; state.lockT = 0; state.lockResets = 0; state.canHold = true;
    if (collides(state.cur, 0, 0, 0)) { state.over = true; state.cur = null; }
  }
  function cellsOf(p, rot = p.rot, x = p.x, y = p.y) {
    const m = ROTATIONS[p.key][rot], out = [];
    for (let r = 0; r < m.length; r++) for (let c = 0; c < m.length; c++) {
      if (m[r][c]) out.push({ x: x + c, y: y + r });
    }
    return out;
  }
  function collides(p, dx, dy, drot) {
    const rot = (p.rot + drot + 4) % 4;
    for (const cell of cellsOf(p, rot, p.x + dx, p.y + dy)) {
      if (cell.x < 0 || cell.x >= COLS || cell.y >= ROWS) return true;
      if (cell.y >= 0 && state.grid[cell.y][cell.x]) return true;
    }
    return false;
  }
  function grounded() { return !state.cur || collides(state.cur, 0, 1, 0); }
  function resetLock() { if (state.lockResets < MAX_LOCK_RESETS) { state.lockT = 0; state.lockResets++; } }
  // events: 1 move, 2 rotate, 4 lock, 8 clear, 16 tetris, 32 level, 64 over, 128 hold
  function movePiece(dx) {
    if (!state.cur || state.clearing) return 0;
    if (collides(state.cur, dx, 0, 0)) return 0;
    state.cur.x += dx;
    if (grounded()) resetLock();
    return 1;
  }
  function rotatePiece(dir = 1) {
    if (!state.cur || state.clearing) return 0;
    for (const [kx, ky] of KICKS) {
      if (!collides(state.cur, kx, ky, dir)) {
        state.cur.x += kx; state.cur.y += ky;
        state.cur.rot = (state.cur.rot + dir + 4) % 4;
        if (grounded()) resetLock();
        return 2;
      }
    }
    return 0;
  }
  function ghostDrop() {
    if (!state.cur) return 0;
    let d = 0;
    while (!collides(state.cur, 0, d + 1, 0)) d++;
    return d;
  }
  function hardDrop() {
    if (!state.cur || state.clearing) return 0;
    const d = ghostDrop();
    state.cur.y += d;
    state.score += d * 2;
    return lockPiece() | 4;
  }
  function holdPiece() {
    if (!state.cur || state.clearing || !state.canHold) return 0;
    const cur = state.cur.key;
    if (state.hold) {
      state.cur = { key: state.hold, rot: 0, x: Math.floor((COLS - ROTATIONS[state.hold].length) / 2), y: state.hold === 'I' ? -1 : 0 };
    } else {
      state.cur = null;
      spawn();
    }
    state.hold = cur;
    state.canHold = false;
    state.fallT = 0; state.lockT = 0; state.lockResets = 0;
    if (state.cur && collides(state.cur, 0, 0, 0)) { state.over = true; state.cur = null; return 64; }
    return 128;
  }
  function burst(x, y, color) {
    for (let i = 0; i < 4; i++) {
      const a = random() * TAU, sp = 60 + random() * 220;
      state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.5 + random() * 0.4, t: 0, color, size: 3 + random() * 4 });
    }
  }
  function lockPiece() {
    const p = state.cur;
    if (!p) return 0;
    for (const cell of cellsOf(p)) {
      if (cell.y >= 0) state.grid[cell.y][cell.x] = p.key;
    }
    state.cur = null; state.pieces++;
    const rows = [];
    for (let r = 0; r < ROWS; r++) if (state.grid[r].every((v) => v !== 0)) rows.push(r);
    if (rows.length) {
      const n = rows.length;
      let gained = LINE_SCORES[n] * state.level;
      state.combo++;
      if (state.combo > 0) gained += 50 * state.combo * state.level;
      if (n === 4) { if (state.b2b) gained = Math.floor(gained * 1.5); state.b2b = true; }
      else state.b2b = false;
      state.score += gained;
      state.lines += n;
      state.lastClear = gained; state.lastClearT = 1.4;
      state.floats.push({ x: GX + BOARD_W / 2, y: GY + rows[0] * CELL, text: `+${gained}`, t: 0, life: 1.2, big: n === 4 });
      for (const r of rows) for (let c = 0; c < COLS; c++) burst(GX + c * CELL + CELL / 2, GY + r * CELL + CELL / 2, COLORS[state.grid[r][c]] || '#fff');
      const newLevel = Math.floor(state.lines / 10) + 1;
      state.clearing = { rows, t: CLEAR_TIME };
      state.shake = n === 4 ? 0.35 : 0.12;
      state.flashT = 0.25;
      return (n === 4 ? 16 : 8) | (newLevel > state.level ? 32 : 0);
    }
    state.combo = -1;
    spawn();
    return state.over ? 64 : 0;
  }
  function finishClear() {
    const rows = state.clearing.rows;
    state.grid = state.grid.filter((_, r) => !rows.includes(r));
    while (state.grid.length < ROWS) state.grid.unshift(new Array(COLS).fill(0));
    const newLevel = Math.floor(state.lines / 10) + 1;
    const leveled = newLevel > state.level;
    state.level = newLevel;
    state.clearing = null;
    spawn();
    return { leveled };
  }
  function reset() {
    state.grid = emptyGrid();
    state.bag = []; state.queue = []; state.hold = null; state.canHold = true;
    state.score = 0; state.lines = 0; state.level = 1; state.combo = -1; state.b2b = false;
    state.over = false; state.time = 0; state.pieces = 0;
    state.fallT = 0; state.lockT = 0; state.lockResets = 0; state.softDrop = false;
    state.clearing = null; state.particles = []; state.floats = []; state.shake = 0; state.flashT = 0;
    state.lastClear = 0; state.lastClearT = 0;
    drawPiece();
    spawn();
  }
  function step(dt) {
    if (state.shake > 0) state.shake -= dt;
    if (state.flashT > 0) state.flashT -= dt;
    if (state.lastClearT > 0) state.lastClearT -= dt;
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.t += dt;
      if (p.t >= p.life) { state.particles.splice(i, 1); continue; }
      p.vy += 420 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      f.t += dt; f.y -= 34 * dt;
      if (f.t >= f.life) state.floats.splice(i, 1);
    }
    if (state.clearing) {
      state.clearing.t -= dt;
      if (state.clearing.t <= 0) finishClear();
      return;
    }
    if (!state.cur || state.over) return;
    state.time += dt;
    const interval = state.softDrop ? 0.03 : gravityInterval(state.level);
    state.fallT += dt;
    if (grounded()) {
      state.lockT += dt;
      if (state.lockT >= LOCK_DELAY) lockPiece();
      return;
    }
    state.lockT = 0;
    while (state.fallT >= interval) {
      state.fallT -= interval;
      state.cur.y += 1;
      if (state.softDrop) state.score += 1;
      if (grounded()) break;
    }
  }
  reset();
  return { state, reset, movePiece, rotatePiece, hardDrop, holdPiece, ghostDrop, grounded, step, cellsOf, finishClear };
}

function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function toField(e) { return { x: (e.clientX - ox) / scale, y: (e.clientY - oy) / scale }; }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  // --- pre-rendered background: deep gradient, aurora blobs, stars ----------
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = FIELD.w; bgCanvas.height = FIELD.h;
  const bgStars = [];
  (function paintBg() {
    const b = bgCanvas.getContext('2d');
    const g = b.createLinearGradient(0, 0, 0, FIELD.h);
    g.addColorStop(0, '#0a0a18'); g.addColorStop(0.55, '#0d0a1e'); g.addColorStop(1, '#0a0a12');
    b.fillStyle = g; b.fillRect(0, 0, FIELD.w, FIELD.h);
    const blobs = [
      [220, 120, 340, 'rgba(167,139,250,0.16)'], [1080, 90, 300, 'rgba(34,211,238,0.13)'],
      [1100, 620, 360, 'rgba(251,113,133,0.10)'], [140, 640, 300, 'rgba(212,175,105,0.10)'],
      [640, 360, 420, 'rgba(96,165,250,0.07)'],
    ];
    for (const [x, y, r, col] of blobs) {
      const rg = b.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
      b.fillStyle = rg; b.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 110; i++) {
      const x = Math.random() * FIELD.w, y = Math.random() * FIELD.h, r = Math.random() * 1.6 + 0.4;
      bgStars.push({ x, y, r, ph: Math.random() * TAU, sp: 0.4 + Math.random() * 1.2 });
      b.fillStyle = 'rgba(255,255,255,0.5)'; b.beginPath(); b.arc(x, y, r, 0, TAU); b.fill();
    }
  })();
  // --- block sprites: glossy jewel tile per colour ---------------------------
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
    const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
    const b = Math.min(255, Math.round((n & 255) * f));
    return `rgb(${r},${g},${b})`;
  }
  const sprites = {};
  for (const key of Object.keys(COLORS)) {
    const c = document.createElement('canvas');
    c.width = CELL; c.height = CELL;
    const b = c.getContext('2d');
    const col = COLORS[key];
    const g = b.createLinearGradient(0, 0, 0, CELL);
    g.addColorStop(0, shade(col, 1.45)); g.addColorStop(0.45, col); g.addColorStop(1, shade(col, 0.55));
    b.fillStyle = g;
    b.beginPath(); b.roundRect(1.5, 1.5, CELL - 3, CELL - 3, 7); b.fill();
    b.fillStyle = 'rgba(255,255,255,0.35)';
    b.beginPath(); b.roundRect(5, 4, CELL - 10, 9, 4); b.fill();
    b.strokeStyle = 'rgba(255,255,255,0.5)'; b.lineWidth = 1;
    b.beginPath(); b.roundRect(1.5, 1.5, CELL - 3, CELL - 3, 7); b.stroke();
    sprites[key] = c;
  }
  function drawBlock(key, px, py, alpha = 1) {
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprites[key], px, py);
    ctx.globalAlpha = 1;
  }
  function drawMini(key, cx, cy, size) {
    const m = ROTATIONS[key][0];
    const n = m.length;
    let minR = n, maxR = -1, minC = n, maxC = -1;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) { minR = Math.min(minR, r); maxR = Math.max(maxR, r); minC = Math.min(minC, c); maxC = Math.max(maxC, c); }
    const w = (maxC - minC + 1) * size, h = (maxR - minR + 1) * size;
    const x0 = cx - w / 2, y0 = cy - h / 2;
    for (let r = minR; r <= maxR; r++) for (let c = minC; c <= maxC; c++) {
      if (!m[r][c]) continue;
      const px = x0 + (c - minC) * size, py = y0 + (r - minR) * size;
      ctx.save();
      ctx.translate(px + size / 2, py + size / 2); ctx.scale(size / CELL, size / CELL); ctx.translate(-CELL / 2, -CELL / 2);
      ctx.drawImage(sprites[key], 0, 0);
      ctx.restore();
    }
  }
  function panelBox(x, y, w, h, title) {
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    rr(x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(212,175,105,0.35)'; ctx.lineWidth = 1.5;
    rr(x, y, w, h, 14); ctx.stroke();
    if (title) {
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#d4af37'; ctx.font = `800 13px ${FONT}`;
      ctx.fillText(title, x + 16, y + 24);
    }
  }
  function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`; }
  // on-screen buttons (field coords), also used for hit-testing
  const BTNS = [
    { id: 'left', label: '◀', x: 60, y: 612, w: 62, h: 48 },
    { id: 'right', label: '▶', x: 128, y: 612, w: 62, h: 48 },
    { id: 'rotate', label: '⟳', x: 196, y: 612, w: 62, h: 48 },
    { id: 'down', label: '▼', x: 264, y: 612, w: 62, h: 48 },
    { id: 'drop', label: '⤓', x: 332, y: 612, w: 62, h: 48 },
    { id: 'hold', label: 'HOLD', x: 400, y: 612, w: 62, h: 48 },
  ];
  const TOP_BTNS = [
    { id: 'mute', label: '♪', x: 1148, y: 12, w: 52, h: 34 },
    { id: 'pause', label: '❚❚', x: 1208, y: 12, w: 52, h: 34 },
  ];
  function hitBtn(list, p) { return list.find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) || null; }
  function draw(state, screen, best, muted, now, world) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    const shx = state.shake > 0 ? (Math.random() - 0.5) * 7 : 0;
    const shy = state.shake > 0 ? (Math.random() - 0.5) * 5 : 0;
    ctx.translate(ox + shx, oy + shy); ctx.scale(scale, scale);
    ctx.drawImage(bgCanvas, 0, 0);
    // twinkling stars
    for (const s of bgStars) {
      ctx.globalAlpha = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(now / 1000 * s.sp + s.ph));
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // ---- top bar ----
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f5d67a'; ctx.font = `800 30px ${FONT}`;
    ctx.shadowColor = '#d4af37'; ctx.shadowBlur = 14;
    ctx.fillText('LUMINA BLOCKS', 60, 42); ctx.shadowBlur = 0;
    ctx.fillStyle = '#b9b3a4'; ctx.font = `600 15px ${FONT}`;
    ctx.fillText('Stack the glow. Clear the lines.', 60, 64 - 22 + 40);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f4efe4'; ctx.font = `800 26px ${FONT}`;
    ctx.fillText(`SCORE ${state.score.toLocaleString()}`, 1136, 40);
    ctx.fillStyle = '#b9b3a4'; ctx.font = `600 15px ${FONT}`;
    ctx.fillText(`BEST ${Math.max(best, state.score).toLocaleString()}`, 1136, 62);
    for (const b of TOP_BTNS) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)'; rr(b.x, b.y, b.w, b.h, 9); ctx.fill();
      ctx.strokeStyle = 'rgba(212,175,105,0.4)'; ctx.lineWidth = 1; rr(b.x, b.y, b.w, b.h, 9); ctx.stroke();
      ctx.fillStyle = b.id === 'mute' && muted ? '#fb7185' : '#f4efe4';
      ctx.font = `800 ${b.id === 'mute' ? 18 : 13}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(b.id === 'mute' ? (muted ? '✕' : '♪') : '❚❚', b.x + b.w / 2, b.y + b.h / 2 + 1);
      ctx.textBaseline = 'alphabetic';
    }
    // ---- board ----
    ctx.save();
    ctx.shadowColor = 'rgba(167,139,250,0.55)'; ctx.shadowBlur = 26;
    ctx.fillStyle = '#0d0a1e'; rr(GX - 12, GY - 12, BOARD_W + 24, BOARD_H + 24, 16); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(212,175,105,0.55)'; ctx.lineWidth = 2;
    rr(GX - 12, GY - 12, BOARD_W + 24, BOARD_H + 24, 16); ctx.stroke();
    ctx.save();
    rr(GX, GY, BOARD_W, BOARD_H, 6); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let c = 1; c < COLS; c++) ctx.fillRect(GX + c * CELL - 0.5, GY, 1, BOARD_H);
    for (let r = 1; r < ROWS; r++) ctx.fillRect(GX, GY + r * CELL - 0.5, BOARD_W, 1);
    // locked blocks
    const clearingRows = state.clearing ? new Set(state.clearing.rows) : null;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const v = state.grid[r][c];
      if (!v) continue;
      if (clearingRows && clearingRows.has(r)) {
        const f = state.clearing.t / CLEAR_TIME;
        ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(f * Math.PI * 3));
        ctx.drawImage(sprites[v], GX + c * CELL, GY + r * CELL);
        ctx.globalAlpha = 1;
      } else {
        drawBlock(v, GX + c * CELL, GY + r * CELL);
      }
    }
    // ghost piece
    if (state.cur && screen === 'play' && !state.clearing && world) {
      const d = world.ghostDrop();
      ctx.globalAlpha = 0.22;
      for (const cell of world.cellsOf(state.cur)) {
        const gy = cell.y + d;
        if (gy >= 0) ctx.drawImage(sprites[state.cur.key], GX + cell.x * CELL, GY + gy * CELL);
      }
      ctx.globalAlpha = 1;
      // active piece with glow
      ctx.shadowColor = COLORS[state.cur.key]; ctx.shadowBlur = 16;
      for (const cell of world.cellsOf(state.cur)) {
        if (cell.y >= 0) ctx.drawImage(sprites[state.cur.key], GX + cell.x * CELL, GY + cell.y * CELL);
      }
      ctx.shadowBlur = 0;
    }
    // particles
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - p.t / p.life * 0.5), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // floating score text
    for (const f of state.floats) {
      ctx.globalAlpha = Math.max(0, 1 - f.t / f.life);
      ctx.textAlign = 'center';
      ctx.fillStyle = f.big ? '#f5d67a' : '#3dff9e';
      ctx.font = `800 ${f.big ? 40 : 28}px ${FONT}`;
      ctx.shadowColor = f.big ? '#d4af37' : '#3dff9e'; ctx.shadowBlur = 14;
      ctx.fillText(f.text, f.x, f.y);
      ctx.shadowBlur = 0;
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    if (state.flashT > 0) {
      ctx.fillStyle = `rgba(255,255,255,${0.10 * (state.flashT / 0.25)})`;
      rr(GX, GY, BOARD_W, BOARD_H, 6); ctx.fill();
    }
    // ---- left panel ----
    panelBox(60, 96, 372, 150, 'LEVEL');
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f4efe4'; ctx.font = `800 44px ${FONT}`;
    ctx.fillText(`Lv ${state.level}`, 76, 168);
    ctx.fillStyle = '#b9b3a4'; ctx.font = `600 16px ${FONT}`;
    ctx.fillText(`${state.lines} lines  •  ${fmtTime(state.time)}`, 76, 200);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; rr(76, 214, 340, 10, 5); ctx.fill();
    ctx.fillStyle = '#d4af37'; rr(76, 214, 340 * ((state.lines % 10) / 10), 10, 5); ctx.fill();
    ctx.fillStyle = '#8b8578'; ctx.font = `600 13px ${FONT}`;
    ctx.fillText(`${state.lines % 10} / 10 lines to next level`, 76, 240 - 2);
    panelBox(60, 262, 372, 130, 'COMBO');
    if (state.combo >= 1) {
      ctx.fillStyle = '#fb923c'; ctx.font = `800 34px ${FONT}`;
      ctx.shadowColor = '#fb923c'; ctx.shadowBlur = 12;
      ctx.fillText(`COMBO ×${state.combo + 1}`, 76, 322); ctx.shadowBlur = 0;
    } else {
      ctx.fillStyle = '#8b8578'; ctx.font = `600 20px ${FONT}`;
      ctx.fillText('Clear lines back-to-back', 76, 318);
      ctx.fillText('to build a combo.', 76, 344);
    }
    if (state.b2b) {
      ctx.fillStyle = '#22d3ee'; ctx.font = `800 16px ${FONT}`;
      ctx.fillText('◆ BACK-TO-BACK TETRIS READY ×1.5', 76, 376);
    }
    if (state.lastClearT > 0) {
      ctx.globalAlpha = Math.min(1, state.lastClearT);
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffd23f'; ctx.font = `800 26px ${FONT}`;
      ctx.fillText(`+${state.lastClear.toLocaleString()}`, GX + BOARD_W / 2, GY - 22);
      ctx.globalAlpha = 1;
    }
    panelBox(60, 408, 372, 186, 'HOW TO PLAY');
    ctx.fillStyle = '#b9b3a4'; ctx.font = `600 15.5px ${FONT}`;
    const hints = [
      '← → move    ↑ / X rotate    Z rotate back',
      '↓ soft drop    Space hard drop',
      'C / Shift hold piece    P pause    M mute',
      'Clear 4 lines at once = TETRIS (800 × level)',
      'Chain clears for combos. 10 lines = level up.',
    ];
    hints.forEach((h, i) => ctx.fillText(h, 76, 452 + i * 26));
    // on-screen buttons
    for (const b of BTNS) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)'; rr(b.x, b.y, b.w, b.h, 10); ctx.fill();
      ctx.strokeStyle = 'rgba(212,175,105,0.4)'; ctx.lineWidth = 1; rr(b.x, b.y, b.w, b.h, 10); ctx.stroke();
      ctx.fillStyle = '#f4efe4'; ctx.font = `800 ${b.id === 'hold' ? 13 : 20}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
      ctx.textBaseline = 'alphabetic';
    }
    // ---- right panel ----
    panelBox(820, 96, 400, 300, 'NEXT');
    state.queue.slice(0, 3).forEach((key, i) => {
      const cy = 96 + 62 + i * 78;
      ctx.fillStyle = i === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.02)';
      rr(836, cy - 30, 368, 62, 10); ctx.fill();
      drawMini(key, 1020, cy + 2, i === 0 ? 22 : 18);
    });
    panelBox(820, 412, 400, 150, 'HOLD');
    if (state.hold) {
      drawMini(state.hold, 1020, 497, 24);
      if (!state.canHold) { ctx.fillStyle = '#8b8578'; ctx.font = `600 14px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('used — hold again after lock', 1020, 546); }
    } else {
      ctx.fillStyle = '#8b8578'; ctx.font = `600 18px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillText('Press C to hold a piece', 1020, 494);
    }
    panelBox(820, 578, 400, 82, null);
    ctx.fillStyle = '#b9b3a4'; ctx.font = `600 16px ${FONT}`; ctx.textAlign = 'left';
    ctx.fillText(`PIECES ${state.pieces}`, 836, 612);
    ctx.textAlign = 'right';
    ctx.fillText(`SPEED ${(gravityInterval(state.level) * 1000).toFixed(0)} ms / row`, 1204, 612);
    ctx.fillStyle = '#8b8578'; ctx.font = `600 13px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText('P pause  •  M sound  •  R restart', FIELD.w / 2, 700);
    if (screen === 'title') drawTitle(state, best);
    if (screen === 'paused') drawPanel('PAUSED', 'Press P to resume  •  R restarts');
    if (screen === 'over') drawOver(state, best);
    ctx.restore();
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(8,6,16,0.78)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#14101f'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#d4af37'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(860, 470); ctx.textAlign = 'center';
    ctx.fillStyle = '#f5d67a'; ctx.font = `800 66px ${FONT}`;
    ctx.shadowColor = '#d4af37'; ctx.shadowBlur = 24;
    ctx.fillText('LUMINA BLOCKS', FIELD.w / 2, p.y + 100); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f4efe4'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText('Seven glowing tetrominoes. One deep well.', FIELD.w / 2, p.y + 150);
    ctx.fillStyle = '#b9b3a4'; ctx.font = `600 20px ${FONT}`;
    ctx.fillText('Move, rotate and drop the blocks to clear lines.', FIELD.w / 2, p.y + 186);
    ctx.fillText('Four lines at once is a TETRIS — chain them for combos.', FIELD.w / 2, p.y + 216);
    ctx.fillText('← → move  •  ↑ / X rotate  •  Space hard drop  •  C hold', FIELD.w / 2, p.y + 268);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`;
    ctx.fillText('PRESS ENTER TO PLAY', FIELD.w / 2, p.y + 330);
    if (best > 0) { ctx.fillStyle = '#b9b3a4'; ctx.font = `600 19px ${FONT}`; ctx.fillText(`BEST SCORE ${best.toLocaleString()}`, FIELD.w / 2, p.y + 372); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f4efe4'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#b9b3a4'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(760, 480); ctx.textAlign = 'center';
    ctx.fillStyle = '#fb7185'; ctx.font = `800 58px ${FONT}`; ctx.fillText('GAME OVER', FIELD.w / 2, p.y + 92);
    ctx.fillStyle = '#f4efe4'; ctx.font = `800 38px ${FONT}`; ctx.fillText(`SCORE ${state.score.toLocaleString()}`, FIELD.w / 2, p.y + 160);
    ctx.fillStyle = '#b9b3a4'; ctx.font = `600 22px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score).toLocaleString()}  •  ${state.lines} lines  •  Level ${state.level}`, FIELD.w / 2, p.y + 204);
    ctx.fillText(`${state.pieces} pieces  •  ${fmtTime(state.time)}`, FIELD.w / 2, p.y + 238);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS ENTER TO PLAY AGAIN', FIELD.w / 2, p.y + 300);
    ctx.fillStyle = '#b9b3a4'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: save the I piece in Hold for the Tetris.', FIELD.w / 2, p.y + 344);
  }
  return { draw, toField, hitBtn, BTNS, TOP_BTNS };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  if (name === 'end') {
    st.grid = Array.from({ length: ROWS }, (_, r) => new Array(COLS).fill(r >= 14 ? (r % 2 ? 'T' : 'S') : 0));
    st.grid[19] = ['I', 'I', 'I', 'I', 'I', 'I', 'I', 'I', 'I', 'I'];
    st.score = 42800; st.lines = 86; st.level = 9; st.pieces = 214; st.time = 312; st.over = true; st.cur = null;
    return { screen: SCREEN_OVER, best: 42800 };
  }
  st.grid[19] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L', 'I', 'O', 'T'];
  st.grid[18] = ['T', 'S', 'Z', 'J', 'L', 'I', 'O', 'T', 'S', 'Z'];
  st.grid[17] = ['J', 'L', 'I', 'O', 0, 0, 'T', 'S', 'Z', 'J'];
  st.score = 12400; st.lines = 42; st.level = 5; st.pieces = 96; st.time = 187; st.combo = 2; st.b2b = true;
  return { screen: SCREEN_PLAY, best: 21400 };
}
// --- boot / loop ------------------------------------------------------------
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();
function readBest() { try { return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0; } catch { return 0; } }
function saveBest(v) { try { window.localStorage.setItem(BEST_KEY, String(v)); } catch {} }
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, lines: world.state.lines, level: world.state.level, pieces: world.state.pieces, over: world.state.over, clearing: !!world.state.clearing, queue: world.state.queue.slice(0, 3), hold: world.state.hold, muted: audio.muted });
window.__world = world;
if (shot) {
  const scene = stageShot(shot, world);
  window.__screen = scene.screen;
  let painted = 0;
  (function paint() { renderer.draw(world.state, scene.screen, scene.best, audio.muted, performance.now(), world); if (++painted < 2) requestAnimationFrame(paint); else window.__shotReady = true; })();
} else {
  let screen = SCREEN_TITLE, best = readBest(), acc = 0, last = performance.now();
  window.__screen = screen;
  const announce = (m) => { status.textContent = m; };
  const held = { left: 0, right: 0, down: false };
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Lumina Blocks. Clear the lines.'); }
  function saveIfBest() { if (world.state.score > best) { best = world.state.score; saveBest(best); } }
  function handleEvents(ev) {
    if (ev & 1) audio.play('move');
    if (ev & 2) audio.play('rotate');
    if (ev & 4) audio.play('lock');
    if (ev & 8) audio.play('clear1');
    if (ev & 16) audio.playTetris();
    if (ev & 32) audio.play('level');
    if (ev & 128) audio.play('hold');
    if (ev & 64) { screen = SCREEN_OVER; window.__screen = screen; audio.play('over'); saveIfBest(); announce(`Game over. Score ${world.state.score}.`); }
  }
  function doRotate(dir) { if (screen === SCREEN_PLAY) handleEvents(world.rotatePiece(dir)); }
  function doMove(dx) { if (screen === SCREEN_PLAY) handleEvents(world.movePiece(dx)); }
  function doDrop() { if (screen === SCREEN_PLAY) handleEvents(world.hardDrop()); }
  function doHold() { if (screen === SCREEN_PLAY) handleEvents(world.holdPiece()); }
  function togglePause() {
    if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); }
    else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; announce('Playing.'); }
  }
  function toggleMute() { const m = audio.toggleMute(); announce(m ? 'Sound off.' : 'Sound on.'); }
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    audio.unlock();
    if (e.code === 'KeyM') { toggleMute(); return; }
    if (e.code === 'KeyR' && screen !== SCREEN_TITLE) { startGame(); return; }
    if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); return; }
    if (screen === SCREEN_TITLE) { if (e.code === 'Enter' || e.code === 'Space') startGame(); return; }
    if (screen === SCREEN_OVER) { if (e.code === 'Enter' || e.code === 'Space') startGame(); return; }
    if (screen !== SCREEN_PLAY) return;
    if (e.repeat) return;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') { held.left = performance.now(); doMove(-1); }
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') { held.right = performance.now(); doMove(1); }
    else if (e.code === 'ArrowUp' || e.code === 'KeyX') doRotate(1);
    else if (e.code === 'KeyZ') doRotate(-1);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') { held.down = true; world.state.softDrop = true; }
    else if (e.code === 'Space') doDrop();
    else if (e.code === 'KeyC' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') doHold();
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') held.left = 0;
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') held.right = 0;
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') { held.down = false; world.state.softDrop = false; }
  });
  // pointer: on-screen buttons + tap to start
  let heldBtn = null, heldBtnT = 0;
  function btnAction(id) {
    if (id === 'left') doMove(-1);
    else if (id === 'right') doMove(1);
    else if (id === 'rotate') doRotate(1);
    else if (id === 'drop') doDrop();
    else if (id === 'hold') doHold();
    else if (id === 'down') { world.state.softDrop = true; }
  }
  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    const p = renderer.toField(e);
    const tb = renderer.hitBtn(renderer.TOP_BTNS, p);
    if (tb) { if (tb.id === 'mute') toggleMute(); else togglePause(); return; }
    if (screen === SCREEN_TITLE) { startGame(); return; }
    if (screen === SCREEN_OVER) { startGame(); return; }
    if (screen === SCREEN_PAUSED) { togglePause(); return; }
    const b = renderer.hitBtn(renderer.BTNS, p);
    if (b) { heldBtn = b.id; heldBtnT = performance.now(); btnAction(b.id); }
  });
  canvas.addEventListener('pointerup', () => {
    if (heldBtn === 'down') world.state.softDrop = false;
    heldBtn = null;
  });
  canvas.addEventListener('pointercancel', () => {
    if (heldBtn === 'down') world.state.softDrop = false;
    heldBtn = null;
  });
  function frame(now) {
    requestAnimationFrame(frame);
    acc += Math.min((now - last) / 1000, 0.25); last = now;
    // key/button auto-repeat (DAS)
    if (screen === SCREEN_PLAY) {
      for (const [dir, t] of [['left', held.left], ['right', held.right]]) {
        if (t && now - t > 150) {
          if (!frame[`_${dir}Last`] || now - frame[`_${dir}Last`] >= 50) { doMove(dir === 'left' ? -1 : 1); frame[`_${dir}Last`] = now; }
        } else frame[`_${dir}Last`] = 0;
      }
      if (heldBtn === 'left' || heldBtn === 'right') {
        if (now - heldBtnT > 150 && (!frame._btnLast || now - frame._btnLast >= 50)) { doMove(heldBtn === 'left' ? -1 : 1); frame._btnLast = now; }
      } else frame._btnLast = 0;
      while (acc >= STEP) { world.step(STEP); acc -= STEP; }
      if (world.state.over && screen === SCREEN_PLAY) { screen = SCREEN_OVER; window.__screen = screen; audio.play('over'); saveIfBest(); announce(`Game over. Score ${world.state.score}.`); }
    } else acc = 0;
    renderer.draw(world.state, screen, best, audio.muted, now, world);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Lumina Blocks. Press Enter to play.');
  requestAnimationFrame(frame);
}
