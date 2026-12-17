// Sudoku Aurora — generated Sudoku with a guaranteed unique solution.
// Easy / Medium / Hard / Expert, notes mode, hints, undo, 3-mistake limit,
// score + streak, timer, WebAudio SFX, dust + confetti. No dependencies.
'use strict';

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const DIFFS = {
  easy:   { label: 'Easy',   givens: 42, attempts: 1,  base: 10, winBonus: 500,  par: 600 },
  medium: { label: 'Medium', givens: 34, attempts: 4,  base: 15, winBonus: 1000, par: 900 },
  hard:   { label: 'Hard',   givens: 29, attempts: 40, base: 20, winBonus: 2000, par: 1500 },
  expert: { label: 'Expert', givens: 26, attempts: 80, base: 30, winBonus: 4000, par: 2400 },
};
const DIFF_KEYS = Object.keys(DIFFS);
const MAX_MISTAKES = 3;
const MAX_HINTS = 3;

/* ---------------- audio ---------------- */
let actx = null;
let muted = localStorage.getItem('sudoku-aurora-muted') === '1';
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
  select() { tone(720, 0.05, 'sine', 0.05); },
  place(streak) { tone(520 + Math.min(streak, 12) * 28, 0.12, 'triangle', 0.13);
                  tone(780 + Math.min(streak, 12) * 28, 0.16, 'sine', 0.09, 0.05); },
  note()   { noiseBurst(0.05, 0.10, 2800); },
  erase()  { noiseBurst(0.07, 0.12, 1100); },
  bad()    { tone(160, 0.2, 'square', 0.06, 0, 105); },
  hint()   { tone(880, 0.12, 'sine', 0.1); tone(1319, 0.2, 'sine', 0.09, 0.09); },
  unit()   { [659, 880, 1109].forEach((f, i) => tone(f, 0.22, 'triangle', 0.12, i * 0.07)); },
  over()   { [392, 330, 262].forEach((f, i) => tone(f, 0.3, 'triangle', 0.13, i * 0.17)); },
  win()    { [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.36, 'triangle', 0.15, i * 0.13)); },
};

/* ---------------- sudoku core ---------------- */
function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rowOf = (i) => (i / 9) | 0;
const colOf = (i) => i % 9;
const boxOf = (i) => ((rowOf(i) / 3) | 0) * 3 + ((colOf(i) / 3) | 0);
const PEERS = (() => {
  const peers = [];
  for (let i = 0; i < 81; i++) {
    const s = new Set();
    for (let k = 0; k < 9; k++) {
      s.add(rowOf(i) * 9 + k);
      s.add(k * 9 + colOf(i));
      s.add((((rowOf(i) / 3) | 0) * 3 + ((k / 3) | 0)) * 9 + ((colOf(i) / 3) | 0) * 3 + (k % 3));
    }
    s.delete(i);
    peers.push([...s]);
  }
  return peers;
})();
const UNITS = (() => {
  const units = [];
  for (let r = 0; r < 9; r++) units.push([...Array(9)].map((_, c) => r * 9 + c));
  for (let c = 0; c < 9; c++) units.push([...Array(9)].map((_, r) => r * 9 + c));
  for (let b = 0; b < 9; b++) {
    const br = ((b / 3) | 0) * 3, bc = (b % 3) * 3;
    units.push([...Array(9)].map((_, k) => (br + ((k / 3) | 0)) * 9 + bc + (k % 3)));
  }
  return units;
})();

const FULL_MASK = 0x1FF;
// Count solutions of `grid` (0 = empty), stopping at `limit`. Bitmask MRV search.
function countSolutions(grid, limit) {
  const rows = new Array(9).fill(0), cols = new Array(9).fill(0), boxes = new Array(9).fill(0);
  const empties = [];
  for (let i = 0; i < 81; i++) {
    const v = grid[i];
    if (v) {
      const b = 1 << (v - 1), r = rowOf(i), c = colOf(i), bx = boxOf(i);
      if ((rows[r] & b) || (cols[c] & b) || (boxes[bx] & b)) return 0;
      rows[r] |= b; cols[c] |= b; boxes[bx] |= b;
    } else empties.push(i);
  }
  let count = 0;
  (function bt() {
    if (count >= limit) return;
    let best = -1, bestMask = 0, bestN = 10;
    for (let k = 0; k < empties.length; k++) {
      const i = empties[k];
      if (grid[i]) continue;
      const mask = FULL_MASK & ~(rows[rowOf(i)] | cols[colOf(i)] | boxes[boxOf(i)]);
      let n = 0, m = mask;
      while (m) { m &= m - 1; n++; }
      if (n === 0) return;
      if (n < bestN) { bestN = n; best = i; bestMask = mask; if (n === 1) break; }
    }
    if (best === -1) { count++; return; }
    const r = rowOf(best), c = colOf(best), bx = boxOf(best);
    let mask = bestMask;
    while (mask) {
      const b = mask & -mask; mask &= mask - 1;
      grid[best] = 32 - Math.clz32(b);
      rows[r] |= b; cols[c] |= b; boxes[bx] |= b;
      bt();
      grid[best] = 0;
      rows[r] &= ~b; cols[c] &= ~b; boxes[bx] &= ~b;
      if (count >= limit) return;
    }
  })();
  return count;
}
function isValidSolution(grid) {
  return grid.every((v) => v >= 1 && v <= 9) &&
    UNITS.every((u) => new Set(u.map((i) => grid[i])).size === 9);
}
function fullSolution(rnd) {
  const grid = new Array(81).fill(0);
  const rows = new Array(9).fill(0), cols = new Array(9).fill(0), boxes = new Array(9).fill(0);
  (function bt(pos) {
    if (pos === 81) return true;
    const r = rowOf(pos), c = colOf(pos), bx = boxOf(pos);
    let mask = FULL_MASK & ~(rows[r] | cols[c] | boxes[bx]);
    const bits = [];
    while (mask) { const b = mask & -mask; mask &= mask - 1; bits.push(b); }
    for (let i = bits.length - 1; i > 0; i--) {
      const j = (rnd() * (i + 1)) | 0;
      [bits[i], bits[j]] = [bits[j], bits[i]];
    }
    for (const b of bits) {
      grid[pos] = 32 - Math.clz32(b);
      rows[r] |= b; cols[c] |= b; boxes[bx] |= b;
      if (bt(pos + 1)) return true;
      grid[pos] = 0;
      rows[r] &= ~b; cols[c] &= ~b; boxes[bx] &= ~b;
    }
    return false;
  })(0);
  return grid;
}
// Dig holes (180°-symmetric pairs first, then singles), keeping the solution unique.
function digPuzzle(solution, targetGivens, rnd) {
  const puzzle = solution.slice();
  let givens = 81;
  const order = [...Array(81).keys()];
  for (let i = 80; i > 0; i--) {
    const j = (rnd() * (i + 1)) | 0;
    [order[i], order[j]] = [order[j], order[i]];
  }
  const seen = new Set();
  for (const i of order) {
    if (givens <= targetGivens) break;
    if (seen.has(i)) continue;
    const j = 80 - i;
    seen.add(i); seen.add(j);
    if (i === j || givens - 2 < targetGivens) continue;
    const a = puzzle[i], b = puzzle[j];
    puzzle[i] = 0; puzzle[j] = 0;
    if (countSolutions(puzzle.slice(), 2) !== 1) { puzzle[i] = a; puzzle[j] = b; }
    else givens -= 2;
  }
  for (const i of order) {
    if (givens <= targetGivens) break;
    if (!puzzle[i]) continue;
    const a = puzzle[i];
    puzzle[i] = 0;
    if (countSolutions(puzzle.slice(), 2) !== 1) puzzle[i] = a;
    else givens--;
  }
  return { puzzle, givens };
}
function generate(diffKey, seed) {
  const cfg = DIFFS[diffKey];
  const rnd = seed != null ? mulberry(seed) : Math.random;
  let best = null;
  for (let a = 0; a < cfg.attempts; a++) {
    const solution = fullSolution(rnd);
    const { puzzle, givens } = digPuzzle(solution, cfg.givens, rnd);
    if (!best || givens < best.givens) best = { puzzle, solution, givens };
    if (best.givens <= cfg.givens) break;
  }
  return best;
}

/* ---------------- state ---------------- */
let S = null;            // game state
let selected = -1;       // selected cell index
let notesMode = false;
let paused = false;
let testing = false;     // selftest: don't persist best scores
let diffPref = DIFF_KEYS.includes(localStorage.getItem('sudoku-aurora-diff'))
  ? localStorage.getItem('sudoku-aurora-diff') : 'easy';
let best = (() => {
  try { return JSON.parse(localStorage.getItem('sudoku-aurora-best') || '{}'); }
  catch (e) { return {}; }
})();
for (const k of DIFF_KEYS) best[k] = best[k] || { score: 0, time: 0, wins: 0, games: 0 };

function saveBest() {
  if (!testing) localStorage.setItem('sudoku-aurora-best', JSON.stringify(best));
}
function fmtTime(sec) {
  sec = Math.floor(sec);
  return ((sec / 60) | 0) + ':' + String(sec % 60).padStart(2, '0');
}

function newGame(diffKey, seed) {
  const { puzzle, solution, givens } = generate(diffKey, seed);
  S = {
    diff: diffKey, puzzle, solution, givens,
    board: puzzle.slice(),                       // current entries (0 = empty)
    given: puzzle.map((v) => v !== 0),
    locked: puzzle.map((v) => v !== 0),          // givens + correct + hinted
    hinted: new Array(81).fill(false),
    notes: Array.from({ length: 81 }, () => new Set()),
    score: 0, mistakes: 0, streak: 0, hintsLeft: MAX_HINTS,
    elapsed: 0, started: false, won: false, over: false,
    history: [], lastPop: -1, lastShake: -1, flashUnits: [],
  };
  selected = S.board.findIndex((v) => v === 0);
  notesMode = false;
  paused = false;
  return S;
}
function startGame(diffKey, seed) {
  diffPref = diffKey;
  if (!testing) localStorage.setItem('sudoku-aurora-diff', diffPref);
  newGame(diffKey, seed);
  S.started = true;
  $('ov-menu').hidden = true;
  $('ov-pause').hidden = true;
  $('ov-over').hidden = true;
  $('ov-win').hidden = true;
  $('board').classList.remove('blurred');
  syncDiffButtons();
  render();
  toast(DIFFS[diffKey].label + ' puzzle · ' + S.givens + ' givens · good luck! ✦');
}
function restartPuzzle() {
  const { diff, puzzle, solution, givens } = S;
  S = {
    diff, puzzle, solution, givens,
    board: puzzle.slice(),
    given: puzzle.map((v) => v !== 0),
    locked: puzzle.map((v) => v !== 0),
    hinted: new Array(81).fill(false),
    notes: Array.from({ length: 81 }, () => new Set()),
    score: 0, mistakes: 0, streak: 0, hintsLeft: MAX_HINTS,
    elapsed: 0, started: true, won: false, over: false,
    history: [], lastPop: -1, lastShake: -1, flashUnits: [],
  };
  selected = S.board.findIndex((v) => v === 0);
  notesMode = false;
  $('ov-over').hidden = true;
  render();
}

/* ---------------- rules / actions ---------------- */
function snapshot() {
  S.history.push({
    board: S.board.slice(), locked: S.locked.slice(), hinted: S.hinted.slice(),
    notes: S.notes.map((n) => [...n]),
    score: S.score, mistakes: S.mistakes, streak: S.streak, hintsLeft: S.hintsLeft,
  });
  if (S.history.length > 300) S.history.shift();
}
function undo() {
  if (!S || !S.history.length || S.won) return false;
  const h = S.history.pop();
  S.board = h.board; S.locked = h.locked; S.hinted = h.hinted;
  S.notes = h.notes.map((n) => new Set(n));
  S.score = h.score; S.mistakes = h.mistakes; S.streak = h.streak; S.hintsLeft = h.hintsLeft;
  if (S.over && S.mistakes < MAX_MISTAKES) { S.over = false; $('ov-over').hidden = true; }
  S.lastPop = -1; S.lastShake = -1;
  sfx.erase();
  render();
  return true;
}
function correctCount(digit) {
  let n = 0;
  for (let i = 0; i < 81; i++) if (S.board[i] === digit && S.solution[i] === digit) n++;
  return n;
}
function filledCount() { return S.board.filter((v) => v !== 0).length; }
function conflicts() {
  const bad = new Set();
  for (const unit of UNITS) {
    const seen = new Map();
    for (const i of unit) {
      const v = S.board[i];
      if (!v) continue;
      if (seen.has(v)) { bad.add(i); bad.add(seen.get(v)); }
      else seen.set(v, i);
    }
  }
  return bad;
}
function completedUnitsAround(i) {
  return UNITS.filter((u) => u.includes(i) &&
    u.every((k) => S.board[k] === S.solution[k]));
}
function checkWin() {
  return S.board.every((v, i) => v === S.solution[i]);
}

function placeDigit(i, digit) {
  if (!S || S.won || S.over || paused || i < 0) return false;
  if (S.locked[i]) { toast(S.given[i] ? 'That digit is a given.' : 'Correct digits lock in.'); return false; }
  if (notesMode) {
    if (S.board[i] !== 0) return false;
    snapshot();
    if (S.notes[i].has(digit)) S.notes[i].delete(digit);
    else S.notes[i].add(digit);
    sfx.note();
    render();
    return true;
  }
  if (S.board[i] === digit) return false;   // same entry again: no double mistake
  snapshot();
  S.board[i] = digit;
  S.notes[i].clear();
  S.lastPop = i; S.lastShake = -1; S.flashUnits = [];
  if (digit === S.solution[i]) {
    S.locked[i] = true;
    S.streak++;
    const gained = DIFFS[S.diff].base + Math.min(S.streak - 1, 10) * 2;
    S.score += gained;
    for (const p of PEERS[i]) S.notes[p].delete(digit);
    const units = completedUnitsAround(i);
    if (units.length) {
      S.flashUnits = units;
      S.score += 50 * units.length;
      sfx.unit();
      toast('✦ ' + (units.length > 1 ? units.length + ' units' : 'Unit') +
            ' complete! +' + (50 * units.length));
    } else sfx.place(S.streak);
    if (correctCount(digit) === 9) toast('All ' + digit + 's placed! ✦');
    if (checkWin()) { render(); onWin(); return true; }
  } else {
    S.mistakes++;
    S.streak = 0;
    S.score = Math.max(0, S.score - 20);
    S.lastShake = i;
    sfx.bad();
    if (S.mistakes >= MAX_MISTAKES) { render(); onGameOver(); return true; }
    toast('✗ Not quite — mistake ' + S.mistakes + '/' + MAX_MISTAKES);
  }
  render();
  return true;
}
function eraseCell(i) {
  if (!S || S.won || S.over || paused || i < 0) return false;
  if (S.locked[i]) return false;
  if (S.board[i] === 0 && S.notes[i].size === 0) return false;
  snapshot();
  S.board[i] = 0;
  S.notes[i].clear();
  sfx.erase();
  render();
  return true;
}
function useHint() {
  if (!S || S.won || S.over || paused) return false;
  if (S.hintsLeft <= 0) { toast('No hints left.'); sfx.bad(); return false; }
  let i = selected;
  if (i < 0 || S.locked[i]) {
    const open = [];
    for (let k = 0; k < 81; k++) if (!S.locked[k]) open.push(k);
    if (!open.length) return false;
    i = open[(Math.random() * open.length) | 0];
  }
  snapshot();
  const digit = S.solution[i];
  S.board[i] = digit;
  S.locked[i] = true;
  S.hinted[i] = true;
  S.notes[i].clear();
  for (const p of PEERS[i]) S.notes[p].delete(digit);
  S.hintsLeft--;
  S.streak = 0;
  S.score = Math.max(0, S.score - 30);
  selected = i;
  S.lastPop = i; S.flashUnits = completedUnitsAround(i);
  sfx.hint();
  toast('💡 Hint: ' + digit + ' at row ' + (rowOf(i) + 1) + ', column ' + (colOf(i) + 1) +
        ' (−30 · ' + S.hintsLeft + ' left)');
  render();
  if (checkWin()) onWin();
  return true;
}
function onGameOver() {
  S.over = true;
  sfx.over();
  $('over-score').textContent = S.score;
  $('over-time').textContent = fmtTime(S.elapsed);
  $('over-filled').textContent = filledCount() + '/81';
  $('ov-over').hidden = false;
  setStatus('Game over: three mistakes.');
}
function keepPlaying() {
  S.over = false;
  S.mistakes = 0;
  S.score = Math.max(0, S.score - 100);
  S.history = [];   // no undoing back into the game-over state
  $('ov-over').hidden = true;
  toast('Second wind! Mistakes reset (−100).');
  render();
}
function onWin() {
  S.won = true;
  const cfg = DIFFS[S.diff];
  const timeBonus = Math.max(0, cfg.par - Math.floor(S.elapsed)) * 2;
  S.score += cfg.winBonus + timeBonus;
  const b = best[S.diff];
  b.wins++;
  const newBestScore = S.score > b.score;
  const newBestTime = !b.time || S.elapsed < b.time;
  if (newBestScore) b.score = S.score;
  if (newBestTime) b.time = Math.floor(S.elapsed);
  saveBest();
  sfx.win();
  launchConfetti();
  $('win-sub').textContent = DIFFS[S.diff].label + ' solved in ' + fmtTime(S.elapsed) +
    ' with ' + S.mistakes + (S.mistakes === 1 ? ' mistake' : ' mistakes') +
    ' · win bonus +' + cfg.winBonus + ' · time bonus +' + timeBonus + '. 👑';
  $('win-score').textContent = S.score;
  $('win-time').textContent = fmtTime(S.elapsed);
  $('win-mistakes').textContent = S.mistakes;
  $('win-best').innerHTML =
    (newBestScore ? '🏆 <b>New best score!</b> ' : '') +
    (newBestTime ? '⏱️ <b>New best time!</b> ' : '') +
    'Best ' + cfg.label + ': <b>' + b.score + '</b> pts · <b>' + fmtTime(b.time) + '</b> · ' +
    b.wins + (b.wins === 1 ? ' win' : ' wins');
  setTimeout(() => { $('ov-win').hidden = false; }, reduced ? 60 : 900);
  setStatus('Puzzle solved! Score ' + S.score + ', time ' + fmtTime(S.elapsed) + '.');
  render();
}

/* ---------------- rendering ---------------- */
const cellEls = [];
function buildBoard() {
  const board = $('board');
  board.innerHTML = '';
  cellEls.length = 0;
  for (let i = 0; i < 81; i++) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'cell' +
      (colOf(i) % 3 === 2 && colOf(i) !== 8 ? ' br' : '') +
      (rowOf(i) % 3 === 2 && rowOf(i) !== 8 ? ' bb' : '') +
      (colOf(i) === 8 ? ' edge-r' : '') +
      (rowOf(i) === 8 ? ' edge-b' : '');
    el.dataset.i = i;
    el.setAttribute('role', 'gridcell');
    el.addEventListener('click', () => selectCell(i));
    board.appendChild(el);
    cellEls.push(el);
  }
}
function selectCell(i) {
  if (paused) return;
  selected = i;
  sfx.select();
  render();
}
function render() {
  if (!S) return;
  const bad = conflicts();
  const selVal = selected >= 0 ? S.board[selected] : 0;
  const flash = new Set(S.flashUnits.flat());
  for (let i = 0; i < 81; i++) {
    const el = cellEls[i];
    const v = S.board[i];
    let cls = 'cell' +
      (colOf(i) % 3 === 2 && colOf(i) !== 8 ? ' br' : '') +
      (rowOf(i) % 3 === 2 && rowOf(i) !== 8 ? ' bb' : '') +
      (colOf(i) === 8 ? ' edge-r' : '') +
      (rowOf(i) === 8 ? ' edge-b' : '');
    if (S.given[i]) cls += ' given';
    else if (S.hinted[i]) cls += ' hinted';
    if (selected >= 0 && i !== selected && PEERS[selected].includes(i)) cls += ' peer';
    if (selVal && v === selVal && i !== selected) cls += ' same';
    if (i === selected) cls += ' sel';
    if (v && v !== S.solution[i]) cls += ' wrong';
    if (bad.has(i)) cls += ' conflict';
    if (flash.has(i)) cls += ' unitflash';
    if (i === S.lastPop) cls += ' pop';
    if (i === S.lastShake) cls += ' shake';
    el.className = cls;
    if (v) {
      el.innerHTML = '<span class="digit">' + v + '</span>';
    } else if (S.notes[i].size) {
      let html = '<span class="notes">';
      for (let d = 1; d <= 9; d++) html += '<i>' + (S.notes[i].has(d) ? d : '') + '</i>';
      el.innerHTML = html + '</span>';
    } else el.innerHTML = '';
    el.setAttribute('aria-label',
      'Row ' + (rowOf(i) + 1) + ' column ' + (colOf(i) + 1) +
      (v ? (S.given[i] ? ' given ' : ' ') + v : ' empty'));
  }
  // HUD + panel
  $('st-score').textContent = S.score;
  $('st-time').textContent = fmtTime(S.elapsed);
  $('st-mistakes').textContent = S.mistakes + '/' + MAX_MISTAKES;
  $('pill-mistakes').classList.toggle('warn', S.mistakes >= MAX_MISTAKES - 1);
  const b = best[S.diff];
  $('st-best').textContent = b.score ? b.score + ' · ' + fmtTime(b.time) : '—';
  $('st-filled').textContent = filledCount() + '/81';
  $('st-streak').textContent = S.streak;
  $('hint-label').textContent = 'Hint · ' + S.hintsLeft;
  $('btn-hint').disabled = S.hintsLeft <= 0;
  $('btn-undo').disabled = !S.history.length;
  $('btn-notes').classList.toggle('on', notesMode);
  $('btn-notes').setAttribute('aria-pressed', String(notesMode));
  document.querySelectorAll('#pad button').forEach((btn) => {
    const d = +btn.dataset.digit;
    const left = 9 - correctCount(d);
    btn.querySelector('small').textContent = left > 0 ? left : '';
    btn.classList.toggle('done', left <= 0);
    btn.classList.toggle('hot', selVal === d);
  });
  S.lastPop = -1; S.lastShake = -1; S.flashUnits = [];
}
let toastTimer = 0;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}
function setStatus(msg) { $('status').textContent = msg; }

function diffButtonsHTML() {
  return DIFF_KEYS.map((k) =>
    '<button type="button" data-diff="' + k + '">' + DIFFS[k].label +
    '<small>' + DIFFS[k].givens + ' givens · +' + DIFFS[k].winBonus + ' win</small></button>'
  ).join('');
}
function syncDiffButtons() {
  document.querySelectorAll('[data-diff]').forEach((btn) => {
    btn.classList.toggle('on', btn.dataset.diff === diffPref);
  });
  showMenuBest();
}
function showMenuBest() {
  const b = best[diffPref];
  $('menu-best').innerHTML = b.games || b.wins
    ? 'Best ' + DIFFS[diffPref].label + ': <b>' + (b.score || '—') + '</b> pts · ' +
      '<b>' + (b.time ? fmtTime(b.time) : '—') + '</b> · ' + b.wins + '/' + b.games + ' won'
    : 'No ' + DIFFS[diffPref].label + ' puzzles yet — set the first best score! ✦';
}

/* ---------------- dust + confetti ---------------- */
const dustCv = $('dust'), confCv = $('confetti');
function fitCanvas(cv) { cv.width = window.innerWidth; cv.height = window.innerHeight; }
const dust = Array.from({ length: 90 }, () => ({
  x: Math.random(), y: Math.random(), r: 0.8 + Math.random() * 2.2,
  s: 0.008 + Math.random() * 0.03, p: Math.random() * Math.PI * 2,
  gold: Math.random() < 0.4,
}));
let dustT = 0;
function drawDust() {
  const ctx = dustCv.getContext('2d');
  ctx.clearRect(0, 0, dustCv.width, dustCv.height);
  dustT += 0.016;
  for (const d of dust) {
    d.y -= d.s * 0.016;
    if (d.y < -0.02) { d.y = 1.02; d.x = Math.random(); }
    const x = (d.x + Math.sin(dustT * 0.6 + d.p) * 0.012) * dustCv.width;
    const y = d.y * dustCv.height;
    const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(dustT * 1.7 + d.p));
    ctx.beginPath();
    ctx.arc(x, y, d.r, 0, Math.PI * 2);
    ctx.fillStyle = d.gold ? 'rgba(232,193,90,' + a + ')' : 'rgba(201,160,255,' + a + ')';
    ctx.shadowColor = d.gold ? '#e8c15a' : '#8b7cff';
    ctx.shadowBlur = 8;
    ctx.fill();
  }
  if (!document.hidden && !reduced) requestAnimationFrame(drawDust);
}
let confetti = [];
function launchConfetti() {
  if (reduced) return;
  const colors = ['#e8c15a', '#8b7cff', '#c9a0ff', '#c6f232', '#aee7ff', '#ff8fb0'];
  for (let i = 0; i < 220; i++) {
    confetti.push({
      x: Math.random() * confCv.width, y: -20 - Math.random() * confCv.height * 0.35,
      vx: (Math.random() - 0.5) * 2.4, vy: 2 + Math.random() * 3.4,
      w: 5 + Math.random() * 7, h: 8 + Math.random() * 9,
      rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.24,
      color: colors[(Math.random() * colors.length) | 0],
    });
  }
  requestAnimationFrame(drawConfetti);
}
function drawConfetti() {
  const ctx = confCv.getContext('2d');
  ctx.clearRect(0, 0, confCv.width, confCv.height);
  confetti = confetti.filter((p) => p.y < confCv.height + 30);
  for (const p of confetti) {
    p.x += p.vx + Math.sin(p.rot * 2) * 0.8;
    p.y += p.vy;
    p.rot += p.vr;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    ctx.restore();
  }
  if (confetti.length) requestAnimationFrame(drawConfetti);
  else ctx.clearRect(0, 0, confCv.width, confCv.height);
}

/* ---------------- wiring ---------------- */
function setPaused(v) {
  if (!S || !S.started || S.won || S.over) return;
  paused = v;
  $('ov-pause').hidden = !v;
  $('board').classList.toggle('blurred', v);
}
function updateMuteBtn() { $('btn-mute').textContent = muted ? '🔇' : '🔊'; }
function countGame() {
  best[diffPref].games++;
  saveBest();
}
function wire() {
  $('diff-pick').innerHTML = diffButtonsHTML();
  $('menu-diff').innerHTML = diffButtonsHTML();
  document.querySelectorAll('#diff-pick [data-diff]').forEach((btn) => {
    btn.onclick = () => { audio(); countGame(); startGame(btn.dataset.diff); };
  });
  document.querySelectorAll('#menu-diff [data-diff]').forEach((btn) => {
    btn.onclick = () => { diffPref = btn.dataset.diff; syncDiffButtons(); sfx.select(); };
  });
  const pad = $('pad');
  for (let d = 1; d <= 9; d++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.digit = d;
    btn.innerHTML = d + '<small></small>';
    btn.setAttribute('aria-label', 'Place ' + d);
    btn.onclick = () => { audio(); placeDigit(selected, d); };
    pad.appendChild(btn);
  }
  $('btn-start').onclick = () => { audio(); countGame(); startGame(diffPref); };
  $('btn-again').onclick = () => { countGame(); startGame(diffPref); };
  $('btn-new').onclick = () => { audio(); countGame(); startGame(diffPref); };
  $('btn-pause-new').onclick = () => { countGame(); startGame(diffPref); };
  $('btn-over-new').onclick = () => { countGame(); startGame(diffPref); };
  $('btn-keep').onclick = () => keepPlaying();
  $('btn-restart').onclick = () => restartPuzzle();
  $('btn-resume').onclick = () => setPaused(false);
  $('btn-pause').onclick = () => setPaused(true);
  $('btn-undo').onclick = () => undo();
  $('btn-erase').onclick = () => eraseCell(selected);
  $('btn-hint').onclick = () => useHint();
  $('btn-notes').onclick = () => {
    notesMode = !notesMode;
    toast(notesMode ? '✎ Notes mode on' : 'Notes mode off');
    render();
  };
  $('btn-mute').onclick = () => {
    muted = !muted;
    localStorage.setItem('sudoku-aurora-muted', muted ? '1' : '0');
    updateMuteBtn();
  };
  window.addEventListener('resize', () => { fitCanvas(dustCv); fitCanvas(confCv); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (S && S.started && !paused) setPaused(true); }
    else if (!reduced) requestAnimationFrame(drawDust);
  });
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (!$('ov-menu').hidden) {
      if (k === 'enter' || k === ' ') { e.preventDefault(); $('btn-start').click(); }
      return;
    }
    if (k === 'p' || k === 'escape') { setPaused(!paused); return; }
    if (paused || !S || S.won || S.over) return;
    if (/^[1-9]$/.test(k)) { audio(); placeDigit(selected, +k); }
    else if (k === 'arrowup' || k === 'w') { e.preventDefault(); selectCell(selected < 9 ? selected + 72 : selected - 9); }
    else if (k === 'arrowdown' || k === 's') { e.preventDefault(); selectCell(selected > 71 ? selected - 72 : selected + 9); }
    else if (k === 'arrowleft' || k === 'a') { e.preventDefault(); selectCell(colOf(selected) === 0 ? selected + 8 : selected - 1); }
    else if (k === 'arrowright' || k === 'd') { e.preventDefault(); selectCell(colOf(selected) === 8 ? selected - 8 : selected + 1); }
    else if (k === 'backspace' || k === 'delete' || k === '0') { e.preventDefault(); eraseCell(selected); }
    else if (k === 'n') $('btn-notes').click();
    else if (k === 'h') useHint();
    else if (k === 'u') undo();
    else if (k === 'r') $('btn-new').click();
    else if (k === 'm') $('btn-mute').click();
  });
  setInterval(() => {
    if (S && S.started && !S.won && !S.over && !paused && $('ov-menu').hidden) {
      S.elapsed += 0.25;
      $('st-time').textContent = fmtTime(S.elapsed);
    }
  }, 250);
}

/* ---------------- self-test (?selftest=1) ---------------- */
function selftest() {
  testing = true;
  const results = [];
  const check = (name, cond) => results.push([name, !!cond]);

  // generator: unique solution, valid solution, givens match, difficulty shape
  for (const key of DIFF_KEYS) {
    const g = generate(key, 20261217);
    check('gen ' + key + ': solution valid', isValidSolution(g.solution));
    check('gen ' + key + ': unique solution', countSolutions(g.puzzle.slice(), 2) === 1);
    check('gen ' + key + ': givens match solution',
      g.puzzle.every((v, i) => v === 0 || v === g.solution[i]));
    check('gen ' + key + ': givens in range (' + g.givens + ')',
      g.givens >= DIFFS[key].givens - 2 && g.givens <= DIFFS[key].givens + 6);
  }
  const gEasy = generate('easy', 7), gExpert = generate('expert', 7);
  check('gen: expert has fewer givens than easy', gExpert.givens < gEasy.givens);
  check('solver: empty grid has many solutions', countSolutions(new Array(81).fill(0), 2) === 2);
  check('solver: contradictory grid has none', (() => {
    const grid = new Array(81).fill(0); grid[0] = 5; grid[1] = 5;
    return countSolutions(grid, 2) === 0;
  })());
  check('peers: every cell has 20 peers', PEERS.every((p) => p.length === 20));

  // gameplay on a seeded easy puzzle
  startGame('easy', 4242);
  check('flow: start hides menu, board = givens', $('ov-menu').hidden &&
    filledCount() === S.givens && S.mistakes === 0 && S.hintsLeft === MAX_HINTS);
  const empty = () => S.board.findIndex((v, i) => v === 0 && !S.locked[i]);
  let i = empty();
  const right = S.solution[i];
  const wrong = right === 9 ? 1 : right + 1;
  selected = i;
  check('input: wrong digit counts a mistake', placeDigit(i, wrong) &&
    S.mistakes === 1 && S.board[i] === wrong && !S.locked[i]);
  check('input: same wrong digit again is free', !placeDigit(i, wrong) && S.mistakes === 1);
  check('input: correct digit locks + scores', placeDigit(i, right) &&
    S.locked[i] && S.score > 0 && S.streak === 1);
  check('input: locked cell refuses overwrite', !placeDigit(i, wrong) && S.board[i] === right);
  check('input: given cell refuses overwrite', (() => {
    const g = S.given.findIndex(Boolean);
    return !placeDigit(g, S.solution[g] === 9 ? 1 : S.solution[g] + 1);
  })());
  check('undo: removes correct entry, restores mistake state', undo() &&
    S.board[i] === wrong && !S.locked[i] && S.streak === 0);
  check('undo: removes wrong entry + mistake', undo() && S.board[i] === 0 && S.mistakes === 0);
  check('erase: clears notes', (() => {
    notesMode = true;
    placeDigit(i, 3); placeDigit(i, 7);
    const had = S.notes[i].size === 2 && S.board[i] === 0 && S.mistakes === 0;
    notesMode = false;
    return had && eraseCell(i) && S.notes[i].size === 0;
  })());
  check('notes: toggle off removes candidate', (() => {
    notesMode = true;
    placeDigit(i, 4);
    const on = S.notes[i].has(4);
    placeDigit(i, 4);
    notesMode = false;
    return on && !S.notes[i].has(4);
  })());
  check('notes: correct placement clears peer notes', (() => {
    const peer = PEERS[i].find((p) => !S.locked[p] && S.board[p] === 0);
    notesMode = true;
    placeDigit(peer, right);
    notesMode = false;
    const had = S.notes[peer].has(right);
    placeDigit(i, right);
    return had && !S.notes[peer].has(right) && S.locked[i];
  })());
  check('hint: fills selected cell, costs a hint', (() => {
    const j = empty();
    selected = j;
    const before = S.hintsLeft;
    return useHint() && S.board[j] === S.solution[j] && S.hinted[j] &&
      S.locked[j] && S.hintsLeft === before - 1;
  })());
  check('conflicts: duplicate in a row is flagged', (() => {
    const a = empty();
    const b = PEERS[a].find((p) => rowOf(p) === rowOf(a) && !S.locked[p] && S.board[p] === 0);
    if (b == null) return false;
    S.board[a] = 5; S.board[b] = 5;
    const bad = conflicts();
    const flagged = bad.has(a) && bad.has(b);
    S.board[a] = 0; S.board[b] = 0;
    return flagged;
  })());

  // game over at 3 mistakes, then keep playing
  startGame('easy', 99);
  for (let m = 0; m < MAX_MISTAKES; m++) {
    const j = empty();
    placeDigit(j, S.solution[j] === 9 ? 1 : S.solution[j] + 1);
  }
  check('game over: 3 mistakes opens overlay', S.over && !$('ov-over').hidden);
  $('btn-keep').click();
  check('game over: keep playing resets mistakes', !S.over && S.mistakes === 0 && $('ov-over').hidden);
  $('btn-restart') && restartPuzzle();
  check('restart: board back to givens', filledCount() === S.givens && S.score === 0);

  // win path: fill everything but one cell correctly, then place the last
  startGame('medium', 1234);
  const last = empty();
  for (let k = 0; k < 81; k++) {
    if (k === last || S.locked[k]) continue;
    S.board[k] = S.solution[k];
    S.locked[k] = true;
  }
  check('win: not won with one cell open', !checkWin());
  selected = last;
  placeDigit(last, S.solution[last]);
  check('win: last digit wins + bonus applied', S.won && S.score >= DIFFS.medium.winBonus);
  check('win: best recorded', best.medium.wins >= 1 && best.medium.score >= DIFFS.medium.winBonus);

  // DOM flow: clicks, pad, keyboard, pause, difficulty, new
  startGame('easy', 555);
  const cell = empty();
  cellEls[cell].click();
  check('flow: click selects cell', selected === cell && cellEls[cell].classList.contains('sel'));
  document.querySelector('#pad button[data-digit="' + S.solution[cell] + '"]').click();
  check('flow: number pad places digit', S.board[cell] === S.solution[cell] && S.locked[cell]);
  const cell2 = empty();
  cellEls[cell2].click();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: String(S.solution[cell2]) }));
  check('flow: keyboard digit places', S.board[cell2] === S.solution[cell2]);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  check('flow: arrow key moves selection', selected === (colOf(cell2) === 8 ? cell2 - 8 : cell2 + 1));
  $('btn-notes').click();
  check('flow: notes button toggles mode', notesMode && $('btn-notes').classList.contains('on'));
  $('btn-notes').click();
  $('btn-hint').click();
  check('flow: hint button spends a hint', S.hintsLeft === MAX_HINTS - 1);
  $('btn-undo').click();
  check('flow: undo button refunds hint', S.hintsLeft === MAX_HINTS);
  $('btn-pause').click();
  const pausedShown = !$('ov-pause').hidden && $('board').classList.contains('blurred');
  $('btn-resume').click();
  check('flow: pause overlay + blur toggles', pausedShown && $('ov-pause').hidden &&
    !$('board').classList.contains('blurred'));
  document.querySelector('#diff-pick [data-diff="hard"]').click();
  check('flow: difficulty switch redeals hard', S.diff === 'hard' && S.givens <= 35);
  $('btn-new').click();
  check('flow: new button redeals', S.mistakes === 0 && filledCount() === S.givens && !S.won);
  check('flow: pad shows remaining counts',
    [...document.querySelectorAll('#pad button small')]
      .filter((el) => el.textContent !== '').length >= 7);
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
buildBoard();
fitCanvas(dustCv);
fitCanvas(confCv);
wire();
updateMuteBtn();
syncDiffButtons();
newGame(diffPref, params.has('seed') ? +params.get('seed') : undefined);
render();                                   // aurora board behind the menu
if (!reduced) requestAnimationFrame(drawDust);
if (params.has('autostart')) startGame(
  DIFF_KEYS.includes(params.get('diff')) ? params.get('diff') : diffPref,
  params.has('seed') ? +params.get('seed') : undefined);
if (params.has('selftest')) selftest();

window.__sudoku = {
  get state() { return S; },
  generate, countSolutions, isValidSolution, newGame, startGame, restartPuzzle,
  placeDigit, eraseCell, useHint, undo, conflicts, checkWin, keepPlaying,
  DIFFS,
};
