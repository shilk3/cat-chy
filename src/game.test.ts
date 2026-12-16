import { describe, expect, it } from 'vitest';
import { type Game, inHole, mover, newGame, update } from './game';
import { idx } from './maze';
import { DEFAULT_SETTINGS } from './settings';

function run(g: Game, seconds: number): boolean {
  for (let i = 0; i < 60 * seconds; i++) {
    update(g, 1 / 60);
    const caught = g.events.includes('caught');
    g.events.length = 0;
    if (caught) return true;
  }
  return false;
}

describe('game', () => {
  it('daily games produce the same maze', () => {
    const a = newGame(DEFAULT_SETTINGS, true);
    const b = newGame({ ...DEFAULT_SETTINGS, cats: 4, size: 'large' }, true);
    expect(a.maze.walls).toEqual(b.maze.walls);
    expect(a.holes).toEqual(b.holes);
  });

  it('places the home hole plus a few more, never on cats, pickups or the exit', () => {
    const g = newGame(DEFAULT_SETTINGS);
    const count = g.holes.reduce((n, h) => n + h, 0);
    expect(g.holes[0]).toBe(1);
    expect(count).toBeGreaterThanOrEqual(3);
    expect(g.holes[idx(g.maze, g.exit.x, g.exit.y)]).toBe(0);
    for (const c of g.cats) expect(g.holes[idx(g.maze, c.x, c.y)]).toBe(0);
    for (const c of g.cheese) expect(g.holes[c]).toBe(0);
  });

  it('a mouse waiting in a hole is never caught', () => {
    const g = newGame({ ...DEFAULT_SETTINGS, cats: 4, speed: 'fast' });
    g.catnip = null;
    expect(inHole(g)).toBe(true);
    expect(run(g, 120)).toBe(false);
  });

  it('cats do catch an idle mouse outside a hole', () => {
    const g = newGame({ ...DEFAULT_SETTINGS, cats: 3 });
    g.catnip = null;
    // Park the mouse on a non-hole cell a few steps from home.
    const spot = [...g.holes.keys()].find((i) => i > 0 && !g.holes[i] && i < g.maze.cols * 3)!;
    const x = spot % g.maze.cols;
    g.mouse = mover(x, (spot - x) / g.maze.cols, 5);
    expect(inHole(g)).toBe(false);
    expect(run(g, 120)).toBe(true);
  });
});
