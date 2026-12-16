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

Controls: arrow keys or WASD, swipe on the maze, or the on-screen pad on touch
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
- **Movement**: a quick tap or swipe moves one space; swipe-and-hold (or hold a key or pad button) and the mouse runs until it hits a wall. While running, a swipe in a new direction takes that turn at the next opening
- Settings: cat count, cat speed (five levels from *Slowest* to *Fastest*; *Normal*, the middle, is the default and kid-friendly), maze size (plus **Fit screen** on computers, which shapes the maze to your window), and fog of war: *Spotlight* (a circle of view around the mouse) or *Classic* (the maze is hidden and only spaces you've walked through are revealed, with their walls)
- **Daily Maze**: the same seeded mazes for everyone that day
- Levels get harder over time (more cats, slightly faster), with 3 lives and a saved best score

## Layout

| File | Purpose |
|---|---|
| `src/maze.ts` | Maze generation and BFS distances |
| `src/game.ts` | Game state, movement, cat AI, rules |
| `src/render.ts` | Canvas drawing (all shapes, no image assets) |
| `src/input.ts` | Keyboard, swipe, d-pad |
| `src/main.ts` | Menus, HUD, game loop |
| `docs/originality-and-store-safety.md` | How we stay clear of IP and App Store problems |
