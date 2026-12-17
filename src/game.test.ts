import { describe, expect, it } from 'vitest';
import { type Game, canSee, hold, maxDailyPoints, minDailyMs, mouseCanMove, mover, newGame, run as startRun, steer, update } from './game';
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

describe('movement', () => {
  // Put the mouse at the start of a straight corridor at least 4 cells long.
  function corridorGame() {
    for (let seed = 0; seed < 50; seed++) {
      const g = newGame({ ...DEFAULT_SETTINGS, cats: 1 });
      g.cats = [];
      g.phase = 'playing';
      for (let y = 0; y < g.maze.rows; y++) {
        for (let x = 0; x + 4 < g.maze.cols; x++) {
          if ([0, 1, 2, 3].every((i) => canMove(g.maze, x + i, y, 1)) && !(x + 4 >= g.exit.x && y === g.exit.y)) {
            g.mouse = mover(x, y, 5);
            g.cheese.clear();
            g.catnip = null;
            g.mouseHoles.fill(0);
            return { g, x, y };
          }
        }
      }
    }
    throw new Error('no corridor');
  }
  const frames = (g: Game, n: number) => { for (let i = 0; i < n; i++) update(g, 1 / 60); };

  it('a quick tap or swipe moves exactly one space', () => {
    const { g, x } = corridorGame();
    steer(g, 1);
    hold(g, 1);
    frames(g, 3);
    hold(g, null); // released before it counts as a hold
    frames(g, 60);
    expect(g.mouse.x).toBe(x + 1);
    expect(g.mouse.dir).toBe(null);
  });

  it('holding runs to the wall, even after letting go', () => {
    const { g, x, y } = corridorGame();
    steer(g, 1);
    hold(g, 1);
    frames(g, 12); // ~200 ms
    startRun(g, 1);
    hold(g, null);
    frames(g, 300);
    let wall = x;
    while (canMove(g.maze, wall, y, 1)) wall++;
    expect(g.mouse.x).toBe(wall);
    expect(g.mouse.dir).toBe(null);
    expect(g.running).toBe(false);
  });

  it('a run that starts after the first step already finished still runs', () => {
    const { g, x, y } = corridorGame();
    steer(g, 1);
    frames(g, 20); // the single step is done and the mouse has stopped
    expect(g.mouse.x).toBe(x + 1);
    expect(g.mouse.dir).toBe(null);
    startRun(g, 1);
    frames(g, 300);
    let wall = x;
    while (canMove(g.maze, wall, y, 1)) wall++;
    expect(g.mouse.x).toBe(wall);
  });

  it('a tap after stopping is a single step again', () => {
    const { g, x } = corridorGame();
    startRun(g, 1);
    g.queued = null;
    g.running = true;
    steer(g, 1); // stopped, so this press is a step
    frames(g, 60);
    expect(g.mouse.x).toBe(x + 1);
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
    steer(g, d); // one step
    for (let i = 0; i < 60; i++) update(g, 1 / 60);
    expect(g.seen.reduce((n, v) => n + v, 0)).toBe(2);
    expect(g.seen[idx(g.maze, DX[d], DY[d])]).toBe(1);
  });
});

describe('daily maze', () => {
  it('is one maze with unlimited retries and a fixed layout per day', () => {
    const g = newGame({ ...DEFAULT_SETTINGS, holes: 'off', cats: 4 }, true, undefined, '2026-12-16');
    const h = newGame(DEFAULT_SETTINGS, true, undefined, '2026-12-16');
    expect(g.mouseHoles).toEqual(h.mouseHoles); // daily ignores the holes switch
    expect(g.cats.length).toBe(h.cats.length);
    expect(newGame(DEFAULT_SETTINGS, true, undefined, '2026-12-17').maze.walls).not.toEqual(h.maze.walls);
    // Caught many times: never game over.
    g.phase = 'caught';
    for (let i = 0; i < 10; i++) { g.phase = 'caught'; g.phaseTime = 0; update(g, 1.3); }
    expect(g.phase).not.toBe('gameOver');
  });

  it('finishes when the mouse reaches the flag', () => {
    const g = newGame(DEFAULT_SETTINGS, true, undefined, '2026-12-16');
    g.cats = [];
    g.phase = 'playing';
    g.mouse = mover(g.exit.x, g.exit.y - 1, 5);
    g.mouseHoles.fill(255);
    steer(g, 2);
    for (let i = 0; i < 30; i++) update(g, 1 / 60);
    expect(g.phase).toBe('finished');
    expect(g.events).toContain('dailyDone');
  });

  it('gives a sensible minimum time for the leaderboard check', () => {
    const ms = minDailyMs('2026-12-16');
    expect(ms).toBeGreaterThan(2000); // at least 10 steps at 5 cells/s
    expect(ms).toBeLessThan(60000);
  });

  it('honours the mouse holes setting in regular games', () => {
    const off = newGame({ ...DEFAULT_SETTINGS, holes: 'off' });
    expect(off.mouseHoles.every((b) => b === 0)).toBe(true);
  });

  it("'Lots' gives many more holes than 'Some', all still walls cats can't pass", () => {
    let some = 0;
    let lots = 0;
    for (let i = 0; i < 10; i++) {
      some += holes(newGame({ ...DEFAULT_SETTINGS, holes: 'some' })).length;
      const g = newGame({ ...DEFAULT_SETTINGS, holes: 'lots' });
      const hs = holes(g);
      lots += hs.length;
      for (const { x, y, d } of hs) {
        expect(canMove(g.maze, x, y, d)).toBe(false);
        expect(mouseCanMove(g, x, y, d)).toBe(true);
      }
    }
    expect(lots).toBeGreaterThan(some * 1.8);
  });
});

describe('hide until close', () => {
  it('hides each kind separately until it is within one square', () => {
    const g = newGame({ ...DEFAULT_SETTINGS, fog: 'off', hideCats: true });
    g.mouse = mover(5, 5, 5);
    expect(canSee(g, 'cat', 9, 9)).toBe(false);
    expect(canSee(g, 'cat', 6, 6)).toBe(true); // diagonal neighbour
    expect(canSee(g, 'cat', 6.4, 5)).toBe(true); // a cat stepping in
    expect(canSee(g, 'cheese', 9, 9)).toBe(true); // cheese not hidden
    expect(canSee(g, 'catnip', 9, 9)).toBe(true);
    g.settings = { ...g.settings, hideCheese: true, hideCatnip: true };
    expect(canSee(g, 'cheese', 7, 5)).toBe(false);
    expect(canSee(g, 'catnip', 5, 4)).toBe(true);
  });

  it('daily mazes keep these display choices but fix the rest', () => {
    const g = newGame({ ...DEFAULT_SETTINGS, hideCats: true, cats: 4 }, true, undefined, '2026-12-16');
    expect(g.settings.hideCats).toBe(true);
    expect(g.cats.length).toBe(2);
  });
});

describe('daily maze points', () => {
  it('caps points at everything the maze holds plus the time bonus', () => {
    const day = '2026-12-16';
    const g = newGame(DEFAULT_SETTINGS, true, undefined, day);
    const all = g.cheese.size * 10 + 25 + 100;
    expect(maxDailyPoints(day, 0)).toBe(all + 200);
    expect(maxDailyPoints(day, 10_000)).toBe(all + 160);
    expect(maxDailyPoints(day, 120_000)).toBe(all);
  });
});

describe('jumping cats', () => {
  /** Plays a level with the mouse parked at the start, recording every leap. */
  function watch(jumpCats: boolean, jumpFreq: 'rare' | 'sometimes' | 'often' = 'often', seconds = 40) {
    const g = newGame({ ...DEFAULT_SETTINGS, cats: 3, size: 'large', holes: 'off', jumpCats, jumpFreq });
    const leaps: number[] = []; // steps from the mouse to each landing spot, at take-off
    const wasCrouching = new Set<object>();
    for (let i = 0; i < 60 * seconds && g.phase !== 'caught'; i++) {
      const flying = new Set(g.cats.filter((c) => c.jumping));
      update(g, 1 / 60);
      if (g.phase === 'ready') continue;
      for (const c of g.cats) {
        if (c.crouching) wasCrouching.add(c);
        if (c.jumping && !flying.has(c)) {
          expect(wasCrouching.has(c)).toBe(true); // always a warning crouch first
          wasCrouching.delete(c);
          const dist = distanceMap(g.maze, g.mouse.x, g.mouse.y);
          leaps.push(dist[idx(g.maze, c.tx, c.ty)]);
        }
      }
    }
    return leaps;
  }

  it('cats leap to random spots away from the mouse, only when the option is on', () => {
    expect(watch(false)).toEqual([]);
    const leaps = watch(true, 'often', 60);
    expect(leaps.length).toBeGreaterThan(0);
    for (const d of leaps) expect(d).toBeGreaterThanOrEqual(4); // the mouse may have moved a step
  });

  it('jumps more often on Often than on Rare', () => {
    let often = 0;
    let rare = 0;
    for (let i = 0; i < 4; i++) {
      often += watch(true, 'often', 60).length;
      rare += watch(true, 'rare', 60).length;
    }
    expect(often).toBeGreaterThan(rare);
  });

  it('the Daily Maze never has jumping cats', () => {
    const g = newGame({ ...DEFAULT_SETTINGS, jumpCats: true, jumpFreq: 'often' }, true, undefined, '2026-12-16');
    let jumped = false;
    for (let i = 0; i < 60 * 30 && g.phase !== 'caught'; i++) {
      update(g, 1 / 60);
      if (g.cats.some((c) => c.crouching || c.jumping)) jumped = true;
    }
    expect(jumped).toBe(false);
  });
});
