// NEON BRICKS — breakout under neon lights. Bounce the ball off the
// paddle, smash the 10x5 wall row by row — top rows pay more. Clear the
// wall and a faster one rebuilds. Three lives, one ball, no mercy.
// One file, no libraries, no network. ?seed=N fixes the layout dice.
// ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const BEST_KEY = 'neon-bricks.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const MAX_LIVES = 3;
const COLS = 10, ROWS = 5;
const BRICK_MARGIN = 40, BRICK_GAP = 6, BRICK_H = 28, BRICK_TOP = 96;
const BRICK_W = (FIELD.w - BRICK_MARGIN * 2 - (COLS - 1) * BRICK_GAP) / COLS;
const PADDLE_Y = 668, PADDLE_W = 120, PADDLE_H = 14;
const BALL_R = 9;
const ROW_STYLE = [
  { color: '#ff2d78', glow: '#ff2d78', value: 50 },
  { color: '#ff9f1c', glow: '#ff9f1c', value: 40 },
  { color: '#ffe93c', glow: '#ffe93c', value: 30 },
  { color: '#2dff9e', glow: '#2dff9e', value: 20 },
  { color: '#2db8ff', glow: '#2db8ff', value: 10 },
];
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  bounce: { type: 'sine', from: 440, to: 660, gain: 0.06, time: 0.06 },
  brick: { type: 'square', from: 660, to: 990, gain: 0.08, time: 0.09 },
  lose: { type: 'sawtooth', from: 260, to: 60, gain: 0.11, time: 0.45 },
  level: { type: 'triangle', from: 392, to: 1046, gain: 0.09, time: 0.4 },
  over: { type: 'sawtooth', from: 196, to: 40, gain: 0.12, time: 0.8 },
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
  const keys = new Set(); let actions = 0; let mouseX = null;
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'Enter') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousedown', (e) => { actions |= 1; mouseX = e.clientX; });
  canvas.addEventListener('mousemove', (e) => { mouseX = e.clientX; });
  canvas.addEventListener('touchstart', (e) => { mouseX = e.touches[0].clientX; }, { passive: true });
  canvas.addEventListener('touchmove', (e) => { mouseX = e.touches[0].clientX; }, { passive: true });
  return {
    left: () => keys.has('ArrowLeft') || keys.has('KeyA'),
    right: () => keys.has('ArrowRight') || keys.has('KeyD'),
    takeMouseX() { const x = mouseX; mouseX = null; return x; },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
function createWorld(random) {
  const state = {
    paddleX: 640, ball: { x: 640, y: PADDLE_Y - 20, vx: 0, vy: 0, stuck: true },
    ballSpeed: 380, bricks: [], score: 0, lives: MAX_LIVES, level: 1,
    time: 0, dead: false, flash: 0, banner: 0, bannerText: '', particles: [],
    bricksLeft: 0, hits: 0,
  };
  function buildLevel() {
    state.bricks = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        state.bricks.push({
          x: BRICK_MARGIN + c * (BRICK_W + BRICK_GAP),
          y: BRICK_TOP + r * (BRICK_H + BRICK_GAP),
          w: BRICK_W, h: BRICK_H, row: r, alive: true,
          hue: 0, // reserved for future variants
        });
      }
    }
    state.bricksLeft = state.bricks.length;
  }
  function burst(x, y, color, n) {
    for (let i = 0; i < n; i++) { const a = random() * TAU, sp = 120 + random() * 260; state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.3 + random() * 0.45, max: 0.75, color, r: 1.5 + random() * 3 }); }
  }
  function resetBall() {
    state.ball = { x: state.paddleX, y: PADDLE_Y - BALL_R - 2, vx: 0, vy: 0, stuck: true };
  }
  function launch() {
    const b = state.ball;
    if (!b.stuck) return;
    const a = -Math.PI / 2 + (random() - 0.5) * 0.7;
    b.vx = Math.cos(a) * state.ballSpeed; b.vy = Math.sin(a) * state.ballSpeed;
    b.stuck = false;
  }
  function reset() {
    state.paddleX = 640; state.ballSpeed = 380;
    state.score = 0; state.lives = MAX_LIVES; state.level = 1;
    state.time = 0; state.dead = false; state.flash = 0; state.banner = 0; state.bannerText = '';
    state.particles = []; state.hits = 0;
    buildLevel();
    resetBall();
  }
  function loseBall() {
    state.lives--; state.flash = 0.35; state.hits = 0;
    if (state.lives <= 0) { state.dead = true; return 32; }
    resetBall();
    return 8;
  }
  // events: 1 bounce, 2 brick, 4 level, 8 lose, 32 over
  function step(dt, input) {
    state.time += dt;
    if (state.flash > 0) state.flash -= dt;
    if (state.banner > 0) state.banner -= dt;
    for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 200 * dt; p.life -= dt; }
    state.particles = state.particles.filter((p) => p.life > 0);
    if (state.dead) return 0;
    let events = 0;
    // --- paddle ---
    const pSpeed = 640;
    if (input.left) state.paddleX -= pSpeed * dt;
    if (input.right) state.paddleX += pSpeed * dt;
    if (input.mouseX != null) {
      const target = Math.max(PADDLE_W / 2 + 8, Math.min(FIELD.w - PADDLE_W / 2 - 8, input.mouseX));
      state.paddleX += (target - state.paddleX) * Math.min(1, dt * 14);
    }
    state.paddleX = Math.max(PADDLE_W / 2 + 8, Math.min(FIELD.w - PADDLE_W / 2 - 8, state.paddleX));
    // --- ball ---
    const b = state.ball;
    if (b.stuck) {
      b.x = state.paddleX;
      b.y = PADDLE_Y - BALL_R - 2;
      if (input.launch) launch();
      return events;
    }
    const px = b.x, py = b.y;
    b.x += b.vx * dt; b.y += b.vy * dt;
    // walls
    if (b.x < BALL_R + 4) { b.x = BALL_R + 4; b.vx = Math.abs(b.vx); events |= 1; }
    if (b.x > FIELD.w - BALL_R - 4) { b.x = FIELD.w - BALL_R - 4; b.vx = -Math.abs(b.vx); events |= 1; }
    if (b.y < BALL_R + 4) { b.y = BALL_R + 4; b.vy = Math.abs(b.vy); events |= 1; }
    // paddle
    if (b.vy > 0 && b.y + BALL_R >= PADDLE_Y && b.y - BALL_R <= PADDLE_Y + PADDLE_H
      && b.x >= state.paddleX - PADDLE_W / 2 - BALL_R && b.x <= state.paddleX + PADDLE_W / 2 + BALL_R) {
      const off = Math.max(-1, Math.min(1, (b.x - state.paddleX) / (PADDLE_W / 2)));
      const ang = -Math.PI / 2 + off * 1.1;
      const spd = Math.hypot(b.vx, b.vy);
      b.vx = Math.cos(ang) * spd; b.vy = Math.sin(ang) * spd;
      b.y = PADDLE_Y - BALL_R - 1;
      state.hits++;
      events |= 1;
    }
    // bricks
    for (const br of state.bricks) {
      if (!br.alive) continue;
      if (b.x + BALL_R < br.x || b.x - BALL_R > br.x + br.w || b.y + BALL_R < br.y || b.y - BALL_R > br.y + br.h) continue;
      br.alive = false; state.bricksLeft--;
      const st = ROW_STYLE[br.row];
      state.score += st.value;
      burst(b.x, b.y, st.color, 14);
      // bounce off the side the ball came from
      const fromLeft = px + BALL_R <= br.x, fromRight = px - BALL_R >= br.x + br.w;
      const fromTop = py + BALL_R <= br.y, fromBottom = py - BALL_R >= br.y + br.h;
      if ((fromLeft || fromRight) && !(fromTop || fromBottom)) b.vx = -b.vx;
      else if ((fromTop || fromBottom) && !(fromLeft || fromRight)) b.vy = -b.vy;
      else b.vy = -b.vy;
      events |= 2;
      break;
    }
    if (state.bricksLeft <= 0) {
      state.level++;
      state.ballSpeed = Math.min(620, state.ballSpeed * 1.12);
      state.banner = 2.0; state.bannerText = `LEVEL ${state.level} — FASTER WALL!`;
      buildLevel();
      resetBall();
      events |= 4;
      return events;
    }
    // bottom
    if (b.y - BALL_R > FIELD.h) events |= loseBall();
    return events;
  }
  reset();
  return { state, reset, step, launch };
}
function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function draw(state, screen, best) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#0a0618'; ctx.fillRect(0, 0, cw, ch);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    // backdrop glow
    const bg = ctx.createLinearGradient(0, 0, 0, FIELD.h);
    bg.addColorStop(0, '#150b33'); bg.addColorStop(0.6, '#0a0618'); bg.addColorStop(1, '#06030f');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    // side rails
    ctx.fillStyle = 'rgba(45,184,255,0.25)';
    ctx.fillRect(0, 0, 4, FIELD.h); ctx.fillRect(FIELD.w - 4, 0, 4, FIELD.h);
    // danger line
    ctx.strokeStyle = 'rgba(255,45,120,0.35)'; ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
    ctx.beginPath(); ctx.moveTo(0, FIELD.h - 8); ctx.lineTo(FIELD.w, FIELD.h - 8); ctx.stroke(); ctx.setLineDash([]);
    // bricks
    for (const br of state.bricks) {
      if (!br.alive) continue;
      const st = ROW_STYLE[br.row];
      ctx.save(); ctx.shadowColor = st.glow; ctx.shadowBlur = 10;
      ctx.fillStyle = st.color; rr(br.x, br.y, br.w, br.h, 6); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; rr(br.x + 3, br.y + 3, br.w - 6, 8, 4); ctx.fill();
      ctx.restore();
    }
    // particles
    for (const p of state.particles) { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    // paddle
    const px = state.paddleX - PADDLE_W / 2;
    ctx.save(); ctx.shadowColor = '#2db8ff'; ctx.shadowBlur = 16;
    const pg = ctx.createLinearGradient(px, 0, px + PADDLE_W, 0);
    pg.addColorStop(0, '#2db8ff'); pg.addColorStop(0.5, '#7df9ff'); pg.addColorStop(1, '#2db8ff');
    ctx.fillStyle = pg; rr(px, PADDLE_Y, PADDLE_W, PADDLE_H, 7); ctx.fill();
    ctx.shadowBlur = 0; ctx.restore();
    // ball
    const b = state.ball;
    ctx.save(); ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 18;
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(b.x, b.y, BALL_R, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffe93c'; ctx.beginPath(); ctx.arc(b.x - 3, b.y - 3, 3, 0, TAU); ctx.fill();
    ctx.restore();
    // aim guide while stuck
    if (b.stuck && screen === 'play') {
      ctx.save(); ctx.globalAlpha = 0.35 + 0.2 * Math.sin(state.time * 4);
      ctx.strokeStyle = '#7df9ff'; ctx.lineWidth = 2; ctx.setLineDash([6, 8]);
      ctx.beginPath(); ctx.moveTo(b.x, b.y - 12); ctx.lineTo(b.x, b.y - 90); ctx.stroke();
      ctx.setLineDash([]); ctx.restore();
      ctx.textAlign = 'center'; ctx.fillStyle = '#7df9ff'; ctx.font = `600 20px ${FONT}`;
      ctx.fillText('PRESS SPACE OR CLICK TO LAUNCH', FIELD.w / 2, PADDLE_Y - 60);
    }
    drawHud(state, best);
    if (state.banner > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.banner);
      ctx.fillStyle = '#ffe93c'; ctx.font = `800 40px ${FONT}`; ctx.shadowColor = '#ffe93c'; ctx.shadowBlur = 14;
      ctx.fillText(state.bannerText, FIELD.w / 2, 400); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    if (state.flash > 0) { ctx.fillStyle = `rgba(255,45,120,${state.flash})`; ctx.fillRect(0, 0, FIELD.w, FIELD.h); }
    if (screen === 'title') drawTitle(state, best);
    if (screen === 'paused') drawPanel('PAUSED', 'Press P or Space to resume');
    if (screen === 'over') drawOver(state, best);
    ctx.restore();
  }
  function drawHud(state, best) {
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 30px ${FONT}`;
    ctx.fillText(`SCORE ${state.score}`, 24, 40);
    ctx.font = `600 18px ${FONT}`; ctx.fillStyle = '#9aa3c7';
    ctx.fillText(`BEST ${Math.max(best, state.score)}   LEVEL ${state.level}   BRICKS ${state.bricksLeft}`, 24, 66);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ff5d7a'; ctx.font = `800 22px ${FONT}`;
    ctx.fillText('♥'.repeat(Math.max(0, state.lives)) + '♡'.repeat(Math.max(0, MAX_LIVES - state.lives)), FIELD.w - 24, 40);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 16px ${FONT}`;
    ctx.fillText('← → / mouse move paddle   SPACE launch   P pause   R restart', FIELD.w - 24, 66);
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(4,2,14,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#120a2e'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#ff2d78'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(820, 480);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff2d78'; ctx.font = `800 68px ${FONT}`; ctx.shadowColor = '#ff2d78'; ctx.shadowBlur = 24;
    ctx.fillText('NEON BRICKS', FIELD.w / 2, p.y + 100); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f2f5ff'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('Smash the wall. Don\'t drop the ball.', FIELD.w / 2, p.y + 158);
    ctx.fillStyle = '#ffe93c'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Top rows pay more: pink 50  •  orange 40  •  yellow 30  •  green 20  •  blue 10', FIELD.w / 2, p.y + 200);
    ctx.fillStyle = '#7df9ff'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Clear the wall and a faster one rebuilds. Ball speed rises every level.', FIELD.w / 2, p.y + 234);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('← → / A D or mouse move the paddle  •  SPACE launches the ball', FIELD.w / 2, p.y + 288);
    ctx.fillText('3 lives  •  P pauses  •  R restarts  •  Aim off the paddle edge for sharp angles', FIELD.w / 2, p.y + 320);
    ctx.fillStyle = '#2dff9e'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO PLAY', FIELD.w / 2, p.y + 392);
    if (best > 0) { ctx.fillStyle = '#9aa3c7'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 428); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(720, 460); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff2d78'; ctx.font = `800 60px ${FONT}`; ctx.fillText('WALL WINS!', FIELD.w / 2, p.y + 94);
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 166);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  Reached level ${state.level}  •  Paddle hits ${state.hits}`, FIELD.w / 2, p.y + 212);
    ctx.fillText(`Bricks left on the final wall: ${state.bricksLeft}`, FIELD.w / 2, p.y + 246);
    ctx.fillStyle = '#2dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO PLAY AGAIN', FIELD.w / 2, p.y + 314);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: catch the ball near the paddle edge to send it at a sharp angle.', FIELD.w / 2, p.y + 356);
  }
  return { draw };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
function autopilot(state) {
  // track the ball with the paddle; launch when stuck
  const b = state.ball;
  const tx = b.stuck ? 640 : b.x + (b.vy > 0 ? b.vx * 0.12 : 0);
  return {
    left: tx < state.paddleX - 10,
    right: tx > state.paddleX + 10,
    launch: b.stuck,
    mouseX: null,
  };
}
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  const isEnd = name === 'end';
  const limit = isEnd ? 60 : 25;
  for (let i = 0; i < limit / STEP; i++) {
    world.step(STEP, autopilot(st));
    if (st.dead) break;
    if (!isEnd && st.score >= 40) break;
  }
  if (isEnd && !st.dead) { st.lives = 0; st.dead = true; st.score = Math.max(st.score, 420); st.level = 2; }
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, lives: world.state.lives, level: world.state.level, bricksLeft: world.state.bricksLeft, ballStuck: world.state.ball.stuck, dead: world.state.dead });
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
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Playing. Launch the ball.'); }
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
      const stepInput = screen === SCREEN_PLAY
        ? { left: input.left(), right: input.right(), launch: Boolean(actions & 1), mouseX: input.takeMouseX() }
        : { left: false, right: false, launch: false, mouseX: null };
      while (acc >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        const ev = world.step(STEP, stepInput);
        if (ev & 1) audio.play('bounce');
        if (ev & 2) audio.play('brick');
        if (ev & 4) audio.play('level');
        if (ev & 8) audio.play('lose');
        if (world.state.dead) endGame();
        acc -= STEP;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Neon Bricks. Press Space or click to play.');
  requestAnimationFrame(frame);
}
