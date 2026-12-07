// WHACK-A-MOLE — a golden-dusk garden reaction game. Moles pop out of nine
// holes for 60 seconds: whack the brown ones (+10), the hard-hat ones need
// two hits (+25), the rare golden mole pays +50, and never touch a bomb mole
// (−25 and your combo resets). Consecutive hits without a miss build a combo
// multiplier up to ×5; the garden gets faster as the clock runs down. One
// file, no libraries, no network. ?seed=N fixes the spawn dice.
// ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const ROUND_LEN = 60;
const BEST_KEY = 'whackamole.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const ROWS = 3, COLS = 3;
// hole centres, laid out on the lawn
const HOLES = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    HOLES.push({ x: 380 + c * 260, y: 330 + r * 140 });
  }
}
const SHAPES = {
  pop: { type: 'sine', from: 300, to: 660, gain: 0.05, time: 0.09 },
  bonk: { type: 'square', from: 220, to: 70, gain: 0.12, time: 0.12 },
  bonk2: { type: 'square', from: 180, to: 55, gain: 0.13, time: 0.14 },
  gold: { type: 'sine', from: 784, to: 1568, gain: 0.09, time: 0.35 },
  bomb: { type: 'sawtooth', from: 160, to: 40, gain: 0.16, time: 0.5 },
  miss: { type: 'sine', from: 220, to: 110, gain: 0.05, time: 0.15 },
  tick: { type: 'square', from: 990, to: 990, gain: 0.05, time: 0.05 },
  fanfare: { type: 'triangle', from: 523, to: 1046, gain: 0.1, time: 0.6 },
  combo: { type: 'triangle', from: 660, to: 990, gain: 0.08, time: 0.22 },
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
  function fanfare() {
    if (!ctx || muted) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    [523, 659, 784, 1046].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = f;
      const t = now + i * 0.11;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.55);
    });
  }
  return { unlock, play, fanfare, toggleMute() { muted = !muted; return muted; }, isMuted: () => muted };
}
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function createWorld(random) {
  const state = {
    moles: [], // {hole, type, t, up, hp, maxHp, state:'rising'|'up'|'down'|'hit', hitT}
    particles: [], texts: [], fireflies: [], petals: [],
    score: 0, best: 0, hits: 0, misses: 0, combo: 0, maxCombo: 0,
    timeLeft: ROUND_LEN, elapsed: 0, spawnT: 0, shake: 0, flash: 0,
    banner: 0, bannerText: '', time: 0, over: false, lastTickSec: -1,
    mallet: { x: FIELD.w / 2, y: 200, swing: 0, down: false },
    stats: { golden: 0, bombs: 0, hats: 0 },
  };
  for (let i = 0; i < 26; i++) {
    state.fireflies.push({ x: random() * FIELD.w, y: 60 + random() * 420, r: 1 + random() * 2, ph: random() * TAU, sp: 0.4 + random() * 1.2, vx: (random() - 0.5) * 14 });
  }
  for (let i = 0; i < 14; i++) {
    state.petals.push({ x: random() * FIELD.w, y: random() * FIELD.h, s: 3 + random() * 5, rot: random() * TAU, vr: (random() - 0.5) * 1.4, vy: 12 + random() * 22, hue: random() < 0.5 ? '255,183,120' : '255,214,140' });
  }
  return state;
}
function spawnInterval(elapsed) { return Math.max(0.42, 0.95 - elapsed * 0.009); }
function upTime(elapsed) { return Math.max(0.62, 1.15 - elapsed * 0.008); }
function maxMoles(elapsed) { return elapsed < 15 ? 2 : elapsed < 35 ? 3 : 4; }
function pickType(random, elapsed) {
  const r = random();
  if (r < 0.08) return 'gold';
  if (r < 0.20) return 'bomb';
  if (r < 0.38 && elapsed > 8) return 'hat';
  return 'mole';
}
function spawnMole(w, random) {
  const free = [];
  for (let i = 0; i < HOLES.length; i++) if (!w.moles.some((m) => m.hole === i && m.state !== 'hit')) free.push(i);
  if (!free.length) return;
  const type = pickType(random, w.elapsed);
  const hole = free[Math.floor(random() * free.length)];
  w.moles.push({ hole, type, t: 0, up: upTime(w.elapsed) * (type === 'gold' ? 0.62 : 1), hp: type === 'hat' ? 2 : 1, maxHp: type === 'hat' ? 2 : 1, state: 'rising' });
  if (type !== 'bomb') w.particles.push({ x: HOLES[hole].x, y: HOLES[hole].y - 6, kind: 'dust', life: 0.4, max: 0.4 });
}
function burst(w, x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, v = speed * (0.4 + Math.random() * 0.8);
    w.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, r: 2 + Math.random() * 3.5, color, life: 0.55 + Math.random() * 0.3, max: 0.85, kind: 'spark' });
  }
}
function addText(w, x, y, str, color, big) {
  w.texts.push({ x, y, str, color, life: 0.9, max: 0.9, big: !!big });
}
function multFor(combo) { return Math.min(5, 1 + Math.floor(combo / 4)); }
function whackHole(w, audio, idx, viaKey) {
  if (w.over) return;
  const hole = HOLES[idx];
  const mole = w.moles.find((m) => m.hole === idx && m.state !== 'hit');
  w.mallet.swing = 1; w.mallet.down = true;
  audio.unlock();
  if (!mole || mole.state === 'down') {
    // swung at empty dirt
    w.misses++;
    if (w.combo >= 4) addText(w, hole.x, hole.y - 90, 'COMBO LOST', '#ffb0a0', false);
    w.combo = 0;
    audio.play('miss');
    return;
  }
  if (mole.type === 'bomb') {
    mole.state = 'hit'; mole.hitT = 0;
    w.score = Math.max(0, w.score - 25);
    w.combo = 0; w.stats.bombs++;
    w.shake = 14; w.flash = 0.35;
    burst(w, hole.x, hole.y - 46, '#ff5a3c', 22, 260);
    burst(w, hole.x, hole.y - 46, '#ffd23c', 12, 180);
    addText(w, hole.x, hole.y - 100, 'BOOM! −25', '#ff6a4a', true);
    audio.play('bomb');
    return;
  }
  mole.hp--;
  if (mole.hp > 0) {
    // hard-hat mole takes a second hit
    burst(w, hole.x, hole.y - 46, '#ffd23c', 8, 140);
    addText(w, hole.x, hole.y - 90, 'CRACK!', '#ffd23c', false);
    audio.play('bonk2');
    return;
  }
  mole.state = 'hit'; mole.hitT = 0;
  w.hits++; w.combo++; w.maxCombo = Math.max(w.maxCombo, w.combo);
  const mult = multFor(w.combo);
  const base = mole.type === 'gold' ? 50 : mole.type === 'hat' ? 25 : 10;
  const pts = base * mult;
  w.score += pts;
  if (mole.type === 'gold') w.stats.golden++;
  if (mole.type === 'hat') w.stats.hats++;
  const y = hole.y - 46;
  if (mole.type === 'gold') {
    burst(w, hole.x, y, '#ffd23c', 26, 300);
    burst(w, hole.x, y, '#fff3b0', 14, 200);
    addText(w, hole.x, hole.y - 104, 'GOLD! +' + pts, '#ffd23c', true);
    audio.play('gold');
  } else {
    burst(w, hole.x, y, '#ffb27a', 14, 200);
    burst(w, hole.x, y, '#fff0d0', 8, 140);
    addText(w, hole.x, hole.y - 100, '+' + pts + (mult > 1 ? ' ×' + mult : ''), '#ffe9b0', mult >= 3);
    audio.play(mole.type === 'hat' ? 'bonk2' : 'bonk');
  }
  if (w.combo > 0 && w.combo % 4 === 0) {
    w.banner = 1.4; w.bannerText = 'COMBO ×' + mult + '!';
    audio.play('combo');
  }
  void viaKey;
}
function update(w, dt, audio, status) {
  w.time += dt;
  w.elapsed += dt;
  w.timeLeft = Math.max(0, ROUND_LEN - w.elapsed);
  if (w.shake > 0) w.shake = Math.max(0, w.shake - dt * 30);
  if (w.flash > 0) w.flash = Math.max(0, w.flash - dt * 1.6);
  if (w.banner > 0) w.banner -= dt;
  if (w.mallet.swing > 0) w.mallet.swing = Math.max(0, w.mallet.swing - dt * 6);
  // countdown tick in the last 5 seconds
  const sec = Math.ceil(w.timeLeft);
  if (w.timeLeft <= 5.05 && sec !== w.lastTickSec) { w.lastTickSec = sec; audio.play('tick'); }
  // spawner
  w.spawnT -= dt;
  const up = w.moles.filter((m) => m.state !== 'hit').length;
  if (w.spawnT <= 0 && up < maxMoles(w.elapsed)) {
    spawnMole(w, Math.random);
    w.spawnT = spawnInterval(w.elapsed) * (0.75 + Math.random() * 0.5);
  }
  // moles
  for (const m of w.moles) {
    m.t += dt;
    if (m.state === 'rising' && m.t > 0.14) { m.state = 'up'; m.t = 0; }
    else if (m.state === 'up' && m.t > m.up) { m.state = 'down'; m.t = 0; }
    else if (m.state === 'down' && m.t > 0.14) { m.dead = true; }
    else if (m.state === 'hit') { if (m.hitT === 0) m.hitT = 0.0001; m.hitT += dt; if (m.hitT > 0.3) m.dead = true; }
  }
  w.moles = w.moles.filter((m) => !m.dead);
  // particles
  for (const p of w.particles) {
    p.life -= dt;
    if (p.kind === 'spark') { p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt; p.vy = (p.vy || 0) + 500 * dt; }
  }
  w.particles = w.particles.filter((p) => p.life > 0);
  for (const t of w.texts) { t.life -= dt; t.y -= 42 * dt; }
  w.texts = w.texts.filter((t) => t.life > 0);
  for (const f of w.fireflies) { f.ph += dt * f.sp; f.x += f.vx * dt; if (f.x < 0) f.x = FIELD.w; if (f.x > FIELD.w) f.x = 0; }
  for (const p of w.petals) { p.y += p.vy * dt; p.rot += p.vr * dt; if (p.y > FIELD.h + 10) { p.y = -10; p.x = Math.random() * FIELD.w; } }
  if (w.timeLeft <= 0 && !w.over) {
    w.over = true;
    audio.fanfare();
    status.textContent = 'Time! Score ' + w.score + '. Press R to play again.';
  }
}
function drawBackground(ctx, w) {
  // dusk sky
  const sky = ctx.createLinearGradient(0, 0, 0, FIELD.h);
  sky.addColorStop(0, '#2b1a4e'); sky.addColorStop(0.42, '#7a3a6e');
  sky.addColorStop(0.62, '#e07a4a'); sky.addColorStop(0.78, '#f7b267');
  sky.addColorStop(1, '#3d6b35');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  // low sun with glow
  const sx = 1050, sy = 330;
  const glow = ctx.createRadialGradient(sx, sy, 10, sx, sy, 260);
  glow.addColorStop(0, 'rgba(255,214,140,0.85)'); glow.addColorStop(0.35, 'rgba(255,170,90,0.35)'); glow.addColorStop(1, 'rgba(255,170,90,0)');
  ctx.fillStyle = glow; ctx.fillRect(sx - 260, sy - 260, 520, 520);
  ctx.fillStyle = '#ffe9b0'; ctx.beginPath(); ctx.arc(sx, sy, 44, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff6d8'; ctx.beginPath(); ctx.arc(sx, sy, 32, 0, TAU); ctx.fill();
  // stars fading in up top
  for (let i = 0; i < 40; i++) {
    const x = (i * 173.3) % FIELD.w, y = (i * 61.7) % 150;
    ctx.globalAlpha = 0.25 + 0.2 * Math.sin(w.time * 1.3 + i);
    ctx.fillStyle = '#fff8e0'; ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
  // layered hills
  ctx.fillStyle = '#4a2f5e';
  ctx.beginPath(); ctx.moveTo(0, 300);
  ctx.bezierCurveTo(220, 240, 420, 320, 640, 285); ctx.bezierCurveTo(880, 250, 1080, 320, 1280, 275);
  ctx.lineTo(1280, 720); ctx.lineTo(0, 720); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5d7a3a';
  ctx.beginPath(); ctx.moveTo(0, 360);
  ctx.bezierCurveTo(260, 310, 520, 380, 780, 340); ctx.bezierCurveTo(1000, 310, 1160, 370, 1280, 345);
  ctx.lineTo(1280, 720); ctx.lineTo(0, 720); ctx.closePath(); ctx.fill();
  // lawn
  const lawn = ctx.createLinearGradient(0, 380, 0, FIELD.h);
  lawn.addColorStop(0, '#6f9a44'); lawn.addColorStop(1, '#3f6b2c');
  ctx.fillStyle = lawn; ctx.fillRect(0, 380, FIELD.w, FIELD.h - 380);
  // lawn texture: soft blades
  ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 2;
  for (let i = 0; i < 90; i++) {
    const x = (i * 97.13) % FIELD.w, y = 400 + ((i * 53.7) % 300);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 3, y - 9); ctx.stroke();
  }
  // fireflies
  for (const f of w.fireflies) {
    ctx.globalAlpha = 0.35 + 0.45 * Math.abs(Math.sin(f.ph));
    ctx.fillStyle = '#ffe98a'; ctx.shadowColor = '#ffe98a'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill();
  }
  ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  // drifting petals
  for (const p of w.petals) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillStyle = 'rgba(' + p.hue + ',0.55)';
    ctx.beginPath(); ctx.ellipse(0, 0, p.s, p.s * 0.55, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
}
function drawHole(ctx, hole, mole, w) {
  // dirt mound + dark hole
  ctx.fillStyle = '#4a2f1a';
  ctx.beginPath(); ctx.ellipse(hole.x, hole.y + 16, 96, 22, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#2a1a0c';
  ctx.beginPath(); ctx.ellipse(hole.x, hole.y, 78, 30, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,220,150,0.10)';
  ctx.beginPath(); ctx.ellipse(hole.x, hole.y - 4, 62, 18, 0, 0, TAU); ctx.fill();
  if (!mole) return;
  const pop = mole.state === 'rising' ? clamp(mole.t / 0.14, 0, 1)
    : mole.state === 'down' ? 1 - clamp(mole.t / 0.14, 0, 1)
    : mole.state === 'hit' ? 1 - clamp(mole.hitT / 0.3, 0, 1) : 1;
  if (pop <= 0) return;
  const ease = 1 - Math.pow(1 - pop, 3);
  const cy = hole.y - 8 - 52 * ease;
  const bob = mole.state === 'up' ? Math.sin(w.time * 6 + mole.hole) * 2 : 0;
  ctx.save();
  ctx.translate(hole.x, cy + bob);
  if (mole.state === 'hit') { ctx.rotate(0.5 * (1 - pop)); ctx.globalAlpha = clamp(pop, 0.15, 1); }
  if (mole.type === 'bomb') {
    // black bomb with sparking fuse
    ctx.fillStyle = '#1c1c22';
    ctx.beginPath(); ctx.arc(0, -6, 34, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath(); ctx.ellipse(-11, -18, 12, 7, -0.6, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, -38); ctx.quadraticCurveTo(14, -52, 22, -44); ctx.stroke();
    const sp = 3 + Math.random() * 3;
    ctx.fillStyle = '#ffd23c'; ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.arc(22, -44, sp, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ff5a3c'; ctx.font = '900 20px ' + FONT; ctx.textAlign = 'center';
    ctx.fillText('!', 0, 2);
  } else {
    const gold = mole.type === 'gold';
    const body = ctx.createLinearGradient(0, -58, 0, 6);
    if (gold) { body.addColorStop(0, '#ffe98a'); body.addColorStop(0.5, '#f5b81f'); body.addColorStop(1, '#b97e0e'); }
    else { body.addColorStop(0, '#a9805a'); body.addColorStop(0.55, '#8a6242'); body.addColorStop(1, '#5e3d24'); }
    // ears
    ctx.fillStyle = gold ? '#e8a91c' : '#6b4630';
    ctx.beginPath(); ctx.arc(-24, -48, 9, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(24, -48, 9, 0, TAU); ctx.fill();
    // body
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(0, -14, 34, 44, 0, 0, TAU); ctx.fill();
    // belly
    ctx.fillStyle = gold ? '#fff3b0' : '#d9b48f';
    ctx.beginPath(); ctx.ellipse(0, 2, 20, 24, 0, 0, TAU); ctx.fill();
    // snout
    ctx.fillStyle = gold ? '#fff3b0' : '#e8cba6';
    ctx.beginPath(); ctx.ellipse(0, -22, 15, 11, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = gold ? '#c98a10' : '#7a4a2a';
    ctx.beginPath(); ctx.arc(0, -26, 5, 0, TAU); ctx.fill();
    // eyes (dizzy X when hit)
    if (mole.state === 'hit') {
      ctx.strokeStyle = '#2a1a0c'; ctx.lineWidth = 2.5;
      for (const ex of [-13, 13]) {
        ctx.beginPath(); ctx.moveTo(ex - 4, -42); ctx.lineTo(ex + 4, -34); ctx.moveTo(ex + 4, -42); ctx.lineTo(ex - 4, -34); ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#241505';
      ctx.beginPath(); ctx.arc(-13, -38, 4.5, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(13, -38, 4.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-11.5, -39.5, 1.6, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(14.5, -39.5, 1.6, 0, TAU); ctx.fill();
    }
    // buck teeth
    ctx.fillStyle = '#fff';
    ctx.fillRect(-5, -14, 10, 7);
    ctx.strokeStyle = '#c9a582'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, -7); ctx.stroke();
    // hard hat
    if (mole.type === 'hat') {
      const cracked = mole.hp < mole.maxHp;
      ctx.fillStyle = cracked ? '#c98f1a' : '#ffd23c';
      ctx.beginPath(); ctx.arc(0, -44, 26, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.fillRect(-32, -46, 64, 6);
      ctx.fillStyle = '#e8a91c'; ctx.fillRect(-5, -70, 10, 26);
      if (cracked) {
        ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-8, -66); ctx.lineTo(-2, -56); ctx.lineTo(-10, -48); ctx.stroke();
      }
    }
    // golden sparkle
    if (gold) {
      ctx.fillStyle = '#fff8d0'; ctx.shadowColor = '#ffd23c'; ctx.shadowBlur = 12;
      for (let i = 0; i < 3; i++) {
        const a = w.time * 2 + i * 2.1, sx = Math.cos(a) * 30, sy = -30 + Math.sin(a) * 22;
        ctx.beginPath(); ctx.arc(sx, sy, 2.5, 0, TAU); ctx.fill();
      }
      ctx.shadowBlur = 0;
    }
    // hp pips for hard-hat
    if (mole.type === 'hat' && mole.hp === mole.maxHp) {
      ctx.fillStyle = '#ffd23c'; ctx.font = '800 13px ' + FONT; ctx.textAlign = 'center';
      ctx.fillText('×2', 0, -76);
    }
  }
  ctx.restore();
  // front lip of the hole, drawn over the mole's base
  ctx.fillStyle = '#5a3a20';
  ctx.beginPath(); ctx.ellipse(hole.x, hole.y + 8, 80, 20, 0, 0, Math.PI); ctx.fill();
}
function drawMallet(ctx, w, scene) {
  if (scene !== 'play') return;
  const m = w.mallet;
  const ang = -0.6 - m.swing * 0.9;
  ctx.save();
  ctx.translate(m.x, m.y);
  ctx.rotate(ang);
  ctx.translate(0, -14);
  // handle
  ctx.fillStyle = '#8a5a2a';
  ctx.beginPath(); ctx.roundRect(-6, -58, 12, 62, 5); ctx.fill();
  ctx.fillStyle = '#a9743a';
  ctx.beginPath(); ctx.roundRect(-6, -58, 5, 62, 2); ctx.fill();
  // head
  const head = ctx.createLinearGradient(-34, -78, 34, -46);
  head.addColorStop(0, '#ffb27a'); head.addColorStop(0.5, '#e07a4a'); head.addColorStop(1, '#a34a24');
  ctx.fillStyle = head;
  ctx.beginPath(); ctx.roundRect(-36, -80, 72, 30, 10); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath(); ctx.roundRect(-36, -80, 72, 9, 8); ctx.fill();
  ctx.restore();
}
function drawHUD(ctx, w, best, muted) {
  // top bar
  ctx.fillStyle = 'rgba(10,8,20,0.55)';
  ctx.beginPath(); ctx.roundRect(16, 14, FIELD.w - 32, 64, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(212,175,105,0.4)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(16, 14, FIELD.w - 32, 64, 16); ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f5d67a'; ctx.font = '900 30px ' + FONT;
  ctx.fillText('SCORE ' + w.score, 36, 56);
  ctx.fillStyle = '#f4efe4'; ctx.font = '700 17px ' + FONT;
  ctx.fillText('BEST ' + Math.max(best, w.score), 240, 55);
  const mult = multFor(w.combo);
  ctx.fillStyle = mult >= 3 ? '#ffd23c' : '#b9b3a4';
  ctx.font = '900 20px ' + FONT;
  ctx.fillText(w.combo > 1 ? 'COMBO ×' + mult + '  (' + w.combo + ' hits)' : 'COMBO ×1', 420, 55);
  // timer
  const frac = w.timeLeft / ROUND_LEN;
  const tx = 760, tw = 300;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(tx, 32, tw, 22, 11); ctx.fill();
  const tcol = w.timeLeft <= 10 ? '#ff5a3c' : w.timeLeft <= 20 ? '#ffb27a' : '#8fe6a8';
  ctx.fillStyle = tcol;
  ctx.beginPath(); ctx.roundRect(tx, 32, Math.max(22, tw * frac), 22, 11); ctx.fill();
  ctx.fillStyle = '#0a0a12'; ctx.font = '900 15px ' + FONT; ctx.textAlign = 'center';
  ctx.fillText(Math.ceil(w.timeLeft) + 's', tx + tw / 2, 48);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#b9b3a4'; ctx.font = '700 15px ' + FONT;
  ctx.fillText(muted ? 'M · sound off' : 'M · sound on', 1090, 55);
  ctx.fillStyle = '#8b8578'; ctx.font = '600 13px ' + FONT;
  ctx.fillText('P pause · R restart · 1–9 whack a hole', 36, 98);
}
function drawMenu(ctx, w, best) {
  ctx.fillStyle = 'rgba(8,6,18,0.55)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f5d67a'; ctx.font = '900 64px Georgia, serif';
  ctx.shadowColor = '#d4af37'; ctx.shadowBlur = 28;
  ctx.fillText('WHACK-A-MOLE', FIELD.w / 2, 190);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f4efe4'; ctx.font = '600 22px ' + FONT;
  ctx.fillText('The golden garden is overrun — bonk every mole before it ducks back down!', FIELD.w / 2, 232);
  // legend
  const items = [
    ['#a9805a', 'Mole  +10'],
    ['#ffd23c', 'Hard-hat  +25  (2 hits)'],
    ['#ffe98a', 'Golden mole  +50  (rare, fast!)'],
    ['#1c1c22', 'Bomb mole  −25  — don\'t touch!'],
  ];
  ctx.font = '700 18px ' + FONT;
  items.forEach((it, i) => {
    const y = 292 + i * 36;
    ctx.fillStyle = it[0];
    ctx.beginPath(); ctx.arc(FIELD.w / 2 - 210, y - 6, 11, 0, TAU); ctx.fill();
    ctx.fillStyle = '#f4efe4'; ctx.textAlign = 'left';
    ctx.fillText(it[1], FIELD.w / 2 - 188, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f5d67a'; ctx.font = '800 20px ' + FONT;
  ctx.fillText('4 clean hits in a row raise your combo — up to ×5 points', FIELD.w / 2, 452);
  ctx.fillStyle = '#b9b3a4'; ctx.font = '600 17px ' + FONT;
  ctx.fillText('Click a hole, tap it, or press 1–9 · 60 seconds on the clock', FIELD.w / 2, 484);
  if (best > 0) {
    ctx.fillStyle = '#ffd23c'; ctx.font = '900 20px ' + FONT;
    ctx.fillText('BEST  ' + best, FIELD.w / 2, 522);
  }
  // pulsing start button
  const pulse = 1 + 0.04 * Math.sin(w.time * 3);
  ctx.save(); ctx.translate(FIELD.w / 2, 590); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#f6dd8a';
  ctx.beginPath(); ctx.roundRect(-150, -30, 300, 60, 30); ctx.fill();
  ctx.fillStyle = '#201503'; ctx.font = '900 24px ' + FONT;
  ctx.fillText('▶  START  (Space)', 0, 8);
  ctx.restore();
}
function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(8,6,18,0.6)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4efe4'; ctx.font = '900 52px Georgia, serif';
  ctx.fillText('PAUSED', FIELD.w / 2, 330);
  ctx.fillStyle = '#b9b3a4'; ctx.font = '600 19px ' + FONT;
  ctx.fillText('P or Esc to resume · R to restart', FIELD.w / 2, 372);
}
function drawGameOver(ctx, w, best, isNewBest) {
  ctx.fillStyle = 'rgba(8,6,18,0.62)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f5d67a'; ctx.font = '900 54px Georgia, serif';
  ctx.shadowColor = '#d4af37'; ctx.shadowBlur = 24;
  ctx.fillText("TIME'S UP!", FIELD.w / 2, 200);
  ctx.shadowBlur = 0;
  if (isNewBest) {
    ctx.fillStyle = '#ffd23c'; ctx.font = '900 24px ' + FONT;
    ctx.fillText('★ NEW BEST! ★', FIELD.w / 2, 244);
  }
  ctx.fillStyle = '#f4efe4'; ctx.font = '900 44px ' + FONT;
  ctx.fillText('SCORE  ' + w.score, FIELD.w / 2, 310);
  ctx.fillStyle = '#b9b3a4'; ctx.font = '700 19px ' + FONT;
  const total = w.hits + w.misses;
  const acc = total ? Math.round((w.hits / total) * 100) : 0;
  ctx.fillText('Best ' + best + '   ·   ' + w.hits + ' hits   ·   ' + w.misses + ' misses   ·   ' + acc + '% accuracy', FIELD.w / 2, 352);
  ctx.fillText('Best combo ×' + multFor(w.maxCombo) + ' (' + w.maxCombo + ' hits)   ·   Golden moles ' + w.stats.golden + '   ·   Bombs hit ' + w.stats.bombs, FIELD.w / 2, 384);
  const pulse = 1 + 0.04 * Math.sin(w.time * 3);
  ctx.save(); ctx.translate(FIELD.w / 2, 470); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#f6dd8a';
  ctx.beginPath(); ctx.roundRect(-150, -30, 300, 60, 30); ctx.fill();
  ctx.fillStyle = '#201503'; ctx.font = '900 24px ' + FONT;
  ctx.fillText('↻  PLAY AGAIN  (R)', 0, 8);
  ctx.restore();
  ctx.fillStyle = '#8b8578'; ctx.font = '600 15px ' + FONT;
  ctx.fillText('or click anywhere to play again', FIELD.w / 2, 530);
}
function drawBanner(ctx, w) {
  if (w.banner <= 0) return;
  const a = clamp(w.banner / 0.4, 0, 1) * clamp((1.4 - w.banner) / 0.3 + 0.2, 0, 1);
  ctx.save(); ctx.globalAlpha = clamp(a, 0, 1); ctx.textAlign = 'center';
  ctx.font = '900 34px Georgia, serif';
  ctx.fillStyle = '#ffd23c'; ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = 18;
  ctx.fillText(w.bannerText, FIELD.w / 2, 150);
  ctx.restore();
}
function draw(ctx, w, scene, best, muted, hasTouch, isNewBest) {
  ctx.save();
  if (w.shake > 0) ctx.translate((Math.random() - 0.5) * w.shake, (Math.random() - 0.5) * w.shake);
  drawBackground(ctx, w);
  for (let i = 0; i < HOLES.length; i++) {
    const mole = w.moles.find((m) => m.hole === i);
    drawHole(ctx, HOLES[i], mole, w);
  }
  // particles
  for (const p of w.particles) {
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    if (p.kind === 'dust') {
      ctx.fillStyle = '#c9a582';
      ctx.beginPath(); ctx.arc(p.x + (Math.random() - 0.5) * 6, p.y, 5 + (1 - p.life / p.max) * 8, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  // floating score texts
  ctx.save(); ctx.textAlign = 'center'; ctx.font = '800 20px ' + FONT;
  for (const t of w.texts) {
    ctx.globalAlpha = clamp(t.life / t.max, 0, 1);
    ctx.fillStyle = t.color;
    if (t.big) ctx.font = '900 26px ' + FONT; else ctx.font = '800 20px ' + FONT;
    ctx.fillText(t.str, t.x, t.y);
  }
  ctx.restore();
  if (w.flash > 0) { ctx.fillStyle = 'rgba(255,60,30,' + (w.flash * 0.5).toFixed(3) + ')'; ctx.fillRect(0, 0, FIELD.w, FIELD.h); }
  ctx.restore();
  if (scene === 'play') { drawHUD(ctx, w, best, muted); drawBanner(ctx, w); drawMallet(ctx, w, scene); }
  else if (scene === 'menu') drawMenu(ctx, w, best);
  else if (scene === 'paused') { drawHUD(ctx, w, best, muted); drawPaused(ctx); }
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
  let best = loadBest();
  let isNewBest = false;
  let scene = 'menu';
  const world = createWorld(random);
  world.best = best;
  let scale = 1, ox = 0, oy = 0;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    scale = Math.min(canvas.width / FIELD.w, canvas.height / FIELD.h);
    ox = (canvas.width - FIELD.w * scale) / 2;
    oy = (canvas.height - FIELD.h * scale) / 2;
  }
  window.addEventListener('resize', resize);
  resize();
  function toField(cx, cy) {
    const r = canvas.getBoundingClientRect();
    const px = (cx - r.left) * (canvas.width / r.width);
    const py = (cy - r.top) * (canvas.height / r.height);
    return { x: (px - ox) / scale, y: (py - oy) / scale };
  }
  function holeAt(fx, fy) {
    let bestIdx = -1, bestD = 1e9;
    for (let i = 0; i < HOLES.length; i++) {
      const dx = fx - HOLES[i].x, dy = fy - (HOLES[i].y - 20);
      const d = dx * dx + dy * dy * 1.6;
      if (d < bestD) { bestD = d; bestIdx = i; }
    }
    return bestD < 110 * 110 ? bestIdx : -1;
  }
  function startGame() {
    const keepBest = best;
    const fresh = createWorld(random);
    fresh.best = keepBest;
    // copy fresh state into world in place (keeps closure refs)
    for (const k of Object.keys(fresh)) world[k] = fresh[k];
    world.best = keepBest;
    isNewBest = false;
    scene = 'play';
    status.textContent = 'Whacking! 60 seconds on the clock.';
  }
  function togglePause() {
    if (scene === 'play') { scene = 'paused'; status.textContent = 'Paused.'; }
    else if (scene === 'paused') { scene = 'play'; status.textContent = 'Whacking!'; }
  }
  function finishGame() {
    scene = 'over';
    if (world.score > best) { best = world.score; isNewBest = true; saveBest(best); }
    world.best = best;
    status.textContent = 'Time! Score ' + world.score + '. Best ' + best + '. Press R to play again.';
  }
  function clickAt(cx, cy) {
    audio.unlock();
    const f = toField(cx, cy);
    world.mallet.x = f.x; world.mallet.y = f.y;
    if (scene === 'menu') { startGame(); return; }
    if (scene === 'over') { startGame(); return; }
    if (scene !== 'play') return;
    const idx = holeAt(f.x, f.y);
    if (idx >= 0) whackHole(world, audio, idx, false);
    else { world.misses++; if (world.combo >= 4) addText(world, f.x, f.y - 40, 'COMBO LOST', '#ffb0a0', false); world.combo = 0; audio.play('miss'); }
  }
  canvas.addEventListener('mousedown', (e) => { e.preventDefault(); clickAt(e.clientX, e.clientY); });
  canvas.addEventListener('touchstart', (e) => { e.preventDefault(); const t = e.touches[0]; clickAt(t.clientX, t.clientY); }, { passive: false });
  canvas.addEventListener('mousemove', (e) => { const f = toField(e.clientX, e.clientY); world.mallet.x = f.x; world.mallet.y = f.y; });
  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Space' || e.code === 'Enter') {
      if (scene === 'menu' || scene === 'over') startGame();
      return;
    }
    if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); return; }
    if (e.code === 'KeyR') { if (scene !== 'menu') startGame(); return; }
    if (e.code === 'KeyM') { const m = audio.toggleMute(); status.textContent = m ? 'Sound off.' : 'Sound on.'; return; }
    if (scene === 'play' && /^Digit[1-9]$/.test(e.code)) {
      const idx = Number(e.code.slice(5)) - 1;
      const hole = HOLES[idx];
      world.mallet.x = hole.x; world.mallet.y = hole.y - 40;
      whackHole(world, audio, idx, true);
    }
  });
  // staged scenes for screenshots / tests
  const shot = params.get('shot');
  if (shot === 'play') {
    scene = 'play'; world.score = 40; world.combo = 4; world.timeLeft = 42; world.elapsed = 18;
    world.moles.push(
      { hole: 0, type: 'mole', t: 0.1, up: 1, hp: 1, maxHp: 1, state: 'up' },
      { hole: 4, type: 'gold', t: 0.05, up: 0.7, hp: 1, maxHp: 1, state: 'up' },
      { hole: 7, type: 'hat', t: 0.08, up: 1, hp: 2, maxHp: 2, state: 'up' },
      { hole: 2, type: 'bomb', t: 0.02, up: 1, hp: 1, maxHp: 1, state: 'rising' },
    );
  } else if (shot === 'end') {
    scene = 'over'; world.score = 480; world.hits = 52; world.misses = 9; world.combo = 0;
    world.maxCombo = 12; world.stats.golden = 3; world.stats.bombs = 1; world.timeLeft = 0;
    isNewBest = true;
  }
  let last = performance.now();
  let acc = 0;
  let firstFrame = true;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.1) dt = 0.1;
    if (scene === 'play') {
      acc += dt;
      while (acc >= STEP) { update(world, STEP, audio, status); acc -= STEP; if (world.over) { finishGame(); break; } }
    } else if (scene === 'menu' || scene === 'over' || scene === 'paused') {
      world.time += dt;
      for (const f of world.fireflies) { f.ph += dt * f.sp; f.x += f.vx * dt; if (f.x < 0) f.x = FIELD.w; if (f.x > FIELD.w) f.x = 0; }
      for (const p of world.petals) { p.y += p.vy * dt; p.rot += p.vr * dt; if (p.y > FIELD.h + 10) { p.y = -10; p.x = Math.random() * FIELD.w; } }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#04060f';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    draw(ctx, world, scene, best, audio.isMuted(), 'ontouchstart' in window, isNewBest);
    if (firstFrame) { firstFrame = false; window.__shotReady = true; }
  }
  window.__state = function () {
    return {
      scene, score: world.score, best, timeLeft: Math.round(world.timeLeft * 10) / 10,
      hits: world.hits, misses: world.misses, combo: world.combo, maxCombo: world.maxCombo,
      molesUp: world.moles.filter((m) => m.state === 'up' || m.state === 'rising').length,
      golden: world.stats.golden, bombs: world.stats.bombs,
    };
  };
  requestAnimationFrame(frame);
}
main();
