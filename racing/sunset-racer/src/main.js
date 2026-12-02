// SUNSET RACER — top-down circuit racing at dusk. A closed rounded-
// rectangle loop with grass inside and out, red/white curbs and a
// checkered start line. Accelerate, brake and steer with a drift feel;
// grass slows the car hard. 3 laps, checkpoint timing, 3-2-1-GO start.
// One file, no libraries, no network. ?seed=N fixes the scenery dice.
// ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const BEST_KEY = 'sunset-racer.best-total';
const BEST_LAP_KEY = 'sunset-racer.best-lap';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const LAPS = 3;
const TRACK_HALF = 55;
const MAX_SPEED = 430, GRASS_MAX = 150;
const ACCEL = 520, BRAKE = 760, REVERSE_ACCEL = 320, REVERSE_MAX = 160;
// --- track centreline: rounded rect (220,190)-(1060,530), corner r=120 ---
const ARC_LEN = Math.PI / 2 * 120;
const PRIMS = [
  { type: 'seg', x1: 340, y1: 190, x2: 940, y2: 190, s0: 0, len: 600 },
  { type: 'arc', cx: 940, cy: 310, r: 120, a0: -Math.PI / 2, a1: 0, s0: 600, len: ARC_LEN },
  { type: 'seg', x1: 1060, y1: 310, x2: 1060, y2: 410, s0: 600 + ARC_LEN, len: 100 },
  { type: 'arc', cx: 940, cy: 410, r: 120, a0: 0, a1: Math.PI / 2, s0: 700 + ARC_LEN, len: ARC_LEN },
  { type: 'seg', x1: 940, y1: 530, x2: 340, y2: 530, s0: 700 + 2 * ARC_LEN, len: 600 },
  { type: 'arc', cx: 340, cy: 410, r: 120, a0: Math.PI / 2, a1: Math.PI, s0: 1300 + 2 * ARC_LEN, len: ARC_LEN },
  { type: 'seg', x1: 220, y1: 410, x2: 220, y2: 310, s0: 1300 + 3 * ARC_LEN, len: 100 },
  { type: 'arc', cx: 340, cy: 310, r: 120, a0: Math.PI, a1: Math.PI * 1.5, s0: 1400 + 3 * ARC_LEN, len: ARC_LEN },
];
const TRACK_LEN = 1400 + 4 * ARC_LEN;
const GATES = [TRACK_LEN * 0.25, TRACK_LEN * 0.5, TRACK_LEN * 0.75, TRACK_LEN];
function nearestOnTrack(x, y) {
  let best = null;
  for (const p of PRIMS) {
    let px, py, s;
    if (p.type === 'seg') {
      const dx = p.x2 - p.x1, dy = p.y2 - p.y1;
      const t = Math.max(0, Math.min(1, ((x - p.x1) * dx + (y - p.y1) * dy) / (p.len * p.len)));
      px = p.x1 + dx * t; py = p.y1 + dy * t; s = p.s0 + t * p.len;
    } else {
      let a = Math.atan2(y - p.cy, x - p.cx);
      while (a < p.a0 - Math.PI) a += TAU;
      while (a > p.a0 + Math.PI) a -= TAU;
      a = Math.max(p.a0, Math.min(p.a1, a));
      px = p.cx + Math.cos(a) * p.r; py = p.cy + Math.sin(a) * p.r;
      s = p.s0 + (a - p.a0) * p.r;
    }
    const d = Math.hypot(x - px, y - py);
    if (!best || d < best.dist) best = { dist: d, s, px, py };
  }
  return best;
}
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  go: { type: 'sine', from: 660, to: 1320, gain: 0.09, time: 0.25 },
  count: { type: 'sine', from: 440, to: 440, gain: 0.07, time: 0.12 },
  lap: { type: 'triangle', from: 523, to: 1046, gain: 0.09, time: 0.3 },
  win: { type: 'triangle', from: 523, to: 1568, gain: 0.1, time: 0.6 },
  grass: { type: 'sawtooth', from: 120, to: 90, gain: 0.04, time: 0.15 },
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
function fmtTime(t) {
  if (t == null) return '—';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
function createWorld(random) {
  const state = {
    car: { x: 640, y: 190, heading: 0, vx: 0, vy: 0 },
    countdown: 3.6, goT: 0, go: false, raceTime: 0, lapStart: 0,
    lap: 1, progress: 0, prevS: 0, lastLap: null, bestLap: null,
    laps: [], finished: false, totalTime: 0, offTrack: false,
    dust: [], palms: [], bushes: [], banner: '', bannerT: 0, skid: 0,
  };
  function scatter() {
    state.palms = []; state.bushes = [];
    for (let i = 0; i < 26; i++) {
      const x = 30 + random() * 1220, y = 30 + random() * 660;
      const d = nearestOnTrack(x, y).dist;
      if (d < 95) continue; // keep the track and its shoulders clear
      if (random() < 0.45) state.palms.push({ x, y, s: 0.8 + random() * 0.5, ph: random() * TAU });
      else state.bushes.push({ x, y, r: 8 + random() * 14 });
    }
  }
  function reset() {
    state.car = { x: 640, y: 190, heading: 0, vx: 0, vy: 0 };
    state.countdown = 3.6; state.goT = 0; state.go = false; state.raceTime = 0; state.lapStart = 0;
    state.lap = 1; state.progress = 0; state.prevS = 0; state.lastLap = null; state.bestLap = null;
    state.laps = []; state.finished = false; state.totalTime = 0; state.offTrack = false;
    state.dust = []; state.banner = ''; state.bannerT = 0; state.skid = 0;
    scatter();
  }
  // events: 1 count beep, 2 go, 4 lap, 8 finish
  function step(dt, input) {
    for (const d of state.dust) { d.x += d.vx * dt; d.y += d.vy * dt; d.life -= dt; }
    state.dust = state.dust.filter((d) => d.life > 0);
    if (state.bannerT > 0) state.bannerT -= dt;
    if (state.finished) return 0;
    let ev = 0;
    if (!state.go) {
      const prev = Math.ceil(state.countdown);
      state.countdown -= dt;
      const now = Math.ceil(state.countdown);
      if (now !== prev && now >= 1) ev |= 1;
      if (state.countdown <= 0) { state.go = true; state.goT = 0.9; ev |= 2; state.banner = 'GO!'; state.bannerT = 0.9; }
      return ev;
    }
    if (state.goT > 0) state.goT -= dt;
    state.raceTime += dt;
    const car = state.car;
    const fx = Math.cos(car.heading), fy = Math.sin(car.heading);
    let vf = car.vx * fx + car.vy * fy;
    let vl = -car.vx * fy + car.vy * fx;
    const near = nearestOnTrack(car.x, car.y);
    const wasOff = state.offTrack;
    state.offTrack = near.dist > TRACK_HALF;
    if (state.offTrack && !wasOff) ev |= 0; // dust puffs below
    // longitudinal
    if (input.up) vf += (state.offTrack ? ACCEL * 0.45 : ACCEL) * dt;
    if (input.down) {
      if (vf > 5) vf -= BRAKE * dt;
      else vf -= REVERSE_ACCEL * dt;
    }
    vf -= vf * 0.35 * dt; // drag
    const cap = state.offTrack ? GRASS_MAX : MAX_SPEED;
    if (vf > cap) vf = Math.max(cap, vf - 900 * dt);
    if (vf < -REVERSE_MAX) vf = Math.max(-REVERSE_MAX, vf + 900 * dt);
    // steering (stronger at speed, none at standstill)
    const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    const steerAuthority = Math.min(1, Math.abs(vf) / 130);
    car.heading += steer * 2.7 * steerAuthority * Math.sign(vf || 1) * dt;
    // lateral grip: strong on asphalt, loose on grass (drift feel)
    vl *= Math.exp(-(state.offTrack ? 2.2 : 7.5) * dt);
    const nfx = Math.cos(car.heading), nfy = Math.sin(car.heading);
    car.vx = nfx * vf - nfy * vl;
    car.vy = nfy * vf + nfx * vl;
    car.x += car.vx * dt;
    car.y += car.vy * dt;
    // soft walls at the field edge
    if (car.x < 24) { car.x = 24; car.vx = Math.abs(car.vx) * 0.4; }
    if (car.x > FIELD.w - 24) { car.x = FIELD.w - 24; car.vx = -Math.abs(car.vx) * 0.4; }
    if (car.y < 24) { car.y = 24; car.vy = Math.abs(car.vy) * 0.4; }
    if (car.y > FIELD.h - 24) { car.y = FIELD.h - 24; car.vy = -Math.abs(car.vy) * 0.4; }
    // dust when sliding or on grass
    if ((state.offTrack && Math.abs(vf) > 60) || Math.abs(vl) > 90) {
      if (random() < dt * 24) state.dust.push({ x: car.x - nfx * 16, y: car.y - nfy * 16, vx: (random() - 0.5) * 40, vy: (random() - 0.5) * 40, life: 0.5 + random() * 0.3, max: 0.8, r: 3 + random() * 4 });
    }
    // lap / checkpoint progress
    let ds = near.s - state.prevS;
    if (ds > TRACK_LEN / 2) ds -= TRACK_LEN;
    if (ds < -TRACK_LEN / 2) ds += TRACK_LEN;
    state.prevS = near.s;
    state.progress += ds;
    if (state.progress < 0) state.progress = 0;
    const gatesPassed = GATES.filter((g) => state.progress >= g).length;
    if (gatesPassed === 4) {
      const lapTime = state.raceTime - state.lapStart;
      state.laps.push(lapTime);
      state.lastLap = lapTime;
      state.bestLap = state.bestLap == null ? lapTime : Math.min(state.bestLap, lapTime);
      state.progress -= TRACK_LEN;
      state.lapStart = state.raceTime;
      if (state.lap >= LAPS) {
        state.finished = true; state.totalTime = state.raceTime;
        state.banner = 'FINISH!'; state.bannerT = 2;
        return ev | 8;
      }
      state.lap++;
      state.banner = `LAP ${state.lap}`; state.bannerT = 1.4;
      ev |= 4;
    }
    return ev;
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
  function roundedRectPath(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r); ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h); ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r); ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }
  function drawPalm(p, t) {
    const sway = Math.sin(t * 0.8 + p.ph) * 0.08;
    ctx.save(); ctx.translate(p.x, p.y); ctx.scale(p.s, p.s);
    ctx.strokeStyle = '#5d3a1e'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(4, -26); ctx.stroke();
    ctx.fillStyle = '#2f9e44';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + sway;
      ctx.beginPath(); ctx.moveTo(4, -26);
      ctx.quadraticCurveTo(4 + Math.cos(a) * 16, -26 + Math.sin(a) * 16 - 6, 4 + Math.cos(a) * 26, -26 + Math.sin(a) * 26 + 8);
      ctx.quadraticCurveTo(4 + Math.cos(a) * 12, -26 + Math.sin(a) * 12 + 2, 4, -26);
      ctx.fill();
    }
    ctx.fillStyle = '#8a5a2b'; ctx.beginPath(); ctx.arc(2, -22, 4, 0, TAU); ctx.arc(8, -20, 3.4, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function drawCar(car, t) {
    ctx.save(); ctx.translate(car.x, car.y); ctx.rotate(car.heading);
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
    // wheels
    ctx.fillStyle = '#111';
    ctx.fillRect(-13, -13, 12, 5); ctx.fillRect(-13, 8, 12, 5);
    ctx.fillRect(5, -13, 12, 5); ctx.fillRect(5, 8, 12, 5);
    // body
    const g = ctx.createLinearGradient(0, -11, 0, 11);
    g.addColorStop(0, '#ff6b81'); g.addColorStop(0.5, '#ff4757'); g.addColorStop(1, '#d63045');
    ctx.fillStyle = g; rr(-18, -10, 36, 20, 7); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.5; rr(-18, -10, 36, 20, 7); ctx.stroke();
    // cabin + windshield
    ctx.fillStyle = '#1e2a3a'; rr(-4, -7, 12, 14, 4); ctx.fill();
    ctx.fillStyle = 'rgba(160,220,255,0.85)'; rr(5, -6, 4, 12, 2); ctx.fill();
    // spoiler
    ctx.fillStyle = '#8f1d2c'; ctx.fillRect(-19, -11, 4, 22);
    // headlights
    ctx.fillStyle = '#ffe66d'; ctx.beginPath(); ctx.arc(17, -6, 2.2, 0, TAU); ctx.arc(17, 6, 2.2, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function draw(state, screen, best, bestLap) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    // dusk grass base
    const bg = ctx.createLinearGradient(0, 0, 0, ch);
    bg.addColorStop(0, '#2a1b4d'); bg.addColorStop(0.45, '#1d3a24'); bg.addColorStop(1, '#14301c');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, cw, ch);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    // grass texture
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 90; i++) {
      const x = ((i * 137) % 1280), y = ((i * 211) % 720);
      ctx.beginPath(); ctx.arc(x, y, 2, 0, TAU); ctx.fill();
    }
    // --- infield sunset scene ---
    ctx.save();
    roundedRectPath(290, 260, 700, 200, 60); ctx.clip();
    const sun = ctx.createLinearGradient(0, 260, 0, 460);
    sun.addColorStop(0, '#ff9a3c'); sun.addColorStop(0.5, '#ff5e62'); sun.addColorStop(1, '#7b2d8b');
    ctx.fillStyle = sun; ctx.fillRect(290, 260, 700, 200);
    ctx.fillStyle = '#ffd23f';
    ctx.shadowColor = '#ffdf6b'; ctx.shadowBlur = 40;
    ctx.beginPath(); ctx.arc(640, 400, 42, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,210,63,0.35)';
    ctx.fillRect(620, 400, 40, 60);
    // sun reflection stripes
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    for (let i = 0; i < 4; i++) ctx.fillRect(600 + i * 8, 420 + i * 10, 80 - i * 14, 3);
    // distant hills
    ctx.fillStyle = '#4a1e5c';
    ctx.beginPath(); ctx.moveTo(290, 460); ctx.lineTo(420, 380); ctx.lineTo(540, 460); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(700, 460); ctx.lineTo(840, 370); ctx.lineTo(990, 460); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2;
    roundedRectPath(290, 260, 700, 200, 60); ctx.stroke();
    // --- track ---
    ctx.save();
    roundedRectPath(165, 135, 950, 450, 175);
    roundedRectPath(275, 245, 730, 230, 65);
    ctx.fillStyle = '#3a3f4a'; ctx.fill('evenodd');
    ctx.restore();
    // asphalt shading
    ctx.save();
    roundedRectPath(165, 135, 950, 450, 175);
    roundedRectPath(275, 245, 730, 230, 65);
    ctx.clip('evenodd');
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for (let i = 0; i < 40; i++) { const x = ((i * 173) % 1280), y = ((i * 97) % 720); ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.fill(); }
    ctx.restore();
    // curbs: red base + white dashes on both edges
    for (const [x, y, w, h, r] of [[165, 135, 950, 450, 175], [275, 245, 730, 230, 65]]) {
      ctx.strokeStyle = '#e63946'; ctx.lineWidth = 10;
      roundedRectPath(x, y, w, h, r); ctx.stroke();
      ctx.strokeStyle = '#f8f9fa'; ctx.lineWidth = 10; ctx.setLineDash([26, 26]);
      roundedRectPath(x, y, w, h, r); ctx.stroke();
      ctx.setLineDash([]);
    }
    // centre dashed line
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 4; ctx.setLineDash([30, 30]);
    roundedRectPath(220, 190, 840, 340, 120); ctx.stroke();
    ctx.setLineDash([]);
    // start line (checkered, top straight)
    ctx.save();
    ctx.beginPath(); ctx.rect(625, 135, 30, 110); ctx.clip();
    const cell = 15;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 2; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f8f9fa' : '#111';
      ctx.fillRect(625 + c * cell, 135 + r * cell, cell, cell);
    }
    ctx.restore();
    ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 2; ctx.strokeRect(625, 135, 30, 110);
    // scenery
    for (const b of state.bushes) { ctx.fillStyle = '#2f7a3d'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU); ctx.fill(); ctx.fillStyle = '#3a9e4d'; ctx.beginPath(); ctx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.55, 0, TAU); ctx.fill(); }
    for (const p of state.palms) drawPalm(p, state.raceTime + 40);
    // dust
    for (const d of state.dust) { ctx.globalAlpha = Math.max(0, d.life / d.max) * 0.5; ctx.fillStyle = '#cbb98a'; ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    drawCar(state.car, state.raceTime);
    drawHud(state, best, bestLap);
    if (state.bannerT > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.bannerT);
      ctx.fillStyle = '#ffd23f'; ctx.font = `800 64px ${FONT}`; ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = 24;
      ctx.fillText(state.banner, FIELD.w / 2, 330); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    if (screen === 'play' && !state.go) {
      const n = Math.max(1, Math.ceil(state.countdown));
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd23f'; ctx.font = `800 110px ${FONT}`; ctx.shadowColor = '#ff9a3c'; ctx.shadowBlur = 30;
      ctx.fillText(String(n), FIELD.w / 2, 350); ctx.shadowBlur = 0;
      ctx.fillStyle = '#f2f0ff'; ctx.font = `600 26px ${FONT}`;
      ctx.fillText('Get ready…', FIELD.w / 2, 400);
    }
    if (screen === 'title') drawTitle(state, best, bestLap);
    if (screen === 'paused') drawPanel('PAUSED', 'Press P to resume');
    if (screen === 'over') drawOver(state, best, bestLap);
    ctx.restore();
  }
  function drawHud(state, best, bestLap) {
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fff3e0'; ctx.font = `800 32px ${FONT}`;
    ctx.fillText(`LAP ${Math.min(state.lap, LAPS)}/${LAPS}`, 24, 44);
    ctx.font = `600 20px ${FONT}`; ctx.fillStyle = '#ffcf9e';
    ctx.fillText(`TIME ${fmtTime(state.raceTime)}   LAP ${fmtTime(state.raceTime - state.lapStart)}`, 24, 74);
    ctx.textAlign = 'right'; ctx.fillStyle = '#fff3e0'; ctx.font = `800 24px ${FONT}`;
    ctx.fillText(`LAST ${fmtTime(state.lastLap)}`, FIELD.w - 24, 40);
    ctx.font = `600 20px ${FONT}`; ctx.fillStyle = '#ffcf9e';
    ctx.fillText(`BEST LAP ${fmtTime(bestLap > 0 ? bestLap : state.bestLap)}   BEST TOTAL ${best > 0 ? fmtTime(best) : '—'}`, FIELD.w - 24, 70);
    ctx.fillText('↑ accelerate   ↓ brake   ← → steer   P pause', FIELD.w - 24, 100);
    if (state.offTrack && !state.finished) {
      ctx.textAlign = 'center'; ctx.fillStyle = '#ff8a5c'; ctx.font = `800 26px ${FONT}`;
      ctx.fillText('OFF TRACK — SLOW!', FIELD.w / 2, 690);
    }
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(10,4,24,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#241533'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#ff9a3c'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best, bestLap) {
    const p = panel(820, 460); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff9a3c'; ctx.font = `800 66px ${FONT}`; ctx.shadowColor = '#ff5e62'; ctx.shadowBlur = 24;
    ctx.fillText('SUNSET RACER', FIELD.w / 2, p.y + 96); ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff3e0'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('Three laps around the dusk circuit. Chase the sunset.', FIELD.w / 2, p.y + 152);
    ctx.fillStyle = '#ffcf9e'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Stay on the asphalt — the grass kills your speed.', FIELD.w / 2, p.y + 190);
    ctx.fillText('Pass all four checkpoints each lap or the lap won\'t count.', FIELD.w / 2, p.y + 222);
    ctx.fillText('↑ / W accelerate  •  ↓ / S brake  •  ← → / A D steer  •  R restarts', FIELD.w / 2, p.y + 272);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS ENTER OR CLICK TO RACE', FIELD.w / 2, p.y + 330);
    if (best > 0) { ctx.fillStyle = '#ffcf9e'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST TOTAL ${fmtTime(best)}   BEST LAP ${fmtTime(bestLap)}`, FIELD.w / 2, p.y + 372); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#fff3e0'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#ffcf9e'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best, bestLap) {
    const p = panel(760, 480); ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f'; ctx.font = `800 58px ${FONT}`; ctx.fillText('RACE COMPLETE!', FIELD.w / 2, p.y + 92);
    ctx.fillStyle = '#fff3e0'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`TOTAL ${fmtTime(state.totalTime)}`, FIELD.w / 2, p.y + 162);
    ctx.fillStyle = '#ffcf9e'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best total ${fmtTime(best)}`, FIELD.w / 2, p.y + 208);
    ctx.fillText('Lap times:  ' + state.laps.map((l) => fmtTime(l)).join('   •   '), FIELD.w / 2, p.y + 248);
    ctx.fillText(`Best lap ${fmtTime(bestLap > 0 ? bestLap : state.bestLap)}`, FIELD.w / 2, p.y + 284);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS R TO RACE AGAIN', FIELD.w / 2, p.y + 348);
    ctx.fillStyle = '#ffcf9e'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: brake before the corners, then accelerate out — don\'t fight the drift.', FIELD.w / 2, p.y + 390);
  }
  return { draw };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0, bestLap: 0 };
  if (name === 'end') {
    st.finished = true; st.go = true; st.totalTime = 98.7; st.raceTime = 98.7;
    st.laps = [32.4, 33.1, 33.2]; st.lastLap = 33.2; st.bestLap = 32.4; st.lap = 3;
    st.car = { x: 700, y: 190, heading: 0, vx: 200, vy: 0 };
    return { screen: SCREEN_OVER, best: 98.7, bestLap: 32.4 };
  }
  // play: mid-race, lap 2, on the bottom-right corner, moving fast
  st.go = true; st.countdown = 0; st.raceTime = 62.4; st.lapStart = 31.2; st.lap = 2;
  st.lastLap = 31.2; st.bestLap = 30.8; st.progress = TRACK_LEN * 0.45; st.prevS = TRACK_LEN * 0.45;
  const a = 0.671;
  st.car = { x: 940 + Math.cos(a) * 120, y: 410 + Math.sin(a) * 120, heading: a + Math.PI / 2, vx: Math.cos(a + Math.PI / 2) * 380, vy: Math.sin(a + Math.PI / 2) * 380 };
  return { screen: SCREEN_PLAY, best: 95.3, bestLap: 30.8 };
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
function readNum(key) { try { return Number.parseFloat(window.localStorage.getItem(key) ?? '0') || 0; } catch { return 0; } }
function saveNum(key, v) { try { window.localStorage.setItem(key, String(v)); } catch {} }
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.lap, lap: world.state.lap, raceTime: world.state.raceTime, finished: world.state.finished, offTrack: world.state.offTrack, carX: world.state.car.x, carY: world.state.car.y, speed: Math.hypot(world.state.car.vx, world.state.car.vy) });
window.__world = world;
if (shot) {
  const scene = stageShot(shot, world);
  window.__screen = scene.screen;
  let painted = 0;
  (function paint() { renderer.draw(world.state, scene.screen, scene.best, scene.bestLap); if (++painted < 2) requestAnimationFrame(paint); else window.__shotReady = true; })();
} else {
  const keys = new Set();
  let screen = SCREEN_TITLE, best = readNum(BEST_KEY), bestLap = readNum(BEST_LAP_KEY), acc = 0, last = performance.now();
  window.__screen = screen;
  const announce = (m) => { status.textContent = m; };
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Sunset Racer. 3, 2, 1, go!'); }
  function endGame() {
    screen = SCREEN_OVER; window.__screen = screen; audio.play('win');
    if (best === 0 || world.state.totalTime < best) { best = world.state.totalTime; saveNum(BEST_KEY, best); }
    if (world.state.bestLap != null && (bestLap === 0 || world.state.bestLap < bestLap)) { bestLap = world.state.bestLap; saveNum(BEST_LAP_KEY, bestLap); }
    announce(`Race complete in ${world.state.totalTime.toFixed(1)} seconds.`);
  }
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    audio.unlock();
    if (e.code === 'KeyR' && screen !== SCREEN_TITLE) { startGame(); return; }
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); }
      else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; announce('Playing.'); }
      return;
    }
    if ((screen === SCREEN_TITLE || screen === SCREEN_OVER) && (e.code === 'Enter' || e.code === 'Space')) startGame();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('pointerdown', () => {
    audio.unlock();
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
    else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; }
  });
  function frame(now) {
    requestAnimationFrame(frame);
    acc += Math.min((now - last) / 1000, 0.25); last = now;
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (acc >= STEP) {
        const input = {
          up: keys.has('ArrowUp') || keys.has('KeyW'),
          down: keys.has('ArrowDown') || keys.has('KeyS'),
          left: keys.has('ArrowLeft') || keys.has('KeyA'),
          right: keys.has('ArrowRight') || keys.has('KeyD'),
        };
        const ev = world.step(STEP, screen === SCREEN_PLAY ? input : { up: false, down: false, left: false, right: false });
        if (ev & 1) audio.play('count');
        if (ev & 2) audio.play('go');
        if (ev & 4) audio.play('lap');
        if (ev & 8) endGame();
        acc -= STEP;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best, bestLap);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Sunset Racer. Press Enter or click to race.');
  requestAnimationFrame(frame);
}
