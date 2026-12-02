// NUMBER MERGE — a 2048 clone. Slide the tiles with arrows, WASD or a
// swipe; equal tiles merge and score the merged value. A new 2 or 4 spawns
// after every valid move. Reach the 2048 tile to win; the board ends when
// it is full and nothing can merge. One file, no libraries, no network.
// ?seed=N fixes the spawns. ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const BEST_KEY = 'number-merge.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const GRID = 4, CELL = 118, GAP = 14;
const GRID_W = GRID * CELL + (GRID - 1) * GAP;
const GX = (FIELD.w - GRID_W) / 2, GY = 138;
const TILE_COLORS = {
  2: ['#eee4da', '#776e65'], 4: ['#ede0c8', '#776e65'], 8: ['#f2b179', '#f9f6f2'],
  16: ['#f59563', '#f9f6f2'], 32: ['#f67c5f', '#f9f6f2'], 64: ['#f65e3b', '#f9f6f2'],
  128: ['#edcf72', '#f9f6f2'], 256: ['#edcc61', '#f9f6f2'], 512: ['#edc850', '#f9f6f2'],
  1024: ['#edc53f', '#f9f6f2'], 2048: ['#edc22e', '#f9f6f2'],
};
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  slide: { type: 'sine', from: 320, to: 420, gain: 0.05, time: 0.07 },
  merge: { type: 'sine', from: 440, to: 880, gain: 0.08, time: 0.14 },
  spawn: { type: 'sine', from: 660, to: 660, gain: 0.04, time: 0.06 },
  win: { type: 'triangle', from: 523, to: 1568, gain: 0.09, time: 0.5 },
  over: { type: 'sawtooth', from: 196, to: 49, gain: 0.1, time: 0.6 },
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
function createWorld(random) {
  const state = {
    grid: [], // 16 values, 0 = empty
    pop: [], // per-cell pop animation 0..1
    score: 0, moves: 0, bestTile: 0, won: false, continued: false, over: false,
    shake: 0, lastGain: 0, lastGainT: 0,
  };
  function spawnTile() {
    const empty = [];
    for (let i = 0; i < 16; i++) if (state.grid[i] === 0) empty.push(i);
    if (!empty.length) return;
    const i = empty[Math.floor(random() * empty.length)];
    state.grid[i] = random() < 0.9 ? 2 : 4;
    state.pop[i] = 0;
  }
  function reset() {
    state.grid = new Array(16).fill(0);
    state.pop = new Array(16).fill(1);
    state.score = 0; state.moves = 0; state.bestTile = 0; state.won = false;
    state.continued = false; state.over = false; state.shake = 0; state.lastGain = 0; state.lastGainT = 0;
    spawnTile(); spawnTile();
  }
  function slideLine(vals) {
    // vals: 4 values in move direction. Returns merged line + gained score.
    const compact = vals.filter((v) => v !== 0);
    const out = []; let gained = 0;
    for (let i = 0; i < compact.length; i++) {
      if (i + 1 < compact.length && compact[i] === compact[i + 1]) {
        const m = compact[i] * 2; out.push(m); gained += m; i++;
      } else out.push(compact[i]);
    }
    while (out.length < 4) out.push(0);
    return { line: out, gained };
  }
  function canMove() {
    for (let i = 0; i < 16; i++) if (state.grid[i] === 0) return true;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const v = state.grid[r * 4 + c];
      if (c < 3 && state.grid[r * 4 + c + 1] === v) return true;
      if (r < 3 && state.grid[(r + 1) * 4 + c] === v) return true;
    }
    return false;
  }
  // events: 1 slide, 2 merge, 4 spawn, 8 win, 16 over
  function move(dir) {
    if (state.won && !state.continued) return 0;
    if (state.over) return 0;
    const before = state.grid.slice();
    let gained = 0;
    for (let line = 0; line < 4; line++) {
      let idx;
      if (dir === 'left') idx = [line * 4, line * 4 + 1, line * 4 + 2, line * 4 + 3];
      else if (dir === 'right') idx = [line * 4 + 3, line * 4 + 2, line * 4 + 1, line * 4];
      else if (dir === 'up') idx = [line, line + 4, line + 8, line + 12];
      else idx = [line + 12, line + 8, line + 4, line];
      const res = slideLine(idx.map((i) => state.grid[i]));
      gained += res.gained;
      idx.forEach((cell, k) => { state.grid[cell] = res.line[k]; });
    }
    let changed = false;
    for (let i = 0; i < 16; i++) if (state.grid[i] !== before[i]) changed = true;
    if (!changed) { state.shake = 0.12; return 0; }
    state.moves++;
    state.score += gained;
    if (gained > 0) { state.lastGain = gained; state.lastGainT = 1.2; }
    state.bestTile = Math.max(state.bestTile, ...state.grid);
    spawnTile();
    let ev = 1 | 4;
    if (gained > 0) ev |= 2;
    if (!state.won && state.bestTile >= 2048) { state.won = true; ev |= 8; }
    if (!canMove()) { state.over = true; ev |= 16; }
    return ev;
  }
  function step(dt) {
    if (state.shake > 0) state.shake -= dt;
    if (state.lastGainT > 0) state.lastGainT -= dt;
    for (let i = 0; i < 16; i++) if (state.pop[i] < 1) state.pop[i] = Math.min(1, state.pop[i] + dt / 0.15);
  }
  reset();
  return { state, reset, move, step, canMove };
}
function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function drawTile(state, r, c, v) {
    const p = cellXY(r, c);
    const pop = state.pop[r * 4 + c];
    const s = 0.6 + 0.4 * pop;
    const w = CELL * s, x = p.x + (CELL - w) / 2, y = p.y + (CELL - w) / 2;
    const [bg, fg] = TILE_COLORS[v] || ['#3c3a33', '#f9f6f2'];
    if (v >= 128) { ctx.shadowColor = '#f2b179'; ctx.shadowBlur = 18; }
    ctx.fillStyle = bg; rr(x, y, w, w, 10); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `800 ${v >= 1024 ? 40 : v >= 128 ? 48 : 56}px ${FONT}`;
    ctx.fillText(String(v), p.x + CELL / 2, p.y + CELL / 2 + 2);
  }
  function draw(state, screen, best) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    const bg = ctx.createLinearGradient(0, 0, 0, ch);
    bg.addColorStop(0, '#1a1712'); bg.addColorStop(1, '#2a2118');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, cw, ch);
    const shx = state.shake > 0 ? (Math.random() - 0.5) * 6 : 0;
    ctx.translate(ox + shx, oy); ctx.scale(scale, scale);
    // HUD
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f9f6f2'; ctx.font = `800 34px ${FONT}`;
    ctx.fillText('NUMBER MERGE', 24, 46);
    ctx.font = `600 20px ${FONT}`; ctx.fillStyle = '#b8a88f';
    ctx.fillText('Slide the tiles — equal numbers merge. Reach 2048!', 24, 76);
    ctx.textAlign = 'right'; ctx.fillStyle = '#f9f6f2'; ctx.font = `800 30px ${FONT}`;
    ctx.fillText(`SCORE ${state.score}`, FIELD.w - 24, 44);
    ctx.font = `600 20px ${FONT}`; ctx.fillStyle = '#b8a88f';
    ctx.fillText(`BEST ${Math.max(best, state.score)}   BEST TILE ${state.bestTile || '—'}`, FIELD.w - 24, 74);
    ctx.fillText('Arrows / WASD / swipe   R restart   P pause', FIELD.w - 24, 104);
    if (state.lastGainT > 0) {
      ctx.globalAlpha = Math.min(1, state.lastGainT);
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffd23f'; ctx.font = `800 30px ${FONT}`;
      ctx.fillText(`+${state.lastGain}`, FIELD.w / 2, 122);
      ctx.globalAlpha = 1;
    }
    // board
    ctx.fillStyle = '#bbada0'; rr(GX - 10, GY - 10, GRID_W + 20, GRID_W + 20, 14); ctx.fill();
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const p = cellXY(r, c);
      ctx.fillStyle = 'rgba(238,228,218,0.35)'; rr(p.x, p.y, CELL, CELL, 10); ctx.fill();
    }
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const v = state.grid[r * 4 + c];
      if (v !== 0) drawTile(state, r, c, v);
    }
    if (screen === 'title') drawTitle(state, best);
    if (screen === 'paused') drawPanel('PAUSED', 'Press P to resume');
    if (screen === 'win') drawWin(state, best);
    if (screen === 'over') drawOver(state, best);
    ctx.restore();
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(10,8,5,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#2a2118'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#edc22e'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(820, 440); ctx.textAlign = 'center';
    ctx.fillStyle = '#edc22e'; ctx.font = `800 64px ${FONT}`; ctx.shadowColor = '#edc22e'; ctx.shadowBlur = 22;
    ctx.fillText('NUMBER MERGE', FIELD.w / 2, p.y + 96); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f9f6f2'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('Slide the tiles. Equal numbers merge into one.', FIELD.w / 2, p.y + 152);
    ctx.fillStyle = '#b8a88f'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('A new 2 or 4 spawns after every move. Merge your way to 2048.', FIELD.w / 2, p.y + 190);
    ctx.fillText('The board ends when it is full and nothing can merge.', FIELD.w / 2, p.y + 222);
    ctx.fillText('Arrow keys / WASD / swipe to slide  •  R restarts  •  P pauses', FIELD.w / 2, p.y + 272);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS ENTER OR SWIPE TO PLAY', FIELD.w / 2, p.y + 330);
    if (best > 0) { ctx.fillStyle = '#b8a88f'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST SCORE ${best}`, FIELD.w / 2, p.y + 372); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f9f6f2'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#b8a88f'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawWin(state, best) {
    const p = panel(720, 460); ctx.textAlign = 'center';
    ctx.fillStyle = '#edc22e'; ctx.font = `800 60px ${FONT}`; ctx.fillText('2048 REACHED!', FIELD.w / 2, p.y + 92);
    ctx.fillStyle = '#f9f6f2'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 162);
    ctx.fillStyle = '#b8a88f'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  ${state.moves} moves  •  Best tile ${state.bestTile}`, FIELD.w / 2, p.y + 208);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('ENTER — KEEP GOING FOR MORE', FIELD.w / 2, p.y + 272);
    ctx.fillStyle = '#b8a88f'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Or press R to start a fresh board.', FIELD.w / 2, p.y + 310);
  }
  function drawOver(state, best) {
    const p = panel(720, 460); ctx.textAlign = 'center';
    ctx.fillStyle = '#f67c5f'; ctx.font = `800 60px ${FONT}`; ctx.fillText('NO MOVES LEFT', FIELD.w / 2, p.y + 92);
    ctx.fillStyle = '#f9f6f2'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 162);
    ctx.fillStyle = '#b8a88f'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  ${state.moves} moves  •  Best tile ${state.bestTile}`, FIELD.w / 2, p.y + 208);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS R TO TRY AGAIN', FIELD.w / 2, p.y + 272);
    ctx.fillStyle = '#b8a88f'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: keep your biggest tile in a corner and build toward it.', FIELD.w / 2, p.y + 310);
  }
  return { draw };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_WIN = 'win', SCREEN_OVER = 'over';
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  if (name === 'end') {
    st.grid = [1024, 1024, 512, 256, 128, 64, 32, 16, 8, 4, 2, 4, 2, 8, 16, 32];
    st.pop = new Array(16).fill(1);
    st.score = 18740; st.moves = 214; st.bestTile = 1024; st.won = true; st.continued = true;
    return { screen: SCREEN_WIN, best: 18740 };
  }
  st.grid = [2, 0, 4, 0, 0, 8, 8, 0, 16, 0, 32, 0, 0, 64, 0, 128];
  st.pop = new Array(16).fill(1); st.pop[5] = 0.4;
  st.score = 1240; st.moves = 37; st.bestTile = 128;
  return { screen: SCREEN_PLAY, best: 5420 };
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, moves: world.state.moves, bestTile: world.state.bestTile, won: world.state.won, over: world.state.over, tiles: world.state.grid.filter((v) => v !== 0).length });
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
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Number Merge. Slide the tiles.'); }
  function saveIfBest() { if (world.state.score > best) { best = world.state.score; saveBest(best); } }
  function doMove(dir) {
    const ev = world.move(dir);
    if (ev & 1) audio.play('slide');
    if (ev & 2) audio.play('merge');
    if (ev & 8) { screen = SCREEN_WIN; window.__screen = screen; audio.play('win'); saveIfBest(); announce(`2048 reached! Score ${world.state.score}.`); }
    else if (ev & 16) { screen = SCREEN_OVER; window.__screen = screen; audio.play('over'); saveIfBest(); announce(`No moves left. Score ${world.state.score}.`); }
  }
  const DIRS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down' };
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
    if (screen === SCREEN_TITLE) { if (e.code === 'Enter' || e.code === 'Space' || DIRS[e.code]) startGame(); return; }
    if (screen === SCREEN_WIN) {
      if (e.code === 'Enter' || e.code === 'Space') { world.state.continued = true; screen = SCREEN_PLAY; window.__screen = screen; announce('Keep going!'); }
      return;
    }
    if (screen === SCREEN_OVER) { if (e.code === 'Enter' || e.code === 'Space') startGame(); return; }
    if (screen === SCREEN_PLAY && DIRS[e.code]) doMove(DIRS[e.code]);
  });
  // swipe + tap to start
  let swipeStart = null;
  canvas.addEventListener('pointerdown', (e) => { audio.unlock(); swipeStart = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!swipeStart) return;
    const dx = e.clientX - swipeStart.x, dy = e.clientY - swipeStart.y;
    swipeStart = null;
    if (screen === SCREEN_TITLE) { startGame(); return; }
    if (screen === SCREEN_WIN) { world.state.continued = true; screen = SCREEN_PLAY; window.__screen = screen; return; }
    if (screen === SCREEN_OVER) { startGame(); return; }
    if (screen !== SCREEN_PLAY) return;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    doMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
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
  announce('Number Merge. Press Enter or swipe to play.');
  requestAnimationFrame(frame);
}
