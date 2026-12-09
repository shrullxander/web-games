// Push-based BFS Sokoban solver — used by ?selftest=1 in-page and by the
// dev harness. A state is (sorted crate positions, canonical worker cell):
// the worker cell is the smallest cell of the region reachable without
// moving a crate, so plain walks never create new states. Transitions are
// single pushes. Returns the push-optimal solution (fewest pushes, with the
// worker-walk length added to the move count) or null when unsolvable.
import { parseLevel } from './levels.js';

const DIRS = [
  { dx: 0, dy: -1, key: 'U' },
  { dx: 0, dy: 1, key: 'D' },
  { dx: -1, dy: 0, key: 'L' },
  { dx: 1, dy: 0, key: 'R' },
];

export function solveLevel(level, maxStates = 2000000) {
  const { rows, cols, walls, goals, crates, worker } = parseLevel(level);
  const at = (x, y) => x + ',' + y;
  const isGoal = (pos) => goals.has((pos % cols) + ',' + Math.floor(pos / cols));

  // Flood fill from the worker (crates are obstacles). Returns Map pos -> distance.
  function reachable(wpos, crateSet) {
    const dist = new Map([[wpos, 0]]);
    const q = [wpos];
    for (let h = 0; h < q.length; h++) {
      const p = q[h];
      const x = p % cols, y = Math.floor(p / cols);
      for (const d of DIRS) {
        const nx = x + d.dx, ny = y + d.dy, np = ny * cols + nx;
        if (walls.has(at(nx, ny)) || crateSet.has(np) || dist.has(np)) continue;
        dist.set(np, dist.get(p) + 1);
        q.push(np);
      }
    }
    return dist;
  }

  const startCrates = crates.map((c) => c.y * cols + c.x).sort((a, b) => a - b);
  const startW = worker.y * cols + worker.x;
  // Corner deadlock: a crate pushed into a non-goal corner (walls on two
  // perpendicular sides) can never leave. Precompute those cells and prune.
  const cornerDead = new Set();
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (walls.has(at(x, y)) || goals.has(at(x, y))) continue;
      const up = walls.has(at(x, y - 1)), down = walls.has(at(x, y + 1));
      const left = walls.has(at(x - 1, y)), right = walls.has(at(x + 1, y));
      if ((up || down) && (left || right)) cornerDead.add(y * cols + x);
    }
  }
  const seen = new Set();
  // Queue: [workerPos, crates, pathKeys, pushes, moves]. Canonicalization
  // (smallest reachable cell) happens lazily when a state is popped, so each
  // state costs exactly one flood fill.
  const queue = [[startW, startCrates, '', 0, 0]];
  let head = 0, expanded = 0;
  while (head < queue.length) {
    const [wpos, cr, path, pushes, moves] = queue[head++];
    const crateSet0 = new Set(cr);
    const reach0 = reachable(wpos, crateSet0);
    let canonW = Infinity;
    for (const p of reach0.keys()) if (p < canonW) canonW = p;
    const key = canonW + '|' + cr.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    expanded++;
    if (expanded > maxStates) return { solvable: false, reason: 'state-cap', expanded };
    if (cr.every(isGoal)) return { solvable: true, moves, pushes, path, expanded };
    const crateSet = crateSet0;
    const reach = reach0;
    for (const c of cr) {
      const cx = c % cols, cy = Math.floor(c / cols);
      for (const d of DIRS) {
        const tx = cx + d.dx, ty = cy + d.dy, tpos = ty * cols + tx;
        const bx = cx - d.dx, by = cy - d.dy, bpos = by * cols + bx;
        if (walls.has(at(tx, ty)) || crateSet.has(tpos)) continue;
        if (cornerDead.has(tpos)) continue;
        if (!reach.has(bpos)) continue;
        const next = cr.filter((v) => v !== c).concat([tpos]).sort((a, b) => a - b);
        // Worker ends up where the crate was.
        queue.push([c, next, path + d.key, pushes + 1, moves + reach.get(bpos) + 1]);
      }
    }
  }
  return { solvable: false, reason: 'exhausted', expanded };
}
