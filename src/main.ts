import './style.css';
import type { Dir } from './maze';
import { CAT_COLORS, type Game, dailyKey, hold, newGame, run, steer, update } from './game';
import { type BoardKind, type Entry, type Run, escapeHtml, fetchTop, formatTime, loadName, saveName, submitRun } from './leaderboard';
import { bindInput } from './input';
import { render, shouldTranspose } from './render';
import { type Settings, fasterSpeed, loadBest, loadSettings, saveBest, saveSettings, scoreBlock } from './settings';

const canvas = document.getElementById('board') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const stage = document.getElementById('stage')!;
const overlay = document.getElementById('overlay')!;
const hudLevel = document.getElementById('hud-level')!;
const hudLives = document.getElementById('hud-lives')!;
const hudScore = document.getElementById('hud-score')!;
const hudLivesLabel = document.getElementById('hud-lives-label')!;
const hudScoreLabel = document.getElementById('hud-score-label')!;

let settings: Settings = loadSettings();
/** Mouse or trackpad, as opposed to a touch screen. */
const isComputer = matchMedia('(pointer: fine) and (hover: hover)').matches;
let game: Game | null = null;
/** The local date a regular game started on: its points count for that day's leaderboard. */
let gameDay = dailyKey();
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
// Track the stage itself: it changes size when the window does, and also
// when the d-pad shows or hides around menus.
const stageObserver = new ResizeObserver(resize);
stageObserver.observe(stage);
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
    <p>Get the mouse to the flag. Mouse holes let you pop through walls, but cats can't follow.</p>
    <button class="btn" data-act="play">Play</button>
    <button class="btn secondary" data-act="daily">Daily Maze</button>
    <button class="btn secondary" data-act="board">Leaderboards</button>
    <div class="settings">
      ${seg('Number of cats', 'cats', [[1, '1'], [2, '2'], [3, '3'], [4, '4']])}
      ${seg('Cat speed', 'speed', [
        ['slowest', 'Slowest'], ['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast'], ['fastest', 'Fastest'],
      ])}
      ${seg('Maze size', 'size', [
        ['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'],
        ...(isComputer ? [['fit', 'Fit screen'] as [string, string]] : []),
      ])}
      ${seg('Fog of war', 'fog', [['off', 'Off'], ['spotlight', 'Spotlight'], ['classic', 'Classic']])}
      ${seg('Mouse holes', 'holes', [[true, 'On'], [false, 'Off']])}
      ${seg('Show cheese', 'hideCheese', [[false, 'Always'], [true, 'When close']])}
      ${seg('Show catnip', 'hideCatnip', [[false, 'Always'], [true, 'When close']])}
      ${seg('Show cats', 'hideCats', [[false, 'Always'], [true, 'When close']])}
    </div>
    <div class="legend">
      <span><i style="background:${CAT_COLORS.chaser}"></i>Chaser</span>
      <span><i style="background:${CAT_COLORS.prowler}"></i>Prowler</span>
      <span><i style="background:${CAT_COLORS.ambusher}"></i>Ambusher</span>
      <span><i style="background:#7bd389"></i>Catnip</span>
    </div>
    <p style="margin-top:14px;font-size:13px">Best: ${loadBest()} · Tap or swipe to step, hold to run</p>
  `);
}

function showPause() {
  if (!game || game.phase === 'gameOver' || game.phase === 'finished') return;
  paused = true;
  showOverlay(`
    <h2>Paused</h2>
    <button class="btn" data-act="resume">Resume</button>
    <button class="btn secondary" data-act="menu">Quit to menu</button>
  `);
}

const SPEED_NAMES: Record<string, string> = {
  slowest: 'Slowest', slow: 'Slow', normal: 'Normal', fast: 'Fast', fastest: 'Fastest',
};

function showGameOver(g: Game) {
  paused = true;
  const best = loadBest();
  const isBest = g.score > best;
  if (isBest) saveBest(g.score);
  const { speed, cats } = g.settings;
  const block = scoreBlock(g.score, speed, cats);
  let board = '';
  if (block === 'too slow') {
    pending = null;
    // Deliberately doesn't say where the limit is, so nobody aims just under it.
    board = `<p class="note">Wow, ${g.score} points with the ${SPEED_NAMES[speed].toLowerCase()} cats! To save your score
      you need to have another go with ${SPEED_NAMES[fasterSpeed(speed)].toLowerCase()} cats.</p>
      <button class="btn" data-act="faster">Play with ${SPEED_NAMES[fasterSpeed(speed)]} cats</button>`;
  } else if (!block) {
    pending = { kind: 'points', day: gameDay, score: g.score, level: g.level, speed, cats };
    board = `${nameFormHtml()}<div id="board-slot">${boardHtml('points', null)}</div>`;
  }
  showOverlay(`
    <h2>Game over</h2>
    <div class="big-score">${g.score}</div>
    <p>${isBest ? 'New best!' : `Best: ${best}`} · Reached level ${g.level}</p>
    ${board}
    <button class="btn${block === 'too slow' ? ' secondary' : ''}" data-act="play">Play again</button>
    <button class="btn secondary" data-act="menu">Menu</button>
  `);
  if (!block) loadBoardInto('points', gameDay);
}

function start(daily: boolean) {
  // 'Fit screen' is a computer option; elsewhere fall back to Large.
  const s = settings.size === 'fit' && !isComputer ? { ...settings, size: 'large' as const } : settings;
  game = newGame(s, daily, { w: cssW, h: cssH });
  gameDay = dailyKey();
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
    case 'resume': paused = false; hideOverlay(); break;
    case 'menu': game = null; showMenu(); break;
    case 'board': showLeaderboard('time'); break;
    case 'board-points': showLeaderboard('points'); break;
    case 'faster':
      settings = { ...settings, speed: fasterSpeed(settings.speed) };
      saveSettings(settings);
      start(false);
      break;
  }
});

document.getElementById('pause-btn')!.addEventListener('click', () => {
  if (paused && game && !['gameOver', 'finished'].includes(game.phase)) { paused = false; hideOverlay(); } else showPause();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && !paused) showPause();
});

// On a sideways (transposed) board, screen up = logical west, etc.
const toBoard = (d: Dir): Dir => (shouldTranspose(cssW, cssH) ? ((3 - d) as Dir) : d);

bindInput(stage, document.getElementById('dpad')!, {
  onDir: (d) => { if (game && !paused) steer(game, toBoard(d)); },
  onHold: (d) => { if (game) hold(game, d === null ? null : toBoard(d)); },
  onRun: (d) => { if (game && !paused) run(game, toBoard(d)); },
  onPause: () => (paused ? game && !['gameOver', 'finished'].includes(game.phase) && (paused = false, hideOverlay()) : showPause()),
});

function handleEvents(g: Game) {
  for (const ev of g.events) {
    if (ev === 'caught' && 'vibrate' in navigator) navigator.vibrate?.(120);
    if (ev === 'gameOver') showGameOver(g);
    if (ev === 'dailyDone') setTimeout(() => showDailyDone(g), 900);
  }
  g.events.length = 0;
}

// ---- Daily leaderboards ----

function boardHtml(kind: BoardKind, list: Entry[] | null, me?: string) {
  if (!list) return '<ol class="board"><li class="empty">Loading…</li></ol>';
  if (!list.length) {
    return `<ol class="board"><li class="empty">No ${kind === 'time' ? 'times' : 'scores'} yet today. Be the first!</li></ol>`;
  }
  return `<ol class="board">${list
    .map((e, i) => `<li class="${me && e.name.toLowerCase() === me.toLowerCase() ? 'me' : ''}">
      <span class="pos">${i + 1}</span><span class="who">${escapeHtml(e.name)}</span>
      <span>${kind === 'time' ? formatTime(e.ms ?? 0) : e.score}</span></li>`)
    .join('')}</ol>`;
}

async function loadBoardInto(kind: BoardKind, day: string, me?: string) {
  if (!overlay.querySelector('#board-slot')) return;
  let html: string;
  try {
    html = boardHtml(kind, await fetchTop(kind, day), me);
  } catch {
    html = '<p class="msg">Couldn\u2019t load the leaderboard. Check your connection.</p>';
  }
  const slot = overlay.querySelector('#board-slot');
  if (slot) slot.innerHTML = html;
}

function nameFormHtml() {
  return `
    <form class="name-form" id="name-form" autocomplete="off">
      <input id="player-name" maxlength="12" placeholder="Nickname" value="${escapeHtml(loadName())}"
        aria-label="Nickname for the leaderboard" enterkeyhint="send" />
      <button class="btn" type="submit">Save</button>
    </form>
    <p class="hint">Use a nickname, not your real name.</p>
    <p class="msg" id="save-msg"></p>`;
}

function showLeaderboard(kind: BoardKind) {
  paused = true;
  const day = dailyKey();
  const tab = (k: BoardKind, act: string, label: string) =>
    `<button data-act="${act}" class="${k === kind ? 'on' : ''}">${label}</button>`;
  showOverlay(`
    <h2>Today\u2019s leaderboards</h2>
    <div class="tabs">${tab('time', 'board', 'Daily Maze')}${tab('points', 'board-points', 'Top points')}</div>
    <p>${kind === 'time' ? 'Fastest escapes from today\u2019s Daily Maze.' : 'Highest scores from today\u2019s games.'}</p>
    <div id="board-slot">${boardHtml(kind, null)}</div>
    <button class="btn" data-act="${kind === 'time' ? 'daily' : 'play'}">${kind === 'time' ? 'Play the Daily Maze' : 'Play'}</button>
    <button class="btn secondary" data-act="menu">Back</button>
  `);
  loadBoardInto(kind, day);
}

/** The run the nickname form will save. */
let pending: Run | null = null;

function showDailyDone(g: Game) {
  paused = true;
  const ms = Math.round(g.levelTime * 1000);
  pending = { kind: 'time', day: g.dailyKey!, ms };
  showOverlay(`
    <h2>You escaped!</h2>
    <div class="big-score">${formatTime(ms)}</div>
    ${nameFormHtml()}
    <div id="board-slot">${boardHtml('time', null)}</div>
    <button class="btn" data-act="daily">Try again</button>
    <button class="btn secondary" data-act="menu">Menu</button>
  `);
  loadBoardInto('time', pending.day);
}

overlay.addEventListener('submit', async (e) => {
  e.preventDefault();
  const run = pending;
  if (!run) return;
  const input = overlay.querySelector<HTMLInputElement>('#player-name')!;
  const msg = overlay.querySelector('#save-msg')!;
  const name = input.value.trim().replace(/\s+/g, ' ');
  if (!name) {
    msg.textContent = 'Type a nickname first.';
    return;
  }
  const form = overlay.querySelector<HTMLFormElement>('#name-form')!;
  form.querySelectorAll('input,button').forEach((el) => ((el as HTMLInputElement).disabled = true));
  msg.textContent = 'Saving…';
  const res = await submitRun(run, name);
  if (!res.ok) {
    msg.textContent = res.message;
    form.querySelectorAll('input,button').forEach((el) => ((el as HTMLInputElement).disabled = false));
    return;
  }
  saveName(name);
  form.remove();
  overlay.querySelector('.hint')?.remove();
  msg.textContent = res.rank ? `Saved! You're #${res.rank} today.` : 'Saved!';
  (msg as HTMLElement).style.color = 'var(--accent2)';
  const slot = overlay.querySelector('#board-slot');
  if (slot) slot.innerHTML = boardHtml(run.kind, res.top, name);
  pending = null;
});

function updateHud(g: Game | null) {
  hudLevel.textContent = String(g?.level ?? 1);
  if (g?.daily) {
    // The Daily Maze is timed, with unlimited retries.
    hudLivesLabel.textContent = 'Lives';
    hudLives.textContent = '∞';
    hudScoreLabel.textContent = 'Time';
    hudScore.textContent = formatTime(g.levelTime * 1000);
    return;
  }
  hudLivesLabel.textContent = 'Lives';
  hudScoreLabel.textContent = 'Score';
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
  // Dev-only hook for automated checks; stripped from production builds.
  if (import.meta.env.DEV) (window as unknown as { __game: Game | null }).__game = game;
  requestAnimationFrame(frame);
}

showMenu();
requestAnimationFrame(frame);
