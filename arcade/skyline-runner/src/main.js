// SKYLINE RUNNER — sprint the rooftops at dusk. Auto-run, jump (double),
// slide under drones, grab coins, don't fall in the gaps. Three hearts.
// One file, no libraries, no network. ?seed=N fixes the dice.
// ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const GRAVITY = 2600;
const PLAYER_X = 300;
const MAX_HEARTS = 3;
const BEST_KEY = 'skyline-runner.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  jump: { type: 'sine', from: 300, to: 700, gain: 0.07, time: 0.15 },
  coin: { type: 'sine', from: 988, to: 1319, gain: 0.09, time: 0.12 },
  hit: { type: 'sawtooth', from: 220, to: 55, gain: 0.13, time: 0.4 },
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
  const keys = new Set(); let actions = 0; let slideHeld = false;
  let touchStartY = null, touchStartT = 0;
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Enter') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') { actions |= 8; slideHeld = true; }
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'ArrowDown' || e.code === 'KeyS') slideHeld = false;
  });
  canvas.addEventListener('touchstart', (e) => { touchStartY = e.touches[0].clientY; touchStartT = performance.now(); }, { passive: true });
  canvas.addEventListener('touchend', (e) => {
    if (touchStartY == null) return;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (dy > 50) { actions |= 8; } // swipe down = slide
    else { actions |= 1; } // tap = jump
    touchStartY = null;
  }, { passive: true });
  canvas.addEventListener('mousedown', () => { actions |= 1; });
  return {
    slideHeld: () => slideHeld || keys.has('ArrowDown') || keys.has('KeyS'),
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
function createWorld(random) {
  const state = {
    player: { y: 500, vy: 0, w: 44, h: 64, onGround: true, jumps: 0, coyote: 0, sliding: false, slideT: 0, inv: 0, runT: 0 },
    hearts: MAX_HEARTS, coins: 0, distance: 0, speed: 330,
    rooftops: [], obstacles: [], coinsList: [], particles: [],
    time: 0, dead: false, flash: 0, banner: 0, bannerText: '',
    stars: [], farBuildings: [], nearBuildings: [], nextSpawnX: 0, hitCooldown: 0,
  };
  for (let i = 0; i < 70; i++) state.stars.push({ x: random() * FIELD.w, y: random() * 240, r: 0.6 + random() * 1.6, tw: random() * TAU });
  for (let i = 0; i < 14; i++) state.farBuildings.push({ x: i * 100 + random() * 40, w: 60 + random() * 60, h: 140 + random() * 180, lit: random() });
  for (let i = 0; i < 10; i++) state.nearBuildings.push({ x: i * 150 + random() * 50, w: 90 + random() * 80, h: 90 + random() * 140 });
  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) { const a = random() * TAU, sp = speed * (0.3 + random() * 0.9); state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.35 + random() * 0.45, max: 0.8, color, r: 1.5 + random() * 3 }); }
  }
  function addRooftop(x, y, w) { state.rooftops.push({ x, y, w, antenna: random() < 0.5, ac: random() < 0.6 }); }
  function spawnPattern(x, roofY) {
    const roll = random();
    if (roll < 0.30) {
      // barrier to jump
      state.obstacles.push({ type: 'barrier', x, y: roofY - 56, w: 34, h: 56 });
      if (random() < 0.6) state.coinsList.push({ x: x + 17, y: roofY - 130, r: 13, got: false });
    } else if (roll < 0.55) {
      // drone to slide under
      state.obstacles.push({ type: 'drone', x, y: roofY - 108, w: 64, h: 38 });
      for (let i = 0; i < 3; i++) state.coinsList.push({ x: x + 8 + i * 30, y: roofY - 22, r: 13, got: false });
    } else if (roll < 0.75) {
      // coin arc over a jump
      for (let i = 0; i < 5; i++) state.coinsList.push({ x: x + i * 34, y: roofY - 90 - Math.sin((i / 4) * Math.PI) * 55, r: 13, got: false });
    } else {
      // coin line + barrier combo
      for (let i = 0; i < 3; i++) state.coinsList.push({ x: x + i * 36, y: roofY - 40, r: 13, got: false });
      state.obstacles.push({ type: 'barrier', x: x + 150, y: roofY - 56, w: 34, h: 56 });
    }
  }
  function extendRooftops() {
    let last = state.rooftops[state.rooftops.length - 1];
    while (!last || last.x + last.w < FIELD.w + 400) {
      const gap = 110 + random() * 110 + Math.min(80, state.distance * 0.004);
      const w = 340 + random() * 320;
      const y = Math.max(470, Math.min(620, (last ? last.y : 560) + (random() * 140 - 70)));
      const x = last ? last.x + last.w + gap : 0;
      addRooftop(x, y, w);
      // spawn a pattern on the new roof, away from its leading edge
      if (w > 420) spawnPattern(x + 220 + random() * (w - 380), y);
      last = state.rooftops[state.rooftops.length - 1];
    }
  }
  function reset() {
    state.player = { y: 500, vy: 0, w: 44, h: 64, onGround: true, jumps: 0, coyote: 0, sliding: false, slideT: 0, inv: 0, runT: 0 };
    state.hearts = MAX_HEARTS; state.coins = 0; state.distance = 0; state.speed = 330;
    state.rooftops = []; state.obstacles = []; state.coinsList = []; state.particles = [];
    state.time = 0; state.dead = false; state.flash = 0; state.banner = 0; state.bannerText = '';
    addRooftop(-100, 560, 900);
    extendRooftops();
    state.player.y = 560 - state.player.h;
  }
  function hurt() {
    if (state.player.inv > 0 || state.dead) return 0;
    state.hearts--; state.player.inv = 1.0; state.flash = 0.35;
    burst(PLAYER_X + 22, state.player.y + 30, '#ff5d7a', 16, 260);
    state.banner = 1.2; state.bannerText = state.hearts > 0 ? 'OUCH!' : '';
    if (state.hearts <= 0) { state.dead = true; return 32; }
    return 8;
  }
  // events: 1 jump, 2 coin, 4 slide, 8 hit, 16 fall, 32 game over
  function step(dt, input) {
    state.time += dt;
    if (state.banner > 0) state.banner -= dt;
    if (state.flash > 0) state.flash -= dt;
    for (const p of state.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 400 * dt; p.life -= dt; }
    state.particles = state.particles.filter((p) => p.life > 0);
    if (state.dead) return 0;
    let events = 0;
    const p = state.player;
    state.speed = Math.min(720, 330 + state.distance * 0.012);
    if (input.running !== false) state.distance += state.speed * dt;
    const dx = state.speed * dt;
    if (p.inv > 0) p.inv -= dt;
    if (p.coyote > 0) p.coyote -= dt;
    if (p.slideT > 0) { p.slideT -= dt; if (p.slideT <= 0) p.sliding = false; }
    p.runT += dt;
    // --- jump / slide ---
    if (input.jump) {
      if (p.onGround || p.coyote > 0) { p.vy = -950; p.onGround = false; p.coyote = 0; p.jumps = 1; p.sliding = false; p.slideT = 0; events |= 1; }
      else if (p.jumps < 2) { p.vy = -860; p.jumps = 2; events |= 1; burst(PLAYER_X + 22, p.y + p.h, '#7df9ff', 8, 160); }
    }
    if (input.slide) {
      if (p.onGround && !p.sliding) { p.sliding = true; p.slideT = 0.55; events |= 4; }
      else if (!p.onGround) p.vy += 900; // slam down
    }
    if (input.slideHeld && p.onGround) { p.sliding = true; p.slideT = Math.max(p.slideT, 0.1); }
    p.h = p.sliding ? 32 : 64;
    // --- vertical physics ---
    p.vy += GRAVITY * dt;
    if (p.vy > 1400) p.vy = 1400;
    const prevBottom = p.y + p.h;
    p.y += p.vy * dt;
    // ground: rooftop under the player
    let ground = null;
    for (const r of state.rooftops) {
      if (PLAYER_X + 8 < r.x + r.w && PLAYER_X + p.w - 8 > r.x) {
        if (prevBottom <= r.y + 1 && p.y + p.h >= r.y && p.vy >= 0) { if (!ground || r.y < ground.y) ground = r; }
      }
    }
    if (ground) {
      p.y = ground.y - p.h; p.vy = 0; p.onGround = true; p.jumps = 0; p.coyote = 0.12;
    } else {
      if (p.onGround) { p.onGround = false; p.coyote = 0.12; }
    }
    // --- scroll world ---
    for (const r of state.rooftops) r.x -= dx;
    for (const o of state.obstacles) o.x -= dx;
    for (const c of state.coinsList) c.x -= dx;
    for (const b of state.farBuildings) { b.x -= dx * 0.25; if (b.x + b.w < -20) { b.x = FIELD.w + random() * 80; b.h = 140 + random() * 180; b.w = 60 + random() * 60; } }
    for (const b of state.nearBuildings) { b.x -= dx * 0.55; if (b.x + b.w < -20) { b.x = FIELD.w + random() * 80; b.h = 90 + random() * 140; b.w = 90 + random() * 80; } }
    state.rooftops = state.rooftops.filter((r) => r.x + r.w > -50);
    state.obstacles = state.obstacles.filter((o) => o.x + o.w > -80);
    state.coinsList = state.coinsList.filter((c) => c.x > -40 && !c.got);
    extendRooftops();
    // --- fell in a gap ---
    if (p.y > FIELD.h + 40) {
      events |= hurt() | 16;
      if (!state.dead) {
        // respawn on the next rooftop ahead
        let target = null;
        for (const r of state.rooftops) if (r.x + r.w > PLAYER_X + 60 && (!target || r.x < target.x)) target = r;
        if (target) { p.y = target.y - p.h; p.vy = 0; p.onGround = true; p.jumps = 0; p.sliding = false; }
        else { p.y = 400; p.vy = 0; }
        p.inv = 1.5;
      }
      return events;
    }
    // --- obstacles ---
    const px1 = PLAYER_X + 6, px2 = PLAYER_X + p.w - 6;
    const py1 = p.y + 4, py2 = p.y + p.h;
    for (let i = state.obstacles.length - 1; i >= 0; i--) {
      const o = state.obstacles[i];
      if (px2 > o.x && px1 < o.x + o.w && py2 > o.y && py1 < o.y + o.h) {
        events |= hurt();
        state.obstacles.splice(i, 1);
        if (state.dead) return events;
      }
    }
    // --- coins ---
    const ccx = PLAYER_X + p.w / 2, ccy = p.y + p.h / 2;
    for (const c of state.coinsList) {
      if (!c.got) {
        const ddx = c.x - ccx, ddy = c.y - ccy;
        if (ddx * ddx + ddy * ddy < 42 * 42) {
          c.got = true; state.coins++; events |= 2;
          burst(c.x, c.y, '#ffd23f', 8, 180);
        }
      }
    }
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
  function drawBuildings(list, color, winColor, baseY) {
    for (const b of list) {
      ctx.fillStyle = color; ctx.fillRect(b.x, baseY - b.h, b.w, b.h);
      ctx.fillStyle = winColor;
      const cols = Math.floor(b.w / 22), rows = Math.floor(b.h / 30);
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        if (((i * 7 + j * 13 + Math.floor(b.x)) % 5) < 2) ctx.fillRect(b.x + 6 + i * 22, baseY - b.h + 10 + j * 30, 10, 14);
      }
    }
  }
  function draw(state, screen, best) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    const sky = ctx.createLinearGradient(0, 0, 0, FIELD.h);
    sky.addColorStop(0, '#1a0b2e'); sky.addColorStop(0.45, '#4c1d95'); sky.addColorStop(0.75, '#c2410c'); sky.addColorStop(1, '#f59e0b');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, cw, ch);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    // sun
    ctx.save(); ctx.shadowColor = '#fb923c'; ctx.shadowBlur = 60;
    ctx.fillStyle = '#fdba74'; ctx.beginPath(); ctx.arc(1020, 430, 64, 0, TAU); ctx.fill(); ctx.restore();
    ctx.fillStyle = '#fff7ed'; ctx.beginPath(); ctx.arc(1020, 430, 44, 0, TAU); ctx.fill();
    // stars
    for (const s of state.stars) {
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(state.time * 0.8 + s.tw));
      ctx.fillStyle = '#e8f4ff'; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // parallax skyline
    drawBuildings(state.farBuildings, '#2e1065', 'rgba(253,186,116,0.5)', 640);
    drawBuildings(state.nearBuildings, '#1e0a3c', 'rgba(253,186,116,0.75)', 660);
    // rooftops
    for (const r of state.rooftops) {
      ctx.fillStyle = '#241534'; ctx.fillRect(r.x, r.y, r.w, FIELD.h - r.y);
      ctx.fillStyle = '#3b2b52'; ctx.fillRect(r.x, r.y, r.w, 10);
      ctx.fillStyle = '#f59e0b'; ctx.fillRect(r.x, r.y + 10, r.w, 3);
      if (r.antenna) {
        ctx.strokeStyle = '#6b7280'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(r.x + r.w * 0.7, r.y); ctx.lineTo(r.x + r.w * 0.7, r.y - 42); ctx.stroke();
        ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(r.x + r.w * 0.7, r.y - 46, 4, 0, TAU); ctx.fill();
      }
      if (r.ac) { ctx.fillStyle = '#4b5563'; ctx.fillRect(r.x + r.w * 0.25, r.y - 18, 34, 18); ctx.fillStyle = '#6b7280'; ctx.fillRect(r.x + r.w * 0.25 + 4, r.y - 22, 26, 4); }
    }
    // coins
    for (const c of state.coinsList) {
      if (c.got) continue;
      ctx.save(); ctx.translate(c.x, c.y);
      ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 12;
      ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(0, 0, c.r, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#fef3c7'; ctx.beginPath(); ctx.arc(0, 0, c.r - 5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#b45309'; ctx.font = `800 13px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('$', 0, 1);
      ctx.restore();
    }
    // obstacles
    for (const o of state.obstacles) {
      if (o.type === 'barrier') {
        ctx.fillStyle = '#7f1d1d'; rr(o.x, o.y, o.w, o.h, 6); ctx.fill();
        ctx.fillStyle = '#fbbf24';
        for (let i = 0; i < 3; i++) ctx.fillRect(o.x + 3, o.y + 8 + i * 18, o.w - 6, 6);
        ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.moveTo(o.x + o.w / 2, o.y - 14); ctx.lineTo(o.x + o.w / 2 + 9, o.y + 2); ctx.lineTo(o.x + o.w / 2 - 9, o.y + 2); ctx.closePath(); ctx.fill();
      } else {
        // drone
        ctx.save(); ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
        const bob = Math.sin(state.time * 6 + o.x * 0.05) * 3;
        ctx.translate(0, bob);
        ctx.fillStyle = '#334155'; rr(-o.w / 2, -12, o.w, 24, 10); ctx.fill();
        ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fca5a5'; ctx.beginPath(); ctx.arc(-14, 0, 3, 0, TAU); ctx.arc(14, 0, 3, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-o.w / 2 - 8, -14); ctx.lineTo(-o.w / 2 + 8, -14); ctx.moveTo(o.w / 2 - 8, -14); ctx.lineTo(o.w / 2 + 8, -14); ctx.stroke();
        ctx.restore();
      }
    }
    // player
    const p = state.player;
    ctx.save();
    if (p.inv > 0 && Math.floor(state.time * 12) % 2 === 0) ctx.globalAlpha = 0.35;
    ctx.translate(PLAYER_X + p.w / 2, p.y + p.h);
    const legSwing = p.onGround ? Math.sin(p.runT * 16) * 8 : 0;
    // legs
    ctx.strokeStyle = '#1e3a5f'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-4, -26); ctx.lineTo(-4 + legSwing, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(4, -26); ctx.lineTo(4 - legSwing, 0); ctx.stroke();
    // body
    ctx.fillStyle = '#0ea5e9'; rr(-16, p.sliding ? -32 : -56, 32, p.sliding ? 22 : 34, 8); ctx.fill();
    // head
    ctx.fillStyle = '#ffd9b0'; ctx.beginPath(); ctx.arc(4, p.sliding ? -38 : -64, 12, 0, TAU); ctx.fill();
    // cap
    ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(4, p.sliding ? -40 : -66, 12, Math.PI, 0); ctx.fill();
    ctx.fillRect(12, p.sliding ? -42 : -68, 12, 4);
    // arm
    ctx.strokeStyle = '#0ea5e9'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(6, p.sliding ? -28 : -48); ctx.lineTo(20, p.sliding ? -20 : -36 + legSwing * 0.4); ctx.stroke();
    ctx.restore();
    // particles
    for (const pt of state.particles) { ctx.globalAlpha = Math.max(0, pt.life / pt.max); ctx.fillStyle = pt.color; ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    drawHud(state, best);
    if (state.banner > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.banner);
      ctx.fillStyle = '#ff5d7a'; ctx.font = `800 40px ${FONT}`; ctx.shadowColor = '#ff5d7a'; ctx.shadowBlur = 14;
      ctx.fillText(state.bannerText, FIELD.w / 2, 300); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    if (state.flash > 0) { ctx.fillStyle = `rgba(255,60,90,${state.flash})`; ctx.fillRect(0, 0, FIELD.w, FIELD.h); }
    if (screen === 'title') drawTitle(state, best);
    if (screen === 'paused') drawPanel('PAUSED', 'Press P or Space to resume');
    if (screen === 'over') drawOver(state, best);
    ctx.restore();
  }
  function drawHud(state, best) {
    const score = Math.floor(state.distance / 10) + state.coins * 25;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fff7ed'; ctx.font = `800 32px ${FONT}`;
    ctx.fillText(`SCORE ${score}`, 24, 42);
    ctx.font = `600 19px ${FONT}`; ctx.fillStyle = '#fde68a';
    ctx.fillText(`BEST ${Math.max(best, score)}   DIST ${Math.floor(state.distance)}m   COINS ${state.coins}`, 24, 70);
    ctx.textAlign = 'right'; ctx.fillStyle = '#ff5d7a'; ctx.font = `800 24px ${FONT}`;
    ctx.fillText('♥'.repeat(Math.max(0, state.hearts)) + '♡'.repeat(Math.max(0, MAX_HEARTS - state.hearts)), FIELD.w - 24, 40);
    ctx.fillStyle = '#fde68a'; ctx.font = `600 17px ${FONT}`;
    ctx.fillText('SPACE / ↑ jump (x2)   •   ↓ slide   •   P pause', FIELD.w - 24, 70);
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(20,6,36,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#2a1245'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(840, 480);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fdba74'; ctx.font = `800 66px ${FONT}`; ctx.shadowColor = '#f59e0b'; ctx.shadowBlur = 24;
    ctx.fillText('SKYLINE RUNNER', FIELD.w / 2, p.y + 98); ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff7ed'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('Sprint the rooftops at dusk. Don\'t look down.', FIELD.w / 2, p.y + 156);
    ctx.fillText('Coins pay 25. The city gets faster the further you run.', FIELD.w / 2, p.y + 190);
    ctx.fillStyle = '#ff8ef5'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('Barriers: jump. Drones: slide. Gaps: jump — or fall.', FIELD.w / 2, p.y + 226);
    ctx.fillStyle = '#fde68a'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('SPACE / ↑ jump (double jump allowed)  •  ↓ slide', FIELD.w / 2, p.y + 282);
    ctx.fillText('Tap to jump, swipe down to slide on mobile  •  P pauses', FIELD.w / 2, p.y + 314);
    ctx.fillText('3 hearts — a hit costs one and gives 1s of mercy', FIELD.w / 2, p.y + 346);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO RUN', FIELD.w / 2, p.y + 398);
    if (best > 0) { ctx.fillStyle = '#fde68a'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 434); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#fff7ed'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#fde68a'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const score = Math.floor(state.distance / 10) + state.coins * 25;
    const p = panel(720, 470); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 62px ${FONT}`; ctx.fillText('WIPED OUT', FIELD.w / 2, p.y + 94);
    ctx.fillStyle = '#fff7ed'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${score}`, FIELD.w / 2, p.y + 166);
    ctx.fillStyle = '#fde68a'; ctx.font = `600 23px ${FONT}`;
    ctx.fillText(`Best ${Math.max(best, score)}  •  ${Math.floor(state.distance)}m  •  ${state.coins} coins`, FIELD.w / 2, p.y + 212);
    ctx.fillText('The rooftops are still there. Run it back.', FIELD.w / 2, p.y + 246);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO RUN AGAIN', FIELD.w / 2, p.y + 314);
    ctx.fillStyle = '#fde68a'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: slide early under drones — the hitbox is taller than it looks.', FIELD.w / 2, p.y + 356);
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
    for (let i = 0; i < 90 / STEP; i++) {
      const input = { jump: i === 30 || i === 150, slide: false, slideHeld: false };
      world.step(STEP, input);
      if (st.dead) break;
    }
    st.coins = 5; st.distance = Math.max(st.distance, 1200);
    // the blind autopilot may have died; the shot is a live play scene
    st.dead = false; st.hearts = MAX_HEARTS; st.player.inv = 0;
    return { screen: SCREEN_PLAY, best: Math.floor(st.distance / 10) + st.coins * 25 };
  }
  const isEnd = name === 'end';
  const limit = isEnd ? 400 : 25;
  for (let i = 0; i < limit / STEP; i++) {
    world.step(STEP, { jump: i % 90 === 0, slide: i % 130 === 0, slideHeld: false });
    if (st.dead) break;
  }
  if (isEnd && !st.dead) { st.hearts = 0; st.dead = true; st.distance = 23400; st.coins = 12; }
  return { screen: st.dead ? SCREEN_OVER : SCREEN_PLAY, best: Math.floor(st.distance / 10) + st.coins * 25 };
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
const scoreOf = () => Math.floor(world.state.distance / 10) + world.state.coins * 25;
window.__state = () => ({ screen: window.__screen ?? 'title', score: scoreOf(), distance: Math.floor(world.state.distance), coins: world.state.coins, hearts: world.state.hearts, speed: Math.round(world.state.speed), dead: world.state.dead });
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
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Running. Jump the barriers, slide under the drones.'); }
  function endGame() { screen = SCREEN_OVER; window.__screen = screen; audio.play('over'); if (scoreOf() > best) { best = scoreOf(); saveBest(best); } announce(`Game over. Score ${scoreOf()}. Best ${best}.`); }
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
        ? { jump: Boolean(actions & 1), slide: Boolean(actions & 8), slideHeld: input.slideHeld(), running: true }
        : { jump: false, slide: false, slideHeld: false, running: false };
      while (acc >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        const ev = world.step(STEP, stepInput);
        if (ev & 1) audio.play('jump');
        if (ev & 2) audio.play('coin');
        if (ev & 8) audio.play('hit');
        if (world.state.dead) endGame();
        acc -= STEP;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Skyline Runner. Press Space or click to run.');
  requestAnimationFrame(frame);
}
