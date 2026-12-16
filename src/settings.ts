export type Speed = 'slow' | 'normal' | 'fast';
/** 'fit' sizes the maze to the window (offered on computers). */
export type Size = 'small' | 'medium' | 'large' | 'fit';

/**
 * step: a tap moves one space; holding keeps moving, and letting go stops at
 * the next space. run: the mouse keeps running until it hits a wall.
 */
export type Movement = 'step' | 'run';

export interface Settings {
  movement: Movement;
  cats: number; // starting cat count, 1–4
  speed: Speed;
  size: Size;
  fog: boolean;
}

export const DEFAULT_SETTINGS: Settings = { movement: 'step', cats: 2, speed: 'normal', size: 'medium', fog: false };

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
export const CAT_SPEED: Record<Speed, number> = { slow: 0.5, normal: 0.62, fast: 0.76 };

const KEY = 'catchy.settings.v1';
const BEST_KEY = 'catchy.best.v1';

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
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
