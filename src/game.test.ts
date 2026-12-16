import { describe, expect, it } from 'vitest';
import { newGame, update } from './game';
import { DEFAULT_SETTINGS } from './settings';

describe('game', () => {
  it('daily games produce the same maze', () => {
    const a = newGame(DEFAULT_SETTINGS, true);
    const b = newGame({ ...DEFAULT_SETTINGS, cats: 4, size: 'large' }, true);
    expect(a.maze.walls).toEqual(b.maze.walls);
  });

  it('runs a long simulation without errors and cats eventually catch an idle mouse', () => {
    const g = newGame({ ...DEFAULT_SETTINGS, cats: 3 });
    g.catnip = null;
    let caught = false;
    for (let i = 0; i < 60 * 120 && !caught; i++) {
      update(g, 1 / 60);
      if (g.events.includes('caught')) caught = true;
      g.events.length = 0;
    }
    expect(caught).toBe(true);
  });
});
