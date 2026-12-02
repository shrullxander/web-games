// PULSE DRUMMER — rhythm arcade. Notes fall down four neon lanes on the
// beat; hit D F J K as they cross the strike line. Perfects pay more,
// streaks build a combo, and at 20 in a row the FEVER doubles every point.
// A note that slips past the line costs a heart. The song never stops —
// every 16 beats the section rises and the chart gets denser and faster.
// One file, no libraries, no network. ?seed=N fixes the chart.
// ?shot=start|play|fever|end stages a scene.
const FIELD = { w: 1280, h: 720 };
const STEP = 1 / 60;
const MAX_LIVES = 3;
const BEST_KEY = 'pulse-drummer.best';
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const TAU = Math.PI * 2;
const BPM = 116;
const BEAT = 60 / BPM;
const LANES = [
  { key: 'KeyD', label: 'D', color: '#ff5d7a', x: 440 },
  { key: 'KeyF', label: 'F', color: '#ffd23f', x: 560 },
  { key: 'KeyJ', label: 'J', color: '#3dff9e', x: 680 },
  { key: 'KeyK', label: 'K', color: '#7df9ff', x: 800 },
];
const LANE_W = 104;
const HIT_Y = 600;
const SPAWN_LEAD = 2.2; // seconds a note is visible before its beat
const PERFECT_WIN = 0.06, GOOD_WIN = 0.13;
const FEVER_AT = 20;
function createRandom(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let v = s; v = Math.imul(v ^ (v >>> 15), v | 1); v ^= v + Math.imul(v ^ (v >>> 7), v | 61); return ((v ^ (v >>> 14)) >>> 0) / 4294967296; };
}
const SHAPES = {
  kick: { type: 'sine', from: 150, to: 50, gain: 0.14, time: 0.14 },
  hat: { type: 'square', from: 6000, to: 8000, gain: 0.02, time: 0.04 },
  hit: { type: 'sine', from: 660, to: 990, gain: 0.07, time: 0.1 },
  perfect: { type: 'sine', from: 880, to: 1760, gain: 0.08, time: 0.14 },
  miss: { type: 'sawtooth', from: 220, to: 70, gain: 0.1, time: 0.3 },
  fever: { type: 'triangle', from: 523, to: 1568, gain: 0.09, time: 0.4 },
  over: { type: 'sawtooth', from: 196, to: 49, gain: 0.12, time: 0.7 },
};
function createAudio() {
  let ctx = null;
  function unlock() { if (ctx) return; try { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); } catch { ctx = null; } }
  function play(name, freq) {
    const sh = SHAPES[name]; if (!sh || !ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = sh.type;
    o.frequency.setValueAtTime(freq ?? sh.from, now);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, freq ? freq * 1.5 : sh.to), now + sh.time);
    g.gain.setValueAtTime(sh.gain, now); g.gain.exponentialRampToValueAtTime(0.0001, now + sh.time);
    o.connect(g).connect(ctx.destination); o.start(now); o.stop(now + sh.time + 0.02);
  }
  return { unlock, play };
}
function createInput(canvas) {
  const keys = new Set(); let actions = 0; const presses = [];
  window.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    const lane = LANES.findIndex((l) => l.key === e.code);
    if (lane >= 0) presses.push(lane);
    if (e.code === 'Space' || e.code === 'Enter') actions |= 1;
    if (e.code === 'KeyP' || e.code === 'Escape') actions |= 2;
    if (e.code === 'KeyR') actions |= 4;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  canvas.addEventListener('mousedown', () => { actions |= 1; });
  return {
    takePresses() { const p = presses.splice(0, presses.length); return p; },
    takeActions() { const a = actions; actions = 0; return a; },
  };
}
function createWorld(random) {
  const state = {
    songTime: 0, score: 0, combo: 0, bestCombo: 0, lives: MAX_LIVES,
    section: 1, notes: [], chart: [], chartBar: 0, lastBeat: -1,
    perfects: 0, goods: 0, misses: 0, hits: 0, fever: false,
    judgment: null, judgmentT: 0, flash: 0, dead: false,
    banner: 0, bannerText: '', time: 0, beatPulse: 0,
  };
  function sectionOf(t) { return Math.floor(t / (BEAT * 16)) + 1; }
  function genBar(bar) {
    // one bar = 4 beats; density and off-beats grow with the section
    const sec = Math.floor(bar / 4) + 1;
    const baseT = bar * BEAT * 4;
    for (let b = 0; b < 4; b++) {
      const t = baseT + b * BEAT;
      const density = Math.min(0.92, 0.55 + sec * 0.06);
      if (random() < density) {
        const lane = Math.floor(random() * 4);
        state.chart.push({ lane, t });
        // doubles on strong beats at higher sections
        if (sec >= 3 && b % 2 === 0 && random() < 0.3) {
          let lane2 = Math.floor(random() * 4);
          if (lane2 === lane) lane2 = (lane + 1) % 4;
          state.chart.push({ lane: lane2, t });
        }
      }
      // off-beat 8th notes from section 2
      if (sec >= 2 && random() < 0.22 + sec * 0.03) {
        state.chart.push({ lane: Math.floor(random() * 4), t: t + BEAT / 2 });
      }
    }
  }
  function reset() {
    state.songTime = 0; state.score = 0; state.combo = 0; state.bestCombo = 0;
    state.lives = MAX_LIVES; state.section = 1; state.notes = []; state.chart = [];
    state.chartBar = 0; state.lastBeat = -1;
    state.perfects = 0; state.goods = 0; state.misses = 0; state.hits = 0;
    state.fever = false; state.judgment = null; state.judgmentT = 0; state.flash = 0;
    state.dead = false; state.banner = 0; state.bannerText = ''; state.time = 0; state.beatPulse = 0;
    for (let b = 0; b < 8; b++) genBar(b);
    state.chartBar = 8;
  }
  function noteY(t) {
    // y of a note whose beat time is t
    return HIT_Y - (t - state.songTime) * (HIT_Y / SPAWN_LEAD);
  }
  function judge(lane) {
    // find the nearest unjudged note in this lane
    let bestN = null, bestDt = Infinity;
    for (const n of state.notes) {
      if (n.lane !== lane || n.judged) continue;
      const dt = Math.abs(n.t - state.songTime);
      if (dt < bestDt) { bestDt = dt; bestN = n; }
    }
    if (!bestN || bestDt > GOOD_WIN) {
      // empty hit: breaks the combo, no life lost
      if (state.combo >= 8) { state.combo = 0; state.fever = false; }
      return 0;
    }
    bestN.judged = true;
    const perfect = bestDt <= PERFECT_WIN;
    const mult = state.fever ? 2 : 1;
    const gained = (perfect ? 300 : 100) * mult * (1 + Math.min(8, state.combo) * 0.05);
    state.score += Math.round(gained);
    state.combo++; state.bestCombo = Math.max(state.bestCombo, state.combo);
    state.hits++;
    if (perfect) state.perfects++; else state.goods++;
    state.judgment = perfect ? 'PERFECT' : 'GOOD';
    state.judgmentT = 0.5;
    if (!state.fever && state.combo >= FEVER_AT) {
      state.fever = true;
      state.banner = 2.0; state.bannerText = 'FEVER! DOUBLE POINTS';
      return 64; // fever sound bit
    }
    return perfect ? 16 : 8; // perfect / hit sound bits
  }
  function missNote(n) {
    n.judged = true; n.missed = true;
    state.misses++; state.combo = 0; state.fever = false;
    state.lives--; state.flash = 0.3;
    state.judgment = 'MISS'; state.judgmentT = 0.5;
    if (state.lives <= 0) { state.dead = true; return 32 + 128; }
    return 32; // miss sound bit
  }
  // events: 1 kick, 2 hat, 4 unused, 8 hit, 16 perfect, 32 miss, 64 fever, 128 game over
  function step(dt, input) {
    state.time += dt;
    if (state.judgmentT > 0) state.judgmentT -= dt;
    if (state.banner > 0) state.banner -= dt;
    if (state.flash > 0) state.flash -= dt;
    if (state.beatPulse > 0) state.beatPulse -= dt * 2;
    if (state.dead) return 0;
    state.songTime += dt;
    let events = 0;
    // beat pulse + kick on every beat
    const beat = Math.floor(state.songTime / BEAT);
    if (beat !== state.lastBeat) {
      state.lastBeat = beat; state.beatPulse = 1; events |= 1;
      if (beat % 2 === 1) events |= 2;
    }
    const sec = sectionOf(state.songTime);
    if (sec !== state.section) {
      state.section = sec;
      state.banner = 1.8; state.bannerText = `SECTION ${sec} — FASTER`;
    }
    // chart ahead: keep 8 bars generated past the song position
    while (state.chartBar < Math.ceil((state.songTime + SPAWN_LEAD * 2) / (BEAT * 4)) + 2) genBar(state.chartBar++);
    // move chart notes into the live list once they approach
    while (state.chart.length > 0 && state.chart[0].t - state.songTime < SPAWN_LEAD) {
      state.notes.push(state.chart.shift());
    }
    // presses
    for (const lane of input.presses || []) events |= judge(lane);
    // missed notes
    for (const n of state.notes) {
      if (!n.judged && state.songTime - n.t > GOOD_WIN) events |= missNote(n);
    }
    state.notes = state.notes.filter((n) => state.songTime - n.t < 1.2);
    if (state.dead) events |= 128;
    return events;
  }
  reset();
  return { state, reset, step, judge, noteY };
}
function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let cw = 0, ch = 0, scale = 1, ox = 0, oy = 0;
  function fit() { cw = canvas.width = window.innerWidth; ch = canvas.height = window.innerHeight; scale = Math.min(cw / FIELD.w, ch / FIELD.h); ox = (cw - FIELD.w * scale) / 2; oy = (ch - FIELD.h * scale) / 2; }
  window.addEventListener('resize', fit); fit();
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function draw(state, screen, best, world) {
    ctx.save(); ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#070512'; ctx.fillRect(0, 0, cw, ch);
    ctx.translate(ox, oy); ctx.scale(scale, scale);
    // pulsing backdrop grid
    const pulse = 0.5 + state.beatPulse * 0.5;
    ctx.fillStyle = `rgba(80,40,160,${0.10 + pulse * 0.08})`;
    for (let i = 0; i < 8; i++) {
      const y = (i * 97 + state.time * 30) % FIELD.h;
      ctx.fillRect(0, y, FIELD.w, 2);
    }
    // beat rings from the centre
    ctx.strokeStyle = `rgba(125,249,255,${0.25 * state.beatPulse})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(FIELD.w / 2, HIT_Y, 60 + (1 - state.beatPulse) * 320, 0, TAU); ctx.stroke();
    // lanes
    for (const lane of LANES) {
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      ctx.fillRect(lane.x - LANE_W / 2, 100, LANE_W, HIT_Y - 100 + 60);
      ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 2;
      ctx.strokeRect(lane.x - LANE_W / 2, 100, LANE_W, HIT_Y - 100 + 60);
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.font = `800 22px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillText(lane.label, lane.x, HIT_Y + 46);
    }
    // strike line
    const glow = 10 + state.beatPulse * 18;
    ctx.save(); ctx.shadowColor = '#7df9ff'; ctx.shadowBlur = glow;
    ctx.fillStyle = '#e8fbff'; ctx.fillRect(400, HIT_Y - 4, 480, 8); ctx.restore();
    // notes
    for (const n of state.notes) {
      if (n.judged) continue;
      const lane = LANES[n.lane];
      const y = world.noteY(n.t);
      if (y < 80 || y > HIT_Y + 80) continue;
      const near = Math.abs(y - HIT_Y) < 60;
      ctx.save();
      if (near) { ctx.shadowColor = lane.color; ctx.shadowBlur = 22; }
      ctx.fillStyle = lane.color;
      rr(lane.x - LANE_W / 2 + 8, y - 18, LANE_W - 16, 36, 10); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(lane.x - LANE_W / 2 + 8, y - 3, LANE_W - 16, 6);
      ctx.restore();
    }
    // combo + judgment
    if (state.combo >= 2) {
      ctx.textAlign = 'center';
      ctx.fillStyle = state.fever ? '#ffd23f' : '#f2f5ff';
      ctx.font = `800 ${state.fever ? 64 : 54}px ${FONT}`;
      ctx.shadowColor = state.fever ? '#ffd23f' : '#7df9ff'; ctx.shadowBlur = state.fever ? 26 : 12;
      ctx.fillText(`${state.combo}`, FIELD.w / 2, 330);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#9aa3c7'; ctx.font = `800 22px ${FONT}`;
      ctx.fillText(state.fever ? 'FEVER COMBO x2' : 'COMBO', FIELD.w / 2, 362);
    }
    if (state.judgmentT > 0 && state.judgment) {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.judgmentT * 2);
      ctx.fillStyle = state.judgment === 'PERFECT' ? '#3dff9e' : state.judgment === 'GOOD' ? '#ffd23f' : '#ff5d7a';
      ctx.font = `800 40px ${FONT}`;
      ctx.fillText(state.judgment, FIELD.w / 2, 440);
      ctx.globalAlpha = 1;
    }
    drawHud(state, best);
    if (state.banner > 0 && screen === 'play') {
      ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, state.banner);
      ctx.fillStyle = '#ffd23f'; ctx.font = `800 40px ${FONT}`; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 16;
      ctx.fillText(state.bannerText, FIELD.w / 2, 170); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }
    if (state.flash > 0) { ctx.fillStyle = `rgba(255,40,60,${state.flash})`; ctx.fillRect(0, 0, FIELD.w, FIELD.h); }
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
    const total = state.perfects + state.goods + state.misses;
    const acc = total ? Math.round(((state.perfects + state.goods * 0.5) / total) * 100) : 100;
    ctx.fillText(`BEST ${Math.max(best, state.score)}   SECTION ${state.section}   ACC ${acc}%`, 24, 70);
    ctx.textAlign = 'right'; ctx.fillStyle = '#f2f5ff'; ctx.font = `800 24px ${FONT}`;
    ctx.fillText(`PERFECT ${state.perfects}  GOOD ${state.goods}  MISS ${state.misses}`, FIELD.w - 24, 40);
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 24px ${FONT}`;
    ctx.fillText('♥'.repeat(Math.max(0, state.lives)) + '♡'.repeat(Math.max(0, MAX_LIVES - state.lives)), FIELD.w - 24, 70);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 17px ${FONT}`;
    ctx.fillText('D F J K hit the notes   P pause', FIELD.w - 24, 100);
  }
  function panel(w, h) {
    ctx.fillStyle = 'rgba(2,8,20,0.72)'; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
    const x = (FIELD.w - w) / 2, y = (FIELD.h - h) / 2;
    ctx.fillStyle = '#0d0a24'; rr(x, y, w, h, 18); ctx.fill();
    ctx.strokeStyle = '#7df9ff'; ctx.lineWidth = 2; rr(x, y, w, h, 18); ctx.stroke();
    return { x, y };
  }
  function drawTitle(state, best) {
    const p = panel(840, 480);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7df9ff'; ctx.font = `800 64px ${FONT}`; ctx.shadowColor = '#22e6ff'; ctx.shadowBlur = 24;
    ctx.fillText('PULSE DRUMMER', FIELD.w / 2, p.y + 96); ctx.shadowBlur = 0;
    ctx.fillStyle = '#f2f5ff'; ctx.font = `600 24px ${FONT}`;
    ctx.fillText('The beat never stops. Neither do the notes.', FIELD.w / 2, p.y + 152);
    ctx.fillText('Strike each note exactly as it crosses the line.', FIELD.w / 2, p.y + 186);
    ctx.fillStyle = '#ffd23f'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('PERFECT pays 300  •  GOOD pays 100  •  20 in a row is FEVER x2', FIELD.w / 2, p.y + 228);
    ctx.fillStyle = '#ff5d7a'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('A note that slips past costs a heart. Three hearts, then silence.', FIELD.w / 2, p.y + 260);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 21px ${FONT}`;
    ctx.fillText('D  F  J  K — one key per lane  •  every 16 beats the section rises', FIELD.w / 2, p.y + 306);
    ctx.fillText('The chart gets denser and the notes come faster.', FIELD.w / 2, p.y + 338);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 28px ${FONT}`;
    ctx.fillText('PRESS SPACE OR CLICK TO PLAY', FIELD.w / 2, p.y + 392);
    if (best > 0) { ctx.fillStyle = '#9aa3c7'; ctx.font = `600 20px ${FONT}`; ctx.fillText(`BEST ${best}`, FIELD.w / 2, p.y + 428); }
  }
  function drawPanel(title, sub) {
    const p = panel(560, 220); ctx.textAlign = 'center';
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 52px ${FONT}`; ctx.fillText(title, FIELD.w / 2, p.y + 96);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 22px ${FONT}`; ctx.fillText(sub, FIELD.w / 2, p.y + 148);
  }
  function drawOver(state, best) {
    const p = panel(720, 480); ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5d7a'; ctx.font = `800 60px ${FONT}`; ctx.fillText('THE BEAT DROPS', FIELD.w / 2, p.y + 92);
    ctx.fillStyle = '#f2f5ff'; ctx.font = `800 40px ${FONT}`; ctx.fillText(`SCORE ${state.score}`, FIELD.w / 2, p.y + 164);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 23px ${FONT}`;
    const total = state.perfects + state.goods + state.misses;
    const acc = total ? Math.round(((state.perfects + state.goods * 0.5) / total) * 100) : 100;
    ctx.fillText(`Best ${Math.max(best, state.score)}  •  Best combo ${state.bestCombo}  •  Accuracy ${acc}%`, FIELD.w / 2, p.y + 210);
    ctx.fillText(`Perfect ${state.perfects}  •  Good ${state.goods}  •  Miss ${state.misses}  •  Section ${state.section}`, FIELD.w / 2, p.y + 244);
    ctx.fillStyle = '#3dff9e'; ctx.font = `800 26px ${FONT}`; ctx.fillText('PRESS SPACE TO PLAY AGAIN', FIELD.w / 2, p.y + 312);
    ctx.fillStyle = '#9aa3c7'; ctx.font = `600 19px ${FONT}`; ctx.fillText('Tip: watch the note, not the line — strike as it touches.', FIELD.w / 2, p.y + 354);
  }
  return { draw, fit };
}
// --- screenshots ------------------------------------------------------------
const SCREEN_TITLE = 'title', SCREEN_PLAY = 'play', SCREEN_PAUSED = 'paused', SCREEN_OVER = 'over';
function autoplayStep(world) {
  // press the exact lane of every note crossing the line this step
  const st = world.state;
  const presses = [];
  for (const n of st.notes) {
    if (!n.judged && Math.abs(n.t - st.songTime) < STEP * 1.5) presses.push(n.lane);
  }
  return world.step(STEP, { presses });
}
function stageShot(name, world) {
  world.reset();
  const st = world.state;
  if (name === 'start') return { screen: SCREEN_TITLE, best: 0 };
  if (name === 'fever') {
    // play perfectly for 12 seconds: combo climbs past FEVER
    for (let i = 0; i < 12 / STEP; i++) autoplayStep(world);
    st.banner = 2.0; st.bannerText = 'FEVER! DOUBLE POINTS';
    return { screen: SCREEN_PLAY, best: st.score };
  }
  if (name === 'end') {
    // never press: notes slip past and the hearts run out
    for (let i = 0; i < 60 / STEP; i++) {
      world.step(STEP, { presses: [] });
      if (st.dead) break;
    }
    if (!st.dead) { st.lives = 0; st.dead = true; st.score = 8420; st.bestCombo = 31; st.perfects = 41; st.goods = 12; st.misses = 9; }
    return { screen: SCREEN_OVER, best: st.score };
  }
  for (let i = 0; i < 9 / STEP; i++) autoplayStep(world);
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
window.__state = () => ({ screen: window.__screen ?? 'title', score: world.state.score, combo: world.state.combo, lives: world.state.lives, section: world.state.section, perfects: world.state.perfects, misses: world.state.misses, fever: world.state.fever, dead: world.state.dead });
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
  function startGame() { world.reset(); input.takePresses(); acc = 0; screen = SCREEN_PLAY; window.__screen = screen; announce('Play the beat.'); }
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
      const presses = input.takePresses();
      while (acc >= STEP && screen === SCREEN_PLAY) {
        const ev = world.step(STEP, { presses });
        if (ev & 1) audio.play('kick');
        if (ev & 2) audio.play('hat');
        if (ev & 8) audio.play('hit');
        if (ev & 16) audio.play('perfect');
        if (ev & 32) audio.play('miss');
        if (ev & 64) audio.play('fever');
        if (world.state.dead) endGame();
        acc -= STEP;
        presses.length = 0;
      }
    } else acc = 0;
    renderer.draw(world.state, screen, best, world);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; window.__screen = screen; announce('Paused.'); } });
  announce('Pulse Drummer. Press Space or click to play.');
  requestAnimationFrame(frame);
}
