import { type Rng, randInt } from './rng';

export type Dir = 0 | 1 | 2 | 3; // N E S W
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;
const BIT = [1, 2, 4, 8] as const;
export const DIR_BIT = BIT;
export const opposite = (d: Dir): Dir => ((d + 2) % 4) as Dir;
export const ALL_DIRS: readonly Dir[] = [0, 1, 2, 3];

export interface Maze {
  cols: number;
  rows: number;
  /** Per-cell wall bitmask: N=1 E=2 S=4 W=8. */
  walls: Uint8Array;
}

export const idx = (m: Maze, x: number, y: number) => y * m.cols + x;
export const inBounds = (m: Maze, x: number, y: number) =>
  x >= 0 && y >= 0 && x < m.cols && y < m.rows;

export function hasWall(m: Maze, x: number, y: number, d: Dir): boolean {
  return (m.walls[idx(m, x, y)] & BIT[d]) !== 0;
}

export function canMove(m: Maze, x: number, y: number, d: Dir): boolean {
  return inBounds(m, x, y) && !hasWall(m, x, y, d);
}

function carve(m: Maze, x: number, y: number, d: Dir) {
  const nx = x + DX[d];
  const ny = y + DY[d];
  m.walls[idx(m, x, y)] &= ~BIT[d];
  m.walls[idx(m, nx, ny)] &= ~BIT[opposite(d)];
}

/**
 * Depth-first "recursive backtracker" maze, then a few extra walls knocked
 * out so there are loops: a perfect maze has no escape routes from a chaser.
 */
export function generateMaze(cols: number, rows: number, rng: Rng, loopChance = 0.1): Maze {
  const m: Maze = { cols, rows, walls: new Uint8Array(cols * rows).fill(15) };
  const visited = new Uint8Array(cols * rows);
  const stack: [number, number][] = [[randInt(rng, cols), randInt(rng, rows)]];
  visited[idx(m, stack[0][0], stack[0][1])] = 1;

  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const options = ALL_DIRS.filter((d) => {
      const nx = x + DX[d];
      const ny = y + DY[d];
      return inBounds(m, nx, ny) && !visited[idx(m, nx, ny)];
    });
    if (!options.length) {
      stack.pop();
      continue;
    }
    const d = options[randInt(rng, options.length)];
    carve(m, x, y, d);
    const nx = x + DX[d];
    const ny = y + DY[d];
    visited[idx(m, nx, ny)] = 1;
    stack.push([nx, ny]);
  }

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      for (const d of [1, 2] as Dir[]) {
        if (inBounds(m, x + DX[d], y + DY[d]) && hasWall(m, x, y, d) && rng() < loopChance) {
          carve(m, x, y, d);
        }
      }
    }
  }
  return m;
}

/**
 * BFS step-distance from (sx, sy) to every cell; -1 = unreachable.
 * Cells marked in `blocked` can't be passed through (the start always counts).
 */
export function distanceMap(m: Maze, sx: number, sy: number, blocked?: Uint8Array): Int16Array {
  const dist = new Int16Array(m.cols * m.rows).fill(-1);
  const queue = new Int32Array(m.cols * m.rows);
  let head = 0;
  let tail = 0;
  const start = idx(m, sx, sy);
  dist[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const c = queue[head++];
    const x = c % m.cols;
    const y = (c - x) / m.cols;
    for (const d of ALL_DIRS) {
      if (!canMove(m, x, y, d)) continue;
      const n = idx(m, x + DX[d], y + DY[d]);
      if (dist[n] === -1 && !blocked?.[n]) {
        dist[n] = dist[c] + 1;
        queue[tail++] = n;
      }
    }
  }
  return dist;
}
