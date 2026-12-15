// Blackjack Royale — casino blackjack on golden felt.
// Six-deck shoe, 3:2 blackjack, double / split (up to 4 hands) / insurance /
// late surrender, basic-strategy hints, persistent bankroll, WebAudio SFX.
'use strict';

const SUITS = ['♠', '♥', '♣', '♦'];           // spades hearts clubs diamonds
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const isRed = (c) => c.suit === 1 || c.suit === 3;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = (n) => (Math.round(n * 2) / 2).toLocaleString('en-US',
  { minimumFractionDigits: Number.isInteger(n) ? 0 : 1, maximumFractionDigits: 1 });

const params = new URLSearchParams(location.search);
const TEST = params.has('selftest');

/* ---------------- RNG (seedable for tests) ---------------- */
let rngState = params.has('seed') ? (+params.get('seed') >>> 0) || 1 : (Math.random() * 2 ** 32) >>> 0;
function rand() {                              // mulberry32
  rngState = (rngState + 0x6D2B79F5) >>> 0;
  let t = rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/* ---------------- audio ---------------- */
let actx = null;
let muted = TEST || localStorage.getItem('blackjack-royale-muted') === '1';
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
  chip()      { noiseBurst(0.05, 0.16, 3400); tone(2100, 0.06, 'triangle', 0.06); tone(2800, 0.05, 'triangle', 0.05, 0.04); },
  card()      { noiseBurst(0.08, 0.18, 2400); },
  flip()      { noiseBurst(0.09, 0.20, 2600); },
  click()     { tone(720, 0.05, 'triangle', 0.07); },
  shuffle()   { for (let i = 0; i < 5; i++) noiseBurst(0.07, 0.12, 1800 + i * 300); },
  win()       { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.26, 'triangle', 0.14, i * 0.11)); },
  blackjack() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.4, 'triangle', 0.16, i * 0.12)); },
  lose()      { tone(330, 0.22, 'triangle', 0.10, 0, 262); tone(262, 0.3, 'triangle', 0.10, 0.16, 196); },
  push()      { tone(494, 0.16, 'sine', 0.10); tone(494, 0.16, 'sine', 0.08, 0.14); },
  bad()       { tone(150, 0.16, 'square', 0.05, 0, 110); },
};

/* ---------------- persistent bankroll + stats ---------------- */
const SAVE_KEY = 'blackjack-royale-save';
const freshSave = () => ({ bank: 1000, peak: 1000, hands: 0, wins: 0, losses: 0,
  pushes: 0, blackjacks: 0, biggestWin: 0, refills: 0 });
let save = freshSave();
if (!TEST) {
  try { save = Object.assign(freshSave(), JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); }
  catch (e) { save = freshSave(); }
}
function persist() {
  save.peak = Math.max(save.peak, save.bank);
  if (!TEST) { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* private mode */ } }
}

/* ---------------- game state ---------------- */
const CHIPS = [5, 25, 100, 500, 1000];
const MIN_BET = 5, DECKS = 6, MAX_HANDS = 4;
let cardSeq = 0;
const G = {
  phase: 'betting',          // betting | insurance | player | dealer | settled
  shoe: [], dealer: [], hands: [], active: 0,
  bet: 0, lastBet: 0, insurance: 0, holeHidden: true,
  busy: false, paused: false, started: false,
};
let insResolve = null;
const seenCards = new Set();   // card ids already animated in
let flipCardId = -1;

function newShoe() {
  G.shoe = [];
  for (let d = 0; d < DECKS; d++)
    for (let suit = 0; suit < 4; suit++)
      for (let rank = 1; rank <= 13; rank++)
        G.shoe.push({ rank, suit, id: ++cardSeq });
  for (let i = G.shoe.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [G.shoe[i], G.shoe[j]] = [G.shoe[j], G.shoe[i]];
  }
}
function drawCard() {
  if (!G.shoe.length) newShoe();
  return G.shoe.pop();
}

/* ---------------- hand maths ---------------- */
const cardValue = (c) => (c.rank === 1 ? 11 : Math.min(c.rank, 10));
function handValue(cards) {
  let total = 0, aces = 0;
  for (const c of cards) { total += cardValue(c); if (c.rank === 1) aces++; }
  let soft = aces > 0;
  while (total > 21 && aces > 0) { total -= 10; aces--; }
  if (aces === 0) soft = false;
  return { total, soft, bust: total > 21 };
}
const isPair = (cards) => cards.length === 2 && cardValue(cards[0]) === cardValue(cards[1]);
function isBlackjack(hand) {
  return !hand.fromSplit && hand.cards.length === 2 && handValue(hand.cards).total === 21;
}
function totalLabel(cards) {
  const v = handValue(cards);
  if (v.bust) return v.total + ' BUST';
  if (v.soft && v.total !== 21) return (v.total - 10) + '/' + v.total;
  return String(v.total);
}

/* ---------------- basic strategy (S17, DAS, late surrender) ---------------- */
function basicStrategy(cards, upRank, opts) {
  const up = upRank === 1 ? 11 : Math.min(upRank, 10);
  const v = handValue(cards);
  const can = Object.assign({ double: false, split: false, surrender: false }, opts);
  const dbl = (fallback) => can.double
    ? { action: 'double', text: 'Double down' }
    : { action: fallback, text: fallback === 'stand' ? 'Stand' : 'Hit' };
  // pairs
  if (can.split && isPair(cards)) {
    const r = cards[0].rank === 1 ? 11 : Math.min(cards[0].rank, 10);
    const split = { action: 'split', text: 'Split the pair' };
    if (r === 11 || r === 8) return split;
    if (r === 2 || r === 3) { if (up >= 2 && up <= 7) return split; }
    else if (r === 4) { if (up === 5 || up === 6) return split; }
    else if (r === 6) { if (up >= 2 && up <= 6) return split; }
    else if (r === 7) { if (up >= 2 && up <= 7) return split; }
    else if (r === 9) {
      if (up === 7 || up === 10 || up === 11) return { action: 'stand', text: 'Stand on 18' };
      return split;
    }
    // 5s and 10s fall through to hard-total play
  }
  // surrender
  if (can.surrender && !v.soft) {
    if (v.total === 16 && up >= 9) return { action: 'surrender', text: 'Surrender — save half the bet' };
    if (v.total === 15 && up === 10) return { action: 'surrender', text: 'Surrender — save half the bet' };
  }
  // soft totals
  if (v.soft) {
    const t = v.total;
    if (t <= 14) return (up === 5 || up === 6) ? dbl('hit') : { action: 'hit', text: 'Hit' };
    if (t === 15 || t === 16) return (up >= 4 && up <= 6) ? dbl('hit') : { action: 'hit', text: 'Hit' };
    if (t === 17) return (up >= 3 && up <= 6) ? dbl('hit') : { action: 'hit', text: 'Hit' };
    if (t === 18) {
      if (up >= 3 && up <= 6) return dbl('stand');
      if (up === 2 || up === 7 || up === 8) return { action: 'stand', text: 'Stand on soft 18' };
      return { action: 'hit', text: 'Hit soft 18' };
    }
    return { action: 'stand', text: 'Stand' };
  }
  // hard totals
  const t = v.total;
  if (t <= 8) return { action: 'hit', text: 'Hit' };
  if (t === 9) return (up >= 3 && up <= 6) ? dbl('hit') : { action: 'hit', text: 'Hit' };
  if (t === 10) return up <= 9 ? dbl('hit') : { action: 'hit', text: 'Hit' };
  if (t === 11) return dbl('hit');
  if (t === 12) return (up >= 4 && up <= 6)
    ? { action: 'stand', text: 'Stand — let the dealer bust' }
    : { action: 'hit', text: 'Hit' };
  if (t <= 16) return up <= 6
    ? { action: 'stand', text: 'Stand — let the dealer bust' }
    : { action: 'hit', text: 'Hit' };
  return { action: 'stand', text: 'Stand' };
}

/* ---------------- timing ---------------- */
const wait = (ms) => new Promise((res) => {
  if (TEST) return res();
  const step = () => { if (G.paused) setTimeout(step, 60); else setTimeout(res, ms); };
  step();
});

/* ---------------- rendering ---------------- */
let toastTimer = 0;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}
function setMessage(msg, cls) {
  const el = $('message');
  el.textContent = msg || '';
  el.className = cls || '';
  $('status').textContent = msg || '';
}
function cardEl(card, faceDown, glow) {
  const el = document.createElement('div');
  if (faceDown) {
    el.className = 'card back';
  } else {
    el.className = 'card' + (isRed(card) ? ' red' : '') + (glow ? ' glow' : '');
    const r = RANKS[card.rank], s = SUITS[card.suit];
    const corner = (cls) => `<div class="corner ${cls}">${r}<span class="s">${s}</span></div>`;
    const centre = card.rank >= 11
      ? `<div class="face"><div class="fl">${r}</div><div class="fs">${s}</div></div>`
      : `<div class="pip">${s}</div>`;
    el.innerHTML = corner('') + centre + corner('br');
  }
  if (!seenCards.has(card.id)) { el.classList.add('deal'); seenCards.add(card.id); }
  if (card.id === flipCardId) el.classList.add('flip');
  return el;
}
function chipStack(amt) {
  const out = [];
  let rest = amt;
  for (const v of [1000, 500, 100, 25, 5]) {
    while (rest >= v && out.length < 9) { out.push(v); rest -= v; }
  }
  return out;
}
function render() {
  // HUD
  $('st-bank').textContent = fmt(save.bank);
  $('st-peak').textContent = fmt(Math.max(save.peak, save.bank));
  $('st-record').textContent = `${save.wins}–${save.losses}–${save.pushes}`;
  $('st-bj').textContent = save.blackjacks;
  // dealer
  const dh = $('dealer-hand');
  dh.innerHTML = '';
  if (!G.dealer.length) {
    dh.innerHTML = '<div class="empty-slot">♠</div>';
    $('dealer-total').textContent = '–';
    $('dealer-total').className = 'total-badge';
  } else {
    G.dealer.forEach((c, i) => dh.appendChild(cardEl(c, G.holeHidden && i === 1)));
    const badge = $('dealer-total');
    if (G.holeHidden) {
      badge.textContent = cardValue(G.dealer[0]) + ' + ?';
      badge.className = 'total-badge';
    } else {
      const v = handValue(G.dealer);
      const bj = G.dealer.length === 2 && v.total === 21;
      badge.textContent = bj ? 'BLACKJACK' : totalLabel(G.dealer);
      badge.className = 'total-badge' + (v.bust ? ' bust' : bj ? ' bj' : '');
    }
  }
  // player hands
  const ph = $('player-hands');
  ph.innerHTML = '';
  if (!G.hands.length) {
    ph.innerHTML = '<div class="phand"><div class="hand"><div class="empty-slot">♥</div></div></div>';
  } else {
    G.hands.forEach((hand, i) => {
      const box = document.createElement('div');
      box.className = 'phand' + (G.phase === 'player' && i === G.active && !hand.done ? ' active' : '');
      const row = document.createElement('div');
      row.className = 'hand';
      const bj = isBlackjack(hand);
      hand.cards.forEach((c) => row.appendChild(cardEl(c, false, bj)));
      box.appendChild(row);
      const meta = document.createElement('div');
      meta.className = 'hand-meta';
      const v = handValue(hand.cards);
      const badge = document.createElement('span');
      badge.className = 'total-badge' + (v.bust ? ' bust' : bj ? ' bj' : '');
      badge.textContent = bj ? 'BLACKJACK' : totalLabel(hand.cards);
      meta.appendChild(badge);
      const bet = document.createElement('span');
      bet.className = 'bet-tag';
      bet.textContent = '🪙 ' + fmt(hand.bet) + (hand.doubled ? ' (doubled)' : '');
      meta.appendChild(bet);
      if (hand.result) {
        const tag = document.createElement('span');
        tag.className = 'result-tag ' + hand.result.cls;
        tag.textContent = hand.result.label;
        meta.appendChild(tag);
      }
      box.appendChild(meta);
      ph.appendChild(box);
    });
  }
  // bet circle
  const circle = $('bet-circle');
  circle.querySelectorAll('.chip').forEach((n) => n.remove());
  const staged = G.phase === 'betting' || G.phase === 'settled' ? G.bet
    : G.hands.reduce((s, h) => s + h.bet, 0) + G.insurance;
  chipStack(staged).forEach((v, i) => {
    const c = document.createElement('div');
    c.className = 'chip c' + v;
    c.textContent = v >= 1000 ? '1k' : v;
    c.style.transform = `translate(calc(-50% + ${(i % 3 - 1) * 7}px), calc(-50% - ${i * 5}px))`;
    c.style.zIndex = i;
    circle.appendChild(c);
  });
  $('bet-amt').textContent = staged ? '🪙 ' + fmt(staged) : '';
  // controls by phase
  const betting = G.phase === 'betting' || G.phase === 'settled';
  $('bet-row').style.display = betting ? '' : 'none';
  $('action-bar').hidden = G.phase !== 'player';
  $('insurance-bar').hidden = G.phase !== 'insurance';
  document.querySelectorAll('.rack-chip').forEach((b) => {
    b.disabled = !betting || G.busy || save.bank - G.bet < +b.dataset.v;
  });
  $('btn-clear').disabled = !betting || G.bet === 0 || G.busy;
  $('btn-rebet').disabled = !betting || G.busy || !G.lastBet || G.lastBet > save.bank || G.bet === G.lastBet;
  $('btn-deal').disabled = !betting || G.busy || G.bet < MIN_BET || G.bet > save.bank;
  $('btn-deal').classList.toggle('pulse', betting && G.bet >= MIN_BET && !G.busy);
  if (G.phase === 'player') {
    const hand = G.hands[G.active];
    const can = hand ? legalActions(hand) : {};
    $('btn-hit').disabled = G.busy || !can.hit;
    $('btn-stand').disabled = G.busy || !can.stand;
    $('btn-double').disabled = G.busy || !can.double;
    $('btn-split').disabled = G.busy || !can.split;
    $('btn-surrender').disabled = G.busy || !can.surrender;
  }
  $('btn-ins-yes').disabled = G.busy || !G.hands.length || save.bank < G.hands[0].bet / 2;
  $('shoe-info').textContent =
    `Six-deck shoe · ${G.shoe.length} cards left · min bet ${MIN_BET}` +
    (save.refills ? ` · refills ${save.refills}` : '');
}
function legalActions(hand) {
  const first = hand.cards.length === 2 && !hand.acted;
  return {
    hit: !hand.done && !hand.splitAces,
    stand: !hand.done,
    double: first && !hand.splitAces && save.bank >= hand.bet,
    split: first && isPair(hand.cards) && G.hands.length < MAX_HANDS &&
           save.bank >= hand.bet && !hand.splitAces,
    surrender: first && !hand.fromSplit && G.hands.length === 1,
  };
}

/* ---------------- betting ---------------- */
function addChip(v) {
  if (G.busy || (G.phase !== 'betting' && G.phase !== 'settled')) return;
  if (G.bet + v > save.bank) { sfx.bad(); toast('Not enough chips in your bankroll'); return; }
  G.phase = 'betting';
  G.bet += v;
  sfx.chip();
  setMessage('');
  render();
}
function clearBet() {
  if (G.busy) return;
  G.bet = 0; sfx.click(); render();
}
function rebet() {
  if (G.busy || !G.lastBet || G.lastBet > save.bank) return;
  G.phase = 'betting';
  G.bet = G.lastBet;
  sfx.chip(); render();
}

/* ---------------- round flow ---------------- */
function newHand(cards, bet, fromSplit) {
  return { cards, bet, fromSplit: !!fromSplit, splitAces: false,
           doubled: false, surrendered: false, acted: false, done: false, result: null };
}
async function deal() {
  if (G.busy || G.bet < MIN_BET || G.bet > save.bank) return;
  if (G.shoe.length < 52) { newShoe(); sfx.shuffle(); toast('🂡 Fresh shoe shuffled'); }
  G.busy = true;
  G.lastBet = G.bet;
  save.bank -= G.bet;
  G.insurance = 0;
  G.holeHidden = true;
  flipCardId = -1;
  G.dealer = [];
  G.hands = [newHand([], G.bet, false)];
  G.active = 0;
  G.phase = 'dealing';
  setMessage('');
  $('hint-line').textContent = '';
  persist(); render();
  const seq = [() => G.hands[0].cards.push(drawCard()),
               () => G.dealer.push(drawCard()),
               () => G.hands[0].cards.push(drawCard()),
               () => G.dealer.push(drawCard())];
  for (const step of seq) { step(); sfx.card(); render(); await wait(320); }
  G.bet = 0;
  const up = G.dealer[0];
  if (up.rank === 1 && save.bank >= G.hands[0].bet / 2) {
    G.phase = 'insurance';
    setMessage(`Dealer shows an Ace — insurance for ${fmt(G.hands[0].bet / 2)}?`);
    G.busy = false;
    render();
    const take = await new Promise((res) => { insResolve = res; });
    G.busy = true;
    if (take) {
      G.insurance = G.hands[0].bet / 2;
      save.bank -= G.insurance;
      sfx.chip(); persist();
    }
    setMessage('');
  }
  // dealer peek (Ace or 10 up)
  const dealerBJ = handValue(G.dealer).total === 21;
  if ((up.rank === 1 || cardValue(up) === 10) && dealerBJ) {
    await revealHole();
    return settle();
  }
  if (isBlackjack(G.hands[0])) {
    await revealHole();
    return settle();
  }
  G.phase = 'player';
  G.busy = false;
  setMessage('Your move');
  render();
}
async function revealHole() {
  G.holeHidden = false;
  flipCardId = G.dealer[1].id;
  sfx.flip(); render();
  await wait(420);
}
async function advance() {
  // move to the next unfinished hand, dealing its second card if needed
  while (G.active < G.hands.length) {
    const hand = G.hands[G.active];
    if (hand.done) { G.active++; continue; }
    if (hand.cards.length === 1) {
      hand.cards.push(drawCard());
      sfx.card(); render();
      await wait(340);
      if (hand.splitAces || handValue(hand.cards).total === 21) {
        hand.done = true; G.active++; continue;
      }
    }
    G.phase = 'player';
    G.busy = false;
    setMessage(G.hands.length > 1 ? `Hand ${G.active + 1} of ${G.hands.length} — your move` : 'Your move');
    render();
    return;
  }
  await dealerPlay();
}
async function finishHand() {
  G.hands[G.active].done = true;
  G.active++;
  await advance();
}
async function actHit() {
  const hand = G.hands[G.active];
  if (G.busy || G.phase !== 'player' || !legalActions(hand).hit) return;
  G.busy = true; hand.acted = true;
  hand.cards.push(drawCard());
  sfx.card(); render();
  await wait(300);
  const v = handValue(hand.cards);
  if (v.bust) { setMessage('Bust!', 'lose'); sfx.lose(); await wait(500); return finishHand(); }
  if (v.total === 21) { setMessage('21!'); await wait(420); return finishHand(); }
  G.busy = false; render();
}
async function actStand() {
  const hand = G.hands[G.active];
  if (G.busy || G.phase !== 'player' || !legalActions(hand).stand) return;
  G.busy = true; hand.acted = true;
  sfx.click();
  await finishHand();
}
async function actDouble() {
  const hand = G.hands[G.active];
  if (G.busy || G.phase !== 'player' || !legalActions(hand).double) return;
  G.busy = true; hand.acted = true; hand.doubled = true;
  save.bank -= hand.bet;
  hand.bet *= 2;
  sfx.chip(); persist(); render();
  await wait(260);
  hand.cards.push(drawCard());
  sfx.card(); render();
  await wait(420);
  if (handValue(hand.cards).bust) { setMessage('Bust!', 'lose'); sfx.lose(); await wait(500); }
  await finishHand();
}
async function actSplit() {
  const hand = G.hands[G.active];
  if (G.busy || G.phase !== 'player' || !legalActions(hand).split) return;
  G.busy = true; hand.acted = true;
  save.bank -= hand.bet;
  const aces = hand.cards[0].rank === 1;
  const second = newHand([hand.cards.pop()], hand.bet, true);
  hand.fromSplit = true;
  hand.splitAces = aces;
  second.splitAces = aces;
  G.hands.splice(G.active + 1, 0, second);
  sfx.chip(); persist(); render();
  await wait(300);
  hand.cards.push(drawCard());
  sfx.card(); render();
  await wait(360);
  if (aces || handValue(hand.cards).total === 21) {
    hand.done = true;
    G.active++;
    return advance();
  }
  G.busy = false;
  setMessage(`Hand ${G.active + 1} of ${G.hands.length} — your move`);
  render();
}
async function actSurrender() {
  const hand = G.hands[G.active];
  if (G.busy || G.phase !== 'player' || !legalActions(hand).surrender) return;
  G.busy = true; hand.acted = true; hand.surrendered = true;
  sfx.click();
  setMessage('Surrendered — half your bet back');
  await wait(500);
  await finishHand();
}
async function dealerPlay() {
  G.phase = 'dealer';
  G.busy = true;
  render();
  await revealHole();
  const anyLive = G.hands.some((h) => !h.surrendered && !handValue(h.cards).bust);
  if (anyLive) {
    while (handValue(G.dealer).total < 17) {   // stands on all 17s
      await wait(480);
      G.dealer.push(drawCard());
      sfx.card(); render();
    }
    await wait(520);
  }
  settle();
}
function settle() {
  const dv = handValue(G.dealer);
  const dealerBJ = G.dealer.length === 2 && dv.total === 21;
  let net = 0, anyBJ = false;
  for (const hand of G.hands) {
    const v = handValue(hand.cards);
    const bj = isBlackjack(hand);
    let credit = 0, label, cls;
    if (hand.surrendered) { credit = hand.bet / 2; label = 'Surrender'; cls = 'lose'; save.losses++; }
    else if (v.bust) { label = 'Bust'; cls = 'lose'; save.losses++; }
    else if (bj && dealerBJ) { credit = hand.bet; label = 'Push'; cls = 'push'; save.pushes++; }
    else if (bj) { credit = hand.bet + hand.bet * 1.5; label = 'Blackjack 3:2'; cls = 'win'; save.wins++; save.blackjacks++; anyBJ = true; }
    else if (dealerBJ) { label = 'Dealer blackjack'; cls = 'lose'; save.losses++; }
    else if (dv.bust) { credit = hand.bet * 2; label = 'Dealer busts'; cls = 'win'; save.wins++; }
    else if (v.total > dv.total) { credit = hand.bet * 2; label = 'Win'; cls = 'win'; save.wins++; }
    else if (v.total < dv.total) { label = 'Lose'; cls = 'lose'; save.losses++; }
    else { credit = hand.bet; label = 'Push'; cls = 'push'; save.pushes++; }
    hand.result = { label, cls };
    save.bank += credit;
    net += credit - hand.bet;
    save.hands++;
  }
  if (G.insurance > 0) {
    if (dealerBJ) { save.bank += G.insurance * 3; net += G.insurance * 2; }
    else net -= G.insurance;
  }
  if (net > 0) save.biggestWin = Math.max(save.biggestWin, net);
  persist();
  G.phase = 'settled';
  G.busy = false;
  G.bet = 0;
  const insNote = G.insurance > 0 ? (dealerBJ ? ' · insurance paid 2:1' : ' · insurance lost') : '';
  if (anyBJ && net > 0) { setMessage(`♠ BLACKJACK! +${fmt(net)} chips${insNote}`, 'win'); sfx.blackjack(); confettiBurst(160); }
  else if (net > 0) { setMessage(`You win +${fmt(net)} chips${insNote}`, 'win'); sfx.win(); if (net >= 500) confettiBurst(90); }
  else if (net < 0) { setMessage(`Dealer takes ${fmt(-net)} chips${insNote}`, 'lose'); sfx.lose(); }
  else { setMessage(`Push — bet returned${insNote}`); sfx.push(); }
  render();
  if (save.bank < MIN_BET) {
    $('broke-hands').textContent = save.hands;
    $('broke-peak').textContent = fmt(save.peak);
    $('broke-bj').textContent = save.blackjacks;
    setTimeout(() => { $('ov-broke').hidden = false; }, TEST ? 0 : 1100);
  }
}

/* ---------------- hint ---------------- */
function showHint() {
  if (G.phase !== 'player' || G.busy) { toast('💡 Hints appear during your turn'); return; }
  const hand = G.hands[G.active];
  const rec = basicStrategy(hand.cards, G.dealer[0].rank, legalActions(hand));
  $('hint-line').innerHTML =
    `💡 Basic strategy: <b>${rec.text}</b> — you have ${totalLabel(hand.cards)} vs dealer ${RANKS[G.dealer[0].rank]}`;
  sfx.click();
}
function chooseInsurance(take) {
  if (G.phase !== 'insurance' || !insResolve) return;
  const res = insResolve;
  insResolve = null;
  res(take);
}

/* ---------------- particles: dust + confetti ---------------- */
const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const dustCv = $('dust'), confCv = $('confetti');
function fitCanvas(cv) { cv.width = innerWidth; cv.height = innerHeight; }
addEventListener('resize', () => { fitCanvas(dustCv); fitCanvas(confCv); });
const motes = Array.from({ length: 55 }, () => ({
  x: Math.random(), y: Math.random(), r: 0.8 + Math.random() * 2.1,
  vx: (Math.random() - 0.5) * 0.00022, vy: -0.00012 - Math.random() * 0.0003,
  a: 0.12 + Math.random() * 0.4,
}));
function drawDust() {
  const ctx = dustCv.getContext('2d');
  ctx.clearRect(0, 0, dustCv.width, dustCv.height);
  for (const m of motes) {
    m.x = (m.x + m.vx + 1) % 1; m.y = (m.y + m.vy + 1) % 1;
    ctx.beginPath();
    ctx.arc(m.x * dustCv.width, m.y * dustCv.height, m.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(232,193,90,${m.a})`;
    ctx.fill();
  }
  requestAnimationFrame(drawDust);
}
let confetti = [];
function confettiBurst(n) {
  if (reduced || TEST) return;
  const colors = ['#e8c15a', '#fff3cf', '#c0273a', '#2fae6b', '#f5ecd7'];
  for (let i = 0; i < n; i++) {
    confetti.push({
      x: innerWidth / 2 + (Math.random() - 0.5) * innerWidth * 0.5,
      y: innerHeight * 0.32, vx: (Math.random() - 0.5) * 9, vy: -4 - Math.random() * 7,
      w: 5 + Math.random() * 6, h: 8 + Math.random() * 8,
      rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
      color: colors[i % colors.length],
    });
  }
  if (confetti.length === n) requestAnimationFrame(drawConfetti);
}
function drawConfetti() {
  const ctx = confCv.getContext('2d');
  ctx.clearRect(0, 0, confCv.width, confCv.height);
  confetti = confetti.filter((p) => p.y < innerHeight + 30);
  for (const p of confetti) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.22; p.vx *= 0.99; p.rot += p.vr;
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    ctx.restore();
  }
  if (confetti.length) requestAnimationFrame(drawConfetti);
  else ctx.clearRect(0, 0, confCv.width, confCv.height);
}

/* ---------------- wiring ---------------- */
function updateMuteBtn() { $('btn-mute').textContent = muted ? '🔇' : '🔊'; }
function showMenuBest() {
  $('menu-best').innerHTML = save.hands
    ? `Bankroll <b>${fmt(save.bank)}</b> · peak <b>${fmt(save.peak)}</b> · ` +
      `${save.wins}W–${save.losses}L–${save.pushes}P over ${save.hands} hands · ` +
      `biggest win <b>+${fmt(save.biggestWin)}</b>`
    : 'Your bankroll and record are saved in this browser.';
}
let resetArmed = 0;
function wire() {
  const rack = $('chip-rack');
  for (const v of CHIPS) {
    const b = document.createElement('button');
    b.className = 'rack-chip c' + v;
    b.dataset.v = v;
    b.textContent = v >= 1000 ? '1k' : v;
    b.title = `Bet ${v} chips`;
    b.onclick = () => { audio(); addChip(v); };
    rack.appendChild(b);
  }
  $('btn-clear').onclick = clearBet;
  $('btn-rebet').onclick = () => { audio(); rebet(); };
  $('btn-deal').onclick = () => { audio(); deal(); };
  $('btn-hit').onclick = () => { audio(); actHit(); };
  $('btn-stand').onclick = () => { audio(); actStand(); };
  $('btn-double').onclick = () => { audio(); actDouble(); };
  $('btn-split').onclick = () => { audio(); actSplit(); };
  $('btn-surrender').onclick = () => { audio(); actSurrender(); };
  $('btn-ins-yes').onclick = () => { audio(); chooseInsurance(true); };
  $('btn-ins-no').onclick = () => { audio(); chooseInsurance(false); };
  $('btn-hint').onclick = showHint;
  $('btn-mute').onclick = () => {
    muted = !muted;
    if (!TEST) localStorage.setItem('blackjack-royale-muted', muted ? '1' : '0');
    updateMuteBtn();
    if (!muted) sfx.click();
  };
  $('btn-pause').onclick = () => setPaused(true);
  $('btn-resume').onclick = () => setPaused(false);
  $('btn-start').onclick = () => {
    audio(); sfx.chip();
    G.started = true;
    $('ov-menu').hidden = true;
    if (save.bank < MIN_BET) $('ov-broke').hidden = false;
    else setMessage('Place your bet');
    render();
  };
  $('btn-refill').onclick = () => {
    save.bank += 1000;
    save.refills++;
    persist();
    $('ov-broke').hidden = true;
    sfx.chip();
    setMessage('Fresh stack of 1,000 — place your bet');
    render();
  };
  $('btn-stats').onclick = () => {
    if (Date.now() - resetArmed < 3000) {
      save = freshSave();
      G.bet = 0; G.lastBet = 0; G.hands = []; G.dealer = []; G.phase = 'betting';
      persist(); resetArmed = 0;
      $('btn-stats').textContent = '↺ Reset';
      toast('Bankroll & stats reset to 1,000');
      setMessage('Place your bet');
      render();
    } else {
      resetArmed = Date.now();
      $('btn-stats').textContent = 'Sure?';
      setTimeout(() => { $('btn-stats').textContent = '↺ Reset'; }, 3000);
    }
  };
  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (!$('ov-menu').hidden) { if (k === 'enter' || k === ' ') { e.preventDefault(); $('btn-start').click(); } return; }
    if (k === 'm') return $('btn-mute').click();
    if (k === 'p' || k === 'escape') return setPaused(!G.paused);
    if (G.paused) return;
    if (G.phase === 'insurance') {
      if (k === 'y') chooseInsurance(true);
      if (k === 'n') chooseInsurance(false);
      return;
    }
    if (G.phase === 'player') {
      if (k === 'h') actHit();
      else if (k === 's') actStand();
      else if (k === 'd') actDouble();
      else if (k === 't') actSplit();
      else if (k === 'u') actSurrender();
      else if (k === 'i') showHint();
      return;
    }
    if (G.phase === 'betting' || G.phase === 'settled') {
      if (k === 'enter' || k === ' ') { e.preventDefault(); audio(); deal(); }
      else if (k === 'c') clearBet();
      else if (k === 'r') rebet();
      else if (k >= '1' && k <= '5') addChip(CHIPS[+k - 1]);
    }
  });
}
function setPaused(on) {
  if (!G.started) return;
  G.paused = on;
  $('ov-pause').hidden = !on;
  sfx.click();
}

/* ---------------- self-test (?selftest=1) ---------------- */
function rigShoe(ranks) {   // cards come off the shoe in the given order
  const filler = Array.from({ length: 60 }, (_, i) => ({ rank: 2, suit: i % 4, id: ++cardSeq }));
  G.shoe = filler.concat(ranks.slice().reverse().map((rank, i) => ({ rank, suit: i % 4, id: ++cardSeq })));
}
function resetForTest(bank) {
  save = freshSave();
  save.bank = bank; save.peak = bank;
  G.hands = []; G.dealer = []; G.active = 0; G.insurance = 0;
  G.phase = 'betting'; G.busy = false; G.holeHidden = true;
  $('ov-broke').hidden = true;
}
async function selftest() {
  const results = [];
  const check = (name, ok) => results.push([name, !!ok]);
  const C = (rank) => ({ rank, suit: 0 });
  const hv = (ranks) => handValue(ranks.map(C));

  // hand values
  check('value: A+K = soft 21', hv([1, 13]).total === 21 && hv([1, 13]).soft);
  check('value: A+6 = soft 17', hv([1, 6]).total === 17 && hv([1, 6]).soft);
  check('value: A+6+9 = hard 16', hv([1, 6, 9]).total === 16 && !hv([1, 6, 9]).soft);
  check('value: A+A+9 = 21', hv([1, 1, 9]).total === 21);
  check('value: K+Q+5 busts', hv([13, 12, 5]).bust && hv([13, 12, 5]).total === 25);
  check('value: pair of 10-values', isPair([C(13), C(10)]) && !isPair([C(13), C(9)]));

  // basic strategy
  const bs = (ranks, up, opts) => basicStrategy(ranks.map(C), up,
    Object.assign({ double: true, split: true, surrender: true }, opts)).action;
  check('strategy: split 8s vs 10', bs([8, 8], 10) === 'split');
  check('strategy: split aces', bs([1, 1], 6) === 'split');
  check('strategy: never split 5s, double vs 6', bs([5, 5], 6) === 'double');
  check('strategy: never split 10s', bs([10, 10], 6) === 'stand');
  check('strategy: soft 18 hits vs 9, stands vs 7', bs([1, 7], 9) === 'hit' && bs([1, 7], 7) === 'stand');
  check('strategy: hard 12 stands vs 4, hits vs 2', bs([10, 2], 4) === 'stand' && bs([10, 2], 2) === 'hit');
  check('strategy: 11 doubles vs ace', bs([6, 5], 1) === 'double');
  check('strategy: 16 surrenders vs 10', bs([10, 6], 10) === 'surrender');
  check('strategy: 9 hits vs 2, doubles vs 5', bs([5, 4], 2) === 'hit' && bs([5, 4], 5) === 'double');

  const tick = () => new Promise((r) => setTimeout(r, 0));
  async function round(bank, bet, ranks, insurance) {
    resetForTest(bank);
    rigShoe(ranks);
    G.bet = bet;
    const p = deal();
    for (let i = 0; i < 50 && G.phase !== 'insurance' && G.phase !== 'player' && G.phase !== 'settled'; i++) await tick();
    if (G.phase === 'insurance') { chooseInsurance(!!insurance); await p; }
    else await p;
  }

  // player blackjack pays 3:2
  await round(1000, 100, [1, 9, 13, 7]);
  check('flow: blackjack pays 3:2 (1000→1150)', save.bank === 1150 && save.blackjacks === 1 && G.phase === 'settled');

  // dealer blackjack, insurance taken pays 2:1
  await round(1000, 100, [10, 1, 9, 13], true);
  check('flow: insurance covers dealer blackjack (1000→1000)', save.bank === 1000 && save.losses === 1);

  // double down win, dealer busts
  await round(1000, 100, [5, 6, 6, 10, 10, 9]);
  check('flow: dealt 11 vs 6, double offered', G.phase === 'player' && legalActions(G.hands[0]).double);
  await actDouble();
  check('flow: double to 21, dealer busts (1000→1200)', save.bank === 1200 && G.hands[0].bet === 200);

  // split 8s, both hands win vs dealer bust
  await round(1000, 100, [8, 6, 8, 10, 3, 10, 2, 10]);
  check('flow: pair of 8s can split', legalActions(G.hands[0]).split);
  await actSplit();
  check('flow: split makes 2 hands, first is 11', G.hands.length === 2 && handValue(G.hands[0].cards).total === 11);
  await actHit();                       // 11 + 10 = 21, auto-advance deals hand 2
  check('flow: hand 2 dealt to 10', G.active === 1 && handValue(G.hands[1].cards).total === 10);
  await actStand();                     // dealer 16 draws 10 and busts
  check('flow: both split hands win (1000→1200)', save.bank === 1200 && save.wins === 2);

  // split aces: one card each, 21 is not blackjack
  await round(1000, 100, [1, 6, 1, 10, 13, 9, 5]);
  await actSplit();                     // A+K push vs dealer 21, A+9 loses
  check('flow: split aces auto-stand, no BJ bonus (1000→900)',
    save.bank === 900 && save.blackjacks === 0 && save.pushes === 1 && save.losses === 1);

  // surrender returns half
  await round(1000, 100, [10, 10, 6, 7]);
  await actSurrender();
  check('flow: surrender returns half (1000→950)', save.bank === 950);

  // push returns the bet; dealer stands on 19
  await round(1000, 100, [10, 10, 9, 9]);
  await actStand();
  check('flow: push returns bet (1000→1000)', save.bank === 1000 && save.pushes === 1);

  // dealer stands on soft 17, player 19 wins (insurance declined)
  await round(1000, 100, [10, 1, 9, 6], false);
  await actStand();
  check('flow: dealer stands soft 17, 19 wins (1000→1100)',
    save.bank === 1100 && G.dealer.length === 2);

  // player bust loses immediately, dealer does not draw
  await round(1000, 100, [10, 6, 6, 10, 13]);
  await actHit();
  check('flow: bust loses, dealer stands pat (1000→900)',
    save.bank === 900 && G.dealer.length === 2 && G.phase === 'settled');

  // betting guards
  resetForTest(50);
  addChip(100);
  check('flow: cannot bet more than bankroll', G.bet === 0);
  addChip(25); addChip(25);
  check('flow: chips stack to bankroll cap', G.bet === 50);
  clearBet();
  check('flow: clear bet', G.bet === 0);

  check('flow: no page errors', (window.__errors || []).length === 0);
  const passed = results.filter((r) => r[1]).length;
  const fails = results.filter((r) => !r[1]).map((r) => r[0]);
  $('selftest-result').textContent =
    'SELFTEST ' + (fails.length ? 'FAIL' : 'PASS') + ' ' + passed + '/' + results.length +
    (fails.length ? ' :: ' + fails.join(' | ') : '');
  document.title = $('selftest-result').textContent;
}

/* ---------------- boot ---------------- */
newShoe();
fitCanvas(dustCv); fitCanvas(confCv);
wire();
updateMuteBtn();
showMenuBest();
render();
if (!reduced && !TEST) requestAnimationFrame(drawDust);
if (params.has('autostart') || params.has('demo')) { G.started = true; $('ov-menu').hidden = true; setMessage('Place your bet'); render(); }
if (params.has('demo')) { G.bet = 100; deal(); }
if (TEST) selftest();

window.__blackjack = {
  get state() { return G; },
  get save() { return save; },
  handValue, basicStrategy, legalActions, isBlackjack,
  addChip, clearBet, rebet, deal, actHit, actStand, actDouble, actSplit,
  actSurrender, chooseInsurance, rigShoe, resetForTest,
};
