// NEON COURIER — top-down driving delivery. You drive a hover-cab through
// the neon city: pick up the fare where the green beacon waits, then race
// the gold beacon before the meter runs out. Traffic never stops — a crash
// costs a life and your streak. Every 5 deliveries the shift rises: denser
// traffic, tighter meters, bigger fares. One file, no libraries, no
// network. ?seed=N fixes the city. ?shot=start|play|rush|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const MAX_LIVES = 3;
const BEST_KEY = 'neon-courier.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
// roads: vertical lanes and horizontal lanes; buildings fill the blocks
const V_ROADS = [160, 480, 800, 1120];
const H_ROADS = [150, 360, 570];
const ROAD_W = 92;
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  pickup: { type: 'sine', from: 660, to: 990, gain: 0.07, time: 0.12 },
  deliver: { type: 'triangle', from: 523, to: 1568, gain: 0.09, time: 0.3 },
  crash: { type: 'sawtooth', from: 220, to: 50, gain: 0.12, time: 0.4 },
  tick: { type: 'square', from: 1200, to: 1200, gain: 0.03, time: 0.05 },
  shift: { type: 'triangle', from: 392, to: 784, gain: 0.09, time: 0.35 },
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
  const keys = new Set(); let actions = 0;
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'Enter') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousedown', () => { actions |= 1; });
  return {
    drive() {
      return {
        up: keys.has('ArrowUp') || keys.has('KeyW'),
        down: keys.has('ArrowDown') || keys.has('KeyS'),
        left: keys.has('ArrowLeft') || keys.has('KeyA'),
        right: keys.has('ArrowRight') || keys.has('KeyD'),
      };
    },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
function onRoad(x, y) {
  for (const rx of V_ROADS) if (Math.abs(x - rx) < ROAD_W / 2) return true;
  for (const ry of H_ROADS) if (Math.abs(y - ry) < ROAD_W / 2) return true;
  return false;
}
function randomRoadPoint(random) {
  // a point on a random road (not too close to the edges)
  if (random() < 0.5) {
    const rx = V_ROADS[Math.floor(random() * V_ROADS.length)];
    return { x: rx + (random() - 0.5) * 40, y: 70 + random() * (FIELD.h - 140) };
  }
  const ry = H_ROADS[Math.floor(random() * H_ROADS.length)];
  return { x: 70 + random() * (FIELD.w - 140), y: ry + (random() - 0.5) * 40 };
}
function createWorld(random) {
  const state = {
    cab: { x: 480, y: 360, angle: -Math.PI / 2, speed: 0 },
    traffic: [], particles: [], floats: [],
    score: 0, deliveries: 0, streak: 0, bestStreak: 0, lives: MAX_LIVES,
    shift: 1, phase: 'pickup', // pickup | dropoff
    target: { x: 800, y: 150 }, fareTime: 25, fareMax: 25, fareBase: 100,
    time: 0, invuln: 0, flash: 0, banner: 0, bannerText: '',
    dead: false, lastTick: -1, buildings: [],
  };
  // buildings: lit-window rectangles inside each block
  for (const rx of [...V_ROADS, FIELD.w + 40]) {
    for (const ry of [...H_ROADS, FIELD.h + 40]) {
      // blocks are the spaces between roads; place a building per block corner
    }
  }
  // buildings sit strictly between the roads: road spans are
  // V: 114-206, 434-526, 754-846, 1074-1166; H: 104-196, 314-406, 524-616.
  const blockXRanges = [[0, 114], [206, 434], [526, 754], [846, 1074], [1166, 1280]];
  const blockYRanges = [[0, 104], [196, 314], [406, 524], [616, 720]];
  for (const [x0, x1] of blockXRanges) {
    for (const [y0, y1] of blockYRanges) {
      const bx = x0 + 12, by = y0 + 10;
      const bw = x1 - x0 - 24, bh = y1 - y0 - 20;
      if (bw < 30 || bh < 30) continue;
      const windows = [];
      for (let k = 0; k < Math.floor(bw * bh / 2600); k++) {
        windows.push({ x: bx + 8 + random() * (bw - 16), y: by + 8 + random() * (bh - 16), lit: random() < 0.55, hue: random() });
      }
      state.buildings.push({ x: bx, y: by, w: bw, h: bh, windows, hue: 220 + random() * 60 });
    }
  }
  function newFare() {
    const t = randomRoadPoint(random);
    // keep the pickup away from the cab
    if (Math.hypot(t.x - state.cab.x, t.y - state.cab.y) < 260) { t.x = FIELD.w - t.x; t.y = FIELD.h - t.y; }
    state.target = t; state.phase = 'pickup';
    state.fareMax = Math.max(12, 26 - state.shift);
    state.fareTime = state.fareMax;
    state.fareBase = 100 + 25 * state.shift;
  }
  function newDestination() {
    let t = randomRoadPoint(random);
    let guard = 0;
    while (Math.hypot(t.x - state.cab.x, t.y - state.cab.y) < 300 && guard++ < 8) t = randomRoadPoint(random);
    state.target = t; state.phase = 'dropoff';
    state.fareMax = Math.max(12, 26 - state.shift);
    state.fareTime = state.fareMax;
  }
  function spawnTraffic(n) {
    state.traffic = [];
    const colors = ['#ff5d7a', '#7df9ff', '#ffd23f', '#b678ff', '#ff8a3d'];
    for (let i = 0; i < n; i++) {
      const vertical = random() < 0.5;
      let x, y, vx, vy;
      if (vertical) {
        x = V_ROADS[Math.floor(random() * V_ROADS.length)] + (random() < 0.5 ? -18 : 18);
        y = random() * FIELD.h;
        // keep the spawn clear of the cab
        if (Math.hypot(x - state.cab.x, y - state.cab.y) < 140) y = (y + 320) % FIELD.h;
        vy = (90 + random() * 60) * (random() < 0.5 ? 1 : -1); vx = 0;
      } else {
        y = H_ROADS[Math.floor(random() * H_ROADS.length)] + (random() < 0.5 ? -18 : 18);
        x = random() * FIELD.w;
        if (Math.hypot(x - state.cab.x, y - state.cab.y) < 140) x = (x + 420) % FIELD.w;
        vx = (90 + random() * 60) * (random() < 0.5 ? 1 : -1); vy = 0;
      }
      state.traffic.push({ x, y, vx, vy, color: colors[i % colors.length], w: 34, h: 20 });
    }
  }
  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) { const a = random() * TAU, sp = speed * (0.3 + random() * 0.9); state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.4 + random() * 0.5, max: 0.9, color, r: 1.5 + random() * 3 }); }
  }
  function floatText(x, y, text, color) { state.floats.push({ x, y, text, color, life: 1.2 }); }
  function crash() {
    if (state.invuln > 0 || state.dead) return 0;
    state.lives--; state.invuln = 2.0; state.flash = 0.35; state.streak = 0;
    state.cab.speed = 0;
    burst(state.cab.x, state.cab.y, '#ff5d7a', 18, 260);
    state.banner = 1.4; state.bannerText = 'CRASH!';
    if (state.lives <= 0) { state.dead = true; return 512 + 1024; }
    return 512;
  }
  function deliver() {
    const tip = Math.round(state.fareTime * 10);
    const gained = state.fareBase + tip + state.streak * 25;
    state.score += gained; state.deliveries++; state.streak++;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    floatText(state.cab.x, state.cab.y - 30, `+${gained}  (TIP ${tip})`, '#ffd23f');
    burst(state.target.x, state.target.y, '#ffd23f', 16, 240);
    if (state.deliveries % 5 === 0) {
      state.shift++;
      state.banner = 2.0; state.bannerText = `SHIFT ${state.shift} — HEAVIER TRAFFIC`;
      spawnTraffic(6 + state.shift * 2);
      newFare();
      return 256 + 64;
    }
    newFare();
    return 256;
  }
  // events: 1 tick, 2 unused, 4 unused, 8 unused, 16 unused, 32 unused,
  // 64 shift, 128 pickup, 256 deliver, 512 crash, 1024 game over
  function step(dt, input) {
    state.time += dt;
    if (state.flash > 0) state.flash -= dt;
    if (state.banner > 0) state.banner -= dt;
    if (state.invuln > 0) state.invuln -= dt;
    for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 120 * dt; p.life -= dt; }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const f of state.floats) { f.y -= 30 * dt; f.life -= dt; }
    state.floats = state.floats.filter((f) => f.life > 0);
    if (state.dead) return 0;
    let events = 0;
    const cab = state.cab;
    // --- driving ---
    const accel = 340, maxSpeed = 340, brake = 520;
    if (input.up) cab.speed += accel * dt;
    if (input.down) cab.speed -= (cab.speed > 0 ? brake : accel * 0.6) * dt;
    if (!input.up && !input.down) cab.speed -= Math.sign(cab.speed) * 140 * dt;
    cab.speed = Math.max(-140, Math.min(maxSpeed, cab.speed));
    if (Math.abs(cab.speed) < 4 && !input.up && !input.down) cab.speed = 0;
    const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    cab.angle += steer * 2.6 * dt * Math.min(1, Math.abs(cab.speed) / 120) * Math.sign(cab.speed || 1);
    const nx = cab.x + Math.cos(cab.angle) * cab.speed * dt;
    const ny = cab.y + Math.sin(cab.angle) * cab.speed * dt;
    // buildings block: try the full move, then slide along one axis, else stop
    const blockedAt = (x, y) => {
      if (onRoad(x, y)) return false;
      for (const b of state.buildings) {
        if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return true;
      }
      return false;
    };
    if (!blockedAt(nx, ny)) { cab.x = nx; cab.y = ny; }
    else if (!blockedAt(nx, cab.y)) { cab.x = nx; }
    else if (!blockedAt(cab.x, ny)) { cab.y = ny; }
    else { cab.speed *= 0.5; }
    cab.x = Math.max(16, Math.min(FIELD.w - 16, cab.x));
    cab.y = Math.max(16, Math.min(FIELD.h - 16, cab.y));
    // --- traffic ---
    const speedMul = 1 + (state.shift - 1) * 0.08;
    for (const t of state.traffic) {
      t.x += t.vx * speedMul * dt; t.y += t.vy * speedMul * dt;
      if (t.x < -50) t.x = FIELD.w + 40; if (t.x > FIELD.w + 50) t.x = -40;
      if (t.y < -50) t.y = FIELD.h + 40; if (t.y > FIELD.h + 50) t.y = -40;
      if (Math.abs(t.x - cab.x) < 26 && Math.abs(t.y - cab.y) < 26) events |= crash();
    }
    if (state.dead) return events | 1024;
    // --- fare timer ---
    state.fareTime -= dt;
    const secLeft = Math.ceil(state.fareTime);
    if (secLeft <= 5 && secLeft !== state.lastTick) { state.lastTick = secLeft; events |= 1; }
    if (state.fareTime <= 0) {
      // meter ran out: the fare walks away, streak breaks
      state.streak = 0;
      state.banner = 1.6; state.bannerText = 'FARE LOST — METER RAN OUT';
      newFare();
    }
    // --- pickup / dropoff ---
    const d = Math.hypot(state.target.x - cab.x, state.target.y - cab.y);
    if (d < 42) {
      if (state.phase === 'pickup') {
        state.phase = 'dropoff';
        newDestination();
        burst(cab.x, cab.y, '#3dff9e', 12, 200);
        events |= 128;
      } else {
        events |= deliver();
      }
    }
    if (state.dead) events |= 1024;
    return events;
  }
  function reset() {
    state.cab = { x: 480, y: 360, angle: -Math.PI / 2, speed: 0 };
    state.traffic = []; state.particles = []; state.floats = [];
    state.score = 0; state.deliveries = 0; state.streak = 0; state.bestStreak = 0;
    state.lives = MAX_LIVES; state.shift = 1; state.time = 0;
    state.invuln = 2.0; state.flash = 0; state.banner = 0; state.bannerText = '';
    state.dead = false; state.lastTick = -1; state.autoPath = null; state.autoKey = ''; state.autoTKey = '';
    spawnTraffic(8);
    newFare();
  }
  reset();
  return { state, reset, step, spawnTraffic, newFare };
}
function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function drawCar(x, y, angle, color, isCab) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(-16, -10, 36, 24);
    ctx.fillStyle = color;
    rr(-18, -11, 36, 22, 6); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(-4, -9, 12, 18);
    ctx.fillStyle = '#0a0a14';
    ctx.fillRect(8, -8, 6, 6); ctx.fillRect(8, 2, 6, 6);
    if (isCab) {
      ctx.fillStyle = '#ffe9a0'; ctx.shadowColor = '#ffe9a0'; ctx.shadowBlur = 12;
      ctx.fillRect(18, -9, 3, 5); ctx.fillRect(18, 4, 3, 5);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#111'; ctx.font = `800 11px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillText('TAXI', -1, 4);
    }
    ctx.restore();
  }
  function draw(state, screen, best) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#0a0a18'; ctx.fillRect(0, 0, cw, ch);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    // ground
    ctx.fillStyle = '#0d0d1f'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    // roads
    ctx.fillStyle = '#1c1c30';
    for (const rx of V_ROADS) ctx.fillRect(rx - ROAD_W / 2, 0, ROAD_W, FIELD.h);
    for (const ry of H_ROADS) ctx.fillRect(0, ry - ROAD_W / 2, FIELD.w, ROAD_W);
    // road edge glow
    ctx.strokeStyle = 'rgba(125,249,255,0.25)'; ctx.lineWidth = 2;
    for (const rx of V_ROADS) { ctx.beginPath(); ctx.moveTo(rx - ROAD_W / 2, 0); ctx.lineTo(rx - ROAD_W / 2, FIELD.h); ctx.moveTo(rx + ROAD_W / 2, 0); ctx.lineTo(rx + ROAD_W / 2, FIELD.h); ctx.stroke(); }
    for (const ry of H_ROADS) { ctx.beginPath(); ctx.moveTo(0, ry - ROAD_W / 2); ctx.lineTo(FIELD.w, ry - ROAD_W / 2); ctx.moveTo(0, ry + ROAD_W / 2); ctx.lineTo(FIELD.w, ry + ROAD_W / 2); ctx.stroke(); }
    // centre dashes
    ctx.strokeStyle = 'rgba(255,210,63,0.5)'; ctx.lineWidth = 3; ctx.setLineDash([18, 22]);
    for (const rx of V_ROADS) { ctx.beginPath(); ctx.moveTo(rx, 0); ctx.lineTo(rx, FIELD.h); ctx.stroke(); }
    for (const ry of H_ROADS) { ctx.beginPath(); ctx.moveTo(0, ry); ctx.lineTo(FIELD.w, ry); ctx.stroke(); }
    ctx.setLineDash([]);
    // buildings
    for (const b of state.buildings) {
      ctx.fillStyle = `hsl(${b.hue}, 40%, 16%)`;
      rr(b.x, b.y, b.w, b.h, 6); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1.5; rr(b.x, b.y, b.w, b.h, 6); ctx.stroke();
      for (const w of b.windows) {
        ctx.fillStyle = w.lit ? `hsla(${w.hue * 360}, 90%, 65%, 0.9)` : 'rgba(255,255,255,0.07)';
        ctx.fillRect(w.x, w.y, 7, 9);
      }
    }
    // target beacon
    const t = state.target;
    const bob = Math.sin(state.time * 4) * 5;
    const tColor = state.phase === 'pickup' ? '#3dff9e' : '#ffd23f';
    ctx.save(); ctx.shadowColor = tColor; ctx.shadowBlur = 22;
    ctx.strokeStyle = tColor; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(t.x, t.y + bob, 26, 0, TAU); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = tColor;
    ctx.beginPath(); ctx.moveTo(t.x, t.y - 14 + bob); ctx.lineTo(t.x + 10, t.y + 4 + bob); ctx.lineTo(t.x - 10, t.y + 4 + bob); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = tColor; ctx.font = `800 15px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(state.phase === 'pickup' ? 'PICK UP' : 'DROP OFF', t.x, t.y - 34 + bob);
    // traffic
    for (const tr of state.traffic) {
      const angle = tr.vx !== 0 ? (tr.vx > 0 ? 0 : Math.PI) : (tr.vy > 0 ? Math.PI / 2 : -Math.PI / 2);
      drawCar(tr.x, tr.y, angle, tr.color, false);
    }
    // cab (blink while invulnerable)
    if (!(state.invuln > 0 && Math.floor(state.time * 10) % 2 === 0)) {
      drawCar(state.cab.x, state.cab.y, state.cab.angle, '#ff5d7a', true);
      // headlight cone
      ctx.save(); ctx.translate(state.cab.x, state.cab.y); ctx.rotate(state.cab.angle);
      const grad = ctx.createLinearGradient(20, 0, 130, 0);
      grad.addColorStop(0, 'rgba(255,233,160,0.20)'); grad.addColorStop(1, 'rgba(255,233,160,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.moveTo(20, -8); ctx.lineTo(130, -42); ctx.lineTo(130, 42); ctx.lineTo(20, 8); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // particles + floats
    for (const p of state.particles) { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    for (const f of state.floats) { ctx.globalAlpha = Math.min(1, f.life); ctx.fillStyle = f.color; ctx.font = `800 18px ${FONT}`; ctx.fillText(f.text, f.x, f.y); }
    ctx.globalAlpha = 1;
    drawHud(state, best);
    if (state.banner > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.banner);
      ctx.fillStyle = '#ffd23f'; ctx.font = `800 40px ${FONT}`; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 16;
      ctx.fillText(state.bannerText, FIELD.w / 2, 120); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    if (state.flash > 0) { ctx.fillStyle = `rgba(255,40,40,${state.flash})`; ctx.fillRect(0, 0, FIELD.w, FIELD.h); }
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
    ctx.fillText(`BEST ${Math.max(best, state.score)}   SHIFT ${state.shift}   DELIVERIES ${state.deliveries}   STREAK ${state.streak}`, 24, 70);
    ctx.textAlign = 'right'; ctx.fillStyle = '#f2f5ff'; ctx.font = `800 24px ${FONT}`;
    const target = state.phase === 'pickup' ? 'PICK UP THE FARE' : 'DELIVER TO THE GOLD BEACON';
    ctx.fillText(target, FIELD.w - 24, 40);
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 24px ${FONT}`;
    ctx.fillText('♥'.repeat(Math.max(0, state.lives)) + '♡'.repeat(Math.max(0, MAX_LIVES - state.lives)), FIELD.w - 24, 70);
    // fare meter
    const mw = 420, mx = FIELD.w / 2 - mw / 2, my = 92;
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; rr(mx - 8, my - 22, mw + 16, 34, 10); ctx.fill();
    ctx.fillStyle = state.fareTime < 6 ? '#ff5d3d' : '#3dff9e';
    rr(mx, my - 14, mw * Math.max(0, state.fareTime / state.fareMax), 18, 9); ctx.fill();
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 17px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText(`METER ${Math.ceil(Math.max(0, state.fareTime))}s  •  FARE ${state.fareBase}`, FIELD.w / 2, my + 26);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 17px ${FONT}`;
    ctx.fillText('↑ accelerate  •  ↓ brake  •  ← → steer  •  P pause', 24, FIELD.h - 20);
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(2,8,20,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#0d0d1f'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#ff5d7a'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(840, 480);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 64px ${FONT}`; ctx.shadowColor = '#ff2e88'; ctx.shadowBlur = 24;
    ctx.fillText('NEON COURIER', FIELD.w / 2, p.y + 96); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f2f5ff'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('Drive the hover-cab. Beat the meter. Mind the traffic.', FIELD.w / 2, p.y + 152);
    ctx.fillText('Green beacon: pick up the fare. Gold beacon: drop them off.', FIELD.w / 2, p.y + 186);
    ctx.fillStyle = '#ffd23f'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Fast deliveries pay a tip. Clean streaks pay a bonus.', FIELD.w / 2, p.y + 228);
    ctx.fillStyle = '#ff5d7a'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('A crash costs a life and your streak. The meter waits for no one.', FIELD.w / 2, p.y + 260);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('↑ accelerate  •  ↓ brake / reverse  •  ← → steer', FIELD.w / 2, p.y + 306);
    ctx.fillText('Every 5 deliveries the shift rises: more traffic, tighter meters.', FIELD.w / 2, p.y + 338);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO DRIVE', FIELD.w / 2, p.y + 392);
    if (best > 0) { ctx.fillStyle = '#9aa3c7'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 428); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(720, 480); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 60px ${FONT}`; ctx.fillText('CAB TOTALLED', FIELD.w / 2, p.y + 92);
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 164);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  Deliveries ${state.deliveries}  •  Best streak ${state.bestStreak}`, FIELD.w / 2, p.y + 210);
    ctx.fillText(`Reached shift ${state.shift}`, FIELD.w / 2, p.y + 244);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO DRIVE AGAIN', FIELD.w / 2, p.y + 312);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: brake before the corner — the cab drifts wide at speed.', FIELD.w / 2, p.y + 354);
  }
  return { draw, fit };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
// Road-following autopilot (for the screenshot scenes): BFS over the
// intersection graph, then drive the waypoints in order.
function nearestRoadPoint(x, y) {
  let best = null, bd = Infinity;
  for (const rx of V_ROADS) { const d = Math.abs(x - rx); if (d < bd) { bd = d; best = { x: rx, y }; } }
  for (const ry of H_ROADS) { const d = Math.abs(y - ry); if (d < bd) { bd = d; best = { x, y: ry }; } }
  return best;
}
function nearestIntersection(x, y) {
  let bi = 0, bj = 0, bd = Infinity;
  for (let i = 0; i < V_ROADS.length; i++) for (let j = 0; j < H_ROADS.length; j++) {
    const d = Math.hypot(x - V_ROADS[i], y - H_ROADS[j]);
    if (d < bd) { bd = d; bi = i; bj = j; }
  }
  return { i: bi, j: bj, x: V_ROADS[bi], y: H_ROADS[bj] };
}
function planRoute(world) {
  const st = world.state;
  const start = nearestIntersection(st.cab.x, st.cab.y);
  const goal = nearestIntersection(st.target.x, st.target.y);
  const key = `${start.i},${start.j}>${goal.i},${goal.j}`;
  const tKey = `${Math.round(st.target.x)},${Math.round(st.target.y)}`;
  if (st.autoPath && st.autoKey === key && st.autoTKey === tKey) return st.autoPath;
  // BFS on the intersection grid
  const prev = new Map();
  const seen = new Set([`${start.i},${start.j}`]);
  const queue = [[start.i, start.j]];
  while (queue.length) {
    const [i, j] = queue.shift();
    if (i === goal.i && j === goal.j) break;
    for (const [ni, nj] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) {
      if (ni < 0 || ni >= V_ROADS.length || nj < 0 || nj >= H_ROADS.length) continue;
      const k = `${ni},${nj}`;
      if (seen.has(k)) continue;
      seen.add(k); prev.set(k, `${i},${j}`); queue.push([ni, nj]);
    }
  }
  const path = [];
  let cur = `${goal.i},${goal.j}`;
  const nodes = [];
  while (cur) { nodes.unshift(cur); cur = prev.get(cur); }
  // nodes[0] should be the start; if BFS failed, nodes is just the goal
  for (const n of nodes.slice(1)) {
    const [i, j] = n.split(',').map(Number);
    path.push({ x: V_ROADS[i], y: H_ROADS[j] });
  }
  path.push({ x: st.target.x, y: st.target.y });
  st.autoPath = path; st.autoKey = key; st.autoTKey = tKey;
  return path;
}
function autopilotInput(world) {
  const st = world.state;
  const cab = st.cab;
  let wp = null;
  if (!onRoad(cab.x, cab.y)) wp = nearestRoadPoint(cab.x, cab.y);
  else {
    const path = planRoute(world);
    // drop reached waypoints
    while (path.length > 1 && Math.hypot(path[0].x - cab.x, path[0].y - cab.y) < 34) path.shift();
    wp = path[0];
  }
  if (!wp) return { up: false, down: false, left: false, right: false };
  const dx = wp.x - cab.x, dy = wp.y - cab.y;
  const want = Math.atan2(dy, dx);
  let diff = want - cab.angle;
  while (diff > Math.PI) diff -= TAU;
  while (diff < -Math.PI) diff += TAU;
  return {
    // drive forward while turning at low speed, or the cab can never
    // start a turn from a standstill
    up: Math.abs(diff) < 1.2 || Math.abs(cab.speed) < 60,
    down: Math.abs(diff) > 2.4 && Math.abs(cab.speed) >= 60,
    left: diff < -0.08,
    right: diff > 0.08,
  };
}
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  if (name === 'rush') {
    st.shift = 3; world.spawnTraffic(12);
    for (let i = 0; i < 12 / STEP; i++) world.step(STEP, autopilotInput(world));
    return { screen: SCREEN_PLAY, best: st.score };
  }
  if (name === 'end') {
    for (let i = 0; i < 45 / STEP; i++) {
      // reckless autopilot: full speed, no steering — crashes pile up
      world.step(STEP, { up: true, down: false, left: false, right: false });
      if (st.dead) break;
    }
    if (!st.dead) { st.lives = 0; st.dead = true; st.score = 1240; st.deliveries = 6; st.bestStreak = 3; st.shift = 2; }
    return { screen: SCREEN_OVER, best: st.score };
  }
  for (let i = 0; i < 12 / STEP; i++) world.step(STEP, autopilotInput(world));
  return { screen: SCREEN_PLAY, best: st.score };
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, deliveries: world.state.deliveries, lives: world.state.lives, shift: world.state.shift, phase: world.state.phase, fareTime: Math.round(world.state.fareTime), speed: Math.round(world.state.cab.speed), dead: world.state.dead });
window.__world = world;
if (shot) {
  const scene = stageShot(shot, world);
  world.state.flash = 0; // a hit flash from staging must not tint the shot
  window.__screen = scene.screen;
  let painted = 0;
  (function paint() { renderer.draw(world.state, scene.screen, scene.best); if (++painted < 2) requestAnimationFrame(paint); else window.__shotReady = true; })();
} else {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE, best = readBest(), acc = 0, last = performance.now();
  window.__screen = screen;
  const announce = (m) => { status.textContent = m; };
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Drive. Pick up the fare.'); }
  function endGame() { screen = SCREEN_OVER; window.__screen = screen; audio.play('over'); if (world.state.score > best) { best = world.state.score; saveBest(best); } announce(`Game over. Score ${world.state.score}. Best ${best}.`); }
  function frame(now) {
    requestAnimationFrame(frame);
    acc += Math.min((now - last) / 1000, 0.25); last = now;
    const actions = input.takeActions();
    if (actions & 1) audio.unlock();
    if ((actions & 1) && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if ((actions & 2) && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); }
    else if ((actions & 2) && screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; announce('Playing.'); }
    else if ((actions & 4) && (screen === SCREEN_PLAY || screen === SCREEN_OVER)) startGame();
    if (screen === SCREEN_PLAY) {
      while (acc >= STEP && screen === SCREEN_PLAY) {
        const ev = world.step(STEP, input.drive());
        if (ev & 1) audio.play('tick');
        if (ev & 64) audio.play('shift');
        if (ev & 128) audio.play('pickup');
        if (ev & 256) audio.play('deliver');
        if (ev & 512) audio.play('crash');
        if (world.state.dead) endGame();
        acc -= STEP;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Neon Courier. Press Space or click to drive.');
  requestAnimationFrame(frame);
}
