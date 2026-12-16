import { CAT_COLORS, type Cat, type Game, canSee, isDizzy, moverPos } from './game';
import { hasWall, idx } from './maze';

const COLORS = {
  bg: '#1b1626',
  floor: '#2a2238',
  wall: '#e9dcc4',
  exit: '#5fd38d',
  cheese: '#ffd54a',
  catnip: '#7bd389',
  mouse: '#c9c4cf',
  mouseEar: '#f3a6b8',
  fog: '#120e1a',
};

export interface Layout { cell: number; ox: number; oy: number }

/**
 * The maze is always simulated in portrait. On a landscape screen it is drawn
 * flipped across its diagonal (x<->y) so it fills the screen; the maze, cats
 * and daily seeds are identical either way.
 */
export function shouldTranspose(w: number, h: number) {
  return w > h * 1.1;
}

export function computeLayout(g: Game, w: number, h: number, transposed: boolean): Layout {
  const pad = 8;
  const dc = transposed ? g.maze.rows : g.maze.cols;
  const dr = transposed ? g.maze.cols : g.maze.rows;
  const cell = Math.floor(Math.min((w - pad * 2) / dc, (h - pad * 2) / dr));
  return {
    cell,
    ox: Math.floor((w - cell * dc) / 2),
    oy: Math.floor((h - cell * dr) / 2),
  };
}

export function render(g: Game, ctx: CanvasRenderingContext2D, w: number, h: number, transposed: boolean) {
  const { cell, ox, oy } = computeLayout(g, w, h, transposed);
  const { cols, rows } = g.maze;
  // Screen position of a logical cell's centre.
  const sx = (x: number, y: number) => ((transposed ? y : x) + 0.5) * cell;
  const sy = (x: number, y: number) => ((transposed ? x : y) + 0.5) * cell;
  // Board layers draw in logical coordinates under a diagonal flip.
  const board = (draw: () => void) => {
    ctx.save();
    if (transposed) ctx.transform(0, 1, 1, 0, 0, 0);
    draw();
    ctx.restore();
  };
  const time = performance.now() / 1000;

  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(ox, oy);

  const classic = g.settings.fog === 'classic';
  board(() => {
    ctx.fillStyle = COLORS.floor;
    ctx.fillRect(0, 0, cols * cell, rows * cell);
    if (classic) {
      // Classic fog: unexplored spaces are dark.
      ctx.fillStyle = COLORS.fog;
      for (let i = 0; i < g.seen.length; i++) {
        if (g.seen[i]) continue;
        const x = i % cols;
        const y = (i - x) / cols;
        ctx.fillRect(x * cell - 0.5, y * cell - 0.5, cell + 1, cell + 1);
      }
    }
    ctx.fillStyle = COLORS.exit;
    ctx.globalAlpha = 0.35 + 0.25 * Math.sin(time * 4);
    ctx.fillRect(g.exit.x * cell, g.exit.y * cell, cell, cell);
  });
  ctx.globalAlpha = 1;
  drawFlag(ctx, sx(g.exit.x, g.exit.y), sy(g.exit.x, g.exit.y), cell);

  // Pickups
  for (const c of g.cheese) {
    const x = c % cols;
    const y = (c - x) / cols;
    if (!canSee(g, 'cheese', x, y)) continue;
    drawCheese(ctx, sx(x, y), sy(x, y), cell);
  }
  if (g.catnip !== null) {
    const x = g.catnip % cols;
    const y = (g.catnip - x) / cols;
    if (canSee(g, 'catnip', x, y)) drawCatnip(ctx, sx(x, y), sy(x, y), cell, time);
  }

  board(() => {
  // Walls
  ctx.strokeStyle = COLORS.wall;
  ctx.lineWidth = Math.max(2, cell * 0.12);
  ctx.lineCap = 'round';
  // Classic fog shows only walls touching explored spaces (and the outer edge).
  const explored = (x: number, y: number) => !classic || !!g.seen[idx(g.maze, x, y)];
  const shown = (x: number, y: number, d: number) =>
    explored(x, y) || (d === 0 ? y === 0 || explored(x, y - 1) : d === 3 ? x === 0 || explored(x - 1, y) : true);
  ctx.beginPath();
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const px = x * cell;
      const py = y * cell;
      if (hasWall(g.maze, x, y, 0) && shown(x, y, 0)) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (hasWall(g.maze, x, y, 3) && shown(x, y, 3)) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (x === cols - 1 && hasWall(g.maze, x, y, 1)) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
      if (y === rows - 1 && hasWall(g.maze, x, y, 2)) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
    }
  }
  ctx.stroke();

  // Mouse holes: gaps in walls only the mouse fits through.
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const bits = g.mouseHoles[idx(g.maze, x, y)];
      if (bits & 2 && (explored(x, y) || explored(x + 1, y))) drawMouseHole(ctx, x, y, 1, cell);
      if (bits & 4 && (explored(x, y) || explored(x, y + 1))) drawMouseHole(ctx, x, y, 2, cell);
    }
  }

  // Fog of war
  if (g.settings.fog === 'spotlight') {
    const mp = moverPos(g.mouse);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (x === g.exit.x && y === g.exit.y) continue;
        const d = Math.hypot(x - mp.x, y - mp.y);
        let a: number;
        if (d <= 1.8) a = 0;
        else if (d <= 2.6) a = (d - 1.8) / 0.8 * 0.55;
        else a = g.seen[idx(g.maze, x, y)] ? 0.6 : 1;
        if (a > 0) {
          ctx.fillStyle = COLORS.fog;
          ctx.globalAlpha = a;
          ctx.fillRect(x * cell - 1, y * cell - 1, cell + 2, cell + 2);
        }
      }
    }
    ctx.globalAlpha = 1;
  }
  });

  // Characters
  const dizzy = isDizzy(g);
  for (const cat of g.cats) {
    const p = moverPos(cat);
    if (!canSee(g, 'cat', p.x, p.y)) continue;
    drawCat(ctx, cat, sx(p.x, p.y), sy(p.x, p.y), cell, dizzy, time);
  }
  const mp = moverPos(g.mouse);
  const caughtBlink = g.phase === 'caught' && Math.floor(g.phaseTime * 8) % 2 === 0;
  if (!caughtBlink) drawMouse(ctx, g, sx(mp.x, mp.y), sy(mp.x, mp.y), cell, transposed);

  ctx.restore();

  // Banner text
  const banner =
    g.phase === 'ready' ? (g.levelTime === 0 ? `Level ${g.level}` : 'Ready…') :
    g.phase === 'caught' ? 'Caught!' :
    g.phase === 'levelClear' || (g.phase === 'finished' && g.phaseTime < 0.9) ? 'Escaped!' : null;
  if (banner) {
    ctx.font = `700 ${Math.round(Math.min(w, h) * 0.09)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.strokeText(banner, w / 2, h / 2);
    ctx.fillStyle = '#fff';
    ctx.fillText(banner, w / 2, h / 2);
  }
}

/** A mouse hole in the wall between a cell and its east (d=1) or south (d=2) neighbour. */
function drawMouseHole(ctx: CanvasRenderingContext2D, x: number, y: number, d: 1 | 2, s: number) {
  // Logical coordinates (the board layer flips them on wide screens).
  const cx = d === 1 ? (x + 1) * s : (x + 0.5) * s;
  const cy = d === 1 ? (y + 0.5) * s : (y + 1) * s;
  const along = s * 0.24; // half-length along the wall
  const across = s * 0.13;
  const [rx, ry] = d === 1 ? [across, along] : [along, across];
  ctx.fillStyle = '#8a6a4a';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx + s * 0.05, ry + s * 0.05, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0d0a12';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawFlag(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = Math.max(1.5, s * 0.06);
  ctx.beginPath();
  ctx.moveTo(x - s * 0.15, y + s * 0.3);
  ctx.lineTo(x - s * 0.15, y - s * 0.3);
  ctx.stroke();
  ctx.fillStyle = COLORS.exit;
  ctx.beginPath();
  ctx.moveTo(x - s * 0.15, y - s * 0.3);
  ctx.lineTo(x + s * 0.25, y - s * 0.17);
  ctx.lineTo(x - s * 0.15, y - s * 0.04);
  ctx.closePath();
  ctx.fill();
}

function drawCheese(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const r = s * 0.2;
  ctx.fillStyle = COLORS.cheese;
  ctx.beginPath();
  ctx.moveTo(x - r, y + r * 0.7);
  ctx.lineTo(x + r, y + r * 0.7);
  ctx.lineTo(x + r, y - r * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d9a91f';
  ctx.beginPath();
  ctx.arc(x + r * 0.45, y + r * 0.3, r * 0.15, 0, Math.PI * 2);
  ctx.fill();
}

function drawCatnip(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, t: number) {
  const r = s * 0.28 * (1 + 0.08 * Math.sin(t * 5));
  ctx.fillStyle = COLORS.catnip;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + t;
    ctx.beginPath();
    ctx.ellipse(x + Math.cos(a) * r * 0.45, y + Math.sin(a) * r * 0.45, r * 0.45, r * 0.22, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#3c8d52';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.18, 0, Math.PI * 2);
  ctx.fill();
}

const FACING = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];

function drawMouse(ctx: CanvasRenderingContext2D, g: Game, x: number, y: number, s: number, transposed: boolean) {
  const m = g.mouse;
  const d = m.dir ?? 2;
  const angle = FACING[transposed ? 3 - d : d];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  // tail
  ctx.strokeStyle = COLORS.mouseEar;
  ctx.lineWidth = Math.max(1, s * 0.05);
  ctx.beginPath();
  ctx.moveTo(-s * 0.25, 0);
  ctx.quadraticCurveTo(-s * 0.45, s * 0.2, -s * 0.5, -s * 0.05);
  ctx.stroke();
  // body
  ctx.fillStyle = COLORS.mouse;
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 0.3, s * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  // ears
  ctx.fillStyle = COLORS.mouseEar;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(s * 0.1, side * s * 0.19, s * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  // nose + eye
  ctx.fillStyle = '#ff7f9f';
  ctx.beginPath();
  ctx.arc(s * 0.3, 0, s * 0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#111';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(s * 0.18, side * s * 0.08, s * 0.035, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCat(ctx: CanvasRenderingContext2D, cat: Cat, x: number, y: number, s: number, dizzy: boolean, t: number) {
  const r = s * 0.34;
  ctx.save();
  ctx.translate(x, y);
  if (cat.jumping) {
    // Leaping a wall: a shadow stays on the ground while the cat rises and grows.
    const lift = Math.sin(Math.PI * cat.t);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.7, r * (0.8 - lift * 0.3), r * (0.3 - lift * 0.1), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(0, -lift * s * 0.35);
    ctx.scale(1 + lift * 0.35, 1 + lift * 0.35);
  } else if (cat.crouchDir !== null) {
    // Crouching to leap: squash down and wiggle, a warning for the player.
    ctx.translate(Math.sin(t * 40) * s * 0.03, r * 0.15);
    ctx.scale(1.18, 0.8);
  }
  if (dizzy) ctx.rotate(Math.sin(t * 6) * 0.3);
  ctx.fillStyle = CAT_COLORS[cat.kind];
  // ears
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * r * 0.9, -r * 0.2);
    ctx.lineTo(side * r * 0.75, -r * 1.15);
    ctx.lineTo(side * r * 0.2, -r * 0.75);
    ctx.closePath();
    ctx.fill();
  }
  // head
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
  ctx.fill();
  // eyes
  if (dizzy) {
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = Math.max(1, s * 0.04);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * r * 0.35, -r * 0.1, r * 0.18, t * 8, t * 8 + Math.PI * 1.5);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#fff6b0';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * r * 0.35, -r * 0.1, r * 0.17, r * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#111';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * r * 0.35, -r * 0.1, r * 0.05, r * 0.17, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // nose
  ctx.fillStyle = '#ff9fb5';
  ctx.beginPath();
  ctx.moveTo(-r * 0.1, r * 0.25);
  ctx.lineTo(r * 0.1, r * 0.25);
  ctx.lineTo(0, r * 0.38);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
