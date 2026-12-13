// Rendering: one 1280x720 canvas, big shapes and high contrast so the maze,
// the gold gate, the guards and the shift countdown read in three seconds.
import { cellIndex } from './maze.js';

export const VIEW = { w: 1280, h: 720 };
export const BOARD = { x: 28, y: 118, w: 792, h: 574 };
export const PANEL = { x: 844, y: 118, w: 408, h: 574 };
export const BUTTON = { x: 440, y: 520, w: 400, h: 72 };

const INK = '#f4ecd8';
const GOLD = '#ffc93c';
const CYAN = '#39e6ff';
const MAGENTA = '#ff4d8d';
const TEAL = '#123a4d';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 800) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px "Segoe UI", Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

export function boardGeometry(maze) {
  const cell = Math.min(BOARD.w / maze.cols, BOARD.h / maze.rows);
  return {
    cell,
    ox: BOARD.x + (BOARD.w - cell * maze.cols) / 2,
    oy: BOARD.y + (BOARD.h - cell * maze.rows) / 2,
  };
}

function drawHeader(ctx, s) {
  text(ctx, 'SHIFTWALL', 28, 40, 46, INK);
  text(ctx, 'the maze rewires itself — grab the sun keys, reach the gold gate', 306, 42, 19, '#9fd8e8', 'left', 600);
  // The shift countdown: a fat bar that turns red and pulses before a shift.
  const frac = Math.max(0, Math.min(1, s.shiftIn / s.shiftEvery));
  const danger = s.shiftIn <= 3 && s.mode === 'play';
  roundRect(ctx, 28, 72, 792, 30, 15);
  ctx.fillStyle = '#1b2450'; ctx.fill();
  roundRect(ctx, 28, 72, Math.max(30, 792 * frac), 30, 15);
  ctx.fillStyle = danger ? '#ff4757' : '#ff9f1a'; ctx.fill();
  const label = s.mode === 'play'
    ? (danger ? `WALLS SHIFT IN ${Math.ceil(s.shiftIn)}!` : `walls shift in ${Math.ceil(s.shiftIn)}s`)
    : `walls shift every ${s.shiftEvery}s`;
  text(ctx, label, 424, 88, 20, danger ? '#fff' : INK, 'center', 900);
  text(ctx, `LEVEL ${s.level}`, 1252, 40, 30, GOLD, 'right', 900);
  text(ctx, s.mode === 'play' ? 'find the gate before the walls seal you in' : 'a maze that will not sit still', 1252, 76, 17, '#9fd8e8', 'right', 600);
}

function drawMaze(ctx, s, now) {
  const { maze } = s;
  const g = boardGeometry(maze);
  roundRect(ctx, BOARD.x - 8, BOARD.y - 8, BOARD.w + 16, BOARD.h + 16, 18);
  ctx.fillStyle = '#0d1533'; ctx.fill();
  ctx.strokeStyle = '#2c3a7d'; ctx.lineWidth = 3; ctx.stroke();

  // Corridors: explored ground glows teal, the rest stays dim but visible.
  for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
    const explored = s.explored.has(cellIndex(maze, x, y));
    ctx.fillStyle = explored ? '#175d73' : TEAL;
    ctx.fillRect(g.ox + x * g.cell, g.oy + y * g.cell, g.cell + 0.5, g.cell + 0.5);
  }
  // The fading chalk trail of where you have actually walked.
  s.trail.forEach((p, i) => {
    ctx.fillStyle = `rgba(57,230,255,${0.10 + 0.5 * (i / Math.max(1, s.trail.length))})`;
    ctx.beginPath();
    ctx.arc(g.ox + (p.x + 0.5) * g.cell, g.oy + (p.y + 0.5) * g.cell, g.cell * 0.13, 0, Math.PI * 2);
    ctx.fill();
  });

  for (const key of s.keys) if (!key.taken) drawSunKey(ctx, g, key, now);

  // Walls: thick cream strokes, drawn once per edge.
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(4, g.cell * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
    const walls = maze.cells[cellIndex(maze, x, y)].walls;
    const px = g.ox + x * g.cell, py = g.oy + y * g.cell;
    if (walls[0]) { ctx.moveTo(px, py); ctx.lineTo(px + g.cell, py); }
    if (walls[3]) { ctx.moveTo(px, py); ctx.lineTo(px, py + g.cell); }
    if (y === maze.rows - 1 && walls[2]) { ctx.moveTo(px, py + g.cell); ctx.lineTo(px + g.cell, py + g.cell); }
    if (x === maze.cols - 1 && walls[1]) { ctx.moveTo(px + g.cell, py); ctx.lineTo(px + g.cell, py + g.cell); }
  }
  ctx.stroke();

  // Freshly shifted edges flash: red where a wall slammed shut, green where
  // a new passage opened.
  for (const e of s.flashEdges) {
    if (now > e.until) continue;
    const alpha = Math.max(0, (e.until - now) / 1600);
    ctx.strokeStyle = e.nowClosed ? `rgba(255,71,87,${alpha})` : `rgba(46,255,150,${alpha})`;
    ctx.lineWidth = Math.max(6, g.cell * 0.3);
    ctx.beginPath();
    if (e.d === 1) {
      ctx.moveTo(g.ox + (e.x + 1) * g.cell, g.oy + e.y * g.cell);
      ctx.lineTo(g.ox + (e.x + 1) * g.cell, g.oy + (e.y + 1) * g.cell);
    } else {
      ctx.moveTo(g.ox + e.x * g.cell, g.oy + (e.y + 1) * g.cell);
      ctx.lineTo(g.ox + (e.x + 1) * g.cell, g.oy + (e.y + 1) * g.cell);
    }
    ctx.stroke();
  }

  drawGate(ctx, s, g, now);
  for (const guard of s.guards) drawGuard(ctx, g, guard, now);
  drawPlayer(ctx, s, g, now);
}

function drawGate(ctx, s, g, now) {
  const cx = g.ox + (s.exit.x + 0.5) * g.cell;
  const cy = g.oy + (s.exit.y + 0.5) * g.cell;
  const r = g.cell * 0.46;
  const unlocked = s.keysHeld >= s.keysTotal;
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, r * 2.4);
  glow.addColorStop(0, unlocked ? 'rgba(255,201,60,0.75)' : 'rgba(255,201,60,0.28)');
  glow.addColorStop(1, 'rgba(255,201,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, r * 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = unlocked ? GOLD : '#8a6d1f';
  roundRect(ctx, cx - r * 0.72, cy - r, r * 1.44, r * 2, r * 0.7); ctx.fill();
  ctx.fillStyle = '#14102e';
  roundRect(ctx, cx - r * 0.44, cy - r * 0.72, r * 0.88, r * 1.72, r * 0.44); ctx.fill();
  const labelY = s.exit.y === 0 ? cy + r * 1.45 : cy - r * 1.28;
  const labelX = Math.max(BOARD.x + 52, Math.min(BOARD.x + BOARD.w - 52, cx));
  text(ctx, unlocked ? 'EXIT' : 'LOCKED', labelX, labelY, Math.max(13, g.cell * 0.4), GOLD, 'center', 900);
  if (unlocked) {
    ctx.strokeStyle = `rgba(255,255,255,${0.5 + 0.4 * Math.sin(now / 160)})`;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, r * 1.25, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawSunKey(ctx, g, key, now) {
  const cx = g.ox + (key.x + 0.5) * g.cell;
  const cy = g.oy + (key.y + 0.5) * g.cell + Math.sin(now / 280 + key.x) * 2;
  const r = g.cell * 0.3;
  ctx.strokeStyle = GOLD; ctx.lineWidth = Math.max(3, g.cell * 0.09); ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + now / 900;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.85, cy + Math.sin(a) * r * 0.85);
    ctx.lineTo(cx + Math.cos(a) * r * 1.3, cy + Math.sin(a) * r * 1.3);
    ctx.stroke();
  }
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7a5200';
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2); ctx.fill();
}

function drawGuard(ctx, g, guard, now) {
  const cx = g.ox + (guard.px + 0.5) * g.cell;
  const cy = g.oy + (guard.py + 0.5) * g.cell;
  const r = g.cell * 0.38;
  ctx.fillStyle = guard.stun > 0 ? '#7d5ba6' : MAGENTA;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  // Horns and angry eyes: a guard must read as danger at thumbnail size.
  ctx.fillStyle = guard.stun > 0 ? '#7d5ba6' : MAGENTA;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * r * 0.55, cy - r * 0.7);
    ctx.lineTo(cx + side * r * 1.05, cy - r * 1.35);
    ctx.lineTo(cx + side * r * 0.1, cy - r * 0.95);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#fff';
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.arc(cx + side * r * 0.36, cy - r * 0.12, r * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#14102e';
    ctx.beginPath(); ctx.arc(cx + side * r * 0.36, cy - r * 0.08, r * 0.1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
  }
  ctx.strokeStyle = '#14102e'; ctx.lineWidth = Math.max(2, r * 0.14);
  ctx.beginPath();
  if (guard.stun > 0) { ctx.arc(cx, cy + r * 0.42, r * 0.2, 0, Math.PI * 2); }
  else { ctx.moveTo(cx - r * 0.4, cy + r * 0.48); ctx.lineTo(cx + r * 0.4, cy + r * 0.48); }
  ctx.stroke();
  if (guard.stun > 0) text(ctx, '✦ ✦', cx, cy - r * 1.55, Math.max(13, r * 0.7), '#cdb4ff', 'center', 900);
}

function drawPlayer(ctx, s, g, now) {
  const p = s.player;
  const cx = g.ox + (p.px + 0.5) * g.cell;
  const cy = g.oy + (p.py + 0.5) * g.cell;
  const r = g.cell * 0.36;
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, g.cell * 2.6);
  glow.addColorStop(0, 'rgba(57,230,255,0.4)');
  glow.addColorStop(1, 'rgba(57,230,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(cx, cy, g.cell * 2.6, 0, Math.PI * 2); ctx.fill();
  if (s.invuln > 0 && Math.floor(now / 120) % 2 === 0) ctx.globalAlpha = 0.45;
  ctx.fillStyle = CYAN;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0b3b4d';
  const ex = [0, 1, 0, -1][p.face] * r * 0.28;
  const ey = [-1, 0, 1, 0][p.face] * r * 0.28;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + ex + (p.face % 2 === 0 ? side * r * 0.34 : 0), cy + ey + (p.face % 2 === 1 ? side * r * 0.34 : 0), r * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }
  // The lantern, held toward the facing direction.
  const lx = cx + [0, 1, 0, -1][p.face] * r * 1.25;
  const ly = cy + [-1, 0, 1, 0][p.face] * r * 1.25;
  ctx.fillStyle = GOLD;
  ctx.beginPath(); ctx.arc(lx, ly, r * 0.34, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#7a5200'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(lx, ly, r * 0.34, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawPanel(ctx, s) {
  roundRect(ctx, PANEL.x, PANEL.y - 8, PANEL.w, PANEL.h + 16, 18);
  ctx.fillStyle = '#101a42'; ctx.fill();
  ctx.strokeStyle = '#2c3a7d'; ctx.lineWidth = 3; ctx.stroke();
  const x = PANEL.x + 26;
  const timeColor = s.timeLeft <= 10 && s.mode === 'play' ? '#ff4757' : INK;
  text(ctx, 'TIME', x, PANEL.y + 30, 19, '#9fd8e8');
  text(ctx, `${Math.max(0, Math.ceil(s.timeLeft))}s`, PANEL.x + PANEL.w - 26, PANEL.y + 34, 44, timeColor, 'right', 900);
  text(ctx, 'SCORE', x, PANEL.y + 82, 19, '#9fd8e8');
  text(ctx, String(s.score), PANEL.x + PANEL.w - 26, PANEL.y + 84, 34, GOLD, 'right', 900);
  text(ctx, 'MOVES', x, PANEL.y + 126, 19, '#9fd8e8');
  text(ctx, String(s.moves), PANEL.x + PANEL.w - 26, PANEL.y + 128, 30, INK, 'right', 900);

  // Sun keys, hearts and flares as big countable icons.
  text(ctx, 'SUN KEYS', x, PANEL.y + 172, 19, '#9fd8e8');
  for (let i = 0; i < s.keysTotal; i++) {
    const cx = x + 190 + i * 52, cy = PANEL.y + 172;
    ctx.fillStyle = i < s.keysHeld ? GOLD : '#39406e';
    ctx.beginPath(); ctx.arc(cx, cy, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = i < s.keysHeld ? '#7a5200' : '#141b3d';
    ctx.beginPath(); ctx.arc(cx, cy, 7, 0, Math.PI * 2); ctx.fill();
  }
  text(ctx, 'HEARTS', x, PANEL.y + 218, 19, '#9fd8e8');
  text(ctx, '♥'.repeat(Math.max(0, s.hearts)) + '♡'.repeat(Math.max(0, 3 - s.hearts)), x + 190, PANEL.y + 220, 34, MAGENTA);
  text(ctx, 'FLARES  [SPACE]', x, PANEL.y + 262, 19, '#9fd8e8');
  text(ctx, '✦'.repeat(Math.max(0, s.flares)) || '—', x + 220, PANEL.y + 264, 30, CYAN);

  drawMinimap(ctx, s);

  text(ctx, 'Arrows / WASD / click a side to move', x, PANEL.y + 540, 17, '#cfe8f2', 'left', 600);
  text(ctx, 'SPACE flare · M mute · P pause', x, PANEL.y + 566, 17, '#cfe8f2', 'left', 600);
}

// The map that fills as you go: only explored corridors are drawn, the gold
// gate is always marked, and your dot moves through what you have earned.
function drawMinimap(ctx, s) {
  const mx = PANEL.x + 26, my = PANEL.y + 306, mw = PANEL.w - 52, mh = 196;
  text(ctx, 'MAP — fills as you go', mx, my - 14, 19, '#9fd8e8');
  roundRect(ctx, mx, my, mw, mh, 12);
  ctx.fillStyle = '#0a1130'; ctx.fill();
  ctx.strokeStyle = '#2c3a7d'; ctx.lineWidth = 2; ctx.stroke();
  const cell = Math.min(mw / s.maze.cols, mh / s.maze.rows);
  const ox = mx + (mw - cell * s.maze.cols) / 2;
  const oy = my + (mh - cell * s.maze.rows) / 2;
  for (let y = 0; y < s.maze.rows; y++) for (let x = 0; x < s.maze.cols; x++) {
    if (!s.explored.has(cellIndex(s.maze, x, y))) continue;
    ctx.fillStyle = '#1d7d99';
    ctx.fillRect(ox + x * cell, oy + y * cell, cell + 0.5, cell + 0.5);
  }
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.arc(ox + (s.exit.x + 0.5) * cell, oy + (s.exit.y + 0.5) * cell, Math.max(5, cell * 0.42), 0, Math.PI * 2);
  ctx.fill();
  for (const key of s.keys) {
    if (key.taken || !s.explored.has(cellIndex(s.maze, key.x, key.y))) continue;
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath(); ctx.arc(ox + (key.x + 0.5) * cell, oy + (key.y + 0.5) * cell, Math.max(3.5, cell * 0.3), 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = CYAN;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ox + (s.player.px + 0.5) * cell, oy + (s.player.py + 0.5) * cell, Math.max(5, cell * 0.44), 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
  const pct = Math.round((s.explored.size / (s.maze.cols * s.maze.rows)) * 100);
  text(ctx, `${pct}% mapped`, mx + mw, my - 14, 19, GOLD, 'right', 900);
}

function drawOverlay(ctx, s) {
  if (s.mode === 'play' || s.mode === 'pause') {
    if (s.banner) {
      roundRect(ctx, 180, 132, 560, 64, 16);
      ctx.fillStyle = 'rgba(20,16,46,0.92)'; ctx.fill();
      ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.stroke();
      text(ctx, s.banner, 460, 165, 30, GOLD, 'center', 900);
    }
    if (s.mode === 'pause') {
      ctx.fillStyle = 'rgba(7,11,29,0.72)';
      ctx.fillRect(0, 0, VIEW.w, VIEW.h);
      text(ctx, 'PAUSED', 640, 330, 64, INK, 'center', 900);
      text(ctx, 'press P or click to keep running', 640, 392, 24, '#9fd8e8', 'center', 600);
    }
    return;
  }
  ctx.fillStyle = 'rgba(7,11,29,0.78)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const lines = {
    menu: ['SHIFTWALL', 'Every 12 seconds the maze rewires its walls.', 'Grab 3 sun keys, dodge the horned guards,', 'and slip through the gold gate before time dies.', 'START RUN'],
    clear: [`LEVEL ${s.level} CLEAR!`, `Time bonus banked. The walls shift faster now.`, `Score ${s.score} · Moves ${s.moves}`, '', `ENTER LEVEL ${s.level + 1}`],
    over: ['THE WALLS WON', s.overReason || 'The maze sealed you in.', `Reached level ${s.level} · Score ${s.score} · Moves ${s.moves}`, '', 'RUN IT AGAIN'],
    victory: ['YOU OUTRAN THE WALLS!', 'Five mazes rewired around you — none kept you.', `Final score ${s.score} · Moves ${s.moves}`, 'Endless levels keep shifting faster.', 'KEEP GOING — ENDLESS'],
  }[s.mode];
  if (!lines) return;
  text(ctx, lines[0], 640, 210, 68, s.mode === 'over' ? '#ff4757' : GOLD, 'center', 900);
  text(ctx, lines[1], 640, 292, 27, INK, 'center', 700);
  text(ctx, lines[2], 640, 338, 25, '#cfe8f2', 'center', 600);
  text(ctx, lines[3], 640, 382, 25, '#cfe8f2', 'center', 600);
  roundRect(ctx, BUTTON.x, BUTTON.y, BUTTON.w, BUTTON.h, 18);
  ctx.fillStyle = GOLD; ctx.fill();
  text(ctx, lines[4], 640, BUTTON.y + 37, 27, '#14102e', 'center', 900);
  text(ctx, 'Arrows / WASD / click · SPACE flare · guards cost a heart and 10 seconds', 640, 640, 20, '#9fd8e8', 'center', 600);
}

export function draw(ctx, s, now) {
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  bg.addColorStop(0, '#0b1233');
  bg.addColorStop(1, '#070b1d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  drawHeader(ctx, s);
  drawMaze(ctx, s, now);
  drawPanel(ctx, s);
  drawOverlay(ctx, s);
}
