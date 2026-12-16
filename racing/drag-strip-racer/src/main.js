// Drag Strip Racer — quarter-mile nights.
// Christmas-tree reaction launch, tach-zone gear shifts, nitro, best-of-three
// bracket vs escalating AI rivals. False start = foul. WebAudio engine + SFX.
'use strict';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const params = new URLSearchParams(location.search);
const TEST = params.has('selftest');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------- constants ---------------- */
const TRACK_M = 402.336;                 // quarter mile
const GEARS = 5;
const GEAR_TOP = [0, 19, 28.5, 39, 51, 70];       // m/s at redline, per gear
const GEAR_ACC = [0, 12.5, 10.5, 8.6, 6.8, 5.2];  // base accel m/s^2
const RPM_IDLE = 1100, RPM_MAX = 8600, REDLINE = 8200;
const PERFECT_LO = 7150, PERFECT_HI = 7950;       // green shift zone
const GOOD_LO = 6400;                              // good zone starts here
const BEST_KEY = 'webgames-dragstrip-best';
const ET_KEY = 'webgames-dragstrip-best-et';
const RT_KEY = 'webgames-dragstrip-best-rt';
const MUTE_KEY = 'webgames-dragstrip-muted';

const STAGES = [
  { name: 'Quarterfinal', rival: 'Rookie Rico', color: '#2ec4b6', dark: '#147a70',
    rt: [0.30, 0.55], shiftErr: 650, power: 0.94, foul: 0.03 },
  { name: 'Semifinal', rival: 'Vex Malone', color: '#9b59d0', dark: '#5b2a86',
    rt: [0.18, 0.38], shiftErr: 420, power: 1.0, foul: 0.02 },
  { name: 'Final', rival: 'Queen Nitro', color: '#ff4757', dark: '#8f1d2c',
    rt: [0.09, 0.24], shiftErr: 260, power: 1.06, foul: 0.01 },
];
const PLAYER = { name: 'You', color: '#c6f232', dark: '#6d9b12' };

/* ---------------- RNG (seedable for tests) ---------------- */
let rngState = params.has('seed') ? (+params.get('seed') >>> 0) || 1
  : (Math.random() * 2 ** 32) >>> 0;
function rand() {                              // mulberry32
  rngState = (rngState + 0x6D2B79F5) >>> 0;
  let t = rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const randRange = (a, b) => a + rand() * (b - a);

/* ---------------- persistence ---------------- */
function loadNum(key) { try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; } }
function saveNum(key, v) { try { localStorage.setItem(key, String(v)); } catch { /* private mode */ } }
let bestScore = loadNum(BEST_KEY);
let bestET = loadNum(ET_KEY);                  // seconds, 0 = none yet
let bestRT = loadNum(RT_KEY);
let muted = TEST || loadNum(MUTE_KEY) === 1;

/* ---------------- audio (synthesized, starts on first interaction) ---------------- */
let actx = null, engine = null;
function audio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { actx = null; } }
  if (actx && actx.state === 'suspended') actx.resume();
  return actx;
}
function tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
  if (muted) return;
  const ac = audio(); if (!ac) return;
  const t = ac.currentTime + delay;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noiseBurst(dur, vol, filterFreq, type = 'lowpass', sweepTo = null) {
  if (muted) return;
  const ac = audio(); if (!ac) return;
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource(); src.buffer = buf;
  const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = filterFreq;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, ac.currentTime + dur);
  const g = ac.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(ac.destination); src.start();
}
function engineStart() {
  const ac = audio(); if (!ac || engine) return;
  const o1 = ac.createOscillator(), o2 = ac.createOscillator();
  const g = ac.createGain(), f = ac.createBiquadFilter();
  o1.type = 'sawtooth'; o2.type = 'square';
  o1.frequency.value = 55; o2.frequency.value = 28;
  f.type = 'lowpass'; f.frequency.value = 700; f.Q.value = 2;
  g.gain.value = 0;
  o1.connect(f); o2.connect(f); f.connect(g).connect(ac.destination);
  o1.start(); o2.start();
  engine = { o1, o2, g, f };
}
function engineUpdate(rpm, throttle, on) {
  if (!engine || !actx) return;
  const t = actx.currentTime;
  const base = 32 + (rpm / RPM_MAX) * 190;
  engine.o1.frequency.setTargetAtTime(base, t, 0.03);
  engine.o2.frequency.setTargetAtTime(base * 0.5 + 3, t, 0.03);
  engine.f.frequency.setTargetAtTime(420 + (rpm / RPM_MAX) * 2400, t, 0.05);
  engine.g.gain.setTargetAtTime(muted || !on ? 0 : 0.028 + throttle * 0.05, t, 0.06);
}
const sfx = {
  amber: () => tone(440, 0.14, 'square', 0.10),
  green: () => tone(880, 0.34, 'square', 0.14),
  foul: () => { tone(185, 0.5, 'sawtooth', 0.16, 120); noiseBurst(0.4, 0.08, 500); },
  launch: () => { noiseBurst(0.55, 0.20, 2600, 'bandpass', 700); tone(90, 0.4, 'sawtooth', 0.14, 220); },
  shift: () => { noiseBurst(0.09, 0.14, 1800); tone(160, 0.09, 'square', 0.10, 90); },
  perfect: () => { tone(1046, 0.12, 'sine', 0.16); tone(1568, 0.2, 'sine', 0.16, null, 0.07); },
  bog: () => tone(140, 0.3, 'sawtooth', 0.12, 70),
  limiter: () => tone(1200, 0.05, 'square', 0.05),
  nitro: () => noiseBurst(0.8, 0.16, 900, 'highpass', 5200),
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.24, 'triangle', 0.18, null, i * 0.12)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.3, 'triangle', 0.15, null, i * 0.16)),
  click: () => tone(660, 0.06, 'sine', 0.08),
};

/* ---------------- car physics ---------------- */
function newCar(spec, isPlayer) {
  return {
    spec, isPlayer, dist: 0, speed: 0, gear: 1, rpm: RPM_IDLE,
    launched: false, finished: false, foul: false,
    reaction: null, et: null, trapKmh: 0, finishTotal: null,
    nitro: 100, nitroOn: false, bog: 0, boost: 0, wheelspin: 0,
    perfect: 0, good: 0, shifts: 0, throttle: 0, aiShiftAt: 0, aiRt: 0,
  };
}
// RPM follows road speed within the gear; revving at the line is separate.
function rpmFor(car) {
  if (!car.launched) return car.rpm;
  const frac = clamp(car.speed / GEAR_TOP[car.gear], 0, 1.06);
  return 3300 + frac * (REDLINE - 3300);
}
function shiftQuality(rpm) {
  if (rpm >= PERFECT_LO && rpm <= PERFECT_HI) return 'perfect';
  if (rpm >= GOOD_LO && rpm <= REDLINE) return 'good';
  if (rpm > REDLINE) return 'late';
  return 'early';
}
function doShift(car) {
  if (!car.launched || car.finished || car.gear >= GEARS) return null;
  const q = shiftQuality(car.rpm);
  car.shifts++;
  car.gear++;
  if (q === 'perfect') { car.perfect++; car.boost = 0.85; car.nitro = clamp(car.nitro + 22, 0, 100); }
  else if (q === 'good') { car.good++; car.boost = Math.max(car.boost, 0.3); }
  else if (q === 'early') { car.bog = 0.9; }
  else { car.bog = Math.max(car.bog, 0.35); }
  car.rpm = rpmFor(car);
  return q;
}
function stepCar(car, dt, powerScale) {
  if (car.finished) {                       // coast through the shutdown area
    car.speed = Math.max(0, car.speed - 9 * dt);
    car.dist += car.speed * dt;
    car.rpm = rpmFor(car);
    return;
  }
  if (!car.launched) return;
  car.bog = Math.max(0, car.bog - dt);
  car.boost = Math.max(0, car.boost - dt);
  car.wheelspin = Math.max(0, car.wheelspin - dt);
  let acc = GEAR_ACC[car.gear] * powerScale;
  acc *= 1 - 0.42 * clamp(car.speed / GEAR_TOP[car.gear], 0, 1);
  acc *= car.throttle;
  if (car.bog > 0) acc *= 0.5;
  if (car.boost > 0) acc *= 1.22;
  if (car.wheelspin > 0) acc *= 0.72;
  if (car.nitroOn && car.nitro > 0) {
    acc += 4.6 * car.throttle;
    car.nitro = Math.max(0, car.nitro - 42 * dt);
    if (car.nitro === 0) car.nitroOn = false;
  }
  if (car.rpm >= REDLINE && car.gear < GEARS) acc *= 0.25;   // rev limiter
  acc -= 0.0016 * car.speed * car.speed;                     // aero drag
  if (car.throttle < 0.1) acc -= 3.2;                        // engine braking
  car.speed = Math.max(0, car.speed + acc * dt);
  car.dist += car.speed * dt;
  car.rpm = rpmFor(car);
  if (car.dist >= TRACK_M) {
    car.finished = true;
    car.trapKmh = car.speed * 3.6;
  }
}
// Deterministic full-run simulation (used by the self-test + AI sanity).
function simulateRun(shiftRpm, reaction, powerScale) {
  const car = newCar(PLAYER, true);
  car.launched = true; car.throttle = 1; car.wheelspin = 0.35;
  let t = 0; const dt = 1 / 240;
  while (!car.finished && t < 30) {
    if (car.gear < GEARS && car.rpm >= shiftRpm) doShift(car);
    if (car.gear === 3 && car.nitro > 60) car.nitroOn = true;
    stepCar(car, dt, powerScale);
    t += dt;
  }
  return { et: t, total: t + reaction, trapKmh: car.trapKmh, perfect: car.perfect };
}

/* ---------------- game state ---------------- */
const G = {
  phase: 'menu',          // menu | staging | racing | roundEnd | matchEnd | over
  paused: false, started: false,
  stage: 0, roundWins: [0, 0], round: 1, score: 0,
  player: newCar(PLAYER, true), rival: newCar(STAGES[0], false),
  tree: 0,                // 0 off, 1..3 ambers, 4 green, 5 red foul
  treeTimer: 0, greenAt: 0, raceTime: 0, msg: '', msgSub: '', msgUntil: 0,
  gasHeld: false, foulBy: null, roundWinner: null, shake: 0, flash: 0,
  lastShiftQ: '', lastShiftAt: -9,
};
let particles = [];
let stars = [];
for (let i = 0; i < 130; i++) stars.push({ x: Math.random(), y: Math.random() * 0.5, r: Math.random() * 1.6 + 0.4, tw: Math.random() * 6.28 });

function setMsg(main, sub, secs) {
  G.msg = main; G.msgSub = sub || '';
  G.msgUntil = performance.now() / 1000 + (secs || 1.6);
  $('status').textContent = main + (sub ? ' — ' + sub : '');
}
function stageSpec() { return STAGES[G.stage]; }

function resetMatch() {
  G.stage = 0; G.score = 0; G.roundWins = [0, 0]; G.round = 1;
}
function startRound() {
  const spec = stageSpec();
  G.player = newCar(PLAYER, true);
  G.rival = newCar(spec, false);
  G.rival.aiRt = randRange(spec.rt[0], spec.rt[1]);
  G.rival.aiShiftAt = 7550 + (rand() * 2 - 1) * spec.shiftErr;
  G.phase = 'staging';
  G.tree = 0; G.treeTimer = randRange(0.9, 1.7);
  G.raceTime = 0; G.foulBy = null; G.roundWinner = null;
  G.gasHeld = false; G.lastShiftQ = '';
  particles = [];
  $('ov-menu').hidden = true; $('ov-round').hidden = true; $('ov-over').hidden = true;
  setMsg(spec.name + ' — Round ' + G.round, 'vs ' + spec.rival + ' · watch the tree…', 2.2);
  updateHud();
}
function startBracket() {
  resetMatch();
  G.started = true;
  engineStart();
  startRound();
}
function launch(car, reaction) {
  car.launched = true;
  car.reaction = reaction;
  car.wheelspin = 0.4;
  car.rpm = 5200;
  spawnSmoke(car, 26);
  if (car.isPlayer) { sfx.launch(); G.shake = reduced ? 0 : 5; }
}
function foul(car) {
  car.foul = true;
  G.foulBy = car;
  G.tree = 5;
  sfx.foul();
  setMsg('🚨 FALSE START!', (car.isPlayer ? 'You' : stageSpec().rival) + ' jumped the tree', 2.4);
  endRound(car.isPlayer ? G.rival : G.player, 'foul');
}
function pressGas() {
  if (G.paused) return;
  engineStart();
  if (G.phase === 'staging') { foul(G.player); return; }
  if (G.phase !== 'racing') return;
  G.gasHeld = true;
  $('btn-gas').classList.add('held');
  if (!G.player.launched && !G.player.foul) {
    const rt = G.raceTime;               // raceTime starts at green
    launch(G.player, rt);
    setMsg(rt < 0.12 ? '⚡ Lightning launch!' : rt < 0.25 ? 'Great launch!' : 'Launched',
      'Reaction ' + rt.toFixed(3) + 's', 1.4);
  }
}
function releaseGas() {
  G.gasHeld = false;
  $('btn-gas').classList.remove('held');
}
function pressShift() {
  if (G.paused || G.phase !== 'racing') return;
  const q = doShift(G.player);
  if (!q) return;
  G.lastShiftQ = q; G.lastShiftAt = performance.now() / 1000;
  if (q === 'perfect') { sfx.perfect(); G.flash = 0.25; setMsg('✨ PERFECT SHIFT!', '+boost · nitro refilled', 1.1); }
  else if (q === 'good') { sfx.shift(); setMsg('Good shift', '', 0.8); }
  else if (q === 'early') { sfx.bog(); setMsg('Too early — engine bogs!', '', 1.1); }
  else { sfx.bog(); setMsg('Too late — limiter!', '', 1.1); }
}
function pressNitro() {
  if (G.paused || G.phase !== 'racing') return;
  const p = G.player;
  if (p.launched && !p.finished && p.nitro > 4 && !p.nitroOn) {
    p.nitroOn = true; sfx.nitro(); G.shake = reduced ? 0 : 3;
    setMsg('💨 NITRO!', '', 0.9);
  }
}
function roundScore(winner) {
  const p = G.player;
  let pts = 0;
  if (winner === p) pts += 1000;
  if (p.reaction != null) pts += Math.max(0, Math.round(500 - p.reaction * 1200));
  pts += p.perfect * 250 + p.good * 80;
  if (p.et != null) pts += Math.max(0, Math.round((14 - p.et) * 220));
  pts += Math.round(p.trapKmh);
  return pts;
}
function endRound(winner, reason) {
  if (G.phase === 'roundEnd' || G.phase === 'matchEnd' || G.phase === 'over') return;
  G.roundWinner = winner;
  const p = G.player, r = G.rival;
  for (const car of [p, r]) {
    if (car.finished && car.et == null) { /* et stamped in update */ }
    if (car.reaction != null && car.et != null) car.finishTotal = car.reaction + car.et;
  }
  if (winner === p) G.roundWins[0]++; else G.roundWins[1]++;
  const pts = roundScore(winner);
  G.score += pts;
  if (p.et != null && (bestET === 0 || p.et < bestET)) { bestET = p.et; saveNum(ET_KEY, bestET); }
  if (p.reaction != null && (bestRT === 0 || p.reaction < bestRT)) { bestRT = p.reaction; saveNum(RT_KEY, bestRT); }
  if (G.score > bestScore) { bestScore = G.score; saveNum(BEST_KEY, bestScore); }
  G.phase = 'roundEnd';
  releaseGas();
  if (winner === p) sfx.win(); else sfx.lose();
  updateHud();
  setTimeout(() => { if (G.phase === 'roundEnd') showRoundEnd(winner, reason, pts); }, TEST ? 0 : 1500);
}
function fmtT(v) { return v == null ? '—' : v.toFixed(3) + 's'; }
function showRoundEnd(winner, reason, pts) {
  const p = G.player, r = G.rival, spec = stageSpec();
  const won = winner === p;
  const matchDone = G.roundWins[0] >= 2 || G.roundWins[1] >= 2;
  $('round-title').textContent = reason === 'foul'
    ? (won ? '🏁 Rival fouled — round yours!' : '🚨 Foul — round lost')
    : (won ? '🏁 Round won!' : 'Round lost');
  $('round-sub').textContent =
    spec.name + ' vs ' + spec.rival + ' · Rounds ' + G.roundWins[0] + '–' + G.roundWins[1] +
    ' · +' + pts + ' pts' + (matchDone ? (won ? ' · Match won!' : ' · Match lost') : '');
  const row = (label, a, b) =>
    '<tr><td>' + label + '</td><td>' + a + '</td><td>' + b + '</td></tr>';
  $('round-slip').innerHTML =
    '<h3>⏱ TIME SLIP · ¼ MILE</h3><table>' +
    '<tr><th></th><th>You</th><th>' + spec.rival + '</th></tr>' +
    row('Reaction', p.foul ? 'FOUL' : fmtT(p.reaction), r.foul ? 'FOUL' : fmtT(r.reaction)) +
    row('ET', fmtT(p.et), fmtT(r.et)) +
    row('Total', fmtT(p.finishTotal), fmtT(r.finishTotal)) +
    row('Trap speed', p.trapKmh ? Math.round(p.trapKmh) + ' km/h' : '—',
        r.trapKmh ? Math.round(r.trapKmh) + ' km/h' : '—') +
    row('Perfect shifts', p.perfect + ' / ' + p.shifts, r.perfect + ' / ' + r.shifts) +
    '</table>';
  $('btn-next').innerHTML = matchDone
    ? (won && G.stage < STAGES.length - 1 ? '▶ &nbsp;Advance to ' + STAGES[G.stage + 1].name
       : '▶ &nbsp;See result')
    : '▶ &nbsp;Next round';
  $('ov-round').hidden = false;
}
function nextAfterRound() {
  $('ov-round').hidden = true;
  const matchDone = G.roundWins[0] >= 2 || G.roundWins[1] >= 2;
  if (!matchDone) { G.round++; startRound(); return; }
  if (G.roundWins[0] >= 2 && G.stage < STAGES.length - 1) {
    G.stage++; G.roundWins = [0, 0]; G.round = 1; startRound(); return;
  }
  G.phase = 'over';
  const champion = G.roundWins[0] >= 2;
  $('over-title').textContent = champion ? '🏆 Champion!' : 'Eliminated';
  $('over-sub').textContent = champion
    ? 'You beat Queen Nitro and own the strip. The crowd goes wild!'
    : 'Knocked out in the ' + stageSpec().name + ' by ' + stageSpec().rival +
      '. Tune the launch, hit the green zone, run it back.';
  $('over-score').textContent = G.score.toLocaleString();
  $('over-best').textContent = bestScore.toLocaleString();
  $('over-et').textContent = bestET ? bestET.toFixed(3) + 's' : '–';
  $('over-rt').textContent = bestRT ? bestRT.toFixed(3) + 's' : '–';
  $('ov-over').hidden = false;
  if (champion) { sfx.win(); spawnConfetti(); }
}

/* ---------------- particles ---------------- */
function spawnSmoke(car, n) {
  if (reduced) n = Math.ceil(n / 3);
  for (let i = 0; i < n; i++) particles.push({
    kind: 'smoke', lane: car.isPlayer ? 1 : 0, dist: car.dist - 1.5,
    x: (Math.random() - 0.5) * 1.2, y: Math.random() * 0.5,
    vx: -2 - Math.random() * 3, vy: 0.6 + Math.random() * 1.4,
    life: 0, max: 0.7 + Math.random() * 0.8, r: 0.25 + Math.random() * 0.5,
  });
}
function spawnFlame(car) {
  particles.push({
    kind: 'flame', lane: car.isPlayer ? 1 : 0, dist: car.dist - 3.4,
    x: 0, y: 0.28, vx: -14 - Math.random() * 8, vy: (Math.random() - 0.5) * 1.5,
    life: 0, max: 0.22 + Math.random() * 0.15, r: 0.3 + Math.random() * 0.35,
    nitro: car.nitroOn,
  });
}
function spawnConfetti() {
  for (let i = 0; i < (reduced ? 30 : 130); i++) particles.push({
    kind: 'confetti', lane: 1, dist: G.player.dist + (Math.random() - 0.5) * 30,
    x: (Math.random() - 0.5) * 8, y: 6 + Math.random() * 7,
    vx: (Math.random() - 0.5) * 2, vy: -1 - Math.random() * 2,
    life: 0, max: 2.4 + Math.random() * 1.6, r: 0.14 + Math.random() * 0.16,
    hue: Math.floor(Math.random() * 360), rot: Math.random() * 6.28,
  });
}
function stepParticles(dt) {
  for (const pt of particles) {
    pt.life += dt;
    pt.dist += pt.vx * dt;
    pt.y += pt.vy * dt;
    if (pt.kind === 'smoke') { pt.r += dt * 0.9; pt.vy += dt * 0.5; }
    if (pt.kind === 'confetti') { pt.rot += dt * 6; pt.vy -= dt * 0.4; }
  }
  particles = particles.filter((pt) => pt.life < pt.max);
}

/* ---------------- update ---------------- */
function update(dt) {
  const p = G.player, r = G.rival, spec = stageSpec();
  G.shake = Math.max(0, G.shake - dt * 14);
  G.flash = Math.max(0, G.flash - dt);
  stepParticles(dt);

  if (G.phase === 'staging') {
    // revving needle wobble while staged
    p.rpm = 2400 + Math.sin(performance.now() / 90) * 500 + (G.gasHeld ? 2600 : 0);
    r.rpm = 2600 + Math.sin(performance.now() / 80 + 2) * 600;
    G.treeTimer -= dt;
    if (G.treeTimer <= 0) {
      G.tree++;
      if (G.tree <= 3) { sfx.amber(); G.treeTimer = 0.5; }
      else {                                    // green!
        G.tree = 4; G.phase = 'racing'; G.raceTime = 0;
        sfx.green();
        setMsg('🟢 GO!', 'Hold GAS — shift in the green!', 1.2);
        if (rand() < spec.foul) { r.foul = true; }   // rival jumped it
      }
    }
  } else if (G.phase === 'racing') {
    G.raceTime += dt;
    // rival launch / foul
    if (!r.launched && !r.foul && G.raceTime >= r.aiRt) launch(r, r.aiRt);
    if (r.foul && !G.foulBy) { foul(r); return; }
    // player throttle
    p.throttle = G.gasHeld && p.launched ? 1 : 0;
    if (!p.launched) p.rpm = 3000 + Math.sin(performance.now() / 70) * 700;
    // rival driving
    r.throttle = r.launched ? 1 : 0;
    if (r.launched && !r.finished) {
      if (r.gear < GEARS && r.rpm >= r.aiShiftAt) {
        doShift(r);
        r.aiShiftAt = 7550 + (rand() * 2 - 1) * spec.shiftErr;
      }
      if (r.gear === 3 && r.nitro > 55 && !r.nitroOn) r.nitroOn = true;
    }
    const wasP = p.finished, wasR = r.finished;
    stepCar(p, dt, 1.0);
    stepCar(r, dt, spec.power);
    if (p.finished && !wasP) p.et = G.raceTime - (p.reaction || 0);
    if (r.finished && !wasR) r.et = G.raceTime - (r.reaction || 0);
    if (p.nitroOn && Math.random() < 0.85) spawnFlame(p);
    if (r.nitroOn && Math.random() < 0.6) spawnFlame(r);
    if (p.wheelspin > 0 && Math.random() < 0.7) spawnSmoke(p, 2);
    if (r.wheelspin > 0 && Math.random() < 0.5) spawnSmoke(r, 2);
    if (p.launched && p.rpm >= REDLINE && p.gear < GEARS && Math.random() < 0.25) sfx.limiter();
    // round resolution: first total time (reaction + ET) wins
    if (p.finished && r.finished) {
      endRound(p.reaction + p.et <= r.reaction + r.et ? p : r, 'finish');
    } else if (G.raceTime > 25) {
      endRound(p.dist >= r.dist ? p : r, 'timeout');
    }
  } else if (G.phase === 'roundEnd' || G.phase === 'over') {
    stepCar(p, dt, 1.0); stepCar(r, dt, spec.power);
    p.throttle = 0; r.throttle = 0;
  }
  const racing = G.phase === 'racing' || G.phase === 'staging';
  engineUpdate(p.rpm, p.throttle, racing && G.started);
}

/* ---------------- rendering ---------------- */
const canvas = $('game'), ctx = canvas.getContext('2d');
let W = 0, H = 0, dpr = 1;
function resize() {
  const rect = canvas.parentElement.getBoundingClientRect();
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = Math.max(320, rect.width); H = Math.max(240, rect.height);
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
}
addEventListener('resize', resize);

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
const PX_PER_M = 9;   // world scale at reference width; scaled by view
function drawCar(x, y, s, car, t) {
  const spec = car.spec;
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  // underglow
  const glow = ctx.createRadialGradient(0, 6, 4, 0, 6, 95);
  glow.addColorStop(0, spec.color + '55'); glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow; ctx.beginPath(); ctx.ellipse(0, 8, 98, 17, 0, 0, 6.29); ctx.fill();
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  ctx.beginPath(); ctx.ellipse(0, 9, 88, 10, 0, 0, 6.29); ctx.fill();
  const bounce = car.launched && !car.finished ? Math.sin(t * 42 + (car.isPlayer ? 0 : 2)) * 0.7 : 0;
  ctx.translate(0, bounce);
  // rear wing
  ctx.fillStyle = '#14161f';
  ctx.fillRect(-84, -46, 7, 30);
  const wing = ctx.createLinearGradient(-96, -52, -60, -44);
  wing.addColorStop(0, spec.dark); wing.addColorStop(1, spec.color);
  ctx.fillStyle = wing; roundRect(-98, -54, 44, 8, 3); ctx.fill();
  // body
  const body = ctx.createLinearGradient(0, -44, 0, 2);
  body.addColorStop(0, '#ffffff'); body.addColorStop(0.22, spec.color);
  body.addColorStop(0.72, spec.dark); body.addColorStop(1, '#10121c');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-88, -4);
  ctx.quadraticCurveTo(-90, -24, -72, -28);
  ctx.quadraticCurveTo(-44, -33, -30, -44);      // roof line
  ctx.quadraticCurveTo(-6, -52, 22, -42);
  ctx.quadraticCurveTo(58, -34, 84, -20);        // long nose
  ctx.quadraticCurveTo(94, -14, 92, -4);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.2; ctx.stroke();
  // canopy glass
  const glass = ctx.createLinearGradient(-28, -48, 24, -30);
  glass.addColorStop(0, '#bfe9ff'); glass.addColorStop(0.5, '#1c2a44'); glass.addColorStop(1, '#0a1224');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(-26, -42); ctx.quadraticCurveTo(-4, -49, 18, -40);
  ctx.quadraticCurveTo(30, -36, 34, -32); ctx.lineTo(-18, -32);
  ctx.quadraticCurveTo(-26, -36, -26, -42); ctx.closePath(); ctx.fill();
  // racing stripe + number roundel
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.beginPath(); ctx.ellipse(-2, -19, 13, 10, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#14161f'; ctx.font = '900 13px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(car.isPlayer ? '39' : String(G.stage + 7), -2, -14.5);
  ctx.fillStyle = 'rgba(10,12,20,.55)'; ctx.fillRect(-86, -12, 176, 4);
  // exhaust + headlight beam
  ctx.fillStyle = '#2a2e3d'; ctx.fillRect(-94, -9, 9, 5);
  const beam = ctx.createLinearGradient(92, -12, 190, -6);
  beam.addColorStop(0, 'rgba(255,240,180,.5)'); beam.addColorStop(1, 'transparent');
  ctx.fillStyle = beam;
  ctx.beginPath(); ctx.moveTo(90, -15); ctx.lineTo(195, -20); ctx.lineTo(195, 2); ctx.lineTo(90, -7);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.ellipse(89, -11, 5, 3.4, 0, 0, 6.29); ctx.fill();
  // wheels (big drag slicks at the rear)
  const spin = car.dist * 2.4;
  for (const [wx, wr] of [[-56, 19], [58, 15]]) {
    ctx.fillStyle = '#0b0c12';
    ctx.beginPath(); ctx.arc(wx, -wr + 8, wr, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.save(); ctx.translate(wx, -wr + 8); ctx.rotate(spin);
    ctx.strokeStyle = '#c9cede'; ctx.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      ctx.rotate(6.283 / 5);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(wr * 0.72, 0); ctx.stroke();
    }
    ctx.fillStyle = spec.color;
    ctx.beginPath(); ctx.arc(0, 0, wr * 0.3, 0, 6.29); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
function drawTree(cx, cy, s) {
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  ctx.fillStyle = 'rgba(8,10,18,.88)';
  roundRect(-27, -118, 54, 236, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,178,122,.65)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#ffb27a'; ctx.font = '800 10px system-ui'; ctx.textAlign = 'center';
  ctx.fillText('DRAG', 0, -100);
  const bulb = (y, on, color, r) => {
    if (on) {
      const g = ctx.createRadialGradient(0, y, 2, 0, y, r * 2.6);
      g.addColorStop(0, color); g.addColorStop(1, 'transparent');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, y, r * 2.6, 0, 6.29); ctx.fill();
    }
    ctx.fillStyle = on ? color : '#23263a';
    ctx.beginPath(); ctx.arc(0, y, r, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = 1.4; ctx.stroke();
  };
  bulb(-76, G.tree >= 1 && G.tree <= 3, '#ffb020', 13);
  bulb(-40, G.tree >= 2 && G.tree <= 3, '#ffb020', 13);
  bulb(-4, G.tree >= 3 && G.tree <= 3, '#ffb020', 13);
  bulb(38, G.tree === 4, '#37e05a', 16);
  bulb(82, G.tree === 5, '#ff2e3e', 16);
  ctx.restore();
}
function drawGauge(cx, cy, r, car) {
  ctx.save(); ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(8,10,18,.82)';
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(255,178,122,.6)'; ctx.lineWidth = 2; ctx.stroke();
  const a0 = Math.PI * 0.78, a1 = Math.PI * 2.22;      // sweep
  const ang = (rpm) => a0 + (clamp(rpm, 0, RPM_MAX) / RPM_MAX) * (a1 - a0);
  // zones
  const zone = (lo, hi, color, w) => {
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath();
    ctx.arc(0, 0, r * 0.82, ang(lo), ang(hi)); ctx.stroke();
  };
  zone(GOOD_LO, PERFECT_LO, 'rgba(255,176,32,.75)', r * 0.13);
  zone(PERFECT_LO, PERFECT_HI, 'rgba(55,224,90,.95)', r * 0.17);
  zone(PERFECT_HI, REDLINE, 'rgba(255,176,32,.75)', r * 0.13);
  zone(REDLINE, RPM_MAX, 'rgba(255,46,62,.95)', r * 0.13);
  // ticks + numbers
  ctx.fillStyle = '#cfd3e6'; ctx.font = '700 ' + Math.round(r * 0.17) + 'px system-ui';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let k = 0; k <= 8; k++) {
    const a = ang(k * 1000);
    ctx.fillText(String(k), Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6);
  }
  // needle
  const na = ang(car.rpm);
  const inPerfect = car.rpm >= PERFECT_LO && car.rpm <= PERFECT_HI;
  ctx.strokeStyle = inPerfect ? '#37e05a' : '#ff8a3c';
  ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = inPerfect ? 14 : 5;
  ctx.beginPath();
  ctx.moveTo(Math.cos(na) * r * 0.14, Math.sin(na) * r * 0.14);
  ctx.lineTo(Math.cos(na) * r * 0.86, Math.sin(na) * r * 0.86);
  ctx.stroke(); ctx.shadowBlur = 0;
  ctx.fillStyle = '#f4f6ff';
  ctx.beginPath(); ctx.arc(0, 0, r * 0.1, 0, 6.29); ctx.fill();
  ctx.font = '900 ' + Math.round(r * 0.42) + 'px system-ui';
  ctx.fillStyle = '#ffb27a';
  ctx.fillText(car.gear >= GEARS && car.launched ? '5' : String(car.gear), 0, r * 0.48);
  ctx.font = '700 ' + Math.round(r * 0.13) + 'px system-ui'; ctx.fillStyle = '#8b90a8';
  ctx.fillText('GEAR · RPM ×1000', 0, r * 0.72);
  ctx.restore();
}
function draw(t) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const p = G.player, r = G.rival;
  const horizon = H * 0.52;
  const laneR = horizon + H * 0.085;            // rival lane baseline
  const laneP = horizon + H * 0.235;            // player lane baseline
  const scale = clamp(W / 980, 0.55, 1.15);
  const pxm = PX_PER_M * scale;
  const cam = Math.max(0, p.dist - (W * 0.30) / pxm);
  const X = (dist) => (dist - cam) * pxm;
  ctx.save();
  if (G.shake > 0) ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake * 0.6);

  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, '#070a1e'); sky.addColorStop(0.55, '#1b1440');
  sky.addColorStop(0.85, '#5c2145'); sky.addColorStop(1, '#b34a2e');
  ctx.fillStyle = sky; ctx.fillRect(-10, -10, W + 20, horizon + 10);
  for (const st of stars) {
    ctx.globalAlpha = 0.35 + 0.4 * Math.abs(Math.sin(t * 0.8 + st.tw));
    ctx.fillStyle = '#dfe8ff';
    ctx.beginPath(); ctx.arc(st.x * W, st.y * horizon, st.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // moon + glow
  const mg = ctx.createRadialGradient(W * 0.86, H * 0.13, 6, W * 0.86, H * 0.13, 90);
  mg.addColorStop(0, 'rgba(255,240,200,.75)'); mg.addColorStop(1, 'transparent');
  ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(W * 0.86, H * 0.13, 90, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#fdf3d8';
  ctx.beginPath(); ctx.arc(W * 0.86, H * 0.13, 24, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(190,170,130,.5)';
  ctx.beginPath(); ctx.arc(W * 0.86 - 8, H * 0.13 - 5, 5, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(W * 0.86 + 9, H * 0.13 + 8, 4, 0, 6.29); ctx.fill();
  // distant skyline + grandstand (parallax)
  ctx.fillStyle = '#120e2a';
  const off1 = (cam * pxm * 0.12) % 180;
  for (let x = -180; x < W + 180; x += 90) {
    const hgt = 40 + ((Math.floor((x + cam * pxm * 0.12) / 90) * 37) % 55 + 55) % 55;
    ctx.fillRect(x - off1, horizon - hgt, 62, hgt);
  }
  ctx.fillStyle = 'rgba(255,214,140,.8)';
  for (let i = 0; i < 70; i++) {
    const wx = ((i * 173 - cam * pxm * 0.12) % (W + 60) + W + 60) % (W + 60) - 30;
    const wy = horizon - 14 - ((i * 41) % 70);
    if (Math.sin(i * 7.3) > -0.2) ctx.fillRect(wx, wy, 3, 4);
  }
  // grandstand crowd band
  const gsY = horizon - H * 0.075;
  ctx.fillStyle = '#1a1436'; ctx.fillRect(-10, gsY, W + 20, H * 0.075);
  for (let i = 0; i < 260; i++) {
    const cxp = ((i * 29 - cam * pxm * 0.3) % (W + 20) + W + 20) % (W + 20) - 10;
    const cyp = gsY + 6 + ((i * 53) % Math.max(10, H * 0.06));
    ctx.fillStyle = 'hsl(' + ((i * 47) % 360) + ',55%,' + (48 + (i % 4) * 9) + '%)';
    ctx.fillRect(cxp, cyp, 3.4, 3.4);
  }
  ctx.fillStyle = 'rgba(255,178,122,.85)';
  ctx.font = '800 ' + Math.round(12 * scale + 4) + 'px system-ui'; ctx.textAlign = 'left';
  ctx.fillText('★ QUARTER-MILE NIGHTS ★', 14, gsY - 8);

  // ground + track
  const ground = ctx.createLinearGradient(0, horizon, 0, H);
  ground.addColorStop(0, '#23263a'); ground.addColorStop(0.25, '#171a2a'); ground.addColorStop(1, '#0a0c16');
  ctx.fillStyle = ground; ctx.fillRect(-10, horizon, W + 20, H - horizon + 10);
  // lanes
  for (const [laneY, tint] of [[laneR, 'rgba(155,89,208,.10)'], [laneP, 'rgba(198,242,50,.08)']]) {
    const lg = ctx.createLinearGradient(0, laneY - H * 0.075, 0, laneY + H * 0.045);
    lg.addColorStop(0, '#2c3049'); lg.addColorStop(0.5, '#1d2033'); lg.addColorStop(1, '#12141f');
    ctx.fillStyle = lg;
    ctx.fillRect(-10, laneY - H * 0.075, W + 20, H * 0.12);
    ctx.fillStyle = tint;
    ctx.fillRect(-10, laneY - H * 0.075, W + 20, H * 0.12);
    // edge lines + dashes
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.fillRect(-10, laneY - H * 0.075, W + 20, 2.5);
    ctx.fillRect(-10, laneY + H * 0.045 - 2.5, W + 20, 2.5);
    ctx.fillStyle = 'rgba(255,209,102,.85)';
    const dashOff = (cam * pxm) % (7 * pxm);
    for (let x = -dashOff; x < W; x += 7 * pxm) ctx.fillRect(x, laneY + H * 0.032, 3.4 * pxm, 3);
  }
  // distance boards + start/finish lines
  ctx.textAlign = 'center';
  for (let d = 0; d <= TRACK_M; d += 100.584) {
    const x = X(d);
    if (x < -70 || x > W + 70) continue;
    const label = d === 0 ? 'START' : d >= TRACK_M - 1 ? '¼ MILE' : Math.round(d / 100.584 * 330) + ' ft';
    ctx.fillStyle = 'rgba(255,255,255,.16)';
    ctx.fillRect(x - 2, laneR - H * 0.075, 4, laneP - laneR + H * 0.12);
    ctx.fillStyle = '#0d1020'; roundRect(x - 30, laneR - H * 0.075 - 26, 60, 20, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(255,178,122,.7)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#ffb27a'; ctx.font = '800 11px system-ui';
    ctx.fillText(label, x, laneR - H * 0.075 - 12);
  }
  // finish checkers
  const fx = X(TRACK_M);
  if (fx > -40 && fx < W + 40) {
    for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#f4f6ff' : '#10121c';
      ctx.fillRect(fx + j * 9, laneR - H * 0.075 + i * ((laneP - laneR + H * 0.12) / 12),
        9, (laneP - laneR + H * 0.12) / 12);
    }
  }
  // floodlight poles (parallax-ish, world spaced)
  for (let d = Math.floor(cam / 55) * 55; d < cam + W / pxm + 55; d += 55) {
    const x = X(d);
    ctx.strokeStyle = '#39406b'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x, laneR - H * 0.075); ctx.lineTo(x, horizon - H * 0.21); ctx.stroke();
    const fg = ctx.createRadialGradient(x, horizon - H * 0.22, 3, x, horizon - H * 0.22, 95 * scale);
    fg.addColorStop(0, 'rgba(255,244,200,.55)'); fg.addColorStop(1, 'transparent');
    ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(x, horizon - H * 0.22, 95 * scale, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff6d8';
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(x + i * 11, horizon - H * 0.22, 4.4, 0, 6.29); ctx.fill(); }
  }
  // speed lines
  if (p.speed > 26 && !reduced) {
    ctx.strokeStyle = 'rgba(210,225,255,.28)'; ctx.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      const y = horizon + ((i * 67 + Math.floor(t * 900)) % Math.max(40, H * 0.34));
      const x = W - ((i * 211 + t * 1400) % (W + 240));
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 60 + p.speed * 1.6, y); ctx.stroke();
    }
  }
  // particles behind cars (smoke), then cars, then flames/confetti
  const laneYOf = (lane) => lane === 1 ? laneP : laneR;
  for (const pt of particles) {
    if (pt.kind !== 'smoke') continue;
    const a = 0.34 * (1 - pt.life / pt.max);
    ctx.fillStyle = 'rgba(205,212,230,' + a.toFixed(3) + ')';
    ctx.beginPath();
    ctx.arc(X(pt.dist) + pt.x * pxm * 0.4, laneYOf(pt.lane) - pt.y * 26 * scale,
      pt.r * 30 * scale, 0, 6.29);
    ctx.fill();
  }
  drawCar(X(r.dist), laneR, scale * 0.82, r, t);
  drawCar(X(p.dist), laneP, scale, p, t);
  for (const pt of particles) {
    if (pt.kind === 'flame') {
      const a = 1 - pt.life / pt.max;
      ctx.fillStyle = pt.nitro ? 'rgba(80,200,255,' + (0.85 * a) + ')'
        : 'rgba(255,150,50,' + (0.85 * a) + ')';
      ctx.beginPath();
      ctx.ellipse(X(pt.dist), laneYOf(pt.lane) - 9 * scale, pt.r * 30 * scale * a + 3,
        pt.r * 13 * scale, 0, 0, 6.29);
      ctx.fill();
    } else if (pt.kind === 'confetti') {
      ctx.save();
      ctx.translate(X(pt.dist) + pt.x * 14, laneP - pt.y * 24 * scale);
      ctx.rotate(pt.rot);
      ctx.fillStyle = 'hsl(' + pt.hue + ',85%,62%)';
      ctx.fillRect(-pt.r * 22, -pt.r * 12, pt.r * 44, pt.r * 24);
      ctx.restore();
    }
  }
  // name tags
  ctx.font = '800 ' + Math.round(12 * scale + 3) + 'px system-ui'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(8,10,18,.65)';
  const tag = (car, laneY, s) => {
    const label = car.isPlayer ? 'YOU' : stageSpec().rival.toUpperCase();
    const w = ctx.measureText(label).width + 16;
    roundRect(X(car.dist) - w / 2, laneY - 72 * s, w, 19, 9); ctx.fill();
    ctx.fillStyle = car.spec.color;
    ctx.fillText(label, X(car.dist), laneY - 72 * s + 14);
    ctx.fillStyle = 'rgba(8,10,18,.65)';
  };
  tag(r, laneR, scale * 0.82); tag(p, laneP, scale);

  // Christmas tree (fixed, center-left of the action)
  if (G.phase === 'staging' || (G.phase === 'racing' && G.raceTime < 1.4) || G.tree === 5) {
    drawTree(W * 0.5, H * 0.30, clamp(H / 620, 0.55, 1.05));
  }
  // progress strip
  const pw = Math.min(W * 0.72, 640), px0 = (W - pw) / 2, py = 16;
  ctx.fillStyle = 'rgba(8,10,18,.7)'; roundRect(px0 - 8, py - 8, pw + 16, 34, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,178,122,.45)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.18)'; roundRect(px0, py + 6, pw, 5, 3); ctx.fill();
  const dot = (car, y, color) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(px0 + clamp(car.dist / TRACK_M, 0, 1) * pw, y, 6, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#0d1020'; ctx.lineWidth = 2; ctx.stroke();
  };
  dot(r, py + 3, r.spec.color); dot(p, py + 14, p.spec.color);
  ctx.fillStyle = '#ffb27a'; ctx.font = '800 10px system-ui'; ctx.textAlign = 'right';
  ctx.fillText('¼ MI', px0 + pw + 2, py - 1 + 8);

  // gauges: tach bottom-left, speed + nitro bottom-right
  const gr = clamp(H * 0.155, 58, 104);
  drawGauge(gr + 16, H - gr - 14, gr, p);
  const bw = clamp(W * 0.26, 150, 250), bx = W - bw - 16, by = H - 74;
  ctx.fillStyle = 'rgba(8,10,18,.78)'; roundRect(bx - 10, by - 34, bw + 20, 100, 13); ctx.fill();
  ctx.strokeStyle = 'rgba(255,178,122,.5)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f4f6ff'; ctx.font = '900 34px system-ui';
  ctx.fillText(String(Math.round(p.speed * 3.6)), bx + bw, by + 2);
  ctx.font = '700 11px system-ui'; ctx.fillStyle = '#8b90a8';
  ctx.fillText('KM/H', bx + bw, by + 17);
  ctx.textAlign = 'left'; ctx.fillStyle = '#6ee7ff'; ctx.font = '800 11px system-ui';
  ctx.fillText('💨 NITRO', bx, by + 34);
  ctx.fillStyle = 'rgba(255,255,255,.15)'; roundRect(bx, by + 40, bw, 11, 6); ctx.fill();
  const ng = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  ng.addColorStop(0, '#1c7fd6'); ng.addColorStop(1, '#6ee7ff');
  ctx.fillStyle = ng;
  if (p.nitro > 0.5) { roundRect(bx, by + 40, bw * p.nitro / 100, 11, 6); ctx.fill(); }
  if (p.nitroOn) {
    ctx.fillStyle = 'rgba(110,231,255,' + (0.25 + 0.2 * Math.sin(t * 18)) + ')';
    roundRect(bx - 10, by - 34, bw + 20, 100, 13); ctx.fill();
  }
  // race clock + reaction
  ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(244,246,255,.92)';
  ctx.font = '800 15px system-ui';
  if (G.phase === 'racing' || G.phase === 'roundEnd') {
    ctx.fillText('⏱ ' + Math.max(0, G.raceTime - (p.reaction || 0)).toFixed(2) + 's', 16, 30);
    if (p.reaction != null) {
      ctx.font = '700 12px system-ui'; ctx.fillStyle = '#ffb27a';
      ctx.fillText('Reaction ' + p.reaction.toFixed(3) + 's', 16, 49);
    }
  }
  // center message
  const now = performance.now() / 1000;
  if (G.msg && now < G.msgUntil) {
    const a = clamp((G.msgUntil - now) / 0.35, 0, 1);
    ctx.globalAlpha = a; ctx.textAlign = 'center';
    ctx.font = '900 ' + Math.round(clamp(W * 0.045, 24, 44)) + 'px system-ui';
    ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 16;
    ctx.fillStyle = '#fff6df';
    ctx.fillText(G.msg, W / 2, H * 0.16);
    if (G.msgSub) {
      ctx.font = '700 ' + Math.round(clamp(W * 0.02, 13, 18)) + 'px system-ui';
      ctx.fillStyle = '#ffb27a';
      ctx.fillText(G.msgSub, W / 2, H * 0.16 + 30);
    }
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  }
  if (G.flash > 0) {
    ctx.fillStyle = 'rgba(55,224,90,' + (G.flash * 0.35) + ')';
    ctx.fillRect(0, 0, W, H);
  }
  // vignette
  const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.78);
  vg.addColorStop(0, 'transparent'); vg.addColorStop(1, 'rgba(0,0,0,.42)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/* ---------------- HUD / input ---------------- */
function updateHud() {
  $('st-stage').textContent = stageSpec().name;
  $('st-rounds').textContent = G.roundWins[0] + '–' + G.roundWins[1];
  $('st-score').textContent = G.score.toLocaleString();
  $('st-best').textContent = bestScore.toLocaleString();
  $('btn-mute').textContent = muted ? '🔇' : '🔊';
}
function showMenuBest() {
  $('menu-best').innerHTML = bestScore
    ? 'Best score <b>' + bestScore.toLocaleString() + '</b>' +
      (bestET ? ' · Best ET <b>' + bestET.toFixed(3) + 's</b>' : '') +
      (bestRT ? ' · Best reaction <b>' + bestRT.toFixed(3) + 's</b>' : '')
    : 'No passes yet — set the first time slip.';
}
function setPaused(on) {
  if (!G.started || G.phase === 'over') return;
  G.paused = on;
  $('ov-pause').hidden = !on;
  if (on) releaseGas();
}
function toggleMute() {
  muted = !muted;
  saveNum(MUTE_KEY, muted ? 1 : 0);
  updateHud();
}
$('btn-start').addEventListener('click', () => { audio(); sfx.click(); startBracket(); });
$('btn-again').addEventListener('click', () => { audio(); sfx.click(); startBracket(); });
$('btn-next').addEventListener('click', () => { audio(); sfx.click(); nextAfterRound(); });
$('btn-resume').addEventListener('click', () => setPaused(false));
$('btn-pause').addEventListener('click', () => setPaused(!G.paused));
$('btn-mute').addEventListener('click', toggleMute);
$('btn-restart').addEventListener('click', () => { if (G.started) { setPaused(false); startBracket(); } });

const gasBtn = $('btn-gas');
gasBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); gasBtn.setPointerCapture(e.pointerId); pressGas(); });
gasBtn.addEventListener('pointerup', releaseGas);
gasBtn.addEventListener('pointercancel', releaseGas);
$('btn-shift').addEventListener('pointerdown', (e) => { e.preventDefault(); audio(); pressShift(); });
$('btn-nitro').addEventListener('pointerdown', (e) => { e.preventDefault(); audio(); pressNitro(); });

addEventListener('keydown', (e) => {
  if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; }
  switch (e.code) {
    case 'Space': e.preventDefault(); pressGas(); break;
    case 'ArrowUp': case 'KeyW': e.preventDefault(); audio(); pressShift(); break;
    case 'KeyN': case 'ShiftLeft': case 'ShiftRight': audio(); pressNitro(); break;
    case 'KeyP': case 'Escape': setPaused(!G.paused); break;
    case 'KeyM': toggleMute(); break;
    case 'KeyR': if (G.started) { setPaused(false); startBracket(); } break;
    case 'Enter':
      if (!$('ov-menu').hidden) { audio(); startBracket(); }
      else if (!$('ov-round').hidden) nextAfterRound();
      else if (!$('ov-over').hidden) startBracket();
      break;
  }
});
addEventListener('keyup', (e) => { if (e.code === 'Space') releaseGas(); });
addEventListener('blur', () => { releaseGas(); if (G.phase === 'racing') setPaused(true); });

/* ---------------- main loop ---------------- */
let lastTs = 0;
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = clamp((ts - lastTs) / 1000, 0, 0.05);
  lastTs = ts;
  if (!G.paused && dt > 0) update(dt);
  draw(ts / 1000);
}

/* ---------------- self-test (?selftest=1) ---------------- */
function selftest() {
  const results = [];
  const check = (name, ok) => results.push([name, !!ok]);
  // shift zones
  check('zone: 7500 perfect', shiftQuality(7500) === 'perfect');
  check('zone: 7150/7950 edges perfect', shiftQuality(PERFECT_LO) === 'perfect' && shiftQuality(PERFECT_HI) === 'perfect');
  check('zone: 6800 good', shiftQuality(6800) === 'good');
  check('zone: 8100 good', shiftQuality(8100) === 'good');
  check('zone: 5000 early', shiftQuality(5000) === 'early');
  check('zone: 8400 late', shiftQuality(8400) === 'late');
  // physics: perfect shifts beat early shifts and the limiter
  const perfect = simulateRun(7550, 0.15, 1.0);
  const early = simulateRun(5200, 0.15, 1.0);
  const late = simulateRun(8450, 0.15, 1.0);
  check('sim: perfect run finishes quarter mile', perfect.et > 7 && perfect.et < 15);
  check('sim: trap speed sane', perfect.trapKmh > 160 && perfect.trapKmh < 290);
  check('sim: perfect shifts counted', perfect.perfect === GEARS - 1);
  check('sim: early shifting is slower', early.et > perfect.et + 0.3);
  check('sim: limiter shifting is slower', late.et > perfect.et + 0.15);
  check('sim: reaction adds to total', Math.abs(perfect.total - perfect.et - 0.15) < 1e-9);
  // AI stages escalate
  const ai = STAGES.map((s) => simulateRun(7550, (s.rt[0] + s.rt[1]) / 2, s.power).total);
  check('ai: final rival faster than quarterfinal', ai[2] < ai[0]);
  check('ai: perfect player can beat final rival', perfect.total < ai[2] + 0.6);
  // foul + flow, driven synchronously
  G.started = true;
  startBracket();
  check('flow: bracket starts staging', G.phase === 'staging' && G.stage === 0);
  pressGas();                                     // jump the tree
  check('flow: gas before green is a foul', G.player.foul && G.tree === 5);
  check('flow: foul loses the round', G.phase === 'roundEnd' && G.roundWins[1] === 1);
  nextAfterRound();
  check('flow: next round stages again', G.phase === 'staging' && G.round === 2);
  // drive the tree to green
  for (let i = 0; i < 400 && G.phase === 'staging'; i++) update(1 / 60);
  check('flow: tree reaches green', G.phase === 'racing' && G.tree === 4);
  pressGas();
  check('flow: gas after green launches', G.player.launched && G.player.reaction != null);
  // shift + nitro inputs
  G.player.rpm = 7550; pressShift();
  check('flow: perfect shift via input', G.player.gear === 2 && G.player.perfect === 1);
  const nitroBefore = G.player.nitro;
  pressNitro();
  check('flow: nitro engages', G.player.nitroOn && nitroBefore > 0);
  // run the race out at full throttle with perfect shifts
  let guard = 0;
  while (G.phase === 'racing' && guard++ < 60 * 30) {
    if (G.player.gear < GEARS && G.player.rpm >= 7550) pressShift();
    update(1 / 60);
  }
  check('flow: race resolves to round end', G.phase === 'roundEnd');
  check('flow: both cars have ETs', G.player.et != null && G.rival.et != null);
  check('flow: score banked', G.score > 0);
  // pause freezes the clock
  startBracket();
  for (let i = 0; i < 400 && G.phase === 'staging'; i++) update(1 / 60);
  pressGas(); update(0.1);
  const t0 = G.raceTime;
  setPaused(true); update(0.5);
  check('flow: pause overlay shows', G.paused && !$('ov-pause').hidden);
  setPaused(false);
  check('flow: resume hides overlay', !G.paused && $('ov-pause').hidden && t0 > 0);
  check('flow: no page errors', (window.__errors || []).length === 0);
  const passed = results.filter((r) => r[1]).length;
  const fails = results.filter((r) => !r[1]).map((r) => r[0]);
  $('selftest-result').textContent =
    'SELFTEST ' + (fails.length ? 'FAIL' : 'PASS') + ' ' + passed + '/' + results.length +
    (fails.length ? ' :: ' + fails.join(' | ') : '');
  document.title = $('selftest-result').textContent;
}

/* ---------------- boot ---------------- */
resize();
updateHud();
showMenuBest();
requestAnimationFrame(frame);
if (params.has('autostart') || params.has('demo')) { G.started = true; startBracket(); }
if (TEST) selftest();

window.__dragstrip = {
  get state() { return G; },
  shiftQuality, simulateRun, doShift, stepCar, newCar,
  startBracket, startRound, pressGas, releaseGas, pressShift, pressNitro,
  nextAfterRound, update,
};
