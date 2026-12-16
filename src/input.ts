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
  /** The latest press has been held long enough to mean "run to the wall". */
  onRun: () => void;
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
      if (held.some((x) => x.id === id)) h.onRun();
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

  window.addEventListener('keydown', (e) => {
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

  // Swipe: each 24px of travel counts as a swipe, so a finger can steer
  // continuously without lifting. Keeping the finger down holds the direction.
  let sx = 0;
  let sy = 0;
  let active = false;
  const threshold = 24;
  swipeArea.addEventListener('pointerdown', (e) => {
    active = true;
    sx = e.clientX;
    sy = e.clientY;
  });
  swipeArea.addEventListener('pointermove', (e) => {
    if (!active) return;
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return;
    press('swipe', Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
    sx = e.clientX;
    sy = e.clientY;
  });
  const end = () => {
    active = false;
    release('swipe');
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
