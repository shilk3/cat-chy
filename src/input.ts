import type { Dir } from './maze';

/** Matched against both e.key and e.code, so any arrow keys count (including number-pad arrows and older browsers' names). */
const KEYS: Record<string, Dir> = {
  ArrowUp: 0, Up: 0, KeyW: 0, Numpad8: 0,
  ArrowRight: 1, Right: 1, KeyD: 1, Numpad6: 1,
  ArrowDown: 2, Down: 2, KeyS: 2, Numpad2: 2,
  ArrowLeft: 3, Left: 3, KeyA: 3, Numpad4: 3,
};
const keyDir = (e: KeyboardEvent): Dir | undefined => KEYS[e.key] ?? KEYS[e.code];
/** One name per physical key, so its keyup matches its keydown. */
const keySrc = (e: KeyboardEvent) => `key:${e.code || e.key}`;

export interface InputHandlers {
  /** A direction was pressed (queue a move or turn). */
  onDir: (d: Dir) => void;
  /** The direction currently held down, or null when nothing is held. */
  onHold: (d: Dir | null) => void;
  /** The press in direction d is being held: run to the wall. */
  onRun: (d: Dir) => void;
  onPause: () => void;
}

export function bindInput(stickArea: HTMLElement, dpad: HTMLElement, h: InputHandlers) {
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
  // Capture phase on the whole document, so a focused button or the canvas can't swallow the keys.
  document.addEventListener('keydown', (e) => {
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return; // e.g. entering a leaderboard name
    const d = keyDir(e);
    if (d !== undefined) {
      e.preventDefault();
      if (!held.some((x) => x.src === keySrc(e))) press(keySrc(e), d);
    } else if (e.key === 'Escape' || e.code === 'KeyP' || e.key === 'p' || e.key === 'P') {
      h.onPause();
    }
  }, true);
  document.addEventListener('keyup', (e) => {
    if (keyDir(e) !== undefined) release(keySrc(e));
  }, true);
  window.addEventListener('blur', releaseAll);

  // Thumb stick: it appears wherever a finger (or mouse button) goes down,
  // and that spot is its centre until the finger lifts. Pushing it works like
  // holding a key: a quick flick is one step, holding it runs. Sliding round
  // to another direction turns; easing back to the centre lets go.
  const DEAD_ZONE = 16; // px from the centre before the stick counts as pushed
  const RELEASE_ZONE = 10; // back inside this, it counts as let go
  const MAX_REACH = 48; // how far the knob travels on screen
  const SWITCH_RATIO = 1.3; // the other axis must lead by this much to turn, so diagonals don't flicker
  const stick = document.createElement('div');
  stick.className = 'stick';
  stick.innerHTML = '<div class="knob"></div>';
  stickArea.appendChild(stick);
  const knob = stick.firstElementChild as HTMLElement;
  let pointer: number | null = null;
  let cx = 0;
  let cy = 0;
  let stickDir: Dir | null = null;

  const placeStick = (dx: number, dy: number) => {
    const len = Math.hypot(dx, dy);
    const k = len > MAX_REACH ? MAX_REACH / len : 1;
    knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
  };
  stickArea.addEventListener('pointerdown', (e) => {
    if (pointer !== null || (e.target as HTMLElement).closest('#overlay')) return;
    pointer = e.pointerId;
    stickArea.setPointerCapture?.(e.pointerId);
    const r = stickArea.getBoundingClientRect();
    cx = e.clientX;
    cy = e.clientY;
    stick.style.left = `${cx - r.left}px`;
    stick.style.top = `${cy - r.top}px`;
    placeStick(0, 0);
    stick.classList.add('on');
  });
  stickArea.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer) return;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    placeStick(dx, dy);
    const len = Math.hypot(dx, dy);
    if (len < (stickDir === null ? DEAD_ZONE : RELEASE_ZONE)) {
      if (stickDir !== null) {
        stickDir = null;
        release('stick');
      }
      return;
    }
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    const horizontal = stickDir === null ? ax > ay
      : stickDir === 1 || stickDir === 3 ? ay < ax * SWITCH_RATIO : ax > ay * SWITCH_RATIO;
    const d: Dir = horizontal ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
    if (d === stickDir) return;
    stickDir = d;
    press('stick', d);
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    stickDir = null;
    release('stick');
    stick.classList.remove('on');
  };
  stickArea.addEventListener('pointerup', end);
  stickArea.addEventListener('pointercancel', end);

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
