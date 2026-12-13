// The maze itself: generation, pathfinding and the signature wall shift.
// Directions are 0=N 1=E 2=S 3=W; each cell stores its four walls.
import { shuffle, pick } from './random.js';

export const DIRS = [
  { dx: 0, dy: -1, opp: 2 },
  { dx: 1, dy: 0, opp: 3 },
  { dx: 0, dy: 1, opp: 0 },
  { dx: -1, dy: 0, opp: 1 },
];

export function cellIndex(maze, x, y) { return y * maze.cols + x; }
export function inBounds(maze, x, y) { return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows; }

// Recursive-backtracker maze, then a few extra loops knocked through so a
// wrong turn costs time instead of ending the run in a dead end.
export function generateMaze(rng, cols, rows) {
  const cells = [];
  for (let i = 0; i < cols * rows; i++) cells.push({ walls: [true, true, true, true], seen: false });
  const maze = { cols, rows, cells };
  const stack = [{ x: 0, y: 0 }];
  cells[0].seen = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (let d = 0; d < 4; d++) {
      const nx = cur.x + DIRS[d].dx, ny = cur.y + DIRS[d].dy;
      if (inBounds(maze, nx, ny) && !cells[cellIndex(maze, nx, ny)].seen) options.push({ d, nx, ny });
    }
    if (!options.length) { stack.pop(); continue; }
    const { d, nx, ny } = pick(rng, options);
    cells[cellIndex(maze, cur.x, cur.y)].walls[d] = false;
    cells[cellIndex(maze, nx, ny)].walls[DIRS[d].opp] = false;
    cells[cellIndex(maze, nx, ny)].seen = true;
    stack.push({ x: nx, y: ny });
  }
  const loops = Math.floor(cols * rows * 0.09);
  for (let i = 0; i < loops; i++) {
    const x = Math.floor(rng() * cols), y = Math.floor(rng() * rows);
    const d = Math.floor(rng() * 4);
    const nx = x + DIRS[d].dx, ny = y + DIRS[d].dy;
    if (!inBounds(maze, nx, ny)) continue;
    cells[cellIndex(maze, x, y)].walls[d] = false;
    cells[cellIndex(maze, nx, ny)].walls[DIRS[d].opp] = false;
  }
  return maze;
}

export function openNeighbours(maze, x, y) {
  const out = [];
  const cell = maze.cells[cellIndex(maze, x, y)];
  for (let d = 0; d < 4; d++) {
    if (cell.walls[d]) continue;
    const nx = x + DIRS[d].dx, ny = y + DIRS[d].dy;
    if (inBounds(maze, nx, ny)) out.push({ x: nx, y: ny, d });
  }
  return out;
}

// Breadth-first distances from one cell; -1 means unreachable.
export function distancesFrom(maze, sx, sy) {
  const dist = new Array(maze.cols * maze.rows).fill(-1);
  const queue = [{ x: sx, y: sy }];
  dist[cellIndex(maze, sx, sy)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const n of openNeighbours(maze, cur.x, cur.y)) {
      const idx = cellIndex(maze, n.x, n.y);
      if (dist[idx] === -1) { dist[idx] = dist[cellIndex(maze, cur.x, cur.y)] + 1; queue.push(n); }
    }
  }
  return dist;
}

// One step along a shortest open route from (sx,sy) toward (tx,ty), or null.
export function nextStepToward(maze, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return null;
  const dist = distancesFrom(maze, tx, ty);
  let best = null, bestDist = Infinity;
  for (const n of openNeighbours(maze, sx, sy)) {
    const d = dist[cellIndex(maze, n.x, n.y)];
    if (d !== -1 && d < bestDist) { bestDist = d; best = n; }
  }
  return best;
}

// THE SHIFT: close some open passages and open some closed ones, but only a
// combination that still leaves every must-reach cell reachable from the
// player. Returns the changed edges so the renderer can flash them.
export function shiftWalls(rng, maze, player, mustReach, swaps) {
  const openEdges = [], closedEdges = [];
  for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
    for (const d of [1, 2]) { // east + south cover each internal edge once
      const nx = x + DIRS[d].dx, ny = y + DIRS[d].dy;
      if (!inBounds(maze, nx, ny)) continue;
      const edge = { x, y, d, nx, ny };
      (maze.cells[cellIndex(maze, x, y)].walls[d] ? closedEdges : openEdges).push(edge);
    }
  }
  shuffle(rng, openEdges); shuffle(rng, closedEdges);
  const setWall = (e, closed) => {
    maze.cells[cellIndex(maze, e.x, e.y)].walls[e.d] = closed;
    maze.cells[cellIndex(maze, e.nx, e.ny)].walls[DIRS[e.d].opp] = closed;
  };
  const stillSolvable = () => {
    const dist = distancesFrom(maze, player.x, player.y);
    return mustReach.every((t) => dist[cellIndex(maze, t.x, t.y)] !== -1);
  };
  const changed = [];
  let closedCount = 0, openedCount = 0;
  for (const e of openEdges) {
    if (closedCount >= swaps) break;
    if ((e.x === player.x && e.y === player.y) || (e.nx === player.x && e.ny === player.y)) continue;
    setWall(e, true);
    if (stillSolvable()) { changed.push({ ...e, nowClosed: true }); closedCount++; }
    else setWall(e, false);
  }
  for (const e of closedEdges) {
    if (openedCount >= swaps) break;
    setWall(e, false);
    changed.push({ ...e, nowClosed: false });
    openedCount++;
  }
  return changed;
}

// Cells far from the start, spread apart: where keys and guards are placed.
export function farCells(rng, maze, from, count, minGap) {
  const dist = distancesFrom(maze, from.x, from.y);
  const candidates = [];
  for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
    const d = dist[cellIndex(maze, x, y)];
    if (d >= minGap) candidates.push({ x, y, d });
  }
  shuffle(rng, candidates);
  candidates.sort((a, b) => b.d - a.d);
  const chosen = [];
  for (const c of candidates) {
    if (chosen.length >= count) break;
    if (chosen.every((o) => Math.abs(o.x - c.x) + Math.abs(o.y - c.y) >= 5)) chosen.push(c);
  }
  return chosen;
}
