// AURORA ANGLER — fish under the northern lights. Steer the boat, cast the
// hook, steer it onto a fish and reel it in. Jellyfish sting: they cost a
// life and whatever the hook was carrying. Deeper fish are worth more;
// a golden koi is worth 500. Catches in a row build a combo up to x5.
// One file, no libraries, no network. ?seed=N fixes the fish dice.
// ?shot=start|play|catch|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const WATER_Y = 185;
const MAX_LIVES = 3;
const CATCHES_PER_LEVEL = 8;
const BEST_KEY = 'aurora-angler.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const HOOK_MAX_DEPTH = 665;
const SPECIES = [
  // depth band, value, size, speed, colour, glow
  { name: 'minnow', min: 215, max: 380, value: 50, size: 13, speed: 70, color: '#7fd4ff', belly: '#d8f4ff', glow: null },
  { name: 'perch', min: 330, max: 520, value: 100, size: 18, speed: 95, color: '#ffb347', belly: '#ffe6b8', glow: null },
  { name: 'angler', min: 480, max: 660, value: 200, size: 22, speed: 120, color: '#b678ff', belly: '#e6d4ff', glow: '#c99aff' },
  { name: 'koi', min: 240, max: 620, value: 500, size: 26, speed: 150, color: '#ffd23f', belly: '#fff3b0', glow: '#ffe066' },
];
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  cast: { type: 'sine', from: 700, to: 240, gain: 0.08, time: 0.18 },
  catch: { type: 'square', from: 523, to: 1046, gain: 0.07, time: 0.16 },
  score: { type: 'sine', from: 880, to: 1760, gain: 0.08, time: 0.2 },
  sting: { type: 'sawtooth', from: 320, to: 70, gain: 0.12, time: 0.4 },
  level: { type: 'triangle', from: 392, to: 784, gain: 0.09, time: 0.35 },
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
  const keys = new Set(); let actions = 0; let mouseX = null;
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowDown') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousedown', () => { actions |= 1; });
  canvas.addEventListener('mousemove', (e) => { mouseX = e.clientX; });
  return {
    left: () => keys.has('ArrowLeft') || keys.has('KeyA'),
    right: () => keys.has('ArrowRight') || keys.has('KeyD'),
    takeMouseX() { const x = mouseX; mouseX = null; return x; },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
function createWorld(random) {
  const state = {
    boatX: 640, boatTilt: 0, hook: { mode: 'idle', x: 640, y: WATER_Y, fish: null },
    fish: [], jellies: [], bubbles: [], particles: [], sparkles: [],
    score: 0, combo: 0, bestCombo: 0, catches: 0, misses: 0, lives: MAX_LIVES,
    level: 1, time: 0, dead: false, banner: 0, bannerText: '', flash: 0, stingT: 0,
    seaweed: [], rocks: [], stars: [], caughtValue: 0,
  };
  for (let i = 0; i < 90; i++) state.stars.push({ x: random() * FIELD.w, y: random() * 150, r: 0.6 + random() * 1.6, tw: random() * TAU });
  for (let i = 0; i < 9; i++) state.seaweed.push({ x: 40 + random() * 1200, h: 40 + random() * 90, phase: random() * TAU, hue: 20 + random() * 40 });
  for (let i = 0; i < 7; i++) state.rocks.push({ x: 60 + random() * 1160, r: 18 + random() * 34 });
  function pickSpecies() {
    // koi is rare (8%); otherwise depth-weighted by level: deeper unlocked as level rises
    if (random() < 0.08) return SPECIES[3];
    const deep = Math.min(1, (state.level - 1) / 3 + 0.25);
    const r = random();
    if (r < deep * 0.3) return SPECIES[2];
    if (r < 0.3 + deep * 0.35) return SPECIES[1];
    return SPECIES[0];
  }
  function spawnFish() {
    const sp = pickSpecies();
    const dir = random() < 0.5 ? 1 : -1;
    const y = sp.min + random() * (sp.max - sp.min);
    state.fish.push({
      sp, x: dir > 0 ? -50 : FIELD.w + 50, y, dir,
      speed: sp.speed * (0.85 + random() * 0.4) * (1 + (state.level - 1) * 0.09),
      wob: random() * TAU, wobSpeed: 1.5 + random() * 2, baseY: y,
    });
  }
  function spawnJelly() {
    const dir = random() < 0.5 ? 1 : -1;
    state.jellies.push({
      x: dir > 0 ? -40 : FIELD.w + 40, y: 250 + random() * 380, dir,
      speed: (28 + random() * 30) * (1 + (state.level - 1) * 0.08),
      phase: random() * TAU, r: 20 + random() * 8,
    });
  }
  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) { const a = random() * TAU, sp = speed * (0.3 + random() * 0.9); state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.4 + random() * 0.5, max: 0.9, color, r: 1.5 + random() * 3 }); }
  }
  function reset() {
    state.boatX = 640; state.boatTilt = 0;
    state.hook = { mode: 'idle', x: 640, y: WATER_Y, fish: null };
    state.fish = []; state.jellies = []; state.bubbles = []; state.particles = []; state.sparkles = [];
    state.score = 0; state.combo = 0; state.bestCombo = 0; state.catches = 0; state.misses = 0;
    state.lives = MAX_LIVES; state.level = 1; state.time = 0; state.dead = false;
    state.banner = 0; state.bannerText = ''; state.flash = 0; state.stingT = 0; state.caughtValue = 0;
    for (let i = 0; i < 6; i++) spawnFish();
    for (let i = 0; i < 2; i++) spawnJelly();
  }
  function awardCatch(fish) {
    const mult = Math.min(5, 1 + state.combo);
    const gained = fish.sp.value * mult;
    state.score += gained; state.caughtValue = gained;
    state.catches++; state.combo++; state.bestCombo = Math.max(state.bestCombo, state.combo);
    state.banner = 1.6; state.bannerText = fish.sp.name === 'koi' ? `GOLDEN KOI! +${gained}` : `+${gained}${mult > 1 ? `  COMBO x${mult}` : ''}`;
    burst(state.hook.x, WATER_Y, '#ffe066', 16, 260);
    if (state.catches % CATCHES_PER_LEVEL === 0) {
      state.level++;
      state.banner = 2.0; state.bannerText = `LEVEL ${state.level} — FASTER FISH!`;
      return 16; // level-up jingle
    }
    return 2; // score jingle
  }
  function sting() {
    state.lives--; state.combo = 0; state.stingT = 0.9; state.flash = 0.35;
    state.hook.fish = null; state.hook.mode = 'reeling';
    state.banner = 1.4; state.bannerText = state.lives > 0 ? 'STUNG BY A JELLYFISH!' : '';
    burst(state.hook.x, state.hook.y, '#ff5df2', 18, 240);
    if (state.lives <= 0) { state.dead = true; state.banner = 0; }
    return 8; // sting sound
  }
  // events: 1 cast, 2 score, 4 catch-hook, 8 sting, 16 level, 32 game over
  function step(dt, input) {
    state.time += dt;
    if (state.banner > 0) state.banner -= dt;
    if (state.flash > 0) state.flash -= dt;
    if (state.stingT > 0) state.stingT -= dt;
    for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; p.life -= dt; }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const s of state.sparkles) { s.y -= 30 * dt; s.life -= dt; }
    state.sparkles = state.sparkles.filter((s) => s.life > 0);
    if (random() < dt * 3) state.bubbles.push({ x: 60 + random() * 1160, y: 700, r: 1.5 + random() * 3, vy: 25 + random() * 35 });
    for (const b of state.bubbles) { b.y -= b.vy * dt; b.x += Math.sin(state.time * 2 + b.y * 0.05) * 8 * dt; }
    state.bubbles = state.bubbles.filter((b) => b.y > WATER_Y + 4);
    if (state.dead) return 0;
    let events = 0;
    // --- boat ---
    const boatSpeed = 430;
    if (input.left) state.boatX -= boatSpeed * dt;
    if (input.right) state.boatX += boatSpeed * dt;
    if (input.mouseX != null) {
      const target = Math.max(80, Math.min(1200, input.mouseX));
      state.boatX += (target - state.boatX) * Math.min(1, dt * 8);
    }
    state.boatX = Math.max(80, Math.min(1200, state.boatX));
    state.boatTilt += (((input.right ? 1 : 0) - (input.left ? 1 : 0)) * 0.08 - state.boatTilt) * Math.min(1, dt * 6);
    // --- hook ---
    const h = state.hook;
    if (h.mode === 'idle') {
      h.x = state.boatX; h.y = WATER_Y + 6;
      if (input.cast) { h.mode = 'sinking'; events |= 1; burst(h.x, WATER_Y + 4, '#bfe9ff', 10, 160); }
    } else if (h.mode === 'sinking') {
      if (input.left) h.x -= 260 * dt;
      if (input.right) h.x += 260 * dt;
      h.x = Math.max(30, Math.min(1250, h.x));
      h.y += (250 + state.level * 18) * dt;
      if (h.y >= HOOK_MAX_DEPTH) { h.mode = 'reeling'; state.misses++; state.combo = 0; }
      // catch the first fish touched
      for (let i = state.fish.length - 1; i >= 0; i--) {
        const f = state.fish[i];
        const dx = h.x - f.x, dy = h.y - f.y;
        if (dx * dx + dy * dy < (f.sp.size + 12) * (f.sp.size + 12)) {
          h.fish = f; state.fish.splice(i, 1); h.mode = 'reeling'; events |= 4;
          burst(h.x, h.y, '#ffffff', 10, 200);
          break;
        }
      }
    } else if (h.mode === 'reeling') {
      h.y -= 330 * dt;
      if (h.fish) { h.fish.x = h.x; h.fish.y = h.y + 14; }
      if (h.y <= WATER_Y + 8) {
        if (h.fish) events |= awardCatch(h.fish);
        else { state.misses++; }
        h.fish = null; h.mode = 'idle'; h.y = WATER_Y + 6;
      }
    }
    // jellyfish sting the hook in either direction of travel
    if (h.mode !== 'idle') {
      for (const j of state.jellies) {
        const dx = h.x - j.x, dy = h.y - j.y;
        if (dx * dx + dy * dy < (j.r + 10) * (j.r + 10)) { events |= sting(); break; }
      }
    }
    // --- fish ---
    for (let i = state.fish.length - 1; i >= 0; i--) {
      const f = state.fish[i];
      f.wob += f.wobSpeed * dt;
      f.x += f.dir * f.speed * dt;
      f.y = f.baseY + Math.sin(f.wob) * 14;
      if (f.x < -70 || f.x > FIELD.w + 70) state.fish.splice(i, 1);
    }
    while (state.fish.length < 5 + state.level) spawnFish();
    // --- jellies ---
    for (let i = state.jellies.length - 1; i >= 0; i--) {
      const j = state.jellies[i];
      j.phase += dt * 2;
      j.x += j.dir * j.speed * dt;
      j.y += Math.sin(j.phase) * 18 * dt;
      if (j.x < -60 || j.x > FIELD.w + 60) state.jellies.splice(i, 1);
    }
    const wantJellies = 1 + Math.floor(state.level / 2);
    while (state.jellies.length < wantJellies) spawnJelly();
    if (state.dead) events |= 32;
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
  function drawFish(f) {
    const s = f.sp.size, dir = f.dir;
    ctx.save(); ctx.translate(f.x, f.y); ctx.scale(dir, 1);
    if (f.sp.glow) { ctx.shadowColor = f.sp.glow; ctx.shadowBlur = 16; }
    // tail
    ctx.fillStyle = f.sp.color;
    ctx.beginPath(); ctx.moveTo(-s * 0.8, 0); ctx.lineTo(-s * 1.6, -s * 0.7); ctx.lineTo(-s * 1.6, s * 0.7); ctx.closePath(); ctx.fill();
    // body
    ctx.beginPath(); ctx.ellipse(0, 0, s, s * 0.62, 0, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = f.sp.belly;
    ctx.beginPath(); ctx.ellipse(s * 0.1, s * 0.22, s * 0.7, s * 0.3, 0, 0, TAU); ctx.fill();
    // eye
    ctx.fillStyle = '#06121f'; ctx.beginPath(); ctx.arc(s * 0.5, -s * 0.12, s * 0.14, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(s * 0.55, -s * 0.18, s * 0.05, 0, TAU); ctx.fill();
    if (f.sp.name === 'angler') {
      // lure stalk + glowing dot
      ctx.strokeStyle = '#d9b8ff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(s * 0.6, -s * 0.4); ctx.quadraticCurveTo(s * 1.1, -s * 1.1, s * 1.4, -s * 0.9); ctx.stroke();
      ctx.fillStyle = '#ffe066'; ctx.shadowColor = '#ffe066'; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.arc(s * 1.4, -s * 0.9, 4, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    }
    if (f.sp.name === 'koi') {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.ellipse(-s * 0.1, -s * 0.28, s * 0.45, s * 0.18, -0.3, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function drawJelly(j, t) {
    const pulse = 1 + Math.sin(j.phase * 2) * 0.12;
    ctx.save(); ctx.translate(j.x, j.y); ctx.scale(pulse, 1 / pulse);
    ctx.shadowColor = '#ff5df2'; ctx.shadowBlur = 18;
    ctx.fillStyle = 'rgba(255,93,242,0.75)';
    ctx.beginPath(); ctx.arc(0, 0, j.r, Math.PI, 0); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,150,245,0.8)'; ctx.lineWidth = 2.5;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(i * j.r * 0.35, 2);
      ctx.quadraticCurveTo(i * j.r * 0.35 + Math.sin(t * 3 + i) * 8, j.r * 0.8, i * j.r * 0.3 + Math.sin(t * 2 + i * 2) * 10, j.r * 1.5);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-j.r * 0.35, -j.r * 0.3, 2.5, 0, TAU); ctx.arc(j.r * 0.35, -j.r * 0.3, 2.5, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function draw(state, screen, best) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, WATER_Y);
    sky.addColorStop(0, '#020617'); sky.addColorStop(1, '#0a2a4a');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, cw, WATER_Y * scale + oy + 2);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    // stars
    for (const s of state.stars) {
      ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(state.time * 0.8 + s.tw));
      ctx.fillStyle = '#e8f4ff'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // aurora ribbons
    for (let band = 0; band < 3; band++) {
      const hue = band === 0 ? 150 : band === 1 ? 190 : 280;
      ctx.beginPath();
      for (let x = 0; x <= FIELD.w; x += 16) {
        const y = 30 + band * 38 + Math.sin(x * 0.006 + state.time * (0.5 + band * 0.2) + band * 2) * 26 + Math.sin(x * 0.013 - state.time * 0.3) * 10;
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let x = FIELD.w; x >= 0; x -= 16) {
        const y = 30 + band * 38 + Math.sin(x * 0.006 + state.time * (0.5 + band * 0.2) + band * 2) * 26 + Math.sin(x * 0.013 - state.time * 0.3) * 10 + 42;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = `hsla(${hue}, 90%, 60%, 0.20)`;
      ctx.fill();
    }
    // moon
    ctx.save(); ctx.shadowColor = '#fff8d6'; ctx.shadowBlur = 30;
    ctx.fillStyle = '#fff8d6'; ctx.beginPath(); ctx.arc(1120, 62, 26, 0, TAU); ctx.fill(); ctx.restore();
    // sea
    const sea = ctx.createLinearGradient(0, WATER_Y, 0, FIELD.h);
    sea.addColorStop(0, '#0e5a7d'); sea.addColorStop(0.45, '#083a5c'); sea.addColorStop(1, '#03182e');
    ctx.fillStyle = sea; ctx.fillRect(0, WATER_Y, FIELD.w, FIELD.h - WATER_Y);
    // light rays from the surface
    ctx.save(); ctx.globalAlpha = 0.10; ctx.fillStyle = '#9fdcff';
    for (let i = 0; i < 5; i++) {
      const x = 180 + i * 240 + Math.sin(state.time * 0.4 + i) * 30;
      ctx.beginPath(); ctx.moveTo(x, WATER_Y); ctx.lineTo(x + 70, WATER_Y); ctx.lineTo(x + 190, FIELD.h); ctx.lineTo(x + 40, FIELD.h); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    // surface shimmer
    ctx.strokeStyle = 'rgba(190,235,255,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= FIELD.w; x += 12) {
      const y = WATER_Y + Math.sin(x * 0.03 + state.time * 2.2) * 3;
      if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // seabed: rocks + seaweed
    ctx.fillStyle = '#0a2f22';
    for (const r of state.rocks) { ctx.beginPath(); ctx.ellipse(r.x, FIELD.h - 4, r.r, r.r * 0.55, 0, Math.PI, 0); ctx.fill(); }
    for (const w of state.seaweed) {
      ctx.strokeStyle = `hsl(${140 + w.hue * 0.2}, 55%, ${26 + w.hue * 0.15}%)`; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(w.x, FIELD.h);
      ctx.quadraticCurveTo(w.x + Math.sin(state.time + w.phase) * 18, FIELD.h - w.h * 0.6, w.x + Math.sin(state.time * 1.3 + w.phase) * 26, FIELD.h - w.h);
      ctx.stroke();
    }
    // bubbles
    for (const b of state.bubbles) {
      ctx.strokeStyle = 'rgba(200,235,255,0.55)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.stroke();
    }
    // fish, jellies
    for (const f of state.fish) drawFish(f);
    for (const j of state.jellies) drawJelly(j, state.time);
    // particles
    for (const p of state.particles) { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    // fishing line + hook (drawn over the water, under the boat)
    const h = state.hook;
    if (screen !== 'title') {
      ctx.strokeStyle = 'rgba(230,245,255,0.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(state.boatX + 18, WATER_Y - 52); ctx.lineTo(h.x, h.y); ctx.stroke();
      if (h.fish) drawFish(h.fish);
      ctx.save(); ctx.translate(h.x, h.y);
      ctx.strokeStyle = '#e8eef5'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 4, 7, 0.15 * Math.PI, 1.35 * Math.PI); ctx.stroke();
      ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(0, -2, 3, 0, TAU); ctx.fill();
      ctx.restore();
    }
    // boat + angler
    drawBoat(state);
    drawHud(state, best);
    if (state.banner > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.banner);
      ctx.fillStyle = state.bannerText.includes('GOLDEN') || state.bannerText.includes('LEVEL') ? '#ffd23f' : '#ffffff';
      ctx.font = `800 44px ${FONT}`; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 16;
      ctx.fillText(state.bannerText, FIELD.w / 2, 330); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    if (state.stingT > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.fillStyle = '#ff5df2'; ctx.font = `800 30px ${FONT}`;
      ctx.fillText('STUNG!', FIELD.w / 2, 372);
    }
    if (state.flash > 0) { ctx.fillStyle = `rgba(255,60,220,${state.flash})`; ctx.fillRect(0, 0, FIELD.w, FIELD.h); }
    if (screen === 'title') drawTitle(state, best);
    if (screen === 'paused') drawPanel('PAUSED', 'Press P or Space to resume');
    if (screen === 'over') drawOver(state, best);
    ctx.restore();
  }
  function drawBoat(state) {
    ctx.save(); ctx.translate(state.boatX, WATER_Y - 6); ctx.rotate(state.boatTilt);
    // hull
    ctx.fillStyle = '#7a3b1e';
    ctx.beginPath(); ctx.moveTo(-58, 0); ctx.lineTo(58, 0); ctx.lineTo(44, 18); ctx.lineTo(-44, 18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a85a2c'; ctx.fillRect(-58, -4, 116, 6);
    // angler
    ctx.fillStyle = '#ffd9b0'; ctx.beginPath(); ctx.arc(6, -26, 9, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e23b3b'; ctx.beginPath(); ctx.arc(6, -26, 9, 0, Math.PI); ctx.fill(); // cap
    ctx.strokeStyle = '#2f6db3'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(6, -18); ctx.lineTo(2, 0); ctx.stroke();
    // rod
    ctx.strokeStyle = '#d8c49a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(8, -14); ctx.lineTo(44, -58); ctx.stroke();
    ctx.restore();
    // reflection
    ctx.save(); ctx.globalAlpha = 0.25; ctx.fillStyle = '#7a3b1e';
    ctx.beginPath(); ctx.moveTo(state.boatX - 44, WATER_Y + 18); ctx.lineTo(state.boatX + 44, WATER_Y + 18); ctx.lineTo(state.boatX + 34, WATER_Y + 30); ctx.lineTo(state.boatX - 34, WATER_Y + 30); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function drawHud(state, best) {
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 32px ${FONT}`;
    ctx.fillText(`SCORE ${state.score}`, 24, 42);
    ctx.font = `600 19px ${FONT}`; ctx.fillStyle = '#9aa3c7';
    ctx.fillText(`BEST ${Math.max(best, state.score)}   LEVEL ${state.level}   CAUGHT ${state.catches}`, 24, 70);
    ctx.textAlign = 'right'; ctx.fillStyle = '#f2f5ff'; ctx.font = `800 24px ${FONT}`;
    ctx.fillText(`COMBO x${Math.min(5, 1 + state.combo)}`, FIELD.w - 24, 40);
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 24px ${FONT}`;
    ctx.fillText('♥'.repeat(Math.max(0, state.lives)) + '♡'.repeat(Math.max(0, MAX_LIVES - state.lives)), FIELD.w - 24, 70);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 17px ${FONT}`;
    ctx.fillText('← → move   SPACE cast   P pause', FIELD.w - 24, 100);
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(2,8,20,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#0a1a33'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#2f6db3'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(820, 470);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7df9ff'; ctx.font = `800 68px ${FONT}`; ctx.shadowColor = '#22e6ff'; ctx.shadowBlur = 24;
    ctx.fillText('AURORA ANGLER', FIELD.w / 2, p.y + 100); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f2f5ff'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('Fish beneath the northern lights.', FIELD.w / 2, p.y + 158);
    ctx.fillText('Deep fish pay more. The golden koi pays 500.', FIELD.w / 2, p.y + 192);
    ctx.fillStyle = '#ff8ef5'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Beware the jellyfish — one sting costs a life and your catch.', FIELD.w / 2, p.y + 228);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('← → / A D move the boat  •  SPACE cast the hook', FIELD.w / 2, p.y + 282);
    ctx.fillText('Steer the sinking hook onto a fish — then reel it in!', FIELD.w / 2, p.y + 314);
    ctx.fillText('Catches in a row build a combo up to x5  •  P pauses', FIELD.w / 2, p.y + 346);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO FISH', FIELD.w / 2, p.y + 392);
    if (best > 0) { ctx.fillStyle = '#9aa3c7'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 428); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(720, 470); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 62px ${FONT}`; ctx.fillText('THE LAKE WINS', FIELD.w / 2, p.y + 94);
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 166);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  Caught ${state.catches}  •  Best combo x${Math.min(5, 1 + state.bestCombo)}`, FIELD.w / 2, p.y + 212);
    ctx.fillText(`Reached level ${state.level}  •  Missed casts ${state.misses}`, FIELD.w / 2, p.y + 246);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO FISH AGAIN', FIELD.w / 2, p.y + 314);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: steer the hook while it sinks — don\'t just drop it straight down.', FIELD.w / 2, p.y + 356);
  }
  return { draw };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
function autopilot(state) {
  // cast when idle; steer the sinking hook toward the nearest fish below
  const h = state.hook;
  if (h.mode === 'idle') return { left: false, right: false, cast: true, mouseX: null };
  if (h.mode === 'sinking') {
    let target = null, bestD = Infinity;
    for (const f of state.fish) {
      if (f.y < h.y + 30) continue;
      const d = Math.abs(f.x - h.x) + (f.y - h.y) * 0.5;
      if (d < bestD) { bestD = d; target = f; }
    }
    if (!target) return { left: false, right: false, cast: false, mouseX: null };
    return { left: target.x < h.x - 8, right: target.x > h.x + 8, cast: false, mouseX: null };
  }
  return { left: false, right: false, cast: false, mouseX: null };
}
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  if (name === 'catch') {
    // stage a golden koi right under the hook, mid-reel, banner up
    const koi = { sp: SPECIES[3], x: 640, y: 420, dir: 1, speed: 0, wob: 0, wobSpeed: 0, baseY: 420 };
    st.hook.mode = 'reeling'; st.hook.x = 640; st.hook.y = 420; st.hook.fish = koi;
    st.score = 1250; st.combo = 2; st.catches = 5;
    st.banner = 2.0; st.bannerText = 'GOLDEN KOI! +1500';
    for (let i = 0; i < 2 / STEP; i++) world.step(STEP, { left: false, right: false, cast: false, mouseX: null });
    // step() reeled the staged fish in and scored it; re-stage for the picture
    st.hook.mode = 'reeling'; st.hook.x = 640; st.hook.y = 420; st.hook.fish = koi;
    st.banner = 2.0; st.bannerText = 'GOLDEN KOI! +1500';
    return { screen: SCREEN_PLAY, best: st.score };
  }
  const isEnd = name === 'end';
  const limit = isEnd ? 400 : 25;
  for (let i = 0; i < limit / STEP; i++) {
    const input = isEnd ? { left: false, right: false, cast: true, mouseX: null } : autopilot(st);
    world.step(STEP, input);
    if (st.dead) break;
  }
  if (isEnd && !st.dead) { st.lives = 0; st.dead = true; st.score = 1750; st.catches = 11; st.level = 2; }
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, lives: world.state.lives, catches: world.state.catches, hookMode: world.state.hook.mode, fish: world.state.fish.length, level: world.state.level, dead: world.state.dead });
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
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Fishing. Cast the hook.'); }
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
        ? { left: input.left(), right: input.right(), cast: Boolean(actions & 1), mouseX: input.takeMouseX() }
        : { left: false, right: false, cast: false, mouseX: null };
      while (acc >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        const ev = world.step(STEP, stepInput);
        if (ev & 1) audio.play('cast');
        if (ev & 4) audio.play('catch');
        if (ev & 2) audio.play('score');
        if (ev & 8) audio.play('sting');
        if (ev & 16) audio.play('level');
        if (world.state.dead) endGame();
        acc -= STEP;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Aurora Angler. Press Space or click to fish.');
  requestAnimationFrame(frame);
}
