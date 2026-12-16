import type { Dir } from './maze';

const KEYS: Record<string, Dir> = {
  ArrowUp: 0, KeyW: 0,
  ArrowRight: 1, KeyD: 1,
  ArrowDown: 2, KeyS: 2,
  ArrowLeft: 3, KeyA: 3,
};

export interface InputHandlers {
  /** A direction was pressed (queue a move or turn). */
  onDir: (d: Dir) => void;
  /** The direction currently held down, or null when nothing is held. */
  onHold: (d: Dir | null) => void;
  /** The press in direction d is being held: run to the wall. */
  onRun: (d: Dir) => void;
  onPause: () => void;
}

export function bindInput(swipeArea: HTMLElement, dpad: HTMLElement, h: InputHandlers) {
  // Every held source (a key, a d-pad button, a finger) in press order; the
  // most recent one wins, and releasing it falls back to the one before.
  // A quick press moves one space; holding it past HOLD_MS means run.
  const HOLD_MS = 200;
  const held: { src: string; d: Dir; id: number }[] = [];
  let pressId = 0;
  const press = (src: string, d: Dir) => {
    const i = held.findIndex((x) => x.src === src);
    if (i >= 0) held.splice(i, 1);
    const id = ++pressId;
    held.push({ src, d, id });
    h.onDir(d);
    h.onHold(d);
    setTimeout(() => {
      if (held.some((x) => x.id === id)) h.onRun(d);
    }, HOLD_MS);
  };
  const release = (src: string) => {
    const i = held.findIndex((x) => x.src === src);
    if (i < 0) return;
    held.splice(i, 1);
    h.onHold(held.length ? held[held.length - 1].d : null);
  };
  const releaseAll = () => {
    held.length = 0;
    h.onHold(null);
  };

  const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
  window.addEventListener('keydown', (e) => {
    if (typing(e)) return; // e.g. entering a leaderboard name
    if (e.code in KEYS) {
      e.preventDefault();
      if (!e.repeat) press(e.code, KEYS[e.code]);
    } else if (e.code === 'Escape' || e.code === 'KeyP') {
      h.onPause();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code in KEYS) release(e.code);
  });
  window.addEventListener('blur', releaseAll);

  // Swipe: 24px of travel makes a swipe; changing direction mid-drag makes
  // another, so a finger can steer without lifting. A swipe is one step. It becomes a run only
  // when the finger comes to rest on the screen afterwards: a quick swipe is
  // still moving when it lifts, however long the finger was down.
  const SWIPE_THRESHOLD = 24;
  const STILL_PX = 6; // jitter allowed while "resting"
  const STILL_MS = 160; // resting this long after a swipe means run
  let sx = 0;
  let sy = 0;
  let lastX = 0;
  let lastY = 0;
  let active = false;
  let swipeDir: Dir | null = null;
  let stillTimer: ReturnType<typeof setTimeout> | undefined;
  const armRun = () => {
    clearTimeout(stillTimer);
    stillTimer = setTimeout(() => {
      if (active && swipeDir !== null) h.onRun(swipeDir);
    }, STILL_MS);
  };
  swipeArea.addEventListener('pointerdown', (e) => {
    active = true;
    swipeDir = null;
    sx = lastX = e.clientX;
    sy = lastY = e.clientY;
  });
  swipeArea.addEventListener('pointermove', (e) => {
    if (!active) return;
    if (Math.hypot(e.clientX - lastX, e.clientY - lastY) > STILL_PX) {
      lastX = e.clientX;
      lastY = e.clientY;
      if (swipeDir !== null) armRun(); // still moving: restart the rest timer
    }
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_THRESHOLD) return;
    const d: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
    sx = e.clientX;
    sy = e.clientY;
    if (d === swipeDir) return; // the same swipe carrying on, not a new one
    swipeDir = d;
    h.onDir(d); // one step (no hold: holding a swipe means resting, above)
    armRun();
  });
  const end = () => {
    active = false;
    swipeDir = null;
    clearTimeout(stillTimer);
  };
  swipeArea.addEventListener('pointerup', end);
  swipeArea.addEventListener('pointercancel', end);

  dpad.querySelectorAll<HTMLButtonElement>('[data-dir]').forEach((btn) => {
    const src = `pad${btn.dataset.dir}`;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.setPointerCapture?.(e.pointerId);
      press(src, Number(btn.dataset.dir) as Dir);
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      btn.addEventListener(ev, () => release(src));
    }
  });
}
