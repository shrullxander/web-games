// STARFALL SHOOTER — vertical space shooter. The swarm falls from the
// stars: drifters fly straight, weavers sine-wave across, tanks take 3
// hits and shoot back, asteroids just tumble through. Grab double-shot
// and shield powerups, climb levels, survive on 3 lives.
// One file, no libraries, no network. ?seed=N fixes the spawn dice.
// ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const BEST_KEY = 'starfall-shooter.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const MAX_LIVES = 3;
const SHIP_Y = 648;
const FIRE_INTERVAL = 0.16;
const KILLS_PER_LEVEL = 12;
const TYPES = {
  drifter: { hp: 1, r: 16, score: 50, vy: 130, color: '#ff5d7a' },
  weaver: { hp: 1, r: 15, score: 100, vy: 110, color: '#b678ff' },
  tank: { hp: 3, r: 28, score: 200, vy: 55, color: '#ff9f1c' },
  rock: { hp: 2, r: 22, score: 75, vy: 95, color: '#9aa3c7' },
};
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  shoot: { type: 'square', from: 880, to: 440, gain: 0.035, time: 0.07 },
  hit: { type: 'square', from: 300, to: 180, gain: 0.06, time: 0.08 },
  boom: { type: 'sawtooth', from: 320, to: 50, gain: 0.11, time: 0.35 },
  power: { type: 'sine', from: 523, to: 1568, gain: 0.09, time: 0.25 },
  hurt: { type: 'sawtooth', from: 200, to: 60, gain: 0.12, time: 0.4 },
  level: { type: 'triangle', from: 392, to: 784, gain: 0.09, time: 0.35 },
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
  const keys = new Set(); let actions = 0; let mouseX = null; let mouseDown = false;
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'Enter') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousedown', (e) => { mouseDown = true; actions |= 1; mouseX = e.clientX; });
  window.addEventListener('mouseup', () => { mouseDown = false; });
  canvas.addEventListener('mousemove', (e) => { mouseX = e.clientX; });
  canvas.addEventListener('touchstart', (e) => { mouseDown = true; mouseX = e.touches[0].clientX; }, { passive: true });
  canvas.addEventListener('touchmove', (e) => { mouseX = e.touches[0].clientX; }, { passive: true });
  canvas.addEventListener('touchend', () => { mouseDown = false; }, { passive: true });
  return {
    left: () => keys.has('ArrowLeft') || keys.has('KeyA'),
    right: () => keys.has('ArrowRight') || keys.has('KeyD'),
    up: () => keys.has('ArrowUp') || keys.has('KeyW'),
    down: () => keys.has('ArrowDown') || keys.has('KeyS'),
    fire: () => keys.has('Space') || mouseDown,
    takeMouseX() { const x = mouseX; mouseX = null; return x; },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
function createWorld(random) {
  const state = {
    ship: { x: 640, y: SHIP_Y, tilt: 0 },
    bullets: [], ebullets: [], enemies: [], powerups: [], particles: [], stars: [],
    score: 0, lives: MAX_LIVES, level: 1, kills: 0, levelKills: 0,
    fireCd: 0, doubleT: 0, shield: false, time: 0, dead: false,
    spawnT: 0, banner: 0, bannerText: '', flash: 0, shake: 0,
  };
  for (let i = 0; i < 110; i++) state.stars.push({ x: random() * FIELD.w, y: random() * FIELD.h, r: 0.6 + random() * 1.8, tw: random() * TAU, sp: 12 + random() * 40 });
  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) { const a = random() * TAU, sp = speed * (0.3 + random() * 0.9); state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35 + random() * 0.5, max: 0.85, color, r: 1.5 + random() * 3 }); }
  }
  function pickType() {
    const r = random();
    const tankW = state.level >= 3 ? 0.16 : 0;
    const weaverW = state.level >= 2 ? 0.24 : 0.08;
    const rockW = 0.18;
    if (r < tankW) return 'tank';
    if (r < tankW + weaverW) return 'weaver';
    if (r < tankW + weaverW + rockW) return 'rock';
    return 'drifter';
  }
  function spawnEnemy() {
    const kind = pickType(), t = TYPES[kind];
    const speedMul = 1 + (state.level - 1) * 0.09;
    state.enemies.push({
      kind, x: 40 + random() * (FIELD.w - 80), y: -40, vx: (random() - 0.5) * 60,
      vy: t.vy * speedMul * (0.85 + random() * 0.4), hp: t.hp, maxHp: t.hp, r: t.r,
      phase: random() * TAU, amp: 60 + random() * 90, freq: 1.4 + random() * 1.2,
      rot: random() * TAU, rotV: (random() - 0.5) * 2.4, shootT: 1.5 + random() * 1.5,
      baseX: 0, seed: random() * TAU,
    });
    const e = state.enemies[state.enemies.length - 1];
    e.baseX = e.x;
  }
  function reset() {
    state.ship = { x: 640, y: SHIP_Y, tilt: 0 };
    state.bullets = []; state.ebullets = []; state.enemies = []; state.powerups = []; state.particles = [];
    state.score = 0; state.lives = MAX_LIVES; state.level = 1; state.kills = 0; state.levelKills = 0;
    state.fireCd = 0; state.doubleT = 0; state.shield = false; state.time = 0; state.dead = false;
    state.spawnT = 0.4; state.banner = 0; state.bannerText = ''; state.flash = 0; state.shake = 0;
    for (let i = 0; i < 3; i++) spawnEnemy();
  }
  function killEnemy(e, idx) {
    const t = TYPES[e.kind];
    state.score += t.score; state.kills++; state.levelKills++;
    burst(e.x, e.y, t.color, e.kind === 'tank' ? 26 : 16, 260);
    state.enemies.splice(idx, 1);
    if (random() < 0.12) {
      state.powerups.push({ kind: random() < 0.5 ? 'double' : 'shield', x: e.x, y: e.y, vy: 90, t: 0 });
    }
    let ev = 8; // boom
    if (state.levelKills >= KILLS_PER_LEVEL) {
      state.level++; state.levelKills = 0;
      state.banner = 2.0; state.bannerText = `LEVEL ${state.level} — THE SWARM THICKENS!`;
      ev |= 64;
    }
    return ev;
  }
  function hurtShip(e) {
    if (state.shield) {
      state.shield = false;
      state.banner = 1.2; state.bannerText = 'SHIELD ABSORBED THE HIT!';
      burst(state.ship.x, state.ship.y, '#3dff9e', 18, 240);
      return 16;
    }
    state.lives--; state.flash = 0.4; state.shake = 0.5; state.doubleT = 0;
    burst(state.ship.x, state.ship.y, '#ff5d7a', 24, 300);
    if (state.lives <= 0) { state.dead = true; return 32; }
    return 16;
  }
  // events: 1 shoot, 2 hit, 4 hurt/power handled below, 8 boom, 16 hurt, 32 over, 64 level
  function step(dt, input) {
    state.time += dt;
    if (state.banner > 0) state.banner -= dt;
    if (state.flash > 0) state.flash -= dt;
    if (state.shake > 0) state.shake -= dt;
    if (state.doubleT > 0) state.doubleT -= dt;
    if (state.fireCd > 0) state.fireCd -= dt;
    for (const s of state.stars) { s.y += s.sp * dt; if (s.y > FIELD.h) { s.y = -4; s.x = random() * FIELD.w; } }
    for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 60 * dt; p.life -= dt; }
    state.particles = state.particles.filter((p) => p.life > 0);
    if (state.dead) return 0;
    let events = 0;
    // --- ship ---
    const sp = 430;
    if (input.left) state.ship.x -= sp * dt;
    if (input.right) state.ship.x += sp * dt;
    if (input.up) state.ship.y -= sp * 0.7 * dt;
    if (input.down) state.ship.y += sp * 0.7 * dt;
    if (input.mouseX != null) {
      const target = Math.max(40, Math.min(FIELD.w - 40, input.mouseX));
      state.ship.x += (target - state.ship.x) * Math.min(1, dt * 10);
    }
    state.ship.x = Math.max(30, Math.min(FIELD.w - 30, state.ship.x));
    state.ship.y = Math.max(420, Math.min(SHIP_Y + 30, state.ship.y));
    state.ship.tilt += (((input.right ? 1 : 0) - (input.left ? 1 : 0)) * 0.22 - state.ship.tilt) * Math.min(1, dt * 8);
    // --- fire ---
    if (input.fire && state.fireCd <= 0) {
      state.fireCd = FIRE_INTERVAL;
      const bx = state.ship.x, by = state.ship.y - 26;
      if (state.doubleT > 0) {
        state.bullets.push({ x: bx - 12, y: by, vy: -720 }); state.bullets.push({ x: bx + 12, y: by, vy: -720 });
      } else {
        state.bullets.push({ x: bx, y: by, vy: -720 });
      }
      events |= 1;
    }
    // --- bullets ---
    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i]; b.y += b.vy * dt;
      if (b.y < -12) state.bullets.splice(i, 1);
    }
    // --- spawn ---
    state.spawnT -= dt;
    if (state.spawnT <= 0) {
      const interval = Math.max(0.45, 1.5 - state.level * 0.11);
      state.spawnT = interval * (0.7 + random() * 0.6);
      spawnEnemy();
      if (state.level >= 4 && random() < 0.3) spawnEnemy();
    }
    // --- enemies ---
    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const e = state.enemies[i];
      e.phase += dt * e.freq;
      if (e.kind === 'weaver') { e.x = e.baseX + Math.sin(e.phase) * e.amp; e.y += e.vy * dt; }
      else if (e.kind === 'rock') { e.x += e.vx * dt; e.y += e.vy * dt; e.rot += e.rotV * dt; }
      else { e.y += e.vy * dt; }
      if (e.kind === 'tank') {
        e.shootT -= dt;
        if (e.shootT <= 0 && e.y > 0 && e.y < 420) {
          e.shootT = 2.0 + random();
          const dx = state.ship.x - e.x, dy = state.ship.y - e.y, len = Math.hypot(dx, dy) || 1;
          state.ebullets.push({ x: e.x, y: e.y + e.r, vx: (dx / len) * 210, vy: (dy / len) * 210 });
        }
      }
      if (e.y > FIELD.h + 60 || e.x < -80 || e.x > FIELD.w + 80) { state.enemies.splice(i, 1); continue; }
      // bullet hits
      for (let j = state.bullets.length - 1; j >= 0; j--) {
        const b = state.bullets[j];
        const dx = b.x - e.x, dy = b.y - e.y, rr = e.r + 6;
        if (dx * dx + dy * dy < rr * rr) {
          state.bullets.splice(j, 1);
          e.hp--;
          burst(b.x, b.y, '#ffe066', 5, 160);
          if (e.hp <= 0) { events |= killEnemy(e, i); }
          else events |= 2;
          break;
        }
      }
      if (state.enemies[i] !== e) continue; // killed by a bullet
      // ram the ship
      const dx = e.x - state.ship.x, dy = e.y - state.ship.y;
      if (dx * dx + dy * dy < (e.r + 18) * (e.r + 18)) {
        state.enemies.splice(i, 1);
        burst(e.x, e.y, TYPES[e.kind].color, 16, 240);
        events |= hurtShip(e);
        if (state.dead) return events | 32;
      }
    }
    // --- enemy bullets ---
    for (let i = state.ebullets.length - 1; i >= 0; i--) {
      const b = state.ebullets[i]; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y > FIELD.h + 20 || b.x < -20 || b.x > FIELD.w + 20) { state.ebullets.splice(i, 1); continue; }
      const dx = b.x - state.ship.x, dy = b.y - state.ship.y;
      if (dx * dx + dy * dy < 20 * 20) {
        state.ebullets.splice(i, 1);
        events |= hurtShip(null);
        if (state.dead) return events | 32;
      }
    }
    // --- powerups ---
    for (let i = state.powerups.length - 1; i >= 0; i--) {
      const p = state.powerups[i]; p.t += dt; p.y += p.vy * dt;
      if (p.y > FIELD.h + 20) { state.powerups.splice(i, 1); continue; }
      const dx = p.x - state.ship.x, dy = p.y - state.ship.y;
      if (dx * dx + dy * dy < 30 * 30) {
        state.powerups.splice(i, 1);
        if (p.kind === 'double') { state.doubleT = 10; state.banner = 1.4; state.bannerText = 'DOUBLE SHOT!'; }
        else { state.shield = true; state.banner = 1.4; state.bannerText = 'SHIELD UP!'; }
        burst(p.x, p.y, '#3dff9e', 14, 200);
        events |= 4;
      }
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
  function drawShip(s, t) {
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.tilt);
    // engine flame
    const fl = 14 + Math.sin(t * 30) * 6;
    ctx.fillStyle = '#ff9f1c'; ctx.beginPath(); ctx.moveTo(-7, 16); ctx.lineTo(0, 16 + fl); ctx.lineTo(7, 16); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe066'; ctx.beginPath(); ctx.moveTo(-4, 16); ctx.lineTo(0, 16 + fl * 0.6); ctx.lineTo(4, 16); ctx.closePath(); ctx.fill();
    // hull
    ctx.fillStyle = '#2db8ff';
    ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(16, 12); ctx.lineTo(8, 16); ctx.lineTo(-8, 16); ctx.lineTo(-16, 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7fd4ff';
    ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(8, 8); ctx.lineTo(-8, 8); ctx.closePath(); ctx.fill();
    // cockpit
    ctx.fillStyle = '#e8f4ff'; ctx.beginPath(); ctx.arc(0, -6, 5, 0, TAU); ctx.fill();
    // wings
    ctx.fillStyle = '#ff5d7a';
    ctx.beginPath(); ctx.moveTo(-16, 12); ctx.lineTo(-26, 20); ctx.lineTo(-12, 18); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(16, 12); ctx.lineTo(26, 20); ctx.lineTo(12, 18); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function drawEnemy(e, t) {
    const col = TYPES[e.kind].color;
    ctx.save(); ctx.translate(e.x, e.y);
    if (e.kind === 'rock') {
      ctx.rotate(e.rot);
      ctx.fillStyle = '#8b93ad';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; const rr2 = e.r * (0.75 + ((i * 37) % 10) / 40); const px = Math.cos(a) * rr2, py = Math.sin(a) * rr2; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5d6480';
      ctx.beginPath(); ctx.arc(-e.r * 0.3, -e.r * 0.2, e.r * 0.25, 0, TAU); ctx.arc(e.r * 0.35, e.r * 0.3, e.r * 0.18, 0, TAU); ctx.fill();
    } else if (e.kind === 'tank') {
      ctx.shadowColor = col; ctx.shadowBlur = 14;
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; const px = Math.cos(a) * e.r, py = Math.sin(a) * e.r; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
      ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
      ctx.fillStyle = '#1a0b00'; ctx.beginPath(); ctx.arc(0, 0, e.r * 0.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff5d7a'; ctx.beginPath(); ctx.arc(0, 0, e.r * 0.22, 0, TAU); ctx.fill();
      // hp pips
      ctx.fillStyle = '#fff';
      for (let i = 0; i < e.maxHp; i++) { ctx.globalAlpha = i < e.hp ? 1 : 0.25; ctx.fillRect(-14 + i * 10, -e.r - 14, 7, 4); }
      ctx.globalAlpha = 1;
    } else if (e.kind === 'weaver') {
      ctx.shadowColor = col; ctx.shadowBlur = 12;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(0, e.r); ctx.lineTo(-e.r, -e.r * 0.6); ctx.lineTo(-e.r * 0.35, -e.r); ctx.lineTo(e.r * 0.35, -e.r); ctx.lineTo(e.r, -e.r * 0.6); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-5, 2, 2.5, 0, TAU); ctx.arc(5, 2, 2.5, 0, TAU); ctx.fill();
    } else {
      ctx.shadowColor = col; ctx.shadowBlur = 12;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(0, e.r); ctx.lineTo(-e.r * 0.8, -e.r * 0.7); ctx.lineTo(0, -e.r * 0.3); ctx.lineTo(e.r * 0.8, -e.r * 0.7); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function draw(state, screen, best) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#050510'; ctx.fillRect(0, 0, cw, ch);
    const shx = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 24 : 0;
    const shy = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 24 : 0;
    ctx.translate(ox + shx * scale, oy + shy * scale); ctx.scale(scale, scale);
    // nebula
    const neb = ctx.createLinearGradient(0, 0, 0, FIELD.h);
    neb.addColorStop(0, '#0a0a2e'); neb.addColorStop(0.5, '#12082e'); neb.addColorStop(1, '#050510');
    ctx.fillStyle = neb; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#b678ff'; ctx.beginPath(); ctx.ellipse(300, 200, 260, 120, 0.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2db8ff'; ctx.beginPath(); ctx.ellipse(1000, 420, 280, 130, -0.3, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    // stars
    for (const s of state.stars) {
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(state.time * 0.9 + s.tw));
      ctx.fillStyle = '#e8f4ff'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // powerups
    for (const p of state.powerups) {
      const col = p.kind === 'double' ? '#ffe066' : '#3dff9e';
      ctx.save(); ctx.translate(p.x, p.y + Math.sin(p.t * 4) * 3);
      ctx.shadowColor = col; ctx.shadowBlur = 14;
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0; ctx.fillStyle = '#06121f'; ctx.font = `800 17px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(p.kind === 'double' ? '2x' : 'S', 0, 1); ctx.textBaseline = 'alphabetic';
      ctx.restore();
    }
    // enemy bullets
    for (const b of state.ebullets) {
      ctx.save(); ctx.shadowColor = '#ff5d7a'; ctx.shadowBlur = 10;
      ctx.fillStyle = '#ff8fa3'; ctx.beginPath(); ctx.arc(b.x, b.y, 6, 0, TAU); ctx.fill(); ctx.restore();
    }
    // bullets
    for (const b of state.bullets) {
      ctx.save(); ctx.shadowColor = '#ffe066'; ctx.shadowBlur = 8;
      ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x, b.y + 16); ctx.stroke(); ctx.restore();
    }
    // enemies
    for (const e of state.enemies) drawEnemy(e, state.time);
    // particles
    for (const p of state.particles) { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    // ship + shield ring
    if (!state.dead) {
      drawShip(state.ship, state.time);
      if (state.shield) {
        ctx.save(); ctx.strokeStyle = 'rgba(61,255,158,0.8)'; ctx.lineWidth = 3;
        ctx.shadowColor = '#3dff9e'; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.arc(state.ship.x, state.ship.y, 36 + Math.sin(state.time * 5) * 2, 0, TAU); ctx.stroke(); ctx.restore();
      }
    }
    drawHud(state, best);
    if (state.banner > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.banner);
      ctx.fillStyle = '#ffe066'; ctx.font = `800 40px ${FONT}`; ctx.shadowColor = '#ffe066'; ctx.shadowBlur = 14;
      ctx.fillText(state.bannerText, FIELD.w / 2, 150); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    if (state.flash > 0) { ctx.fillStyle = `rgba(255,40,80,${state.flash})`; ctx.fillRect(0, 0, FIELD.w, FIELD.h); }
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
    ctx.fillText(`BEST ${Math.max(best, state.score)}   LEVEL ${state.level}   KILLS ${state.kills}`, 24, 66);
    ctx.textAlign = 'right'; ctx.fillStyle = '#f2f5ff'; ctx.font = `800 22px ${FONT}`;
    ctx.fillText('♥'.repeat(Math.max(0, state.lives)) + '♡'.repeat(Math.max(0, MAX_LIVES - state.lives)), FIELD.w - 24, 40);
    ctx.fillStyle = '#3dff9e'; ctx.font = `600 17px ${FONT}`;
    const mods = [state.shield ? 'SHIELD' : null, state.doubleT > 0 ? `DOUBLE ${Math.ceil(state.doubleT)}s` : null].filter(Boolean).join('  •  ');
    ctx.fillText(mods || 'Arrows / WASD / mouse move   SPACE fire   P pause', FIELD.w - 24, 66);
    if (state.doubleT > 0) {
      ctx.fillStyle = '#ffe066'; ctx.fillRect(FIELD.w - 224, 76, 200 * (state.doubleT / 10), 5);
      ctx.strokeStyle = 'rgba(255,224,102,0.4)'; ctx.lineWidth = 1; ctx.strokeRect(FIELD.w - 224.5, 75.5, 201, 6);
    }
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(2,4,18,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#0b1030'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#2db8ff'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(860, 500);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7fd4ff'; ctx.font = `800 62px ${FONT}`; ctx.shadowColor = '#2db8ff'; ctx.shadowBlur = 24;
    ctx.fillText('STARFALL SHOOTER', FIELD.w / 2, p.y + 96); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f2f5ff'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText('The swarm is falling. Hold the line.', FIELD.w / 2, p.y + 152);
    ctx.fillStyle = '#ff5d7a'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Drifters 50  •  Weavers 100  •  Asteroids 75  •  Tanks 200 (3 HP, they shoot back)', FIELD.w / 2, p.y + 194);
    ctx.fillStyle = '#3dff9e'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Powerups: 2x double shot (10s)  •  S shield (absorbs one hit)', FIELD.w / 2, p.y + 228);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Arrows / WASD / mouse move  •  Hold SPACE or click to fire', FIELD.w / 2, p.y + 284);
    ctx.fillText('3 lives  •  Every 12 kills the swarm gets faster and denser  •  P pauses', FIELD.w / 2, p.y + 316);
    ctx.fillStyle = '#ffe066'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO LAUNCH', FIELD.w / 2, p.y + 392);
    if (best > 0) { ctx.fillStyle = '#9aa3c7'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 428); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(720, 460); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 58px ${FONT}`; ctx.fillText('SHIP DOWN!', FIELD.w / 2, p.y + 94);
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 166);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  Kills ${state.kills}  •  Reached level ${state.level}`, FIELD.w / 2, p.y + 212);
    ctx.fillStyle = '#ffe066'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO FLY AGAIN', FIELD.w / 2, p.y + 314);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: weave between the asteroids — don\'t sit still under a tank.', FIELD.w / 2, p.y + 356);
  }
  return { draw };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
function autopilot(state) {
  // chase the lowest enemy's x, fire constantly
  let target = null;
  for (const e of state.enemies) { if (!target || e.y > target.y) target = e; }
  const sx = state.ship.x;
  return {
    left: !!target && target.x < sx - 12,
    right: !!target && target.x > sx + 12,
    up: false, down: false, fire: true, mouseX: null,
  };
}
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  const isEnd = name === 'end';
  const limit = isEnd ? 60 : 20;
  for (let i = 0; i < limit / STEP; i++) {
    world.step(STEP, autopilot(st));
    if (st.dead) break;
    if (!isEnd && st.score >= 100) break;
  }
  if (isEnd && !st.dead) { st.lives = 0; st.dead = true; st.score = Math.max(st.score, 850); st.kills = Math.max(st.kills, 11); st.level = 2; }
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, lives: world.state.lives, level: world.state.level, kills: world.state.kills, enemies: world.state.enemies.length, dead: world.state.dead });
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
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Flying. Hold Space to fire.'); }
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
        ? { left: input.left(), right: input.right(), up: input.up(), down: input.down(), fire: input.fire(), mouseX: input.takeMouseX() }
        : { left: false, right: false, up: false, down: false, fire: false, mouseX: null };
      while (acc >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        const ev = world.step(STEP, stepInput);
        if (ev & 1) audio.play('shoot');
        if (ev & 2) audio.play('hit');
        if (ev & 4) audio.play('power');
        if (ev & 8) audio.play('boom');
        if (ev & 16) audio.play('hurt');
        if (ev & 64) audio.play('level');
        if (world.state.dead) endGame();
        acc -= STEP;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Starfall Shooter. Press Space or click to launch.');
  requestAnimationFrame(frame);
}
