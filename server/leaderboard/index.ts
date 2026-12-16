/**
 * Daily leaderboards, deployed as a Neon Function.
 *
 * Daily Maze (one run saves both its time and its points):
 *   GET  /?day=YYYY-MM-DD                  -> { top: [{ name, ms }] }     fastest, best per name, top 10
 *   GET  /?kind=dailyPoints&day=YYYY-MM-DD -> { top: [{ name, score }] }  most points
 *   POST / { day, name, ms, score }        -> { ok: true, rank, pointsRank, top } or { ok: false, error }
 *
 * Points from regular games:
 *   GET  /?kind=week&day=YYYY-MM-DD        -> { top: [{ name, score }] }  the Monday-to-Sunday week holding day
 *   GET  /?kind=allTime                    -> { top: [{ name, score }] }
 *   POST / { kind: 'points', day, name, score, level, speed, cats } -> { ok: true, rank, allTimeRank, top }
 *
 * DATABASE_URL is injected by Neon. IP_SALT (secret) and ALLOWED_ORIGINS
 * (comma-separated) are set on the deployment.
 */
import { createHash } from 'node:crypto';
import { maxDailyPoints, minDailyMs } from '../../src/game';
import { cleanName } from './names';
import { MAX_POINTS_PER_LEVEL, SPEEDS, type Speed, scoreBlock } from '../../src/settings';

/**
 * Runs one query over Neon's SQL-over-HTTP endpoint (what @neondatabase/serverless
 * does), keeping the bundle tiny. Values come back as text.
 */
async function sql(query: string, params: unknown[] = []): Promise<Record<string, string>[]> {
  const conn = process.env.DATABASE_URL!;
  const host = new URL(conn).hostname.replace(/^[^.]+\./, 'api.');
  const res = await fetch(`https://${host}/sql`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'Neon-Connection-String': conn,
      'Neon-Raw-Text-Output': 'true',
      'Neon-Array-Mode': 'false',
    },
    body: JSON.stringify({ query, params }),
  });
  if (!res.ok) throw new Error(`db ${res.status}: ${await res.text()}`);
  return (await res.json()).rows;
}
const ORIGINS = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const MAX_MS = 60 * 60 * 1000;
const MAX_SUBMITS_PER_DAY = 30;

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  return ORIGINS.includes(origin)
    ? {
        'access-control-allow-origin': origin,
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'content-type',
        vary: 'origin',
      }
    : {};
}

function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors(req) },
  });
}

/** A day is valid if it's "today" somewhere on Earth (UTC-12 to UTC+14). */
function validDay(day: unknown): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const t = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(t)) return false;
  const now = Date.now();
  return t >= now - 38 * 3600_000 && t <= now + 14 * 3600_000;
}

async function top(day: string) {
  const rows = await sql(
    `SELECT name, ms FROM (
       SELECT DISTINCT ON (lower(name)) name, ms, created_at
       FROM daily_times WHERE day = $1
       ORDER BY lower(name), ms, created_at
     ) best
     ORDER BY ms, created_at
     LIMIT 10`,
    [day],
  );
  return rows.map((r) => ({ name: r.name, ms: Number(r.ms) }));
}

/** Best score per name, top 10, from rows matching `where` (which may use $1). */
async function topScores(table: string, where: string, params: unknown[]) {
  const rows = await sql(
    `SELECT name, score FROM (
       SELECT DISTINCT ON (lower(name)) name, score, created_at
       FROM ${table} WHERE score IS NOT NULL AND ${where}
       ORDER BY lower(name), score DESC, created_at
     ) best
     ORDER BY score DESC, created_at
     LIMIT 10`,
    params,
  );
  return rows.map((r) => ({ name: r.name, score: Number(r.score) }));
}

const THIS_WEEK = `day BETWEEN $1::date - (extract(isodow FROM $1::date)::int - 1) AND $1::date + (7 - extract(isodow FROM $1::date)::int)`;
const weekTop = (day: string) => topScores('daily_scores', THIS_WEEK, [day]);
const allTimeTop = () => topScores('daily_scores', 'true', []);
const dailyPointsTop = (day: string) => topScores('daily_times', 'day = $1', [day]);

const rankOf = (board: { name: string }[], name: string) => {
  const i = board.findIndex((r) => r.name.toLowerCase() === name.toLowerCase());
  return i >= 0 ? i + 1 : null;
};

const isInt = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;

/** Checks a points submission; returns an error code or null. */
function badPoints(b: Record<string, unknown>): string | null {
  const { score, level, speed, cats } = b;
  if (!isInt(level, 1, 500) || !isInt(score, 1, 10_000_000) || !isInt(cats, 0, 4)) return 'bad score';
  if (typeof speed !== 'string' || !SPEEDS.includes(speed as Speed)) return 'bad score';
  if (score > level * MAX_POINTS_PER_LEVEL) return 'bad score';
  const block = scoreBlock(score, speed as Speed, cats);
  return block === 'too slow' ? 'too slow' : block ? 'bad score' : null;
}

function ipHashFor(req: Request, day: string) {
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  return createHash('sha256').update(`${process.env.IP_SALT ?? ''}|${day}|${ip}`).digest('hex');
}

const minCache = new Map<string, number>();

export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const kind = url.searchParams.get('kind') ?? 'time';
    if (kind === 'allTime') return json(req, { ok: true, top: await allTimeTop() });
    const day = url.searchParams.get('day');
    if (!validDay(day)) return json(req, { ok: false, error: 'bad day' }, 400);
    const board = kind === 'dailyPoints' ? await dailyPointsTop(day)
      : kind === 'week' || kind === 'points' ? await weekTop(day)
      : await top(day);
    return json(req, { ok: true, day, top: board });
  }

  if (req.method !== 'POST') return json(req, { ok: false, error: 'method' }, 405);
  if (!cors(req)['access-control-allow-origin']) return json(req, { ok: false, error: 'origin' }, 403);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(req, { ok: false, error: 'bad json' }, 400);
  }
  const { day, ms } = body;
  if (!validDay(day)) return json(req, { ok: false, error: 'bad day' }, 400);
  const name = cleanName(body.name);
  if (!name) return json(req, { ok: false, error: 'name' }, 400);

  if (body.kind === 'points') {
    const err = badPoints(body);
    if (err) return json(req, { ok: false, error: err }, 400);
    const ipHash = ipHashFor(req, day);
    const [{ n }] = await sql('SELECT count(*) AS n FROM daily_scores WHERE day = $1 AND ip_hash = $2', [day, ipHash]);
    if (Number(n) >= MAX_SUBMITS_PER_DAY) return json(req, { ok: false, error: 'too many' }, 429);
    await sql(
      'INSERT INTO daily_scores (day, name, score, level, speed, cats, ip_hash) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [day, name, body.score, body.level, body.speed, body.cats, ipHash],
    );
    const [board, all] = await Promise.all([weekTop(day), allTimeTop()]);
    return json(req, { ok: true, rank: rankOf(board, name), allTimeRank: rankOf(all, name), top: board });
  }

  if (typeof ms !== 'number' || !Number.isInteger(ms) || ms > MAX_MS) {
    return json(req, { ok: false, error: 'bad time' }, 400);
  }
  let min = minCache.get(day);
  if (min === undefined) {
    min = minDailyMs(day);
    minCache.set(day, min);
  }
  if (ms < min * 0.95) return json(req, { ok: false, error: 'too fast' }, 400);
  // Older pages send no points; newer ones send what the run scored.
  const score = body.score ?? null;
  if (score !== null && (!isInt(score, 0, 100_000) || score > maxDailyPoints(day, ms) + 1)) {
    return json(req, { ok: false, error: 'bad score' }, 400);
  }

  const ipHash = ipHashFor(req, day);
  const [{ n }] = await sql('SELECT count(*) AS n FROM daily_times WHERE day = $1 AND ip_hash = $2', [day, ipHash]);
  if (Number(n) >= MAX_SUBMITS_PER_DAY) return json(req, { ok: false, error: 'too many' }, 429);

  await sql('INSERT INTO daily_times (day, name, ms, score, ip_hash) VALUES ($1, $2, $3, $4, $5)', [day, name, ms, score, ipHash]);
  const [board, points] = await Promise.all([top(day), dailyPointsTop(day)]);
  return json(req, { ok: true, rank: rankOf(board, name), pointsRank: rankOf(points, name), top: board });
}
