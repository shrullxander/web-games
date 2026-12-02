// ORB ALCHEMY — bubble-shooter match-3. Orbs hang from the ceiling of the
// old laboratory. Aim the brass mortar, fire an orb, and match three or
// more of a colour to transmute them into points. Orbs cut off from the
// ceiling fall into the cauldron for bonus points. Every 5 shots the
// ceiling sinks a row — if the orbs reach the cauldron line a flask
// shatters; lose all three flasks and the experiment is over. One file,
// no libraries, no network. ?seed=N fixes the board.
// ?shot=start|play|cascade|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const MAX_FLASKS = 3;
const BEST_KEY = 'orb-alchemy.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const COLS = 16, R = 21, DX = 44, DY = 38, X0 = 288, Y0 = 108;
const DANGER_Y = 622;
const CANNON = { x: 640, y: 672 };
const COLORS = ['#ff5d7a', '#ffd23f', '#3dff9e', '#7df9ff', '#b678ff'];
const COLOR_NAMES = ['ruby', 'amber', 'emerald', 'aqua', 'violet'];
const SHOTS_PER_PUSH = 5;
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  shoot: { type: 'square', from: 700, to: 300, gain: 0.05, time: 0.09 },
  pop: { type: 'sine', from: 880, to: 1760, gain: 0.07, time: 0.12 },
  cascade: { type: 'triangle', from: 523, to: 1568, gain: 0.09, time: 0.35 },
  shatter: { type: 'sawtooth', from: 320, to: 60, gain: 0.12, time: 0.4 },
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
  const keys = new Set(); let actions = 0; let mouse = null, click = null;
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'Enter') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
    if (e.code === 'KeyX') actions |= 8;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousedown', (e) => { click = { x: e.clientX, y: e.clientY }; actions |= 1; });
  canvas.addEventListener('mousemove', (e) => { mouse = { x: e.clientX, y: e.clientY }; });
  return {
    left: () => keys.has('ArrowLeft') || keys.has('KeyA'),
    right: () => keys.has('ArrowRight') || keys.has('KeyD'),
    takeMouse() { const m = mouse; mouse = null; return m; },
    takeClick() { const c = click; click = null; return c; },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
function cellCenter(r, c) { return { x: X0 + c * DX + (r % 2) * (DX / 2), y: Y0 + r * DY }; }
function neighbors(r, c) {
  const even = r % 2 === 0;
  const d = even ? [[-1, -1], [0, -1], [-1, 0], [1, 0], [-1, 1], [0, 1]] : [[0, -1], [1, -1], [-1, 0], [1, 0], [0, 1], [1, 1]];
  return d.map(([dr, dc]) => [r + dr, c + dc]).filter(([rr, cc]) => rr >= 0 && cc >= 0 && cc < COLS);
}
function createWorld(random) {
  const state = {
    rows: [], // rows[r][c] = color index or null
    flying: null, // {x, y, vx, vy, color}
    falling: [], // {x, y, vy, color, r}
    angle: -Math.PI / 2, current: 0, next: 1,
    score: 0, popped: 0, cascades: 0, shots: 0, wave: 1,
    flasks: MAX_FLASKS, combo: 0, bestCombo: 0,
    particles: [], floats: [], time: 0,
    banner: 0, bannerText: '', flash: 0, dead: false,
  };
  function colorsInPlay() { return state.wave >= 3 ? 5 : state.wave >= 2 ? 4 : 3; }
  function randomColor() { return Math.floor(random() * colorsInPlay()); }
  function genBoard() {
    state.rows = [];
    for (let r = 0; r < 5; r++) {
      const row = [];
      for (let c = 0; c < COLS; c++) {
        if (r % 2 === 1 && c === COLS - 1) { row.push(null); continue; }
        // avoid starting with a ready-made triple
        let col = randomColor();
        let guard = 0;
        while (guard++ < 8 && c >= 2 && row[c - 1] === col && row[c - 2] === col) col = randomColor();
        row.push(col);
      }
      state.rows.push(row);
    }
  }
  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) { const a = random() * TAU, sp = speed * (0.3 + random() * 0.9); state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.4 + random() * 0.5, max: 0.9, color, r: 1.5 + random() * 3 }); }
  }
  function floatText(x, y, text, color) { state.floats.push({ x, y, text, color, life: 1.1 }); }
  function flood(r, c, color, seen) {
    const key = `${r},${c}`;
    if (seen.has(key)) return [];
    const cell = state.rows[r] && state.rows[r][c];
    if (cell === null || cell === undefined || cell !== color) return [];
    seen.add(key);
    let out = [[r, c]];
    for (const [nr, nc] of neighbors(r, c)) out = out.concat(flood(nr, nc, color, seen));
    return out;
  }
  function connectedToTop() {
    const seen = new Set();
    const queue = [];
    for (let c = 0; c < COLS; c++) if (state.rows[0] && state.rows[0][c] !== null) queue.push([0, c]);
    while (queue.length) {
      const [r, c] = queue.pop();
      const key = `${r},${c}`;
      if (seen.has(key)) continue;
      if (!state.rows[r] || state.rows[r][c] === null || state.rows[r][c] === undefined) continue;
      seen.add(key);
      for (const [nr, nc] of neighbors(r, c)) queue.push([nr, nc]);
    }
    return seen;
  }
  function snapCell(x, y) {
    // nearest empty cell to the impact point (must be on the board)
    let best = null, bd = Infinity;
    for (let r = 0; r < state.rows.length; r++) {
      for (let c = 0; c < COLS; c++) {
        if (state.rows[r][c] !== null && state.rows[r][c] !== undefined) continue;
        const p = cellCenter(r, c);
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bd) { bd = d; best = { r, c, p }; }
      }
    }
    return best;
  }
  function settleFlying() {
    const f = state.flying;
    state.flying = null;
    const cell = snapCell(f.x, f.y);
    if (!cell) return 0; // board full (should not happen: breach handles it)
    if (!state.rows[cell.r]) state.rows[cell.r] = new Array(COLS).fill(null);
    state.rows[cell.r][cell.c] = f.color;
    let events = 0;
    // match?
    const group = flood(cell.r, cell.c, f.color, new Set());
    if (group.length >= 3) {
      state.combo++;
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      const gained = group.length * 10 * state.combo;
      state.score += gained; state.popped += group.length;
      for (const [r, c] of group) {
        const p = cellCenter(r, c);
        burst(p.x, p.y, COLORS[state.rows[r][c]], 8, 200);
        state.rows[r][c] = null;
      }
      floatText(cell.p.x, cell.p.y - 24, `+${gained}`, '#ffd23f');
      events |= 2;
      // floating clusters fall
      const held = connectedToTop();
      let fell = 0;
      for (let r = 0; r < state.rows.length; r++) {
        for (let c = 0; c < COLS; c++) {
          if (state.rows[r][c] !== null && state.rows[r][c] !== undefined && !held.has(`${r},${c}`)) {
            const p = cellCenter(r, c);
            state.falling.push({ x: p.x, y: p.y, vy: 40, color: state.rows[r][c] });
            state.rows[r][c] = null;
            fell++;
          }
        }
      }
      if (fell > 0) {
        state.cascades++;
        const bonus = fell * 20 * state.combo;
        state.score += bonus; state.popped += fell;
        floatText(CANNON.x, CANNON.y - 90, `CASCADE +${bonus}`, '#7df9ff');
        events |= 4;
      }
    } else {
      state.combo = 0;
    }
    return events;
  }
  function pushCeiling() {
    state.wave++;
    const row = [];
    for (let c = 0; c < COLS; c++) row.push(randomColor());
    state.rows.unshift(row);
    state.banner = 1.6; state.bannerText = `THE CEILING SINKS — WAVE ${state.wave}`;
    // breach?
    for (let r = 0; r < state.rows.length; r++) {
      for (let c = 0; c < COLS; c++) {
        if (state.rows[r][c] !== null && state.rows[r][c] !== undefined && cellCenter(r, c).y > DANGER_Y) {
          return breach();
        }
      }
    }
    return 0;
  }
  function breach() {
    state.flasks--; state.flash = 0.35; state.combo = 0;
    state.banner = 1.8; state.bannerText = state.flasks > 0 ? 'A FLASK SHATTERS! THE BOARD CLEARS' : '';
    // clear the bottom two rows as the save
    state.rows.splice(-2, 2);
    burst(CANNON.x, DANGER_Y, '#ff5d7a', 20, 260);
    if (state.flasks <= 0) { state.dead = true; return 512 + 1024; }
    return 512;
  }
  function shoot() {
    if (state.flying || state.dead) return 0;
    const speed = 720;
    state.flying = { x: CANNON.x, y: CANNON.y - 30, vx: Math.cos(state.angle) * speed, vy: Math.sin(state.angle) * speed, color: state.current };
    state.current = state.next;
    state.next = randomColor();
    state.shots++;
    return 1;
  }
  // events: 1 shoot, 2 pop, 4 cascade, 8 unused, 16 unused, 32 unused,
  // 256 unused, 512 shatter, 1024 game over
  function step(dt, input) {
    state.time += dt;
    if (state.banner > 0) state.banner -= dt;
    if (state.flash > 0) state.flash -= dt;
    for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; p.life -= dt; }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const f of state.floats) { f.y -= 30 * dt; f.life -= dt; }
    state.floats = state.floats.filter((f) => f.life > 0);
    for (let i = state.falling.length - 1; i >= 0; i--) {
      const b = state.falling[i];
      b.vy += 500 * dt; b.y += b.vy * dt;
      if (b.y > FIELD.h + 30) state.falling.splice(i, 1);
    }
    if (state.dead) return 0;
    let events = 0;
    // --- aim ---
    const aimSpeed = 2.4;
    if (input.left) state.angle -= aimSpeed * dt;
    if (input.right) state.angle += aimSpeed * dt;
    if (input.mouseX != null && input.mouseY != null) {
      const a = Math.atan2(input.mouseY - CANNON.y, input.mouseX - CANNON.x);
      if (a < -0.12 && a > -Math.PI + 0.12) state.angle = a;
    }
    state.angle = Math.max(-Math.PI + 0.15, Math.min(-0.15, state.angle));
    if (input.swap) { const t = state.current; state.current = state.next; state.next = t; }
    if (input.shoot) events |= shoot();
    // --- flying orb ---
    if (state.flying) {
      const f = state.flying;
      f.x += f.vx * dt; f.y += f.vy * dt;
      if (f.x < X0 - R) { f.x = X0 - R; f.vx = Math.abs(f.vx); }
      if (f.x > X0 + COLS * DX - R) { f.x = X0 + COLS * DX - R; f.vx = -Math.abs(f.vx); }
      let hit = false;
      if (f.y <= Y0 + R * 0.5) hit = true;
      if (!hit) {
        for (let r = 0; r < state.rows.length && !hit; r++) {
          for (let c = 0; c < COLS; c++) {
            if (state.rows[r][c] === null || state.rows[r][c] === undefined) continue;
            const p = cellCenter(r, c);
            if (Math.hypot(p.x - f.x, p.y - f.y) < R * 2 - 4) { hit = true; break; }
          }
        }
      }
      if (hit) {
        events |= settleFlying();
        if (!state.dead && state.shots % SHOTS_PER_PUSH === 0) events |= pushCeiling();
      }
    }
    if (state.dead) events |= 1024;
    return events;
  }
  function reset() {
    genBoard();
    state.flying = null; state.falling = [];
    state.angle = -Math.PI / 2;
    state.current = randomColor(); state.next = randomColor();
    state.score = 0; state.popped = 0; state.cascades = 0; state.shots = 0; state.wave = 1;
    state.flasks = MAX_FLASKS; state.combo = 0; state.bestCombo = 0;
    state.particles = []; state.floats = []; state.time = 0;
    state.banner = 0; state.bannerText = ''; state.flash = 0; state.dead = false;
  }
  reset();
  return { state, reset, step, shoot };
}
function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function drawOrb(x, y, colorIdx, t) {
    const color = COLORS[colorIdx];
    ctx.save();
    ctx.shadowColor = color; ctx.shadowBlur = 12;
    const g = ctx.createRadialGradient(x - 6, y - 8, 2, x, y, R);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, color); g.addColorStop(1, '#1a0b2e');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.ellipse(x - 7, y - 9, 5, 3.5, -0.6, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function draw(state, screen, best) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#0d0716'; ctx.fillRect(0, 0, cw, ch);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    // lab backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, FIELD.h);
    bg.addColorStop(0, '#1d1030'); bg.addColorStop(1, '#0d0716');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    // shelves with flasks on the sides
    for (const sx of [30, 1180]) {
      ctx.fillStyle = '#241a33';
      ctx.fillRect(sx, 150, 70, 300);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = COLORS[i + 1];
        ctx.beginPath(); ctx.arc(sx + 35, 190 + i * 90, 12, 0, TAU); ctx.fill();
        ctx.fillRect(sx + 31, 172 + i * 90, 8, 8);
      }
    }
    // ceiling bar
    ctx.fillStyle = '#2c2140'; ctx.fillRect(X0 - 40, Y0 - R - 26, COLS * DX + 80, 22);
    ctx.fillStyle = '#3d2c58';
    for (let x = X0 - 40; x < X0 + COLS * DX + 40; x += 28) ctx.fillRect(x, Y0 - R - 26, 14, 22);
    // danger line
    ctx.strokeStyle = 'rgba(255,93,122,0.6)'; ctx.lineWidth = 3; ctx.setLineDash([12, 10]);
    ctx.beginPath(); ctx.moveTo(X0 - 50, DANGER_Y); ctx.lineTo(X0 + COLS * DX + 50, DANGER_Y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,93,122,0.8)'; ctx.font = `600 15px ${FONT}`; ctx.textAlign = 'left';
    ctx.fillText('CAULDRON LINE', X0 - 50, DANGER_Y + 22);
    // aim guide (dotted line from the cannon)
    if (screen === 'play') {
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.setLineDash([4, 10]);
      ctx.beginPath(); ctx.moveTo(CANNON.x, CANNON.y - 30);
      let gx = CANNON.x, gy = CANNON.y - 30, vx = Math.cos(state.angle), vy = Math.sin(state.angle);
      for (let i = 0; i < 14; i++) {
        gx += vx * 36; gy += vy * 36;
        if (gx < X0 - R || gx > X0 + COLS * DX - R) vx = -vx;
        if (gy < Y0) break;
        ctx.lineTo(gx, gy);
      }
      ctx.stroke(); ctx.setLineDash([]);
    }
    // board orbs
    for (let r = 0; r < state.rows.length; r++) {
      for (let c = 0; c < COLS; c++) {
        const col = state.rows[r][c];
        if (col === null || col === undefined) continue;
        const p = cellCenter(r, c);
        drawOrb(p.x, p.y, col, state.time);
      }
    }
    // falling orbs
    for (const b of state.falling) drawOrb(b.x, b.y, b.color, state.time);
    // flying orb
    if (state.flying) drawOrb(state.flying.x, state.flying.y, state.flying.color, state.time);
    // cauldron
    ctx.save();
    ctx.fillStyle = '#1c1426';
    ctx.beginPath(); ctx.ellipse(CANNON.x, 700, 150, 26, 0, Math.PI, 0); ctx.fill();
    const brew = ctx.createRadialGradient(CANNON.x, 690, 4, CANNON.x, 690, 130);
    brew.addColorStop(0, '#7dffb0'); brew.addColorStop(0.6, '#2fae62'); brew.addColorStop(1, '#0d3a20');
    ctx.fillStyle = brew;
    ctx.beginPath(); ctx.ellipse(CANNON.x, 694, 138, 18, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(125,255,176,0.7)';
    for (let i = 0; i < 3; i++) {
      const bx = CANNON.x - 60 + i * 60 + Math.sin(state.time * 2 + i * 2) * 8;
      ctx.beginPath(); ctx.arc(bx, 686 - (i % 2) * 6, 5, 0, TAU); ctx.fill();
    }
    ctx.restore();
    // cannon (brass mortar)
    ctx.save(); ctx.translate(CANNON.x, CANNON.y); ctx.rotate(state.angle + Math.PI / 2);
    ctx.fillStyle = '#8a6a3d'; rr(-16, -46, 32, 52, 8); ctx.fill();
    ctx.fillStyle = '#c9a45c'; rr(-20, -52, 40, 16, 8); ctx.fill();
    ctx.restore();
    // loaded orb + next orb
    drawOrb(CANNON.x, CANNON.y - 30, state.current, state.time);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 13px ${FONT}`; ctx.textAlign = 'left';
    ctx.fillText('NEXT', CANNON.x + 40, CANNON.y - 8);
    drawOrb(CANNON.x + 104, CANNON.y - 14, state.next, state.time);
    // particles + floats
    for (const p of state.particles) { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    for (const f of state.floats) { ctx.globalAlpha = Math.min(1, f.life); ctx.fillStyle = f.color; ctx.font = `800 18px ${FONT}`; ctx.fillText(f.text, f.x, f.y); }
    ctx.globalAlpha = 1;
    drawHud(state, best);
    if (state.banner > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.banner);
      ctx.fillStyle = '#ffd23f'; ctx.font = `800 38px ${FONT}`; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 14;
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
    ctx.fillText(`BEST ${Math.max(best, state.score)}   WAVE ${state.wave}   POPPED ${state.popped}   BEST COMBO x${state.bestCombo}`, 24, 70);
    ctx.textAlign = 'right'; ctx.fillStyle = '#f2f5ff'; ctx.font = `800 24px ${FONT}`;
    const toPush = SHOTS_PER_PUSH - (state.shots % SHOTS_PER_PUSH);
    ctx.fillText(`CEILING SINKS IN ${toPush} SHOT${toPush === 1 ? '' : 'S'}`, FIELD.w - 24, 40);
    // flasks
    ctx.font = `800 24px ${FONT}`;
    ctx.fillStyle = '#7df9ff';
    ctx.fillText('⚗'.repeat(Math.max(0, state.flasks)) + '·'.repeat(Math.max(0, MAX_FLASKS - state.flasks)), FIELD.w - 24, 70);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 17px ${FONT}`; ctx.textAlign = 'left';
    ctx.fillText('Mouse aim, click / SPACE shoot, X swap, P pause', 24, FIELD.h - 20);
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
    ctx.fillText('ORB ALCHEMY', FIELD.w / 2, p.y + 96); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f2f5ff'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('Transmute the orbs before the ceiling crushes the lab.', FIELD.w / 2, p.y + 152);
    ctx.fillText('Match three or more of a colour to pop them.', FIELD.w / 2, p.y + 186);
    ctx.fillStyle = '#7df9ff'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Orbs cut off from the ceiling fall into the cauldron for bonus points.', FIELD.w / 2, p.y + 228);
    ctx.fillStyle = '#ff5d7a'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Every 5 shots the ceiling sinks. A breach shatters a flask — lose all three.', FIELD.w / 2, p.y + 260);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Mouse aims, click or SPACE fires  •  X swaps with the next orb', FIELD.w / 2, p.y + 306);
    ctx.fillText('Bigger matches and cascades build the combo multiplier.', FIELD.w / 2, p.y + 338);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO BREW', FIELD.w / 2, p.y + 392);
    if (best > 0) { ctx.fillStyle = '#9aa3c7'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 428); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(720, 480); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 58px ${FONT}`; ctx.fillText('THE LAB FLOODS', FIELD.w / 2, p.y + 92);
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 164);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  Popped ${state.popped}  •  Cascades ${state.cascades}`, FIELD.w / 2, p.y + 210);
    ctx.fillText(`Best combo x${state.bestCombo}  •  Reached wave ${state.wave}`, FIELD.w / 2, p.y + 244);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO BREW AGAIN', FIELD.w / 2, p.y + 312);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: a shot that cuts a cluster loose is worth more than a match.', FIELD.w / 2, p.y + 354);
  }
  return { draw, fit, get scale() { return scale; }, get ox() { return ox; }, get oy() { return oy; } };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
function aimAt(world, tx, ty) {
  const st = world.state;
  st.angle = Math.atan2(ty - (CANNON.y - 30), tx - CANNON.x);
  st.angle = Math.max(-Math.PI + 0.15, Math.min(-0.15, st.angle));
}
function autoShot(world) {
  // aim at an empty cell touching at least two orbs of the loaded colour,
  // so the shot lands as a match; else fire straight up.
  const st = world.state;
  let target = null;
  for (let r = 0; r < st.rows.length && !target; r++) {
    for (let c = 0; c < COLS; c++) {
      if (st.rows[r][c] !== null && st.rows[r][c] !== undefined) continue;
      let same = 0;
      for (const [nr, nc] of neighbors(r, c)) {
        if (st.rows[nr] && st.rows[nr][nc] === st.current) same++;
      }
      if (same >= 2) { target = { r, c }; break; }
    }
  }
  if (target) {
    const p = cellCenter(target.r, target.c);
    aimAt(world, p.x, p.y + 24);
  } else {
    st.angle = -Math.PI / 2;
  }
  world.shoot();
}
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  if (name === 'cascade') {
    // stage the moment after a match cut a pocket loose: ceiling orbs above,
    // a cluster of reds tumbling into the cauldron, banner up.
    for (let r = 0; r < st.rows.length; r++) for (let c = 0; c < COLS; c++) st.rows[r][c] = null;
    st.rows[0][7] = 1; st.rows[0][8] = 1; st.rows[0][9] = 1;
    st.rows[1][7] = 2; st.rows[1][8] = 2;
    st.rows[2][5] = 3; st.rows[2][6] = 3;
    const falling = [[640, 220], [618, 258], [662, 258], [640, 296], [596, 296], [684, 296], [640, 334]];
    for (const [x, y] of falling) st.falling.push({ x, y, vy: 60, color: 0 });
    st.score = 850; st.popped = 42; st.combo = 3; st.bestCombo = 3; st.cascades = 1;
    st.banner = 2.0; st.bannerText = 'CASCADE +420';
    for (let i = 0; i < 0.5 / STEP; i++) world.step(STEP, { left: false, right: false, mouseX: null, mouseY: null, swap: false, shoot: false });
    return { screen: SCREEN_PLAY, best: st.score };
  }
  if (name === 'end') {
    // fire blindly until the ceiling crushes the lab
    for (let i = 0; i < 240 / STEP; i++) {
      if (!st.flying) autoShot(world);
      world.step(STEP, { left: false, right: false, mouseX: null, mouseY: null, swap: false, shoot: false });
      if (st.dead) break;
    }
    if (!st.dead) { st.flasks = 0; st.dead = true; st.score = 1240; st.popped = 96; st.cascades = 5; }
    return { screen: SCREEN_OVER, best: st.score };
  }
  for (let i = 0; i < 10 / STEP; i++) {
    if (!st.flying) autoShot(world);
    world.step(STEP, { left: false, right: false, mouseX: null, mouseY: null, swap: false, shoot: false });
    if (st.dead) break;
  }
  if (st.dead) {
    // a bad run breached the lab; stage a shorter, healthier game instead
    world.reset();
    for (let i = 0; i < 6 / STEP; i++) {
      if (!st.flying) autoShot(world);
      world.step(STEP, { left: false, right: false, mouseX: null, mouseY: null, swap: false, shoot: false });
      if (st.dead) break;
    }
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, popped: world.state.popped, wave: world.state.wave, flasks: world.state.flasks, shots: world.state.shots, flying: !!world.state.flying, dead: world.state.dead });
window.__world = world;
if (shot) {
  const scene = stageShot(shot, world);
  world.state.flash = 0; // a breach flash from staging must not tint the shot
  window.__screen = scene.screen;
  let painted = 0;
  (function paint() { renderer.draw(world.state, scene.screen, scene.best); if (++painted < 2) requestAnimationFrame(paint); else window.__shotReady = true; })();
} else {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE, best = readBest(), acc = 0, last = performance.now();
  window.__screen = screen;
  const announce = (m) => { status.textContent = m; };
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Match three or more.'); }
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
      const mouse = input.takeMouse();
      const click = input.takeClick();
      // mouse is in viewport pixels; the field is letterboxed into the canvas
      const mField = mouse ? { x: (mouse.x - renderer.ox) / renderer.scale, y: (mouse.y - renderer.oy) / renderer.scale } : null;
      const cField = click ? { x: (click.x - renderer.ox) / renderer.scale, y: (click.y - renderer.oy) / renderer.scale } : null;
      while (acc >= STEP && screen === SCREEN_PLAY) {
        const ev = world.step(STEP, {
          left: input.left(), right: input.right(),
          mouseX: mField ? mField.x : null, mouseY: mField ? mField.y : null,
          swap: Boolean(actions & 8), shoot: Boolean(actions & 1) || !!cField,
        });
        if (ev & 1) audio.play('shoot');
        if (ev & 2) audio.play('pop');
        if (ev & 4) audio.play('cascade');
        if (ev & 512) audio.play('shatter');
        if (world.state.dead) endGame();
        acc -= STEP;
        actions &= ~9;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Orb Alchemy. Press Space or click to brew.');
  requestAnimationFrame(frame);
}
