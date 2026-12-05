// EMBERWING — one-button flyer through a twilight canyon. A phoenix chick
// rides the dusk wind: tap, click or press Space to flap, thread the crystal
// gates, collect embers, and catch a golden ember for a shield that absorbs
// one hit. Gates speed up and narrow as you score; from 8 points some gates
// drift up and down, and gusts of wind push you around. One file, no
// libraries, no network. ?seed=N fixes the spawn dice.
// ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const GROUND_H = 46;
const STEP = 1 / 60;
const BEST_KEY = 'emberwing.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const GRAVITY = 1500;
const FLAP_VY = -475;
const MAX_FALL = 660;
const BIRD_X = 300;
const BIRD_R = 20;
const GATE_W = 92;
const GATE_SPACING = 340;
const SHAPES = {
  flap: { type: 'square', from: 620, to: 300, gain: 0.045, time: 0.08 },
  coin: { type: 'sine', from: 880, to: 1320, gain: 0.07, time: 0.15 },
  shield: { type: 'sine', from: 523, to: 1046, gain: 0.08, time: 0.28 },
  whoosh: { type: 'sawtooth', from: 300, to: 90, gain: 0.035, time: 0.18 },
  hit: { type: 'sawtooth', from: 220, to: 38, gain: 0.14, time: 0.6 },
  milestone: { type: 'triangle', from: 523, to: 1046, gain: 0.09, time: 0.42 },
  gust: { type: 'sawtooth', from: 170, to: 430, gain: 0.03, time: 0.5 },
};
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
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
  let actions = 0;
  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
  });
  canvas.addEventListener('mousedown', (e) => { e.preventDefault(); actions |= 1; });
  canvas.addEventListener('touchstart', (e) => { e.preventDefault(); actions |= 1; }, { passive: false });
  return {
    hasTouch: () => 'ontouchstart' in window,
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function circleRect(cx, cy, r, rx, ry, rw, rh) {
  const nx = clamp(cx, rx, rx + rw), ny = clamp(cy, ry, ry + rh);
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}
function createWorld(random) {
  const state = {
    bird: null, gates: [], embers: [], particles: [], clouds: [], lanterns: [], stars: [], texts: [],
    score: 0, gatesPassed: 0, embersCollected: 0, nearMiss: 0,
    spawnT: 0, gustT: 7, gust: 0, gustLeft: 0, gustDir: 0,
    time: 0, distance: 0, dead: false, dying: false, dieT: 0,
    shield: false, invuln: 0, flash: 0, shake: 0, banner: 0, bannerText: '',
    milestoneAt: 10, trailT: 0,
  };
  for (let i = 0; i < 90; i++) {
    state.stars.push({ x: random() * FIELD.w, y: random() * (FIELD.h * 0.55), r: 0.6 + random() * 1.6, tw: random() * TAU, sp: 0.6 + random() * 1.8 });
  }
  for (let i = 0; i < 7; i++) {
    state.clouds.push({ x: random() * FIELD.w, y: 50 + random() * 180, w: 120 + random() * 160, sp: 8 + random() * 14, a: 0.10 + random() * 0.12 });
  }
  for (let i = 0; i < 16; i++) {
    state.lanterns.push({ x: random() * FIELD.w, y: 120 + random() * 480, r: 2.5 + random() * 3, sp: 6 + random() * 10, sway: random() * TAU });
  }
  function speed() { return Math.min(210 + state.score * 7, 400); }
  function gapSize() { return Math.max(232 - state.score * 2.2, 168); }
  function level() { return 1 + Math.floor(state.score / 5); }
  function burst(x, y, color, n, spd) {
    for (let i = 0; i < n; i++) {
      const a = random() * TAU, sp = spd * (0.3 + random() * 0.9);
      state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35 + random() * 0.6, max: 0.95, color, r: 1.5 + random() * 3.2, grav: 0 });
    }
  }
  function floatText(x, y, text, color) {
    state.texts.push({ x, y, text, color, life: 1.1, max: 1.1 });
  }
  function spawnGate() {
    const moving = state.score >= 8 && random() < 0.55;
    const margin = 150;
    const gapY = margin + random() * (FIELD.h - GROUND_H - margin * 2);
    const gate = {
      x: FIELD.w + 60, gapY, baseGapY: gapY, gap: gapSize(),
      passed: false, moving, phase: random() * TAU, amp: moving ? 34 + random() * 24 : 0,
      hue: random(),
    };
    state.gates.push(gate);
    // ember inside the gap, most gates
    if (random() < 0.62) {
      state.embers.push({ x: gate.x + GATE_W / 2, y: gapY + (random() - 0.5) * (gapSize() * 0.45), kind: 'ember', bob: random() * TAU, taken: false });
    }
    // golden shield ember every 8th gate
    if ((state.gatesPassed + state.gates.length) % 8 === 0) {
      state.embers.push({ x: gate.x + GATE_W / 2, y: clamp(gapY - gapSize() / 2 - 46, 70, FIELD.h - GROUND_H - 70), kind: 'shield', bob: random() * TAU, taken: false });
    }
  }
  function newBird() {
    return { x: BIRD_X, y: FIELD.h * 0.45, vy: 0, rot: 0, wing: 0, flapT: 0 };
  }
  function reset() {
    state.bird = newBird();
    state.gates = []; state.embers = []; state.particles = []; state.texts = [];
    state.score = 0; state.gatesPassed = 0; state.embersCollected = 0; state.nearMiss = 0;
    state.spawnT = 1.1; state.gustT = 6 + random() * 5; state.gust = 0; state.gustLeft = 0;
    state.dead = false; state.dying = false; state.dieT = 0;
    state.shield = false; state.invuln = 0; state.flash = 0; state.shake = 0;
    state.banner = 0; state.bannerText = ''; state.milestoneAt = 10; state.trailT = 0;
    spawnGate();
  }
  function flap() {
    const b = state.bird; if (!b || state.dying) return 0;
    b.vy = FLAP_VY; b.flapT = 0.22;
    burst(b.x - 14, b.y + 10, '#ffb347', 5, 90);
    return 1;
  }
  function killBird() {
    const b = state.bird;
    burst(b.x, b.y, '#ffb347', 30, 300);
    burst(b.x, b.y, '#ff5d5d', 18, 220);
    burst(b.x, b.y, '#ffe066', 12, 180);
    state.shake = 1; state.flash = 0.5;
    state.dying = true; state.dieT = 1.0;
    return 16;
  }
  function step(dt, doFlap) {
    let ev = 0;
    state.time += dt;
    if (state.banner > 0) state.banner -= dt;
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 1.6);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 1.4);
    if (state.invuln > 0) state.invuln -= dt;
    for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += (p.grav || 0) * dt; p.vx *= (1 - 1.4 * dt); p.vy *= (1 - 1.4 * dt); p.life -= dt; }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const t of state.texts) { t.y -= 34 * dt; t.life -= dt; }
    state.texts = state.texts.filter((t) => t.life > 0);
    for (const c of state.clouds) { c.x -= c.sp * dt; if (c.x < -c.w) { c.x = FIELD.w + c.w * 0.5; c.y = 50 + random() * 180; } }
    for (const l of state.lanterns) {
      l.y -= l.sp * dt; l.sway += dt;
      l.x += Math.sin(l.sway * 0.9) * 12 * dt;
      if (l.y < -12) { l.y = FIELD.h - GROUND_H + 10; l.x = random() * FIELD.w; }
    }
    if (state.dead) return ev;
    const b = state.bird;
    if (doFlap) ev |= flap();
    // wind gusts
    if (state.gustLeft > 0) {
      state.gustLeft -= dt;
      b.vy += state.gust * dt;
      if (random() < 0.5) state.particles.push({ x: b.x + 260 + random() * 120, y: b.y - 60 + random() * 160, vx: -state.gustDir * 320, vy: (random() - 0.5) * 60, life: 0.5 + random() * 0.4, max: 0.9, color: '#ffd9a0', r: 1.5 + random() * 2, grav: 0 });
      if (state.gustLeft <= 0) state.gust = 0;
    } else {
      state.gustT -= dt;
      if (state.gustT <= 0) {
        state.gustDir = random() < 0.5 ? 1 : -1;
        state.gust = state.gustDir * (240 + random() * 120);
        state.gustLeft = 1.7;
        state.gustT = 6 + random() * 5;
        state.banner = 1.6; state.bannerText = state.gustDir > 0 ? 'WIND GUST — PUSHING DOWN' : 'WIND GUST — LIFTING YOU UP';
        ev |= 64;
      }
    }
    // physics
    b.vy = Math.min(b.vy + GRAVITY * dt, MAX_FALL);
    b.y += b.vy * dt;
    if (b.y < BIRD_R + 4) { b.y = BIRD_R + 4; if (b.vy < 0) b.vy = 0; }
    const targetRot = clamp(b.vy / 620, -0.42, 1.25);
    b.rot += (targetRot - b.rot) * Math.min(1, dt * 10);
    if (b.flapT > 0) b.flapT -= dt;
    b.wing += dt * (b.flapT > 0 ? 34 : 10);
    // ember trail
    state.trailT -= dt;
    if (state.trailT <= 0 && !state.dying) {
      state.trailT = 0.045;
      state.particles.push({ x: b.x - 20, y: b.y + 6 + (random() - 0.5) * 8, vx: -70 - random() * 40, vy: (random() - 0.5) * 30, life: 0.4 + random() * 0.3, max: 0.7, color: random() < 0.6 ? '#ffb347' : '#ff7a3d', r: 1.5 + random() * 2.5, grav: 0 });
    }
    // gates
    const sp = speed();
    state.distance += sp * dt;
    state.spawnT -= dt;
    if (state.spawnT <= 0) { spawnGate(); state.spawnT = GATE_SPACING / sp; }
    for (const g of state.gates) {
      g.x -= sp * dt;
      if (g.moving) g.gapY = g.baseGapY + Math.sin(state.time * 1.5 + g.phase) * g.amp;
    }
    state.gates = state.gates.filter((g) => g.x > -GATE_W - 40);
    for (const e of state.embers) { e.x -= sp * dt; e.bob += dt * 3; }
    state.embers = state.embers.filter((e) => !e.taken && e.x > -40);
    if (state.dying) {
      state.dieT -= dt;
      if (state.dieT <= 0) state.dead = true;
      return ev;
    }
    // gate pass / score
    for (const g of state.gates) {
      if (!g.passed && g.x + GATE_W < b.x - BIRD_R) {
        g.passed = true; state.gatesPassed++; state.score += 1; ev |= 8;
        // near-miss: cleared the gap with little room to spare
        const edge = Math.min(Math.abs((b.y - BIRD_R) - (g.gapY - g.gap / 2)), Math.abs((b.y + BIRD_R) - (g.gapY + g.gap / 2)));
        if (edge < 30) {
          state.nearMiss++; state.score += 2;
          floatText(b.x + 40, b.y - 44, 'CLOSE! +2', '#ffe066');
        }
        if (state.score >= state.milestoneAt) { state.milestoneAt += 10; ev |= 32; floatText(FIELD.w / 2, 200, `${state.score} POINTS — THE WIND QUICKENS`, '#7fd4ff'); }
      }
    }
    // ember pickup
    for (const e of state.embers) {
      const ey = e.y + Math.sin(e.bob) * 6;
      const dx = b.x - e.x, dy = b.y - ey;
      if (dx * dx + dy * dy < 34 * 34) {
        e.taken = true;
        if (e.kind === 'shield') {
          state.shield = true; ev |= 4;
          burst(e.x, ey, '#ffe066', 20, 200);
          floatText(e.x, ey - 30, 'SHIELD!', '#ffe066');
        } else {
          state.embersCollected++; state.score += 2; ev |= 2;
          burst(e.x, ey, '#ffb347', 12, 160);
          floatText(e.x, ey - 26, '+2', '#ffb347');
        }
      }
    }
    // collisions with gates
    if (state.invuln <= 0) {
      for (const g of state.gates) {
        const topH = g.gapY - g.gap / 2, botY = g.gapY + g.gap / 2;
        const hitTop = circleRect(b.x, b.y, BIRD_R - 3, g.x, -20, GATE_W, topH + 20);
        const hitBot = circleRect(b.x, b.y, BIRD_R - 3, g.x, botY, GATE_W, FIELD.h - GROUND_H - botY);
        if (hitTop || hitBot) {
          if (state.shield) {
            state.shield = false; state.invuln = 1.6;
            state.gates.splice(state.gates.indexOf(g), 1);
            burst(g.x + GATE_W / 2, b.y, '#ffe066', 26, 260);
            state.flash = 0.35; state.shake = 0.7;
            floatText(b.x + 30, b.y - 40, 'SHIELD ABSORBED IT', '#ffe066');
            ev |= 4;
          } else {
            ev |= killBird();
          }
          break;
        }
      }
    }
    // ground
    if (b.y + BIRD_R >= FIELD.h - GROUND_H) {
      b.y = FIELD.h - GROUND_H - BIRD_R;
      if (!state.dying) ev |= killBird();
    }
    return ev;
  }
  reset(); // ambient canyon behind the title screen
  return { state, reset, step, flap, speed, gapSize, level };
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
    ctx.fillStyle = 'rgba(12,6,22,0.84)'; ctx.strokeStyle = 'rgba(255,179,71,0.4)'; ctx.lineWidth = 1.5;
    ctx.shadowColor = 'rgba(255,140,50,0.35)'; ctx.shadowBlur = 30;
    rr(x, y, w, h, 18); ctx.fill(); ctx.stroke();
    ctx.restore();
    return { x, y, w, h };
  }
  function drawBird(b, t, shield, invuln) {
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot);
    const blink = invuln > 0 && Math.floor(t * 12) % 2 === 0;
    ctx.globalAlpha = blink ? 0.4 : 1;
    if (shield) {
      ctx.save(); ctx.strokeStyle = 'rgba(255,224,102,0.85)'; ctx.lineWidth = 2.5;
      ctx.shadowColor = '#ffe066'; ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.arc(0, 0, 32 + Math.sin(t * 5) * 2, 0, TAU); ctx.stroke(); ctx.restore();
    }
    ctx.shadowColor = '#ff8c32'; ctx.shadowBlur = 22;
    // tail feathers
    ctx.fillStyle = '#ff7a3d';
    const wag = Math.sin(t * 9) * 4;
    ctx.beginPath(); ctx.moveTo(-14, -4); ctx.quadraticCurveTo(-38, -14 + wag, -46, -6 + wag); ctx.quadraticCurveTo(-34, 2, -14, 4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e85d3d';
    ctx.beginPath(); ctx.moveTo(-14, 2); ctx.quadraticCurveTo(-36, 6 + wag, -44, 14 + wag); ctx.quadraticCurveTo(-30, 14, -12, 8); ctx.closePath(); ctx.fill();
    // body
    const body = ctx.createLinearGradient(-18, -16, 18, 16);
    body.addColorStop(0, '#ffe066'); body.addColorStop(0.45, '#ffb347'); body.addColorStop(1, '#ff7a3d');
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(0, 0, 21, 15, 0, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    // wing
    const flap = Math.sin(b.wing) * 0.9;
    ctx.save(); ctx.translate(-4, 0); ctx.rotate(-0.5 - flap * 0.55);
    const wing = ctx.createLinearGradient(0, 0, -26, -14);
    wing.addColorStop(0, '#ffd166'); wing.addColorStop(1, '#e85d3d');
    ctx.fillStyle = wing;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-18, -22, -30, -16); ctx.quadraticCurveTo(-20, -2, -2, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
    // crest + eye + beak
    ctx.fillStyle = '#ff5d5d';
    ctx.beginPath(); ctx.moveTo(8, -12); ctx.quadraticCurveTo(14, -26, 20, -20); ctx.quadraticCurveTo(16, -12, 12, -10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(9, -5, 4.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1c0a12'; ctx.beginPath(); ctx.arc(10.5, -5, 2.2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.moveTo(19, -3); ctx.lineTo(30, 1); ctx.lineTo(19, 5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function drawGate(g, t) {
    const topH = g.gapY - g.gap / 2, botY = g.gapY + g.gap / 2;
    const botH = FIELD.h - GROUND_H - botY;
    const hue = g.hue;
    const top1 = hue < 0.5 ? '#7fd4ff' : '#b678ff';
    const top2 = hue < 0.5 ? '#2d7fb8' : '#7a3fd1';
    function pillar(x, y, w, h, flip) {
      // local frame: origin at the gap-side edge, tip pointing into the gap
      ctx.save();
      ctx.translate(x, flip ? y : y + h);
      ctx.scale(1, flip ? -1 : 1);
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, top2); grad.addColorStop(0.5, top1); grad.addColorStop(1, top2);
      ctx.shadowColor = top1; ctx.shadowBlur = 16;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(6, -h);
      ctx.lineTo(w - 6, -h);
      ctx.lineTo(w - 2, -26);
      ctx.lineTo(w / 2 + 8, -10);
      ctx.lineTo(w / 2, 0);
      ctx.lineTo(w / 2 - 8, -10);
      ctx.lineTo(2, -26);
      ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      // facets
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(w * 0.3, -h + 8); ctx.lineTo(w * 0.22, -30); ctx.moveTo(w * 0.7, -h + 8); ctx.lineTo(w * 0.78, -30); ctx.stroke();
      // glowing rim at the gap edge
      ctx.fillStyle = '#ffe066'; ctx.shadowColor = '#ffe066'; ctx.shadowBlur = 12;
      ctx.fillRect(-3, -4, w + 6, 7);
      ctx.restore();
    }
    pillar(g.x, -4, GATE_W, topH + 4, false);
    pillar(g.x, botY, GATE_W, botH, true);
  }
  function drawEmber(e, t) {
    const y = e.y + Math.sin(e.bob) * 6;
    ctx.save(); ctx.translate(e.x, y);
    const gold = e.kind === 'shield';
    const col = gold ? '#ffe066' : '#ffb347';
    ctx.shadowColor = col; ctx.shadowBlur = 18;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(0, 0, gold ? 13 : 10, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(-3, -3, gold ? 4.5 : 3.5, 0, TAU); ctx.fill();
    if (gold) {
      ctx.strokeStyle = '#fff7cc'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 18 + Math.sin(t * 4) * 1.5, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }
  function draw(state, screen, best, showTouch) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    const dusk = clamp(state.score / 40, 0, 1); // sky deepens as you score
    const sky = ctx.createLinearGradient(0, 0, 0, FIELD.h);
    sky.addColorStop(0, dusk < 0.5 ? '#2a1745' : '#160a2e');
    sky.addColorStop(0.45, dusk < 0.5 ? '#7a2d4d' : '#3d1445');
    sky.addColorStop(0.75, '#c65a3a');
    sky.addColorStop(1, '#ff9a3d');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, cw, ch);
    const shx = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 20 : 0;
    const shy = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 20 : 0;
    ctx.translate(ox + shx * scale, oy + shy * scale); ctx.scale(scale, scale);
    // sun, low on the horizon
    const sunX = FIELD.w * 0.72, sunY = FIELD.h * 0.62;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 260);
    sunGlow.addColorStop(0, 'rgba(255,214,120,0.85)'); sunGlow.addColorStop(0.35, 'rgba(255,150,70,0.35)'); sunGlow.addColorStop(1, 'rgba(255,150,70,0)');
    ctx.fillStyle = sunGlow; ctx.beginPath(); ctx.arc(sunX, sunY, 260, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffe9b0'; ctx.beginPath(); ctx.arc(sunX, sunY, 52, 0, TAU); ctx.fill();
    // stars fade in as dusk deepens
    for (const s of state.stars) {
      ctx.globalAlpha = (0.25 + 0.65 * dusk) * (0.4 + 0.6 * Math.abs(Math.sin(state.time * s.sp + s.tw)));
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // clouds
    for (const c of state.clouds) {
      ctx.globalAlpha = c.a;
      ctx.fillStyle = '#ffd9c2';
      ctx.beginPath(); ctx.ellipse(c.x, c.y, c.w / 2, c.w / 5.5, 0, 0, TAU); ctx.ellipse(c.x + c.w * 0.22, c.y - 8, c.w / 3.4, c.w / 6.5, 0, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // far mountains (parallax layer 1)
    ctx.fillStyle = 'rgba(58,24,64,0.75)';
    ctx.beginPath(); ctx.moveTo(0, 560);
    const off1 = (state.distance * 0.12) % 640;
    for (let x = -640; x < FIELD.w + 640; x += 160) {
      const px = x - off1;
      ctx.lineTo(px + 80, 560 - (120 + ((x / 160) % 2 === 0 ? 60 : 10)));
      ctx.lineTo(px + 160, 560);
    }
    ctx.lineTo(FIELD.w, FIELD.h); ctx.lineTo(0, FIELD.h); ctx.closePath(); ctx.fill();
    // near cliffs (parallax layer 2)
    ctx.fillStyle = 'rgba(38,14,44,0.9)';
    ctx.beginPath(); ctx.moveTo(0, 620);
    const off2 = (state.distance * 0.3) % 480;
    for (let x = -480; x < FIELD.w + 480; x += 120) {
      const px = x - off2;
      ctx.lineTo(px + 60, 620 - (70 + ((x / 120) % 3 === 0 ? 50 : 12)));
      ctx.lineTo(px + 120, 620);
    }
    ctx.lineTo(FIELD.w, FIELD.h); ctx.lineTo(0, FIELD.h); ctx.closePath(); ctx.fill();
    // floating lanterns
    for (const l of state.lanterns) {
      ctx.save(); ctx.globalAlpha = 0.55 + 0.35 * Math.sin(l.sway * 2);
      ctx.shadowColor = '#ffb347'; ctx.shadowBlur = 12;
      ctx.fillStyle = '#ffcf7a';
      ctx.beginPath(); ctx.arc(l.x, l.y, l.r, 0, TAU); ctx.fill();
      ctx.restore();
    }
    for (const g of state.gates) drawGate(g, state.time);
    for (const e of state.embers) drawEmber(e, state.time);
    for (const p of state.particles) { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    // canyon floor with lava cracks
    const floorY = FIELD.h - GROUND_H;
    ctx.fillStyle = '#1c0a20'; ctx.fillRect(0, floorY, FIELD.w, GROUND_H);
    ctx.fillStyle = '#2c1230'; ctx.fillRect(0, floorY, FIELD.w, 6);
    ctx.save(); ctx.shadowColor = '#ff7a3d'; ctx.shadowBlur = 14;
    ctx.strokeStyle = '#ff9a3d'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    const crackOff = (state.distance * 0.9) % 220;
    for (let x = -220; x < FIELD.w + 220; x += 220) {
      const px = x - crackOff;
      ctx.moveTo(px, floorY + 14); ctx.lineTo(px + 34, floorY + 30); ctx.lineTo(px + 70, floorY + 18); ctx.lineTo(px + 110, floorY + 34);
    }
    ctx.stroke(); ctx.restore();
    if (state.bird) drawBird(state.bird, state.time, state.shield, state.invuln);
    // floating score texts
    ctx.textAlign = 'center';
    for (const t of state.texts) {
      ctx.globalAlpha = Math.max(0, t.life / t.max);
      ctx.fillStyle = t.color; ctx.font = `800 24px ${FONT}`;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
    drawHud(state, best);
    if (showTouch && screen === 'play') {
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,179,71,0.12)'; ctx.strokeStyle = 'rgba(255,179,71,0.5)'; ctx.lineWidth = 2;
      rr(FIELD.w - 150, FIELD.h - 120, 120, 72, 16); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,224,160,0.9)'; ctx.font = `800 22px ${FONT}`;
      ctx.fillText('TAP = FLAP', FIELD.w - 90, FIELD.h - 83);
      ctx.restore();
    }
    if (state.banner > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.banner);
      ctx.fillStyle = '#7fd4ff'; ctx.font = `800 30px ${FONT}`; ctx.shadowColor = '#7fd4ff'; ctx.shadowBlur = 12;
      ctx.fillText(state.bannerText, FIELD.w / 2, 150); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    if (state.flash > 0) { ctx.fillStyle = `rgba(255,80,60,${state.flash * 0.4})`; ctx.fillRect(0, 0, FIELD.w, FIELD.h); }
    const vg = ctx.createRadialGradient(FIELD.w / 2, FIELD.h / 2, FIELD.h * 0.45, FIELD.w / 2, FIELD.h / 2, FIELD.h * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.4)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    if (screen === 'title') drawTitle(state, best);
    if (screen === 'paused') drawPanel('PAUSED', 'Press P or Space to resume  •  R restarts');
    if (screen === 'over') drawOver(state, best);
    ctx.restore();
  }
  function drawHud(state, best) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fff3d6'; ctx.font = `800 64px ${FONT}`;
    ctx.shadowColor = 'rgba(255,140,50,0.6)'; ctx.shadowBlur = 18;
    ctx.fillText(String(state.score), FIELD.w / 2, 84); ctx.shadowBlur = 0;
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffd9a0'; ctx.font = `600 19px ${FONT}`;
    ctx.fillText(`BEST ${Math.max(best, state.score)}`, 24, 40);
    ctx.fillText(`LEVEL ${1 + Math.floor(state.score / 5)}`, 24, 66);
    ctx.textAlign = 'right';
    ctx.fillText(`EMBERS ${state.embersCollected}`, FIELD.w - 24, 40);
    ctx.fillText(`GATES ${state.gatesPassed}   CLOSE CALLS ${state.nearMiss}`, FIELD.w - 24, 66);
    if (state.shield) {
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffe066'; ctx.font = `800 20px ${FONT}`;
      ctx.fillText('◈ SHIELD READY', FIELD.w / 2, 122);
    }
  }
  function drawTitle(state, best) {
    const p = panel(880, 540);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb347'; ctx.font = `800 76px ${FONT}`; ctx.shadowColor = '#ff8c32'; ctx.shadowBlur = 26;
    ctx.fillText('EMBERWING', FIELD.w / 2, p.y + 112); ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff3d6'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText('A phoenix chick rides the dusk wind through the crystal canyon.', FIELD.w / 2, p.y + 166);
    ctx.fillStyle = '#7fd4ff'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Thread the crystal gates  •  Embers are +2  •  Close calls pay +2', FIELD.w / 2, p.y + 210);
    ctx.fillStyle = '#ffe066'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Golden ember = shield — it absorbs one crystal hit', FIELD.w / 2, p.y + 242);
    ctx.fillStyle = '#ffd9a0'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('From 8 points some gates drift  •  Wind gusts push you up or down', FIELD.w / 2, p.y + 274);
    ctx.fillStyle = '#b9a8c9'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('SPACE / CLICK / TAP to flap  •  P pauses  •  R restarts', FIELD.w / 2, p.y + 322);
    ctx.fillStyle = '#ff9a9a'; ctx.font = `600 19px ${FONT}`;
    ctx.fillText('One touch of crystal — or the canyon floor — ends the flight.', FIELD.w / 2, p.y + 356);
    ctx.fillStyle = '#ffe066'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR TAP TO FLY', FIELD.w / 2, p.y + 438);
    if (best > 0) { ctx.fillStyle = '#b9a8c9'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 478); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#fff3d6'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#b9a8c9'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(720, 480); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff7a6a'; ctx.font = `800 56px ${FONT}`; ctx.fillText('THE WIND DIES', FIELD.w / 2, p.y + 92);
    ctx.fillStyle = '#fff3d6'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 164);
    ctx.fillStyle = '#b9a8c9'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  Gates ${state.gatesPassed}  •  Embers ${state.embersCollected}`, FIELD.w / 2, p.y + 210);
    ctx.fillText(`Close calls ${state.nearMiss}  •  Reached level ${1 + Math.floor(state.score / 5)}`, FIELD.w / 2, p.y + 244);
    ctx.fillStyle = '#ffe066'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO FLY AGAIN', FIELD.w / 2, p.y + 322);
    ctx.fillStyle = '#b9a8c9'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: flap in small taps — the gap is kinder than it looks.', FIELD.w / 2, p.y + 364);
  }
  return { draw };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
function autopilot(state) {
  const b = state.bird;
  if (!b || state.dying) return false;
  // aim for the centre of the next gate gap; hover mid-air otherwise
  let target = FIELD.h * 0.45;
  for (const g of state.gates) {
    if (g.x + GATE_W > b.x - 40) { target = g.gapY; break; }
  }
  if (b.y > target + 4 && b.vy > -120) return true;
  if (b.y > FIELD.h - GROUND_H - 130 && b.vy > 0) return true;
  return false;
}
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  const isEnd = name === 'end';
  const limit = isEnd ? 90 : 40;
  for (let i = 0; i < limit / STEP; i++) {
    world.step(STEP, autopilot(st));
    if (st.dead) break;
    if (!isEnd && st.score >= 5) break;
  }
  if (isEnd && !st.dead) { st.dying = true; st.dieT = 0.01; world.step(STEP, false); st.score = Math.max(st.score, 14); st.gatesPassed = Math.max(st.gatesPassed, 9); st.embersCollected = Math.max(st.embersCollected, 3); }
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, gates: world.state.gatesPassed, embers: world.state.embersCollected, shield: world.state.shield, dead: world.state.dead, birdY: Math.round(world.state.bird ? world.state.bird.y : -1) });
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
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Flying. Space, click or tap to flap. Thread the crystal gates.'); }
  function endGame() { screen = SCREEN_OVER; window.__screen = screen; audio.play('hit'); if (world.state.score > best) { best = world.state.score; saveBest(best); } announce(`Game over. Score ${world.state.score}. Best ${best}.`); }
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
      const stepInput = screen === SCREEN_PLAY ? (actions & 1) !== 0 : autopilot(world.state);
      while (acc >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        const ev = world.step(STEP, stepInput);
        if (ev & 1) audio.play('flap');
        if (ev & 2) audio.play('coin');
        if (ev & 4) audio.play('shield');
        if (ev & 8) audio.play('whoosh');
        if (ev & 16) audio.play('hit');
        if (ev & 32) audio.play('milestone');
        if (ev & 64) audio.play('gust');
        if (screen === SCREEN_TITLE && world.state.dead) world.reset();
        if (world.state.dead) endGame();
        acc -= STEP;
        if (screen !== SCREEN_TITLE && screen !== SCREEN_PLAY) break;
      }
      if (screen === SCREEN_TITLE) acc = 0;
    } else acc = 0;
    renderer.draw(world.state, screen, best, input.hasTouch());
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Emberwing. Press Space, click or tap to fly.');
  requestAnimationFrame(frame);
}
