// COSMIC PINBALL — neon pinball among the stars. Gravity, two flippers,
// three bumpers, two slingshots and a charge plunger. Three balls per game;
// drain through the middle and the ball is gone.
// One file, no libraries, no network. ?seed=N fixes the dice.
// ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const GRAVITY = 1500;
const BALL_R = 12;
const MAX_BALLS = 3;
const BEST_KEY = 'cosmic-pinball.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const FLIP_LEN = 96;
const FLIP = {
  left: { px: 540, py: 630, rest: 0.42, active: -0.62 },
  right: { px: 740, py: 630, rest: Math.PI - 0.42, active: Math.PI + 0.62 },
};
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  flip: { type: 'square', from: 220, to: 440, gain: 0.05, time: 0.07 },
  bumper: { type: 'sine', from: 660, to: 1320, gain: 0.10, time: 0.12 },
  sling: { type: 'triangle', from: 440, to: 880, gain: 0.08, time: 0.10 },
  launch: { type: 'sawtooth', from: 180, to: 900, gain: 0.09, time: 0.35 },
  drain: { type: 'sawtooth', from: 320, to: 60, gain: 0.12, time: 0.5 },
  over: { type: 'sawtooth', from: 196, to: 49, gain: 0.12, time: 0.7 },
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
  const keys = new Set(); let actions = 0; let launchTap = false;
  let touchLeft = false, touchRight = false;
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'Enter') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
    if (e.code === 'KeyZ' || e.code === 'ArrowLeft') actions |= 8;
    if (e.code === 'KeyM' || e.code === 'ArrowRight') actions |= 16;
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'Space') actions |= 32; // plunger release edge
  });
  function pointerZone(clientX) {
    const r = canvas.getBoundingClientRect();
    return (clientX - r.left) / r.width < 0.5 ? 'left' : 'right';
  }
  canvas.addEventListener('pointerdown', (e) => {
    actions |= 1;
    if (pointerZone(e.clientX) === 'left') touchLeft = true; else touchRight = true;
    launchTap = true;
  });
  canvas.addEventListener('pointerup', (e) => { touchLeft = false; touchRight = false; actions |= 32; });
  canvas.addEventListener('pointercancel', () => { touchLeft = false; touchRight = false; });
  return {
    leftFlip: () => keys.has('KeyZ') || keys.has('ArrowLeft') || touchLeft,
    rightFlip: () => keys.has('KeyM') || keys.has('ArrowRight') || touchRight,
    spaceHeld: () => keys.has('Space'),
    takeLaunchTap() { const t = launchTap; launchTap = false; return t; },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
function buildWalls() {
  const walls = [];
  // curved top: ellipse arc from the left wall over the top to the lane
  const cx = 690, cy = 300, rx = 530, ry = 260;
  let prev = null;
  for (let deg = 180; deg >= 0; deg -= 9) {
    const a = (deg * Math.PI) / 180;
    const p = { x: cx + rx * Math.cos(a), y: cy - ry * Math.sin(a) };
    if (prev) walls.push({ x1: prev.x, y1: prev.y, x2: p.x, y2: p.y });
    prev = p;
  }
  walls.push({ x1: 160, y1: 300, x2: 160, y2: 560 }); // left wall
  walls.push({ x1: 160, y1: 560, x2: 538, y2: 628 }); // left inlane
  walls.push({ x1: 742, y1: 628, x2: 1100, y2: 560 }); // right inlane
  walls.push({ x1: 1100, y1: 135, x2: 1100, y2: 210, oneWay: true }); // one-way gate at the lane exit
  walls.push({ x1: 1100, y1: 210, x2: 1100, y2: 560 }); // plunger lane divider
  walls.push({ x1: 1220, y1: 300, x2: 1220, y2: 660 }); // lane outer wall
  walls.push({ x1: 1100, y1: 660, x2: 1220, y2: 660 }); // lane floor
  return walls;
}
function createWorld(random) {
  const state = {
    ball: { x: 1160, y: 640, vx: 0, vy: 0 },
    ballState: 'plunger', charge: 0, charging: false,
    balls: MAX_BALLS, score: 0, time: 0, dead: false,
    bumpers: [
      { x: 500, y: 260, r: 34, flash: 0 },
      { x: 780, y: 260, r: 34, flash: 0 },
      { x: 640, y: 168, r: 34, flash: 0 },
    ],
    slings: [
      { x: 428, y: 520, r: 30, flash: 0 },
      { x: 852, y: 520, r: 30, flash: 0 },
    ],
    flippers: {
      left: { angle: FLIP.left.rest, prevAngle: FLIP.left.rest, swing: 0 },
      right: { angle: FLIP.right.rest, prevAngle: FLIP.right.rest, swing: 0 },
    },
    walls: buildWalls(),
    particles: [], stars: [], banner: 0, bannerText: '', flash: 0,
  };
  for (let i = 0; i < 110; i++) state.stars.push({ x: random() * FIELD.w, y: random() * FIELD.h, r: 0.6 + random() * 1.8, tw: random() * TAU });
  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) { const a = random() * TAU, sp = speed * (0.3 + random() * 0.9); state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35 + random() * 0.45, max: 0.8, color, r: 1.5 + random() * 3 }); }
  }
  function resetBall() {
    state.ball = { x: 1160, y: 640, vx: 0, vy: 0 };
    state.ballState = 'plunger'; state.charge = 0; state.charging = false;
  }
  function reset() {
    resetBall();
    state.balls = MAX_BALLS; state.score = 0; state.time = 0; state.dead = false;
    state.banner = 0; state.bannerText = ''; state.flash = 0; state.particles = [];
    for (const b of state.bumpers) b.flash = 0;
    for (const s of state.slings) s.flash = 0;
  }
  function collideSegment(b, w, rest) {
    const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((b.x - w.x1) * dx + (b.y - w.y1) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const cx = w.x1 + dx * t, cy = w.y1 + dy * t;
    let nx = b.x - cx, ny = b.y - cy;
    const d = Math.hypot(nx, ny);
    if (d >= BALL_R || d === 0) return false;
    nx /= d; ny /= d;
    b.x = cx + nx * BALL_R; b.y = cy + ny * BALL_R;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) { b.vx -= (1 + rest) * vn * nx; b.vy -= (1 + rest) * vn * ny; }
    return true;
  }
  function collideCircle(b, c, rest, kick) {
    const dx = b.x - c.x, dy = b.y - c.y;
    const d = Math.hypot(dx, dy), min = BALL_R + c.r;
    if (d >= min || d === 0) return false;
    const nx = dx / d, ny = dy / d;
    b.x = c.x + nx * min; b.y = c.y + ny * min;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) { b.vx -= (1 + rest) * vn * nx; b.vy -= (1 + rest) * vn * ny; }
    if (kick) { b.vx += nx * kick; b.vy += ny * kick; }
    return true;
  }
  // events: 1 flip, 2 bumper, 4 sling, 8 launch, 16 drain, 32 game over
  function step(dt, input) {
    state.time += dt;
    if (state.banner > 0) state.banner -= dt;
    if (state.flash > 0) state.flash -= dt;
    for (const b of state.bumpers) if (b.flash > 0) b.flash -= dt;
    for (const s of state.slings) if (s.flash > 0) s.flash -= dt;
    for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.life -= dt; }
    state.particles = state.particles.filter((p) => p.life > 0);
    if (state.dead) return 0;
    let events = 0;
    const b = state.ball;
    // --- flippers ---
    for (const side of ['left', 'right']) {
      const f = state.flippers[side], def = FLIP[side];
      const pressed = side === 'left' ? input.leftFlip : input.rightFlip;
      const target = pressed ? def.active : def.rest;
      f.prevAngle = f.angle;
      const rate = 16;
      const diff = target - f.angle;
      f.angle += Math.max(-rate * dt, Math.min(rate * dt, diff));
      f.swing = (f.angle - f.prevAngle) / dt; // rad/s, sign tells direction
    }
    if (state.ballState === 'plunger') {
      b.x = 1160; b.y = 640; b.vx = 0; b.vy = 0;
      if (input.charge) { state.charging = true; state.charge = Math.min(1, state.charge + dt * 0.9); }
      if ((input.release || input.launchTap) && (state.charging || state.charge > 0)) {
        b.vy = -(650 + state.charge * 900); state.ballState = 'play';
        state.charging = false; state.charge = 0; events |= 8;
      } else if (input.launchTap && !state.charging) {
        // tap on touch: quick medium launch
        b.vy = -1150; state.ballState = 'play'; events |= 8;
      }
      return events;
    }
    // --- ball physics (2 substeps so a fast ball can't tunnel through a wall) ---
    for (let sub = 0; sub < 2; sub++) {
      const hdt = dt / 2;
      b.vy += GRAVITY * hdt;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > 1700) { b.vx *= 1700 / sp; b.vy *= 1700 / sp; }
      b.x += b.vx * hdt; b.y += b.vy * hdt;
    for (let pass = 0; pass < 2; pass++) {
      for (const w of state.walls) {
        // one-way gate: a ball leaving the lane moves left, a playfield ball moving right is kept in
        if (w.oneWay && (b.x >= w.x1 || b.vx <= 0)) continue;
        collideSegment(b, w, 0.45);
      }
    }
    for (const c of state.bumpers) {
      if (collideCircle(b, c, 1.05, 60)) {
        if (c.flash <= 0) { state.score += 100; c.flash = 0.25; events |= 2; burst(b.x, b.y, '#ffd23f', 10, 220); }
      }
    }
    for (const s of state.slings) {
      if (collideCircle(b, s, 1.2, 260)) {
        if (s.flash <= 0) { state.score += 50; s.flash = 0.2; events |= 4; burst(b.x, b.y, '#ff5df2', 8, 200); }
      }
    }
    // flippers as segments
    for (const side of ['left', 'right']) {
      const f = state.flippers[side], def = FLIP[side];
      const tip = { x: def.px + FLIP_LEN * Math.cos(f.angle), y: def.py + FLIP_LEN * Math.sin(f.angle) };
      const w = { x1: def.px, y1: def.py, x2: tip.x, y2: tip.y };
      // contact point for swing impulse
      const dx = w.x2 - w.x1, dy = w.y2 - w.y1;
      const len2 = dx * dx + dy * dy || 1;
      let t = ((b.x - w.x1) * dx + (b.y - w.y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const cx = w.x1 + dx * t, cy = w.y1 + dy * t;
      const d = Math.hypot(b.x - cx, b.y - cy);
      if (d < BALL_R + 9 && d > 0) {
        const nx = (b.x - cx) / d, ny = (b.y - cy) / d;
        b.x = cx + nx * (BALL_R + 9); b.y = cy + ny * (BALL_R + 9);
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) { b.vx -= 1.35 * vn * nx; b.vy -= 1.35 * vn * ny; }
        const swinging = (side === 'left' && f.swing < -3) || (side === 'right' && f.swing > 3);
        if (swinging) {
          b.vy = Math.min(b.vy, -620);
          b.vx += side === 'left' ? 280 : -280;
          if (b.vy > -620) b.vy = -620;
        }
      }
    }
    }
    // ball fell back down the plunger lane: catch it and let the player launch again
    if (b.x > 1105 && b.y > 600 && b.vy > -50) { resetBall(); return events; }
    // drain
    if (b.y - BALL_R > 705) {
      state.balls--;
      state.banner = 1.4; state.bannerText = state.balls > 0 ? `BALL DRAINED — ${state.balls} LEFT` : '';
      state.flash = 0.3; events |= 16;
      burst(b.x, 690, '#ff5d7a', 16, 260);
      if (state.balls <= 0) { state.dead = true; events |= 32; }
      else resetBall();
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
  function drawBumper(c) {
    ctx.save(); ctx.translate(c.x, c.y);
    if (c.flash > 0) { ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 30; }
    const g = ctx.createRadialGradient(-8, -10, 4, 0, 0, c.r);
    g.addColorStop(0, c.flash > 0 ? '#fff3b0' : '#ff9df5');
    g.addColorStop(0.55, '#c026d3');
    g.addColorStop(1, '#701a75');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, c.r, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, c.r - 6, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `800 13px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('+100', 0, 1);
    ctx.restore();
  }
  function drawSling(s) {
    ctx.save(); ctx.translate(s.x, s.y);
    if (s.flash > 0) { ctx.shadowColor = '#ff5df2'; ctx.shadowBlur = 24; }
    ctx.fillStyle = s.flash > 0 ? '#ff8ef5' : '#7c3aed';
    ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(30, 26); ctx.lineTo(-30, 26); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `800 12px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('+50', 0, 6);
    ctx.restore();
  }
  function drawFlipper(side, f) {
    const def = FLIP[side];
    ctx.save(); ctx.translate(def.px, def.py); ctx.rotate(f.angle);
    const g = ctx.createLinearGradient(0, -9, 0, 9);
    g.addColorStop(0, '#ffe066'); g.addColorStop(0.5, '#f59e0b'); g.addColorStop(1, '#b45309');
    ctx.fillStyle = g; rr(0, -9, FLIP_LEN, 18, 9); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; rr(0, -9, FLIP_LEN, 18, 9); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#e5e7eb'; ctx.beginPath(); ctx.arc(def.px, def.py, 11, 0, TAU); ctx.fill();
    ctx.fillStyle = '#6b7280'; ctx.beginPath(); ctx.arc(def.px, def.py, 5, 0, TAU); ctx.fill();
  }
  function draw(state, screen, best) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    const bg = ctx.createLinearGradient(0, 0, 0, FIELD.h);
    bg.addColorStop(0, '#050514'); bg.addColorStop(0.6, '#12082e'); bg.addColorStop(1, '#1e0b3d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, cw, ch);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    // stars
    for (const s of state.stars) {
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(state.time * 0.7 + s.tw));
      ctx.fillStyle = '#dbeafe'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // nebula blobs
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#7c3aed'; ctx.beginPath(); ctx.arc(240, 140, 130, 0, TAU); ctx.fill();
    ctx.fillStyle = '#db2777'; ctx.beginPath(); ctx.arc(1060, 560, 150, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    // table body: ellipse-topped slab
    ctx.beginPath();
    const cx = 690, cy = 300, rx = 530, ry = 260;
    for (let deg = 180; deg >= 0; deg -= 6) {
      const a = (deg * Math.PI) / 180;
      const x = cx + rx * Math.cos(a), y = cy - ry * Math.sin(a);
      if (deg === 180) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.lineTo(1220, 660); ctx.lineTo(1100, 660); ctx.lineTo(1100, 560);
    ctx.lineTo(742, 628); ctx.lineTo(538, 628); ctx.lineTo(160, 560); ctx.closePath();
    const tableGrad = ctx.createLinearGradient(0, 40, 0, 700);
    tableGrad.addColorStop(0, '#1b1445'); tableGrad.addColorStop(1, '#0d0a26');
    ctx.fillStyle = tableGrad; ctx.fill();
    ctx.strokeStyle = '#4c1d95'; ctx.lineWidth = 4; ctx.stroke();
    // table edge glow
    ctx.strokeStyle = 'rgba(139,92,246,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let deg = 180; deg >= 0; deg -= 6) {
      const a = (deg * Math.PI) / 180;
      const x = cx + rx * Math.cos(a), y = cy - ry * Math.sin(a);
      if (deg === 180) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // plunger lane guide + spring
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(1100, 160); ctx.lineTo(1100, 655); ctx.stroke();
    if (state.ballState === 'plunger') {
      const h = 34 + state.charge * 40;
      ctx.strokeStyle = '#a78bfa'; ctx.lineWidth = 4;
      ctx.beginPath();
      for (let y = 700; y > 700 - h; y -= 8) ctx.lineTo(1160 + (y % 16 === 0 ? 6 : -6), y);
      ctx.stroke();
    }
    // bumpers + slings
    for (const c of state.bumpers) drawBumper(c);
    for (const s of state.slings) drawSling(s);
    // center star decoration
    ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = '#fbbf24';
    ctx.font = `800 20px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText('★ COSMIC ★', 640, 420); ctx.restore();
    // flippers
    drawFlipper('left', state.flippers.left);
    drawFlipper('right', state.flippers.right);
    // ball
    const b = state.ball;
    ctx.save(); ctx.shadowColor = '#7df9ff'; ctx.shadowBlur = 18;
    const bg2 = ctx.createRadialGradient(b.x - 4, b.y - 5, 2, b.x, b.y, BALL_R);
    bg2.addColorStop(0, '#ffffff'); bg2.addColorStop(0.5, '#7df9ff'); bg2.addColorStop(1, '#0369a1');
    ctx.fillStyle = bg2; ctx.beginPath(); ctx.arc(b.x, b.y, BALL_R, 0, TAU); ctx.fill();
    ctx.restore();
    // particles
    for (const p of state.particles) { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    // charge bar
    if (state.ballState === 'plunger' && screen === 'play') {
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; rr(1130, 60, 60, 300, 8); ctx.fill();
      const ch = 280 * state.charge;
      const cg = ctx.createLinearGradient(0, 340, 0, 60);
      cg.addColorStop(0, '#22c55e'); cg.addColorStop(0.6, '#eab308'); cg.addColorStop(1, '#ef4444');
      ctx.fillStyle = cg; rr(1136, 354 - ch, 48, ch, 6); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `800 15px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillText('POWER', 1160, 52);
      ctx.font = `600 14px ${FONT}`; ctx.fillStyle = '#c4b5fd';
      ctx.fillText('HOLD SPACE', 1160, 392);
    }
    drawHud(state, best);
    if (state.banner > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.banner);
      ctx.fillStyle = '#ffd23f'; ctx.font = `800 40px ${FONT}`; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 14;
      ctx.fillText(state.bannerText, 640, 470); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    if (state.flash > 0) { ctx.fillStyle = `rgba(255,60,90,${state.flash})`; ctx.fillRect(0, 0, FIELD.w, FIELD.h); }
    if (screen === 'title') drawTitle(state, best);
    if (screen === 'paused') drawPanel('PAUSED', 'Press P or Space to resume');
    if (screen === 'over') drawOver(state, best);
    ctx.restore();
  }
  function drawHud(state, best) {
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 32px ${FONT}`;
    ctx.fillText(`SCORE ${state.score}`, 24, 42);
    ctx.font = `600 19px ${FONT}`; ctx.fillStyle = '#9aa3c7';
    ctx.fillText(`BEST ${Math.max(best, state.score)}`, 24, 70);
    ctx.textAlign = 'right'; ctx.fillStyle = '#f2f5ff'; ctx.font = `800 24px ${FONT}`;
    ctx.fillText('●'.repeat(Math.max(0, state.balls)) + '○'.repeat(Math.max(0, MAX_BALLS - state.balls)) + '  BALLS', FIELD.w - 24, 40);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 17px ${FONT}`;
    ctx.fillText('Z / ← left flipper   •   M / → right flipper   •   SPACE launch   •   P pause', FIELD.w - 24, 70);
    // touch zones hint
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.font = `600 15px ${FONT}`;
    ctx.fillText('◀ TAP LEFT', 340, 700); ctx.fillText('TAP RIGHT ▶', 940, 700);
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(2,4,18,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#120a33'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#7c3aed'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(840, 480);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#c084fc'; ctx.font = `800 66px ${FONT}`; ctx.shadowColor = '#a855f7'; ctx.shadowBlur = 24;
    ctx.fillText('COSMIC PINBALL', FIELD.w / 2, p.y + 98); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f2f5ff'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('Neon pinball among the stars.', FIELD.w / 2, p.y + 156);
    ctx.fillText('Bumpers pay 100, slingshots pay 50.', FIELD.w / 2, p.y + 190);
    ctx.fillStyle = '#ff8ef5'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Don\'t let the ball slip through the middle — 3 balls per game.', FIELD.w / 2, p.y + 226);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Z / ← left flipper  •  M / → right flipper', FIELD.w / 2, p.y + 282);
    ctx.fillText('Hold SPACE to charge the plunger, release to launch', FIELD.w / 2, p.y + 314);
    ctx.fillText('Tap the left or right side of the screen on touch devices', FIELD.w / 2, p.y + 346);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO PLAY', FIELD.w / 2, p.y + 398);
    if (best > 0) { ctx.fillStyle = '#9aa3c7'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 434); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(720, 470); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 62px ${FONT}`; ctx.fillText('GAME OVER', FIELD.w / 2, p.y + 94);
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 166);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}`, FIELD.w / 2, p.y + 212);
    ctx.fillText('The stars keep your high score. Beat it next time.', FIELD.w / 2, p.y + 246);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO PLAY AGAIN', FIELD.w / 2, p.y + 314);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: flip a fraction early — the ball meets the flipper on the way up.', FIELD.w / 2, p.y + 356);
  }
  return { draw };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  if (name === 'play') {
    st.ballState = 'play'; st.ball = { x: 640, y: 300, vx: -160, vy: 260 };
    st.bumpers[0].flash = 0.25; st.bumpers[2].flash = 0.25;
    st.score = 450; st.balls = 3;
    for (let i = 0; i < 20 / STEP; i++) world.step(STEP, { leftFlip: false, rightFlip: false, charge: false, release: false, launchTap: false });
    st.score = 450; st.balls = 3;
    return { screen: SCREEN_PLAY, best: 450 };
  }
  const isEnd = name === 'end';
  const limit = isEnd ? 400 : 25;
  for (let i = 0; i < limit / STEP; i++) {
    world.step(STEP, { leftFlip: i % 120 < 6, rightFlip: i % 150 < 6, charge: i < 60, release: i === 60, launchTap: false });
    if (st.dead) break;
  }
  if (isEnd && !st.dead) { st.balls = 0; st.dead = true; st.score = 1250; }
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, balls: world.state.balls, ballState: world.state.ballState, ballX: Math.round(world.state.ball.x), ballY: Math.round(world.state.ball.y), dead: world.state.dead });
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
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Pinball. Hold Space to charge the plunger.'); }
  function endGame() { screen = SCREEN_OVER; window.__screen = screen; audio.play('over'); if (world.state.score > best) { best = world.state.score; saveBest(best); } announce(`Game over. Score ${world.state.score}. Best ${best}.`); }
  function frame(now) {
    requestAnimationFrame(frame);
    acc += Math.min((now - last) / 1000, 0.25); last = now;
    const actions = input.takeActions();
    if (actions & 1) audio.unlock();
    if ((actions & 8)) audio.play('flip');
    if ((actions & 16)) audio.play('flip');
    if ((actions & 1) && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if ((actions & 2) && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); }
    else if ((actions & 2) && screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; announce('Playing.'); }
    else if ((actions & 1) && screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; }
    else if ((actions & 4) && (screen === SCREEN_PLAY || screen === SCREEN_OVER)) startGame();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      const stepInput = screen === SCREEN_PLAY
        ? { leftFlip: input.leftFlip(), rightFlip: input.rightFlip(), charge: input.spaceHeld(), release: Boolean(actions & 32), launchTap: input.takeLaunchTap() }
        : { leftFlip: false, rightFlip: false, charge: false, release: false, launchTap: false };
      while (acc >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        const ev = world.step(STEP, stepInput);
        if (ev & 2) audio.play('bumper');
        if (ev & 4) audio.play('sling');
        if (ev & 8) audio.play('launch');
        if (ev & 16) audio.play('drain');
        if (world.state.dead) endGame();
        acc -= STEP;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Cosmic Pinball. Press Space or click to play.');
  requestAnimationFrame(frame);
}
