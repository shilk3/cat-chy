import './style.css';
import type { Dir } from './maze';
import { CAT_COLORS, type Game, newGame, steer, update } from './game';
import { bindInput } from './input';
import { render, shouldTranspose } from './render';
import { type Settings, loadBest, loadSettings, saveBest, saveSettings } from './settings';

const canvas = document.getElementById('board') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const stage = document.getElementById('stage')!;
const overlay = document.getElementById('overlay')!;
const hudLevel = document.getElementById('hud-level')!;
const hudLives = document.getElementById('hud-lives')!;
const hudScore = document.getElementById('hud-score')!;

let settings: Settings = loadSettings();
let game: Game | null = null;
let paused = true;
let cssW = 0;
let cssH = 0;

function resize() {
  const r = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  cssW = r.width;
  cssH = r.height;
  canvas.width = Math.round(r.width * dpr);
  canvas.height = Math.round(r.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function seg<T extends string | number | boolean>(
  name: string, key: keyof Settings, options: [T, string][],
) {
  const cur = settings[key];
  return `<div class="setting"><div class="name">${name}</div><div class="seg" data-key="${key}">${options
    .map(([v, label]) => `<button data-val="${v}" class="${v === cur ? 'on' : ''}">${label}</button>`)
    .join('')}</div></div>`;
}

function showOverlay(html: string) {
  overlay.innerHTML = `<div class="panel">${html}</div>`;
  overlay.classList.remove('hidden');
  overlay.scrollTop = 0;
  document.getElementById('app')!.classList.add('menu-open');
}

function hideOverlay() {
  overlay.classList.add('hidden');
  document.getElementById('app')!.classList.remove('menu-open');
}

function showMenu() {
  paused = true;
  showOverlay(`
    <h1>Cat<span>-chy</span></h1>
    <p>Get the mouse to the flag. Hide in mouse holes: cats can't get in.</p>
    <button class="btn" data-act="play">Play</button>
    <button class="btn secondary" data-act="daily">Daily Maze</button>
    <div class="settings">
      ${seg('Cats', 'cats', [[1, '1'], [2, '2'], [3, '3'], [4, '4']])}
      ${seg('Cat speed', 'speed', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']])}
      ${seg('Maze size', 'size', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']])}
      ${seg('Fog of war', 'fog', [[false, 'Off'], [true, 'On']])}
    </div>
    <div class="legend">
      <span><i style="background:${CAT_COLORS.chaser}"></i>Chaser</span>
      <span><i style="background:${CAT_COLORS.prowler}"></i>Prowler</span>
      <span><i style="background:${CAT_COLORS.ambusher}"></i>Ambusher</span>
      <span><i style="background:#7bd389"></i>Catnip</span>
    </div>
    <p style="margin-top:14px;font-size:13px">Best: ${loadBest()} · Arrows/WASD, swipe, or the pad</p>
  `);
}

function showPause() {
  if (!game || game.phase === 'gameOver') return;
  paused = true;
  showOverlay(`
    <h2>Paused</h2>
    <button class="btn" data-act="resume">Resume</button>
    <button class="btn secondary" data-act="menu">Quit to menu</button>
  `);
}

function showGameOver(g: Game) {
  paused = true;
  const best = loadBest();
  const isBest = g.score > best;
  if (isBest) saveBest(g.score);
  showOverlay(`
    <h2>Game over</h2>
    <div class="big-score">${g.score}</div>
    <p>${isBest ? 'New best!' : `Best: ${best}`} · Reached level ${g.level}${g.daily ? ' · Daily maze' : ''}</p>
    <button class="btn" data-act="${g.daily ? 'daily' : 'play'}">Play again</button>
    <button class="btn secondary" data-act="menu">Menu</button>
  `);
}

function start(daily: boolean) {
  enterFullscreen();
  game = newGame(settings, daily);
  paused = false;
  hideOverlay();
}

overlay.addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  const btn = el.closest('button');
  if (!btn) return;
  const segEl = btn.closest<HTMLElement>('.seg');
  if (segEl) {
    const key = segEl.dataset.key as keyof Settings;
    const raw = btn.dataset.val!;
    const val = raw === 'true' ? true : raw === 'false' ? false : /^\d+$/.test(raw) ? Number(raw) : raw;
    settings = { ...settings, [key]: val };
    saveSettings(settings);
    segEl.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
    return;
  }
  switch (btn.dataset.act) {
    case 'play': start(false); break;
    case 'daily': start(true); break;
    case 'resume': enterFullscreen(); paused = false; hideOverlay(); break;
    case 'menu': game = null; showMenu(); break;
  }
});

// On a computer (mouse/trackpad), go fullscreen automatically when play
// starts or resumes. Browsers only allow this right after a click or key
// press, so it can't happen on page load. Phones keep the normal view
// (iPhone Safari has no fullscreen; Add to Home Screen gives that look).
const isComputer = matchMedia('(pointer: fine) and (hover: hover)').matches;
function enterFullscreen() {
  if (!isComputer || !document.fullscreenEnabled || document.fullscreenElement) return;
  document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { /* refused */ });
}
function toggleFullscreen() {
  if (!document.fullscreenEnabled) return;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}
// Esc leaves fullscreen (the browser handles that key), so pause the game.
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && game && !paused) showPause();
});

document.getElementById('pause-btn')!.addEventListener('click', () => {
  if (paused && game && game.phase !== 'gameOver') { enterFullscreen(); paused = false; hideOverlay(); } else showPause();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && !paused) showPause();
});

bindInput(stage, document.getElementById('dpad')!, {
  // On a sideways (transposed) board, screen up = logical west, etc.
  onDir: (d) => { if (game && !paused) steer(game, shouldTranspose(cssW, cssH) ? (3 - d) as Dir : d); },
  onFullscreen: toggleFullscreen,
  onPause: () => (paused ? game && game.phase !== 'gameOver' && (paused = false, hideOverlay()) : showPause()),
});

function handleEvents(g: Game) {
  for (const ev of g.events) {
    if (ev === 'caught' && 'vibrate' in navigator) navigator.vibrate?.(120);
    if (ev === 'gameOver') showGameOver(g);
  }
  g.events.length = 0;
}

function updateHud(g: Game | null) {
  hudLevel.textContent = String(g?.level ?? 1);
  hudLives.textContent = '♥'.repeat(Math.max(0, g?.lives ?? 3));
  hudScore.textContent = String(g?.score ?? 0);
}

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (game) {
    if (!paused) {
      update(game, dt);
      handleEvents(game);
    }
    render(game, ctx, cssW, cssH, shouldTranspose(cssW, cssH));
  } else {
    ctx.fillStyle = '#1b1626';
    ctx.fillRect(0, 0, cssW, cssH);
  }
  updateHud(game);
  requestAnimationFrame(frame);
}

showMenu();
requestAnimationFrame(frame);
