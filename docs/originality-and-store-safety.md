# Keeping Cat-chy safe from takedowns

A working checklist, not legal advice. Before a commercial launch, a one-hour
review with an IP attorney (mainly about the name) is cheap insurance.

## 1. Inspiration vs. copying

Game **mechanics** (a mouse escaping cats in a random maze, fog of war,
difficulty options) are not protected by copyright. **Expression** is: names,
artwork, sprites, sounds, music, level layouts, manual and box text, and a
close imitation of an old game's overall look.

Do:
- Use our own name, characters, art, colors, sounds and UI (as the prototype does).
- Generate mazes procedurally (as the prototype does), never from stored levels copied out of another game.
- Describe it as "a cat-and-mouse maze chase" if you need to.

Don't:
- Use "A-Maze-ing", "TI-99/4A", "Texas Instruments", or their logos anywhere:
  not in the app, store listing, keywords, screenshots, or ads. Phrases like
  "remake of", "port of" or "tribute to" a named game invite takedowns.
- Copy the original's sprites, sound effects, title screen, or color scheme pixel for pixel.
- Borrow from other famous franchises either. Our cats' chase behaviors
  are a common genre mechanic, so keep it that way: no ghost-style
  characters, dot trails, the familiar "waka" sounds, or character names
  from well-known arcade games, and no cat-and-mouse cartoon duos.

## 2. Name and branding

- "Cat-chy" is a pun on an everyday word, which is good. Before you spend money on it,
  search the USPTO trademark database (Class 9, software and games; Class 41, entertainment),
  the App Store, and Google Play for the same or similar names.
- Register the domain and social handles you want early.
- Draw your own icon. The current `public/icon.svg` is original placeholder art.

## 3. Assets and code you didn't make

- Use art, sound, music and fonts only if you made them, they're CC0, or you bought a
  license that allows **commercial use in apps**. Record each one in `docs/CREDITS.md`
  (source, license, URL) as you add it.
- Generative-AI art: check the tool's terms allow commercial use, and don't prompt for
  other people's characters or "in the style of" a named game.
- npm dependencies: stick to permissive licenses (MIT, BSD, Apache, ISC). Avoid GPL in
  anything you ship to the App Store.

## 4. App Store review (when we wrap with Capacitor)

These are the guideline areas most likely to get a game rejected or pulled:

| Guideline | Risk | How we avoid it |
|---|---|---|
| 4.2 Minimum functionality | "It's just a website in a wrapper" | Works fully offline; native haptics; Game Center; no browser UI |
| 4.3 Spam / copycats | Clone of an existing app | Original name, art, and twists (cat personalities, catnip, daily maze) |
| 5.2 Intellectual property | Someone else's IP | Section 1 above |
| 5.1 Privacy | Missing policy or wrong privacy label | Privacy policy URL; collect nothing at first (settings stay on the device) |
| 3.1.1 Payments | Selling digital items outside Apple's system | Use Apple in-app purchase for any unlocks or "remove ads" |
| 5.1.1(v) Accounts | No way to delete an account | Prefer Game Center over our own accounts; if we add accounts, add in-app deletion |
| 1.2 User-generated content | Offensive usernames on leaderboards | Game Center handles this; with custom leaderboards we'd need filtering, reporting and blocking |
| 1.3 Kids category | Strict ad and analytics rules | Don't list in Kids category unless we commit to no third-party ads or analytics |

Also: an age rating questionnaire (cartoon chase, likely 4+), and screenshots
that show real gameplay.

## 5. Web hosting

- A web build on our own domain is low risk. Same IP rules apply.
- If we add analytics or ads to the web build, add a cookie/consent notice and update
  the privacy policy.

## 6. The online leaderboard (added)

The Daily Maze leaderboard stores **nicknames and times** in Neon. Because kids
may use it:

- The name box says "Use a nickname, not your real name", and only letters,
  numbers and spaces (12 max) are accepted, with a rude-word filter.
- No accounts, emails or IP addresses are stored (only a salted hash, for spam limits).
- Check it now and then and delete anything unsuitable (see README).
- Before an App Store release: publish a privacy policy that mentions the
  leaderboard, and either keep this setup with a **Report** button and moderation,
  or switch to Game Center leaderboards (Apple handles names and moderation).
  Apps aimed at children under 13 also have extra rules (COPPA, Kids category).
