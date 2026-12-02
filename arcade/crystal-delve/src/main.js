// CRYSTAL DELVE — digging arcade. You are a miner with a lamp and a
// pick. Dig down through dirt and rock, pocket the gems — amber shallow,
// emerald and ruby deeper, diamond at the bottom — and climb back to the
// surface to bank your haul. Every swing burns fuel; empty fuel, lava and
// cave wisps all cost a life, and a lost life drops your haul. Falling
// rocks crush: never dig out the ground beneath one. One file, no
// libraries, no network. ?seed=N fixes the cave. ?shot=start|play|deep|end
// stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const MAX_LIVES = 3;
const BEST_KEY = 'crystal-delve.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const COLS = 20, ROWS = 10, CELL = 64, TOP = 80;
const FUEL_MAX = 100;
const GEM_DEFS = {
  amber: { value: 50, color: '#ffb347', glow: '#ffcf7a' },
  emerald: { value: 100, color: '#3dff9e', glow: '#8affc4' },
  ruby: { value: 200, color: '#ff5d7a', glow: '#ff9db0' },
  diamond: { value: 500, color: '#7df9ff', glow: '#c8fbff' },
};
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  dig: { type: 'square', from: 300, to: 180, gain: 0.05, time: 0.08 },
  gem: { type: 'sine', from: 880, to: 1760, gain: 0.07, time: 0.15 },
  bank: { type: 'triangle', from: 523, to: 1046, gain: 0.08, time: 0.3 },
  hurt: { type: 'sawtooth', from: 320, to: 70, gain: 0.12, time: 0.35 },
  rumble: { type: 'sawtooth', from: 120, to: 50, gain: 0.08, time: 0.2 },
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
  const keys = new Set(); let actions = 0;
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'Enter') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousedown', () => { actions |= 1; });
  return {
    dir() {
      if (keys.has('ArrowLeft') || keys.has('KeyA')) return { dx: -1, dy: 0 };
      if (keys.has('ArrowRight') || keys.has('KeyD')) return { dx: 1, dy: 0 };
      if (keys.has('ArrowUp') || keys.has('KeyW')) return { dx: 0, dy: -1 };
      if (keys.has('ArrowDown') || keys.has('KeyS')) return { dx: 0, dy: 1 };
      return null;
    },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
// tile kinds: 0 empty, 1 dirt, 2 rock, 3 gem, 4 lava
function createWorld(random) {
  const state = {
    grid: [], hp: [], gemKinds: [], // gemKinds[y][x] = kind of a gem tile
    px: 10, py: 0, // player grid pos (row 0 = surface)
    fx: 10, fy: 0, // smooth pixel pos in grid units
    fuel: FUEL_MAX, haul: 0, haulGems: 0, score: 0, banked: 0,
    lives: MAX_LIVES, deepest: 0, gems: 0, digs: 0,
    wisps: [], particles: [], floats: [], time: 0,
    moveCool: 0, invuln: 0, flash: 0, banner: 0, bannerText: '',
    dead: false, face: { dx: 0, dy: 1 },
  };
  function gemForRow(row) {
    const r = random();
    if (row >= 8) return r < 0.45 ? 'diamond' : r < 0.75 ? 'ruby' : 'emerald';
    if (row >= 6) return r < 0.5 ? 'ruby' : r < 0.85 ? 'emerald' : 'amber';
    if (row >= 3) return r < 0.55 ? 'emerald' : 'amber';
    return 'amber';
  }
  function genGrid() {
    state.grid = []; state.hp = []; state.gemKinds = [];
    for (let y = 0; y < ROWS; y++) {
      const row = [], hprow = [], kinds = [];
      for (let x = 0; x < COLS; x++) {
        if (y === 0) { row.push(0); hprow.push(0); kinds.push(null); continue; }
        const r = random();
        const lavaP = y >= 4 ? 0.05 + y * 0.006 : 0;
        const gemP = 0.10 + y * 0.008;
        const rockP = Math.min(0.42, 0.12 + y * 0.03);
        if (r < lavaP) { row.push(4); hprow.push(1); kinds.push(null); }
        else if (r < lavaP + gemP) { row.push(3); hprow.push(1); kinds.push(gemForRow(y)); }
        else if (r < lavaP + gemP + rockP) { row.push(2); hprow.push(2); kinds.push(null); }
        else { row.push(1); hprow.push(1); kinds.push(null); }
      }
      state.grid.push(row); state.hp.push(hprow); state.gemKinds.push(kinds);
    }
    // guarantee a few gems near the top so the first dive pays
    state.grid[1][5] = 3; state.hp[1][5] = 1; state.gemKinds[1][5] = 'amber';
    state.grid[2][14] = 3; state.hp[2][14] = 1; state.gemKinds[2][14] = 'amber';
    state.grid[1][15] = 3; state.hp[1][15] = 1; state.gemKinds[1][15] = 'amber';
  }
  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) { const a = random() * TAU, sp = speed * (0.3 + random() * 0.9); state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, life: 0.4 + random() * 0.5, max: 0.9, color, r: 1.5 + random() * 3 }); }
  }
  function floatText(x, y, text, color) { state.floats.push({ x, y, text, color, life: 1.1 }); }
  function tileAt(x, y) {
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return -1;
    return state.grid[y][x];
  }
  function cellCenter(x, y) { return { x: x * CELL + CELL / 2, y: TOP + y * CELL + CELL / 2 }; }
  function hurtPlayer(cause) {
    if (state.invuln > 0 || state.dead) return 0;
    state.lives--; state.invuln = 2.0; state.flash = 0.35;
    state.haul = 0; state.haulGems = 0;
    burst(cellCenter(state.px, state.py).x, cellCenter(state.px, state.py).y, '#ff5d7a', 16, 240);
    state.banner = 1.6; state.bannerText = cause;
    // respawn at the surface
    state.px = 10; state.py = 0; state.fx = 10; state.fy = 0; state.fuel = FUEL_MAX;
    if (state.lives <= 0) { state.dead = true; return 512 + 1024; }
    return 512;
  }
  function bankHaul() {
    if (state.haul <= 0) return 0;
    state.score += state.haul; state.banked += state.haul;
    floatText(cellCenter(state.px, state.py).x, TOP - 14, `BANKED +${state.haul}`, '#ffd23f');
    state.haul = 0; state.haulGems = 0;
    return 256;
  }
  function fallRocks() {
    // rocks with empty space below drop one cell; crushing the player hurts
    for (let y = ROWS - 2; y >= 0; y--) {
      for (let x = 0; x < COLS; x++) {
        if (state.grid[y][x] === 2 && state.grid[y + 1][x] === 0) {
          state.grid[y + 1][x] = 2; state.hp[y + 1][x] = state.hp[y][x];
          state.grid[y][x] = 0; state.hp[y][x] = 0;
          if (state.px === x && state.py === y + 1) return 'crushed';
        }
      }
    }
    return null;
  }
  // events: 1 dig, 2 gem, 4 rumble, 8 unused, 16 unused, 32 unused,
  // 256 bank, 512 hurt, 1024 game over
  function step(dt, input) {
    state.time += dt;
    if (state.flash > 0) state.flash -= dt;
    if (state.banner > 0) state.banner -= dt;
    if (state.invuln > 0) state.invuln -= dt;
    if (state.moveCool > 0) state.moveCool -= dt;
    for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 160 * dt; p.life -= dt; }
    state.particles = state.particles.filter((p) => p.life > 0);
    for (const f of state.floats) { f.y -= 30 * dt; f.life -= dt; }
    state.floats = state.floats.filter((f) => f.life > 0);
    if (state.dead) return 0;
    let events = 0;
    // smooth position follows grid pos
    state.fx += (state.px - state.fx) * Math.min(1, dt * 14);
    state.fy += (state.py - state.fy) * Math.min(1, dt * 14);
    // passive fuel burn underground
    if (state.py > 0) {
      state.fuel -= 0.45 * dt;
      if (state.fuel <= 0) { state.fuel = 0; events |= hurtPlayer('OUT OF FUEL!'); }
    } else {
      // on the surface: refuel and bank the haul
      state.fuel = Math.min(FUEL_MAX, state.fuel + 25 * dt);
      events |= bankHaul();
    }
    if (state.dead) return events | 1024;
    // wisps drift
    for (const w of state.wisps) {
      w.x += w.dir * w.speed * dt;
      w.phase += dt * 3;
      if (w.x < 30 || w.x > FIELD.w - 30) w.dir *= -1;
      const pc = cellCenter(state.px, state.py);
      if (Math.hypot(w.x - pc.x, w.y - pc.y) < 34) events |= hurtPlayer('A CAVE WISP GOT YOU!');
    }
    // movement / digging
    const d = input.dir;
    if (d && state.moveCool <= 0) {
      state.face = d;
      const nx = state.px + d.dx, ny = state.py + d.dy;
      const t = tileAt(nx, ny);
      if (t === -1) { /* wall of the world */ }
      else if (t === 0) {
        state.px = nx; state.py = ny; state.moveCool = 0.11;
        state.fuel = Math.max(0, state.fuel - 0.5);
        state.deepest = Math.max(state.deepest, state.py);
        if (state.py > 0 && state.deepest === state.py && state.py % 3 === 0) {
          state.banner = 1.4; state.bannerText = `STRATUM ${Math.floor(state.py / 3) + 1} — RICHER GEMS`;
        }
      } else {
        // dig at the tile: one swing per 0.22s
        state.moveCool = 0.22;
        state.fuel = Math.max(0, state.fuel - 2);
        state.digs++;
        state.hp[ny][nx]--;
        events |= 1;
        const c = cellCenter(nx, ny);
        burst(c.x, c.y, t === 4 ? '#ff7a3d' : '#b08954', 6, 140);
        if (state.hp[ny][nx] <= 0) {
          if (t === 3) {
            const kind = state.gemKinds[ny][nx] || 'amber';
            const def = GEM_DEFS[kind];
            state.haul += def.value; state.haulGems++; state.gems++;
            floatText(c.x, c.y - 20, `+${def.value} ${kind.toUpperCase()}`, def.color);
            burst(c.x, c.y, def.color, 14, 220);
            events |= 2;
          } else if (t === 4) {
            state.grid[ny][nx] = 0;
            events |= hurtPlayer('LAVA!'); // digging lava burns
          } else {
            events |= 4;
          }
          if (t !== 4) { state.grid[ny][nx] = 0; state.hp[ny][nx] = 0; }
          const crushed = fallRocks();
          if (crushed) events |= hurtPlayer('CRUSHED BY A FALLING ROCK!');
        }
      }
    }
    if (state.dead) events |= 1024;
    return events;
  }
  function reset() {
    genGrid();
    state.px = 10; state.py = 0; state.fx = 10; state.fy = 0;
    state.fuel = FUEL_MAX; state.haul = 0; state.haulGems = 0; state.score = 0; state.banked = 0;
    state.lives = MAX_LIVES; state.deepest = 0; state.gems = 0; state.digs = 0;
    state.wisps = []; state.particles = []; state.floats = []; state.time = 0;
    state.moveCool = 0; state.invuln = 0; state.flash = 0; state.banner = 0; state.bannerText = '';
    state.dead = false; state.face = { dx: 0, dy: 1 };
    for (let i = 0; i < 3; i++) {
      state.wisps.push({ x: 150 + random() * 980, y: TOP + (3 + i * 2) * CELL + 32, dir: random() < 0.5 ? 1 : -1, speed: 45 + random() * 40, phase: random() * TAU, row: 3 + i * 2 });
    }
  }
  reset();
  return { state, reset, step, tileAt, cellCenter };
}
function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function drawGem(x, y, kind, t) {
    const def = GEM_DEFS[kind];
    const bob = Math.sin(t * 2 + x) * 2;
    ctx.save(); ctx.translate(x, y + bob);
    ctx.shadowColor = def.glow; ctx.shadowBlur = 12;
    ctx.fillStyle = def.color;
    ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(10, 0); ctx.lineTo(0, 13); ctx.lineTo(-10, 0); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(5, -4); ctx.lineTo(-5, -4); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function draw(state, screen, best, world) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    // sky above the dig
    const sky = ctx.createLinearGradient(0, 0, 0, TOP);
    sky.addColorStop(0, '#1a2f5a'); sky.addColorStop(1, '#3a5a8a');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, FIELD.w, TOP);
    ctx.fillStyle = '#ffe9a0';
    ctx.beginPath(); ctx.arc(1120, 34, 20, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2f6b2f'; ctx.fillRect(0, TOP - 8, FIELD.w, 8);
    // dirt background for empty dug cells
    ctx.fillStyle = '#171008'; ctx.fillRect(0, TOP, FIELD.w, FIELD.h - TOP);
    // tiles
    for (let y = 1; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const t = world.tileAt(x, y);
        if (t === 0) continue;
        const px = x * CELL, py = TOP + y * CELL;
        if (t === 1) {
          ctx.fillStyle = y % 2 ? '#6b4a26' : '#644424';
          ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2);
          ctx.fillStyle = 'rgba(0,0,0,0.25)';
          ctx.fillRect(px + 10, py + 14, 8, 8); ctx.fillRect(px + 38, py + 34, 10, 8); ctx.fillRect(px + 22, py + 46, 6, 6);
        } else if (t === 2) {
          ctx.fillStyle = '#5a5f6e'; ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2);
          ctx.fillStyle = '#787d8f'; ctx.fillRect(px + 8, py + 8, CELL - 16, 10);
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(px + 12, py + 34, 14, 8);
          if (world.state.hp[y][x] === 1) { ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; ctx.strokeRect(px + 4, py + 4, CELL - 8, CELL - 8); }
        } else if (t === 3) {
          ctx.fillStyle = '#6b4a26'; ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2);
          drawGem(px + CELL / 2, py + CELL / 2, state.gemKinds[y][x] || 'amber', state.time);
        } else if (t === 4) {
          const bub = Math.sin(state.time * 4 + x * 1.7 + y) * 4;
          ctx.fillStyle = '#ff5d1f'; ctx.fillRect(px + 1, py + 1, CELL - 2, CELL - 2);
          ctx.fillStyle = '#ffb347';
          ctx.beginPath(); ctx.arc(px + 20, py + 30 + bub, 7, 0, TAU); ctx.arc(px + 44, py + 22 - bub, 5, 0, TAU); ctx.fill();
        }
      }
    }
    // wisps
    for (const w of state.wisps) {
      const yy = TOP + w.row * CELL + 32 + Math.sin(w.phase) * 10;
      ctx.save(); ctx.shadowColor = '#b678ff'; ctx.shadowBlur = 16;
      ctx.fillStyle = 'rgba(182,120,255,0.85)';
      ctx.beginPath(); ctx.arc(w.x, yy, 11, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(w.x - 4, yy - 2, 2, 0, TAU); ctx.arc(w.x + 4, yy - 2, 2, 0, TAU); ctx.fill();
      ctx.restore();
    }
    // lamp light around the player
    const pc = { x: state.fx * CELL + CELL / 2, y: TOP + state.fy * CELL + CELL / 2 };
    const dark = ctx.createRadialGradient(pc.x, pc.y, 60, pc.x, pc.y, 300);
    dark.addColorStop(0, 'rgba(0,0,0,0)'); dark.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = dark; ctx.fillRect(0, TOP, FIELD.w, FIELD.h - TOP);
    // player miner
    ctx.save();
    if (state.invuln > 0 && Math.floor(state.time * 10) % 2 === 0) ctx.globalAlpha = 0.4;
    ctx.translate(pc.x, pc.y);
    ctx.fillStyle = '#2f6db3'; ctx.fillRect(-14, -8, 28, 26); // overalls
    ctx.fillStyle = '#ffd9b0'; ctx.beginPath(); ctx.arc(0, -16, 11, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(0, -18, 11, Math.PI, 0); ctx.fill(); // helmet
    ctx.fillStyle = '#fff8d6'; ctx.shadowColor = '#fff8d6'; ctx.shadowBlur = 14;
    ctx.beginPath(); ctx.arc(0, -18, 3.5, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
    // pick in facing direction
    ctx.rotate(Math.atan2(state.face.dy, state.face.dx));
    ctx.strokeStyle = '#8a6a3d'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(26, 0); ctx.stroke();
    ctx.fillStyle = '#c8ccd8';
    ctx.beginPath(); ctx.moveTo(26, -7); ctx.lineTo(34, 0); ctx.lineTo(26, 7); ctx.closePath(); ctx.fill();
    ctx.restore();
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
      ctx.fillText(state.bannerText, FIELD.w / 2, 200); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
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
    const level = Math.floor(state.deepest / 3) + 1;
    ctx.fillText(`BEST ${Math.max(best, state.score)}   STRATUM ${level}   DEPTH ${state.deepest}   GEMS ${state.gems}`, 24, 70);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffd23f'; ctx.font = `800 24px ${FONT}`;
    ctx.fillText(`HAUL ${state.haul}`, FIELD.w - 24, 40);
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 24px ${FONT}`;
    ctx.fillText('♥'.repeat(Math.max(0, state.lives)) + '♡'.repeat(Math.max(0, MAX_LIVES - state.lives)), FIELD.w - 24, 70);
    // fuel gauge
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; rr(24, FIELD.h - 34, 320, 20, 10); ctx.fill();
    ctx.fillStyle = state.fuel > 30 ? '#3dff9e' : '#ff5d3d';
    rr(24, FIELD.h - 34, 320 * Math.max(0, state.fuel / FUEL_MAX), 20, 10); ctx.fill();
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 15px ${FONT}`; ctx.textAlign = 'left';
    ctx.fillText(`FUEL ${Math.ceil(state.fuel)}`, 360, FIELD.h - 19);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 17px ${FONT}`; ctx.textAlign = 'right';
    ctx.fillText('Arrows / WASD dig & move   P pause', FIELD.w - 24, FIELD.h - 19);
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(2,8,20,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#171008'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(840, 480);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb347'; ctx.font = `800 64px ${FONT}`; ctx.shadowColor = '#ff8a3d'; ctx.shadowBlur = 24;
    ctx.fillText('CRYSTAL DELVE', FIELD.w / 2, p.y + 96); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f2f5ff'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('Dig deep. Pocket the gems. Climb back to bank them.', FIELD.w / 2, p.y + 152);
    ctx.fillText('Amber is shallow. Diamond sleeps at the bottom.', FIELD.w / 2, p.y + 186);
    ctx.fillStyle = '#ff5d7a'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Fuel burns with every swing. Lava burns worse. Wisps hunt you.', FIELD.w / 2, p.y + 228);
    ctx.fillStyle = '#ffd23f'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('A lost life drops your whole haul — bank it at the surface.', FIELD.w / 2, p.y + 260);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Arrows / WASD move — walk into a tile to dig it  •  rock takes 2 hits', FIELD.w / 2, p.y + 306);
    ctx.fillText('Never dig out the ground beneath a rock. It falls.', FIELD.w / 2, p.y + 338);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO DIG', FIELD.w / 2, p.y + 392);
    if (best > 0) { ctx.fillStyle = '#9aa3c7'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 428); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(720, 480); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 58px ${FONT}`; ctx.fillText('THE CAVE KEEPS YOU', FIELD.w / 2, p.y + 92);
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 164);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  Banked ${state.banked}  •  Gems ${state.gems}`, FIELD.w / 2, p.y + 210);
    ctx.fillText(`Deepest ${state.deepest}  •  Digs ${state.digs}`, FIELD.w / 2, p.y + 244);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO DIG AGAIN', FIELD.w / 2, p.y + 312);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: bank often — a full haul lost is a run lost.', FIELD.w / 2, p.y + 354);
  }
  return { draw, fit };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
function digToward(world, tx, ty) {
  // steer the miner to a tile and dig it: press the needed direction
  const st = world.state;
  if (st.px < tx) return { dx: 1, dy: 0 };
  if (st.px > tx) return { dx: -1, dy: 0 };
  if (st.py < ty) return { dx: 0, dy: 1 };
  if (st.py > ty) return { dx: 0, dy: -1 };
  return null;
}
function autopilot(world) {
  // dive: find the nearest gem below, dig toward it, surface when haul is big
  const st = world.state;
  if (st.haul >= 400 && st.py > 0) return digToward(world, st.px, st.py - 1) || { dx: 0, dy: -1 };
  let best = null, bd = Infinity;
  for (let y = 1; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (world.tileAt(x, y) === 3) {
      const d = Math.abs(x - st.px) + Math.abs(y - st.py) * 2;
      if (d < bd) { bd = d; best = { x, y }; }
    }
  }
  if (!best) return { dx: 0, dy: 1 };
  return digToward(world, best.x, best.y);
}
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  if (name === 'deep') {
    // teleport the miner deep and clear a pocket around a diamond
    for (let y = 1; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (y >= 6) { world.state.grid[y][x] = 0; world.state.hp[y][x] = 0; }
    world.state.grid[8][10] = 3; world.state.hp[8][10] = 1; world.state.gemKinds[8][10] = 'diamond';
    world.state.grid[8][12] = 3; world.state.hp[8][12] = 1; world.state.gemKinds[8][12] = 'ruby';
    world.state.grid[9][11] = 3; world.state.hp[9][11] = 1; world.state.gemKinds[9][11] = 'diamond';
    st.px = 11; st.py = 8; st.fx = 11; st.fy = 8; st.deepest = 8;
    st.haul = 650; st.haulGems = 4; st.score = 1200;
    for (let i = 0; i < 3 / STEP; i++) world.step(STEP, { dir: null });
    return { screen: SCREEN_PLAY, best: st.score };
  }
  if (name === 'end') {
    for (let i = 0; i < 40 / STEP; i++) {
      world.step(STEP, { dir: autopilot(world) });
      if (st.dead) break;
    }
    if (!st.dead) { st.lives = 0; st.dead = true; st.score = 1850; st.banked = 1500; st.gems = 14; st.deepest = 7; }
    return { screen: SCREEN_OVER, best: st.score };
  }
  for (let i = 0; i < 16 / STEP; i++) world.step(STEP, { dir: autopilot(world) });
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, haul: world.state.haul, fuel: Math.round(world.state.fuel), lives: world.state.lives, deepest: world.state.deepest, gems: world.state.gems, dead: world.state.dead });
window.__world = world;
if (shot) {
  const scene = stageShot(shot, world);
  world.state.flash = 0; // a hit flash from staging must not tint the shot
  window.__screen = scene.screen;
  let painted = 0;
  (function paint() { renderer.draw(world.state, scene.screen, scene.best, world); if (++painted < 2) requestAnimationFrame(paint); else window.__shotReady = true; })();
} else {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE, best = readBest(), acc = 0, last = performance.now();
  window.__screen = screen;
  const announce = (m) => { status.textContent = m; };
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Dig deep. Bank your haul.'); }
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
    if (screen === SCREEN_PLAY) {
      while (acc >= STEP && screen === SCREEN_PLAY) {
        const ev = world.step(STEP, { dir: input.dir() });
        if (ev & 1) audio.play('dig');
        if (ev & 2) audio.play('gem');
        if (ev & 4) audio.play('rumble');
        if (ev & 256) audio.play('bank');
        if (ev & 512) audio.play('hurt');
        if (world.state.dead) endGame();
        acc -= STEP;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best, world);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Crystal Delve. Press Space or click to dig.');
  requestAnimationFrame(frame);
}
