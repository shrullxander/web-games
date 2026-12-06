// STORMKITE — one-button flyer over a stormy night sea. A golden kite rides
// the tempest: tap, click or press Space to tug the string, thread the
// lightning spires, ride gust currents, collect storm orbs, and catch a
// Stormheart for a shield that absorbs one hit. Spires speed up and narrow
// as you score; from 8 points some gaps drift, and the storm deepens every
// 10 gates with heavier rain and lightning. One file, no libraries, no
// network. ?seed=N fixes the spawn dice. ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const SEA_H = 64;
const STEP = 1 / 60;
const BEST_KEY = 'stormkite.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const GRAVITY = 1400;
const FLAP_VY = -460;
const MAX_FALL = 640;
const KITE_X = 300;
const KITE_R = 18;
const SPIRE_W = 84;
const SPIRE_SPACING = 330;
const SHAPES = {
  tug: { type: 'square', from: 540, to: 260, gain: 0.05, time: 0.09 },
  orb: { type: 'sine', from: 880, to: 1560, gain: 0.07, time: 0.16 },
  shield: { type: 'sine', from: 392, to: 1175, gain: 0.09, time: 0.34 },
  whoosh: { type: 'sawtooth', from: 260, to: 80, gain: 0.04, time: 0.2 },
  hit: { type: 'sawtooth', from: 200, to: 34, gain: 0.15, time: 0.65 },
  milestone: { type: 'triangle', from: 523, to: 1046, gain: 0.09, time: 0.45 },
  gust: { type: 'sawtooth', from: 150, to: 420, gain: 0.035, time: 0.5 },
  thunder: { type: 'sawtooth', from: 90, to: 40, gain: 0.12, time: 0.9 },
};
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
function createAudio() {
  let ctx = null, muted = false;
  function unlock() { if (ctx) return; try { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); } catch { ctx = null; } }
  function play(name) {
    const sh = SHAPES[name]; if (!sh || !ctx || muted) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = sh.type; o.frequency.setValueAtTime(sh.from, now);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, sh.to), now + sh.time);
    g.gain.setValueAtTime(sh.gain, now); g.gain.exponentialRampToValueAtTime(0.0001, now + sh.time);
    o.connect(g).connect(ctx.destination); o.start(now); o.stop(now + sh.time + 0.02);
  }
  function thunder() {
    if (!ctx || muted) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime, dur = 0.9;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) * 0.5;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(f).connect(g).connect(ctx.destination); src.start(now);
  }
  return { unlock, play, thunder, toggleMute() { muted = !muted; return muted; }, isMuted: () => muted };
}
function createInput(canvas) {
  let actions = 0;
  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
    if (e.code === 'KeyM') actions |= 8;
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
    kite: null, spires: [], orbs: [], particles: [], rain: [], clouds: [], stars: [], texts: [], gusts: [],
    score: 0, spiresPassed: 0, orbsCollected: 0, nearMiss: 0,
    spawnT: 0, gustT: 6, lightningT: 4, lightning: 0, bolt: null, boltT: 0,
    time: 0, distance: 0, dead: false, dying: false, dieT: 0,
    shield: false, invuln: 0, flash: 0, shake: 0, banner: 0, bannerText: '',
    milestoneAt: 10, trailT: 0, beamA: 0,
  };
  for (let i = 0; i < 70; i++) {
    state.stars.push({ x: random() * FIELD.w, y: random() * (FIELD.h * 0.4), r: 0.6 + random() * 1.5, tw: random() * TAU, sp: 0.6 + random() * 1.8 });
  }
  for (let i = 0; i < 6; i++) {
    state.clouds.push({ x: random() * FIELD.w, y: 30 + random() * 130, s: 0.7 + random() * 0.9, v: 8 + random() * 14 });
  }
  for (let i = 0; i < 130; i++) {
    state.rain.push({ x: random() * FIELD.w, y: random() * FIELD.h, v: 520 + random() * 260, len: 12 + random() * 14 });
  }
  return state;
}
function gapFor(score) { return Math.max(168, 214 - score * 2.2); }
function speedFor(score) { return Math.min(335, 205 + score * 6); }
function spawnSpire(w, x) {
  const gap = gapFor(w.spiresPassed);
  const minC = 110 + gap / 2, maxC = FIELD.h - SEA_H - 90 - gap / 2;
  const cy = minC + Math.random() * (maxC - minC);
  const drift = w.spiresPassed >= 8 && Math.random() < 0.45;
  const spire = { x, gap, cy, baseCy: cy, drift, driftPh: Math.random() * TAU, driftAmp: 34 + Math.random() * 26, driftSp: 0.9 + Math.random() * 0.7, scored: false, charged: Math.random() < 0.3 };
  w.spires.push(spire);
  // gust current between spires
  if (w.spiresPassed >= 3 && Math.random() < 0.55) {
    w.gusts.push({ x: x + SPIRE_SPACING * 0.55, w: 120, dir: Math.random() < 0.5 ? -1 : 1, str: 250 + Math.random() * 90, life: 6 });
  }
  // storm orb in the gap, sometimes a golden Stormheart
  const heart = w.spiresPassed > 0 && w.spiresPassed % 7 === 6;
  if (Math.random() < 0.62 || heart) {
    w.orbs.push({ x: x + SPIRE_W / 2, y: cy + (Math.random() * 0.5 - 0.25) * gap, heart, r: heart ? 15 : 11, ph: Math.random() * TAU, taken: false });
  }
}
function resetWorld(w, random) {
  w.kite = { y: FIELD.h * 0.42, vy: 0, rot: 0, flapT: 0 };
  w.spires = []; w.orbs = []; w.particles = []; w.texts = []; w.gusts = [];
  w.score = 0; w.spiresPassed = 0; w.orbsCollected = 0; w.nearMiss = 0;
  w.spawnT = 0; w.gustT = 6; w.lightningT = 4; w.lightning = 0; w.bolt = null; w.boltT = 0;
  w.time = 0; w.distance = 0; w.dead = false; w.dying = false; w.dieT = 0;
  w.shield = false; w.invuln = 0; w.flash = 0; w.shake = 0; w.banner = 0; w.bannerText = '';
  w.milestoneAt = 10; w.trailT = 0;
  // first spire at the spawn line so the next timed spawn lands exactly one
  // spacing behind the last one — never two spires on top of each other
  for (let i = 0; i < 3; i++) spawnSpire(w, FIELD.w + 80 + i * SPIRE_SPACING);
  w.spawnT = SPIRE_SPACING;
}
function burst(w, x, y, color, n, spd) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, s = (0.3 + Math.random() * 0.7) * spd;
    w.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: 0.5 + Math.random() * 0.5, max: 1, r: 2 + Math.random() * 3.5, color });
  }
}
function addText(w, x, y, str, color) { w.texts.push({ x, y, str, color: color || '#f5d67a', life: 1.1, max: 1.1 }); }
function die(w, audio, status) {
  if (w.dead || w.dying) return;
  if (w.shield) {
    w.shield = false; w.invuln = 1.6; w.flash = 0.35; w.shake = 10;
    burst(w, KITE_X, w.kite.y, '#7fd4ff', 26, 320);
    addText(w, KITE_X, w.kite.y - 44, 'SHIELD!', '#7fd4ff');
    audio.play('shield');
    return;
  }
  w.dying = true; w.dieT = 0; w.shake = 16;
  burst(w, KITE_X, w.kite.y, '#ffd166', 30, 380);
  burst(w, KITE_X, w.kite.y, '#ff5d5d', 18, 260);
  audio.play('hit');
  if (status) status.textContent = 'Game over. Score ' + w.score + '. Press R to fly again.';
}
function update(w, dt, audio, status) {
  w.time += dt;
  w.beamA += dt * 0.55;
  if (w.flash > 0) w.flash -= dt;
  if (w.shake > 0) w.shake = Math.max(0, w.shake - dt * 26);
  if (w.invuln > 0) w.invuln -= dt;
  if (w.banner > 0) w.banner -= dt;
  if (w.lightning > 0) w.lightning -= dt;
  // lightning storm flashes
  w.lightningT -= dt;
  if (w.lightningT <= 0) {
    w.lightningT = 5 + Math.random() * 7;
    w.lightning = 0.22;
    const bx = 120 + Math.random() * (FIELD.w - 240);
    w.bolt = { x: bx, pts: [], life: 0.3 };
    let y = 0, x = bx;
    while (y < 300) { y += 34 + Math.random() * 30; x += (Math.random() - 0.5) * 56; w.bolt.pts.push({ x, y }); }
    audio.thunder();
  }
  if (w.bolt) { w.bolt.life -= dt; if (w.bolt.life <= 0) w.bolt = null; }
  // rain
  for (const r of w.rain) {
    r.y += r.v * dt; r.x -= r.v * 0.22 * dt;
    if (r.y > FIELD.h) { r.y = -20; r.x = Math.random() * (FIELD.w + 80); }
    if (r.x < -20) r.x = FIELD.w + 10;
  }
  for (const c of w.clouds) { c.x -= c.v * dt; if (c.x < -260) { c.x = FIELD.w + 120; c.y = 30 + Math.random() * 130; } }
  for (const s of w.stars) s.tw += dt * s.sp;
  // particles + texts
  for (let i = w.particles.length - 1; i >= 0; i--) {
    const p = w.particles[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt;
    if (p.life <= 0) w.particles.splice(i, 1);
  }
  for (let i = w.texts.length - 1; i >= 0; i--) {
    const t = w.texts[i]; t.life -= dt; t.y -= 34 * dt;
    if (t.life <= 0) w.texts.splice(i, 1);
  }
  if (w.dying) {
    w.dieT += dt;
    w.kite.vy = Math.min(w.kite.vy + GRAVITY * dt, MAX_FALL + 160);
    w.kite.y += w.kite.vy * dt;
    w.kite.rot = Math.min(1.35, w.kite.rot + dt * 5);
    if (w.kite.y > FIELD.h - SEA_H - 8 || w.dieT > 1.15) { w.dead = true; }
    return;
  }
  const k = w.kite;
  // gust currents push the kite
  let gustForce = 0;
  for (const g of w.gusts) {
    if (Math.abs(KITE_X - g.x) < g.w / 2) gustForce += g.dir * g.str;
  }
  k.vy += (GRAVITY + gustForce) * dt;
  k.vy = clamp(k.vy, -560, MAX_FALL);
  k.y += k.vy * dt;
  k.rot = clamp(k.vy / 620, -0.5, 0.85);
  if (k.flapT > 0) k.flapT -= dt;
  // trail sparkles
  w.trailT -= dt;
  if (w.trailT <= 0) {
    w.trailT = 0.07;
    w.particles.push({ x: KITE_X - 22, y: k.y + 8, vx: -90 - Math.random() * 40, vy: 20 + Math.random() * 30, life: 0.45, max: 0.45, r: 2 + Math.random() * 2, color: '#ffd166' });
  }
  // ceiling + sea
  if (k.y < KITE_R) { k.y = KITE_R; k.vy = Math.max(k.vy, 0); }
  if (k.y > FIELD.h - SEA_H - KITE_R + 4) { die(w, audio, status); return; }
  const speed = speedFor(w.spiresPassed);
  w.distance += speed * dt;
  // spawn
  w.spawnT -= speed * dt;
  if (w.spawnT <= 0) { spawnSpire(w, FIELD.w + 80); w.spawnT = SPIRE_SPACING; }
  // move spires, gusts, orbs
  for (const s of w.spires) {
    s.x -= speed * dt;
    if (s.drift) s.cy = s.baseCy + Math.sin(w.time * s.driftSp + s.driftPh) * s.driftAmp;
  }
  for (const g of w.gusts) { g.x -= speed * dt; g.life -= dt; }
  w.gusts = w.gusts.filter((g) => g.x > -160 && g.life > 0);
  for (const o of w.orbs) { o.x -= speed * dt; o.ph += dt * 4; }
  w.orbs = w.orbs.filter((o) => o.x > -40 && !o.taken);
  w.spires = w.spires.filter((s) => s.x > -SPIRE_W - 60);
  // gust warning timer
  w.gustT -= dt;
  if (w.gustT <= 0) { w.gustT = 6 + Math.random() * 4; audio.play('gust'); }
  // scoring + collisions
  for (const s of w.spires) {
    if (!s.scored && s.x + SPIRE_W < KITE_X - KITE_R) {
      s.scored = true; w.spiresPassed++; w.score++;
      audio.play('whoosh');
      if (w.score >= w.milestoneAt) {
        w.milestoneAt += 10;
        w.banner = 2.2; w.bannerText = 'THE STORM DEEPENS';
        audio.play('milestone');
        addText(w, KITE_X, k.y - 60, '+ STORM SURGE', '#7fd4ff');
      }
    }
    const topH = s.cy - s.gap / 2, botY = s.cy + s.gap / 2;
    if (w.invuln <= 0 && (circleRect(KITE_X, k.y, KITE_R - 3, s.x, -20, SPIRE_W, topH + 20) ||
        circleRect(KITE_X, k.y, KITE_R - 3, s.x, botY, SPIRE_W, FIELD.h - SEA_H - botY))) {
      // near-miss check happens before the fatal hit registers below
      die(w, audio, status);
      if (w.dying) return;
    }
    // near miss: threaded the gap within 26px of a spire edge
    if (!s.scored && s.x + SPIRE_W < KITE_X + KITE_R + 4 && s.x > KITE_X - KITE_R - SPIRE_W) {
      const clearance = Math.min(Math.abs(k.y - topH), Math.abs(k.y - botY));
      if (clearance < 30 && !s.nearCounted) { s.nearCounted = true; w.nearMiss++; w.score++; addText(w, KITE_X + 30, k.y - 40, 'CLOSE! +1', '#8fe6a8'); audio.play('orb'); }
    }
  }
  // orb pickup
  for (const o of w.orbs) {
    if (o.taken) continue;
    const dx = KITE_X - o.x, dy = k.y - (o.y + Math.sin(o.ph) * 5);
    if (dx * dx + dy * dy < (KITE_R + o.r + 4) * (KITE_R + o.r + 4)) {
      o.taken = true;
      if (o.heart) {
        w.shield = true; w.score += 3; w.orbsCollected++;
        burst(w, o.x, o.y, '#ffd166', 24, 300);
        addText(w, o.x, o.y - 30, 'STORMHEART! +3 · SHIELD', '#ffd166');
        audio.play('shield');
      } else {
        w.score += 2; w.orbsCollected++;
        burst(w, o.x, o.y, '#7fd4ff', 14, 220);
        addText(w, o.x, o.y - 24, '+2', '#7fd4ff');
        audio.play('orb');
      }
    }
  }
}
function drawBackground(ctx, w) {
  // night storm sky
  const sky = ctx.createLinearGradient(0, 0, 0, FIELD.h);
  sky.addColorStop(0, '#070b1e'); sky.addColorStop(0.45, '#12233f');
  sky.addColorStop(0.75, '#1d3a52'); sky.addColorStop(1, '#0a1a2c');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  if (w.lightning > 0) { ctx.fillStyle = 'rgba(190,220,255,' + (w.lightning * 1.4).toFixed(3) + ')'; ctx.fillRect(0, 0, FIELD.w, FIELD.h - SEA_H); }
  // moon + glow
  const mg = ctx.createRadialGradient(1060, 110, 8, 1060, 110, 150);
  mg.addColorStop(0, 'rgba(240,244,255,.95)'); mg.addColorStop(0.25, 'rgba(200,220,255,.35)'); mg.addColorStop(1, 'rgba(200,220,255,0)');
  ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(1060, 110, 150, 0, TAU); ctx.fill();
  ctx.fillStyle = '#eef2ff'; ctx.beginPath(); ctx.arc(1060, 110, 34, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(160,180,220,.5)';
  ctx.beginPath(); ctx.arc(1050, 102, 7, 0, TAU); ctx.arc(1072, 120, 5, 0, TAU); ctx.arc(1062, 92, 4, 0, TAU); ctx.fill();
  // stars
  for (const s of w.stars) {
    ctx.globalAlpha = 0.35 + 0.45 * Math.abs(Math.sin(s.tw));
    ctx.fillStyle = '#dfe9ff'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // clouds
  for (const c of w.clouds) {
    ctx.fillStyle = 'rgba(24,34,58,.85)';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 120 * c.s, 26 * c.s, 0, 0, TAU);
    ctx.ellipse(c.x - 70 * c.s, c.y + 8 * c.s, 70 * c.s, 18 * c.s, 0, 0, TAU);
    ctx.ellipse(c.x + 70 * c.s, c.y + 10 * c.s, 76 * c.s, 20 * c.s, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(70,100,150,.25)';
    ctx.beginPath(); ctx.ellipse(c.x, c.y - 10 * c.s, 110 * c.s, 14 * c.s, 0, 0, TAU); ctx.fill();
  }
  // distant headland + lighthouse with sweeping beam
  ctx.fillStyle = '#0b1526';
  ctx.beginPath(); ctx.moveTo(0, FIELD.h - SEA_H); ctx.lineTo(0, FIELD.h - SEA_H - 96);
  ctx.lineTo(70, FIELD.h - SEA_H - 130); ctx.lineTo(150, FIELD.h - SEA_H - 88);
  ctx.lineTo(210, FIELD.h - SEA_H - 104); ctx.lineTo(260, FIELD.h - SEA_H); ctx.closePath(); ctx.fill();
  const lx = 108, ly = FIELD.h - SEA_H - 128;
  ctx.fillStyle = '#101c30'; ctx.fillRect(lx - 13, ly, 26, 128);
  ctx.fillStyle = '#e8b64c'; ctx.fillRect(lx - 13, ly + 26, 26, 14); ctx.fillRect(lx - 13, ly + 66, 26, 14);
  ctx.fillStyle = '#ffd166'; ctx.fillRect(lx - 9, ly - 14, 18, 16);
  ctx.fillStyle = '#fff6cf'; ctx.beginPath(); ctx.arc(lx, ly - 6, 7, 0, TAU); ctx.fill();
  const beamLen = 520, beamAng = -0.5 + 0.55 * Math.sin(w.beamA);
  ctx.save(); ctx.translate(lx, ly - 6); ctx.rotate(beamAng);
  const bg = ctx.createLinearGradient(0, 0, beamLen, 0);
  bg.addColorStop(0, 'rgba(255,240,180,.34)'); bg.addColorStop(1, 'rgba(255,240,180,0)');
  ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(beamLen, -52); ctx.lineTo(beamLen, 52); ctx.lineTo(0, 6); ctx.closePath(); ctx.fill();
  ctx.restore();
  // lightning bolt
  if (w.bolt) {
    ctx.save(); ctx.globalAlpha = clamp(w.bolt.life * 3, 0, 1);
    ctx.strokeStyle = '#cfe4ff'; ctx.lineWidth = 4; ctx.shadowColor = '#8fb8ff'; ctx.shadowBlur = 22;
    ctx.beginPath(); ctx.moveTo(w.bolt.x, 0);
    for (const p of w.bolt.pts) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.restore();
  }
  // sea
  const sea = ctx.createLinearGradient(0, FIELD.h - SEA_H, 0, FIELD.h);
  sea.addColorStop(0, '#123a4d'); sea.addColorStop(0.5, '#0b2436'); sea.addColorStop(1, '#06121f');
  ctx.fillStyle = sea; ctx.fillRect(0, FIELD.h - SEA_H, FIELD.w, SEA_H);
  ctx.strokeStyle = 'rgba(140,220,255,.5)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= FIELD.w; x += 16) {
    const y = FIELD.h - SEA_H + 8 + Math.sin(x * 0.02 + w.time * 2.2) * 5 + Math.sin(x * 0.045 - w.time * 3.1) * 3;
    if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(140,220,255,.22)';
  ctx.beginPath();
  for (let x = 0; x <= FIELD.w; x += 16) {
    const y = FIELD.h - SEA_H + 34 + Math.sin(x * 0.025 - w.time * 1.7 + 2) * 5;
    if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,214,122,.16)';
  ctx.fillRect(0, FIELD.h - SEA_H, FIELD.w, 2);
}
function drawSpire(ctx, s, time) {
  const topH = s.cy - s.gap / 2, botY = s.cy + s.gap / 2;
  const grad = ctx.createLinearGradient(s.x, 0, s.x + SPIRE_W, 0);
  grad.addColorStop(0, '#1a2f4d'); grad.addColorStop(0.5, '#3d6a94'); grad.addColorStop(1, '#16283f');
  const jag = (x0, y0, x1, y1, teeth) => {
    ctx.beginPath(); ctx.moveTo(x0, y0);
    for (let i = 0; i <= teeth; i++) {
      const t = i / teeth, x = x0 + (x1 - x0) * t;
      const jut = (i % 2 === 0 ? 1 : -1) * (4 + (i * 7) % 9);
      ctx.lineTo(x + jut, y0 + (y1 - y0) * t);
    }
    ctx.lineTo(x1, y1); ctx.closePath();
  };
  // top spire (hangs from the storm)
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(s.x, 0); ctx.lineTo(s.x + SPIRE_W, 0);
  ctx.lineTo(s.x + SPIRE_W - 8, topH - 26); ctx.lineTo(s.x + SPIRE_W / 2 + 10, topH);
  ctx.lineTo(s.x + SPIRE_W / 2 - 12, topH - 6); ctx.lineTo(s.x + 8, topH - 26);
  ctx.closePath(); ctx.fill();
  // bottom spire (rises from the sea)
  ctx.beginPath();
  ctx.moveTo(s.x, FIELD.h - SEA_H); ctx.lineTo(s.x + SPIRE_W, FIELD.h - SEA_H);
  ctx.lineTo(s.x + SPIRE_W - 8, botY + 26); ctx.lineTo(s.x + SPIRE_W / 2 + 10, botY);
  ctx.lineTo(s.x + SPIRE_W / 2 - 12, botY + 6); ctx.lineTo(s.x + 8, botY + 26);
  ctx.closePath(); ctx.fill();
  // charged glow edges
  const edge = s.charged ? '#9fd8ff' : '#ffd166';
  ctx.save();
  ctx.shadowColor = edge; ctx.shadowBlur = s.charged ? 18 : 10;
  ctx.fillStyle = edge;
  ctx.fillRect(s.x - 2, topH - 7, SPIRE_W + 4, 6);
  ctx.fillRect(s.x - 2, botY + 1, SPIRE_W + 4, 6);
  ctx.restore();
  // crackling arcs on charged spires
  if (s.charged) {
    ctx.save(); ctx.strokeStyle = 'rgba(180,225,255,.85)'; ctx.lineWidth = 1.6;
    ctx.shadowColor = '#8fb8ff'; ctx.shadowBlur = 8;
    const flick = Math.sin(time * 23 + s.x) * 6;
    ctx.beginPath(); ctx.moveTo(s.x + 14, topH - 60);
    ctx.lineTo(s.x + 30 + flick, topH - 40); ctx.lineTo(s.x + 18 - flick, topH - 22); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(s.x + SPIRE_W - 16, botY + 60);
    ctx.lineTo(s.x + SPIRE_W - 32 - flick, botY + 40); ctx.lineTo(s.x + SPIRE_W - 20 + flick, botY + 22); ctx.stroke();
    ctx.restore();
  }
  // warning chevron on drifting gaps
  if (s.drift) {
    ctx.fillStyle = 'rgba(255,214,122,.9)';
    const cyMid = s.cy, bob = Math.sin(time * 3 + s.driftPh) * 4;
    ctx.beginPath();
    ctx.moveTo(s.x + SPIRE_W / 2, cyMid - 12 + bob); ctx.lineTo(s.x + SPIRE_W / 2 + 9, cyMid + 2 + bob); ctx.lineTo(s.x + SPIRE_W / 2 - 9, cyMid + 2 + bob);
    ctx.closePath(); ctx.fill();
  }
}
function drawGust(ctx, g, time) {
  const up = g.dir < 0;
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = up ? '#8fe6a8' : '#ff9a7a'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const x = g.x - 36 + i * 36;
    const off = ((time * 160 + i * 44) % 130);
    const y0 = up ? 560 - off : 120 + off;
    ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + (up ? -34 : 34)); ctx.stroke();
    ctx.beginPath();
    const ay = up ? y0 - 34 : y0 + 34;
    ctx.moveTo(x - 7, ay + (up ? 9 : -9)); ctx.lineTo(x, ay); ctx.lineTo(x + 7, ay + (up ? 9 : -9)); ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.font = '700 13px ' + FONT; ctx.textAlign = 'center';
  ctx.fillStyle = up ? '#8fe6a8' : '#ff9a7a';
  ctx.fillText(up ? 'UPDRAFT' : 'DOWNDRAFT', g.x, up ? 640 : 96);
  ctx.restore();
}
function drawOrb(ctx, o) {
  const bob = Math.sin(o.ph) * 5;
  ctx.save();
  ctx.shadowColor = o.heart ? '#ffd166' : '#7fd4ff'; ctx.shadowBlur = 16;
  const g = ctx.createRadialGradient(o.x - 3, o.y + bob - 3, 1, o.x, o.y + bob, o.r + 4);
  if (o.heart) { g.addColorStop(0, '#fff3c4'); g.addColorStop(0.5, '#ffd166'); g.addColorStop(1, '#c8862a'); }
  else { g.addColorStop(0, '#eafaff'); g.addColorStop(0.5, '#7fd4ff'); g.addColorStop(1, '#2d7fb8'); }
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(o.x, o.y + bob, o.r, 0, TAU); ctx.fill();
  ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(o.x, o.y + bob, o.r + 5, o.ph, o.ph + 4.4); ctx.stroke();
  if (o.heart) {
    ctx.fillStyle = '#7a4d00'; ctx.font = '900 13px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('★', o.x, o.y + bob + 1);
  }
  ctx.restore();
}
function drawKite(ctx, k, w) {
  ctx.save();
  ctx.translate(KITE_X, k.y);
  ctx.rotate(k.rot);
  // string + tail ribbons trailing behind
  ctx.strokeStyle = 'rgba(240,230,200,.75)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-16, 10);
  const sway = Math.sin(w.time * 6) * 8;
  ctx.quadraticCurveTo(-52, 22 + sway, -84, 10 + sway * 1.6);
  ctx.stroke();
  const ribbonCols = ['#ff5d5d', '#ffd166', '#7fd4ff'];
  for (let i = 0; i < 3; i++) {
    const rx = -40 - i * 18, ry = 14 + Math.sin(w.time * 6 + i * 1.3) * 7;
    ctx.fillStyle = ribbonCols[i];
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 12, ry + 5); ctx.lineTo(rx - 2, ry + 12); ctx.closePath(); ctx.fill();
  }
  // diamond kite sail
  const flap = k.flapT > 0 ? -0.18 : 0;
  ctx.save(); ctx.rotate(flap);
  const sail = ctx.createLinearGradient(-18, -22, 18, 22);
  sail.addColorStop(0, '#fff3c4'); sail.addColorStop(0.5, '#ffd166'); sail.addColorStop(1, '#e89b2e');
  ctx.fillStyle = sail;
  ctx.shadowColor = '#ffd166'; ctx.shadowBlur = w.shield ? 26 : 14;
  ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(19, 0); ctx.lineTo(0, 24); ctx.lineTo(-19, 0); ctx.closePath(); ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(122,77,0,.55)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(0, -24); ctx.lineTo(0, 24); ctx.moveTo(-19, 0); ctx.lineTo(19, 0); ctx.stroke();
  ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.restore();
  // shield ring
  if (w.shield) {
    ctx.save();
    ctx.strokeStyle = 'rgba(127,212,255,.85)'; ctx.lineWidth = 2.5;
    ctx.shadowColor = '#7fd4ff'; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.arc(KITE_X, k.y, KITE_R + 10 + Math.sin(w.time * 4) * 2, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  if (w.invuln > 0 && Math.floor(w.time * 14) % 2 === 0) {
    ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(KITE_X, k.y, KITE_R + 6, 0, TAU); ctx.fill(); ctx.restore();
  }
}
function drawRain(ctx, w) {
  ctx.save();
  ctx.strokeStyle = 'rgba(170,205,255,.34)'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
  ctx.beginPath();
  for (const r of w.rain) { ctx.moveTo(r.x, r.y); ctx.lineTo(r.x - r.len * 0.22, r.y + r.len); }
  ctx.stroke();
  ctx.restore();
}
function drawHUD(ctx, w, best, muted) {
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.font = '900 64px ' + FONT;
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 12;
  ctx.fillStyle = '#f4efe4';
  ctx.fillText(String(w.score), FIELD.w / 2, 26);
  ctx.shadowBlur = 0;
  ctx.font = '700 15px ' + FONT; ctx.fillStyle = 'rgba(244,239,228,.75)';
  ctx.fillText('BEST ' + Math.max(best, w.score), FIELD.w / 2, 96);
  ctx.textAlign = 'right';
  ctx.font = '600 14px ' + FONT; ctx.fillStyle = 'rgba(244,239,228,.6)';
  ctx.fillText('⛈ STORM ' + (Math.floor(w.spiresPassed / 10) + 1) + '   ·   ✦ ' + w.orbsCollected + ' orbs', FIELD.w - 24, 18);
  if (w.shield) { ctx.fillStyle = '#7fd4ff'; ctx.fillText('🛡 SHIELD READY', FIELD.w - 24, 42); }
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(244,239,228,.6)';
  ctx.fillText(muted ? 'M · SOUND OFF' : 'M · SOUND ON', 24, 18);
  ctx.fillText('P pause', 24, 42);
  ctx.restore();
}
function drawOverlay(ctx, w, best, hasTouch) {
  const cx = FIELD.w / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(4,8,18,.55)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.restore();
}
function drawMenu(ctx, w, best, hasTouch) {
  drawOverlay(ctx, w, best, hasTouch);
  const cx = FIELD.w / 2;
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '700 20px ' + FONT; ctx.fillStyle = '#9fd8ff';
  ctx.fillText('— A ONE-BUTTON FLYER —', cx, 128);
  ctx.font = '900 96px Georgia, serif';
  const tg = ctx.createLinearGradient(cx - 260, 0, cx + 260, 0);
  tg.addColorStop(0, '#fff3c4'); tg.addColorStop(0.5, '#ffd166'); tg.addColorStop(1, '#ff9a3d');
  ctx.fillStyle = tg; ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 30;
  ctx.fillText('STORMKITE', cx, 210);
  ctx.shadowBlur = 0;
  ctx.font = '400 21px ' + FONT; ctx.fillStyle = '#dfe9ff';
  ctx.fillText('One tug lifts the kite. Thread the lightning spires,', cx, 292);
  ctx.fillText('ride the gusts, gather storm orbs — and mind the sea.', cx, 322);
  // how-to chips
  const chips = [
    ['TUG', hasTouch ? 'Tap / click / Space' : 'Space / click'],
    ['GUSTS', 'Green lifts · red pushes down'],
    ['STORMHEART ★', 'Shield — survives one hit'],
    ['CLOSE!', 'Thread tight for +1'],
  ];
  ctx.font = '700 15px ' + FONT;
  let y = 392;
  for (const [label, desc] of chips) {
    const tw = ctx.measureText(label + '  ' + desc).width + 44;
    ctx.fillStyle = 'rgba(255,255,255,.07)';
    ctx.strokeStyle = 'rgba(212,175,105,.4)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(cx - tw / 2, y - 19, tw, 38, 19); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd166'; ctx.textAlign = 'left';
    ctx.fillText(label, cx - tw / 2 + 22, y + 1);
    ctx.fillStyle = '#dfe9ff';
    ctx.fillText(desc, cx - tw / 2 + 22 + ctx.measureText(label + '  ').width, y + 1);
    y += 52;
  }
  ctx.textAlign = 'center';
  ctx.font = '800 22px ' + FONT; ctx.fillStyle = '#ffd166';
  const pulse = 0.75 + 0.25 * Math.sin(w.time * 4);
  ctx.globalAlpha = pulse;
  ctx.fillText(hasTouch ? 'TAP TO FLY' : 'PRESS SPACE OR CLICK TO FLY', cx, 620);
  ctx.globalAlpha = 1;
  if (best > 0) {
    ctx.font = '700 17px ' + FONT; ctx.fillStyle = 'rgba(244,239,228,.8)';
    ctx.fillText('Best score: ' + best, cx, 656);
  }
  ctx.restore();
}
function drawPaused(ctx, w) {
  drawOverlay(ctx, w, 0, false);
  const cx = FIELD.w / 2;
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 64px Georgia, serif'; ctx.fillStyle = '#f4efe4';
  ctx.fillText('PAUSED', cx, 300);
  ctx.font = '400 20px ' + FONT; ctx.fillStyle = '#b9b3a4';
  ctx.fillText('P or Esc to resume · R to restart · M to mute', cx, 372);
  ctx.restore();
}
function drawGameOver(ctx, w, best, isNewBest) {
  drawOverlay(ctx, w, 0, false);
  const cx = FIELD.w / 2;
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 64px Georgia, serif'; ctx.fillStyle = '#ff8f7a';
  ctx.shadowColor = '#ff5d5d'; ctx.shadowBlur = 24;
  ctx.fillText('THE STORM WINS', cx, 210);
  ctx.shadowBlur = 0;
  ctx.font = '900 84px ' + FONT; ctx.fillStyle = '#f4efe4';
  ctx.fillText(String(w.score), cx, 310);
  ctx.font = '700 18px ' + FONT; ctx.fillStyle = '#b9b3a4';
  ctx.fillText('SCORE', cx, 366);
  if (isNewBest) {
    ctx.font = '800 24px ' + FONT; ctx.fillStyle = '#ffd166';
    ctx.fillText('★ NEW BEST! ★', cx, 414);
  } else {
    ctx.font = '700 18px ' + FONT; ctx.fillStyle = 'rgba(244,239,228,.75)';
    ctx.fillText('Best: ' + best, cx, 414);
  }
  ctx.font = '400 18px ' + FONT; ctx.fillStyle = '#dfe9ff';
  ctx.fillText(w.spiresPassed + ' spires threaded · ' + w.orbsCollected + ' orbs · ' + w.nearMiss + ' close calls', cx, 462);
  ctx.font = '800 22px ' + FONT; ctx.fillStyle = '#ffd166';
  const pulse = 0.75 + 0.25 * Math.sin(w.time * 4);
  ctx.globalAlpha = pulse;
  ctx.fillText('PRESS R OR CLICK TO FLY AGAIN', cx, 540);
  ctx.globalAlpha = 1;
  ctx.restore();
}
function drawBanner(ctx, w) {
  if (w.banner <= 0) return;
  const a = clamp(w.banner / 0.4, 0, 1) * clamp((2.2 - w.banner) / 0.3 + 0.2, 0, 1);
  ctx.save(); ctx.globalAlpha = clamp(a, 0, 1);
  ctx.textAlign = 'center'; ctx.font = '900 34px Georgia, serif';
  ctx.fillStyle = '#9fd8ff'; ctx.shadowColor = '#7fd4ff'; ctx.shadowBlur = 18;
  ctx.fillText(w.bannerText, FIELD.w / 2, 170);
  ctx.restore();
}
function draw(ctx, w, scene, best, muted, hasTouch, isNewBest) {
  ctx.save();
  if (w.shake > 0) ctx.translate((Math.random() - 0.5) * w.shake, (Math.random() - 0.5) * w.shake);
  drawBackground(ctx, w);
  for (const g of w.gusts) drawGust(ctx, g, w.time);
  for (const s of w.spires) drawSpire(ctx, s, w.time);
  for (const o of w.orbs) if (!o.taken) drawOrb(ctx, o);
  if (w.kite) drawKite(ctx, w.kite, w);
  // particles
  for (const p of w.particles) {
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  drawRain(ctx, w);
  // floating score texts
  ctx.save(); ctx.textAlign = 'center'; ctx.font = '800 20px ' + FONT;
  for (const t of w.texts) {
    ctx.globalAlpha = clamp(t.life / t.max, 0, 1);
    ctx.fillStyle = t.color; ctx.fillText(t.str, t.x, t.y);
  }
  ctx.restore();
  if (w.flash > 0) { ctx.fillStyle = 'rgba(255,255,255,' + (w.flash * 1.6).toFixed(3) + ')'; ctx.fillRect(0, 0, FIELD.w, FIELD.h); }
  ctx.restore();
  if (scene === 'play') { drawHUD(ctx, w, best, muted); drawBanner(ctx, w); }
  else if (scene === 'menu') drawMenu(ctx, w, best, hasTouch);
  else if (scene === 'paused') { drawHUD(ctx, w, best, muted); drawPaused(ctx, w); }
  else if (scene === 'over') drawGameOver(ctx, w, best, isNewBest);
}
function loadBest() { try { return Number(window.localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } }
function saveBest(v) { try { window.localStorage.setItem(BEST_KEY, String(v)); } catch { /* private mode */ } }
function main() {
  const canvas = document.getElementById('game');
  const status = document.getElementById('status');
  const ctx = canvas.getContext('2d');
  const params = new URLSearchParams(window.location.search);
  const seedParam = params.get('seed');
  const random = createRandom(seedParam ? Number(seedParam) : (Date.now() % 2147483647));
  const audio = createAudio();
  const input = createInput(canvas);
  const hasTouch = input.hasTouch();
  let best = loadBest();
  let isNewBest = false;
  let scene = 'menu';
  const world = createWorld(random);
  resetWorld(world, random);
  // staged scenes for screenshots / tests
  const shot = params.get('shot');
  if (shot === 'play') { scene = 'play'; world.spiresPassed = 4; world.score = 4; }
  else if (shot === 'end') { scene = 'over'; world.score = 23; world.spiresPassed = 19; world.orbsCollected = 6; world.nearMiss = 3; isNewBest = true; }
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
  }
  window.addEventListener('resize', resize);
  resize();
  function flap() {
    audio.unlock();
    world.kite.vy = FLAP_VY;
    world.kite.flapT = 0.16;
    audio.play('tug');
  }
  function startGame() {
    resetWorld(world, random);
    isNewBest = false;
    scene = 'play';
    status.textContent = 'Flying. Score 0.';
    flap();
  }
  function togglePause() {
    if (scene === 'play') { scene = 'paused'; status.textContent = 'Paused.'; }
    else if (scene === 'paused') { scene = 'play'; status.textContent = 'Flying.'; }
  }
  function finishGame() {
    scene = 'over';
    if (world.score > best) { best = world.score; isNewBest = true; saveBest(best); }
    status.textContent = 'Game over. Score ' + world.score + '. Best ' + best + '. Press R to fly again.';
  }
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    const actions = input.takeActions();
    if (actions & 8) { const m = audio.toggleMute(); status.textContent = m ? 'Sound off.' : 'Sound on.'; }
    if (actions & 2) togglePause();
    if (actions & 4 && (scene === 'over' || scene === 'paused' || scene === 'play')) startGame();
    if (scene === 'menu') {
      world.time += dt;
      if (actions & 1) startGame();
    } else if (scene === 'play') {
      if (actions & 1) flap();
      acc += dt;
      while (acc >= STEP) { update(world, STEP, audio, status); acc -= STEP; if (world.dead) { finishGame(); break; } }
    } else if (scene === 'paused') {
      // frozen world, clock still ticks for overlay pulse
      world.time += dt;
    } else if (scene === 'over') {
      world.time += dt;
      if (actions & 1 && world.dead) startGame();
    }
    // fit the 1280x720 field to the window, letterboxed
    const scale = Math.min(canvas.width / FIELD.w, canvas.height / FIELD.h);
    const ox = (canvas.width - FIELD.w * scale) / 2;
    const oy = (canvas.height - FIELD.h * scale) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#04060f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    draw(ctx, world, scene, best, audio.isMuted(), hasTouch, isNewBest);
  }
  requestAnimationFrame(frame);
}
main();
