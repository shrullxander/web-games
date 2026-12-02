// MINEFIELD — classic Minesweeper. 9x9, 10 mines. Left click reveals
// (empty cells flood-fill), right click toggles a flag. The first click
// is always safe: mines are placed after it, away from its neighbourhood.
// Clear every safe cell to win; hit a mine and the field blows. One file,
// no libraries, no network. ?seed=N fixes the mine dice.
// ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const BEST_KEY = 'minefield.best-time';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const N = 9, MINES = 10, CELL = 52, GAP = 4;
const GRID_W = N * CELL + (N - 1) * GAP;
const GX = (FIELD.w - GRID_W) / 2, GY = 132;
const NUM_COLORS = ['', '#4da3ff', '#3dff9e', '#ff5d5d', '#b678ff', '#ff9f1c', '#00e5ff', '#ff8ef5', '#c9c9c9'];
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  reveal: { type: 'sine', from: 420, to: 560, gain: 0.05, time: 0.07 },
  flag: { type: 'square', from: 700, to: 700, gain: 0.05, time: 0.06 },
  boom: { type: 'sawtooth', from: 160, to: 40, gain: 0.14, time: 0.7 },
  win: { type: 'triangle', from: 523, to: 1568, gain: 0.09, time: 0.5 },
};
function createAudio() {
  let ctx = null;
  function unlock() { if (ctx) return; try { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); } catch { ctx = null; } }
  function play(name) {
    const sh = SHAPES[name]; if (!sh || !ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = sh.type; o.frequency.setValueAtTime(sh.from, now);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, sh.to), now + sh.time);
    g.gain.setValueAtTime(sh.gain, now); g.gain.exponentialRampToValueAtTime(0.0001, now + sh.time);
    o.connect(g).connect(ctx.destination); o.start(now); o.stop(now + sh.time + 0.02);
  }
  return { unlock, play };
}
function cellXY(r, c) { return { x: GX + c * (CELL + GAP), y: GY + r * (CELL + GAP) }; }
function hitCell(fx, fy) {
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const p = cellXY(r, c);
    if (fx >= p.x && fx <= p.x + CELL && fy >= p.y && fy <= p.y + CELL) return r * N + c;
  }
  return -1;
}
function neighbours(i) {
  const r = Math.floor(i / N), c = i % N, out = [];
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dr && !dc) continue;
    const nr = r + dr, nc = c + dc;
    if (nr >= 0 && nr < N && nc >= 0 && nc < N) out.push(nr * N + nc);
  }
  return out;
}
function createWorld(random) {
  const state = {
    cells: [], // {mine, revealed, flagged, adj}
    placed: false, started: false, time: 0, flags: 0, revealed: 0,
    over: false, won: false, boomCell: -1, cursor: 40, shake: 0,
  };
  function reset() {
    state.cells = [];
    for (let i = 0; i < N * N; i++) state.cells.push({ mine: false, revealed: false, flagged: false, adj: 0 });
    state.placed = false; state.started = false; state.time = 0; state.flags = 0;
    state.revealed = 0; state.over = false; state.won = false; state.boomCell = -1; state.cursor = 40; state.shake = 0;
  }
  function placeMines(safe) {
    const forbidden = new Set([safe, ...neighbours(safe)]);
    const pool = [];
    for (let i = 0; i < N * N; i++) if (!forbidden.has(i)) pool.push(i);
    for (let k = 0; k < MINES; k++) {
      const j = Math.floor(random() * pool.length);
      state.cells[pool.splice(j, 1)[0]].mine = true;
    }
    for (let i = 0; i < N * N; i++) {
      state.cells[i].adj = neighbours(i).filter((j) => state.cells[j].mine).length;
    }
    state.placed = true;
  }
  // events: 1 reveal, 2 flag, 4 boom, 8 win
  function reveal(i) {
    if (state.over || state.won) return 0;
    const cell = state.cells[i];
    if (cell.revealed || cell.flagged) return 0;
    if (!state.placed) placeMines(i);
    if (!state.started) state.started = true;
    if (cell.mine) {
      cell.revealed = true; state.over = true; state.boomCell = i; state.shake = 0.5;
      for (const c of state.cells) if (c.mine) c.revealed = true;
      return 4;
    }
    // flood-fill empty cells
    const stack = [i];
    while (stack.length) {
      const j = stack.pop(), cj = state.cells[j];
      if (cj.revealed || cj.flagged) continue;
      cj.revealed = true; state.revealed++;
      if (cj.adj === 0) for (const nb of neighbours(j)) if (!state.cells[nb].revealed) stack.push(nb);
    }
    if (state.revealed === N * N - MINES) {
      state.won = true;
      for (const c of state.cells) if (c.mine && !c.flagged) { c.flagged = true; state.flags++; }
      return 1 | 8;
    }
    return 1;
  }
  function toggleFlag(i) {
    if (state.over || state.won) return 0;
    const cell = state.cells[i];
    if (cell.revealed) return 0;
    cell.flagged = !cell.flagged;
    state.flags += cell.flagged ? 1 : -1;
    if (!state.started) state.started = true;
    return 2;
  }
  function step(dt) {
    if (state.started && !state.over && !state.won) state.time += dt;
    if (state.shake > 0) state.shake -= dt;
  }
  reset();
  return { state, reset, reveal, toggleFlag, step };
}
function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function toField(clientX, clientY) { const r = canvas.getBoundingClientRect(); return { x: (clientX - r.left - ox) / scale, y: (clientY - r.top - oy) / scale }; }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; }
  function drawMine(cx, cy, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let a = 0; a < 8; a++) {
      const an = (a / 8) * TAU;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * (r + 2), cy + Math.sin(an) * (r + 2));
      ctx.lineTo(cx + Math.cos(an) * (r + 8), cy + Math.sin(an) * (r + 8)); ctx.stroke();
    }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx - r * 0.3, cy - r * 0.3, r * 0.28, 0, TAU); ctx.fill();
  }
  function draw(state, screen, best) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    const bg = ctx.createLinearGradient(0, 0, 0, ch);
    bg.addColorStop(0, '#0d1a12'); bg.addColorStop(1, '#12261a');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, cw, ch);
    const shx = state.shake > 0 ? (Math.random() - 0.5) * 10 : 0;
    ctx.translate(ox + shx, oy); ctx.scale(scale, scale);
    // HUD
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#e8fff1'; ctx.font = `800 32px ${FONT}`;
    ctx.fillText('💣 MINEFIELD', 24, 46);
    ctx.font = `600 20px ${FONT}`; ctx.fillStyle = '#8fb89a';
    ctx.fillText('Clear every safe cell. The first click is always safe.', 24, 76);
    ctx.textAlign = 'right'; ctx.fillStyle = '#e8fff1'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText(`🚩 ${Math.max(0, MINES - state.flags)}`, FIELD.w - 24, 44);
    ctx.font = `600 20px ${FONT}`; ctx.fillStyle = '#8fb89a';
    ctx.fillText(`TIME ${fmtTime(state.time)}   ${best > 0 ? `BEST ${fmtTime(best)}` : 'BEST —'}`, FIELD.w - 24, 74);
    ctx.fillText('Left click reveal   Right click flag   R new game', FIELD.w - 24, 104);
    // board frame
    ctx.fillStyle = '#1e3a28'; rr(GX - 10, GY - 10, GRID_W + 20, GRID_W + 20, 14); ctx.fill();
    for (let i = 0; i < N * N; i++) {
      const r = Math.floor(i / N), c = i % N, p = cellXY(r, c), cell = state.cells[i];
      const cx = p.x + CELL / 2, cy = p.y + CELL / 2;
      if (cell.revealed) {
        const isBoom = i === state.boomCell;
        ctx.fillStyle = isBoom ? '#7a1f1f' : '#0d1a12';
        rr(p.x, p.y, CELL, CELL, 6); ctx.fill();
        if (cell.mine) {
          drawMine(cx, cy, 13, isBoom ? '#ff5d5d' : '#c9c9c9');
          if (isBoom) { ctx.strokeStyle = '#ff5d5d'; ctx.lineWidth = 3; rr(p.x, p.y, CELL, CELL, 6); ctx.stroke(); }
        } else if (cell.adj > 0) {
          ctx.fillStyle = NUM_COLORS[cell.adj];
          ctx.font = `800 28px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(cell.adj), cx, cy + 1);
        }
      } else {
        const g = ctx.createLinearGradient(p.x, p.y, p.x, p.y + CELL);
        g.addColorStop(0, '#3d7a4d'); g.addColorStop(1, '#2a5c38');
        ctx.fillStyle = g; rr(p.x, p.y, CELL, CELL, 6); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 2; rr(p.x, p.y, CELL, CELL, 6); ctx.stroke();
        if (cell.flagged) {
          ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(cx - 6, cy + 10); ctx.lineTo(cx - 6, cy - 12); ctx.stroke();
          ctx.fillStyle = '#ff5d5d';
          ctx.beginPath(); ctx.moveTo(cx - 6, cy - 12); ctx.lineTo(cx + 10, cy - 7); ctx.lineTo(cx - 6, cy - 2); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(cx - 6, cy + 12, 3, 0, TAU); ctx.fill();
        } else if (cell.mine && state.over) {
          // revealed-by-loss mines are drawn in the revealed branch; this is unreachable
        }
      }
      if (screen === 'play' && i === state.cursor) {
        ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; rr(p.x - 2, p.y - 2, CELL + 4, CELL + 4, 8); ctx.stroke();
      }
    }
    ctx.textAlign = 'center'; ctx.fillStyle = '#8fb89a'; ctx.font = `600 19px ${FONT}`;
    ctx.fillText(state.placed ? `${state.revealed} of ${N * N - MINES} safe cells cleared` : 'Click anywhere — the first click is always safe', FIELD.w / 2, GY + GRID_W + 34);
    if (screen === 'title') drawTitle(state, best);
    if (screen === 'paused') drawPanel('PAUSED', 'Press P to resume');
    if (screen === 'win') drawWin(state, best);
    if (screen === 'over') drawOver(state, best);
    ctx.restore();
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(4,12,7,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#12261a'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#3d7a4d'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(820, 440); ctx.textAlign = 'center';
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 64px ${FONT}`; ctx.shadowColor = '#3dff9e'; ctx.shadowBlur = 22;
    ctx.fillText('💣 MINEFIELD', FIELD.w / 2, p.y + 96); ctx.shadowBlur = 0;
    ctx.fillStyle = '#e8fff1'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('9 × 9 grid, 10 mines hidden. Clear every safe cell.', FIELD.w / 2, p.y + 152);
    ctx.fillStyle = '#8fb89a'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Left click reveals — empty cells flood open. Numbers count nearby mines.', FIELD.w / 2, p.y + 190);
    ctx.fillText('Right click plants a flag. The first click is always safe.', FIELD.w / 2, p.y + 222);
    ctx.fillText('Arrows + Enter reveal, F flags  •  R starts a new game', FIELD.w / 2, p.y + 272);
    ctx.fillStyle = '#ffd23f'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('CLICK OR PRESS ENTER TO PLAY', FIELD.w / 2, p.y + 330);
    if (best > 0) { ctx.fillStyle = '#8fb89a'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST TIME ${fmtTime(best)}`, FIELD.w / 2, p.y + 372); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#e8fff1'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#8fb89a'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawWin(state, best) {
    const p = panel(720, 460); ctx.textAlign = 'center';
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 60px ${FONT}`; ctx.fillText('FIELD CLEARED!', FIELD.w / 2, p.y + 92);
    ctx.fillStyle = '#e8fff1'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`TIME ${fmtTime(state.time)}`, FIELD.w / 2, p.y + 162);
    ctx.fillStyle = '#8fb89a'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`All ${N * N - MINES} safe cells revealed  •  ${state.flags} flags placed`, FIELD.w / 2, p.y + 208);
    ctx.fillText(best > 0 ? `Best time ${fmtTime(best)}` : 'First clear — best time saved!', FIELD.w / 2, p.y + 244);
    ctx.fillStyle = '#ffd23f'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS R FOR A NEW FIELD', FIELD.w / 2, p.y + 312);
  }
  function drawOver(state, best) {
    const p = panel(720, 460); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5d5d'; ctx.font = `800 60px ${FONT}`; ctx.fillText('BOOM!', FIELD.w / 2, p.y + 92);
    ctx.fillStyle = '#e8fff1'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`${state.revealed} of ${N * N - MINES} cleared`, FIELD.w / 2, p.y + 162);
    ctx.fillStyle = '#8fb89a'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`You hit a mine after ${fmtTime(state.time)}`, FIELD.w / 2, p.y + 208);
    ctx.fillStyle = '#ffd23f'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS R TO TRY AGAIN', FIELD.w / 2, p.y + 272);
    ctx.fillStyle = '#8fb89a'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: a 1 next to a single covered cell means that cell is the mine.', FIELD.w / 2, p.y + 310);
  }
  return { draw, toField };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_WIN = 'win', SCREEN_OVER = 'over';
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  if (name === 'end') {
    // stage a cleared field: all safe cells revealed, mines flagged
    world.reveal(40); // places mines safely away from the centre
    for (let i = 0; i < N * N; i++) {
      if (st.cells[i].mine) { st.cells[i].flagged = true; }
      else if (!st.cells[i].revealed) { st.cells[i].revealed = true; }
    }
    st.revealed = N * N - MINES; st.flags = MINES; st.won = true; st.started = true; st.time = 96.4;
    return { screen: SCREEN_WIN, best: 88.1 };
  }
  // play: a mid-game board — reveal a safe corner area, flag one covered cell
  world.reveal(0);
  for (let i = 0; i < N * N; i++) {
    if (!st.cells[i].revealed && !st.cells[i].mine) { st.cells[i].flagged = true; st.flags = 1; break; }
  }
  st.time = 23.7;
  return { screen: SCREEN_PLAY, best: 74.2 };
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
function readBest() { try { return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0; } catch { return 0; } }
function saveBest(v) { try { window.localStorage.setItem(BEST_KEY, String(v)); } catch {} }
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.revealed, revealed: world.state.revealed, flags: world.state.flags, time: world.state.time, won: world.state.won, over: world.state.over });
window.__world = world;
if (shot) {
  const scene = stageShot(shot, world);
  window.__screen = scene.screen;
  let painted = 0;
  (function paint() { renderer.draw(world.state, scene.screen, scene.best); if (++painted < 2) requestAnimationFrame(paint); else window.__shotReady = true; })();
} else {
  let screen = SCREEN_TITLE, best = readBest(), acc = 0, last = performance.now();
  window.__screen = screen;
  const announce = (m) => { status.textContent = m; };
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Minefield. Click a cell to reveal it.'); }
  function doReveal(i) {
    const ev = world.reveal(i);
    if (ev & 1) audio.play('reveal');
    if (ev & 4) { screen = SCREEN_OVER; window.__screen = screen; audio.play('boom'); announce('Boom! You hit a mine.'); }
    if (ev & 8) {
      screen = SCREEN_WIN; window.__screen = screen; audio.play('win');
      if (best === 0 || world.state.time < best) { best = world.state.time; saveBest(best); }
      announce(`Field cleared in ${world.state.time.toFixed(1)} seconds.`);
    }
  }
  function doFlag(i) { const ev = world.toggleFlag(i); if (ev & 2) audio.play('flag'); }
  function moveCursor(dx, dy) {
    const c = world.state.cursor;
    const col = c % N, row = Math.floor(c / N);
    const nc = Math.max(0, Math.min(N - 1, col + dx)), nr = Math.max(0, Math.min(N - 1, row + dy));
    world.state.cursor = nr * N + nc;
  }
  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    if (e.button !== 0) return;
    const f = renderer.toField(e.clientX, e.clientY);
    if (screen === SCREEN_TITLE || screen === SCREEN_WIN || screen === SCREEN_OVER) { startGame(); return; }
    if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; return; }
    const i = hitCell(f.x, f.y);
    if (i >= 0) { world.state.cursor = i; doReveal(i); }
  });
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    audio.unlock();
    if (screen !== SCREEN_PLAY) return;
    const f = renderer.toField(e.clientX, e.clientY);
    const i = hitCell(f.x, f.y);
    if (i >= 0) { world.state.cursor = i; doFlag(i); }
  });
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    audio.unlock();
    if (e.code === 'KeyR' && screen !== SCREEN_TITLE) { startGame(); return; }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); }
      else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; announce('Playing.'); }
      return;
    }
    if (screen === SCREEN_TITLE || screen === SCREEN_WIN || screen === SCREEN_OVER) {
      if (e.code === 'Enter' || e.code === 'Space') startGame();
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    if (e.code === 'ArrowLeft') moveCursor(-1, 0);
    else if (e.code === 'ArrowRight') moveCursor(1, 0);
    else if (e.code === 'ArrowUp') moveCursor(0, -1);
    else if (e.code === 'ArrowDown') moveCursor(0, 1);
    else if (e.code === 'Enter' || e.code === 'Space') doReveal(world.state.cursor);
    else if (e.code === 'KeyF') doFlag(world.state.cursor);
  });
  function frame(now) {
    requestAnimationFrame(frame);
    acc += Math.min((now - last) / 1000, 0.25); last = now;
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (acc >= STEP) { world.step(STEP); acc -= STEP; }
    } else acc = 0;
    renderer.draw(world.state, screen, best);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Minefield. Click or press Enter to play.');
  requestAnimationFrame(frame);
}
