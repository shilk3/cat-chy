import { describe, expect, it } from 'vitest';
import { distanceMap, generateMaze, hasWall, idx } from './maze';
import { mulberry32 } from './rng';

describe('generateMaze', () => {
  it('connects every cell', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const m = generateMaze(13, 19, mulberry32(seed));
      const d = distanceMap(m, 0, 0);
      expect([...d].every((v) => v >= 0)).toBe(true);
    }
  });

  it('keeps the outer boundary closed', () => {
    const m = generateMaze(9, 13, mulberry32(7));
    for (let x = 0; x < m.cols; x++) {
      expect(hasWall(m, x, 0, 0)).toBe(true);
      expect(hasWall(m, x, m.rows - 1, 2)).toBe(true);
    }
    for (let y = 0; y < m.rows; y++) {
      expect(hasWall(m, 0, y, 3)).toBe(true);
      expect(hasWall(m, m.cols - 1, y, 1)).toBe(true);
    }
  });

  it('is deterministic for a seed (daily mazes rely on this)', () => {
    const a = generateMaze(13, 19, mulberry32(42));
    const b = generateMaze(13, 19, mulberry32(42));
    expect(a.walls).toEqual(b.walls);
    expect(idx(a, 2, 3)).toBe(3 * 13 + 2);
  });
});
