// Solitaire Royale — Klondike solitaire on golden felt.
// Drag or click-to-move, double-click to foundation, undo, hint,
// auto-collect, draw-1 / draw-3, score + timer, WebAudio SFX.
'use strict';

const SUITS = ['♠', '♥', '♣', '♦'];           // spades hearts clubs diamonds
const SUIT_NAMES = ['spades', 'hearts', 'clubs', 'diamonds'];
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const isRed = (c) => c.suit === 1 || c.suit === 3;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------------- audio ---------------- */
let actx = null;
let muted = localStorage.getItem('solitaire-royale-muted') === '1';
function audio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* no audio */ } }
  if (actx && actx.state === 'suspended') actx.resume();
  return actx;
}
function tone(freq, dur, type, vol, when, slideTo) {
  if (muted) return;
  const ac = audio(); if (!ac) return;
  const t = ac.currentTime + (when || 0);
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol || 0.12, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noiseBurst(dur, vol, freq) {
  if (muted) return;
  const ac = audio(); if (!ac) return;
  const n = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, n, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = ac.createBufferSource(); src.buffer = buf;
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 1800; f.Q.value = 0.8;
  const g = ac.createGain(); g.gain.value = vol || 0.15;
  src.connect(f).connect(g).connect(ac.destination); src.start();
}
const sfx = {
  flip()   { noiseBurst(0.09, 0.20, 2600); },
  place()  { noiseBurst(0.06, 0.16, 1200); tone(190, 0.07, 'triangle', 0.10); },
  pickup() { noiseBurst(0.05, 0.10, 2000); },
  bad()    { tone(150, 0.16, 'square', 0.05, 0, 110); },
  home()   { tone(660, 0.12, 'sine', 0.12); tone(990, 0.18, 'sine', 0.10, 0.07); },
  deal()   { noiseBurst(0.07, 0.14, 2200); },
  win()    { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.34, 'triangle', 0.16, i * 0.14)); },
};

/* ---------------- state ---------------- */
let S = null;              // game state
let selected = null;       // {from:{type,i}, index}
let hintMark = null;       // {from, index, to} for highlight
let dealing = false;
let lastFlippedId = -1;
let drawPref = +(localStorage.getItem('solitaire-royale-draw') || 1) === 3 ? 3 : 1;
let best = JSON.parse(localStorage.getItem('solitaire-royale-best') || '{"score":0,"time":0,"wins":0,"games":0}');

function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function newGame(draw, seed) {
  const rnd = seed != null ? mulberry(seed) : Math.random;
  const deck = [];
  for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++)
    deck.push({ id: s * 13 + (r - 1), suit: s, rank: r, faceUp: false });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const tableau = [[], [], [], [], [], [], []];
  for (let col = 0; col < 7; col++)
    for (let n = 0; n <= col; n++) {
      const c = deck.pop();
      c.faceUp = n === col;
      tableau[col].push(c);
    }
  S = {
    stock: deck, waste: [], foundations: [[], [], [], []], tableau,
    draw: draw === 3 ? 3 : 1, score: 0, moves: 0, redeals: 0,
    elapsed: 0, started: false, won: false, history: [],
  };
  selected = null; hintMark = null; lastFlippedId = -1;
  return S;
}

const pileOf = (ref) =>
  ref.type === 'waste' ? S.waste :
  ref.type === 'stock' ? S.stock :
  ref.type === 'foundation' ? S.foundations[ref.i] : S.tableau[ref.i];
const topOf = (pile) => pile[pile.length - 1];

function snapshot() {
  return JSON.stringify({
    stock: S.stock, waste: S.waste, foundations: S.foundations, tableau: S.tableau,
    score: S.score, moves: S.moves, redeals: S.redeals,
  });
}
function pushHistory() {
  S.history.push(snapshot());
  if (S.history.length > 300) S.history.shift();
}
function undo() {
  if (!S || !S.history.length || S.won) return false;
  const prev = JSON.parse(S.history.pop());
  Object.assign(S, prev);
  selected = null; hintMark = null; lastFlippedId = -1;
  sfx.flip(); render();
  return true;
}

/* ---------------- rules ---------------- */
function canOnTableau(card, pile) {
  if (!pile.length) return card.rank === 13;                 // only King
  const t = topOf(pile);
  return t.faceUp && t.rank === card.rank + 1 && isRed(t) !== isRed(card);
}
function canOnFoundation(card, pile) {
  if (!pile.length) return card.rank === 1;                  // only Ace
  const t = topOf(pile);
  return t.suit === card.suit && card.rank === t.rank + 1;
}
// Is the stack starting at tableau[col][index] a legal descending run?
function movableRun(col, index) {
  const pile = S.tableau[col];
  if (index < 0 || index >= pile.length || !pile[index].faceUp) return false;
  for (let k = index; k < pile.length - 1; k++) {
    const a = pile[k], b = pile[k + 1];
    if (!b.faceUp || a.rank !== b.rank + 1 || isRed(a) === isRed(b)) return false;
  }
  return true;
}
function foundationFor(card) {
  for (let i = 0; i < 4; i++) if (canOnFoundation(card, S.foundations[i])) return i;
  return -1;
}
function checkWin() {
  return S.foundations.reduce((n, f) => n + f.length, 0) === 52;
}
function allFaceUp() {
  return !S.stock.length && !S.waste.length &&
    S.tableau.every((p) => p.every((c) => c.faceUp));
}

function startClockIfNeeded() { if (!S.started) { S.started = true; } }

// Move `count` cards from ref (starting at index) to target ref.
// Returns true on success. Caller handles rendering/sound choice via opts.
function tryMove(from, index, to, opts) {
  opts = opts || {};
  if (!S || S.won) return false;
  const src = pileOf(from), dst = pileOf(to);
  if (!src.length || index < 0 || index >= src.length) return false;
  const count = src.length - index;
  if (from.type === 'waste' || from.type === 'foundation') {
    if (index !== src.length - 1) return false;
  } else if (from.type === 'tableau') {
    if (!movableRun(from.i, index)) return false;
  } else return false;
  if (to.type === 'foundation') {
    if (count !== 1 || !canOnFoundation(src[index], dst)) return false;
  } else if (to.type === 'tableau') {
    if (from.type === 'tableau' && from.i === to.i) return false;
    if (!canOnTableau(src[index], dst)) return false;
  } else return false;

  if (!opts.noHistory) pushHistory();
  startClockIfNeeded();
  const moving = src.splice(index, count);
  dst.push(...moving);
  S.moves++;
  // scoring (classic)
  if (to.type === 'foundation') S.score += 10;
  else if (from.type === 'waste') S.score += 5;
  else if (from.type === 'foundation') S.score = Math.max(0, S.score - 15);
  // flip exposed tableau card
  lastFlippedId = -1;
  if (from.type === 'tableau' && src.length && !topOf(src).faceUp) {
    topOf(src).faceUp = true;
    lastFlippedId = topOf(src).id;
    S.score += 5;
  }
  selected = null; hintMark = null;
  if (checkWin()) { onWin(); return true; }
  if (!opts.quiet) (to.type === 'foundation' ? sfx.home : sfx.place)();
  if (lastFlippedId >= 0 && !opts.quiet) setTimeout(() => sfx.flip(), 60);
  render();
  return true;
}

function drawStock() {
  if (!S || S.won) return false;
  if (!S.stock.length) return recycle();
  pushHistory(); startClockIfNeeded();
  const n = Math.min(S.draw, S.stock.length);
  for (let k = 0; k < n; k++) {
    const c = S.stock.pop();
    c.faceUp = true;
    S.waste.push(c);
  }
  S.moves++; selected = null; hintMark = null;
  sfx.flip(); render();
  return true;
}
function recycle() {
  if (!S.waste.length) return false;
  pushHistory(); startClockIfNeeded();
  S.stock = S.waste.reverse().map((c) => ({ ...c, faceUp: false }));
  S.waste = [];
  S.redeals++; S.moves++;
  S.score = Math.max(0, S.score - (S.draw === 1 ? 20 : 10));
  selected = null; hintMark = null;
  sfx.deal(); render();
  toast('Stock recycled (−' + (S.draw === 1 ? 20 : 10) + ' pts)');
  return true;
}

// Double-click / auto: send a single top card to its foundation.
function sendHome(from) {
  const src = pileOf(from);
  if (!src.length) return false;
  const card = topOf(src);
  if (!card.faceUp) return false;
  const fi = foundationFor(card);
  if (fi < 0) return false;
  return tryMove(from, src.length - 1, { type: 'foundation', i: fi });
}

let autoTimer = null;
function autoCollect() {
  if (!S || S.won || autoTimer) return 0;
  // count what's collectable right now (for the toast / selftest)
  const step = () => {
    let moved = false;
    if (S.waste.length && foundationFor(topOf(S.waste)) >= 0) moved = sendHome({ type: 'waste' });
    if (!moved) for (let i = 0; i < 7 && !moved; i++)
      if (S.tableau[i].length && foundationFor(topOf(S.tableau[i])) >= 0)
        moved = sendHome({ type: 'tableau', i });
    if (moved && !S.won) { autoTimer = setTimeout(step, 110); }
    else { autoTimer = null; render(); }
    return moved;
  };
  const first = step();    // each sendHome pushes its own undo step
  if (!first) { toast('Nothing can go home yet — build the foundations from the Aces.'); sfx.bad(); }
  return first ? 1 : 0;
}

function cardName(c) { return RANKS[c.rank] + SUITS[c.suit]; }
function findHint() {
  if (!S || S.won) return null;
  // 1. anything home to a foundation
  const tops = [];
  if (S.waste.length) tops.push({ from: { type: 'waste' }, card: topOf(S.waste) });
  S.tableau.forEach((p, i) => { if (p.length) tops.push({ from: { type: 'tableau', i }, card: topOf(p) }); });
  for (const t of tops) {
    const fi = foundationFor(t.card);
    if (fi >= 0) return { from: t.from, index: pileOf(t.from).length - 1, to: { type: 'foundation', i: fi },
                          text: 'Send ' + cardName(t.card) + ' home to its foundation.' };
  }
  // 2. waste -> tableau
  if (S.waste.length) {
    const c = topOf(S.waste);
    for (let i = 0; i < 7; i++) if (canOnTableau(c, S.tableau[i]))
      return { from: { type: 'waste' }, index: S.waste.length - 1, to: { type: 'tableau', i },
               text: 'Play ' + cardName(c) + ' from the waste onto column ' + (i + 1) + '.' };
  }
  // 3. tableau -> tableau (prefer moves that flip a face-down card)
  let fallback = null;
  for (let i = 0; i < 7; i++) {
    const pile = S.tableau[i];
    for (let idx = 0; idx < pile.length; idx++) {
      if (!movableRun(i, idx)) continue;
      const c = pile[idx];
      for (let j = 0; j < 7; j++) {
        if (j === i || !canOnTableau(c, S.tableau[j])) continue;
        const flips = idx > 0 && !pile[idx - 1].faceUp;
        const kingShuffle = c.rank === 13 && idx === 0;   // pointless King-to-empty
        const h = { from: { type: 'tableau', i }, index: idx, to: { type: 'tableau', j },
                    text: 'Move ' + cardName(c) + ' to column ' + (j + 1) + (flips ? ' — it flips a hidden card!' : '.') };
        if (flips) return h;
        if (!kingShuffle && !fallback) fallback = h;
      }
    }
  }
  if (fallback) return fallback;
  // 4. draw / recycle
  if (S.stock.length) return { from: { type: 'stock' }, index: -1, to: null, text: 'No plays — draw from the stock.' };
  if (S.waste.length) return { from: { type: 'stock' }, index: -1, to: null, text: 'Recycle the waste back into the stock.' };
  return null;
}

/* ---------------- layout & rendering ---------------- */
let CW = 96, CH = 134, GAP = 14, OFF_UP = 40, OFF_DOWN = 18, FAN = 27;
function layout() {
  const avail = Math.min(window.innerWidth - 20, 1080);
  GAP = avail < 560 ? 7 : 14;
  CW = Math.floor((avail - GAP * 6) / 7);
  CW = clamp(CW, 40, 118);
  CH = Math.round(CW * 1.4);
  OFF_UP = Math.round(clamp(CH * 0.30, 17, 42));
  OFF_DOWN = Math.round(clamp(CH * 0.135, 8, 19));
  FAN = Math.round(CW * 0.28);
  const r = document.documentElement.style;
  r.setProperty('--cw', CW + 'px');
  r.setProperty('--ch', CH + 'px');
  r.setProperty('--gap', GAP + 'px');
}

function cardEl(card, ref, index) {
  const el = document.createElement('div');
  el.dataset.type = ref.type;
  el.dataset.i = ref.i != null ? ref.i : '';
  el.dataset.index = index;
  el.dataset.id = card.id;
  if (!card.faceUp) {
    el.className = 'card back';
    el.setAttribute('aria-label', 'Face-down card');
    return el;
  }
  el.className = 'card' + (isRed(card) ? ' red' : '');
  const r = RANKS[card.rank], s = SUITS[card.suit];
  let center;
  if (card.rank >= 11) center = `<div class="face"><div class="fl">${r}</div><div class="fs">${s}</div></div>`;
  else if (card.rank === 1) center = `<div class="pip" style="font-size:calc(var(--cw)*.68)">${s}</div>`;
  else center = `<div class="pip">${s}</div>`;
  el.innerHTML =
    `<div class="corner">${r}<span class="s">${s}</span></div>` + center +
    `<div class="corner br">${r}<span class="s">${s}</span></div>`;
  el.setAttribute('aria-label', r + ' of ' + SUIT_NAMES[card.suit]);
  if (card.id === lastFlippedId) el.classList.add('flip');
  return el;
}

function slotEl(ref, ghost) {
  const el = document.createElement('div');
  el.className = 'slot';
  el.dataset.type = ref.type;
  el.dataset.i = ref.i != null ? ref.i : '';
  el.dataset.index = -1;
  if (ghost) el.innerHTML = `<div class="ghost">${ghost}</div>`;
  if (hintMark && hintMark.to && hintMark.to.type === ref.type && hintMark.to.i === ref.i)
    el.classList.add('hint');
  return el;
}

function markSelected(el, ref, index) {
  if (selected && selected.from.type === ref.type && selected.from.i === ref.i && index >= selected.index)
    el.classList.add('selected');
  if (hintMark && hintMark.from.type === ref.type && hintMark.from.i === ref.i && index >= hintMark.index && hintMark.index >= 0)
    el.classList.add('hint');
}

function fmtTime(sec) {
  sec = Math.floor(sec);
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}

function render() {
  if (!S) return;
  const board = $('board');
  board.innerHTML = '';

  /* top row: stock, waste, spacer, foundations */
  const top = document.createElement('div');
  top.className = 'row'; top.id = 'top-row';

  const stockSlot = slotEl({ type: 'stock' }, S.stock.length ? '' : '↻');
  stockSlot.id = 'stock-slot';
  if (!S.stock.length && S.waste.length) stockSlot.classList.add('recycle');
  if (hintMark && hintMark.from.type === 'stock') stockSlot.classList.add('hint');
  top.appendChild(stockSlot);
  if (S.stock.length) {
    const back = cardEl(topOf(S.stock), { type: 'stock' }, S.stock.length - 1);
    back.style.left = '0px'; back.style.top = '0px';
    stockSlot.appendChild(back);
    const badge = document.createElement('div');
    badge.textContent = S.stock.length;
    badge.style.cssText = 'position:absolute;right:-6px;bottom:-6px;z-index:3;background:#0b3d22;' +
      'border:1px solid rgba(232,193,90,.7);color:#e8c15a;border-radius:999px;padding:1px 7px;' +
      'font-size:11px;font-weight:800;pointer-events:none';
    stockSlot.appendChild(badge);
  }

  const wasteSlot = slotEl({ type: 'waste' }, '');
  wasteSlot.id = 'waste-slot';
  wasteSlot.style.overflow = 'visible';
  top.appendChild(wasteSlot);
  const fanN = S.draw === 3 ? Math.min(3, S.waste.length) : Math.min(1, S.waste.length);
  for (let k = 0; k < fanN; k++) {
    const idx = S.waste.length - fanN + k;
    const el = cardEl(S.waste[idx], { type: 'waste' }, idx);
    el.style.left = (k * FAN) + 'px'; el.style.top = '0px'; el.style.zIndex = k + 1;
    if (k === fanN - 1) markSelected(el, { type: 'waste' }, idx);
    wasteSlot.appendChild(el);
  }

  const spacer = document.createElement('div');
  spacer.className = 'spacer';
  top.appendChild(spacer);

  S.foundations.forEach((pile, i) => {
    const slot = slotEl({ type: 'foundation', i }, pile.length ? '' : SUITS[i]);
    top.appendChild(slot);
    if (pile.length) {
      const el = cardEl(topOf(pile), { type: 'foundation', i }, pile.length - 1);
      el.style.left = '0px'; el.style.top = '0px';
      markSelected(el, { type: 'foundation', i }, pile.length - 1);
      slot.appendChild(el);
    }
  });
  board.appendChild(top);

  /* tableau */
  const row = document.createElement('div');
  row.className = 'row';
  S.tableau.forEach((pile, i) => {
    const col = document.createElement('div');
    col.className = 'pile';
    col.dataset.type = 'tableau'; col.dataset.i = i;
    const slot = slotEl({ type: 'tableau', i }, pile.length ? '' : 'K');
    col.appendChild(slot);
    let y = 0;
    pile.forEach((card, idx) => {
      const el = cardEl(card, { type: 'tableau', i }, idx);
      el.style.left = '0px'; el.style.top = y + 'px'; el.style.zIndex = idx + 1;
      if (dealing) { el.classList.add('deal'); el.style.animationDelay = (i * 70 + idx * 45) + 'ms'; }
      markSelected(el, { type: 'tableau', i }, idx);
      col.appendChild(el);
      y += card.faceUp ? OFF_UP : OFF_DOWN;
    });
    col.style.height = (pile.length ? (y - (topOf(pile).faceUp ? OFF_UP : OFF_DOWN)) + CH : CH) + 'px';
    row.appendChild(col);
  });
  board.appendChild(row);
  if (dealing) setTimeout(() => { dealing = false; }, 1400);

  /* HUD */
  $('st-score').textContent = S.score;
  $('st-moves').textContent = S.moves;
  $('st-time').textContent = fmtTime(S.elapsed);
  $('st-best').textContent = best.score ? best.score : '—';
  $('btn-undo').disabled = !S.history.length;
  $('btn-auto').classList.toggle('pulse', !S.won && allFaceUp());
  $('status').textContent = 'Score ' + S.score + ', moves ' + S.moves +
    ', foundations ' + S.foundations.reduce((n, f) => n + f.length, 0) + ' of 52.';
}

let toastTimer = null;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

/* ---------------- win / overlays ---------------- */
let paused = false;
function onWin() {
  S.won = true;
  const timeBonus = Math.max(0, 700 - Math.floor(S.elapsed));
  S.score += timeBonus;
  best.wins++; best.games++;
  if (S.score > best.score) best.score = S.score;
  if (!best.time || S.elapsed < best.time) best.time = Math.floor(S.elapsed);
  localStorage.setItem('solitaire-royale-best', JSON.stringify(best));
  render();
  sfx.win();
  confettiBurst();
  $('win-score').textContent = S.score;
  $('win-time').textContent = fmtTime(S.elapsed);
  $('win-moves').textContent = S.moves;
  $('win-best').innerHTML = 'Best score <b>' + best.score + '</b> · fastest win <b>' +
    fmtTime(best.time) + '</b> · wins <b>' + best.wins + '</b>' +
    (timeBonus ? ' · time bonus +' + timeBonus : '');
  setTimeout(() => { $('ov-win').hidden = false; }, 900);
}

function showMenuBest() {
  $('menu-best').innerHTML = best.games
    ? 'Best score <b>' + best.score + '</b> · wins <b>' + best.wins + '/' + best.games + '</b>' +
      (best.time ? ' · fastest <b>' + fmtTime(best.time) + '</b>' : '')
    : 'No wins yet — the felt is waiting.';
  $('pick-draw1').classList.toggle('on', drawPref === 1);
  $('pick-draw3').classList.toggle('on', drawPref === 3);
}

function startGame(draw, seed) {
  if (autoTimer) { clearTimeout(autoTimer); autoTimer = null; }
  drawPref = draw === 3 ? 3 : 1;
  localStorage.setItem('solitaire-royale-draw', String(drawPref));
  newGame(drawPref, seed);
  paused = false;
  $('ov-menu').hidden = true;
  $('ov-pause').hidden = true;
  $('ov-win').hidden = true;
  dealing = true;
  layout(); render();
  let n = 0;
  const iv = setInterval(() => { sfx.deal(); if (++n > 6) clearInterval(iv); }, 90);
}

/* ---------------- input: click, double-click, drag ---------------- */
function refFromEl(el) {
  return { type: el.dataset.type, i: el.dataset.i === '' ? undefined : +el.dataset.i };
}
function isMovable(ref, index) {
  if (ref.type === 'waste') return index === S.waste.length - 1 && S.waste.length > 0;
  if (ref.type === 'foundation') return index === S.foundations[ref.i].length - 1 && S.foundations[ref.i].length > 0;
  if (ref.type === 'tableau') return movableRun(ref.i, index);
  return false;
}

let lastClick = { id: -1, t: 0 };
function handleClick(ref, index, cardId) {
  if (!S || S.won || paused) return;
  audio();
  if (ref.type === 'stock') { drawStock(); return; }
  const now = performance.now();
  const dbl = cardId >= 0 && lastClick.id === cardId && now - lastClick.t < 380;
  lastClick = { id: cardId, t: now };
  if (dbl && isMovable(ref, index) && index === pileOf(ref).length - 1) {
    if (sendHome(ref)) return;
    toast('That card cannot go home yet.'); sfx.bad();
    return;
  }
  // complete a pending selection onto this target
  if (selected && (selected.from.type !== ref.type || selected.from.i !== ref.i)) {
    const to = (ref.type === 'tableau' || ref.type === 'foundation') ? ref : null;
    if (to && tryMove(selected.from, selected.index, to)) return;
    if (to) { sfx.bad(); toast('That move is not legal.'); }
  }
  if (index >= 0 && isMovable(ref, index)) {
    if (selected && selected.from.type === ref.type && selected.from.i === ref.i && selected.index === index) {
      selected = null;                       // click again to deselect
    } else {
      selected = { from: ref, index };
      sfx.pickup();
    }
    render();
  } else if (selected) {
    selected = null; render();
  }
}

let drag = null;   // {from,index,startX,startY,active,els,dx,dy}
function onPointerDown(e) {
  if (!S || S.won || paused || e.button > 0) return;
  const el = e.target.closest('.card, .slot');
  if (!el || !$('board').contains(el)) return;
  const ref = refFromEl(el);
  const index = +el.dataset.index;
  if (ref.type !== 'stock' && index >= 0 && isMovable(ref, index)) {
    drag = { from: ref, index, startX: e.clientX, startY: e.clientY, active: false, els: [] };
  }
}
function onPointerMove(e) {
  if (!drag) return;
  const dx = e.clientX - drag.startX, dy = e.clientY - drag.startY;
  if (!drag.active) {
    if (Math.hypot(dx, dy) < 7) return;
    // begin drag: clone the moving stack into the drag layer
    drag.active = true;
    selected = null; hintMark = null;
    const pile = pileOf(drag.from);
    const srcEls = [...document.querySelectorAll('#board .card')].filter((el) => {
      const r = refFromEl(el);
      return r.type === drag.from.type && r.i === drag.from.i && +el.dataset.index >= drag.index;
    });
    const layer = $('drag-layer');
    layer.innerHTML = '';
    srcEls.forEach((el, k) => {
      const rect = el.getBoundingClientRect();
      if (k === 0) { drag.dx = drag.startX - rect.left; drag.dy = drag.startY - rect.top; drag.baseX = rect.left; drag.baseY = rect.top; }
      const clone = el.cloneNode(true);
      clone.classList.remove('selected', 'hint', 'deal', 'flip');
      clone.style.left = rect.left + 'px';
      clone.style.top = rect.top + 'px';
      clone.dataset.offY = rect.top - drag.baseY;
      layer.appendChild(clone);
      el.classList.add('dim');
      drag.els.push(clone);
    });
    sfx.pickup();
    if (!drag.els.length) { drag = null; return; }
    void pile;
  }
  drag.els.forEach((clone) => {
    clone.style.left = (e.clientX - drag.dx) + 'px';
    clone.style.top = (e.clientY - drag.dy + (+clone.dataset.offY)) + 'px';
  });
}
function dropTarget(x, y) {
  // nearest tableau/foundation slot whose rect (extended downward for
  // tableau columns) contains the point; fall back to closest centre.
  let bestRef = null, bestDist = 1e9;
  document.querySelectorAll('#board .slot').forEach((slot) => {
    const ref = refFromEl(slot);
    if (ref.type !== 'tableau' && ref.type !== 'foundation') return;
    let r = slot.getBoundingClientRect();
    if (ref.type === 'tableau') {
      const col = slot.parentElement.getBoundingClientRect();
      r = { left: col.left, right: col.right, top: col.top, bottom: col.bottom };
    }
    const inside = x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 6 && y <= r.bottom + 6;
    const cx = (r.left + r.right) / 2, cy = Math.min(y, r.bottom);
    const d = Math.hypot(x - cx, y - cy);
    if (inside && d < bestDist) { bestDist = d; bestRef = ref; }
  });
  return bestRef;
}
function onPointerUp(e) {
  if (!drag) return;
  const wasActive = drag.active;
  const from = drag.from, index = drag.index;
  $('drag-layer').innerHTML = '';
  drag = null;
  if (!wasActive) return;                    // plain click handled by click event
  suppressClick = true;
  setTimeout(() => { suppressClick = false; }, 60);
  const to = dropTarget(e.clientX, e.clientY);
  if (to && tryMove(from, index, to)) return;
  sfx.bad();
  render();                                  // snap back
  const el = document.querySelector(`#board .card[data-type="${from.type}"][data-index="${index}"]`);
  if (el) el.classList.add('shake');
}
let suppressClick = false;

function onBoardClick(e) {
  if (suppressClick) return;
  const el = e.target.closest('.card, .slot');
  if (!el) { if (selected) { selected = null; render(); } return; }
  handleClick(refFromEl(el), +el.dataset.index, el.dataset.id != null ? +el.dataset.id : -1);
}

/* ---------------- ambient dust + confetti ---------------- */
const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function fitCanvas(cv) { cv.width = window.innerWidth; cv.height = window.innerHeight; }
const dustCv = $('dust'), confCv = $('confetti');
const motes = Array.from({ length: 70 }, () => ({
  x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.9,
  vx: (Math.random() - 0.5) * 0.00022, vy: -0.00012 - Math.random() * 0.0003,
  tw: Math.random() * Math.PI * 2,
}));
function drawDust(t) {
  const ctx = dustCv.getContext('2d');
  ctx.clearRect(0, 0, dustCv.width, dustCv.height);
  for (const m of motes) {
    m.x = (m.x + m.vx + 1) % 1; m.y = (m.y + m.vy + 1) % 1;
    const a = 0.16 + 0.30 * (0.5 + 0.5 * Math.sin(t / 900 + m.tw));
    ctx.beginPath();
    ctx.arc(m.x * dustCv.width, m.y * dustCv.height, m.r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(232,193,90,' + a.toFixed(3) + ')';
    ctx.fill();
  }
  if (!reduced && !document.hidden) requestAnimationFrame(drawDust);
}
let confetti = [];
function confettiBurst() {
  if (reduced) return;
  const colors = ['#e8c15a', '#c0273a', '#ffffff', '#2ea36b', '#f4d67c'];
  for (let i = 0; i < 220; i++) confetti.push({
    x: Math.random() * confCv.width, y: -30 - Math.random() * confCv.height * 0.4,
    vx: (Math.random() - 0.5) * 2.4, vy: 2 + Math.random() * 3.4,
    w: 6 + Math.random() * 7, h: 9 + Math.random() * 9,
    rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.24,
    color: colors[i % colors.length],
  });
  requestAnimationFrame(drawConfetti);
}
function drawConfetti() {
  const ctx = confCv.getContext('2d');
  ctx.clearRect(0, 0, confCv.width, confCv.height);
  confetti = confetti.filter((p) => p.y < confCv.height + 40);
  for (const p of confetti) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.035; p.rot += p.vr;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    ctx.restore();
  }
  if (confetti.length) requestAnimationFrame(drawConfetti);
  else ctx.clearRect(0, 0, confCv.width, confCv.height);
}

/* ---------------- controls ---------------- */
function setPaused(v) {
  if (!S || S.won) return;
  paused = v;
  $('ov-pause').hidden = !v;
}
function updateMuteBtn() { $('btn-mute').textContent = muted ? '🔇' : '🔊'; }
function doHint() {
  if (!S || S.won || paused) return;
  const h = findHint();
  if (!h) { toast('No moves left — start a new deal.'); sfx.bad(); return; }
  hintMark = h; selected = null;
  toast('💡 ' + h.text);
  tone(880, 0.12, 'sine', 0.08);
  render();
  setTimeout(() => { if (hintMark === h) { hintMark = null; render(); } }, 2400);
}

function wire() {
  $('board').addEventListener('click', onBoardClick);
  $('board').addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('resize', () => { layout(); fitCanvas(dustCv); fitCanvas(confCv); render(); });

  $('pick-draw1').onclick = () => { drawPref = 1; showMenuBest(); };
  $('pick-draw3').onclick = () => { drawPref = 3; showMenuBest(); };
  $('btn-start').onclick = () => { audio(); best.games++; localStorage.setItem('solitaire-royale-best', JSON.stringify(best)); startGame(drawPref); };
  $('btn-again').onclick = () => { best.games++; localStorage.setItem('solitaire-royale-best', JSON.stringify(best)); startGame(drawPref); };
  $('btn-new').onclick = () => { if (S && !S.won) { best.games++; localStorage.setItem('solitaire-royale-best', JSON.stringify(best)); } startGame(drawPref); };
  $('btn-pause-new').onclick = () => startGame(drawPref);
  $('btn-resume').onclick = () => setPaused(false);
  $('btn-pause').onclick = () => setPaused(true);
  $('btn-undo').onclick = () => undo();
  $('btn-hint').onclick = doHint;
  $('btn-auto').onclick = () => autoCollect();
  $('btn-mute').onclick = () => {
    muted = !muted;
    localStorage.setItem('solitaire-royale-muted', muted ? '1' : '0');
    updateMuteBtn();
  };
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (!$('ov-menu').hidden) { if (k === 'enter' || k === ' ') { e.preventDefault(); $('btn-start').click(); } return; }
    if (k === 'p' || k === 'escape') setPaused(!paused);
    else if (paused) return;
    else if (k === 'u') undo();
    else if (k === 'h') doHint();
    else if (k === 'a') autoCollect();
    else if (k === 'r') $('btn-new').click();
    else if (k === 'm') $('btn-mute').click();
    else if (k === ' ' || k === 'enter') { e.preventDefault(); drawStock(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !reduced) requestAnimationFrame(drawDust);
  });

  setInterval(() => {
    if (S && S.started && !S.won && !paused && $('ov-menu').hidden) {
      S.elapsed += 0.25;
      $('st-time').textContent = fmtTime(S.elapsed);
    }
  }, 250);
}

/* ---------------- self-test (?selftest=1) ---------------- */
function selftest() {
  const results = [];
  const check = (name, cond) => results.push([name, !!cond]);
  const C = (suit, rank, faceUp = true) => ({ id: suit * 13 + rank - 1, suit, rank, faceUp });
  const blank = () => {
    newGame(1, 42);
    S.stock = []; S.waste = []; S.foundations = [[], [], [], []];
    S.tableau = [[], [], [], [], [], [], []];
    S.score = 0; S.moves = 0; S.history = []; S.won = false;
  };

  // deal shape
  newGame(1, 1234);
  check('deal: tableau sizes 1..7', S.tableau.every((p, i) => p.length === i + 1));
  check('deal: stock 24, tops face up',
    S.stock.length === 24 && S.tableau.every((p) => topOf(p).faceUp) &&
    S.tableau.every((p) => p.slice(0, -1).every((c) => !c.faceUp)));
  const ids = new Set([...S.stock, ...S.tableau.flat()].map((c) => c.id));
  check('deal: 52 unique cards', ids.size === 52);

  // tableau rules
  blank();
  S.tableau[0] = [C(0, 8)];                       // 8♠ black
  S.waste = [C(1, 7)];                            // 7♥ red -> legal
  check('legal: red 7 on black 8', tryMove({ type: 'waste' }, 0, { type: 'tableau', i: 0 }));
  check('score: waste->tableau +5', S.score === 5);
  S.waste = [C(3, 6)];                            // 6♦ red on 7♥ red -> illegal
  check('illegal: red on red', !tryMove({ type: 'waste' }, 0, { type: 'tableau', i: 0 }));
  S.waste = [C(0, 5)];                            // 5♠ on 7♥ wrong rank
  check('illegal: rank gap', !tryMove({ type: 'waste' }, 0, { type: 'tableau', i: 0 }));
  S.waste = [C(2, 12)];                           // Q♣ to empty column
  check('illegal: queen to empty', !tryMove({ type: 'waste' }, 0, { type: 'tableau', i: 1 }));
  S.waste = [C(2, 13)];                           // K♣ to empty column
  check('legal: king to empty', tryMove({ type: 'waste' }, 0, { type: 'tableau', i: 1 }));

  // run moving + flip bonus
  blank();
  S.tableau[0] = [C(3, 4, false), C(0, 9), C(1, 8)];   // hidden 4♦, 9♠ 8♥
  S.tableau[1] = [C(1, 10)];                           // 10♥
  check('legal: move run 9♠8♥ onto 10♥', tryMove({ type: 'tableau', i: 0 }, 1, { type: 'tableau', i: 1 }));
  check('flip: exposed card turned +5', S.tableau[0][0].faceUp && S.score === 5);
  check('undo restores run + hides card', undo() && S.tableau[0].length === 3 && !S.tableau[0][0].faceUp && S.score === 0);
  S.tableau[2] = [C(1, 9), C(3, 8)];                   // 9♥ 8♦ both red: not a run
  check('illegal: broken run cannot move', !movableRun(2, 0));

  // foundation rules
  blank();
  S.waste = [C(0, 2)];
  check('illegal: 2 to empty foundation', !sendHome({ type: 'waste' }));
  S.waste = [C(0, 1)];
  check('legal: ace home (+10)', sendHome({ type: 'waste' }) && S.score === 10);
  S.waste = [C(1, 2)];                                 // 2♥ cannot follow A♠
  check('illegal: wrong suit on foundation', !sendHome({ type: 'waste' }));
  S.waste = [C(0, 2)];
  check('legal: 2♠ follows A♠', sendHome({ type: 'waste' }) && S.foundations[0].length === 2);

  // draw 1 / draw 3 / recycle
  newGame(1, 7);
  const stockBefore = S.stock.map((c) => c.id);
  drawStock();
  check('draw1: one card to waste', S.waste.length === 1 && S.stock.length === 23 &&
    S.waste[0].id === stockBefore[stockBefore.length - 1]);
  newGame(3, 7);
  drawStock();
  check('draw3: three cards to waste', S.waste.length === 3 && S.stock.length === 21);
  while (S.stock.length) drawStock();
  const wasteOrder = S.waste.map((c) => c.id);
  S.score = 100;
  recycle();
  check('recycle: waste back to stock face-down, -10 in draw3',
    S.stock.length === 24 && S.waste.length === 0 && S.stock.every((c) => !c.faceUp) && S.score === 90);
  drawStock();
  check('recycle: same order redrawn', S.waste.map((c) => c.id).join() === wasteOrder.slice(0, 3).join());

  // hint
  blank();
  S.tableau[0] = [C(0, 1)];                            // A♠ can go home
  const h = findHint();
  check('hint: finds ace home', h && h.to && h.to.type === 'foundation');
  blank();
  S.stock = [C(0, 5, false)];
  check('hint: suggests draw when stuck', (findHint() || {}).from?.type === 'stock');

  // auto-collect to a win
  blank();
  for (let s = 0; s < 4; s++)
    for (let r = 1; r <= 12; r++) S.foundations[s].push(C(s, r));
  S.tableau[0] = [C(0, 13)]; S.tableau[1] = [C(1, 13)];
  S.tableau[2] = [C(2, 13)]; S.waste = [C(3, 13)];
  check('pre-win: not won at 48', !checkWin());
  let guard = 0;
  while (!S.won && guard++ < 10) {   // drive the cascade synchronously
    let moved = S.waste.length && sendHome({ type: 'waste' });
    for (let i = 0; i < 7 && !moved; i++)
      if (S.tableau[i].length) moved = sendHome({ type: 'tableau', i });
    if (!moved) break;
  }
  check('win: 52 home triggers win state', S.won && checkWin());

  /* DOM flow: menu -> deal -> click/drag/undo/hint/pause/new */
  startGame(1, 99);
  check('flow: start hides menu, stock 24', $('ov-menu').hidden && S.stock.length === 24);
  blank();
  S.stock = [C(2, 5, false)];
  S.waste = [C(1, 7)];                       // 7♥
  S.tableau[0] = [C(0, 1)];                  // A♠
  S.tableau[1] = [C(0, 8)];                  // 8♠
  S.tableau[2] = [C(2, 13)];                 // K♣
  render();
  const q = (sel) => document.querySelector(sel);
  q('#stock-slot .card').click();
  check('flow: click stock draws to waste', S.waste.length === 2 && S.moves === 1);
  q('#waste-slot .card').click();            // select 5♣
  q('.card[data-type="tableau"][data-i="1"]').click();   // 5 on 8: illegal
  check('flow: illegal click-move rejected', S.tableau[1].length === 1 && S.waste.length === 2);
  $('btn-undo').click();
  check('flow: undo button undoes draw', S.waste.length === 1 && S.stock.length === 1);
  q('#waste-slot .card').click();            // select 7♥
  q('.card[data-type="tableau"][data-i="1"]').click();   // 7♥ on 8♠: legal
  check('flow: click-select + click-target moves', S.tableau[1].length === 2 && S.score === 5);
  q('.card[data-type="tableau"][data-i="0"]').click();
  q('.card[data-type="tableau"][data-i="0"]').click();   // double-click (re-query: board re-renders)
  check('flow: double-click ace to foundation', S.foundations[0].length === 1 && S.score === 15);
  $('btn-hint').click();
  check('flow: hint shows toast', $('toast').textContent.includes('💡'));
  $('btn-pause').click();
  const pausedShown = !$('ov-pause').hidden;
  $('btn-resume').click();
  check('flow: pause overlay toggles', pausedShown && $('ov-pause').hidden);
  // drag K♣ (column 3) to empty column 4
  const king = q('.card[data-type="tableau"][data-i="2"]');
  const kr = king.getBoundingClientRect();
  const slot4 = q('.pile[data-i="3"] .slot').getBoundingClientRect();
  const pe = (type, x, y) => new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 });
  king.dispatchEvent(pe('pointerdown', kr.left + 20, kr.top + 20));
  window.dispatchEvent(pe('pointermove', kr.left + 40, kr.top + 30));
  window.dispatchEvent(pe('pointermove', slot4.left + slot4.width / 2, slot4.top + 40));
  window.dispatchEvent(pe('pointerup', slot4.left + slot4.width / 2, slot4.top + 40));
  check('flow: drag king to empty column', S.tableau[3].length === 1 && S.tableau[2].length === 0);
  $('btn-new').click();
  check('flow: new game redeals', S.stock.length === 24 && S.moves === 0 && !S.won);
  check('flow: no page errors', (window.__errors || []).length === 0);

  const passed = results.filter((r) => r[1]).length;
  const fails = results.filter((r) => !r[1]).map((r) => r[0]);
  $('selftest-result').textContent =
    'SELFTEST ' + (fails.length ? 'FAIL' : 'PASS') + ' ' + passed + '/' + results.length +
    (fails.length ? ' :: ' + fails.join(' | ') : '');
  document.title = $('selftest-result').textContent;
}

/* ---------------- boot ---------------- */
const params = new URLSearchParams(location.search);
layout();
fitCanvas(dustCv); fitCanvas(confCv);
wire();
updateMuteBtn();
showMenuBest();
newGame(drawPref, params.has('seed') ? +params.get('seed') : undefined);
render();                                   // felt behind the menu
if (!reduced) requestAnimationFrame(drawDust);
if (params.has('autostart')) startGame(params.get('draw') === '3' ? 3 : drawPref,
                                        params.has('seed') ? +params.get('seed') : undefined);
if (params.has('selftest')) selftest();

window.__solitaire = {
  get state() { return S; },
  newGame, startGame, tryMove, drawStock, recycle, undo, findHint,
  sendHome, autoCollect, checkWin, canOnTableau, canOnFoundation, movableRun,
};
