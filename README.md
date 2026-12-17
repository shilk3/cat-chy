# Cat-chy

A cat-and-mouse maze chase. Guide the mouse to the flag through a freshly
generated maze while cats with different personalities hunt you down.

Web-first (installable as a PWA). The plan is to wrap it with Capacitor for the
iOS App Store later.

## Play it locally

```bash
npm install
npm run dev      # open the printed URL; --host lets your phone on the same Wi-Fi join
npm test
npm run build    # static site in dist/
```

Controls: arrow keys or WASD, a thumb stick (touch anywhere on the maze), or the on-screen pad on touch
devices. P or Esc pauses. The game fills the browser window; on wide screens the maze is
drawn sideways to fill the window (same maze, so daily mazes match everywhere).

## Deploying to GitHub Pages

`.github/workflows/pages.yml` builds, tests and deploys on every push to `main`.
One-time setup: repo **Settings → Pages → Source: GitHub Actions**. Pages on a
private repo needs a paid GitHub plan; otherwise make the repo public.
The site will be at `https://<user>.github.io/cat-chy/`.

## What's in the prototype

- Procedural mazes with a few loops, so there's always more than one way to escape
- Three cat personalities:
  - **Chaser** (orange) heads straight for you
  - **Prowler** (purple) wanders until it catches your scent
  - **Ambusher** (blue) cuts you off where you're heading
- **Mouse holes**: gaps in some walls that only the mouse fits through. Steer into one like an open passage; cats have to go the long way round
- Cheese for points, and **catnip** that makes the cats dizzy and harmless for 5 seconds
- **Movement**: put a finger down anywhere on the maze and a thumb stick appears centred there; lift it and the next touch re-centres it. A quick flick of the stick (or tap of a key or pad button) moves one space; hold it and the mouse runs until it hits a wall. While running, push the stick a new way to take that turn at the next opening
- **Mouse holes** can be switched off in settings (the Daily Maze always has them)
- Settings: cat count, cat speed (five levels from *Slowest* to *Fastest*; *Normal*, the middle, is the default and kid-friendly), maze size (plus **Fit screen** on computers, which shapes the maze to your window), and fog of war: *Off*, *Spotlight* (the default: a circle of view around the mouse) or *Classic* (the maze is hidden and only spaces you've walked through are revealed, with their walls); mouse holes *Off*, *Some* (the default) or *Lots* (about two and a half times as many, handy when the Chaser is too much); **jumping cats** (off by default: a cat crouches and wiggles as a warning, then leaps through the air to a random spot at least 5 steps from the mouse; it can't catch anything mid-air. *How often cats jump* sets roughly every 20, 12 or 6 seconds per cat for Rarely, Sometimes or Often. Never in the Daily Maze); and separate toggles to hide cheese, catnip and cats until they are within one square of the mouse
- **Daily Maze**: one maze, the same for everyone that day, with unlimited retries (getting caught sends you back to the start while the clock keeps running). Finish to put a nickname on today's online **fastest** and **most points** leaderboards (one save goes on both)
- **Points leaderboards**: after a regular game, save your score to the online **this week** (Monday to Sunday) and **all time** boards. Big scores on *Slowest* or *Slow* cats can't be saved; the game asks you to beat it again with faster cats
- Levels get harder over time (more cats, slightly faster), with 3 lives and a saved best score

## Layout

| File | Purpose |
|---|---|
| `src/maze.ts` | Maze generation and BFS distances |
| `src/game.ts` | Game state, movement, cat AI, rules |
| `src/render.ts` | Canvas drawing (all shapes, no image assets) |
| `src/input.ts` | Keyboard, thumb stick, d-pad |
| `src/main.ts` | Menus, HUD, game loop |
| `docs/originality-and-store-safety.md` | How we stay clear of IP and App Store problems |

## Daily leaderboards (Neon)

Both leaderboards are one small Neon Function (`server/leaderboard/`) in the Neon
project **cat-chy**, storing Daily Maze runs (time and points) in `daily_times` and regular-game
scores in `daily_scores`. It:

- accepts times only from the GitHub Pages site (and localhost for testing),
- checks nicknames against a kid-friendly filter (`server/leaderboard/names.ts`),
- rejects scores above what the levels reached could hold, and big scores on
  slow cats (limits in `SCORE_CAP`, `src/settings.ts`),
- rejects Daily Maze points above everything that maze holds plus the time bonus,
- rejects impossible times by rebuilding that day's maze with the game's own
  code and computing the fastest possible route,
- limits each device to 30 submissions a day (stored as a salted hash, never
  the IP address itself).

Build the function bundle with `npm run build:server`, then deploy
`server/dist/leaderboard.zip` to the `leaderboard` function on the project's
`main` branch. Its URL is in `src/leaderboard.ts`.

Removing an entry (Neon console, SQL editor):

```sql
DELETE FROM daily_times WHERE name = 'Bad Name';
DELETE FROM daily_scores WHERE name = 'Bad Name';
```
