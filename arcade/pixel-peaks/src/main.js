// PIXEL PEAKS — climb three mountains, grab the stars. Hand-designed tile
// levels: run, jump, collect stars, dodge spikes and pits, reach the flag.
// Coyote time + jump buffering so it feels good. Camera scrolls.
// One file, no libraries, no network. ?seed=N fixes the dice.
// ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const TILE = 40;
const GRAVITY = 2200;
const MOVE_SPEED = 330;
const JUMP_VEL = -760;
const BEST_KEY = 'pixel-peaks.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  jump: { type: 'sine', from: 300, to: 680, gain: 0.07, time: 0.14 },
  star: { type: 'sine', from: 880, to: 1760, gain: 0.09, time: 0.18 },
  death: { type: 'sawtooth', from: 300, to: 55, gain: 0.12, time: 0.45 },
  flag: { type: 'triangle', from: 523, to: 1046, gain: 0.10, time: 0.4 },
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
    if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'Enter') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') actions |= 8; // jump release edge
  });
  canvas.addEventListener('pointerdown', () => { actions |= 1; });
  canvas.addEventListener('pointerup', () => { actions |= 8; });
  return {
    left: () => keys.has('ArrowLeft') || keys.has('KeyA'),
    right: () => keys.has('ArrowRight') || keys.has('KeyD'),
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
// Tile maps: '#' solid, '^' spikes, '*' star, 'F' flag, 'P' player start.
const LEVELS = [
  {
    name: 'LEVEL 1 — FIRST ASCENT',
    par: 45,
    sky: ['#0d1b2e', '#1d3a5f'],
    rows: [
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '..........................................*.....................',
      '........................................######..................',
      '................................................................',
      '.................................*..............................',
      '..............................#######...........................',
      '................................................................',
      '..P...........^^.*...............*.................*..^^....F...',
      '##########################...#################...###############',
    ],
  },
  {
    name: 'LEVEL 2 — CLOUD STEPS',
    par: 60,
    sky: ['#160b2e', '#3b1d5f'],
    rows: [
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '..........................*.....................*...............',
      '........................######................#####.............',
      '................................................................',
      '..................*...................*.........................',
      '................######..............######......................',
      '......................................................#####.....',
      '................................................................',
      '..P.....*...............^^............*.....^^..........*...F...',
      '############...###############....################...###########',
    ],
  },
  {
    name: 'LEVEL 3 — THE SUMMIT',
    par: 75,
    sky: ['#0b1e1a', '#14532d'],
    rows: [
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '................................................................',
      '........................*.....................*.................',
      '......................######................#####...............',
      '......................................................*.........',
      '....................................................######......',
      '..............######..............######........................',
      '................................................................',
      '................................................................',
      '..P...^^........*...^^..............*.....^^............*...F...',
      '##########...###############....################...#############',
    ],
  },
];
function parseLevel(def) {
  const h = def.rows.length, w = def.rows[0].length;
  const solid = new Set(), spikes = [], stars = [];
  let start = { x: 80, y: 400 }, flag = { x: 2400, y: 400 };
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const ch = def.rows[r][c];
      const key = `${c},${r}`;
      if (ch === '#') solid.add(key);
      else if (ch === '^') spikes.push({ x: c * TILE, y: r * TILE, w: TILE, h: TILE });
      else if (ch === '*') stars.push({ x: c * TILE + TILE / 2, y: r * TILE + TILE / 2, got: false });
      else if (ch === 'P') start = { x: c * TILE + 5, y: r * TILE - 4 };
      else if (ch === 'F') flag = { x: c * TILE, y: r * TILE, w: TILE, h: TILE * 2 };
    }
  }
  return { def, solid, spikes, stars, start, flag, w: w * TILE, h: h * TILE, totalStars: stars.length };
}
function createWorld(random) {
  const state = {
    levelIndex: 0, level: null, player: null, camX: 0,
    score: 0, starsGot: 0, time: 0, levelTime: 0, deaths: 0,
    dead: false, won: false, banner: 0, bannerText: '', flash: 0,
    particles: [], clouds: [], peaks: [],
  };
  for (let i = 0; i < 8; i++) state.clouds.push({ x: random() * 1400, y: 40 + random() * 160, s: 0.6 + random() * 0.9, v: 8 + random() * 14 });
  for (let i = 0; i < 7; i++) state.peaks.push({ x: i * 220 + random() * 80, w: 200 + random() * 120, h: 180 + random() * 160 });
  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) { const a = random() * TAU, sp = speed * (0.3 + random() * 0.9); state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.35 + random() * 0.45, max: 0.8, color, r: 1.5 + random() * 3 }); }
  }
  function loadLevel(i, keepScore) {
    state.levelIndex = i;
    state.level = parseLevel(LEVELS[i]);
    const s = state.level.start;
    state.player = { x: s.x, y: s.y, w: 30, h: 44, vx: 0, vy: 0, onGround: false, coyote: 0, buffer: 0, facing: 1 };
    state.camX = 0; state.levelTime = 0;
    if (!keepScore) { state.score = 0; state.starsGot = 0; state.deaths = 0; state.time = 0; }
    state.dead = false; state.won = false; state.banner = 0; state.bannerText = ''; state.flash = 0;
  }
  function reset() { loadLevel(0, false); }
  function die() {
    state.deaths++; state.flash = 0.35;
    burst(state.player.x + 15, state.player.y + 22, '#ff5d7a', 18, 260);
    loadLevel(state.levelIndex, true);
    return 8; // death sound
  }
  function finishLevel() {
    const bonus = Math.max(0, (state.level.def.par - Math.floor(state.levelTime)) * 10);
    state.score += bonus;
    state.banner = 2.0; state.bannerText = `LEVEL CLEAR!  TIME BONUS +${bonus}`;
    burst(state.level.flag.x + 20, state.level.flag.y, '#ffd23f', 24, 300);
    if (state.levelIndex >= LEVELS.length - 1) { state.won = true; state.dead = true; return 32; }
    loadLevel(state.levelIndex + 1, true);
    return 16; // flag sound
  }
  function solidAt(cx, cy) { return state.level.solid.has(`${cx},${cy}`); }
  // events: 1 jump, 2 star, 4 flag, 8 death, 16 next level, 32 win
  function step(dt, input) {
    state.time += dt; state.levelTime += dt;
    if (state.banner > 0) state.banner -= dt;
    if (state.flash > 0) state.flash -= dt;
    for (const c of state.clouds) { c.x += c.v * dt; if (c.x > 1500) c.x = -220; }
    for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.life -= dt; }
    state.particles = state.particles.filter((p) => p.life > 0);
    if (state.dead) return 0;
    let events = 0;
    const p = state.player;
    // --- horizontal ---
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir !== 0) { p.vx = dir * MOVE_SPEED; p.facing = dir; }
    else p.vx = 0;
    p.x += p.vx * dt;
    // resolve X
    {
      const top = Math.floor(p.y / TILE), bot = Math.floor((p.y + p.h - 1) / TILE);
      if (p.vx > 0) {
        const cx = Math.floor((p.x + p.w) / TILE);
        for (let cy = top; cy <= bot; cy++) if (solidAt(cx, cy)) { p.x = cx * TILE - p.w - 0.01; break; }
      } else if (p.vx < 0) {
        const cx = Math.floor(p.x / TILE);
        for (let cy = top; cy <= bot; cy++) if (solidAt(cx, cy)) { p.x = (cx + 1) * TILE + 0.01; break; }
      }
    }
    if (p.x < 0) p.x = 0;
    if (p.x + p.w > state.level.w) p.x = state.level.w - p.w;
    // --- jump: buffer + coyote ---
    if (input.jump) p.buffer = 0.12;
    else if (p.buffer > 0) p.buffer -= dt;
    if (p.coyote > 0) p.coyote -= dt;
    if (p.buffer > 0 && (p.onGround || p.coyote > 0)) {
      p.vy = JUMP_VEL; p.onGround = false; p.coyote = 0; p.buffer = 0; events |= 1;
    }
    // variable jump height: release early cuts the jump
    if (input.jumpReleased && p.vy < -300) p.vy = -300;
    // --- vertical ---
    p.vy += GRAVITY * dt;
    if (p.vy > 1100) p.vy = 1100;
    p.y += p.vy * dt;
    p.onGround = false;
    {
      const left = Math.floor((p.x + 2) / TILE), right = Math.floor((p.x + p.w - 2) / TILE);
      if (p.vy >= 0) {
        const cy = Math.floor((p.y + p.h) / TILE);
        for (let cx = left; cx <= right; cx++) if (solidAt(cx, cy)) { p.y = cy * TILE - p.h - 0.01; p.vy = 0; p.onGround = true; p.coyote = 0.1; break; }
      } else {
        const cy = Math.floor(p.y / TILE);
        for (let cx = left; cx <= right; cx++) if (solidAt(cx, cy)) { p.y = (cy + 1) * TILE + 0.01; p.vy = 0; break; }
      }
    }
    // --- spikes ---
    for (const s of state.level.spikes) {
      if (p.x + 6 < s.x + s.w - 4 && p.x + p.w - 6 > s.x + 4 && p.y + p.h - 10 < s.y + s.h && p.y + p.h > s.y + 14) {
        events |= die(); return events;
      }
    }
    // --- pit ---
    if (p.y > state.level.h + 80) { events |= die(); return events; }
    // --- stars ---
    const pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
    for (const s of state.level.stars) {
      if (!s.got) {
        const dx = s.x - pcx, dy = s.y - pcy;
        if (dx * dx + dy * dy < 34 * 34) {
          s.got = true; state.starsGot++; state.score += 100; events |= 2;
          burst(s.x, s.y, '#ffd23f', 10, 200);
        }
      }
    }
    // --- flag ---
    const f = state.level.flag;
    if (p.x + p.w > f.x && p.x < f.x + f.w && p.y + p.h > f.y && p.y < f.y + f.h) {
      events |= finishLevel();
      if (state.dead) events |= 32;
      return events;
    }
    // --- camera ---
    const target = Math.max(0, Math.min(state.level.w - FIELD.w, p.x + p.w / 2 - FIELD.w * 0.42));
    state.camX += (target - state.camX) * Math.min(1, dt * 8);
    return events;
  }
  reset();
  return { state, reset, step, loadLevel };
}
function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function drawStarShape(x, y, r, color) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? r : r * 0.45;
      const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.restore();
  }
  function draw(state, screen, best) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    const lvl = state.level.def;
    const sky = ctx.createLinearGradient(0, 0, 0, FIELD.h);
    sky.addColorStop(0, lvl.sky[0]); sky.addColorStop(1, lvl.sky[1]);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, cw, ch);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    // far peaks (parallax 0.3)
    const px = -state.camX * 0.3;
    ctx.fillStyle = 'rgba(10,20,40,0.55)';
    for (const pk of state.peaks) {
      const x = ((pk.x + px) % 1600 + 1600) % 1600 - 160;
      ctx.beginPath(); ctx.moveTo(x, 720); ctx.lineTo(x + pk.w / 2, 720 - pk.h); ctx.lineTo(x + pk.w, 720); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.moveTo(x + pk.w / 2 - 22, 720 - pk.h + 44); ctx.lineTo(x + pk.w / 2, 720 - pk.h); ctx.lineTo(x + pk.w / 2 + 22, 720 - pk.h + 44); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(10,20,40,0.55)';
    }
    // clouds
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (const c of state.clouds) {
      ctx.beginPath(); ctx.ellipse(c.x, c.y, 70 * c.s, 20 * c.s, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(c.x + 40 * c.s, c.y + 8 * c.s, 50 * c.s, 16 * c.s, 0, 0, TAU); ctx.fill();
    }
    ctx.save(); ctx.translate(-Math.round(state.camX), 0);
    // tiles
    const c0 = Math.max(0, Math.floor(state.camX / TILE) - 1);
    const c1 = Math.min(state.level.def.rows[0].length - 1, Math.ceil((state.camX + FIELD.w) / TILE) + 1);
    for (let r = 0; r < state.level.def.rows.length; r++) {
      for (let c = c0; c <= c1; c++) {
        const ch = state.level.def.rows[r][c];
        const x = c * TILE, y = r * TILE;
        if (ch === '#') {
          ctx.fillStyle = '#5b3a29'; ctx.fillRect(x, y, TILE, TILE);
          const above = r === 0 || state.level.def.rows[r - 1][c] !== '#';
          ctx.fillStyle = above ? '#4ade80' : '#7c5a3a';
          ctx.fillRect(x, y, TILE, above ? 12 : TILE);
          ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(x, y + TILE - 6, TILE, 6);
          ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(x + 4, y + 4, 6, 6);
        } else if (ch === '^') {
          ctx.fillStyle = '#9ca3af';
          for (let i = 0; i < 3; i++) {
            ctx.beginPath();
            ctx.moveTo(x + i * 13 + 2, y + TILE); ctx.lineTo(x + i * 13 + 8, y + 12); ctx.lineTo(x + i * 13 + 14, y + TILE);
            ctx.closePath(); ctx.fill();
          }
          ctx.fillStyle = '#e5e7eb';
          for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x + i * 13 + 6, y + 18); ctx.lineTo(x + i * 13 + 8, y + 12); ctx.lineTo(x + i * 13 + 10, y + 18); ctx.closePath(); ctx.fill(); }
        }
      }
    }
    // stars
    for (const s of state.level.stars) {
      if (s.got) continue;
      const pulse = 1 + Math.sin(state.time * 4 + s.x * 0.02) * 0.12;
      ctx.save(); ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 12;
      drawStarShape(s.x, s.y, 14 * pulse, '#ffd23f');
      ctx.restore();
      drawStarShape(s.x, s.y, 7, '#fef3c7');
    }
    // flag
    const f = state.level.flag;
    ctx.strokeStyle = '#d1d5db'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(f.x + 8, f.y + f.h); ctx.lineTo(f.x + 8, f.y); ctx.stroke();
    const wave = Math.sin(state.time * 5) * 6;
    ctx.fillStyle = '#22c55e';
    ctx.beginPath(); ctx.moveTo(f.x + 8, f.y + 4);
    ctx.quadraticCurveTo(f.x + 34, f.y + 4 + wave, f.x + 52, f.y + 12);
    ctx.quadraticCurveTo(f.x + 34, f.y + 20 + wave, f.x + 8, f.y + 26);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(f.x + 8, f.y, 6, 0, TAU); ctx.fill();
    // player
    const p = state.player;
    ctx.save(); ctx.translate(p.x + p.w / 2, p.y + p.h);
    ctx.scale(p.facing, 1);
    const runSwing = p.onGround && p.vx !== 0 ? Math.sin(state.time * 18) * 6 : 0;
    // legs
    ctx.strokeStyle = '#1e3a5f'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-3, -18); ctx.lineTo(-3 + runSwing, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(3, -18); ctx.lineTo(3 - runSwing, 0); ctx.stroke();
    // body
    ctx.fillStyle = '#f97316'; rr(-13, -38, 26, 22, 6); ctx.fill();
    ctx.fillStyle = '#fff7ed'; ctx.fillRect(-13, -30, 26, 5);
    // head
    ctx.fillStyle = '#ffd9b0'; ctx.beginPath(); ctx.arc(2, -46, 10, 0, TAU); ctx.fill();
    // beanie
    ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(2, -48, 10, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#fca5a5'; ctx.fillRect(-8, -52, 20, 4);
    // eye
    ctx.fillStyle = '#111827'; ctx.beginPath(); ctx.arc(7, -47, 2, 0, TAU); ctx.fill();
    ctx.restore();
    // particles
    for (const pt of state.particles) { ctx.globalAlpha = Math.max(0, pt.life / pt.max); ctx.fillStyle = pt.color; ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    ctx.restore();
    drawHud(state, best);
    if (state.banner > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.banner);
      ctx.fillStyle = '#ffd23f'; ctx.font = `800 40px ${FONT}`; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 14;
      ctx.fillText(state.bannerText, FIELD.w / 2, 300); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    if (state.flash > 0) { ctx.fillStyle = `rgba(255,60,90,${state.flash})`; ctx.fillRect(0, 0, FIELD.w, FIELD.h); }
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
    ctx.fillText(`BEST ${Math.max(best, state.score)}   ${state.level.def.name}`, 24, 70);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ffd23f'; ctx.font = `800 24px ${FONT}`;
    const total = state.level.totalStars;
    const got = state.level.stars.filter((s) => s.got).length;
    ctx.fillText(`★ ${got}/${total}   ⏱ ${Math.floor(state.levelTime)}s`, FIELD.w - 24, 40);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 17px ${FONT}`;
    ctx.fillText('← → / A D move   •   SPACE jump   •   R restart   •   P pause', FIELD.w - 24, 70);
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(2,8,20,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#0a1a33'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(840, 480);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#4ade80'; ctx.font = `800 66px ${FONT}`; ctx.shadowColor = '#22c55e'; ctx.shadowBlur = 24;
    ctx.fillText('PIXEL PEAKS', FIELD.w / 2, p.y + 98); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f2f5ff'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('Climb three mountains. Grab the stars. Mind the spikes.', FIELD.w / 2, p.y + 156);
    ctx.fillText('Each star pays 100 — finish fast for a time bonus.', FIELD.w / 2, p.y + 190);
    ctx.fillStyle = '#ff8ef5'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Spikes and pits send you back to the start of the level.', FIELD.w / 2, p.y + 226);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('← → / A D move  •  SPACE / W / ↑ jump', FIELD.w / 2, p.y + 282);
    ctx.fillText('Coyote time + jump buffering — jumps feel forgiving', FIELD.w / 2, p.y + 314);
    ctx.fillText('R restarts the level  •  P pauses', FIELD.w / 2, p.y + 346);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO CLIMB', FIELD.w / 2, p.y + 398);
    if (best > 0) { ctx.fillStyle = '#9aa3c7'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 434); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(720, 470); ctx.textAlign = 'center';
    const won = state.won;
    ctx.fillStyle = won ? '#4ade80' : '#ff5d7a'; ctx.font = `800 62px ${FONT}`;
    ctx.fillText(won ? 'SUMMIT REACHED!' : 'LEVEL FAILED', FIELD.w / 2, p.y + 94);
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 166);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  Stars ${state.starsGot}  •  Falls ${state.deaths}`, FIELD.w / 2, p.y + 212);
    ctx.fillText(won ? 'All three peaks climbed. The mountains are yours.' : 'The mountain wins this time.', FIELD.w / 2, p.y + 246);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO CLIMB AGAIN', FIELD.w / 2, p.y + 314);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: hold jump a touch longer for the full height — tap it for a hop.', FIELD.w / 2, p.y + 356);
  }
  return { draw };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  if (name === 'play') {
    // walk right, jump onto the first platform, grab a star
    for (let i = 0; i < 150 / STEP; i++) {
      const input = { left: false, right: i < 140, jump: i === 100, jumpReleased: false };
      world.step(STEP, input);
    }
    st.score = 200; st.starsGot = 2; st.deaths = 0;
    return { screen: SCREEN_PLAY, best: 200 };
  }
  const isEnd = name === 'end';
  const limit = isEnd ? 400 : 25;
  for (let i = 0; i < limit / STEP; i++) {
    world.step(STEP, { left: false, right: i % 200 < 150, jump: i % 90 === 0, jumpReleased: false });
    if (st.dead) break;
  }
  if (isEnd && !st.dead) {
    // stage a win: finish level 3
    world.loadLevel(2, true);
    st.score = 2850; st.starsGot = 12; st.deaths = 2; st.won = true; st.dead = true;
  }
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, level: world.state.levelIndex + 1, stars: world.state.starsGot, deaths: world.state.deaths, playerX: Math.round(world.state.player.x), playerY: Math.round(world.state.player.y), won: world.state.won, dead: world.state.dead });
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
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Climbing. Reach the flag.'); }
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
    else if ((actions & 4) && (screen === SCREEN_PLAY || screen === SCREEN_OVER)) { world.loadLevel(world.state.levelIndex, true); if (screen === SCREEN_OVER) startGame(); }
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      const stepInput = screen === SCREEN_PLAY
        ? { left: input.left(), right: input.right(), jump: Boolean(actions & 1), jumpReleased: Boolean(actions & 8) }
        : { left: false, right: false, jump: false, jumpReleased: false };
      while (acc >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        const ev = world.step(STEP, stepInput);
        if (ev & 1) audio.play('jump');
        if (ev & 2) audio.play('star');
        if (ev & 4 || ev & 16) audio.play('flag');
        if (ev & 8) audio.play('death');
        if (world.state.dead && world.state.won) endGame();
        acc -= STEP;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Pixel Peaks. Press Space or click to climb.');
  requestAnimationFrame(frame);
}
