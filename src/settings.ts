export type Speed = 'slowest' | 'slow' | 'normal' | 'fast' | 'fastest';
/** 'fit' sizes the maze to the window (offered on computers). */
export type Size = 'small' | 'medium' | 'large' | 'fit';

/**
 * off: the whole maze is visible. spotlight: you see a circle around the
 * mouse and places you've been are dimmed. classic: the maze is hidden and
 * only spaces the mouse has walked through (with their walls) are revealed.
 */
export type Fog = 'off' | 'spotlight' | 'classic';
/** Mouse holes: none, the usual few, or lots (handy against a fast Chaser). */
export type Holes = 'off' | 'some' | 'lots';
/** How often jumping cats jump. */
export type JumpFreq = 'rare' | 'sometimes' | 'often';

export interface Settings {
  cats: number; // starting cat count, 1–4
  speed: Speed;
  size: Size;
  fog: Fog;
  /** Mouse holes: gaps in walls only the mouse fits through. */
  holes: Holes;
  /** Hide each of these until it's within one square of the mouse. */
  hideCheese: boolean;
  hideCatnip: boolean;
  hideCats: boolean;
  /** Cats sometimes leap over a wall to cut the mouse off. */
  jumpCats: boolean;
  jumpFreq: JumpFreq;
}

export const DEFAULT_SETTINGS: Settings = { cats: 2, speed: 'normal', size: 'medium', fog: 'spotlight', holes: 'some', hideCheese: false, hideCatnip: false, hideCats: false, jumpCats: false, jumpFreq: 'sometimes' };

/** Average seconds between a jumping cat's jumps. */
export const JUMP_EVERY: Record<JumpFreq, number> = { rare: 20, sometimes: 12, often: 6 };

export const MAZE_SIZES: Record<Exclude<Size, 'fit'>, [number, number]> = {
  small: [9, 13],
  medium: [13, 19],
  large: [17, 25],
};

/** Roughly this many screen pixels per cell for a 'fit' maze. */
const FIT_CELL_PX = 54;

/**
 * Maze dimensions (always portrait: cols <= rows) whose shape matches a
 * window, so that drawn upright or sideways it fills the screen.
 */
export function fitMazeSize(w: number, h: number): [number, number] {
  const clamp = (n: number) => Math.max(9, Math.min(41, Math.round(n / FIT_CELL_PX)));
  const a = clamp(w);
  const b = clamp(h);
  return [Math.min(a, b), Math.max(a, b)];
}

/** Cat speed as a fraction of the mouse's speed. */
export const CAT_SPEED: Record<Speed, number> = { slowest: 0.3, slow: 0.4, normal: 0.5, fast: 0.62, fastest: 0.76 };

const KEY = 'catchy.settings.v3';
const V2_KEY = 'catchy.settings.v2';
const OLD_KEY = 'catchy.settings.v1';
/** v2 speed names -> v3 names for the same actual speed. */
const V2_SPEED: Record<string, Speed> = {
  slowest: 'slowest', slower: 'slow', slow: 'normal', normal: 'fast', fast: 'fastest',
};
const BEST_KEY = 'catchy.best.v1';

/** Holes used to be on/off. */
function upgrade(s: Settings): Settings {
  const holes = s.holes as unknown;
  return { ...s, holes: holes === true ? 'some' : holes === false ? 'off' : s.holes };
}

export function loadSettings(): Settings {
  const s = loadSaved();
  return upgrade(s);
}

function loadSaved(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const { movement: _m, ...saved } = JSON.parse(raw); // movement was briefly a setting
      return { ...DEFAULT_SETTINGS, ...saved };
    }
    const v2 = localStorage.getItem(V2_KEY);
    if (v2) {
      const { movement: _m, speed, ...saved } = JSON.parse(v2);
      return { ...DEFAULT_SETTINGS, ...saved, speed: V2_SPEED[speed] ?? DEFAULT_SETTINGS.speed };
    }
    // v1: fog was on/off, and the old default speed is now one step faster
    // than the new default, so take the new default speed.
    const old = localStorage.getItem(OLD_KEY);
    if (old) {
      const { speed: _speed, fog, ...rest } = JSON.parse(old);
      return { ...DEFAULT_SETTINGS, ...rest, fog: fog ? 'spotlight' : 'off' };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export function loadBest(): number {
  return Number(localStorage.getItem(BEST_KEY) ?? 0) || 0;
}

export function saveBest(score: number) {
  try {
    localStorage.setItem(BEST_KEY, String(score));
  } catch {
    /* ignore */
  }
}

export const SPEEDS: Speed[] = ['slowest', 'slow', 'normal', 'fast', 'fastest'];

/**
 * Points leaderboard: on the slower cat speeds, scores above these need to be
 * earned again with faster cats before they can go on the board.
 */
export const SCORE_CAP: Partial<Record<Speed, number>> = { slowest: 2000, slow: 4000 };

/** The most a single level could ever be worth (biggest maze: all cheese, catnip, flag, full time bonus). */
export const MAX_POINTS_PER_LEVEL = Math.ceil((41 * 41) / 22) * 10 + 25 + 100 + 200;

/** Why a regular game's score can't go on the points leaderboard, or null if it can. */
export function scoreBlock(score: number, speed: Speed, cats: number): 'no score' | 'no cats' | 'too slow' | null {
  if (score <= 0) return 'no score';
  if (cats < 1) return 'no cats';
  const cap = SCORE_CAP[speed];
  if (cap !== undefined && score > cap) return 'too slow';
  return null;
}

/** The next faster speed, for "try again with faster cats". */
export function fasterSpeed(speed: Speed): Speed {
  return SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(speed) + 1)];
}
