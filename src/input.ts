import type { Dir } from './maze';

const KEYS: Record<string, Dir> = {
  ArrowUp: 0, KeyW: 0,
  ArrowRight: 1, KeyD: 1,
  ArrowDown: 2, KeyS: 2,
  ArrowLeft: 3, KeyA: 3,
};

export interface InputHandlers {
  onDir: (d: Dir) => void;
  onPause: () => void;
  onFullscreen: () => void;
}

export function bindInput(swipeArea: HTMLElement, dpad: HTMLElement, h: InputHandlers) {
  window.addEventListener('keydown', (e) => {
    if (e.code in KEYS) {
      e.preventDefault();
      h.onDir(KEYS[e.code]);
    } else if (e.code === 'Escape' || e.code === 'KeyP') {
      h.onPause();
    } else if (e.code === 'KeyF') {
      h.onFullscreen();
    }
  });

  // Swipe: each 24px of travel counts as a swipe, so a finger can steer
  // continuously without lifting.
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
    h.onDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
    sx = e.clientX;
    sy = e.clientY;
  });
  const end = () => { active = false; };
  swipeArea.addEventListener('pointerup', end);
  swipeArea.addEventListener('pointercancel', end);

  dpad.querySelectorAll<HTMLButtonElement>('[data-dir]').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      h.onDir(Number(btn.dataset.dir) as Dir);
    });
  });
}
