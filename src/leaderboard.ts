/** Client for the daily leaderboards (a Neon Function, see server/). */
export const LEADERBOARD_URL = 'https://br-royal-hat-avigb479-leaderboard.compute.c-11.us-east-1.aws.neon.tech/';

/**
 * time / dailyPoints: today's Daily Maze, fastest and most points.
 * week / allTime: best scores from regular games.
 */
export type BoardKind = 'time' | 'dailyPoints' | 'week' | 'allTime';
export interface Entry { name: string; ms?: number; score?: number }

/** A finished run ready to save: a Daily Maze time, or a regular game's points. */
export type Run =
  | { kind: 'time'; day: string; ms: number; score: number }
  | { kind: 'points'; day: string; score: number; level: number; speed: string; cats: number };

const ERRORS: Record<string, string> = {
  name: 'Please pick a different nickname: letters, numbers and spaces, up to 12, and nothing rude.',
  'too fast': "That time doesn't look possible, so it wasn't saved.",
  'bad score': "That score doesn't look possible, so it wasn't saved.",
  'too slow': 'Scores that high need faster cats to go on the leaderboard.',
  'too many': "You've saved lots of times today. Try again tomorrow!",
  'bad day': 'That Daily Maze is over. Try today\u2019s!',
};

export async function fetchTop(kind: BoardKind, day: string): Promise<Entry[]> {
  const res = await fetch(`${LEADERBOARD_URL}?kind=${kind}&day=${encodeURIComponent(day)}`);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error);
  return data.top;
}

export async function submitRun(run: Run, name: string):
  Promise<{ ok: true; rank: number | null; pointsRank?: number | null; allTimeRank?: number | null; top: Entry[] }
    | { ok: false; message: string }> {
  try {
    const res = await fetch(LEADERBOARD_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...run, name }),
    });
    const data = await res.json();
    if (data.ok) return data;
    return { ok: false, message: ERRORS[data.error] ?? 'Something went wrong saving that.' };
  } catch {
    return { ok: false, message: "Couldn't reach the leaderboard. Check your connection and try again." };
  }
}

/** 83456 -> "1:23.4" */
export function formatTime(ms: number): string {
  const tenths = Math.floor(ms / 100);
  const m = Math.floor(tenths / 600);
  const s = Math.floor((tenths % 600) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${tenths % 10}`;
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const NAME_KEY = 'catchy.name';
export function loadName(): string {
  try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; }
}
export function saveName(name: string) {
  try { localStorage.setItem(NAME_KEY, name); } catch { /* ignore */ }
}
