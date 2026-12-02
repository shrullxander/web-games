// MEMORY MATCH — flip the cards, find the eight pairs. A match stays
// face-up (+100); a mismatch flips back after 0.7s. Win fast, in few
// moves: the best time is saved. One file, no libraries, no network.
// ?seed=N fixes the shuffle. ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const BEST_KEY = 'memory-match.best-time';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const SYMBOLS = ['★', '♥', '♦', '♣', '☾', '☀', '⚡', '❄'];
const SYM_COLORS = ['#ffd23f', '#ff5d7a', '#7fd4ff', '#3dff9e', '#c9b8ff', '#ffb347', '#ffe066', '#a8ecff'];
const GRID = 4, CARD = 118, GAP = 16;
const GRID_W = GRID * CARD + (GRID - 1) * GAP;
const GX = (FIELD.w - GRID_W) / 2, GY = 140;
const FLIP_TIME = 0.18, MISMATCH_TIME = 0.7;
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  flip: { type: 'sine', from: 500, to: 700, gain: 0.06, time: 0.08 },
  match: { type: 'sine', from: 660, to: 1320, gain: 0.08, time: 0.18 },
  miss: { type: 'sawtooth', from: 240, to: 140, gain: 0.07, time: 0.2 },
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
function cardXY(i) { const c = i % GRID, r = Math.floor(i / GRID); return { x: GX + c * (CARD + GAP), y: GY + r * (CARD + GAP) }; }
function hitCard(fx, fy) {
  for (let i = 0; i < 16; i++) { const p = cardXY(i); if (fx >= p.x && fx <= p.x + CARD && fy >= p.y && fy <= p.y + CARD) return i; }
  return -1;
}
function createWorld(random) {
  const state = {
    deck: [], flipped: [], matched: [], flips: [], // flips[i]: 0 face-down .. 1 face-up
    lock: 0, moves: 0, pairs: 0, score: 0, time: 0, started: false,
    won: false, winBonus: 0, cursor: 0, sparkles: [],
  };
  function reset() {
    const syms = [...SYMBOLS, ...SYMBOLS];
    for (let i = syms.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [syms[i], syms[j]] = [syms[j], syms[i]]; }
    state.deck = syms; state.flipped = []; state.matched = []; state.flips = new Array(16).fill(0);
    state.lock = 0; state.moves = 0; state.pairs = 0; state.score = 0; state.time = 0;
    state.started = false; state.won = false; state.winBonus = 0; state.cursor = 0; state.sparkles = [];
  }
  function flipCard(i) {
    if (state.won || state.lock > 0) return 0;
    if (state.matched.includes(i) || state.flipped.includes(i)) return 0;
    if (state.flipped.length >= 2) return 0;
    if (!state.started) state.started = true;
    state.flipped.push(i);
    if (state.flipped.length === 2) {
      state.moves++;
      const [a, b] = state.flipped;
      if (state.deck[a] === state.deck[b]) {
        state.matched.push(a, b); state.pairs++; state.score += 100;
        state.flipped = [];
        for (const k of [a, b]) { const p = cardXY(k); for (let n = 0; n < 10; n++) state.sparkles.push({ x: p.x + CARD / 2, y: p.y + CARD / 2, vx: (random() - 0.5) * 260, vy: (random() - 0.5) * 260 - 60, life: 0.6 + random() * 0.4, max: 1, color: SYM_COLORS[SYMBOLS.indexOf(state.deck[k])], r: 2 + random() * 3 }); }
        if (state.pairs === 8) {
          state.won = true;
          state.winBonus = Math.max(0, 500 - state.moves * 5);
          state.score += state.winBonus;
          return 16; // win
        }
        return 2; // match
      }
      state.lock = MISMATCH_TIME;
      return 8; // mismatch (flip-back happens in step)
    }
    return 1; // single flip
  }
  // events: 1 flip, 2 match, 4 flip-back, 8 mismatch, 16 win
  function step(dt) {
    for (const s of state.sparkles) { s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 200 * dt; s.life -= dt; }
    state.sparkles = state.sparkles.filter((s) => s.life > 0);
    if (state.started && !state.won) state.time += dt;
    if (state.lock > 0) {
      state.lock -= dt;
      if (state.lock <= 0) {
        state.lock = 0;
        state.flipped = [];
        return 4;
      }
      return 0;
    }
    // animate flip progress toward target (1 if face-up, 0 if down)
    for (let i = 0; i < 16; i++) {
      const up = state.matched.includes(i) || state.flipped.includes(i);
      const target = up ? 1 : 0;
      const d = target - state.flips[i];
      if (d !== 0) { const s = Math.sign(d) * dt / FLIP_TIME; state.flips[i] = Math.abs(d) <= Math.abs(s) ? target : state.flips[i] + s; }
    }
    return 0;
  }
  reset();
  return { state, reset, flipCard, step };
}
function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function toField(clientX, clientY) { const r = canvas.getBoundingClientRect(); return { x: (clientX - r.left - ox) / scale, y: (clientY - r.top - oy) / scale }; }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; }
  function drawCard(state, i, screen) {
    const p = cardXY(i);
    const flip = state.flips[i];
    const up = flip >= 0.5;
    const squash = Math.abs(Math.cos(flip * Math.PI));
    const w = Math.max(2, CARD * Math.max(0.08, squash));
    const x = p.x + (CARD - w) / 2;
    const matched = state.matched.includes(i);
    const isCursor = screen === 'play' && state.cursor === i;
    ctx.save();
    if (matched) { ctx.shadowColor = '#3dff9e'; ctx.shadowBlur = 18; }
    if (up) {
      ctx.fillStyle = matched ? '#12351f' : '#241d45';
      rr(x, p.y, w, CARD, 14); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = matched ? '#3dff9e' : '#6b5ce7'; ctx.lineWidth = 3; rr(x, p.y, w, CARD, 14); ctx.stroke();
      if (w > CARD * 0.5) {
        const sym = state.deck[i];
        ctx.fillStyle = SYM_COLORS[SYMBOLS.indexOf(sym)];
        ctx.font = `72px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(sym, p.x + CARD / 2, p.y + CARD / 2 + 4);
      }
    } else {
      const g = ctx.createLinearGradient(x, p.y, x, p.y + CARD);
      g.addColorStop(0, '#6b5ce7'); g.addColorStop(1, '#3d2f8f');
      ctx.fillStyle = g; rr(x, p.y, w, CARD, 14); ctx.fill();
      ctx.strokeStyle = '#8f7ff5'; ctx.lineWidth = 2; rr(x, p.y, w, CARD, 14); ctx.stroke();
      if (w > CARD * 0.5) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = `44px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('?', p.x + CARD / 2, p.y + CARD / 2 + 2);
      }
    }
    ctx.restore();
    if (isCursor) { ctx.save(); ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 4; rr(p.x - 4, p.y - 4, CARD + 8, CARD + 8, 18); ctx.stroke(); ctx.restore(); }
  }
  function draw(state, screen, best) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    const bg = ctx.createLinearGradient(0, 0, 0, ch);
    bg.addColorStop(0, '#141021'); bg.addColorStop(1, '#1d1440');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, cw, ch);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    // faint background symbols
    ctx.save(); ctx.globalAlpha = 0.05; ctx.fillStyle = '#fff'; ctx.font = `90px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const bgSyms = ['★', '♥', '♦', '♣', '☾', '☀', '⚡', '❄'];
    for (let i = 0; i < 8; i++) ctx.fillText(bgSyms[i], 90 + i * 155, 60 + (i % 2) * 620);
    ctx.restore();
    // HUD
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f2f0ff'; ctx.font = `800 32px ${FONT}`;
    ctx.fillText(`SCORE ${state.score}`, 24, 44);
    ctx.font = `600 20px ${FONT}`; ctx.fillStyle = '#a99fd6';
    ctx.fillText(`PAIRS ${state.pairs}/8   MOVES ${state.moves}   TIME ${fmtTime(state.time)}`, 24, 74);
    ctx.textAlign = 'right'; ctx.fillStyle = '#a99fd6'; ctx.font = `600 20px ${FONT}`;
    ctx.fillText(best > 0 ? `BEST TIME ${fmtTime(best)}` : 'BEST TIME —', FIELD.w - 24, 44);
    ctx.fillText('Click a card to flip   R restart', FIELD.w - 24, 74);
    ctx.textAlign = 'center'; ctx.fillStyle = '#a99fd6'; ctx.font = `600 20px ${FONT}`;
    ctx.fillText('Find all 8 matching pairs', FIELD.w / 2, 118);
    for (let i = 0; i < 16; i++) drawCard(state, i, screen);
    for (const s of state.sparkles) { ctx.globalAlpha = Math.max(0, s.life / s.max); ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    if (screen === 'title') drawTitle(state, best);
    if (screen === 'paused') drawPanel('PAUSED', 'Press P or click to resume');
    if (screen === 'win') drawWin(state, best);
    ctx.restore();
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(8,5,20,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#1d1440'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#6b5ce7'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(820, 440); ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f'; ctx.font = `800 66px ${FONT}`; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 22;
    ctx.fillText('MEMORY MATCH', FIELD.w / 2, p.y + 96); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f2f0ff'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('Flip the cards and find all 8 matching pairs.', FIELD.w / 2, p.y + 152);
    ctx.fillStyle = '#a99fd6'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('A match stays face-up and scores 100. A mismatch flips back.', FIELD.w / 2, p.y + 190);
    ctx.fillText('Fewer moves and a faster time mean a bigger win bonus.', FIELD.w / 2, p.y + 222);
    ctx.fillText('Click / tap a card  •  Arrow keys + Enter work too  •  R restarts', FIELD.w / 2, p.y + 272);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('CLICK OR PRESS ENTER TO PLAY', FIELD.w / 2, p.y + 330);
    if (best > 0) { ctx.fillStyle = '#a99fd6'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST TIME ${fmtTime(best)}`, FIELD.w / 2, p.y + 372); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f2f0ff'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#a99fd6'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawWin(state, best) {
    const p = panel(720, 470); ctx.textAlign = 'center';
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 60px ${FONT}`; ctx.fillText('ALL PAIRS FOUND!', FIELD.w / 2, p.y + 92);
    ctx.fillStyle = '#f2f0ff'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`TIME ${fmtTime(state.time)}`, FIELD.w / 2, p.y + 162);
    ctx.fillStyle = '#a99fd6'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Moves ${state.moves}  •  Win bonus +${state.winBonus}  •  Score ${state.score}`, FIELD.w / 2, p.y + 208);
    ctx.fillText(best > 0 ? `Best time ${fmtTime(best)}` : 'First clear — best time saved!', FIELD.w / 2, p.y + 244);
    ctx.fillStyle = '#ffd23f'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS R TO PLAY AGAIN', FIELD.w / 2, p.y + 312);
    ctx.fillStyle = '#a99fd6'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: remember where the symbols are — a mismatch costs moves.', FIELD.w / 2, p.y + 354);
  }
  return { draw, toField };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_WIN = 'win';
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  if (name === 'end') {
    // stage a finished board: all pairs matched, one flip mid-animation
    for (let i = 0; i < 16; i++) { st.matched.push(i); st.flips[i] = 1; }
    st.pairs = 8; st.moves = 14; st.time = 47.3; st.score = 800 + Math.max(0, 500 - 14 * 5);
    st.winBonus = Math.max(0, 500 - 14 * 5); st.won = true; st.started = true;
    return { screen: SCREEN_WIN, best: 41.2 };
  }
  // play: flip two matching cards face-up plus one extra card
  const first = st.deck.indexOf(st.deck[0]);
  let mate = -1;
  for (let i = 1; i < 16; i++) if (st.deck[i] === st.deck[0]) { mate = i; break; }
  st.flipped = [0, mate]; st.matched = []; st.flips[0] = 1; st.flips[mate] = 1;
  const third = mate === 1 ? 2 : 1;
  st.flips[third] = 1; // mid-flip, shown face-up but not part of the pair
  st.started = true; st.time = 12.4; st.moves = 3; st.score = 100; st.pairs = 1;
  st.matched = [0, mate];
  return { screen: SCREEN_PLAY, best: 38.6 };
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, moves: world.state.moves, pairs: world.state.pairs, time: world.state.time, won: world.state.won, flipped: world.state.flipped.length });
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
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Memory Match. Flip two cards.'); }
  function endGame() {
    screen = SCREEN_WIN; window.__screen = screen; audio.play('win');
    if (best === 0 || world.state.time < best) { best = world.state.time; saveBest(best); }
    announce(`All pairs found in ${world.state.time.toFixed(1)} seconds, ${world.state.moves} moves.`);
  }
  function doFlip(i) {
    const ev = world.flipCard(i);
    if (ev & 1) audio.play('flip');
    if (ev & 2) audio.play('match');
    if (ev & 8) audio.play('miss');
    if (ev & 16) endGame();
  }
  function moveCursor(dx, dy) {
    const c = world.state.cursor;
    const col = c % GRID, row = Math.floor(c / GRID);
    const nc = Math.max(0, Math.min(GRID - 1, col + dx)), nr = Math.max(0, Math.min(GRID - 1, row + dy));
    world.state.cursor = nr * GRID + nc;
  }
  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    const f = renderer.toField(e.clientX, e.clientY);
    if (screen === SCREEN_TITLE || screen === SCREEN_WIN) { startGame(); return; }
    if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; return; }
    const i = hitCard(f.x, f.y);
    if (i >= 0) { world.state.cursor = i; doFlip(i); }
  });
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    audio.unlock();
    if (e.code === 'KeyR' && (screen === SCREEN_PLAY || screen === SCREEN_WIN || screen === SCREEN_PAUSED)) { startGame(); return; }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); }
      else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; announce('Playing.'); }
      return;
    }
    if (screen === SCREEN_TITLE || screen === SCREEN_WIN) {
      if (e.code === 'Enter' || e.code === 'Space') startGame();
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    if (e.code === 'ArrowLeft') moveCursor(-1, 0);
    else if (e.code === 'ArrowRight') moveCursor(1, 0);
    else if (e.code === 'ArrowUp') moveCursor(0, -1);
    else if (e.code === 'ArrowDown') moveCursor(0, 1);
    else if (e.code === 'Enter' || e.code === 'Space') doFlip(world.state.cursor);
  });
  function frame(now) {
    requestAnimationFrame(frame);
    acc += Math.min((now - last) / 1000, 0.25); last = now;
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (acc >= STEP) {
        const ev = world.step(STEP);
        if (ev & 4) audio.play('flip');
        acc -= STEP;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Memory Match. Click or press Enter to play.');
  requestAnimationFrame(frame);
}
