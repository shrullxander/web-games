// FORT EMBER — tower defense. Ember imps march the stone road to the
// Heartflame; build arrow, frost and cannon towers on the pads, spend gold
// from kills, upgrade towers, and hold the line. A leak costs a heart;
// the boss every 5th wave costs five. One file, no libraries, no network.
// ?seed=N fixes the waves. ?shot=start|play|boss|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const MAX_HEARTS = 20;
const BEST_KEY = 'fort-ember.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;

// The road the swarm walks, waypoint to waypoint. The heart sits at the end.
const PATH = [
  { x: -40, y: 600 }, { x: 240, y: 600 }, { x: 240, y: 140 },
  { x: 560, y: 140 }, { x: 560, y: 600 }, { x: 880, y: 600 },
  { x: 880, y: 260 }, { x: 1240, y: 260 },
];
const HEART = { x: 1212, y: 260 };
const PADS = [
  { x: 120, y: 470 }, { x: 120, y: 250 }, { x: 380, y: 300 },
  { x: 380, y: 480 }, { x: 440, y: 80 }, { x: 680, y: 300 },
  { x: 680, y: 480 }, { x: 760, y: 120 }, { x: 1000, y: 420 },
  { x: 1000, y: 140 }, { x: 1140, y: 420 }, { x: 1000, y: 620 },
];
const TOWER_TYPES = {
  arrow: { name: 'Arrow', key: '1', cost: 50, range: 135, dmg: 12, rate: 2.0, color: '#ffd23f', proj: '#ffe9a0', speed: 520 },
  frost: { name: 'Frost', key: '2', cost: 75, range: 125, dmg: 5, rate: 1.1, color: '#7df9ff', proj: '#bff6ff', speed: 420, slow: 0.5, slowTime: 1.6 },
  cannon: { name: 'Cannon', key: '3', cost: 120, range: 155, dmg: 34, rate: 0.65, color: '#ff8a3d', proj: '#ffb37a', speed: 380, splash: 65 },
};
const ENEMY_TYPES = {
  imp: { name: 'Imp', hp: 30, speed: 72, reward: 8, r: 13, color: '#ff5d3d', score: 10 },
  runner: { name: 'Runner', hp: 18, speed: 135, reward: 10, r: 11, color: '#ffe14d', score: 15 },
  golem: { name: 'Golem', hp: 170, speed: 38, reward: 22, r: 19, color: '#9aa3c7', score: 25 },
  boss: { name: 'Ember Lord', hp: 950, speed: 30, reward: 150, r: 30, color: '#b678ff', score: 200, leak: 5 },
};
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  shoot: { type: 'square', from: 880, to: 660, gain: 0.04, time: 0.07 },
  frost: { type: 'sine', from: 1200, to: 1800, gain: 0.04, time: 0.12 },
  boom: { type: 'sawtooth', from: 220, to: 60, gain: 0.09, time: 0.25 },
  kill: { type: 'triangle', from: 520, to: 1040, gain: 0.06, time: 0.12 },
  leak: { type: 'sawtooth', from: 180, to: 50, gain: 0.12, time: 0.4 },
  build: { type: 'triangle', from: 392, to: 784, gain: 0.08, time: 0.15 },
  horn: { type: 'sawtooth', from: 196, to: 392, gain: 0.09, time: 0.4 },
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
  const keys = new Set(); let actions = 0; let click = null; let mouse = { x: 0, y: 0 };
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'Enter') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
    if (e.code === 'Digit1') actions |= 8;
    if (e.code === 'Digit2') actions |= 16;
    if (e.code === 'Digit3') actions |= 32;
    if (e.code === 'KeyU') actions |= 64;
    if (e.code === 'KeyX') actions |= 128;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousedown', (e) => { click = { x: e.clientX, y: e.clientY }; actions |= 1; });
  canvas.addEventListener('mousemove', (e) => { mouse = { x: e.clientX, y: e.clientY }; });
  return {
    takeClick() { const c = click; click = null; return c; },
    mouse() { return mouse; },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
function pathPoint(d) {
  // distance d along PATH -> {x, y, angle}
  let rest = d;
  for (let i = 0; i < PATH.length - 1; i++) {
    const a = PATH[i], b = PATH[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (rest <= len) {
      const t = rest / len;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: Math.atan2(b.y - a.y, b.x - a.x) };
    }
    rest -= len;
  }
  const last = PATH[PATH.length - 1];
  return { x: last.x, y: last.y, angle: 0 };
}
function pathLength() {
  let total = 0;
  for (let i = 0; i < PATH.length - 1; i++) total += Math.hypot(PATH[i + 1].x - PATH[i].x, PATH[i + 1].y - PATH[i].y);
  return total;
}
const ROAD_LEN = pathLength();
function createWorld(random) {
  const state = {
    gold: 150, score: 0, kills: 0, leaks: 0, hearts: MAX_HEARTS,
    wave: 0, phase: 'build', // build | wave | over
    enemies: [], towers: [], shots: [], particles: [], floats: [],
    spawnQueue: [], spawnT: 0, waveT: 0, time: 0,
    selected: null, // {pad} or {tower}
    buildType: 'arrow', banner: 0, bannerText: '', flash: 0, dead: false,
    wavesCleared: 0, goldEarned: 0,
  };
  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) { const a = random() * TAU, sp = speed * (0.3 + random() * 0.9); state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.4 + random() * 0.5, max: 0.9, color, r: 1.5 + random() * 3 }); }
  }
  function floatText(x, y, text, color) { state.floats.push({ x, y, text, color, life: 1.1 }); }
  function towerAt(pad) { return state.towers.find((t) => t.pad === pad); }
  function upgradeCost(t) { return Math.round(TOWER_TYPES[t.type].cost * 0.6 * t.level); }
  function buildTower(pad, type) {
    const def = TOWER_TYPES[type];
    if (state.gold < def.cost || towerAt(pad)) return 0;
    state.gold -= def.cost;
    state.towers.push({ pad, type, level: 1, x: pad.x, y: pad.y, cool: 0, angle: -Math.PI / 2, kills: 0 });
    burst(pad.x, pad.y, def.color, 12, 180);
    return 64; // build sound bit (mapped below by caller via events)
  }
  function startWave(n) {
    state.wave = n; state.phase = 'wave'; state.waveT = 0; state.spawnT = 0;
    state.spawnQueue = [];
    const count = 6 + n * 2;
    const hpMul = 1 + 0.18 * (n - 1);
    for (let i = 0; i < count; i++) {
      const r = random();
      let kind = 'imp';
      if (n >= 3 && r < 0.22) kind = 'runner';
      else if (n >= 2 && r < 0.42) kind = 'golem';
      state.spawnQueue.push({ kind, hpMul, delay: i * (0.9 - Math.min(0.45, n * 0.03)) });
    }
    if (n % 5 === 0) state.spawnQueue.push({ kind: 'boss', hpMul: 1 + 0.25 * (n / 5 - 1), delay: count * 0.6 });
    state.banner = 2.0; state.bannerText = n % 5 === 0 ? `WAVE ${n} — THE EMBER LORD COMES` : `WAVE ${n}`;
    return 256; // horn bit
  }
  function spawnEnemy(kind, hpMul) {
    const def = ENEMY_TYPES[kind];
    state.enemies.push({
      kind, def, d: 0, hp: def.hp * hpMul, maxHp: def.hp * hpMul,
      speed: def.speed * (0.95 + random() * 0.1), slowT: 0, x: -40, y: 600, angle: 0,
    });
  }
  function leak(e) {
    const cost = e.def.leak || 1;
    state.hearts -= cost; state.leaks++; state.flash = 0.35;
    burst(HEART.x, HEART.y, '#ff3b30', 16, 240);
    if (state.hearts <= 0) { state.hearts = 0; state.dead = true; state.phase = 'over'; return 512 + 1024; }
    return 512;
  }
  function killEnemy(e, idx) {
    state.enemies.splice(idx, 1);
    state.kills++; state.gold += e.def.reward; state.goldEarned += e.def.reward;
    state.score += e.def.score * state.wave;
    floatText(e.x, e.y - 20, `+${e.def.reward}g`, '#ffd23f');
    burst(e.x, e.y, e.def.color, 14, 220);
    return 128; // kill bit
  }
  // events bitmask: 1 shoot, 2 frost, 4 boom, 8 unused, 16 unused, 32 unused,
  // 64 build, 128 kill, 256 horn, 512 leak, 1024 game over
  function step(dt, input) {
    state.time += dt;
    if (state.banner > 0) state.banner -= dt;
    if (state.flash > 0) state.flash -= dt;
    for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 140 * dt; p.life -= dt; }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const f of state.floats) { f.y -= 34 * dt; f.life -= dt; }
    state.floats = state.floats.filter((f) => f.life > 0);
    if (state.dead) return 0;
    let events = 0;
    // --- clicks: select pad / tower, build on empty pad ---
    if (input.click) {
      const c = input.click;
      const sx = (c.x - input.ox) / input.scale, sy = (c.y - input.oy) / input.scale;
      // START WAVE button
      if (state.phase === 'build' && sx > 1060 && sx < 1256 && sy > 640 && sy < 692) { events |= startWave(state.wave + 1); }
      else {
        let hit = null;
        for (const pad of PADS) if (Math.hypot(sx - pad.x, sy - pad.y) < 34) { hit = pad; break; }
        if (hit) {
          const t = towerAt(hit);
          if (t) state.selected = { tower: t };
          else { events |= buildTower(hit, state.buildType); state.selected = { pad: hit }; }
        } else {
          // click a tower directly (towers sit on pads, so this is the same hit)
          state.selected = null;
        }
      }
    }
    if (input.buildType) state.buildType = input.buildType;
    if (input.upgrade && state.selected && state.selected.tower) {
      const t = state.selected.tower;
      if (t.level < 3 && state.gold >= upgradeCost(t)) {
        state.gold -= upgradeCost(t); t.level++;
        burst(t.x, t.y, '#3dff9e', 14, 200); events |= 64;
      }
    }
    if (input.sell && state.selected && state.selected.tower) {
      const t = state.selected.tower;
      state.gold += Math.round(TOWER_TYPES[t.type].cost * 0.7 + (t.level - 1) * 20);
      state.towers.splice(state.towers.indexOf(t), 1);
      state.selected = null; events |= 64;
    }
    if (input.startWave && state.phase === 'build') events |= startWave(state.wave + 1);
    // --- spawning ---
    if (state.phase === 'wave') {
      state.waveT += dt;
      state.spawnT += dt;
      while (state.spawnQueue.length > 0 && state.spawnT >= state.spawnQueue[0].delay) {
        const s = state.spawnQueue.shift();
        spawnEnemy(s.kind, s.hpMul);
      }
      if (state.spawnQueue.length === 0 && state.enemies.length === 0) {
        // wave cleared
        state.wavesCleared++;
        const bonus = 25 + 5 * state.wave;
        state.gold += bonus; state.score += 50 * state.wave;
        state.banner = 2.0; state.bannerText = `WAVE ${state.wave} CLEARED  +${bonus}g`;
        state.phase = 'build';
        events |= 256;
      }
    }
    // --- enemies walk ---
    for (let i = state.enemies.length - 1; i >= 0; i--) {
      const e = state.enemies[i];
      if (e.slowT > 0) e.slowT -= dt;
      const sp = e.speed * (e.slowT > 0 ? 0.5 : 1);
      e.d += sp * dt;
      const p = pathPoint(e.d);
      e.x = p.x; e.y = p.y; e.angle = p.angle;
      if (e.d >= ROAD_LEN - 30) {
        state.enemies.splice(i, 1);
        events |= leak(e);
        if (state.dead) return events | 1024;
      }
    }
    // --- towers fire ---
    for (const t of state.towers) {
      t.cool -= dt;
      const def = TOWER_TYPES[t.type];
      const range = def.range * (1 + 0.1 * (t.level - 1));
      const dmg = def.dmg * (1 + 0.5 * (t.level - 1));
      // target: enemy furthest along the road within range
      let target = null;
      for (const e of state.enemies) {
        if (Math.hypot(e.x - t.x, e.y - t.y) <= range && (!target || e.d > target.d)) target = e;
      }
      if (target) t.angle = Math.atan2(target.y - t.y, target.x - t.x);
      if (target && t.cool <= 0) {
        t.cool = 1 / (def.rate * (1 + 0.15 * (t.level - 1)));
        state.shots.push({ x: t.x, y: t.y, tx: target.x, ty: target.y, target, type: t.type, dmg, def, speed: def.speed, done: false });
        events |= t.type === 'frost' ? 2 : t.type === 'cannon' ? 4 : 1;
      }
    }
    // --- projectiles ---
    for (let i = state.shots.length - 1; i >= 0; i--) {
      const s = state.shots[i];
      if (!s.target || !state.enemies.includes(s.target)) { state.shots.splice(i, 1); continue; }
      s.tx = s.target.x; s.ty = s.target.y;
      const dx = s.tx - s.x, dy = s.ty - s.y, dist = Math.hypot(dx, dy);
      const move = s.speed * dt;
      if (dist <= move + 6) {
        // hit
        const apply = (e) => {
          e.hp -= s.dmg;
          if (s.def.slow) e.slowT = s.def.slowTime;
        };
        if (s.def.splash) {
          burst(s.tx, s.ty, '#ff8a3d', 10, 200);
          for (let j = state.enemies.length - 1; j >= 0; j--) {
            const e = state.enemies[j];
            if (Math.hypot(e.x - s.tx, e.y - s.ty) <= s.def.splash) {
              apply(e);
              if (e.hp <= 0) events |= killEnemy(e, j);
            }
          }
        } else {
          apply(s.target);
          burst(s.tx, s.ty, s.def.proj, 6, 140);
          const j = state.enemies.indexOf(s.target);
          if (j >= 0 && s.target.hp <= 0) events |= killEnemy(s.target, j);
        }
        state.shots.splice(i, 1);
      } else {
        s.x += (dx / dist) * move; s.y += (dy / dist) * move;
      }
    }
    if (state.dead) events |= 1024;
    return events;
  }
  function reset() {
    state.gold = 150; state.score = 0; state.kills = 0; state.leaks = 0; state.hearts = MAX_HEARTS;
    state.wave = 0; state.phase = 'build';
    state.enemies = []; state.towers = []; state.shots = []; state.particles = []; state.floats = [];
    state.spawnQueue = []; state.spawnT = 0; state.waveT = 0; state.time = 0;
    state.selected = null; state.buildType = 'arrow'; state.banner = 0; state.bannerText = '';
    state.flash = 0; state.dead = false; state.wavesCleared = 0; state.goldEarned = 0;
  }
  return { state, reset, step, buildTower, startWave, towerAt, upgradeCost };
}
function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function draw(state, screen, best) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#0a1410'; ctx.fillRect(0, 0, cw, ch);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    // ember field background
    const bg = ctx.createLinearGradient(0, 0, 0, FIELD.h);
    bg.addColorStop(0, '#0d1f16'); bg.addColorStop(1, '#0a1410');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    ctx.fillStyle = 'rgba(255,120,40,0.05)';
    for (let i = 0; i < 24; i++) {
      const gx = (i * 173) % FIELD.w, gy = (i * 97) % FIELD.h;
      ctx.beginPath(); ctx.arc(gx, gy, 26 + (i % 3) * 14, 0, TAU); ctx.fill();
    }
    // road
    ctx.strokeStyle = '#4a4038'; ctx.lineWidth = 46; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(PATH[0].x, PATH[0].y);
    for (let i = 1; i < PATH.length; i++) ctx.lineTo(PATH[i].x, PATH[i].y);
    ctx.stroke();
    ctx.strokeStyle = '#6b5d4f'; ctx.lineWidth = 38;
    ctx.beginPath(); ctx.moveTo(PATH[0].x, PATH[0].y);
    for (let i = 1; i < PATH.length; i++) ctx.lineTo(PATH[i].x, PATH[i].y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,210,120,0.25)'; ctx.lineWidth = 2; ctx.setLineDash([10, 14]);
    ctx.beginPath(); ctx.moveTo(PATH[0].x, PATH[0].y);
    for (let i = 1; i < PATH.length; i++) ctx.lineTo(PATH[i].x, PATH[i].y);
    ctx.stroke(); ctx.setLineDash([]);
    // heartflame
    const pulse = 1 + Math.sin(state.time * 3) * 0.08;
    ctx.save(); ctx.translate(HEART.x, HEART.y); ctx.scale(pulse, pulse);
    ctx.shadowColor = '#ff5d3d'; ctx.shadowBlur = 26;
    ctx.fillStyle = '#ff7a3d';
    ctx.beginPath(); ctx.moveTo(0, -26);
    ctx.bezierCurveTo(18, -8, 24, 6, 14, 18); ctx.bezierCurveTo(6, 28, -6, 28, -14, 18);
    ctx.bezierCurveTo(-24, 6, -18, -8, 0, -26); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = '#ffd23f';
    ctx.beginPath(); ctx.moveTo(0, -10); ctx.bezierCurveTo(9, 0, 11, 8, 6, 14); ctx.bezierCurveTo(2, 18, -2, 18, -6, 14); ctx.bezierCurveTo(-11, 8, -9, 0, 0, -10); ctx.fill();
    ctx.restore();
    // build pads
    for (const pad of PADS) {
      const occupied = state.towers.find((t) => t.pad === pad);
      ctx.fillStyle = occupied ? '#2a2f28' : 'rgba(61,255,158,0.14)';
      ctx.strokeStyle = occupied ? '#3a3f38' : '#3dff9e';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(pad.x, pad.y, 26, 0, TAU); ctx.fill(); ctx.stroke();
      if (!occupied) {
        ctx.fillStyle = '#3dff9e'; ctx.font = `800 20px ${FONT}`; ctx.textAlign = 'center';
        ctx.fillText('+', pad.x, pad.y + 7);
      }
    }
    // selected tower range
    if (state.selected && state.selected.tower) {
      const t = state.selected.tower;
      const def = TOWER_TYPES[t.type];
      ctx.fillStyle = 'rgba(255,210,63,0.08)';
      ctx.strokeStyle = 'rgba(255,210,63,0.5)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(t.x, t.y, def.range * (1 + 0.1 * (t.level - 1)), 0, TAU); ctx.fill(); ctx.stroke();
    }
    // towers
    for (const t of state.towers) {
      const def = TOWER_TYPES[t.type];
      ctx.save(); ctx.translate(t.x, t.y);
      ctx.fillStyle = '#20261f'; ctx.beginPath(); ctx.arc(0, 0, 22, 0, TAU); ctx.fill();
      ctx.strokeStyle = def.color; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, 22, 0, TAU); ctx.stroke();
      ctx.rotate(t.angle);
      ctx.fillStyle = def.color;
      if (t.type === 'arrow') {
        ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-8, -7); ctx.lineTo(-8, 7); ctx.closePath(); ctx.fill();
      } else if (t.type === 'frost') {
        ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(0, -9); ctx.lineTo(-12, 0); ctx.lineTo(0, 9); ctx.closePath(); ctx.fill();
      } else {
        ctx.fillRect(-4, -8, 22, 16);
        ctx.beginPath(); ctx.arc(16, 0, 6, 0, TAU); ctx.fill();
      }
      ctx.restore();
      if (t.level > 1) {
        ctx.fillStyle = '#ffd23f'; ctx.font = `800 15px ${FONT}`; ctx.textAlign = 'center';
        ctx.fillText('★'.repeat(t.level - 1), t.x, t.y - 28);
      }
    }
    // enemies
    for (const e of state.enemies) {
      ctx.save(); ctx.translate(e.x, e.y);
      if (e.slowT > 0) { ctx.shadowColor = '#7df9ff'; ctx.shadowBlur = 14; }
      else if (e.kind === 'boss') { ctx.shadowColor = '#b678ff'; ctx.shadowBlur = 22; }
      ctx.fillStyle = e.def.color;
      if (e.kind === 'golem') { ctx.fillRect(-e.def.r, -e.def.r, e.def.r * 2, e.def.r * 2); }
      else if (e.kind === 'boss') {
        ctx.beginPath(); ctx.arc(0, 0, e.def.r, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.moveTo(-18, -22); ctx.lineTo(-8, -38); ctx.lineTo(-2, -22); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(18, -22); ctx.lineTo(8, -38); ctx.lineTo(2, -22); ctx.closePath(); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(0, 0, e.def.r, 0, TAU); ctx.fill();
        ctx.fillStyle = '#2a0d05';
        ctx.beginPath(); ctx.moveTo(-8, -8); ctx.lineTo(-4, -16); ctx.lineTo(0, -8); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(8, -8); ctx.lineTo(4, -16); ctx.lineTo(0, -8); ctx.closePath(); ctx.fill();
      }
      ctx.shadowBlur = 0;
      // eyes
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-4, -2, 2.5, 0, TAU); ctx.arc(4, -2, 2.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.arc(-3, -2, 1.2, 0, TAU); ctx.arc(5, -2, 1.2, 0, TAU); ctx.fill();
      ctx.restore();
      // hp bar
      const w = e.def.r * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - w / 2, e.y - e.def.r - 12, w, 5);
      ctx.fillStyle = e.hp / e.maxHp > 0.5 ? '#3dff9e' : e.hp / e.maxHp > 0.25 ? '#ffd23f' : '#ff3b30';
      ctx.fillRect(e.x - w / 2, e.y - e.def.r - 12, w * Math.max(0, e.hp / e.maxHp), 5);
    }
    // projectiles
    for (const s of state.shots) {
      ctx.fillStyle = s.def.proj; ctx.shadowColor = s.def.proj; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.type === 'cannon' ? 6 : 4, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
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
      ctx.fillStyle = '#ffd23f'; ctx.font = `800 42px ${FONT}`; ctx.shadowColor = '#ff7a3d'; ctx.shadowBlur = 16;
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
    ctx.fillText(`BEST ${Math.max(best, state.score)}   WAVE ${state.wave}   KILLS ${state.kills}`, 24, 70);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffd23f'; ctx.font = `800 26px ${FONT}`;
    ctx.fillText(`GOLD ${state.gold}`, FIELD.w - 24, 40);
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 24px ${FONT}`;
    ctx.fillText('♥'.repeat(Math.max(0, state.hearts)) + '♡'.repeat(Math.max(0, MAX_HEARTS - state.hearts)), FIELD.w - 24, 70);
    // build bar
    ctx.textAlign = 'left';
    const items = [['1', 'arrow'], ['2', 'frost'], ['3', 'cannon']];
    items.forEach(([key, type], i) => {
      const x = 24 + i * 210, y = FIELD.h - 64, w = 196, h = 48;
      const def = TOWER_TYPES[type];
      const active = state.buildType === type;
      ctx.fillStyle = active ? 'rgba(255,210,63,0.25)' : 'rgba(2,8,20,0.6)';
      rr(x, y, w, h, 10); ctx.fill();
      ctx.strokeStyle = active ? '#ffd23f' : '#2c3468'; ctx.lineWidth = 2; rr(x, y, w, h, 10); ctx.stroke();
      ctx.fillStyle = def.color; ctx.font = `800 18px ${FONT}`;
      ctx.fillText(`[${key}] ${def.name} ${def.cost}g`, x + 12, y + 30);
    });
    if (state.phase === 'build') {
      ctx.fillStyle = '#3dff9e'; rr(1060, 640, 196, 52, 10); ctx.fill();
      ctx.fillStyle = '#06210f'; ctx.font = `800 22px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillText(`START WAVE ${state.wave + 1}`, 1158, 674);
      ctx.textAlign = 'left'; ctx.fillStyle = '#9aa3c7'; ctx.font = `600 17px ${FONT}`;
      ctx.fillText('Click a + pad to build  •  click a tower, U upgrade, X sell', 24, FIELD.h - 84);
    } else if (state.phase === 'wave') {
      ctx.textAlign = 'right'; ctx.fillStyle = '#f2f5ff'; ctx.font = `800 20px ${FONT}`;
      ctx.fillText(`WAVE ${state.wave} — ${state.enemies.length + state.spawnQueue.length} LEFT`, FIELD.w - 24, FIELD.h - 76);
      ctx.textAlign = 'left';
    }
    if (state.selected && state.selected.tower) {
      const t = state.selected.tower;
      ctx.fillStyle = '#9aa3c7'; ctx.font = `600 17px ${FONT}`;
      ctx.fillText(`${TOWER_TYPES[t.type].name} Lv${t.level} — U upgrade (${t.level < 3 ? upgradeCostText(t) : 'MAX'})  •  X sell`, 24, FIELD.h - 110);
    }
    function upgradeCostText(t) { return `${Math.round(TOWER_TYPES[t.type].cost * 0.6 * t.level)}g`; }
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(2,8,20,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#0d1f16'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#ff7a3d'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(840, 480);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff8a3d'; ctx.font = `800 66px ${FONT}`; ctx.shadowColor = '#ff5d3d'; ctx.shadowBlur = 24;
    ctx.fillText('FORT EMBER', FIELD.w / 2, p.y + 96); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f2f5ff'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('The ember swarm marches on the Heartflame.', FIELD.w / 2, p.y + 152);
    ctx.fillText('Build towers on the pads. Spend kill-gold. Hold the line.', FIELD.w / 2, p.y + 186);
    ctx.fillStyle = '#7df9ff'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Arrow is fast  •  Frost slows  •  Cannon splashes', FIELD.w / 2, p.y + 228);
    ctx.fillStyle = '#ff5d7a'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('A leak costs a heart. The Ember Lord, every 5th wave, costs five.', FIELD.w / 2, p.y + 260);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('1 / 2 / 3 pick a tower  •  click a + pad to build', FIELD.w / 2, p.y + 306);
    ctx.fillText('Click a tower, then U to upgrade, X to sell  •  SPACE starts the wave', FIELD.w / 2, p.y + 338);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO DEFEND', FIELD.w / 2, p.y + 392);
    if (best > 0) { ctx.fillStyle = '#9aa3c7'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 428); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(720, 480); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 60px ${FONT}`; ctx.fillText('THE FLAME DIES', FIELD.w / 2, p.y + 92);
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 164);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  Waves cleared ${state.wavesCleared}  •  Kills ${state.kills}`, FIELD.w / 2, p.y + 210);
    ctx.fillText(`Gold earned ${state.goldEarned}  •  Leaks ${state.leaks}`, FIELD.w / 2, p.y + 244);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO DEFEND AGAIN', FIELD.w / 2, p.y + 312);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: frost towers make cannon shots land twice as often.', FIELD.w / 2, p.y + 354);
  }
  return { draw, fit, get scale() { return scale; }, get ox() { return ox; }, get oy() { return oy; } };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  // preset defence for the action shots (staging gold, not a real game)
  st.gold = 999;
  const preset = [['arrow', 0], ['frost', 2], ['cannon', 5], ['arrow', 6], ['frost', 9], ['cannon', 10]];
  for (const [type, padIdx] of preset) world.buildTower(PADS[padIdx], type);
  if (name === 'boss') {
    world.startWave(5);
    for (let i = 0; i < 22 / STEP; i++) world.step(STEP, { click: null, buildType: null, upgrade: false, sell: false, startWave: false, ox: 0, oy: 0, scale: 1 });
    return { screen: SCREEN_PLAY, best: st.score };
  }
  if (name === 'end') {
    world.startWave(3);
    for (let i = 0; i < 30 / STEP; i++) world.step(STEP, { click: null, buildType: null, upgrade: false, sell: false, startWave: false, ox: 0, oy: 0, scale: 1 });
    if (!st.dead) { st.hearts = 0; st.dead = true; st.phase = 'over'; st.score = 2450; st.kills = 87; st.wavesCleared = 2; }
    return { screen: SCREEN_OVER, best: st.score };
  }
  world.startWave(2);
  for (let i = 0; i < 14 / STEP; i++) world.step(STEP, { click: null, buildType: null, upgrade: false, sell: false, startWave: false, ox: 0, oy: 0, scale: 1 });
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, gold: world.state.gold, hearts: world.state.hearts, wave: world.state.wave, phase: world.state.phase, enemies: world.state.enemies.length, towers: world.state.towers.length, dead: world.state.dead });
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
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Defend the Heartflame.'); }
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
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      const click = input.takeClick();
      const stepInput = screen === SCREEN_PLAY
        ? { click, buildType: (actions & 8) ? 'arrow' : (actions & 16) ? 'frost' : (actions & 32) ? 'cannon' : null, upgrade: Boolean(actions & 64), sell: Boolean(actions & 128), startWave: Boolean(actions & 1) && !click, ox: renderer.ox, oy: renderer.oy, scale: renderer.scale }
        : { click: null, buildType: null, upgrade: false, sell: false, startWave: false, ox: 0, oy: 0, scale: 1 };
      while (acc >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        const ev = world.step(STEP, stepInput);
        if (ev & 1) audio.play('shoot');
        if (ev & 2) audio.play('frost');
        if (ev & 4) audio.play('boom');
        if (ev & 64) audio.play('build');
        if (ev & 128) audio.play('kill');
        if (ev & 256) audio.play('horn');
        if (ev & 512) audio.play('leak');
        if (world.state.dead) endGame();
        acc -= STEP;
        stepInput.click = null; stepInput.startWave = false; stepInput.upgrade = false; stepInput.sell = false; stepInput.buildType = null;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Fort Ember. Press Space or click to defend.');
  requestAnimationFrame(frame);
}
