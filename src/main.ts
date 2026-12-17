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
const hudLevelLabel = document.getElementById('hud-level-label')!;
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
  // On a computer, the main button is ready for Enter or Space.
  if (isComputer) overlay.querySelector<HTMLElement>('.btn[data-act]')?.focus({ preventScroll: true });
}

function hideOverlay() {
  overlay.classList.add('hidden');
  document.getElementById('app')!.classList.remove('menu-open');
  // Don't leave the clicked menu button focused behind the game, where key presses could reach it.
  (document.activeElement as HTMLElement | null)?.blur?.();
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
      ${seg('Mouse holes', 'holes', [['off', 'Off'], ['some', 'Some'], ['lots', 'Lots']])}
      ${seg('Jumping cats', 'jumpCats', [[false, 'Off'], [true, 'On']])}
      <div id="jump-freq" ${settings.jumpCats ? '' : 'hidden'}>
        ${seg('How often cats jump', 'jumpFreq', [['rare', 'Rarely'], ['sometimes', 'Sometimes'], ['often', 'Often']])}
      </div>
      ${seg('Show cheese', 'hideCheese', [[false, 'Always'], [true, 'When close']])}
      ${seg('Show catnip', 'hideCatnip', [[false, 'Always'], [true, 'When close']])}
      ${seg('Show cats', 'hideCats', [[false, 'Always'], [true, 'When close']])}
    </div>
    <div class="guide">
      <h3>Meet the cats</h3>
      <div class="guide-row">${catIcon(CAT_COLORS.chaser)}<p><b>Chaser</b> (orange) always runs straight at you by the shortest way.</p></div>
      <div class="guide-row">${catIcon(CAT_COLORS.prowler)}<p><b>Prowler</b> (purple) wanders about until it sniffs you out from a few steps away, then gives chase.</p></div>
      <div class="guide-row">${catIcon(CAT_COLORS.ambusher)}<p><b>Ambusher</b> (blue) tries to get ahead of you and cut you off. Up close, it chases you directly.</p></div>
      <p class="guide-note">Cats join in one at a time at the start of each level, and every two levels another cat comes along.</p>
      <h3>Catnip</h3>
      <div class="guide-row">${catnipIcon()}<p>Grab the green catnip and every cat goes dizzy for 5 seconds: they wobble, slow right down and can’t catch you. Worth 25 points.</p></div>
      <h3>Points</h3>
      <p class="guide-note">Cheese 10 · Catnip 25 · Flag 100, plus a bonus for getting there fast.</p>
    </div>
    <p style="margin-top:14px;font-size:13px">Best: ${loadBest()} · ${isComputer ? 'Arrow keys' : 'Touch anywhere for a thumb stick'}: flick to step, hold to run</p>
  `);
}

/** Little pictures for the guide, drawn like the cats and catnip in the maze. */
function catIcon(color: string) {
  return `<svg class="guide-icon" viewBox="-20 -22 40 40" aria-hidden="true">
    <path d="M-15 -3 L-13 -19 L-4 -12 Z M15 -3 L13 -19 L4 -12 Z" fill="${color}"/>
    <circle r="14.5" fill="${color}"/>
    <ellipse cx="-6" cy="-2" rx="3" ry="3.8" fill="#fff6b0"/><ellipse cx="6" cy="-2" rx="3" ry="3.8" fill="#fff6b0"/>
    <ellipse cx="-6" cy="-2" rx="0.9" ry="3" fill="#111"/><ellipse cx="6" cy="-2" rx="0.9" ry="3" fill="#111"/>
    <path d="M-1.7 4.3 H1.7 L0 6.5 Z" fill="#ff9fb5"/>
  </svg>`;
}

function catnipIcon() {
  const leaf = (a: number) => `<ellipse cx="${Math.cos(a) * 6}" cy="${Math.sin(a) * 6}" rx="6" ry="3"
    transform="rotate(${(a * 180) / Math.PI} ${Math.cos(a) * 6} ${Math.sin(a) * 6})" fill="#7bd389"/>`;
  return `<svg class="guide-icon" viewBox="-16 -16 32 32" aria-hidden="true">
    ${[0, 1, 2].map((i) => leaf(-Math.PI / 2 + (i * 2 * Math.PI) / 3)).join('')}
    <circle r="2.4" fill="#3c8d52"/>
  </svg>`;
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
    board = `${nameFormHtml()}<div class="setting"><div class="name">Top scores this week</div></div><div id="board-slot">${boardHtml('week', null)}</div>`;
  }
  showOverlay(`
    <h2>Game over</h2>
    <div class="big-score">${g.score}</div>
    <p>${isBest ? 'New best!' : `Best: ${best}`} · Reached level ${g.level}</p>
    ${board}
    <button class="btn${block === 'too slow' ? ' secondary' : ''}" data-act="play">Play again</button>
    <button class="btn secondary" data-act="menu">Menu</button>
  `);
  if (!block) loadBoardInto('week', gameDay);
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
    // Jump frequency only matters with jumping cats on.
    overlay.querySelector<HTMLElement>('#jump-freq')?.toggleAttribute('hidden', !settings.jumpCats);
    return;
  }
  switch (btn.dataset.act) {
    case 'play': start(false); break;
    case 'daily': start(true); break;
    case 'resume': paused = false; hideOverlay(); break;
    case 'menu': game = null; showMenu(); break;
    case 'board': showLeaderboard('time'); break;
    case 'board-dailyPoints': showLeaderboard('dailyPoints'); break;
    case 'board-week': showLeaderboard('week'); break;
    case 'board-allTime': showLeaderboard('allTime'); break;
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
    const when = kind === 'week' ? 'this week' : kind === 'allTime' ? '' : 'today';
    return `<ol class="board"><li class="empty">No ${kind === 'time' ? 'times' : 'scores'} yet${when ? ` ${when}` : ''}. Be the first!</li></ol>`;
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

const BOARD_INFO: Record<BoardKind, string> = {
  time: 'Fastest escapes from today\u2019s Daily Maze.',
  dailyPoints: 'Most points in today\u2019s Daily Maze.',
  week: 'Best scores from regular games this week (Monday to Sunday).',
  allTime: 'Best scores from regular games, ever.',
};

function showLeaderboard(kind: BoardKind) {
  paused = true;
  const day = dailyKey();
  const tab = (k: BoardKind, label: string) =>
    `<button data-act="${k === 'time' ? 'board' : `board-${k}`}" class="${k === kind ? 'on' : ''}">${label}</button>`;
  const daily = kind === 'time' || kind === 'dailyPoints';
  showOverlay(`
    <h2>Leaderboards</h2>
    <div class="setting"><div class="name">Today\u2019s Daily Maze</div>
      <div class="tabs">${tab('time', 'Fastest')}${tab('dailyPoints', 'Most points')}</div></div>
    <div class="setting"><div class="name">Regular games</div>
      <div class="tabs">${tab('week', 'This week')}${tab('allTime', 'All time')}</div></div>
    <p>${BOARD_INFO[kind]}</p>
    <div id="board-slot">${boardHtml(kind, null)}</div>
    <button class="btn" data-act="${daily ? 'daily' : 'play'}">${daily ? 'Play the Daily Maze' : 'Play'}</button>
    <button class="btn secondary" data-act="menu">Back</button>
  `);
  loadBoardInto(kind, day);
}

/** The run the nickname form will save. */
let pending: Run | null = null;

function showDailyDone(g: Game) {
  paused = true;
  const ms = Math.round(g.levelTime * 1000);
  pending = { kind: 'time', day: g.dailyKey!, ms, score: g.score };
  showOverlay(`
    <h2>You escaped!</h2>
    <div class="big-score">${formatTime(ms)}</div>
    <p>${g.score} points</p>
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
  msg.textContent = savedMessage(run, res);
  (msg as HTMLElement).style.color = 'var(--accent2)';
  const slot = overlay.querySelector('#board-slot');
  if (slot) slot.innerHTML = boardHtml(run.kind === 'time' ? 'time' : 'week', res.top, name);
  pending = null;
});

function savedMessage(run: Run, res: { rank: number | null; pointsRank?: number | null; allTimeRank?: number | null }) {
  const places: string[] = [];
  if (run.kind === 'time') {
    if (res.rank) places.push(`#${res.rank} fastest today`);
    if (res.pointsRank) places.push(`#${res.pointsRank} for points today`);
  } else {
    if (res.rank) places.push(`#${res.rank} this week`);
    if (res.allTimeRank) places.push(`#${res.allTimeRank} of all time`);
  }
  return places.length ? `Saved! You're ${places.join(' and ')}.` : 'Saved!';
}

function updateHud(g: Game | null) {
  if (g?.daily) {
    // The Daily Maze is a single level, timed, with unlimited retries.
    hudLevelLabel.textContent = 'Points';
    hudLevel.textContent = String(g.score);
    hudLivesLabel.textContent = 'Lives';
    hudLives.textContent = '∞';
    hudScoreLabel.textContent = 'Time';
    hudScore.textContent = formatTime(g.levelTime * 1000);
    return;
  }
  hudLevelLabel.textContent = 'Level';
  hudLevel.textContent = String(g?.level ?? 1);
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
