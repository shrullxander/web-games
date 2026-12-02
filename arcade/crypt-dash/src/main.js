// CRYPT DASH — top-down dungeon crawler. You are the torchbearer, delving
// floor by floor through the crypt. Bats, skeletons and slimes hunt you in
// the dark. Swing your sword (SPACE / click) to clear the room; one of the
// guardians carries the brass key — take it, and the stair-door opens.
// Potions mend a heart. Fall, and the crypt keeps your bones. One file, no
// libraries, no network. ?seed=N fixes the room layout and spawns.
// ?shot=start|play|key|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const MAX_HEARTS = 3;
const BEST_KEY = 'crypt-dash.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const ROOM = { x: 70, y: 110, w: 1140, h: 560 };
const DOOR = { x: ROOM.x + ROOM.w - 14, y: ROOM.y + ROOM.h / 2 - 50, w: 28, h: 100 };
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  swing: { type: 'sine', from: 700, to: 180, gain: 0.08, time: 0.12 },
  hit: { type: 'square', from: 220, to: 90, gain: 0.1, time: 0.1 },
  hurt: { type: 'sawtooth', from: 320, to: 70, gain: 0.12, time: 0.3 },
  key: { type: 'sine', from: 523, to: 1046, gain: 0.09, time: 0.25 },
  potion: { type: 'sine', from: 392, to: 784, gain: 0.09, time: 0.2 },
  door: { type: 'triangle', from: 262, to: 1046, gain: 0.1, time: 0.5 },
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
  const keys = new Set(); let actions = 0; let click = null;
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'Enter') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousedown', () => { click = true; actions |= 1; });
  return {
    dx: () => (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0),
    dy: () => (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0) - (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0),
    takeClick() { const c = click; click = null; return c; },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
function createWorld(random) {
  const state = {
    floor: 1, score: 0, kills: 0, hearts: MAX_HEARTS,
    player: { x: 200, y: 400, vx: 0, vy: 0, r: 16, face: 0, swing: 0, swingCd: 0, invuln: 0 },
    enemies: [], // {kind, x, y, r, hp, speed, t, elite, vx, vy, flash}
    pillars: [], // {x, y, w, h}
    key: null, // {x, y, taken}
    potions: [], // {x, y, taken}
    doorOpen: false, floorTime: 0, totalTime: 0,
    particles: [], floats: [], time: 0, banner: 0, bannerText: '', flash: 0, dead: false,
    torch: 0,
  };
  const ENEMY_KINDS = {
    bat: { r: 13, hp: 1, speed: 155, score: 50, color: '#b678ff' },
    skeleton: { r: 15, hp: 2, speed: 92, score: 100, color: '#e8e4d8' },
    slime: { r: 17, hp: 2, speed: 58, score: 75, color: '#3dff9e' },
  };
  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) { const a = random() * TAU, sp = speed * (0.3 + random() * 0.9); state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.35 + random() * 0.4, max: 0.75, color, r: 1.5 + random() * 3 }); }
  }
  function floatText(x, y, text, color) { state.floats.push({ x, y, text, color, life: 1.1 }); }
  function randRoomPos(margin) {
    return {
      x: ROOM.x + margin + random() * (ROOM.w - margin * 2),
      y: ROOM.y + margin + random() * (ROOM.h - margin * 2),
    };
  }
  function overlapsPillar(x, y, r) {
    for (const p of state.pillars) {
      if (x + r > p.x && x - r < p.x + p.w && y + r > p.y && y - r < p.y + p.h) return true;
    }
    return false;
  }
  function genFloor() {
    state.pillars = [];
    const nPillars = 3 + Math.floor(random() * 3);
    for (let i = 0; i < nPillars; i++) {
      const p = { x: 0, y: 0, w: 64 + random() * 40, h: 64 + random() * 40 };
      let tries = 0;
      do {
        const pos = randRoomPos(120);
        p.x = pos.x - p.w / 2; p.y = pos.y - p.h / 2;
        tries++;
      } while (tries < 20 && (overlapsPillar(p.x + p.w / 2, p.y + p.h / 2, 90) || Math.hypot(p.x + p.w / 2 - 200, p.y + p.h / 2 - 400) < 160 || Math.hypot(p.x + p.w / 2 - (DOOR.x - 60), p.y + p.h / 2 - (DOOR.y + 50)) < 130));
      state.pillars.push(p);
    }
    state.enemies = [];
    const count = 4 + state.floor * 2;
    for (let i = 0; i < count; i++) {
      const roll = random();
      const kind = roll < 0.4 ? 'bat' : roll < 0.75 ? 'skeleton' : 'slime';
      const base = ENEMY_KINDS[kind];
      let pos, tries = 0;
      do { pos = randRoomPos(60); tries++; } while (tries < 30 && (Math.hypot(pos.x - 200, pos.y - 400) < 220 || overlapsPillar(pos.x, pos.y, base.r + 4)));
      state.enemies.push({ kind, x: pos.x, y: pos.y, r: base.r, hp: base.hp + (state.floor >= 4 && kind !== 'bat' ? 1 : 0), speed: base.speed + state.floor * 4, t: random() * TAU, elite: false, vx: 0, vy: 0, flash: 0 });
    }
    // one elite carries the key
    const elite = state.enemies[Math.floor(random() * state.enemies.length)];
    elite.elite = true; elite.hp += 2; elite.r += 5; elite.speed += 12;
    state.key = null; state.doorOpen = false;
    state.potions = [];
    const nPot = 1 + (random() < 0.5 ? 1 : 0);
    for (let i = 0; i < nPot; i++) {
      let pos, tries = 0;
      do { pos = randRoomPos(50); tries++; } while (tries < 20 && overlapsPillar(pos.x, pos.y, 20));
      state.potions.push({ x: pos.x, y: pos.y, taken: false });
    }
    state.floorTime = 0;
  }
  function collideRoom(e) {
    // walls
    e.x = Math.max(ROOM.x + e.r, Math.min(ROOM.x + ROOM.w - e.r, e.x));
    e.y = Math.max(ROOM.y + e.r, Math.min(ROOM.y + ROOM.h - e.r, e.y));
    // pillars: push out along the smallest overlap axis
    for (const p of state.pillars) {
      const cx = Math.max(p.x, Math.min(e.x, p.x + p.w)), cy = Math.max(p.y, Math.min(e.y, p.y + p.h));
      const dx = e.x - cx, dy = e.y - cy, d = Math.hypot(dx, dy);
      if (d < e.r) {
        if (d < 0.001) { e.y = p.y - e.r; continue; }
        e.x = cx + (dx / d) * e.r; e.y = cy + (dy / d) * e.r;
      }
    }
  }
  function swingHit() {
    const p = state.player;
    const range = 78, arc = 1.9;
    let hits = 0;
    for (const e of state.enemies) {
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d > range + e.r) continue;
      let a = Math.atan2(e.y - p.y, e.x - p.x) - p.face;
      while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU;
      if (Math.abs(a) > arc / 2) continue;
      e.hp--; e.flash = 0.15;
      e.vx = Math.cos(Math.atan2(e.y - p.y, e.x - p.x)) * 260;
      e.vy = Math.sin(Math.atan2(e.y - p.y, e.x - p.x)) * 260;
      burst(e.x, e.y, ENEMY_KINDS[e.kind].color, 6, 160);
      hits++;
      if (e.hp <= 0) {
        state.kills++;
        const gained = ENEMY_KINDS[e.kind].score * (e.elite ? 3 : 1);
        state.score += gained;
        floatText(e.x, e.y - 20, `+${gained}`, '#ffd23f');
        burst(e.x, e.y, ENEMY_KINDS[e.kind].color, 16, 260);
        if (e.elite) {
          state.key = { x: e.x, y: e.y, taken: false };
          floatText(e.x, e.y - 44, 'THE KEY!', '#ffd23f');
        }
      }
    }
    return hits;
  }
  function hurtPlayer(fromX, fromY) {
    const p = state.player;
    if (p.invuln > 0 || state.dead) return 0;
    state.hearts--; p.invuln = 1.4; state.flash = 0.3;
    const a = Math.atan2(p.y - fromY, p.x - fromX);
    p.vx = Math.cos(a) * 320; p.vy = Math.sin(a) * 320;
    burst(p.x, p.y, '#ff5d7a', 12, 220);
    if (state.hearts <= 0) { state.dead = true; return 512 + 1024; }
    return 512;
  }
  // events: 1 swing, 2 hit, 4 key, 8 potion, 16 door, 32 unused,
  // 256 unused, 512 hurt, 1024 game over
  function step(dt, input) {
    state.time += dt; state.torch += dt;
    if (state.banner > 0) state.banner -= dt;
    if (state.flash > 0) state.flash -= dt;
    for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 120 * dt; p.life -= dt; }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const f of state.floats) { f.y -= 30 * dt; f.life -= dt; }
    state.floats = state.floats.filter((f) => f.life > 0);
    if (state.dead) return 0;
    state.floorTime += dt; state.totalTime += dt;
    let events = 0;
    const p = state.player;
    if (p.swing > 0) p.swing -= dt;
    if (p.swingCd > 0) p.swingCd -= dt;
    if (p.invuln > 0) p.invuln -= dt;
    // --- move ---
    let mx = input.dx || 0, my = input.dy || 0;
    const ml = Math.hypot(mx, my);
    if (ml > 0) { mx /= ml; my /= ml; p.face = Math.atan2(my, mx); }
    const speed = 265;
    p.vx += (mx * speed - p.vx) * Math.min(1, dt * 12);
    p.vy += (my * speed - p.vy) * Math.min(1, dt * 12);
    p.x += p.vx * dt; p.y += p.vy * dt;
    collideRoom(p);
    // --- swing ---
    if (input.swing && p.swingCd <= 0) {
      p.swing = 0.22; p.swingCd = 0.38;
      events |= 1;
      if (swingHit() > 0) events |= 2;
    }
    // --- enemies ---
    for (const e of state.enemies) {
      e.t += dt;
      if (e.flash > 0) e.flash -= dt;
      const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
      let tx = dx / d, ty = dy / d;
      if (e.kind === 'bat') { const w = Math.sin(e.t * 5) * 0.7; const rx = -ty * w, ry = tx * w; tx += rx; ty += ry; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; }
      if (e.kind === 'slime') { const hop = Math.sin(e.t * 2.2) > 0 ? 1 : 0.25; tx *= hop; ty *= hop; }
      e.vx += (tx * e.speed - e.vx) * Math.min(1, dt * 4);
      e.vy += (ty * e.speed - e.vy) * Math.min(1, dt * 4);
      e.x += e.vx * dt; e.y += e.vy * dt;
      collideRoom(e);
    }
    // separation
    for (let i = 0; i < state.enemies.length; i++) {
      for (let j = i + 1; j < state.enemies.length; j++) {
        const a = state.enemies[i], b = state.enemies[j];
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r;
        if (d > 0 && d < min) { const push = (min - d) / 2, nx = dx / d, ny = dy / d; a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push; }
      }
    }
    // dead enemies out
    state.enemies = state.enemies.filter((e) => e.hp > 0);
    // --- contact damage ---
    for (const e of state.enemies) {
      if (Math.hypot(e.x - p.x, e.y - p.y) < e.r + p.r - 2) events |= hurtPlayer(e.x, e.y);
    }
    // --- key ---
    if (state.key && !state.key.taken && Math.hypot(state.key.x - p.x, state.key.y - p.y) < 30) {
      state.key.taken = true; state.doorOpen = true;
      events |= 4;
      state.banner = 2; state.bannerText = 'THE STAIR-DOOR OPENS — GO EAST!';
      floatText(p.x, p.y - 30, 'KEY!', '#ffd23f');
    }
    // --- potions ---
    for (const pot of state.potions) {
      if (!pot.taken && Math.hypot(pot.x - p.x, pot.y - p.y) < 30) {
        pot.taken = true;
        if (state.hearts < MAX_HEARTS) state.hearts++;
        events |= 8;
        floatText(pot.x, pot.y - 24, '+1 ♥', '#3dff9e');
      }
    }
    // --- door ---
    if (state.doorOpen && p.x + p.r > DOOR.x - 4 && p.y > DOOR.y && p.y < DOOR.y + DOOR.h) {
      const bonus = 200 * state.floor + Math.max(0, 120 - Math.floor(state.floorTime)) * 5;
      state.score += bonus;
      state.floor++;
      state.banner = 2; state.bannerText = `FLOOR ${state.floor} — +${bonus} BONUS`;
      events |= 16;
      p.x = 200; p.y = 400; p.vx = 0; p.vy = 0;
      genFloor();
    }
    if (state.dead) events |= 1024;
    return events;
  }
  function reset() {
    state.floor = 1; state.score = 0; state.kills = 0; state.hearts = MAX_HEARTS;
    state.player = { x: 200, y: 400, vx: 0, vy: 0, r: 16, face: 0, swing: 0, swingCd: 0, invuln: 0 };
    state.particles = []; state.floats = []; state.time = 0; state.totalTime = 0;
    state.banner = 0; state.bannerText = ''; state.flash = 0; state.dead = false;
    genFloor();
  }
  reset();
  return { state, reset, step, swingHit };
}
function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function draw(state, screen, best) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#050308'; ctx.fillRect(0, 0, cw, ch);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    // outside the room: black
    // floor
    ctx.fillStyle = '#1b1626'; ctx.fillRect(ROOM.x, ROOM.y, ROOM.w, ROOM.h);
    // flagstones
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 2;
    for (let x = ROOM.x; x <= ROOM.x + ROOM.w; x += 76) { ctx.beginPath(); ctx.moveTo(x, ROOM.y); ctx.lineTo(x, ROOM.y + ROOM.h); ctx.stroke(); }
    for (let y = ROOM.y; y <= ROOM.y + ROOM.h; y += 76) { ctx.beginPath(); ctx.moveTo(ROOM.x, y); ctx.lineTo(ROOM.x + ROOM.w, y); ctx.stroke(); }
    // scattered bones/rubble
    ctx.fillStyle = 'rgba(232,228,216,0.25)';
    for (let i = 0; i < 14; i++) {
      const bx = ROOM.x + 40 + ((i * 173) % (ROOM.w - 80)), by = ROOM.y + 30 + ((i * 97) % (ROOM.h - 60));
      ctx.fillRect(bx, by, 10, 3);
      ctx.fillRect(bx + 3, by - 3, 3, 10);
    }
    // pillars
    for (const p of state.pillars) {
      ctx.fillStyle = '#2e2740'; rr(p.x, p.y, p.w, p.h, 8); ctx.fill();
      ctx.strokeStyle = '#4a3f66'; ctx.lineWidth = 3; rr(p.x, p.y, p.w, p.h, 8); ctx.stroke();
      ctx.fillStyle = '#3d3358'; rr(p.x + 8, p.y + 8, p.w - 16, p.h - 16, 6); ctx.fill();
    }
    // walls
    ctx.fillStyle = '#2c2340'; ctx.fillRect(ROOM.x - 14, ROOM.y - 14, ROOM.w + 28, 14);
    ctx.fillRect(ROOM.x - 14, ROOM.y + ROOM.h, ROOM.w + 28, 14);
    ctx.fillRect(ROOM.x - 14, ROOM.y - 14, 14, ROOM.h + 28);
    ctx.fillRect(ROOM.x + ROOM.w, ROOM.y - 14, 14, ROOM.h + 28);
    ctx.fillStyle = '#241b33';
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(ROOM.x + 30 + i * 230, ROOM.y - 30, 26, 16); // torches above the room
      ctx.fillStyle = '#ff9d3f';
      ctx.beginPath(); ctx.arc(ROOM.x + 43 + i * 230, ROOM.y - 34, 6 + Math.sin(state.torch * 6 + i) * 1.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#241b33';
    }
    // door (east wall)
    ctx.save();
    if (state.doorOpen) { ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 24; ctx.fillStyle = '#ffd23f'; }
    else { ctx.fillStyle = '#3a2f52'; }
    rr(DOOR.x - 6, DOOR.y - 6, DOOR.w + 12, DOOR.h + 12, 8); ctx.fill();
    ctx.restore();
    ctx.fillStyle = state.doorOpen ? '#1a1206' : '#171226';
    rr(DOOR.x, DOOR.y, DOOR.w, DOOR.h, 6); ctx.fill();
    if (state.doorOpen) {
      ctx.fillStyle = '#ffd23f'; ctx.font = `800 15px ${FONT}`; ctx.textAlign = 'center';
      ctx.save(); ctx.translate(DOOR.x + DOOR.w / 2, DOOR.y + DOOR.h / 2); ctx.rotate(Math.PI / 2); ctx.fillText('EXIT ↓', 0, 5); ctx.restore();
    }
    // potions
    for (const pot of state.potions) {
      if (pot.taken) continue;
      ctx.save(); ctx.shadowColor = '#3dff9e'; ctx.shadowBlur = 12;
      ctx.fillStyle = '#ff5d7a'; ctx.beginPath(); ctx.arc(pot.x, pot.y, 9, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(pot.x - 3, pot.y - 15, 6, 6);
      ctx.restore();
    }
    // key
    if (state.key && !state.key.taken) {
      ctx.save(); ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 16;
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(state.key.x, state.key.y, 8, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(state.key.x + 8, state.key.y); ctx.lineTo(state.key.x + 18, state.key.y); ctx.moveTo(state.key.x + 14, state.key.y); ctx.lineTo(state.key.x + 14, state.key.y + 5); ctx.moveTo(state.key.x + 18, state.key.y); ctx.lineTo(state.key.x + 18, state.key.y + 5); ctx.stroke();
      ctx.restore();
    }
    // enemies
    for (const e of state.enemies) {
      ctx.save();
      ctx.translate(e.x, e.y);
      if (e.elite) { ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 18; }
      if (e.flash > 0) ctx.globalAlpha = 0.6;
      if (e.kind === 'bat') {
        ctx.fillStyle = '#b678ff';
        const flap = Math.sin(e.t * 14) * 0.5;
        ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-20, -10 - flap * 8); ctx.lineTo(-10, 4); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(20, -10 - flap * 8); ctx.lineTo(10, 4); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(0, 0, e.r - 3, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ff5d7a'; ctx.beginPath(); ctx.arc(-4, -2, 2, 0, TAU); ctx.arc(4, -2, 2, 0, TAU); ctx.fill();
      } else if (e.kind === 'skeleton') {
        ctx.fillStyle = '#e8e4d8';
        ctx.beginPath(); ctx.arc(0, -4, 9, 0, TAU); ctx.fill();
        rr(-7, 4, 14, 12, 4); ctx.fill();
        ctx.fillStyle = '#171226'; ctx.beginPath(); ctx.arc(-3.5, -5, 2, 0, TAU); ctx.arc(3.5, -5, 2, 0, TAU); ctx.fill();
        ctx.fillStyle = '#e8e4d8'; ctx.fillRect(-8, 6, 3, 10); ctx.fillRect(5, 6, 3, 10);
      } else {
        ctx.fillStyle = '#3dff9e';
        ctx.beginPath(); ctx.arc(0, 2, e.r, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(0, 2, e.r, Math.PI, TAU); ctx.fill();
        ctx.fillStyle = '#0d3a20'; ctx.beginPath(); ctx.arc(-6, -2, 2.5, 0, TAU); ctx.arc(6, -2, 2.5, 0, TAU); ctx.fill();
      }
      ctx.restore();
      // hp pips for tough enemies
      if (e.hp > 1 || e.elite) {
        ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(e.x - 14, e.y - e.r - 12, 28, 5);
        ctx.fillStyle = e.elite ? '#ffd23f' : '#ff5d7a';
        ctx.fillRect(e.x - 14, e.y - e.r - 12, 28 * (e.hp / (e.elite ? 4 : 3)), 5);
      }
      if (e.elite) { ctx.fillStyle = '#ffd23f'; ctx.font = `800 11px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('KEY-BEARER', e.x, e.y - e.r - 18); }
    }
    // player (torchbearer)
    const p = state.player;
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.invuln > 0 && Math.floor(state.time * 12) % 2 === 0) ctx.globalAlpha = 0.35;
    // torch glow
    const glow = ctx.createRadialGradient(0, 0, 10, 0, 0, 150);
    glow.addColorStop(0, 'rgba(255,157,63,0.28)'); glow.addColorStop(1, 'rgba(255,157,63,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, 150, 0, TAU); ctx.fill();
    // sword swing arc
    if (p.swing > 0) {
      ctx.save(); ctx.rotate(p.face);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, 0, 62, -0.9, 0.9); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,210,63,0.8)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 52, -0.9, 0.9); ctx.stroke();
      ctx.restore();
    }
    // body
    ctx.fillStyle = '#3d6bff'; ctx.beginPath(); ctx.arc(0, 0, p.r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd9a0'; ctx.beginPath(); ctx.arc(0, -2, 8, 0, TAU); ctx.fill();
    // sword in facing direction
    ctx.save(); ctx.rotate(p.face);
    ctx.fillStyle = '#c9d2e0'; ctx.fillRect(10, -2, 26, 4);
    ctx.fillStyle = '#8a6a3d'; ctx.fillRect(6, -4, 5, 8);
    // torch in the other hand
    ctx.fillStyle = '#8a6a3d'; ctx.fillRect(-14, -2, 10, 4);
    ctx.fillStyle = '#ff9d3f'; ctx.beginPath(); ctx.arc(-16, -2, 4 + Math.sin(state.torch * 9) * 1, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.restore();
    // particles + floats
    for (const pt of state.particles) { ctx.globalAlpha = Math.max(0, pt.life / pt.max); ctx.fillStyle = pt.color; ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    for (const f of state.floats) { ctx.globalAlpha = Math.min(1, f.life); ctx.fillStyle = f.color; ctx.font = `800 18px ${FONT}`; ctx.fillText(f.text, f.x, f.y); }
    ctx.globalAlpha = 1;
    // darkness vignette (torchlight): dim everything far from the player
    ctx.save();
    const vg = ctx.createRadialGradient(p.x, p.y, 120, p.x, p.y, 420);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vg; ctx.fillRect(ROOM.x, ROOM.y, ROOM.w, ROOM.h);
    ctx.restore();
    drawHud(state, best);
    if (state.banner > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.banner);
      ctx.fillStyle = '#ffd23f'; ctx.font = `800 34px ${FONT}`; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 12;
      ctx.fillText(state.bannerText, FIELD.w / 2, 90); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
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
    ctx.fillText(`BEST ${Math.max(best, state.score)}   FLOOR ${state.floor}   KILLS ${state.kills}   FOES LEFT ${state.enemies.length}`, 24, 70);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ff5d7a'; ctx.font = `800 26px ${FONT}`;
    ctx.fillText('♥'.repeat(Math.max(0, state.hearts)) + '♡'.repeat(Math.max(0, MAX_HEARTS - state.hearts)), FIELD.w - 24, 42);
    ctx.fillStyle = state.doorOpen ? '#ffd23f' : '#9aa3c7'; ctx.font = `800 20px ${FONT}`;
    ctx.fillText(state.doorOpen ? 'KEY ✓  —  DOOR OPEN, GO EAST!' : state.key ? 'KEY ON THE FLOOR — GRAB IT!' : 'SLAY THE KEY-BEARER', FIELD.w - 24, 70);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 17px ${FONT}`; ctx.textAlign = 'left';
    ctx.fillText('WASD / arrows move, SPACE / click swing, P pause', 24, FIELD.h - 12);
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(2,8,20,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#160d26'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#b678ff'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(840, 480);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#b678ff'; ctx.font = `800 64px ${FONT}`; ctx.shadowColor = '#8a5cff'; ctx.shadowBlur = 24;
    ctx.fillText('CRYPT DASH', FIELD.w / 2, p.y + 96); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f2f5ff'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('Delve the crypt, floor by floor, sword in hand.', FIELD.w / 2, p.y + 152);
    ctx.fillText('Bats, skeletons and slimes hunt you in the dark.', FIELD.w / 2, p.y + 186);
    ctx.fillStyle = '#ffd23f'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('One guardian carries the brass key — slay it, take the key,', FIELD.w / 2, p.y + 228);
    ctx.fillText('and the stair-door opens to the next floor.', FIELD.w / 2, p.y + 260);
    ctx.fillStyle = '#3dff9e'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Red potions mend a heart. Faster floors pay a bigger bonus.', FIELD.w / 2, p.y + 302);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('WASD / arrows move  •  SPACE or click swings your sword', FIELD.w / 2, p.y + 344);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO DELVE', FIELD.w / 2, p.y + 398);
    if (best > 0) { ctx.fillStyle = '#9aa3c7'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 434); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(720, 480); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 58px ${FONT}`; ctx.fillText('THE CRYPT KEEPS YOU', FIELD.w / 2, p.y + 92);
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 164);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  Kills ${state.kills}  •  Reached floor ${state.floor}`, FIELD.w / 2, p.y + 210);
    ctx.fillText(`Survived ${Math.floor(state.totalTime)}s in the dark`, FIELD.w / 2, p.y + 244);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO DELVE AGAIN', FIELD.w / 2, p.y + 312);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: let them come to you — swing as they close in.', FIELD.w / 2, p.y + 354);
  }
  return { draw, fit };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
// Simple autopilot for staged shots: chase the nearest foe and swing in
// range; grab the key; walk through the open door.
function autoInput(world) {
  const st = world.state, p = st.player;
  let tx = p.x, ty = p.y;
  if (st.doorOpen) { tx = DOOR.x - 20; ty = DOOR.y + 50; }
  else if (st.key && !st.key.taken) { tx = st.key.x; ty = st.key.y; }
  else if (st.enemies.length) {
    let best = null, bd = Infinity;
    for (const e of st.enemies) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; best = e; } }
    if (best) { tx = best.x; ty = best.y; if (bd < 60) return { dx: 0, dy: 0, swing: true }; }
  }
  const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy) || 1;
  return { dx: d > 12 ? dx / d : 0, dy: d > 12 ? dy / d : 0, swing: false };
}
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  if (name === 'key') {
    // fight until the key-bearer falls and the key is picked up
    for (let i = 0; i < 60 / STEP; i++) {
      const inp = autoInput(world);
      world.step(STEP, inp);
      if (st.doorOpen) break;
      if (st.dead) break;
    }
    if (!st.doorOpen) {
      // fallback: stage it directly — key taken, door open, player mid-room
      st.enemies = st.enemies.filter((e) => !e.elite);
      st.key = { x: st.player.x, y: st.player.y, taken: true };
      st.doorOpen = true; st.score = 650; st.kills = 4;
      st.banner = 2; st.bannerText = 'THE STAIR-DOOR OPENS — GO EAST!';
    }
    return { screen: SCREEN_PLAY, best: st.score };
  }
  if (name === 'end') {
    // stand still and let the crypt take the torchbearer
    for (let i = 0; i < 60 / STEP; i++) {
      world.step(STEP, { dx: 0, dy: 0, swing: false });
      if (st.dead) break;
    }
    if (!st.dead) { st.hearts = 0; st.dead = true; st.score = 420; st.kills = 3; }
    return { screen: SCREEN_OVER, best: st.score };
  }
  for (let i = 0; i < 14 / STEP; i++) {
    const inp = autoInput(world);
    world.step(STEP, inp);
    if (st.dead) break;
  }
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, kills: world.state.kills, floor: world.state.floor, hearts: world.state.hearts, foes: world.state.enemies.length, doorOpen: world.state.doorOpen, dead: world.state.dead });
window.__world = world;
if (shot) {
  const scene = stageShot(shot, world);
  world.state.flash = 0;
  window.__screen = scene.screen;
  let painted = 0;
  (function paint() { renderer.draw(world.state, scene.screen, scene.best); if (++painted < 2) requestAnimationFrame(paint); else window.__shotReady = true; })();
} else {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE, best = readBest(), acc = 0, last = performance.now();
  window.__screen = screen;
  const announce = (m) => { status.textContent = m; };
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Slay the key-bearer.'); }
  function endGame() { screen = SCREEN_OVER; window.__screen = screen; audio.play('over'); if (world.state.score > best) { best = world.state.score; saveBest(best); } announce(`Game over. Score ${world.state.score}. Best ${best}.`); }
  function frame(now) {
    requestAnimationFrame(frame);
    acc += Math.min((now - last) / 1000, 0.25); last = now;
    let actions = input.takeActions();
    if (actions & 1) audio.unlock();
    if ((actions & 1) && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if ((actions & 2) && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); }
    else if ((actions & 2) && screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; announce('Playing.'); }
    else if ((actions & 4) && (screen === SCREEN_PLAY || screen === SCREEN_OVER)) startGame();
    if (screen === SCREEN_PLAY) {
      const click = input.takeClick();
      while (acc >= STEP && screen === SCREEN_PLAY) {
        const ev = world.step(STEP, {
          dx: input.dx(), dy: input.dy(),
          swing: Boolean(actions & 1) || !!click,
        });
        if (ev & 1) audio.play('swing');
        if (ev & 2) audio.play('hit');
        if (ev & 4) audio.play('key');
        if (ev & 8) audio.play('potion');
        if (ev & 16) audio.play('door');
        if (ev & 512) audio.play('hurt');
        if (world.state.dead) endGame();
        acc -= STEP;
        actions &= ~1;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Crypt Dash. Press Space or click to delve.');
  requestAnimationFrame(frame);
}
