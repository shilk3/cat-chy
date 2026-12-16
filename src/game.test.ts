import { describe, expect, it } from 'vitest';
import { type Game, hold, mouseCanMove, mover, newGame, steer, update } from './game';
import { type Dir, DX, DY, canMove, distanceMap, idx } from './maze';
import { DEFAULT_SETTINGS, fitMazeSize } from './settings';

function run(g: Game, seconds: number): boolean {
  for (let i = 0; i < 60 * seconds; i++) {
    update(g, 1 / 60);
    const caught = g.events.includes('caught');
    g.events.length = 0;
    if (caught) return true;
  }
  return false;
}

function holes(g: Game) {
  const out: { x: number; y: number; d: Dir }[] = [];
  for (let y = 0; y < g.maze.rows; y++) {
    for (let x = 0; x < g.maze.cols; x++) {
      for (const d of [1, 2] as Dir[]) {
        if (g.mouseHoles[idx(g.maze, x, y)] & (d === 1 ? 2 : 4)) out.push({ x, y, d });
      }
    }
  }
  return out;
}

describe('game', () => {
  it('daily games produce the same maze and mouse holes', () => {
    const a = newGame(DEFAULT_SETTINGS, true);
    const b = newGame({ ...DEFAULT_SETTINGS, cats: 4, size: 'large' }, true);
    expect(a.maze.walls).toEqual(b.maze.walls);
    expect(a.mouseHoles).toEqual(b.mouseHoles);
  });

  it('mouse holes are walls the mouse can pass and cats cannot, and are real shortcuts', () => {
    for (let n = 0; n < 10; n++) {
      const g = newGame(DEFAULT_SETTINGS);
      const hs = holes(g);
      expect(hs.length).toBeGreaterThanOrEqual(3);
      for (const { x, y, d } of hs) {
        expect(canMove(g.maze, x, y, d)).toBe(false); // cats: it's a wall
        expect(mouseCanMove(g, x, y, d)).toBe(true); // mouse: pops through
        const back = ((d + 2) % 4) as Dir;
        expect(mouseCanMove(g, x + DX[d], y + DY[d], back)).toBe(true);
        expect(distanceMap(g.maze, x, y)[idx(g.maze, x + DX[d], y + DY[d])]).toBeGreaterThanOrEqual(8);
      }
    }
  });

  it('the mouse moves through a mouse hole', () => {
    const g = newGame({ ...DEFAULT_SETTINGS, cats: 1 });
    const { x, y, d } = holes(g)[0];
    g.mouse = mover(x, y, 5);
    g.cats = [];
    g.phase = 'playing';
    g.queued = d;
    for (let i = 0; i < 6; i++) update(g, 1 / 60); // half a cell
    expect([g.mouse.tx, g.mouse.ty]).toEqual([x + DX[d], y + DY[d]]);
  });

  it('cats catch an idle mouse', () => {
    const g = newGame({ ...DEFAULT_SETTINGS, cats: 3 });
    g.catnip = null;
    expect(run(g, 120)).toBe(true);
  });

  it('fit-screen mazes match the window shape', () => {
    expect(fitMazeSize(1920, 1020)).toEqual([19, 36]);
    expect(fitMazeSize(390, 700)).toEqual([9, 13]);
    const g = newGame({ ...DEFAULT_SETTINGS, size: 'fit' }, false, { w: 1920, h: 1020 });
    expect([g.maze.cols, g.maze.rows]).toEqual([19, 36]);
  });
});

describe('movement modes', () => {
  // Put the mouse at the start of a straight corridor at least 3 cells long.
  function corridorGame(movement: 'step' | 'run') {
    for (let seed = 0; seed < 50; seed++) {
      const g = newGame({ ...DEFAULT_SETTINGS, movement, cats: 1 });
      g.cats = [];
      g.phase = 'playing';
      for (let y = 0; y < g.maze.rows; y++) {
        for (let x = 0; x + 3 < g.maze.cols; x++) {
          if ([0, 1, 2].every((i) => canMove(g.maze, x + i, y, 1)) && !(x === g.exit.x && y === g.exit.y)) {
            g.mouse = mover(x, y, 5);
            g.cheese.clear();
            g.catnip = null;
            return { g, x, y };
          }
        }
      }
    }
    throw new Error('no corridor');
  }

  it('step: a tap moves exactly one space', () => {
    const { g, x } = corridorGame('step');
    steer(g, 1);
    hold(g, 1);
    update(g, 1 / 60);
    hold(g, null); // released straight away
    for (let i = 0; i < 60; i++) update(g, 1 / 60);
    expect(g.mouse.x).toBe(x + 1);
    expect(g.mouse.dir).toBe(null);
  });

  it('step: holding keeps moving', () => {
    const { g, x } = corridorGame('step');
    steer(g, 1);
    hold(g, 1);
    for (let i = 0; i < 30; i++) update(g, 1 / 60); // 0.5s at 5 cells/s
    expect(g.mouse.x).toBeGreaterThanOrEqual(x + 2);
  });

  it('run: a tap runs on past one space', () => {
    const { g, x } = corridorGame('run');
    steer(g, 1);
    for (let i = 0; i < 30; i++) update(g, 1 / 60);
    expect(g.mouse.x).toBeGreaterThanOrEqual(x + 2);
  });
});

describe('classic fog', () => {
  it('starts with only the starting space revealed and grows a trail as the mouse walks', () => {
    const g = newGame({ ...DEFAULT_SETTINGS, fog: 'classic', cats: 1 });
    g.cats = [];
    update(g, 1 / 60);
    expect(g.seen.reduce((n, v) => n + v, 0)).toBe(1);
    const d = ([1, 2] as Dir[]).find((dir) => canMove(g.maze, 0, 0, dir))!;
    g.phase = 'playing';
    steer(g, d);
    hold(g, d);
    for (let i = 0; i < 60; i++) update(g, 1 / 60);
    expect(g.seen.reduce((n, v) => n + v, 0)).toBeGreaterThanOrEqual(3);
  });
});
