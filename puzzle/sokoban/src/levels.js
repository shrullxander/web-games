// SOKOBAN LEVELS — 10 hand-designed push-box puzzles, easiest first.
// Legend: # wall · space floor · . goal · $ crate · @ worker · + worker on goal · * crate on goal
// par = optimal push count (measured with the BFS solver in src/solver.js).
// Every level is verified solvable by the solver (?selftest=1 runs it in-page).
export const LEVELS = [
  {
    name: 'First Steps', par: 1,
    map: [
      '#####',
      '#   #',
      '#@$.#',
      '#   #',
      '#####',
    ],
  },
  {
    name: 'Double Trouble', par: 2,
    map: [
      '#######',
      '#     #',
      '# @$. #',
      '#  $  #',
      '#  .  #',
      '#     #',
      '#######',
    ],
  },
  {
    name: 'Crossroads', par: 4,
    map: [
      '########',
      '#      #',
      '# .$.  #',
      '#  $@$ #',
      '#  .   #',
      '#      #',
      '########',
    ],
  },
  {
    name: 'The Corridor', par: 8,
    map: [
      '#########',
      '#       #',
      '#  $ $  #',
      '#  $@$  #',
      '#  .... #',
      '#       #',
      '#########',
    ],
  },
  {
    name: 'Warehouse', par: 9,
    map: [
      '##########',
      '#        #',
      '#  $$    #',
      '#  $@$   #',
      '#  ....  #',
      '#        #',
      '##########',
    ],
  },
  {
    name: 'The Vault', par: 3,
    map: [
      '##########',
      '#        #',
      '#  ##    #',
      '#  #.$   #',
      '#  #.$   #',
      '#  #.$@  #',
      '#  ##    #',
      '#        #',
      '##########',
    ],
  },
  {
    name: 'Four Corners', par: 10,
    map: [
      '#########',
      '#       #',
      '# .   . #',
      '#  $$$  #',
      '#  $ @  #',
      '# .   . #',
      '#       #',
      '#########',
    ],
  },
  {
    name: 'The Spiral', par: 7,
    map: [
      '##########',
      '#        #',
      '# ##  ## #',
      '# #    # #',
      '# # $$ # #',
      '# # $@ # #',
      '# # ...# #',
      '# #    # #',
      '# ##  ## #',
      '#        #',
      '##########',
    ],
  },
  {
    name: 'The Cross', par: 9,
    map: [
      '###########',
      '#         #',
      '#    .    #',
      '#   $ $   #',
      '#  $ @ $  #',
      '#    .    #',
      '#  .   .  #',
      '#         #',
      '###########',
    ],
  },
  {
    name: 'Grand Warehouse', par: 8,
    map: [
      '############',
      '#          #',
      '#  .  .    #',
      '#   $ $    #',
      '#   $ $    #',
      '#  .  .    #',
      '#   @      #',
      '############',
    ],
  },
];

// Parse one level map into walls/goals/crates/worker.
export function parseLevel(level) {
  const rows = level.map.length;
  const cols = Math.max(...level.map.map((r) => r.length));
  const walls = new Set();
  const goals = new Set();
  const crates = [];
  let worker = { x: 1, y: 1 };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const ch = level.map[y][x] || ' ';
      const key = x + ',' + y;
      if (ch === '#') walls.add(key);
      else if (ch === '.') goals.add(key);
      else if (ch === '$') crates.push({ x, y });
      else if (ch === '@') worker = { x, y };
      else if (ch === '*') { goals.add(key); crates.push({ x, y }); }
      else if (ch === '+') { goals.add(key); worker = { x, y }; }
    }
  }
  return { rows, cols, walls, goals, crates, worker };
}
