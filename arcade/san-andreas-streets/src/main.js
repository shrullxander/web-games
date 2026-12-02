// SAN ANDREAS STREETS — a top-down open-city homage to the PS2 era.
// Original code, art and text. No Rockstar assets. One file, no libraries,
// no network. ?seed=N fixes the dice. ?shot=start|play|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const WORLD = { w: 3200, h: 2400 };
const BEST_KEY = 'san-andreas-streets.best';
const FONT = '"Courier New", ui-monospace, monospace';
const FONT_UI = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const ROAD_W = 96;
const ROADS_X = [400, 800, 1200, 1600, 2000, 2400, 2800];
const ROADS_Y = [400, 800, 1200, 1600, 2000];
const CAR_TYPES = [
  { name: 'Sedan', color: '#c94f2e', max: 300, accel: 210, turn: 2.6 },
  { name: 'Coupe', color: '#2e7fc9', max: 360, accel: 260, turn: 2.9 },
  { name: 'Pickup', color: '#7a9a3a', max: 270, accel: 190, turn: 2.3 },
  { name: 'Taxi', color: '#f2c200', max: 320, accel: 230, turn: 2.7 },
  { name: 'Muscle', color: '#8a2be2', max: 400, accel: 300, turn: 2.5 },
  { name: 'Van', color: '#b8bcc4', max: 240, accel: 170, turn: 2.1 },
];
const MISSIONS = [
  { title: 'GET A RIDE', text: 'Get in a car and drive to the yellow marker.', target: { x: 2450, y: 550 }, needCar: true, reward: 150 },
  { title: 'PICK UP THE PACKAGE', text: 'Drive to the docks and grab the package.', target: { x: 550, y: 1850 }, needCar: false, reward: 250 },
  { title: 'LOSE THE HEAT', text: 'Reach the safehouse with the cops on your tail.', target: { x: 2850, y: 1950 }, needCar: false, reward: 400 },
];
const FLAVOR = ['Nice ride!', 'Sweet wheels!', 'This one is fast!', 'Vroom vroom!', 'Check out my ride!'];
const POPUP_TIME = 2.4;

function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
function angNorm(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }

const SHAPES = {
  blip: { type: 'square', from: 880, to: 660, gain: 0.06, time: 0.09 },
  pickup: { type: 'sine', from: 660, to: 1320, gain: 0.09, time: 0.14 },
  crash: { type: 'sawtooth', from: 160, to: 40, gain: 0.14, time: 0.3 },
  pass: { type: 'triangle', from: 523, to: 1046, gain: 0.1, time: 0.45 },
  siren: { type: 'square', from: 700, to: 950, gain: 0.045, time: 0.35 },
  wasted: { type: 'sawtooth', from: 220, to: 55, gain: 0.12, time: 0.8 },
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
function createInput() {
  const keys = new Set();
  let actions = 0;
  const touch = { up: false, down: false, left: false, right: false, e: false };
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'Enter') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
    if (e.code === 'KeyE') actions |= 8;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());
  function makeTouchButtons() {
    if (!('ontouchstart' in window)) return;
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:fixed;inset:0;z-index:9000;pointer-events:none;font-family:system-ui,sans-serif;';
    const btn = (label, left, bottom, key) => {
      const b = document.createElement('div');
      b.textContent = label;
      b.style.cssText = `position:absolute;left:${left};bottom:${bottom};width:56px;height:56px;border-radius:50%;background:rgba(0,0,0,.45);border:2px solid rgba(255,255,255,.5);color:#fff;font-size:22px;font-weight:800;display:flex;align-items:center;justify-content:center;pointer-events:auto;user-select:none;-webkit-user-select:none;`;
      const on = (e) => { e.preventDefault(); touch[key] = true; };
      const off = (e) => { e.preventDefault(); touch[key] = false; };
      b.addEventListener('touchstart', on, { passive: false });
      b.addEventListener('touchend', off, { passive: false });
      b.addEventListener('touchcancel', off, { passive: false });
      wrap.appendChild(b);
    };
    btn('▲', '76px', '120px', 'up');
    btn('▼', '76px', '12px', 'down');
    btn('◀', '12px', '66px', 'left');
    btn('▶', '140px', '66px', 'right');
    btn('E', 'calc(100% - 84px)', '66px', 'e');
    document.body.appendChild(wrap);
  }
  makeTouchButtons();
  return {
    touch,
    takeActions() { const a = actions; actions = 0; return a; },
    move() {
      let x = 0, y = 0;
      if (keys.has('ArrowLeft') || keys.has('KeyA') || touch.left) x -= 1;
      if (keys.has('ArrowRight') || keys.has('KeyD') || touch.right) x += 1;
      if (keys.has('ArrowUp') || keys.has('KeyW') || touch.up) y -= 1;
      if (keys.has('ArrowDown') || keys.has('KeyS') || touch.down) y += 1;
      const len = Math.hypot(x, y);
      if (len > 0) { x /= len; y /= len; }
      return { x, y, run: keys.has('ShiftLeft') || keys.has('ShiftRight') };
    },
    up() { return keys.has('ArrowUp') || keys.has('KeyW') || touch.up; },
    down() { return keys.has('ArrowDown') || keys.has('KeyS') || touch.down; },
    left() { return keys.has('ArrowLeft') || keys.has('KeyA') || touch.left; },
    right() { return keys.has('ArrowRight') || keys.has('KeyD') || touch.right; },
  };
}

function createWorld(random) {
  const state = {
    time: 0, clockMin: 12 * 60, money: 0, health: 100, wanted: 0,
    mission: 0, missionsDone: false, popup: '', popupT: 0, banner: '', bannerT: 0,
    crimeT: 0, hurtT: 0, arrest: 0, sirenT: 0, dead: false, endKind: '',
    player: null, car: null, cars: [], peds: [], cops: [], buildings: [], parks: [], trees: [],
    particles: [], cam: { x: 0, y: 0 },
  };
  const BUILD_COLORS = ['#b0713c', '#7a8ba0', '#a05a5a', '#6b7f5e', '#8a7a5a', '#5f6f8a'];
  function onRoad(x, y, margin) {
    for (const rx of ROADS_X) if (Math.abs(x - rx) < ROAD_W / 2 + margin) return true;
    for (const ry of ROADS_Y) if (Math.abs(y - ry) < ROAD_W / 2 + margin) return true;
    return false;
  }
  function buildCity() {
    state.buildings = []; state.parks = []; state.trees = [];
    for (let bx = 0; bx < ROADS_X.length - 1; bx++) {
      for (let by = 0; by < ROADS_Y.length - 1; by++) {
        const x0 = ROADS_X[bx] + ROAD_W / 2 + 14, x1 = ROADS_X[bx + 1] - ROAD_W / 2 - 14;
        const y0 = ROADS_Y[by] + ROAD_W / 2 + 14, y1 = ROADS_Y[by + 1] - ROAD_W / 2 - 14;
        if (random() < 0.16) {
          state.parks.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
          const n = 4 + Math.floor(random() * 4);
          for (let i = 0; i < n; i++) state.trees.push({ x: x0 + 30 + random() * (x1 - x0 - 60), y: y0 + 30 + random() * (y1 - y0 - 60), r: 12 + random() * 8 });
          continue;
        }
        const bw = (x1 - x0) * (0.45 + random() * 0.3), bh = (y1 - y0) * (0.45 + random() * 0.3);
        const bx0 = x0 + (x1 - x0 - bw) / 2, by0 = y0 + (y1 - y0 - bh) / 2;
        state.buildings.push({ x: bx0, y: by0, w: bw, h: bh, color: pick(random, BUILD_COLORS), roof: pick(random, ['#4a3b2e', '#333a45', '#5a4632']) });
        if (random() < 0.5) {
          const bw2 = bw * 0.55, bh2 = bh * 0.5;
          state.buildings.push({ x: bx0 + bw - bw2 + 10, y: by0 + bh - bh2 + 6, w: bw2, h: bh2, color: pick(random, BUILD_COLORS), roof: pick(random, ['#4a3b2e', '#333a45', '#5a4632']) });
        }
      }
    }
  }
  function makeCar(x, y, angle, type, opts) {
    const c = { x, y, angle, speed: 0, type, color: type.color, max: type.max, accel: type.accel, turn: type.turn,
      w: 44, h: 22, driver: !!(opts && opts.driver), traffic: !!(opts && opts.traffic), cop: !!(opts && opts.cop),
      axis: (opts && opts.axis) || 'x', dir: (opts && opts.dir) || 1, cruise: 90 + random() * 50, dead: false };
    if (c.cop) { c.color = '#22252c'; c.max = 330; c.accel = 280; c.turn = 3.1; }
    return c;
  }
  function spawnCars() {
    state.cars = [];
    // parked cars along road edges
    for (let i = 0; i < 14; i++) {
      const rx = pick(random, ROADS_X), ry = pick(random, ROADS_Y);
      const horiz = random() < 0.5;
      const x = horiz ? 200 + random() * (WORLD.w - 400) : rx + (random() < 0.5 ? -ROAD_W / 2 + 16 : ROAD_W / 2 - 16);
      const y = horiz ? ry + (random() < 0.5 ? -ROAD_W / 2 + 16 : ROAD_W / 2 - 16) : 200 + random() * (WORLD.h - 400);
      if (onRoad(x, y, -8)) state.cars.push(makeCar(x, y, horiz ? 0 : Math.PI / 2, pick(random, CAR_TYPES), {}));
    }
    // traffic cars with drivers
    for (let i = 0; i < 12; i++) {
      const horiz = random() < 0.5;
      let x, y, axis, dir;
      if (horiz) { const ry = pick(random, ROADS_Y); dir = random() < 0.5 ? 1 : -1; x = 200 + random() * (WORLD.w - 400); y = ry + (dir > 0 ? 22 : -22); axis = 'x'; }
      else { const rx = pick(random, ROADS_X); dir = random() < 0.5 ? 1 : -1; y = 200 + random() * (WORLD.h - 400); x = rx + (dir > 0 ? -22 : 22); axis = 'y'; }
      const c = makeCar(x, y, axis === 'x' ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2), pick(random, CAR_TYPES), { driver: true, traffic: true, axis, dir });
      c.speed = c.cruise;
      state.cars.push(c);
    }
  }
  function spawnPeds() {
    state.peds = [];
    for (let i = 0; i < 16; i++) {
      const rx = pick(random, ROADS_X), ry = pick(random, ROADS_Y);
      const horiz = random() < 0.5;
      const x = horiz ? 150 + random() * (WORLD.w - 300) : rx + (random() < 0.5 ? -ROAD_W / 2 - 14 : ROAD_W / 2 + 14);
      const y = horiz ? ry + (random() < 0.5 ? -ROAD_W / 2 - 14 : ROAD_W / 2 + 14) : 150 + random() * (WORLD.h - 300);
      state.peds.push({ x, y, angle: random() * TAU, speed: 28 + random() * 26, color: pick(random, ['#e74c3c', '#3498db', '#f1c40f', '#9b59b6', '#1abc9c', '#e67e22']), t: 0, run: false });
    }
  }
  function reset() {
    buildCity(); spawnCars(); spawnPeds();
    state.time = 0; state.clockMin = 12 * 60; state.money = 0; state.health = 100; state.wanted = 0;
    state.mission = 0; state.missionsDone = false; state.popup = ''; state.popupT = 0; state.banner = ''; state.bannerT = 0;
    state.crimeT = 0; state.hurtT = 0; state.arrest = 0; state.sirenT = 0; state.dead = false; state.endKind = '';
    state.cops = []; state.particles = [];
    state.player = { x: 1200, y: 1250, angle: -Math.PI / 2, speed: 0, walkT: 0, inv: 0 };
    state.car = null;
    state.cam = { x: clamp(state.player.x - FIELD.w / 2, 0, WORLD.w - FIELD.w), y: clamp(state.player.y - FIELD.h / 2, 0, WORLD.h - FIELD.h) };
    setPopup('Welcome to Verde City. Find a car!', 3);
  }
  function setPopup(text, t) { state.popup = text; state.popupT = t || POPUP_TIME; }
  function setBanner(text, t) { state.banner = text; state.bannerT = t || 2.6; }
  function burst(x, y, color, n, speed) {
    for (let i = 0; i < n; i++) { const a = random() * TAU, sp = speed * (0.3 + random() * 0.9); state.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.35 + random() * 0.4, max: 0.75, color, r: 2 + random() * 3 }); }
  }
  function addWanted(n, reason) {
    if (state.dead) return;
    state.wanted = clamp(state.wanted + n, 0, 5);
    state.crimeT = 0;
    if (reason) setPopup(reason);
  }
  function circleHitsBuilding(x, y, r) {
    for (const b of state.buildings) {
      const cx = clamp(x, b.x, b.x + b.w), cy = clamp(y, b.y, b.y + b.h);
      if (dist2(x, y, cx, cy) < r * r) return b;
    }
    return null;
  }
  function pushOutOfBuildings(ent, r) {
    for (const b of state.buildings) {
      const cx = clamp(ent.x, b.x, b.x + b.w), cy = clamp(ent.y, b.y, b.y + b.h);
      const dx = ent.x - cx, dy = ent.y - cy, d2 = dx * dx + dy * dy;
      if (d2 < r * r && d2 > 0.01) {
        const d = Math.sqrt(d2);
        ent.x = cx + (dx / d) * r; ent.y = cy + (dy / d) * r;
        return true;
      }
      if (d2 <= 0.01) { ent.x = b.x - r - 1; return true; }
    }
    return false;
  }
  reset();
  return { state, reset, setPopup, setBanner, burst, addWanted, circleHitsBuilding, pushOutOfBuildings, makeCar, onRoad, random };
}

function stepWorld(world, dt, input, audio) {
  const st = world.state, p = st.player;
  if (st.dead) return 0;
  let events = 0;
  st.time += dt;
  st.clockMin = (12 * 60 + Math.floor(st.time)) % (24 * 60);
  if (st.popupT > 0) st.popupT -= dt;
  if (st.bannerT > 0) st.bannerT -= dt;
  if (st.hurtT > 0) st.hurtT -= dt;
  if (p.inv > 0) p.inv -= dt;
  for (const pt of st.particles) { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt; }
  st.particles = st.particles.filter((pt) => pt.life > 0);
  // --- wanted decay ---
  st.crimeT += dt;
  if (st.wanted > 0 && st.crimeT > 14) { st.wanted--; st.crimeT = 0; if (st.wanted === 0) world.setPopup('You lost the heat.'); }
  // --- enter / exit car ---
  if (input.enter) {
    if (st.car) {
      const c = st.car;
      c.speed = 0; c.traffic = false; c.driver = false;
      const side = p.angle + Math.PI / 2;
      p.x = c.x + Math.cos(side) * 34; p.y = c.y + Math.sin(side) * 34;
      p.x = clamp(p.x, 16, WORLD.w - 16); p.y = clamp(p.y, 16, WORLD.h - 16);
      if (world.circleHitsBuilding(p.x, p.y, 12)) { p.x = c.x - Math.cos(side) * 34; p.y = c.y - Math.sin(side) * 34; }
      st.car = null; audio.play('blip');
    } else {
      let best = null, bd = 50 * 50;
      for (const c of st.cars) { const d = dist2(p.x, p.y, c.x, c.y); if (d < bd) { bd = d; best = c; } }
      if (best) {
        if (best.driver) {
          // jack it: driver flees on foot, cops notice
          st.peds.push({ x: best.x + 30, y: best.y, angle: 0, speed: 90, color: '#ecf0f1', t: 0, run: true });
          best.driver = false; best.traffic = false;
          world.addWanted(1, 'Car jacked! The cops are onto you!');
          audio.play('siren');
        } else {
          world.setPopup(pick(world.random, FLAVOR));
        }
        st.car = best; best.speed = 0; p.angle = best.angle;
        audio.play('blip'); events |= 1;
      }
    }
  }
  // --- player movement ---
  if (st.car) {
    const c = st.car;
    const fwd = input.up ? 1 : 0, back = input.down ? 1 : 0;
    if (fwd) c.speed += c.accel * dt;
    else if (back) c.speed -= (c.speed > 0 ? c.accel * 1.1 : c.accel * 0.55) * dt;
    else c.speed -= Math.sign(c.speed) * Math.min(Math.abs(c.speed), 140 * dt);
    c.speed = clamp(c.speed, -c.max * 0.45, c.max);
    const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    if (Math.abs(c.speed) > 5) c.angle += steer * c.turn * (c.speed > 0 ? 1 : -1) * Math.min(1, Math.abs(c.speed) / 120) * dt;
    const nx = c.x + Math.cos(c.angle) * c.speed * dt, ny = c.y + Math.sin(c.angle) * c.speed * dt;
    c.x = clamp(nx, 20, WORLD.w - 20); c.y = clamp(ny, 20, WORLD.h - 20);
    if (world.pushOutOfBuildings(c, 20)) { if (Math.abs(c.speed) > 200) { hurt(4); world.burst(c.x, c.y, '#ffb454', 10, 200); audio.play('crash'); } c.speed *= -0.25; }
    p.x = c.x; p.y = c.y; p.angle = c.angle;
    // run over pedestrians
    for (let i = st.peds.length - 1; i >= 0; i--) {
      const pd = st.peds[i];
      if (Math.abs(c.speed) > 40 && dist2(c.x, c.y, pd.x, pd.y) < 30 * 30) {
        world.burst(pd.x, pd.y, '#ff5d7a', 14, 260);
        st.peds.splice(i, 1);
        world.addWanted(1, 'Pedestrian down!'); audio.play('crash'); events |= 8;
        respawnPed();
      }
    }
    // cop rams
    for (const cop of st.cops) {
      if (dist2(c.x, c.y, cop.x, cop.y) < 44 * 44) {
        hurt(5); c.speed *= 0.6; audio.play('crash');
        cop.x += Math.cos(cop.angle) * -20; cop.y += Math.sin(cop.angle) * -20;
      }
    }
  } else {
    const mv = input.move();
    const spd = mv.run ? 265 : 170;
    p.x = clamp(p.x + mv.x * spd * dt, 16, WORLD.w - 16);
    p.y = clamp(p.y + mv.y * spd * dt, 16, WORLD.h - 16);
    if (mv.x !== 0 || mv.y !== 0) { p.angle = Math.atan2(mv.y, mv.x); p.walkT += dt; }
    world.pushOutOfBuildings(p, 12);
    // run over by traffic
    if (st.hurtT <= 0) {
      for (const c of st.cars) {
        if (c.traffic && Math.abs(c.speed) > 60 && dist2(p.x, p.y, c.x, c.y) < 30 * 30) {
          hurt(12); world.burst(p.x, p.y, '#ff5d7a', 12, 240); audio.play('crash');
          p.x += Math.cos(c.angle) * 30; p.y += Math.sin(c.angle) * 30;
          break;
        }
      }
    }
    // cop arrest
    let nearCop = false;
    for (const cop of st.cops) {
      if (dist2(p.x, p.y, cop.x, cop.y) < 34 * 34) { nearCop = true; st.arrest += dt * 1.1; if (st.arrest >= 1.2) { busted(); } break; }
    }
    if (!nearCop) st.arrest = Math.max(0, st.arrest - dt * 0.8);
    if (st.arrest > 0.25 && !st.dead) world.setPopup('The cops are grabbing you — RUN!', 0.4);
  }
  // --- traffic AI ---
  for (const c of st.cars) {
    if (!c.traffic || c === st.car) continue;
    // slow for a car ahead
    let ahead = false;
    for (const o of st.cars) {
      if (o === c) continue;
      const dx = o.x - c.x, dy = o.y - c.y;
      const along = dx * Math.cos(c.angle) + dy * Math.sin(c.angle);
      const side = Math.abs(-dx * Math.sin(c.angle) + dy * Math.cos(c.angle));
      if (along > 0 && along < 70 && side < 26) { ahead = true; break; }
    }
    const target = ahead ? 0 : c.cruise;
    c.speed += clamp(target - c.speed, -260 * dt, 160 * dt);
    c.x += Math.cos(c.angle) * c.speed * dt;
    c.y += Math.sin(c.angle) * c.speed * dt;
    if (world.pushOutOfBuildings(c, 20)) c.speed *= -0.2;
    // turn at intersections
    const nearX = ROADS_X.find((rx) => Math.abs(c.x - rx) < 26 && c.axis === 'y');
    const nearY = ROADS_Y.find((ry) => Math.abs(c.y - ry) < 26 && c.axis === 'x');
    if ((nearX !== undefined || nearY !== undefined) && world.random() < 0.008) {
      if (c.axis === 'x' && nearX !== undefined) {
        c.axis = 'y'; c.dir = world.random() < 0.5 ? 1 : -1;
        c.y = nearY !== undefined ? nearY : c.y;
        c.x = nearX + (c.dir > 0 ? -22 : 22);
        c.angle = c.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else if (c.axis === 'y' && nearY !== undefined) {
        c.axis = 'x'; c.dir = world.random() < 0.5 ? 1 : -1;
        c.x = nearX !== undefined ? nearX : c.x;
        c.y = nearY + (c.dir > 0 ? 22 : -22);
        c.angle = c.dir > 0 ? 0 : Math.PI;
      }
    }
    // wrap around the map edges
    if (c.x < 60) c.x = WORLD.w - 70; if (c.x > WORLD.w - 60) c.x = 70;
    if (c.y < 60) c.y = WORLD.h - 70; if (c.y > WORLD.h - 60) c.y = 70;
  }
  // --- police AI ---
  const wantCops = Math.min(st.wanted, 3);
  while (st.cops.length < wantCops) {
    const a = world.random() * TAU, r = 420 + world.random() * 200;
    let x = clamp(p.x + Math.cos(a) * r, 60, WORLD.w - 60), y = clamp(p.y + Math.sin(a) * r, 60, WORLD.h - 60);
    const rx = ROADS_X.reduce((best, v) => (Math.abs(v - x) < Math.abs(best - x) ? v : best), ROADS_X[0]);
    const ry = ROADS_Y.reduce((best, v) => (Math.abs(v - y) < Math.abs(best - y) ? v : best), ROADS_Y[0]);
    if (Math.abs(x - rx) < Math.abs(y - ry)) x = rx; else y = ry;
    const cop = world.makeCar(x, y, 0, CAR_TYPES[0], { cop: true });
    cop.speed = 120;
    st.cops.push(cop);
  }
  while (st.cops.length > wantCops) st.cops.pop();
  for (const cop of st.cops) {
    const want = Math.atan2(p.y - cop.y, p.x - cop.x);
    const diff = angNorm(want - cop.angle);
    cop.angle += clamp(diff, -2.8 * dt, 2.8 * dt);
    cop.speed = clamp(cop.speed + 240 * dt, 0, 190 + st.wanted * 30);
    cop.x = clamp(cop.x + Math.cos(cop.angle) * cop.speed * dt, 20, WORLD.w - 20);
    cop.y = clamp(cop.y + Math.sin(cop.angle) * cop.speed * dt, 20, WORLD.h - 20);
    world.pushOutOfBuildings(cop, 20);
  }
  if (st.wanted > 0) {
    st.sirenT -= dt;
    if (st.sirenT <= 0) { st.sirenT = 2.2; audio.play('siren'); }
  }
  // --- pedestrians ---
  for (const pd of st.peds) {
    pd.t += dt;
    if (pd.t > 3 + world.random() * 3) {
      pd.t = 0;
      pd.angle = world.random() < 0.7 ? Math.round(world.random() * 4) * (Math.PI / 2) : world.random() * TAU;
    }
    const nx = pd.x + Math.cos(pd.angle) * pd.speed * dt, ny = pd.y + Math.sin(pd.angle) * pd.speed * dt;
    if (!world.circleHitsBuilding(nx, ny, 10) && nx > 30 && nx < WORLD.w - 30 && ny > 30 && ny < WORLD.h - 30) { pd.x = nx; pd.y = ny; }
    else pd.angle += Math.PI / 2;
  }
  if (st.peds.length < 14 && world.random() < 0.01) respawnPed();
  // --- health regen ---
  if (st.hurtT <= 0 && st.health < 100) st.health = Math.min(100, st.health + 2 * dt);
  // --- missions ---
  if (!st.missionsDone && !st.dead) {
    const m = MISSIONS[st.mission];
    const d = Math.sqrt(dist2(p.x, p.y, m.target.x, m.target.y));
    if (d < 55 && (!m.needCar || st.car)) {
      st.money += m.reward;
      audio.play('pass');
      world.setBanner(`MISSION PASSED  +$${m.reward}`, 2.6);
      events |= 16;
      if (st.mission === 1) { world.addWanted(2, 'The cops are onto you!'); audio.play('siren'); }
      st.mission++;
      if (st.mission >= MISSIONS.length) {
        st.missionsDone = true; st.wanted = 0; st.crimeT = 0;
        world.setBanner('ALL MISSIONS COMPLETE — free roam!', 3.5);
      }
    }
  }
  // --- camera ---
  const tx = clamp(p.x - FIELD.w / 2, 0, WORLD.w - FIELD.w), ty = clamp(p.y - FIELD.h / 2, 0, WORLD.h - FIELD.h);
  st.cam.x += (tx - st.cam.x) * Math.min(1, 8 * dt);
  st.cam.y += (ty - st.cam.y) * Math.min(1, 8 * dt);
  return events;

  function hurt(n) {
    if (st.dead || st.hurtT > 0) return;
    st.health -= n; st.hurtT = 0.7; st.crimeT = 0;
    if (st.health <= 0) { st.health = 0; wasted(); }
  }
  function wasted() {
    st.dead = true; st.endKind = 'wasted'; audio.play('wasted');
  }
  function busted() {
    st.dead = true; st.endKind = 'busted'; audio.play('wasted');
  }
  function respawnPed() {
    const rx = pick(world.random, ROADS_X), ry = pick(world.random, ROADS_Y);
    const horiz = world.random() < 0.5;
    const x = horiz ? 150 + world.random() * (WORLD.w - 300) : rx + (world.random() < 0.5 ? -ROAD_W / 2 - 14 : ROAD_W / 2 + 14);
    const y = horiz ? ry + (world.random() < 0.5 ? -ROAD_W / 2 - 14 : ROAD_W / 2 + 14) : 150 + world.random() * (WORLD.h - 300);
    st.peds.push({ x, y, angle: world.random() * TAU, speed: 28 + world.random() * 26, color: pick(world.random, ['#e74c3c', '#3498db', '#f1c40f', '#9b59b6', '#1abc9c', '#e67e22']), t: 0, run: false });
  }
}

function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const mini = document.createElement('canvas');
  mini.width = 208; mini.height = 156;
  const mctx = mini.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function drawCar(c, isPlayer) {
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; rr(-22 + 3, -11 + 4, 44, 22, 6); ctx.fill();
    ctx.fillStyle = c.color; rr(-22, -11, 44, 22, 6); ctx.fill();
    ctx.fillStyle = 'rgba(20,30,45,0.85)'; rr(-4, -9, 16, 18, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; rr(12, -8, 6, 16, 2); ctx.fill();
    ctx.fillStyle = '#111'; ctx.fillRect(-20, -13, 8, 4); ctx.fillRect(-20, 9, 8, 4); ctx.fillRect(12, -13, 8, 4); ctx.fillRect(12, 9, 8, 4);
    if (c.cop) {
      ctx.fillStyle = '#f8fafc'; ctx.fillRect(-22, -11, 44, 22); ctx.fillStyle = '#111827'; rr(-22, -11, 44, 22, 6); ctx.fill();
      ctx.fillStyle = '#f8fafc'; ctx.fillRect(-8, -11, 16, 22);
      const blink = Math.floor(performance.now() / 280) % 2 === 0;
      ctx.fillStyle = blink ? '#ef4444' : '#3b82f6'; ctx.fillRect(-8, -11, 8, 6);
      ctx.fillStyle = blink ? '#3b82f6' : '#ef4444'; ctx.fillRect(0, -11, 8, 6);
      ctx.fillStyle = 'rgba(20,30,45,0.85)'; rr(-4, -9, 16, 18, 3); ctx.fill();
    }
    if (isPlayer) { ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 3; rr(-24, -13, 48, 26, 8); ctx.stroke(); }
    ctx.restore();
  }
  function drawPed(pd, t) {
    ctx.save(); ctx.translate(pd.x, pd.y);
    const bob = pd.run ? Math.sin(t * 14) * 3 : Math.sin(t * 6) * 1.5;
    ctx.fillStyle = '#1f2937'; ctx.beginPath(); ctx.arc(0, 4 + bob * 0.3, 7, 0, TAU); ctx.fill();
    ctx.fillStyle = pd.color; ctx.beginPath(); ctx.arc(0, -2, 8, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd9b0'; ctx.beginPath(); ctx.arc(0, -8, 5, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function drawPlayer(p, t) {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.angle);
    const swing = Math.sin(p.walkT * 12) * 4;
    ctx.strokeStyle = '#1e3a5f'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(-3 + swing, 8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(3, 0); ctx.lineTo(3 - swing, 8); ctx.stroke();
    ctx.fillStyle = '#f5f5f5'; rr(-8, -8, 16, 14, 5); ctx.fill();
    ctx.fillStyle = '#ffd9b0'; ctx.beginPath(); ctx.arc(6, -1, 5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff8c1a'; ctx.beginPath(); ctx.arc(6, -2, 5, Math.PI, 0); ctx.fill();
    ctx.fillRect(10, -3, 6, 3);
    ctx.restore();
  }
  function drawMinimap(st) {
    const sx = mini.width / WORLD.w, sy = mini.height / WORLD.h;
    mctx.fillStyle = '#101018'; mctx.fillRect(0, 0, mini.width, mini.height);
    mctx.fillStyle = '#3a3f4a';
    for (const rx of ROADS_X) mctx.fillRect(rx * sx - 3, 0, 6, mini.height);
    for (const ry of ROADS_Y) mctx.fillRect(0, ry * sy - 3, mini.width, 6);
    mctx.fillStyle = '#2f5d33';
    for (const pk of st.parks) mctx.fillRect(pk.x * sx, pk.y * sy, pk.w * sx, pk.h * sy);
    if (!st.missionsDone) {
      const m = MISSIONS[st.mission];
      const pulse = 3 + Math.sin(st.time * 5) * 1.5;
      mctx.fillStyle = '#ffd23f';
      mctx.beginPath(); mctx.arc(m.target.x * sx, m.target.y * sy, pulse + 2, 0, TAU); mctx.fill();
    }
    for (const c of st.cars) { mctx.fillStyle = c.cop ? '#3b82f6' : '#9aa0a8'; mctx.fillRect(c.x * sx - 1.5, c.y * sy - 1.5, 3, 3); }
    for (const cop of st.cops) { mctx.fillStyle = Math.floor(st.time * 4) % 2 ? '#ef4444' : '#3b82f6'; mctx.beginPath(); mctx.arc(cop.x * sx, cop.y * sy, 3, 0, TAU); mctx.fill(); }
    const p = st.player;
    mctx.fillStyle = '#fff';
    mctx.beginPath(); mctx.moveTo(p.x * sx + 5 * Math.cos(p.angle), p.y * sy + 5 * Math.sin(p.angle));
    mctx.lineTo(p.x * sx + 4 * Math.cos(p.angle + 2.5), p.y * sy + 4 * Math.sin(p.angle + 2.5));
    mctx.lineTo(p.x * sx + 4 * Math.cos(p.angle - 2.5), p.y * sy + 4 * Math.sin(p.angle - 2.5));
    mctx.closePath(); mctx.fill();
  }
  function drawHud(st, best) {
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    // health bar (below the back link)
    ctx.fillStyle = 'rgba(0,0,0,0.55)'; rr(16, 44, 220, 26, 6); ctx.fill();
    ctx.fillStyle = st.health > 50 ? '#3dff7a' : st.health > 25 ? '#ffb454' : '#ff4d4d';
    rr(20, 48, 212 * (st.health / 100), 18, 4); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `800 15px ${FONT}`; ctx.fillText(`HP ${Math.ceil(st.health)}`, 24, 62);
    // money
    ctx.fillStyle = '#3dff7a'; ctx.font = `800 30px ${FONT}`;
    ctx.fillText(`$${st.money.toLocaleString('en-US')}`, 16, 106);
    // wanted stars top right
    ctx.textAlign = 'right';
    ctx.font = `800 30px ${FONT}`;
    for (let i = 0; i < 5; i++) { ctx.fillStyle = i < st.wanted ? '#ffd23f' : 'rgba(255,255,255,0.25)'; ctx.fillText('★', FIELD.w - 16 - i * 34, 44); }
    // clock
    const hh = String(Math.floor(st.clockMin / 60)).padStart(2, '0'), mm = String(st.clockMin % 60).padStart(2, '0');
    ctx.fillStyle = '#fff'; ctx.font = `800 22px ${FONT}`; ctx.fillText(`${hh}:${mm}`, FIELD.w - 16, 76);
    if (best > 0) { ctx.fillStyle = '#fde68a'; ctx.font = `600 15px ${FONT}`; ctx.fillText(`BEST $${best.toLocaleString('en-US')}`, FIELD.w - 16, 100); }
    // mission line
    if (!st.missionsDone) {
      const m = MISSIONS[st.mission];
      const d = Math.round(Math.sqrt(dist2(st.player.x, st.player.y, m.target.x, m.target.y)) / 10);
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; rr(FIELD.w / 2 - 330, 12, 660, 52, 8); ctx.fill();
      ctx.fillStyle = '#ffd23f'; ctx.font = `800 20px ${FONT}`;
      ctx.fillText(m.title, FIELD.w / 2, 34);
      ctx.fillStyle = '#fff'; ctx.font = `600 15px ${FONT_UI}`;
      ctx.fillText(`${m.text}  •  ${d}m`, FIELD.w / 2, 54);
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#3dff7a'; ctx.font = `800 18px ${FONT}`;
      ctx.fillText('FREE ROAM — press R to replay the missions', FIELD.w / 2, 36);
    }
    // popup
    if (st.popupT > 0 && st.popup) {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, st.popupT);
      ctx.fillStyle = '#fff'; ctx.font = `800 24px ${FONT}`;
      ctx.fillText(st.popup, FIELD.w / 2, FIELD.h - 190);
      ctx.globalAlpha = 1;
    }
    // banner
    if (st.bannerT > 0 && st.banner) {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, st.bannerT);
      ctx.fillStyle = '#ffd23f'; ctx.font = `800 34px ${FONT}`;
      ctx.shadowColor = '#ff8c1a'; ctx.shadowBlur = 16;
      ctx.fillText(st.banner, FIELD.w / 2, 150); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    // minimap
    drawMinimap(st);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 3;
    ctx.strokeRect(FIELD.w - mini.width - 14, FIELD.h - mini.height - 14, mini.width, mini.height);
    ctx.drawImage(mini, FIELD.w - mini.width - 14, FIELD.h - mini.height - 14);
    ctx.restore();
    // controls hint
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.font = `600 14px ${FONT_UI}`;
    ctx.fillText(st.car ? 'WASD drive • E exit car • P pause' : 'WASD walk • Shift run • E enter car • P pause', 16, FIELD.h - 16);
    // nearest car hint
    if (!st.car) {
      let bd = 50 * 50;
      for (const c of st.cars) { const d = dist2(st.player.x, st.player.y, c.x, c.y); if (d < bd) bd = d; }
      if (bd < 50 * 50) {
        ctx.textAlign = 'center'; ctx.fillStyle = '#ffd23f'; ctx.font = `800 20px ${FONT}`;
        ctx.fillText('PRESS E TO ENTER', FIELD.w / 2, FIELD.h - 220);
      }
    }
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(10,8,6,0.6)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#1c1712'; rr(x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = '#ff8c1a'; ctx.lineWidth = 3; rr(x, y, w, h, 14); ctx.stroke();
    return { x, y };
  }
  function drawLoading(st, progress) {
    ctx.fillStyle = '#141210'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff8c1a'; ctx.font = `800 54px ${FONT}`;
    ctx.fillText('SAN ANDREAS STREETS', FIELD.w / 2, FIELD.h / 2 - 60);
    ctx.fillStyle = '#1fb6a6'; ctx.font = `800 22px ${FONT}`;
    ctx.fillText('VERDE CITY', FIELD.w / 2, FIELD.h / 2 - 24);
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; rr(FIELD.w / 2 - 220, FIELD.h / 2 + 10, 440, 22, 6); ctx.fill();
    ctx.fillStyle = '#ff8c1a'; rr(FIELD.w / 2 - 220, FIELD.h / 2 + 10, 440 * clamp(progress, 0, 1), 22, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `600 18px ${FONT_UI}`;
    ctx.fillText('LOADING...', FIELD.w / 2, FIELD.h / 2 + 64);
  }
  function drawTitle(st, best) {
    ctx.fillStyle = '#141210'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    // sunset stripes
    ctx.fillStyle = '#ff8c1a'; ctx.fillRect(0, 96, FIELD.w, 10);
    ctx.fillStyle = '#1fb6a6'; ctx.fillRect(0, 112, FIELD.w, 6);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff8c1a'; ctx.font = `800 64px ${FONT}`;
    ctx.fillText('SAN ANDREAS', FIELD.w / 2, 220);
    ctx.fillStyle = '#fff'; ctx.font = `800 64px ${FONT}`;
    ctx.fillText('STREETS', FIELD.w / 2, 292);
    ctx.fillStyle = '#1fb6a6'; ctx.font = `800 22px ${FONT}`;
    ctx.fillText('VERDE CITY — AN OPEN-CITY HOMAGE TO THE PS2 ERA', FIELD.w / 2, 340);
    ctx.fillStyle = '#fff'; ctx.font = `600 20px ${FONT_UI}`;
    ctx.fillText('Steal a car. Run the missions. Lose the cops.', FIELD.w / 2, 392);
    ctx.fillStyle = '#fde68a'; ctx.font = `600 19px ${FONT_UI}`;
    ctx.fillText('WASD / arrows — walk & drive    •    E — enter / exit car', FIELD.w / 2, 436);
    ctx.fillText('Shift — run    •    P — pause    •    R — restart missions', FIELD.w / 2, 466);
    ctx.fillStyle = '#3dff7a'; ctx.font = `800 26px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO PLAY', FIELD.w / 2, 530);
    if (best > 0) { ctx.fillStyle = '#fde68a'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST $${best.toLocaleString('en-US')}`, FIELD.w / 2, 572); }
    ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.font = `600 14px ${FONT_UI}`;
    ctx.fillText('Original fan homage. Not affiliated with Rockstar Games.', FIELD.w / 2, FIELD.h - 24);
  }
  function drawEnd(st, best) {
    const wasted = st.endKind === 'wasted';
    ctx.fillStyle = 'rgba(20,20,20,0.55)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    ctx.textAlign = 'center';
    ctx.fillStyle = wasted ? '#b8bcc4' : '#7db4ff'; ctx.font = `800 110px ${FONT}`;
    ctx.shadowColor = '#000'; ctx.shadowBlur = 24;
    ctx.fillText(wasted ? 'WASTED' : 'BUSTED', FIELD.w / 2, FIELD.h / 2 - 10); ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff'; ctx.font = `600 22px ${FONT_UI}`;
    ctx.fillText(wasted ? 'You got wasted. The city keeps moving without you.' : 'The cops got you. $100 bail — the city keeps moving.', FIELD.w / 2, FIELD.h / 2 + 44);
    ctx.fillStyle = '#fde68a'; ctx.font = `600 20px ${FONT}`;
    ctx.fillText(`MONEY $${st.money.toLocaleString('en-US')}   •   BEST $${best.toLocaleString('en-US')}`, FIELD.w / 2, FIELD.h / 2 + 84);
    ctx.fillStyle = '#3dff7a'; ctx.font = `800 26px ${FONT}`;
    ctx.fillText('PRESS SPACE TO GET BACK OUT THERE', FIELD.w / 2, FIELD.h / 2 + 140);
  }
  function draw(state, screen, best, loadProgress) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    if (screen === 'loading') { drawLoading(state, loadProgress); ctx.restore(); return; }
    if (screen === 'title') { drawTitle(state, best); ctx.restore(); return; }
    const st = state, cam = st.cam;
    // ground
    ctx.fillStyle = '#2e3238'; ctx.fillRect(0, 0, cw, ch);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    ctx.save();
    ctx.translate(-cam.x, -cam.y);
    ctx.beginPath(); ctx.rect(cam.x, cam.y, FIELD.w, FIELD.h); ctx.clip();
    // blocks / grass base
    ctx.fillStyle = '#4a5d3a'; ctx.fillRect(0, 0, WORLD.w, WORLD.h);
    // sidewalks + roads
    for (const rx of ROADS_X) { ctx.fillStyle = '#8f959e'; ctx.fillRect(rx - ROAD_W / 2 - 14, 0, ROAD_W + 28, WORLD.h); }
    for (const ry of ROADS_Y) { ctx.fillStyle = '#8f959e'; ctx.fillRect(0, ry - ROAD_W / 2 - 14, WORLD.w, ROAD_W + 28); }
    for (const rx of ROADS_X) { ctx.fillStyle = '#3a3f4a'; ctx.fillRect(rx - ROAD_W / 2, 0, ROAD_W, WORLD.h); }
    for (const ry of ROADS_Y) { ctx.fillStyle = '#3a3f4a'; ctx.fillRect(0, ry - ROAD_W / 2, WORLD.w, ROAD_W); }
    // lane dashes
    ctx.fillStyle = '#f2c200';
    for (const rx of ROADS_X) for (let y = 40; y < WORLD.h; y += 80) ctx.fillRect(rx - 3, y, 6, 36);
    for (const ry of ROADS_Y) for (let x = 40; x < WORLD.w; x += 80) ctx.fillRect(x, ry - 3, 36, 6);
    // parks
    for (const pk of st.parks) { ctx.fillStyle = '#5da24a'; ctx.fillRect(pk.x, pk.y, pk.w, pk.h); ctx.fillStyle = '#4a8a3c'; ctx.fillRect(pk.x + 8, pk.y + 8, pk.w - 16, pk.h - 16); }
    for (const t of st.trees) { ctx.fillStyle = '#2f6b2f'; ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, TAU); ctx.fill(); ctx.fillStyle = '#4a8a3c'; ctx.beginPath(); ctx.arc(t.x - 3, t.y - 3, t.r * 0.6, 0, TAU); ctx.fill(); }
    // buildings
    for (const b of st.buildings) {
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(b.x + 6, b.y + 8, b.w, b.h);
      ctx.fillStyle = b.color; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = b.roof; ctx.fillRect(b.x + 6, b.y + 6, b.w - 12, b.h - 12);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      const cols = Math.floor(b.w / 34), rows = Math.floor(b.h / 34);
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        if ((i * 3 + j * 5) % 4 !== 0) ctx.fillRect(b.x + 12 + i * 34, b.y + 12 + j * 34, 14, 12);
      }
    }
    // mission marker
    if (!st.missionsDone) {
      const m = MISSIONS[st.mission];
      const pulse = 1 + Math.sin(st.time * 5) * 0.12;
      ctx.save(); ctx.translate(m.target.x, m.target.y); ctx.scale(pulse, pulse);
      ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, 0, 34, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(255,210,63,0.25)'; ctx.beginPath(); ctx.arc(0, 0, 34, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(0, 0, 10, 0, TAU); ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(255,210,63,0.25)'; ctx.fillRect(m.target.x - 3, m.target.y - 260, 6, 260);
    }
    // parked + traffic cars
    for (const c of st.cars) drawCar(c, c === st.car);
    // cops
    for (const cop of st.cops) drawCar(cop, false);
    // pedestrians
    for (const pd of st.peds) drawPed(pd, st.time);
    // player
    if (!st.car) drawPlayer(st.player, st.time);
    // particles
    for (const pt of st.particles) { ctx.globalAlpha = Math.max(0, pt.life / pt.max); ctx.fillStyle = pt.color; ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.r, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = 1;
    ctx.restore();
    drawHud(st, best);
    if (screen === 'paused') {
      ctx.fillStyle = 'rgba(10,8,6,0.6)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
      const p = panel(560, 220); ctx.textAlign = 'center';
      ctx.fillStyle = '#fff'; ctx.font = `800 52px ${FONT}`; ctx.fillText('PAUSED', FIELD.w / 2, p.y + 96);
      ctx.fillStyle = '#fde68a'; ctx.font = `600 22px ${FONT_UI}`; ctx.fillText('Press P or Space to resume', FIELD.w / 2, p.y + 148);
    }
    if (screen === 'wasted' || screen === 'busted') drawEnd(st, best);
    ctx.restore();
  }
  return { draw };
}

// --- screenshots ------------------------------------------------------------
const SCREEN_LOADING = 'loading', SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_WASTED = 'wasted', SCREEN_BUSTED = 'busted';
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  if (name === 'play') {
    // put the player in a parked car and drive for two seconds
    let car = null;
    for (const c of st.cars) { if (!c.traffic && !c.driver) { car = c; break; } }
    if (car) { st.car = car; car.speed = 0; st.player.x = car.x; st.player.y = car.y; }
    st.money = 150;
    const fake = { enter: false, up: () => true, down: () => false, left: () => false, right: () => false, move: () => ({ x: 0, y: 0, run: false }) };
    const audio = { play: () => {} };
    for (let i = 0; i < 120; i++) {
      fake.right = () => i % 80 < 40;
      fake.left = () => !(i % 80 < 40);
      stepWorld(world, STEP, fake, audio);
      if (st.dead) break;
    }
    st.dead = false; st.health = 100;
    return { screen: SCREEN_PLAY, best: 150 };
  }
  // end: wasted screen
  st.health = 0; st.dead = true; st.endKind = 'wasted'; st.money = 250;
  return { screen: SCREEN_WASTED, best: 250 };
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
window.__state = () => ({ screen: window.__screen ?? 'title', money: world.state.money, health: Math.round(world.state.health), wanted: world.state.wanted, mission: world.state.missionsDone ? 3 : world.state.mission, inCar: !!world.state.car, x: Math.round(world.state.player.x), y: Math.round(world.state.player.y), speed: Math.round(world.state.car ? world.state.car.speed : 0), dead: world.state.dead });
window.__world = world;
if (shot) {
  const scene = stageShot(shot, world);
  window.__screen = scene.screen;
  let painted = 0;
  (function paint() { renderer.draw(world.state, scene.screen, scene.best, 1); if (++painted < 2) requestAnimationFrame(paint); else window.__shotReady = true; })();
} else {
  const input = createInput(canvas);
  let screen = SCREEN_LOADING, best = readBest(), acc = 0, last = performance.now(), loadT = 0;
  let prevTouchE = false;
  window.__screen = screen;
  const announce = (m) => { status.textContent = m; };
  function startGame() { world.reset(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Verde City. Find a car, run the missions, lose the cops.'); }
  function respawn() {
    const st = world.state;
    const kind = st.endKind;
    st.money = Math.max(0, st.money - 100);
    st.health = 100; st.wanted = 0; st.arrest = 0; st.dead = false; st.endKind = '';
    st.car = null;
    st.player.x = 1200; st.player.y = 400; st.player.angle = 0;
    st.cops = [];
    screen = SCREEN_PLAY; window.__screen = screen;
    world.setPopup(kind === 'busted' ? 'Out on bail. $100 poorer.' : 'Patched up at the hospital. $100 poorer.', 3);
    announce('Back on the streets.');
  }
  function endGame() {
    const st = world.state;
    screen = st.endKind === 'busted' ? SCREEN_BUSTED : SCREEN_WASTED;
    window.__screen = screen;
    audio.play('wasted');
    if (st.money > best) { best = st.money; saveBest(best); }
    announce(st.endKind === 'busted' ? 'Busted. Press Space to get back out there.' : 'Wasted. Press Space to get back out there.');
  }
  function restartMissions() {
    const keep = world.state.money;
    world.reset();
    world.state.money = keep;
    announce('Missions restarted. Drive to the yellow marker.');
  }
  function frame(now) {
    requestAnimationFrame(frame);
    acc += Math.min((now - last) / 1000, 0.25); last = now;
    let actions = input.takeActions();
    const te = input.touch.e;
    if (te && !prevTouchE) actions |= 8;
    prevTouchE = te;
    if (actions & 1) audio.unlock();
    if (screen === SCREEN_LOADING) {
      loadT += acc;
      if ((actions & 1) || loadT >= 1.0) { screen = SCREEN_TITLE; window.__screen = screen; announce('San Andreas Streets. Press Space to play.'); }
      renderer.draw(world.state, screen, best, clamp(loadT / 1.0, 0, 1));
      acc = 0;
      return;
    }
    if ((actions & 1) && screen === SCREEN_TITLE) startGame();
    else if ((actions & 1) && (screen === SCREEN_WASTED || screen === SCREEN_BUSTED)) respawn();
    else if ((actions & 2) && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); }
    else if ((actions & 2) && screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; announce('Playing.'); }
    else if ((actions & 1) && screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; window.__screen = screen; }
    else if ((actions & 4) && screen === SCREEN_PLAY) restartMissions();
    if (screen === SCREEN_PLAY) {
      const stepInput = {
        enter: Boolean(actions & 8),
        up: () => input.up(), down: () => input.down(), left: () => input.left(), right: () => input.right(),
        move: () => input.move(),
      };
      while (acc >= STEP && screen === SCREEN_PLAY) {
        const ev = stepWorld(world, STEP, stepInput, audio);
        stepInput.enter = false;
        if (ev & 2) audio.play('pickup');
        if (ev & 8) audio.play('crash');
        if (ev & 16) audio.play('pass');
        if (world.state.dead) endGame();
        acc -= STEP;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best, 1);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('San Andreas Streets. Loading.');
  requestAnimationFrame(frame);
}
