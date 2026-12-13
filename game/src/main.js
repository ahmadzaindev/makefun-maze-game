// SHIFTWALL — the maze rewires itself every 12 seconds.
// Grab 3 sun keys, dodge the horned guards, reach the gold gate before the
// clock and the shifting walls seal you in. Five levels, then endless.
import { makeRng } from './random.js';
import { generateMaze, shiftWalls, farCells, nextStepToward, distancesFrom, cellIndex, DIRS } from './maze.js';
import { draw, VIEW, BUTTON, boardGeometry } from './render.js';
import { sfx, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 20261213) >>> 0;
const shot = params.get('shot');

const state = {
  mode: 'menu', level: 1, score: 0, moves: 0, hearts: 3, flares: 3,
  timeLeft: 90, shiftEvery: 12, shiftIn: 12, keysHeld: 0, keysTotal: 3,
  maze: null, player: null, guards: [], keys: [], exit: { x: 0, y: 0 },
  explored: new Set(), trail: [], flashEdges: [], banner: '', bannerUntil: 0,
  invuln: 0, overReason: '', rng: makeRng(seed), warned: false,
};

let heldDir = null;
let moveAnim = null;
let guardClock = 0;
let lastFrame = performance.now();

function levelSpec(level) {
  return {
    cols: Math.min(25, 15 + (level - 1) * 2),
    rows: Math.min(17, 11 + (level - 1)),
    guards: Math.min(5, 1 + level),
    time: 85 + level * 8,
    shiftEvery: Math.max(8, 13 - level),
    swaps: 2 + level,
  };
}

function announce(message) { status.textContent = message; }

function revealAround(x, y, radius) {
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < state.maze.cols && ny < state.maze.rows) {
      state.explored.add(cellIndex(state.maze, nx, ny));
    }
  }
}

function startLevel(level) {
  const spec = levelSpec(level);
  state.level = level;
  state.maze = generateMaze(state.rng, spec.cols, spec.rows);
  state.player = { x: 0, y: state.maze.rows - 1, px: 0, py: state.maze.rows - 1, face: 1 };
  const dist = distancesFrom(state.maze, state.player.x, state.player.y);
  let farthest = { x: state.maze.cols - 1, y: 0 }, best = -1;
  for (let y = 0; y < state.maze.rows; y++) for (let x = 0; x < state.maze.cols; x++) {
    const d = dist[cellIndex(state.maze, x, y)];
    if (d > best) { best = d; farthest = { x, y }; }
  }
  state.exit = farthest;
  const spots = farCells(state.rng, state.maze, state.player, spec.guards + state.keysTotal + 2, 7)
    .filter((c) => !(c.x === state.exit.x && c.y === state.exit.y));
  state.keys = spots.slice(0, state.keysTotal).map((c) => ({ x: c.x, y: c.y, taken: false }));
  state.guards = spots.slice(state.keysTotal, state.keysTotal + spec.guards)
    .map((c) => ({ x: c.x, y: c.y, px: c.x, py: c.y, stun: 0, home: { x: c.x, y: c.y } }));
  state.keysHeld = 0;
  state.timeLeft = spec.time;
  state.shiftEvery = spec.shiftEvery;
  state.shiftIn = spec.shiftEvery;
  state.warned = false;
  state.explored = new Set();
  state.trail = [{ x: state.player.x, y: state.player.y }];
  state.flashEdges = [];
  state.invuln = 0;
  moveAnim = null;
  guardClock = 0;
  revealAround(state.player.x, state.player.y, 2);
  announce(`Level ${level}. Walls shift every ${spec.shiftEvery} seconds. Find ${state.keysTotal} sun keys.`);
}

function startRun() {
  state.rng = makeRng(seed);
  state.score = 0; state.moves = 0; state.hearts = 3; state.flares = 3;
  startLevel(1);
  state.mode = 'play';
  showBanner('GRAB 3 SUN KEYS!');
  sfx.click();
}

function showBanner(message, ms = 1800) {
  state.banner = message;
  state.bannerUntil = performance.now() + ms;
}

function tryMove(dir) {
  if (state.mode !== 'play' || moveAnim) return false;
  const p = state.player;
  p.face = dir;
  const cell = state.maze.cells[cellIndex(state.maze, p.x, p.y)];
  if (cell.walls[dir]) { sfx.bump(); return false; }
  const nx = p.x + DIRS[dir].dx, ny = p.y + DIRS[dir].dy;
  moveAnim = { fromX: p.x, fromY: p.y, toX: nx, toY: ny, t: 0 };
  p.x = nx; p.y = ny;
  state.moves++;
  sfx.step();
  return true;
}

function onArrive() {
  const p = state.player;
  revealAround(p.x, p.y, 1);
  state.trail.push({ x: p.x, y: p.y });
  if (state.trail.length > 90) state.trail.shift();
  for (const key of state.keys) {
    if (!key.taken && key.x === p.x && key.y === p.y) {
      key.taken = true;
      state.keysHeld++;
      state.score += 250;
      sfx.key();
      showBanner(state.keysHeld >= state.keysTotal ? 'GATE OPEN — RUN!' : `SUN KEY ${state.keysHeld}/${state.keysTotal}`);
      announce(`Sun key ${state.keysHeld} of ${state.keysTotal}.`);
    }
  }
  if (p.x === state.exit.x && p.y === state.exit.y) {
    if (state.keysHeld >= state.keysTotal) clearLevel();
    else showBanner(`LOCKED — ${state.keysTotal - state.keysHeld} KEY(S) LEFT`);
  }
  checkGuardTouch();
}

function clearLevel() {
  const bonus = Math.ceil(state.timeLeft) * 10 + 1000;
  state.score += bonus;
  sfx.gate();
  if (state.level >= 5 && !state.endless) {
    state.mode = 'victory';
    announce(`Victory. Final score ${state.score}.`);
  } else {
    state.mode = 'clear';
    announce(`Level ${state.level} clear. Score ${state.score}.`);
  }
}

function gameOver(reason) {
  state.mode = 'over';
  state.overReason = reason;
  sfx.lose();
  announce(`Game over. ${reason} Score ${state.score}.`);
}

function checkGuardTouch() {
  if (state.mode !== 'play' || state.invuln > 0) return;
  const p = state.player;
  const hit = state.guards.some((g) => g.stun <= 0 && g.x === p.x && g.y === p.y);
  if (!hit) return;
  state.hearts--;
  state.timeLeft = Math.max(0, state.timeLeft - 10);
  sfx.caught();
  if (state.hearts <= 0) { gameOver('The horned guards caught you for the last time.'); return; }
  showBanner(`CAUGHT! −1 HEART, −10s`);
  p.x = 0; p.y = state.maze.rows - 1; p.px = p.x; p.py = p.y;
  moveAnim = null;
  state.invuln = 2.5;
  revealAround(p.x, p.y, 2);
}

function useFlare() {
  if (state.mode !== 'play' || state.flares <= 0) return;
  state.flares--;
  for (const g of state.guards) g.stun = 3.5;
  revealAround(state.player.x, state.player.y, 5);
  sfx.flare();
  showBanner('FLARE! GUARDS STUNNED');
}

function doShift(now) {
  const spec = levelSpec(state.level);
  const mustReach = [state.exit, ...state.keys.filter((k) => !k.taken)];
  const changed = shiftWalls(state.rng, state.maze, state.player, mustReach, spec.swaps);
  state.flashEdges = changed.map((e) => ({ ...e, until: now + 1600 }));
  state.shiftIn = state.shiftEvery;
  state.warned = false;
  sfx.shift();
  showBanner('THE WALLS SHIFTED!', 1300);
  announce('The walls shifted. Red edges slammed shut, green edges opened.');
}

function stepGuards() {
  const p = state.player;
  const dist = distancesFrom(state.maze, p.x, p.y);
  for (const g of state.guards) {
    if (g.stun > 0) continue;
    const d = dist[cellIndex(state.maze, g.x, g.y)];
    let next = null;
    if (d !== -1 && d <= 9) next = nextStepToward(state.maze, g.x, g.y, p.x, p.y);
    if (!next) {
      const options = [];
      const cell = state.maze.cells[cellIndex(state.maze, g.x, g.y)];
      for (let dir = 0; dir < 4; dir++) {
        if (!cell.walls[dir]) options.push({ x: g.x + DIRS[dir].dx, y: g.y + DIRS[dir].dy });
      }
      if (options.length) next = options[Math.floor(state.rng() * options.length)];
    }
    if (next) { g.x = next.x; g.y = next.y; }
  }
  checkGuardTouch();
}

function update(dt, now) {
  if (state.banner && now > state.bannerUntil) state.banner = '';
  // Smooth guard glide toward their cells, in every mode.
  for (const g of state.guards) {
    g.px += (g.x - g.px) * Math.min(1, dt * 7);
    g.py += (g.y - g.py) * Math.min(1, dt * 7);
    if (g.stun > 0) g.stun -= dt;
  }
  if (state.mode !== 'play') return;
  if (state.invuln > 0) state.invuln -= dt;
  state.timeLeft -= dt;
  if (state.timeLeft <= 0) { state.timeLeft = 0; gameOver('Time died and the maze sealed shut.'); return; }
  state.shiftIn -= dt;
  if (state.shiftIn <= 3 && !state.warned) { state.warned = true; sfx.warn(); }
  if (state.shiftIn <= 0) doShift(now);

  if (moveAnim) {
    moveAnim.t += dt / 0.11;
    const t = Math.min(1, moveAnim.t);
    state.player.px = moveAnim.fromX + (moveAnim.toX - moveAnim.fromX) * t;
    state.player.py = moveAnim.fromY + (moveAnim.toY - moveAnim.fromY) * t;
    if (t >= 1) { moveAnim = null; onArrive(); }
  } else {
    state.player.px = state.player.x;
    state.player.py = state.player.y;
    if (heldDir !== null) tryMove(heldDir);
  }
  guardClock += dt;
  const guardPeriod = Math.max(0.34, 0.62 - state.level * 0.045);
  if (guardClock >= guardPeriod) { guardClock = 0; stepGuards(); }
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  update(dt, now);
  draw(ctx, state, now);
  requestAnimationFrame(frame);
}

// ---- input: keyboard, mouse and touch all steer the same runner ----
const KEY_DIRS = {
  ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1,
  ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3,
};

function primaryAction() {
  if (state.mode === 'menu' || state.mode === 'over') startRun();
  else if (state.mode === 'clear') { state.hearts = Math.min(3, state.hearts + 1); state.flares = Math.min(3, state.flares + 1); startLevel(state.level + 1); state.mode = 'play'; showBanner(`LEVEL ${state.level} — FASTER WALLS`); sfx.click(); }
  else if (state.mode === 'victory') { state.endless = true; startLevel(state.level + 1); state.mode = 'play'; showBanner('ENDLESS — WALLS KEEP SHIFTING'); sfx.click(); }
  else if (state.mode === 'pause') state.mode = 'play';
}

window.addEventListener('keydown', (event) => {
  if (event.code in KEY_DIRS) {
    event.preventDefault();
    heldDir = KEY_DIRS[event.code];
    if (state.mode === 'play') tryMove(heldDir);
  } else if (event.code === 'Space') { event.preventDefault(); useFlare(); }
  else if (event.code === 'Enter') primaryAction();
  else if (event.code === 'KeyM') { setMuted(!isMuted()); showBanner(isMuted() ? 'SOUND OFF' : 'SOUND ON', 900); }
  else if (event.code === 'KeyP' || event.code === 'Escape') {
    if (state.mode === 'play') state.mode = 'pause';
    else if (state.mode === 'pause') state.mode = 'play';
  }
});
window.addEventListener('keyup', (event) => {
  if (event.code in KEY_DIRS && heldDir === KEY_DIRS[event.code]) heldDir = null;
});

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW.w,
    y: ((event.clientY - rect.top) / rect.height) * VIEW.h,
  };
}

canvas.addEventListener('pointerdown', (event) => {
  const pt = canvasPoint(event);
  if (state.mode !== 'play') {
    if (pt.x >= BUTTON.x && pt.x <= BUTTON.x + BUTTON.w && pt.y >= BUTTON.y && pt.y <= BUTTON.y + BUTTON.h) primaryAction();
    else if (state.mode === 'pause') state.mode = 'play';
    return;
  }
  // Click/tap a side of the runner (or anywhere in that direction) to move.
  const g = boardGeometry(state.maze);
  const cx = g.ox + (state.player.px + 0.5) * g.cell;
  const cy = g.oy + (state.player.py + 0.5) * g.cell;
  const dx = pt.x - cx, dy = pt.y - cy;
  if (Math.hypot(dx, dy) < g.cell * 0.6) { useFlare(); return; }
  const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
  heldDir = dir;
  tryMove(dir);
});
canvas.addEventListener('pointerup', () => { heldDir = null; });

// ---- deterministic screenshot poses (?shot=...&seed=...), real game state ----
function poseForShot(kind) {
  startRun();
  if (kind === 'start') { state.mode = 'menu'; state.banner = ''; return; }
  // Walk a real route part-way so trail, explored map and counters are honest:
  // reach the first sun key, then head for the second.
  const walkToward = (target, steps) => {
    for (let i = 0; i < steps; i++) {
      const next = nextStepToward(state.maze, state.player.x, state.player.y, target.x, target.y);
      if (!next) break;
      state.player.face = next.d;
      state.player.x = next.x; state.player.y = next.y;
      state.player.px = next.x; state.player.py = next.y;
      state.moves++;
      onArrive();
      if (state.player.x === target.x && state.player.y === target.y) break;
    }
  };
  const dist = distancesFrom(state.maze, state.player.x, state.player.y);
  const byDistance = [...state.keys].sort((a, b) =>
    dist[cellIndex(state.maze, a.x, a.y)] - dist[cellIndex(state.maze, b.x, b.y)]);
  walkToward(byDistance[0], 70);
  if (byDistance[1]) walkToward(byDistance[1], 7);
  state.timeLeft = 58;
  state.shiftIn = kind === 'shift' ? 2.4 : 4.2;
  if (kind === 'shift') {
    doShift(performance.now());
    state.shiftIn = 2.4;
    showBanner('RED = SEALED · GREEN = OPEN', 60000);
  } else if (state.keysHeld >= state.keysTotal) {
    showBanner('GATE OPEN — RUN!', 60000);
  } else {
    showBanner(`SUN KEY ${state.keysHeld}/3 — GATE STILL LOCKED`, 60000);
  }
  if (kind === 'end') {
    state.level = 5; state.score = 6850; state.moves = 214;
    state.keysHeld = 3; state.keys.forEach((k) => { k.taken = true; });
    state.mode = 'victory'; state.banner = '';
  }
}

startLevel(1);
state.mode = 'menu';
if (shot) poseForShot(shot);

// Headless-test handle: the same state and actions a player drives.
window.__shiftwall = { state, startRun, startLevel, tryMove, useFlare, primaryAction, doShift, onArrive };
requestAnimationFrame(frame);
