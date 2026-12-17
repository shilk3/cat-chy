import {
  type Dir, type Maze, ALL_DIRS, DIR_BIT, DX, DY, canMove, distanceMap, generateMaze, hasWall, idx, inBounds, opposite,
} from './maze';
import { type Rng, hashString, mulberry32, pick, randInt } from './rng';
import { CAT_SPEED, JUMP_EVERY, MAZE_SIZES, type Settings, fitMazeSize } from './settings';

export const MOUSE_SPEED = 5; // cells per second
const CATNIP_DURATION = 5;
const CATCH_RADIUS = 0.45; // in cells
const SCENT_RANGE = 5; // prowlers notice the mouse within this many steps
const VISION_RADIUS = 2.6; // spotlight fog
/** Jumping cats crouch (a warning), then leap through the air to a random spot. */
const CROUCH_TIME = 0.6;
const JUMP_TIME = 0.9; // seconds in the air
const LAND_AWAY = 5; // never land closer than this many steps to the mouse

export type CatKind = 'chaser' | 'ambusher' | 'prowler';
const CAT_ORDER: CatKind[] = ['chaser', 'prowler', 'ambusher'];
export const CAT_COLORS: Record<CatKind, string> = {
  chaser: '#f28c38',
  prowler: '#8e7cc3',
  ambusher: '#4fa3c7',
};

export interface Mover {
  x: number; y: number; // cell we're leaving (or standing in)
  tx: number; ty: number; // cell we're heading to
  t: number; // 0..1 progress between them
  dir: Dir | null;
  speed: number;
}

export interface Cat extends Mover {
  kind: CatKind;
  spawnX: number;
  spawnY: number;
  releaseAt: number; // seconds after round start
  /** Jumping cats: crouching to leap, and when it leaps. */
  crouching: boolean;
  leapAt: number;
  /** In the air, flying from (x, y) to (tx, ty); t is the progress. */
  jumping: boolean;
  /** When it next jumps (round time, seconds); -1 until scheduled on release. */
  nextJumpAt: number;
}

/** finished: the Daily Maze was cleared (it's a single maze). */
export type Phase = 'ready' | 'playing' | 'caught' | 'levelClear' | 'gameOver' | 'finished';

export interface Game {
  settings: Settings;
  /** Window size in CSS pixels, for 'fit' mazes. */
  fit?: { w: number; h: number };
  daily: boolean;
  /** The Daily Maze's date, YYYY-MM-DD (local), or null for a regular game. */
  dailyKey: string | null;
  baseSeed: number;
  rng: Rng;
  level: number;
  lives: number;
  score: number;
  maze: Maze;
  exit: { x: number; y: number };
  mouse: Mover;
  queued: Dir | null;
  /** Direction the player is holding down right now, if any. */
  held: Dir | null;
  /** Set once a press is held long enough: the mouse runs until it hits a wall. */
  running: boolean;
  cats: Cat[];
  cheese: Set<number>;
  catnip: number | null;
  /** Per-cell wall bitmask (like maze.walls) of mouse holes: walls only the mouse can pass. */
  mouseHoles: Uint8Array;
  dizzyUntil: number;
  /** Spotlight fog: cells seen so far. Classic fog: cells walked through. */
  seen: Uint8Array;
  phase: Phase;
  phaseTime: number; // time spent in current phase
  roundTime: number; // time since cats' release clock started
  levelTime: number;
  events: string[]; // one-shot events for sound/haptics
}

export function mover(x: number, y: number, speed: number): Mover {
  return { x, y, tx: x, ty: y, t: 0, dir: null, speed };
}

export function moverPos(m: Mover) {
  return { x: m.x + (m.tx - m.x) * m.t, y: m.y + (m.ty - m.y) * m.t };
}

/** The cell a mover is mostly in. */
function nearestCell(m: Mover) {
  return m.t < 0.5 ? { x: m.x, y: m.y } : { x: m.tx, y: m.ty };
}

function head(m: Mover, d: Dir) {
  m.dir = d;
  m.tx = m.x + DX[d];
  m.ty = m.y + DY[d];
}

function stop(m: Mover) {
  m.dir = null;
  m.tx = m.x;
  m.ty = m.y;
  m.t = 0;
}

/** Today's Daily Maze key in the player's own time zone, e.g. 2026-12-16. */
export function dailyKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function dailySeed(key: string): number {
  return hashString(`catchy-${key}`);
}

/** Personal display choices the Daily Maze keeps; everything else is fixed. */
type Display = 'fog' | 'hideCheese' | 'hideCatnip' | 'hideCats';
/** Settings every Daily Maze uses, so everyone plays the same maze. */
const DAILY: Omit<Settings, Display> = { cats: 2, speed: 'normal', size: 'medium', holes: 'some', jumpCats: false, jumpFreq: 'sometimes' };

export function newGame(
  settings: Settings, daily = false, fit?: { w: number; h: number }, day: string = dailyKey(),
): Game {
  const baseSeed = daily ? dailySeed(day) : (Math.random() * 2 ** 32) >>> 0;
  const g = {
    settings, daily, dailyKey: daily ? day : null, fit, baseSeed, level: 1, lives: 3, score: 0, events: [],
  } as unknown as Game;
  startLevel(g);
  return g;
}

export function startLevel(g: Game) {
  // Daily runs use fixed settings so everyone plays the same maze.
  const s: Settings = g.daily ? { ...g.settings, ...DAILY } : g.settings;
  g.rng = mulberry32(g.baseSeed + g.level * 7919);
  const [cols, rows] =
    s.size !== 'fit' ? MAZE_SIZES[s.size] : g.fit ? fitMazeSize(g.fit.w, g.fit.h) : MAZE_SIZES.large;
  g.maze = generateMaze(cols, rows, g.rng);
  g.exit = { x: cols - 1, y: rows - 1 };
  g.mouse = mover(0, 0, MOUSE_SPEED);
  g.queued = null;
  g.held = null;
  g.running = false;
  g.seen = new Uint8Array(cols * rows);
  g.dizzyUntil = 0;
  g.levelTime = 0;

  const fromStart = distanceMap(g.maze, 0, 0);
  const maxD = Math.max(...fromStart);
  const exitIdx = idx(g.maze, g.exit.x, g.exit.y);
  g.mouseHoles = placeMouseHoles(g); // always placed, so the rest of the layout stays the same
  if (s.holes === 'off') g.mouseHoles.fill(0);

  // Cats spawn far from the mouse.
  const far: number[] = [];
  fromStart.forEach((d, i) => { if (d >= maxD * 0.55 && i !== exitIdx) far.push(i); });
  const catCount = Math.min(6, s.cats + Math.floor((g.level - 1) / 2));
  const speedFactor = Math.min(0.95, CAT_SPEED[s.speed] + (g.level - 1) * 0.02);
  g.cats = [];
  for (let i = 0; i < catCount; i++) {
    const cell = far.splice(randInt(g.rng, far.length), 1)[0] ?? exitIdx;
    const x = cell % cols;
    const y = (cell - x) / cols;
    g.cats.push({
      ...mover(x, y, MOUSE_SPEED * speedFactor),
      kind: CAT_ORDER[i % CAT_ORDER.length],
      spawnX: x, spawnY: y,
      releaseAt: 3 + i * 3,
      crouching: false, leapAt: 0, jumping: false, nextJumpAt: -1,
    });
  }

  // Cheese sprinkled around; one catnip.
  g.cheese = new Set();
  const free: number[] = [];
  fromStart.forEach((d, i) => { if (d > 2 && i !== exitIdx) free.push(i); });
  const cheeseCount = Math.round((cols * rows) / 22);
  for (let i = 0; i < cheeseCount && free.length; i++) {
    g.cheese.add(free.splice(randInt(g.rng, free.length), 1)[0]);
  }
  g.catnip = free.length ? free.splice(randInt(g.rng, free.length), 1)[0] : null;

  // 'Lots' adds extra holes last, so everything else is laid out exactly as with 'Some'.
  if (s.holes === 'lots') {
    addMouseHoles(g, g.mouseHoles, Math.round(countHoles(g.mouseHoles) * 1.5) + 3, 3, 5);
  }

  setPhase(g, 'ready');
}

/**
 * Mouse holes are gaps in walls that only the mouse fits through. They go in
 * walls where they make a real shortcut (the long way round is much longer),
 * spread out across the maze.
 */
function placeMouseHoles(g: Game): Uint8Array {
  const m = g.maze;
  const doors = new Uint8Array(m.cols * m.rows);
  addMouseHoles(g, doors, Math.max(3, Math.round((m.cols * m.rows) / 45)), 4, 8);
  return doors;
}

/** Number of holes in a hole mask (each hole is marked on the cells either side). */
function countHoles(doors: Uint8Array): number {
  let bits = 0;
  for (const b of doors) for (let v = b; v; v &= v - 1) bits++;
  return bits / 2;
}

/**
 * Adds up to `want` holes at least `minGap` apart (by their middles, counting
 * holes already there), each saving at least `minSaving` steps.
 */
function addMouseHoles(g: Game, doors: Uint8Array, want: number, minGap: number, minSaving: number) {
  const m = g.maze;
  const placed: { x: number; y: number }[] = [];
  for (let y = 0; y < m.rows; y++) {
    for (let x = 0; x < m.cols; x++) {
      if (doors[idx(m, x, y)] & DIR_BIT[1]) placed.push({ x: x + 0.5, y });
      if (doors[idx(m, x, y)] & DIR_BIT[2]) placed.push({ x, y: y + 0.5 });
    }
  }
  let added = 0;
  for (let tries = 0; tries < 400 && added < want; tries++) {
    const x = randInt(g.rng, m.cols);
    const y = randInt(g.rng, m.rows);
    const d: Dir = g.rng() < 0.5 ? 1 : 2; // east or south wall
    const nx = x + DX[d];
    const ny = y + DY[d];
    if (nx >= m.cols || ny >= m.rows || !hasWall(m, x, y, d)) continue;
    if (doors[idx(m, x, y)]) continue;
    const mid = { x: x + DX[d] / 2, y: y + DY[d] / 2 };
    if (placed.some((p) => Math.abs(p.x - mid.x) + Math.abs(p.y - mid.y) < minGap)) continue;
    if (distanceMap(m, x, y)[idx(m, nx, ny)] < minSaving) continue; // not worth a shortcut
    doors[idx(m, x, y)] |= DIR_BIT[d];
    doors[idx(m, nx, ny)] |= DIR_BIT[opposite(d)];
    placed.push(mid);
    added++;
  }
}

/** The mouse can use open passages and mouse holes; cats only open passages. */
export function mouseCanMove(g: Game, x: number, y: number, d: Dir): boolean {
  if (canMove(g.maze, x, y, d)) return true;
  const nx = x + DX[d];
  const ny = y + DY[d];
  return inBounds(g.maze, nx, ny) && (g.mouseHoles[idx(g.maze, x, y)] & DIR_BIT[d]) !== 0;
}

function resetPositions(g: Game) {
  g.mouse = mover(0, 0, MOUSE_SPEED);
  g.queued = null;
  g.dizzyUntil = 0;
  for (const c of g.cats) {
    const speed = c.speed;
    Object.assign(c, mover(c.spawnX, c.spawnY, speed), {
      crouching: false, jumping: false, nextJumpAt: -1,
    });
  }
}

function setPhase(g: Game, p: Phase) {
  g.phase = p;
  g.phaseTime = 0;
  if (p === 'ready') g.roundTime = 0;
}

/** Player input: queue a turn, or reverse instantly. */
export function steer(g: Game, d: Dir) {
  const m = g.mouse;
  if (m.dir !== null && d === opposite(m.dir) && m.t > 0) {
    // Turn around mid-corridor.
    [m.x, m.tx] = [m.tx, m.x];
    [m.y, m.ty] = [m.ty, m.y];
    m.t = 1 - m.t;
    m.dir = d;
    g.queued = null;
    return;
  }
  if (m.dir === null) g.running = false;
  g.queued = d;
}

function advance(m: Mover, dt: number, speedMul: number, onArrive: () => void) {
  if (m.dir === null) {
    onArrive();
    if (m.dir === null) return;
  }
  let remaining = m.speed * speedMul * dt;
  while (remaining > 0 && m.dir !== null) {
    const need = 1 - m.t;
    if (remaining < need) {
      m.t += remaining;
      return;
    }
    remaining -= need;
    m.x = m.tx;
    m.y = m.ty;
    m.t = 0;
    onArrive();
  }
}

function mouseArrive(g: Game) {
  const m = g.mouse;
  const mz = g.maze;
  const c = idx(mz, m.x, m.y);
  if (g.cheese.delete(c)) {
    g.score += 10;
    g.events.push('cheese');
  }
  if (g.catnip === c) {
    g.catnip = null;
    g.dizzyUntil = g.levelTime + CATNIP_DURATION;
    g.score += 25;
    g.events.push('catnip');
  }
  if (m.x === g.exit.x && m.y === g.exit.y) {
    const timeBonus = timeBonusFor(g.levelTime);
    g.score += 100 + timeBonus;
    stop(m);
    g.events.push('exit');
    if (g.daily) {
      setPhase(g, 'finished');
      g.events.push('dailyDone');
    } else {
      setPhase(g, 'levelClear');
    }
    return;
  }
  if (g.queued !== null && mouseCanMove(g, m.x, m.y, g.queued)) {
    // A press (or a turn pressed early) always gets at least one step.
    head(m, g.queued);
    g.queued = null;
  } else if (g.held !== null && mouseCanMove(g, m.x, m.y, g.held)) {
    head(m, g.held);
  } else if ((g.running || g.held !== null) && m.dir !== null && mouseCanMove(g, m.x, m.y, m.dir)) {
    // Running, or holding a turn that isn't open yet: keep going.
    head(m, m.dir);
  } else {
    stop(m);
    g.running = false;
  }
}

/** The direction held down now, or null when released. */
export function hold(g: Game, d: Dir | null) {
  g.held = d;
}

/**
 * A press was held: run in direction d until a wall. If the single step from
 * the press already finished, this starts the mouse moving again.
 */
export function run(g: Game, d: Dir) {
  g.running = true;
  if (g.mouse.dir !== d) g.queued = d;
}

function catTarget(g: Game, cat: Cat, mouseDist: Int16Array): { x: number; y: number } | null {
  const mc = nearestCell(g.mouse);
  const here = idx(g.maze, cat.x, cat.y);
  switch (cat.kind) {
    case 'chaser':
      return mc;
    case 'prowler':
      // Wanders until it gets the mouse's scent.
      return mouseDist[here] >= 0 && mouseDist[here] <= SCENT_RANGE ? mc : null;
    case 'ambusher': {
      // Heads for where the mouse is going, unless already close.
      if (mouseDist[here] >= 0 && mouseDist[here] <= 3) return mc;
      let { x, y } = mc;
      const d = g.mouse.dir;
      if (d === null) return mc;
      for (let i = 0; i < 4 && mouseCanMove(g, x, y, d); i++) {
        x += DX[d];
        y += DY[d];
      }
      return { x, y };
    }
  }
}

function catArrive(g: Game, cat: Cat, distCache: Map<number, Int16Array>, mouseDist: Int16Array) {
  if (g.roundTime < cat.releaseAt) return;
  if (jumpsOn(g) && cat.nextJumpAt < 0) cat.nextJumpAt = g.roundTime + nextJumpIn(g);
  if (jumpsOn(g) && g.roundTime >= cat.nextJumpAt && !isDizzy(g)) {
    cat.crouching = true;
    cat.leapAt = g.roundTime + CROUCH_TIME;
    return;
  }
  const mz = g.maze;
  const back = cat.dir === null ? null : opposite(cat.dir);
  let opts = ALL_DIRS.filter((d) => canMove(mz, cat.x, cat.y, d) && d !== back);
  if (!opts.length && back !== null) opts = [back];
  if (!opts.length) return;

  const dizzy = g.levelTime < g.dizzyUntil;
  const target = dizzy ? null : catTarget(g, cat, mouseDist);
  if (!target) {
    head(cat, pick(g.rng, opts));
    return;
  }
  const key = idx(mz, target.x, target.y);
  let dist = distCache.get(key);
  if (!dist) {
    dist = distanceMap(mz, target.x, target.y);
    distCache.set(key, dist);
  }
  let best = Infinity;
  let choices: Dir[] = [];
  for (const d of opts) {
    const v = dist[idx(mz, cat.x + DX[d], cat.y + DY[d])];
    const score = v < 0 ? 9999 : v;
    if (score < best) {
      best = score;
      choices = [d];
    } else if (score === best) {
      choices.push(d);
    }
  }
  head(cat, pick(g.rng, choices));
}

/** Jumping cats are a setting for regular games; never in the Daily Maze. */
function jumpsOn(g: Game) {
  return g.settings.jumpCats && !g.daily;
}

/** Seconds until a cat's next jump: around the chosen frequency, never quite regular. */
function nextJumpIn(g: Game) {
  return JUMP_EVERY[g.settings.jumpFreq ?? 'sometimes'] * (0.6 + 0.8 * g.rng());
}

/**
 * Crouching and flying cats are handled here rather than walking. Returns
 * true if the cat should walk as normal this frame.
 */
function stepJump(g: Game, cat: Cat, dt: number, mouseDist: Int16Array): boolean {
  if (cat.jumping) {
    cat.t += dt / JUMP_TIME;
    if (cat.t >= 1) { // landed
      Object.assign(cat, mover(cat.tx, cat.ty, cat.speed));
      cat.jumping = false;
      cat.nextJumpAt = g.roundTime + nextJumpIn(g);
    }
    return false;
  }
  if (!cat.crouching) return true;
  if (g.roundTime < cat.leapAt) return false; // still crouching
  cat.crouching = false;
  // Leap to a random spot, never right next to the mouse.
  const spots: number[] = [];
  mouseDist.forEach((d, i) => { if (d >= LAND_AWAY && i !== idx(g.maze, cat.x, cat.y)) spots.push(i); });
  if (!spots.length) {
    cat.nextJumpAt = g.roundTime + nextJumpIn(g);
    return true;
  }
  const to = pick(g.rng, spots);
  cat.tx = to % g.maze.cols;
  cat.ty = (to - cat.tx) / g.maze.cols;
  cat.t = 0;
  cat.dir = null;
  cat.jumping = true;
  return false;
}

/** Within one square of the mouse, diagonals included. */
function isNear(g: Game, cx: number, cy: number): boolean {
  const p = moverPos(g.mouse);
  return Math.max(Math.abs(cx - p.x), Math.abs(cy - p.y)) <= 1.5;
}

/** Should this cheese, catnip or cat be drawn? (Fog plus the "hide until close" settings.) */
export function canSee(g: Game, what: 'cheese' | 'catnip' | 'cat', cx: number, cy: number): boolean {
  const hide = what === 'cheese' ? g.settings.hideCheese : what === 'catnip' ? g.settings.hideCatnip : g.settings.hideCats;
  return isVisible(g, cx, cy) && (!hide || isNear(g, cx, cy));
}

export function isVisible(g: Game, cx: number, cy: number): boolean {
  if (g.settings.fog !== 'spotlight') return true; // classic keeps cats and pickups visible
  const p = moverPos(g.mouse);
  return Math.hypot(cx - p.x, cy - p.y) <= VISION_RADIUS;
}

function updateSeen(g: Game) {
  if (g.settings.fog === 'off') return;
  if (g.settings.fog === 'classic') {
    const m = g.mouse;
    g.seen[idx(g.maze, m.x, m.y)] = 1;
    if (m.t > 0) g.seen[idx(g.maze, m.tx, m.ty)] = 1; // reveal as you step in
    return;
  }
  const p = moverPos(g.mouse);
  const r = Math.ceil(VISION_RADIUS);
  for (let y = Math.floor(p.y) - r; y <= Math.ceil(p.y) + r; y++) {
    for (let x = Math.floor(p.x) - r; x <= Math.ceil(p.x) + r; x++) {
      if (x >= 0 && y >= 0 && x < g.maze.cols && y < g.maze.rows && isVisible(g, x, y)) {
        g.seen[idx(g.maze, x, y)] = 1;
      }
    }
  }
}

export function isDizzy(g: Game) {
  return g.levelTime < g.dizzyUntil;
}

export function update(g: Game, dt: number) {
  g.phaseTime += dt;
  switch (g.phase) {
    case 'ready':
      updateSeen(g);
      if (g.phaseTime >= 1.2) setPhase(g, 'playing');
      return;
    case 'caught':
      if (g.phaseTime >= 1.2) {
        if (!g.daily) g.lives--; // the Daily Maze has unlimited retries
        if (g.lives <= 0) {
          setPhase(g, 'gameOver');
          g.events.push('gameOver');
        } else {
          resetPositions(g);
          setPhase(g, 'ready');
        }
      }
      return;
    case 'levelClear':
      if (g.phaseTime >= 1.5) {
        g.level++;
        startLevel(g);
      }
      return;
    case 'gameOver':
    case 'finished':
      return;
    case 'playing':
      break;
  }

  g.roundTime += dt;
  g.levelTime += dt;

  advance(g.mouse, dt, 1, () => mouseArrive(g));
  if (g.phase !== 'playing') return;
  updateSeen(g);

  const mc = nearestCell(g.mouse);
  const mouseDist = distanceMap(g.maze, mc.x, mc.y);
  const cache = new Map<number, Int16Array>([[idx(g.maze, mc.x, mc.y), mouseDist]]);
  const catMul = isDizzy(g) ? 0.55 : 1;
  for (const cat of g.cats) {
    if (!stepJump(g, cat, dt, mouseDist)) continue;
    const mul = cat.kind === 'prowler' && catTarget(g, cat, mouseDist) === null ? catMul * 0.85 : catMul;
    advance(cat, dt, mul, () => catArrive(g, cat, cache, mouseDist));
  }

  const mp = moverPos(g.mouse);
  for (const cat of g.cats) {
    if (cat.jumping) continue; // can't catch anything in mid-air
    const cp = moverPos(cat);
    if (Math.hypot(cp.x - mp.x, cp.y - mp.y) < CATCH_RADIUS) {
      if (isDizzy(g)) continue; // dizzy cats can't catch anything
      setPhase(g, 'caught');
      g.events.push('caught');
      return;
    }
  }
}

/**
 * The fastest a Daily Maze could possibly be cleared: the shortest mouse path
 * (mouse holes included) from start to flag at full speed. The leaderboard
 * server uses this to reject impossible times.
 */
/** Points for reaching the flag after this many seconds on a level. */
export function timeBonusFor(seconds: number): number {
  return Math.max(0, Math.round(200 - seconds * 4));
}

function dailyGame(day: string): Game {
  return newGame({ ...DAILY, fog: 'off', hideCheese: false, hideCatnip: false, hideCats: false }, true, undefined, day);
}

/** The most points a Daily Maze run of this length could score: every cheese, the catnip, the flag and its time bonus. */
export function maxDailyPoints(day: string, ms: number): number {
  const g = dailyGame(day);
  return g.cheese.size * 10 + (g.catnip === null ? 0 : 25) + 100 + timeBonusFor(ms / 1000);
}

export function minDailyMs(day: string): number {
  const g = dailyGame(day);
  const { cols, rows } = g.maze;
  const dist = new Int16Array(cols * rows).fill(-1);
  const queue = [0];
  dist[0] = 0;
  while (queue.length) {
    const c = queue.shift()!;
    const x = c % cols;
    const y = (c - x) / cols;
    for (const d of ALL_DIRS) {
      if (!mouseCanMove(g, x, y, d)) continue;
      const n = idx(g.maze, x + DX[d], y + DY[d]);
      if (dist[n] === -1) {
        dist[n] = dist[c] + 1;
        queue.push(n);
      }
    }
  }
  return Math.floor((dist[idx(g.maze, g.exit.x, g.exit.y)] / MOUSE_SPEED) * 1000);
}
