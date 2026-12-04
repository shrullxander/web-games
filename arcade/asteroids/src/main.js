// ASTEROIDS — classic vector shooter. Rotate and thrust your ship through
// a drifting rock field: blast large rocks into medium ones, medium into
// small, and watch for the UFO that swoops in and shoots back. Clear a wave
// to climb a level, earn an extra ship at 10,000 points, and chase the best.
// One file, no libraries, no network. ?seed=N fixes the spawn dice.
// ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const BEST_KEY = 'asteroids.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const MAX_LIVES = 3;
const EXTRA_LIFE_AT = 10000;
const FIRE_INTERVAL = 0.2;
const SHIP_R = 14;
const ROT_SPEED = 4.4;
const THRUST = 300;
const BULLET_SPEED = 640;
const BULLET_LIFE = 0.85;
const SCORES = { large: 20, medium: 50, small: 100, ufo: 250 };
const ROCK = {
  large: { r: 62, speed: 55, color: '#9aa3c7', glow: '#7c86b8' },
  medium: { r: 36, speed: 95, color: '#e0b36a', glow: '#d99a2b' },
  small: { r: 20, speed: 150, color: '#ff8a7a', glow: '#ff5d5d' },
};
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  shoot: { type: 'square', from: 920, to: 420, gain: 0.045, time: 0.09 },
  pop: { type: 'square', from: 420, to: 140, gain: 0.07, time: 0.12 },
  boom: { type: 'sawtooth', from: 300, to: 42, gain: 0.13, time: 0.5 },
  thrust: { type: 'sawtooth', from: 90, to: 60, gain: 0.03, time: 0.16 },
  ufo: { type: 'sine', from: 620, to: 1180, gain: 0.05, time: 0.4 },
  level: { type: 'triangle', from: 392, to: 784, gain: 0.09, time: 0.4 },
  extra: { type: 'sine', from: 523, to: 1568, gain: 0.09, time: 0.3 },
  over: { type: 'sawtooth', from: 196, to: 36, gain: 0.12, time: 0.9 },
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
// Touch buttons (FIELD coords): bottom-left rotate, bottom-right thrust/fire.
const TOUCH_BTN = {
  left: { x: 24, y: 616, w: 92, h: 80 },
  right: { x: 128, y: 616, w: 92, h: 80 },
  thrust: { x: 1064, y: 616, w: 92, h: 80 },
  fire: { x: 1168, y: 616, w: 88, h: 80 },
};
function createInput(canvas) {
  const keys = new Set(); let actions = 0;
  const touches = new Map();
  function toField(e) {
    const r = canvas.getBoundingClientRect();
    const scale = Math.min(r.width / FIELD.w, r.height / FIELD.h);
    const ox = (r.width - FIELD.w * scale) / 2, oy = (r.height - FIELD.h * scale) / 2;
    return { x: (e.clientX - r.left - ox) / scale, y: (e.clientY - r.top - oy) / scale };
  }
  function inBtn(p, b) { return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h; }
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'Enter') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') actions |= 8;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousedown', (e) => { actions |= 1; });
  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault(); actions |= 1;
    for (const t of e.changedTouches) touches.set(t.identifier, toField(t));
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) touches.set(t.identifier, toField(t));
  }, { passive: false });
  function touchEnd(e) { for (const t of e.changedTouches) touches.delete(t.identifier); }
  canvas.addEventListener('touchend', touchEnd);
  canvas.addEventListener('touchcancel', touchEnd);
  function zone(name) {
    for (const p of touches.values()) if (inBtn(p, TOUCH_BTN[name])) return true;
    return false;
  }
  return {
    left: () => keys.has('ArrowLeft') || keys.has('KeyA') || zone('left'),
    right: () => keys.has('ArrowRight') || keys.has('KeyD') || zone('right'),
    thrust: () => keys.has('ArrowUp') || keys.has('KeyW') || zone('thrust'),
    fire: () => keys.has('Space') || zone('fire'),
    hasTouch: () => touches.size > 0 || 'ontouchstart' in window,
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
function wrap(v, max) { return ((v % max) + max) % max; }
function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
function createWorld(random) {
  const state = {
    ship: null, bullets: [], ubullets: [], rocks: [], ufo: null, particles: [],
    stars: [], score: 0, lives: MAX_LIVES, level: 1, kills: 0,
    fireCd: 0, thrustSnd: 0, ufoT: 18, ufoFireT: 0, time: 0,
    respawnT: 0, dead: false, banner: 0, bannerText: '', flash: 0, shake: 0,
    extraGiven: false, waveClearT: 0,
  };
  for (let i = 0; i < 130; i++) {
    state.stars.push({ x: random() * FIELD.w, y: random() * FIELD.h, r: 0.6 + random() * 1.9, tw: random() * TAU, sp: 10 + random() * 42, layer: random() < 0.3 ? 2 : 1 });
  }
  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = random() * TAU, sp = speed * (0.3 + random() * 0.9);
      state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35 + random() * 0.55, max: 0.9, color, r: 1.5 + random() * 3.2 });
    }
  }
  function makeVerts(n) {
    const v = [];
    for (let i = 0; i < n; i++) v.push(0.72 + random() * 0.4);
    return v;
  }
  function spawnRock(size, x, y, vx, vy) {
    const t = ROCK[size];
    const sp = t.speed * (0.7 + random() * 0.7) * (1 + (state.level - 1) * 0.06);
    const a = random() * TAU;
    state.rocks.push({
      size, x, y, r: t.r,
      vx: vx !== undefined ? vx : Math.cos(a) * sp,
      vy: vy !== undefined ? vy : Math.sin(a) * sp,
      rot: random() * TAU, vr: (random() - 0.5) * 1.6,
      verts: makeVerts(size === 'large' ? 13 : size === 'medium' ? 11 : 9),
    });
  }
  function spawnWave(n) {
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, tries = 0;
      do {
        const edge = Math.floor(random() * 4);
        if (edge === 0) { x = random() * FIELD.w; y = -70; }
        else if (edge === 1) { x = FIELD.w + 70; y = random() * FIELD.h; }
        else if (edge === 2) { x = random() * FIELD.w; y = FIELD.h + 70; }
        else { x = -70; y = random() * FIELD.h; }
        tries++;
      } while (state.ship && dist2(x, y, state.ship.x, state.ship.y) < 260 * 260 && tries < 12);
      spawnRock('large', x, y);
    }
  }
  function newShip() {
    return { x: FIELD.w / 2, y: FIELD.h / 2, vx: 0, vy: 0, angle: -Math.PI / 2, invuln: 2.5, thrusting: false };
  }
  function reset() {
    state.ship = newShip();
    state.bullets = []; state.ubullets = []; state.rocks = []; state.ufo = null; state.particles = [];
    state.score = 0; state.lives = MAX_LIVES; state.level = 1; state.kills = 0;
    state.fireCd = 0; state.ufoT = 18 + random() * 8; state.ufoFireT = 0;
    state.respawnT = 0; state.dead = false; state.banner = 2.2; state.bannerText = 'LEVEL 1 — CLEAR THE FIELD';
    state.flash = 0; state.shake = 0; state.extraGiven = false; state.waveClearT = 0;
    spawnWave(4);
  }
  function splitRock(rock) {
    const idx = state.rocks.indexOf(rock);
    if (idx >= 0) state.rocks.splice(idx, 1);
    state.score += SCORES[rock.size];
    state.kills++;
    const t = ROCK[rock.size];
    burst(rock.x, rock.y, t.color, rock.size === 'large' ? 22 : rock.size === 'medium' ? 16 : 10, rock.size === 'large' ? 220 : 170);
    if (rock.size === 'large' || rock.size === 'medium') {
      const next = rock.size === 'large' ? 'medium' : 'small';
      for (let i = 0; i < 2; i++) {
        const a = random() * TAU;
        spawnRock(next, rock.x + Math.cos(a) * 10, rock.y + Math.sin(a) * 10,
          rock.vx + Math.cos(a) * 60, rock.vy + Math.sin(a) * 60);
      }
    }
    return 2; // pop sound
  }
  function killShip() {
    const s = state.ship;
    burst(s.x, s.y, '#7fd4ff', 34, 300);
    burst(s.x, s.y, '#ffb347', 22, 200);
    state.shake = 1; state.flash = 0.55;
    state.ship = null;
    state.lives--;
    if (state.lives <= 0) { state.dead = true; return 4; }
    state.respawnT = 1.4;
    return 4;
  }
  function hyperspace() {
    const s = state.ship; if (!s) return 0;
    burst(s.x, s.y, '#b678ff', 18, 160);
    s.x = 80 + random() * (FIELD.w - 160);
    s.y = 80 + random() * (FIELD.h - 160);
    s.vx = 0; s.vy = 0;
    s.invuln = Math.max(s.invuln, 1.2);
    burst(s.x, s.y, '#b678ff', 18, 160);
    // 1 in 8 jumps ends in disaster — classic risk.
    if (random() < 0.125) return killShip();
    return 0;
  }
  function step(dt, input) {
    let ev = 0;
    state.time += dt;
    if (state.banner > 0) state.banner -= dt;
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 1.6);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 1.4);
    for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= (1 - 1.6 * dt); p.vy *= (1 - 1.6 * dt); p.life -= dt; }
    state.particles = state.particles.filter((p) => p.life > 0);
    // rocks always drift, even on the title screen
    for (const r of state.rocks) {
      r.x = wrap(r.x + r.vx * dt, FIELD.w); r.y = wrap(r.y + r.vy * dt, FIELD.h);
      r.rot += r.vr * dt;
    }
    if (state.dead) return ev;
    const s = state.ship;
    if (s) {
      if (input.left) s.angle -= ROT_SPEED * dt;
      if (input.right) s.angle += ROT_SPEED * dt;
      s.thrusting = !!input.thrust;
      if (s.thrusting) {
        s.vx += Math.cos(s.angle) * THRUST * dt;
        s.vy += Math.sin(s.angle) * THRUST * dt;
        const bx = s.x - Math.cos(s.angle) * 16, by = s.y - Math.sin(s.angle) * 16;
        state.particles.push({ x: bx, y: by, vx: -Math.cos(s.angle) * 120 + (random() - 0.5) * 60, vy: -Math.sin(s.angle) * 120 + (random() - 0.5) * 60, life: 0.25 + random() * 0.2, max: 0.45, color: random() < 0.5 ? '#ffb347' : '#ff7a3d', r: 1.5 + random() * 2.5 });
        state.thrustSnd -= dt;
        if (state.thrustSnd <= 0) { ev |= 128; state.thrustSnd = 0.17; }
      }
      const sp = Math.hypot(s.vx, s.vy), maxSp = 520;
      if (sp > maxSp) { s.vx *= maxSp / sp; s.vy *= maxSp / sp; }
      s.vx *= (1 - 0.12 * dt); s.vy *= (1 - 0.12 * dt);
      s.x = wrap(s.x + s.vx * dt, FIELD.w); s.y = wrap(s.y + s.vy * dt, FIELD.h);
      if (s.invuln > 0) s.invuln -= dt;
      state.fireCd -= dt;
      if (input.fire && state.fireCd <= 0) {
        state.fireCd = FIRE_INTERVAL;
        state.bullets.push({ x: s.x + Math.cos(s.angle) * 20, y: s.y + Math.sin(s.angle) * 20, vx: Math.cos(s.angle) * BULLET_SPEED + s.vx * 0.4, vy: Math.sin(s.angle) * BULLET_SPEED + s.vy * 0.4, life: BULLET_LIFE });
        ev |= 1;
      }
      if (input.hyperspace) ev |= hyperspace();
    } else if (state.lives > 0) {
      state.respawnT -= dt;
      if (state.respawnT <= 0) {
        let safe = false, tries = 0;
        while (!safe && tries < 20) {
          safe = true; tries++;
          const cx = FIELD.w / 2 + (random() - 0.5) * 500, cy = FIELD.h / 2 + (random() - 0.5) * 300;
          for (const r of state.rocks) if (dist2(cx, cy, r.x, r.y) < (r.r + 90) * (r.r + 90)) { safe = false; break; }
          if (safe) state.ship = Object.assign(newShip(), { x: cx, y: cy });
        }
        if (!state.ship) state.ship = newShip();
      }
    }
    // bullets
    for (const b of state.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; }
    state.bullets = state.bullets.filter((b) => b.life > 0 && b.x > -20 && b.x < FIELD.w + 20 && b.y > -20 && b.y < FIELD.h + 20);
    for (const b of state.ubullets) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; }
    state.ubullets = state.ubullets.filter((b) => b.life > 0 && b.x > -20 && b.x < FIELD.w + 20 && b.y > -20 && b.y < FIELD.h + 20);
    // UFO
    if (!state.ufo) {
      state.ufoT -= dt;
      if (state.ufoT <= 0 && state.level >= 2) {
        const fromLeft = random() < 0.5;
        state.ufo = { x: fromLeft ? -40 : FIELD.w + 40, y: 90 + random() * 220, vx: (fromLeft ? 1 : -1) * (70 + state.level * 8), t: 0, fireT: 1.2 };
        ev |= 32;
      }
    } else {
      const u = state.ufo;
      u.t += dt; u.x += u.vx * dt; u.y += Math.sin(u.t * 2.2) * 42 * dt;
      u.fireT -= dt;
      if (u.fireT <= 0 && s) {
        u.fireT = 1.3 + random() * 0.5;
        const a = Math.atan2(s.y - u.y, s.x - u.x) + (random() - 0.5) * 0.35;
        state.ubullets.push({ x: u.x, y: u.y + 8, vx: Math.cos(a) * 300, vy: Math.sin(a) * 300, life: 2.2 });
        ev |= 1;
      }
      if (u.x < -60 || u.x > FIELD.w + 60) state.ufo = null;
    }
    // bullets vs rocks
    for (let i = state.bullets.length - 1; i >= 0; i--) {
      const b = state.bullets[i];
      let hit = false;
      for (const r of [...state.rocks]) {
        if (dist2(b.x, b.y, r.x, r.y) < r.r * r.r) { ev |= splitRock(r); hit = true; break; }
      }
      if (!hit && state.ufo && dist2(b.x, b.y, state.ufo.x, state.ufo.y) < 26 * 26) {
        burst(state.ufo.x, state.ufo.y, '#ff5d7a', 26, 260);
        state.score += SCORES.ufo; state.kills++; state.ufo = null;
        state.ufoT = 16 + random() * 10; ev |= 2; hit = true;
      }
      if (hit) state.bullets.splice(i, 1);
    }
    // rocks / ufo bullets vs ship
    if (s && s.invuln <= 0) {
      for (const r of state.rocks) {
        if (dist2(s.x, s.y, r.x, r.y) < (r.r * 0.82 + SHIP_R * 0.8) * (r.r * 0.82 + SHIP_R * 0.8)) { ev |= killShip(); break; }
      }
      if (state.ship) {
        for (let i = state.ubullets.length - 1; i >= 0; i--) {
          const b = state.ubullets[i];
          if (dist2(s.x, s.y, b.x, b.y) < (SHIP_R + 5) * (SHIP_R + 5)) { state.ubullets.splice(i, 1); ev |= killShip(); break; }
        }
      }
    }
    // extra life
    if (!state.extraGiven && state.score >= EXTRA_LIFE_AT) {
      state.extraGiven = true; state.lives++; ev |= 16;
    }
    // wave cleared -> next level
    if (state.rocks.length === 0 && !state.dead && state.ship) {
      state.waveClearT += dt;
      if (state.waveClearT > 1.2) {
        state.waveClearT = 0; state.level++;
        state.score += 100 * state.level;
        state.banner = 2.4; state.bannerText = `LEVEL ${state.level} — ${Math.min(4 + state.level, 10)} ROCKS INBOUND`;
        state.ufoT = Math.min(state.ufoT, 10 + random() * 6);
        spawnWave(Math.min(4 + state.level, 10));
        ev |= 8;
      }
    } else state.waveClearT = 0;
    return ev;
  }
  reset(); // ambient field behind the title screen
  return { state, reset, step };
}
// --- renderer ---------------------------------------------------------------
function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function panel(w, h) {
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(6,8,24,0.82)'; ctx.strokeStyle = 'rgba(127,212,255,0.35)'; ctx.lineWidth = 1.5;
    ctx.shadowColor = 'rgba(45,184,255,0.35)'; ctx.shadowBlur = 30;
    rr(x, y, w, h, 18); ctx.fill(); ctx.stroke();
    ctx.restore();
    return { x, y, w, h };
  }
  function drawShip(s, t) {
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.angle);
    const blink = s.invuln > 0 && Math.floor(t * 12) % 2 === 0;
    ctx.globalAlpha = blink ? 0.35 : 1;
    ctx.shadowColor = '#7fd4ff'; ctx.shadowBlur = 16;
    ctx.strokeStyle = '#cfeaff'; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-14, 12); ctx.lineTo(-8, 0); ctx.lineTo(-14, -12); ctx.closePath(); ctx.stroke();
    ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(127,212,255,0.25)'; ctx.fill();
    if (s.thrusting) {
      const f = 14 + Math.sin(t * 42) * 6 + Math.random() * 4;
      ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 14;
      ctx.fillStyle = '#ffb347';
      ctx.beginPath(); ctx.moveTo(-12, 6); ctx.lineTo(-12 - f, 0); ctx.lineTo(-12, -6); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  function drawRock(r) {
    const t = ROCK[r.size];
    ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.rot);
    ctx.shadowColor = t.glow; ctx.shadowBlur = 12;
    ctx.strokeStyle = t.color; ctx.lineWidth = r.size === 'large' ? 2.5 : 2;
    ctx.beginPath();
    const n = r.verts.length;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, rad = r.r * r.verts[i];
      const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.stroke();
    ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(154,163,199,0.10)'; ctx.fill();
    // craters
    ctx.fillStyle = 'rgba(154,163,199,0.28)';
    ctx.beginPath(); ctx.arc(-r.r * 0.3, -r.r * 0.15, r.r * 0.16, 0, TAU); ctx.arc(r.r * 0.32, r.r * 0.28, r.r * 0.12, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function drawUfo(u, t) {
    ctx.save(); ctx.translate(u.x, u.y + Math.sin(t * 3) * 3);
    ctx.shadowColor = '#ff5d7a'; ctx.shadowBlur = 18;
    ctx.fillStyle = '#ff5d7a';
    ctx.beginPath(); ctx.ellipse(0, 4, 26, 9, 0, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#3d0a18'; ctx.beginPath(); ctx.arc(0, -2, 13, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, -2, 13, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = Math.floor(t * 6) % 2 === 0 ? '#ffe066' : '#ff5d7a';
    ctx.beginPath(); ctx.arc(-16, 4, 2.5, 0, TAU); ctx.arc(0, 8, 2.5, 0, TAU); ctx.arc(16, 4, 2.5, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function drawTouchButtons() {
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `800 30px ${FONT}`;
    const labels = [['left', '◀'], ['right', '▶'], ['thrust', '▲'], ['fire', '●']];
    for (const [name, label] of labels) {
      const b = TOUCH_BTN[name];
      ctx.fillStyle = 'rgba(127,212,255,0.10)'; ctx.strokeStyle = 'rgba(127,212,255,0.45)'; ctx.lineWidth = 1.5;
      rr(b.x, b.y, b.w, b.h, 14); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(207,234,255,0.85)'; ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + 1);
    }
    ctx.restore();
  }
  function draw(state, screen, best, showTouch) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#050510'; ctx.fillRect(0, 0, cw, ch);
    const shx = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 22 : 0;
    const shy = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 22 : 0;
    ctx.translate(ox + shx * scale, oy + shy * scale); ctx.scale(scale, scale);
    // layered nebula background
    const neb = ctx.createLinearGradient(0, 0, 0, FIELD.h);
    neb.addColorStop(0, '#0a0a2e'); neb.addColorStop(0.5, '#12082e'); neb.addColorStop(1, '#050510');
    ctx.fillStyle = neb; ctx.fillRect(-30, -30, FIELD.w + 60, FIELD.h + 60);
    ctx.globalAlpha = 0.10;
    ctx.fillStyle = '#b678ff'; ctx.beginPath(); ctx.ellipse(280, 170, 260, 115, 0.4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2db8ff'; ctx.beginPath(); ctx.ellipse(1020, 480, 260, 120, -0.3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff5d7a'; ctx.beginPath(); ctx.ellipse(980, 120, 150, 75, 0.2, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    // parallax stars drift with the ship's velocity
    const drift = state.ship ? { x: -state.ship.vx * 0.02, y: -state.ship.vy * 0.02 } : { x: 0, y: 0 };
    for (const s of state.stars) {
      const px = wrap(s.x + drift.x * s.layer + state.time * s.sp * 0.06 * s.layer, FIELD.w);
      const py = wrap(s.y + drift.y * s.layer, FIELD.h);
      ctx.globalAlpha = 0.3 + 0.7 * Math.abs(Math.sin(state.time * 0.9 + s.tw));
      ctx.fillStyle = s.layer === 2 ? '#ffffff' : '#cfe4ff';
      ctx.beginPath(); ctx.arc(px, py, s.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const r of state.rocks) drawRock(r);
    if (state.ufo) drawUfo(state.ufo, state.time);
    for (const b of state.bullets) {
      ctx.save(); ctx.shadowColor = '#ffe066'; ctx.shadowBlur = 10;
      ctx.strokeStyle = '#ffe066'; ctx.lineWidth = 4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.02, b.y - b.vy * 0.02); ctx.stroke(); ctx.restore();
    }
    for (const b of state.ubullets) {
      ctx.save(); ctx.shadowColor = '#ff5d7a'; ctx.shadowBlur = 10;
      ctx.fillStyle = '#ff8fa3'; ctx.beginPath(); ctx.arc(b.x, b.y, 5, 0, TAU); ctx.fill(); ctx.restore();
    }
    for (const p of state.particles) { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    if (state.ship) drawShip(state.ship, state.time);
    drawHud(state, best);
    if (showTouch && screen === 'play') drawTouchButtons();
    if (state.banner > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.banner);
      ctx.fillStyle = '#ffe066'; ctx.font = `800 38px ${FONT}`; ctx.shadowColor = '#ffe066'; ctx.shadowBlur = 14;
      ctx.fillText(state.bannerText, FIELD.w / 2, 150); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    if (state.flash > 0) { ctx.fillStyle = `rgba(255,60,80,${state.flash * 0.45})`; ctx.fillRect(0, 0, FIELD.w, FIELD.h); }
    // vignette
    const vg = ctx.createRadialGradient(FIELD.w / 2, FIELD.h / 2, FIELD.h * 0.45, FIELD.w / 2, FIELD.h / 2, FIELD.h * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    if (screen === 'title') drawTitle(state, best);
    if (screen === 'paused') drawPanel('PAUSED', 'Press P or Space to resume  •  R restarts');
    if (screen === 'over') drawOver(state, best);
    ctx.restore();
  }
  function drawHud(state, best) {
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 30px ${FONT}`;
    ctx.fillText(`SCORE ${state.score}`, 24, 40);
    ctx.font = `600 18px ${FONT}`; ctx.fillStyle = '#9aa3c7';
    ctx.fillText(`BEST ${Math.max(best, state.score)}   LEVEL ${state.level}   KILLS ${state.kills}`, 24, 66);
    // lives as mini ships
    for (let i = 0; i < state.lives; i++) {
      ctx.save(); ctx.translate(36 + i * 30, 92); ctx.rotate(-Math.PI / 2);
      ctx.strokeStyle = '#7fd4ff'; ctx.lineWidth = 2; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-8, 7); ctx.lineTo(-4, 0); ctx.lineTo(-8, -7); ctx.closePath(); ctx.stroke();
      ctx.restore();
    }
    ctx.textAlign = 'right'; ctx.fillStyle = '#9aa3c7'; ctx.font = `600 18px ${FONT}`;
    ctx.fillText('LARGE 20  •  MEDIUM 50  •  SMALL 100  •  UFO 250', FIELD.w - 24, 40);
    ctx.fillText(`EXTRA SHIP AT ${EXTRA_LIFE_AT.toLocaleString('en-US')}`, FIELD.w - 24, 66);
  }
  function drawTitle(state, best) {
    const p = panel(880, 520);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7fd4ff'; ctx.font = `800 72px ${FONT}`; ctx.shadowColor = '#2db8ff'; ctx.shadowBlur = 26;
    ctx.fillText('ASTEROIDS', FIELD.w / 2, p.y + 108); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f2f5ff'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText('Blast the rocks. Dodge the field. Mind the UFO.', FIELD.w / 2, p.y + 162);
    ctx.fillStyle = '#e0b36a'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Large rocks split in two  •  Small rocks are worth 100', FIELD.w / 2, p.y + 206);
    ctx.fillStyle = '#ff8a7a'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('The UFO shoots back — it is worth 250', FIELD.w / 2, p.y + 238);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('← → rotate  •  ↑ thrust  •  SPACE fire  •  SHIFT hyperspace', FIELD.w / 2, p.y + 296);
    ctx.fillText('3 ships  •  Extra ship at 10,000  •  P pauses  •  R restarts', FIELD.w / 2, p.y + 328);
    ctx.fillStyle = '#b678ff'; ctx.font = `600 19px ${FONT}`;
    ctx.fillText('Hyperspace is a gamble — 1 in 8 jumps ends in disaster.', FIELD.w / 2, p.y + 366);
    ctx.fillStyle = '#ffe066'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO LAUNCH', FIELD.w / 2, p.y + 440);
    if (best > 0) { ctx.fillStyle = '#9aa3c7'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 478); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(720, 470); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 58px ${FONT}`; ctx.fillText('SHIP DESTROYED', FIELD.w / 2, p.y + 94);
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 166);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  Kills ${state.kills}  •  Reached level ${state.level}`, FIELD.w / 2, p.y + 212);
    ctx.fillStyle = '#ffe066'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO FLY AGAIN', FIELD.w / 2, p.y + 314);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: keep moving — a still ship is a dead ship.', FIELD.w / 2, p.y + 356);
  }
  return { draw };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
function autopilot(state) {
  // point at the nearest rock, thrust toward it, fire constantly
  const s = state.ship;
  let target = null, td = Infinity;
  for (const r of state.rocks) {
    if (!s) break;
    const d = dist2(s.x, s.y, r.x, r.y);
    if (d < td) { td = d; target = r; }
  }
  if (!s || !target) return { left: false, right: false, thrust: false, fire: true, hyperspace: false };
  let want = Math.atan2(target.y - s.y, target.x - s.x);
  let diff = want - s.angle;
  while (diff > Math.PI) diff -= TAU;
  while (diff < -Math.PI) diff += TAU;
  return { left: diff < -0.12, right: diff > 0.12, thrust: Math.abs(diff) < 0.6, fire: Math.abs(diff) < 0.35, hyperspace: false };
}
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  const isEnd = name === 'end';
  const limit = isEnd ? 90 : 30;
  for (let i = 0; i < limit / STEP; i++) {
    world.step(STEP, autopilot(st));
    if (st.dead) break;
    if (!isEnd && st.score >= 50) break;
  }
  if (isEnd && !st.dead) { st.lives = 0; st.dead = true; st.score = Math.max(st.score, 1250); st.kills = Math.max(st.kills, 14); st.level = 3; }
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, lives: world.state.lives, level: world.state.level, kills: world.state.kills, rocks: world.state.rocks.length, dead: world.state.dead });
window.__world = world;
if (shot) {
  const scene = stageShot(shot, world);
  window.__screen = scene.screen;
  let painted = 0;
  (function paint() { renderer.draw(world.state, scene.screen, scene.best, false); if (++painted < 2) requestAnimationFrame(paint); else window.__shotReady = true; })();
} else {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE, best = readBest(), acc = 0, last = performance.now();
  window.__screen = screen;
  const announce = (m) => { status.textContent = m; };
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Flying. Rotate with Left and Right, thrust with Up, fire with Space.'); }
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
      let hyper = (actions & 8) !== 0;
      const stepInput = screen === SCREEN_PLAY
        ? { left: input.left(), right: input.right(), thrust: input.thrust(), fire: input.fire(), hyperspace: false }
        : { left: false, right: false, thrust: false, fire: false, hyperspace: false };
      while (acc >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        stepInput.hyperspace = hyper; hyper = false;
        const ev = world.step(STEP, stepInput);
        if (ev & 1) audio.play('shoot');
        if (ev & 2) audio.play('pop');
        if (ev & 4) audio.play('boom');
        if (ev & 8) audio.play('level');
        if (ev & 16) audio.play('extra');
        if (ev & 32) audio.play('ufo');
        if (ev & 128) audio.play('thrust');
        if (world.state.dead) endGame();
        acc -= STEP;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best, input.hasTouch());
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Asteroids. Press Space or click to launch.');
  requestAnimationFrame(frame);
}
