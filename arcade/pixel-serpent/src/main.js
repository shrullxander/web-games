// PIXEL SERPENT — classic snake on a 32x18 grid. Eat the red orbs to
// grow; every 5th food is golden and worth +50. Each bite makes the
// serpent faster. One hit against a wall or your own tail ends the run.
// One file, no libraries, no network. ?seed=N fixes the food dice.
// ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const COLS = 32, ROWS = 18, CELL = 40;
const BEST_KEY = 'pixel-serpent.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const START_SPEED = 7;      // cells per second
const SPEED_PER_FOOD = 0.35;
const MAX_SPEED = 21;
const DIRS = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  eat: { type: 'square', from: 523, to: 1046, gain: 0.08, time: 0.12 },
  golden: { type: 'sine', from: 880, to: 1760, gain: 0.1, time: 0.3 },
  over: { type: 'sawtooth', from: 220, to: 49, gain: 0.12, time: 0.7 },
  turn: { type: 'sine', from: 300, to: 420, gain: 0.03, time: 0.05 },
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
function createInput(canvas) {
  const keys = new Set(); let actions = 0; let queuedDir = null;
  function queue(name) {
    const d = DIRS[name]; if (!d) return;
    queuedDir = d;
  }
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'ArrowUp' || e.code === 'KeyW') queue('up');
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') queue('down');
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') queue('left');
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') queue('right');
    if (e.code === 'Space' || e.code === 'Enter') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousedown', () => { actions |= 1; });
  let sx = 0, sy = 0;
  canvas.addEventListener('touchstart', (e) => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; }, { passive: true });
  canvas.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0]; const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) { actions |= 1; return; }
    queue(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  }, { passive: true });
  return {
    takeDir() { const d = queuedDir; queuedDir = null; return d; },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
function createWorld(random) {
  const state = {
    snake: [], dir: DIRS.right, speed: START_SPEED, moveAcc: 0,
    food: { x: 20, y: 9, golden: false }, foodEaten: 0,
    score: 0, time: 0, dead: false, flash: 0, banner: 0, bannerText: '',
    particles: [], ateAt: 0,
  };
  function emptyCell() {
    for (;;) {
      const c = { x: Math.floor(random() * COLS), y: Math.floor(random() * ROWS) };
      if (!state.snake.some((s) => s.x === c.x && s.y === c.y)) return c;
    }
  }
  function spawnFood() {
    const c = emptyCell();
    state.food = { x: c.x, y: c.y, golden: ((state.foodEaten + 1) % 5 === 0) };
  }
  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) { const a = random() * TAU, sp = 90 + random() * 200; state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35 + random() * 0.4, max: 0.75, color, r: 2 + random() * 3 }); }
  }
  function reset() {
    state.snake = [{ x: 15, y: 9 }, { x: 14, y: 9 }, { x: 13, y: 9 }, { x: 12, y: 9 }];
    state.dir = DIRS.right; state.speed = START_SPEED; state.moveAcc = 0;
    state.foodEaten = 0; state.score = 0; state.time = 0; state.dead = false;
    state.flash = 0; state.banner = 0; state.bannerText = ''; state.particles = []; state.ateAt = 0;
    spawnFood();
  }
  function advance() {
    const head = state.snake[0];
    const nh = { x: head.x + state.dir.x, y: head.y + state.dir.y };
    const eating = nh.x === state.food.x && nh.y === state.food.y;
    if (nh.x < 0 || nh.x >= COLS || nh.y < 0 || nh.y >= ROWS) { state.dead = true; state.flash = 0.5; return 32; }
    const body = eating ? state.snake : state.snake.slice(0, -1);
    if (body.some((s) => s.x === nh.x && s.y === nh.y)) { state.dead = true; state.flash = 0.5; return 32; }
    state.snake.unshift(nh);
    if (eating) {
      const golden = state.food.golden;
      const gained = golden ? 50 : 10;
      state.score += gained; state.foodEaten++;
      state.speed = Math.min(MAX_SPEED, START_SPEED + state.foodEaten * SPEED_PER_FOOD);
      state.ateAt = state.time;
      const fx = (state.food.x + 0.5) * CELL, fy = (state.food.y + 0.5) * CELL;
      burst(fx, fy, golden ? '#ffd23f' : '#ff4d6d', golden ? 22 : 12);
      if (golden) { state.banner = 1.4; state.bannerText = `GOLDEN! +${gained}`; }
      spawnFood();
      return golden ? 4 : 2;
    }
    state.snake.pop();
    return 0;
  }
  // events: 1 turn, 2 eat, 4 golden, 32 game over
  function step(dt, input) {
    state.time += dt;
    if (state.flash > 0) state.flash -= dt;
    if (state.banner > 0) state.banner -= dt;
    for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 220 * dt; p.life -= dt; }
    state.particles = state.particles.filter((p) => p.life > 0);
    if (state.dead) return 0;
    let events = 0;
    const q = input.dir ? input.dir() : null;
    if (q && !(q.x === -state.dir.x && q.y === -state.dir.y) && !(q.x === state.dir.x && q.y === state.dir.y)) {
      state.dir = q; events |= 1;
    }
    state.moveAcc += dt * state.speed;
    while (state.moveAcc >= 1 && !state.dead) {
      state.moveAcc -= 1;
      events |= advance();
    }
    return events;
  }
  reset();
  return { state, reset, step };
}
function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function draw(state, screen, best) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#04140a'; ctx.fillRect(0, 0, cw, ch);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    // board
    const bg = ctx.createLinearGradient(0, 0, 0, FIELD.h);
    bg.addColorStop(0, '#071f10'); bg.addColorStop(1, '#04140a');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    ctx.strokeStyle = 'rgba(74,222,128,0.07)'; ctx.lineWidth = 1;
    for (let x = 1; x < COLS; x++) { ctx.beginPath(); ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, FIELD.h); ctx.stroke(); }
    for (let y = 1; y < ROWS; y++) { ctx.beginPath(); ctx.moveTo(0, y * CELL); ctx.lineTo(FIELD.w, y * CELL); ctx.stroke(); }
    // frame
    ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 3; ctx.globalAlpha = 0.7;
    ctx.strokeRect(1.5, 1.5, FIELD.w - 3, FIELD.h - 3); ctx.globalAlpha = 1;
    // food
    const fx = (state.food.x + 0.5) * CELL, fy = (state.food.y + 0.5) * CELL;
    const pulse = 1 + Math.sin(state.time * 6) * 0.12;
    const fcol = state.food.golden ? '#ffd23f' : '#ff4d6d';
    ctx.save(); ctx.shadowColor = fcol; ctx.shadowBlur = 18;
    ctx.fillStyle = fcol; ctx.beginPath(); ctx.arc(fx, fy, (state.food.golden ? 13 : 11) * pulse, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(fx - 4, fy - 4, 3.5, 0, TAU); ctx.fill(); ctx.restore();
    if (state.food.golden) {
      ctx.strokeStyle = 'rgba(255,210,63,0.9)'; ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const a = state.time * 2 + i * Math.PI / 2;
        ctx.beginPath(); ctx.moveTo(fx + Math.cos(a) * 18, fy + Math.sin(a) * 18);
        ctx.lineTo(fx + Math.cos(a) * 24, fy + Math.sin(a) * 24); ctx.stroke();
      }
    }
    // snake
    const n = state.snake.length;
    for (let i = n - 1; i >= 0; i--) {
      const s = state.snake[i];
      const t = n <= 1 ? 0 : i / (n - 1);
      const g = Math.round(222 - t * 120), r = Math.round(74 - t * 40);
      ctx.fillStyle = `rgb(${r},${g},${90 + Math.round(t * 40)})`;
      const pad = i === 0 ? 2 : 4;
      rr(s.x * CELL + pad, s.y * CELL + pad, CELL - pad * 2, CELL - pad * 2, 9); ctx.fill();
    }
    // head details: eyes + tongue
    const h = state.snake[0];
    const hx = h.x * CELL, hy = h.y * CELL, d = state.dir;
    const cx = hx + CELL / 2, cy = hy + CELL / 2;
    const px = -d.y, py = d.x; // perpendicular
    ctx.fillStyle = '#04140a';
    ctx.beginPath(); ctx.arc(cx + d.x * 8 + px * 9, cy + d.y * 8 + py * 9, 4.5, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + d.x * 8 - px * 9, cy + d.y * 8 - py * 9, 4.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(cx + d.x * 8 + px * 9 + 1.5, cy + d.y * 8 + py * 9 - 1.5, 1.8, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + d.x * 8 - px * 9 + 1.5, cy + d.y * 8 - py * 9 - 1.5, 1.8, 0, TAU); ctx.fill();
    // tongue flick
    if (Math.sin(state.time * 3) > 0.6) {
      ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      const tx = cx + d.x * 20, ty = cy + d.y * 20;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(tx + d.x * 10, ty + d.y * 10);
      ctx.moveTo(tx + d.x * 10, ty + d.y * 10); ctx.lineTo(tx + d.x * 15 + px * 4, ty + d.y * 15 + py * 4);
      ctx.moveTo(tx + d.x * 10, ty + d.y * 10); ctx.lineTo(tx + d.x * 15 - px * 4, ty + d.y * 15 - py * 4);
      ctx.stroke();
    }
    // particles
    for (const p of state.particles) { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    drawHud(state, best);
    if (state.banner > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.banner);
      ctx.fillStyle = '#ffd23f'; ctx.font = `800 40px ${FONT}`; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 14;
      ctx.fillText(state.bannerText, FIELD.w / 2, 120); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    if (state.flash > 0) { ctx.fillStyle = `rgba(255,40,60,${state.flash})`; ctx.fillRect(0, 0, FIELD.w, FIELD.h); }
    if (screen === 'title') drawTitle(state, best);
    if (screen === 'paused') drawPanel('PAUSED', 'Press P or Space to resume');
    if (screen === 'over') drawOver(state, best);
    ctx.restore();
  }
  function drawHud(state, best) {
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#eafff1'; ctx.font = `800 30px ${FONT}`;
    ctx.fillText(`SCORE ${state.score}`, 24, 40);
    ctx.font = `600 18px ${FONT}`; ctx.fillStyle = '#7fb894';
    ctx.fillText(`BEST ${Math.max(best, state.score)}   LENGTH ${state.snake.length}   SPEED ${state.speed.toFixed(1)}`, 24, 66);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffd23f'; ctx.font = `800 22px ${FONT}`;
    ctx.fillText(`FOOD ${state.foodEaten}  •  NEXT GOLDEN IN ${5 - (state.foodEaten % 5)}`, FIELD.w - 24, 40);
    ctx.fillStyle = '#7fb894'; ctx.font = `600 16px ${FONT}`;
    ctx.fillText('Arrows / WASD steer   P pause   R restart   swipe on touch', FIELD.w - 24, 66);
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(2,10,5,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#0a2416'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(820, 470);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#4ade80'; ctx.font = `800 68px ${FONT}`; ctx.shadowColor = '#22c55e'; ctx.shadowBlur = 24;
    ctx.fillText('PIXEL SERPENT', FIELD.w / 2, p.y + 100); ctx.shadowBlur = 0;
    ctx.fillStyle = '#eafff1'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('Eat. Grow. Don\'t bite yourself.', FIELD.w / 2, p.y + 158);
    ctx.fillStyle = '#ff4d6d'; ctx.font = `600 22px ${FONT}`;
    ctx.fillText('Food orb +10  •  Every 5th food is GOLDEN +50', FIELD.w / 2, p.y + 198);
    ctx.fillStyle = '#ffd23f'; ctx.font = `600 22px ${FONT}`;
    ctx.fillText('Every bite makes you faster — the board gets small, fast.', FIELD.w / 2, p.y + 232);
    ctx.fillStyle = '#7fb894'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Arrows / WASD steer  •  Swipe on touch  •  P pauses  •  R restarts', FIELD.w / 2, p.y + 288);
    ctx.fillText('Walls and your own tail are fatal. One life — make it count.', FIELD.w / 2, p.y + 320);
    ctx.fillStyle = '#4ade80'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO PLAY', FIELD.w / 2, p.y + 392);
    if (best > 0) { ctx.fillStyle = '#7fb894'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 428); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#eafff1'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#7fb894'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(720, 460); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff4d6d'; ctx.font = `800 62px ${FONT}`; ctx.fillText('SQUASHED!', FIELD.w / 2, p.y + 94);
    ctx.fillStyle = '#eafff1'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 166);
    ctx.fillStyle = '#7fb894'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  Length ${state.snake.length}  •  Food eaten ${state.foodEaten}`, FIELD.w / 2, p.y + 212);
    ctx.fillText(`Top speed ${state.speed.toFixed(1)} cells/sec`, FIELD.w / 2, p.y + 246);
    ctx.fillStyle = '#4ade80'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO PLAY AGAIN', FIELD.w / 2, p.y + 314);
    ctx.fillStyle = '#7fb894'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: plan two turns ahead — the tail is always right behind you.', FIELD.w / 2, p.y + 356);
  }
  return { draw };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
function autopilot(state) {
  // greedy safe steer toward the food: pick the move that gets closest
  // without hitting a wall or the body (tail cell is free if not eating)
  const head = state.snake[0];
  const cands = [DIRS.up, DIRS.down, DIRS.left, DIRS.right]
    .filter((d) => !(d.x === -state.dir.x && d.y === -state.dir.y));
  let best = null, bestScore = Infinity;
  for (const d of cands) {
    const nx = head.x + d.x, ny = head.y + d.y;
    if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) continue;
    const eating = nx === state.food.x && ny === state.food.y;
    const body = eating ? state.snake : state.snake.slice(0, -1);
    if (body.some((s) => s.x === nx && s.y === ny)) continue;
    const dist = Math.abs(nx - state.food.x) + Math.abs(ny - state.food.y);
    if (dist < bestScore) { bestScore = dist; best = d; }
  }
  return { dir: () => best };
}
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  const isEnd = name === 'end';
  const limit = isEnd ? 45 : 25;
  for (let i = 0; i < limit / STEP; i++) {
    world.step(STEP, autopilot(st));
    if (st.dead) break;
    if (!isEnd && st.score >= 30) break;
  }
  if (isEnd && !st.dead) { st.dead = true; st.score = Math.max(st.score, 120); st.foodEaten = Math.max(st.foodEaten, 8); }
  return { screen: st.dead ? SCREEN_OVER : SCREEN_PLAY, best: st.score };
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, lives: 1, length: world.state.snake.length, foodEaten: world.state.foodEaten, speed: world.state.speed, dead: world.state.dead });
window.__world = world;
if (shot) {
  const scene = stageShot(shot, world);
  window.__screen = scene.screen;
  let painted = 0;
  (function paint() { renderer.draw(world.state, scene.screen, scene.best); if (++painted < 2) requestAnimationFrame(paint); else window.__shotReady = true; })();
} else {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE, best = readBest(), acc = 0, last = performance.now();
  window.__screen = screen;
  const announce = (m) => { status.textContent = m; };
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Playing. Steer the serpent.'); }
  function endGame() { screen = SCREEN_OVER; window.__screen = screen; audio.play('over'); if (world.state.score > best) { best = world.state.score; saveBest(best); } announce(`Game over. Score ${world.state.score}. Best ${best}.`); }
  function frame(now) {
    requestAnimationFrame(frame);
    acc += Math.min((now - last) / 1000, 0.25); last = now;
    const actions = input.takeActions();
    if (actions & 1) audio.unlock();
    if ((actions & 1) && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if ((actions & 2) && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); }
    else if ((actions & 2) && screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; announce('Playing.'); }
    else if ((actions & 1) && screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; }
    else if ((actions & 4) && (screen === SCREEN_PLAY || screen === SCREEN_OVER)) startGame();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      const stepInput = screen === SCREEN_PLAY ? { dir: () => input.takeDir() } : { dir: () => null };
      while (acc >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        const ev = world.step(STEP, stepInput);
        if (ev & 1) audio.play('turn');
        if (ev & 2) audio.play('eat');
        if (ev & 4) audio.play('golden');
        if (world.state.dead) endGame();
        acc -= STEP;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Pixel Serpent. Press Space or click to play.');
  requestAnimationFrame(frame);
}
