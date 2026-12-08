# Updraft · Flight to Cloud 9

**A booth-ready, 60-second aim and reflex mini game.** Fans flick, track and react their way up through nine cloud layers. It runs in any browser, needs no install and no Wi-Fi, and drives a live leaderboard on a second monitor.

Built for the *Cloud9 × JetBrains: Sky's The Limit* hackathon, Category 3 (Event Mini Game).

**Play it:** https://sunx63452-cmyk.github.io/updraft/ · crowd screen: https://sunx63452-cmyk.github.io/updraft/leaderboard.html

**Demo video (2:15):** https://youtu.be/C9mIyQkV9DE

![Attract screen](docs/screenshots/01-attract.png)

## What a fan experiences

1. **Attract mode.** A ghost pilot plays in the background, today's top flights are shown, and a big button says *Click or tap to fly*.
2. **One flight is 60 seconds over three layers.** Each layer trains a skill competitive players actually use:
   * **Flick (20 s).** Snap to orbs that appear far apart. Speed, precision and streaks lift you higher, misses cost altitude, and targets shrink while you keep a streak.
   * **Track (20 s).** Keep your sight on a moving core. The longer you hold the lock, the faster you climb.
   * **Reflex (20 s).** Hit the spiky storms and spare the round allies. Friendly fire costs you; sparing an ally earns a small bonus.
3. **Every 1,000 m is a new cloud level.** Cloud 9 is reserved for near-pro play.
4. **The results screen shows a skill profile.** You see altitude, your rank today and three skill scores with real numbers (ms per orb, % on target, friendly fire), plus one coaching tip for your weakest skill.
5. **Initials go on the board.** Three letters, arcade style, typed on a touch-friendly keyboard. A filter keeps offensive initials off the public screen.
6. **The screen resets for the next fan.** If nobody touches it, it saves and returns to attract mode by itself.

A whole visit, from the first click to the initials, takes about 1.5 minutes, so a single station serves roughly 30–40 fans per hour.

## Built for a real booth

| Booth problem | What Updraft does |
|---|---|
| Venue Wi-Fi is unreliable | Plain static files. After one visit it works fully offline as an installable app (service worker), and the leaderboard is stored locally. |
| Fans should watch while they wait | `leaderboard.html` is a crowd screen for a second monitor. It shows today's top 10, the current flight's altitude live (its sky climbs with the player) and booth stats. It updates over `BroadcastChannel`, so it needs no network at all. |
| Staff need control without a keyboard | Operator panel (`Ctrl+Shift+O`, or tap the top-left corner 5 times) with event name, round length (45/60/90 s), difficulty, language, daily board rollover hour, optional PIN, CSV export and board reset. |
| Line throughput | 60-second rounds, no tutorial screens (a hit/spare legend teaches Reflex in 1.6 s), and auto-save and auto-reset after the results screen. |
| Different crowds | Chill / Standard / Pro difficulty. Each mode and day gets its own board, so rankings stay fair. |
| International events | Everything a fan or spectator reads is available in **English, French and Simplified Chinese**. Staff pick the language in the operator panel and the crowd screen follows. |
| Must survive a full day | Object pools (no per-frame allocations), a self-recovering main loop, and kiosk hardening (no context menu, drag or pinch zoom; keeps the screen awake). Verified with an automated soak test, see below. |
| Privacy (GDPR) | No names, emails or accounts: only three initials, stored on the booth machine. |
| Accessibility | Mouse, touch and pen. Targets differ by shape *and* colour (colour-blind safe). Reduced-motion option and no strobing. Sound is optional. |

## Evidence

* **Soak test.** `node tools/soak.mjs` plays complete booth cycles in a real browser with the crowd screen open. Latest report ([docs/soak-report.md](docs/soak-report.md)):
  * 153 cycles, including 30 players who "walked away" and were auto-saved
  * 0 page errors
  * JS heap flat at about 1.7 MB after GC, DOM and listener counts flat
  * real-time frame work p99 0.4 ms (the budget is 16.7 ms)
* **Calibration.** `node tools/calibrate.mjs` flies 300 simulated flights per player profile (see [METHODOLOGY.md](METHODOLOGY.md)). Median results: casual fan Cloud 3, regular gamer Cloud 6, pro Cloud 8, and 43% of pro flights reach Cloud 9. A button masher scores 0.
* **Unit tests.** `npm test` runs 39 tests (Node's built-in test runner) on the game rules, scoring, leaderboard, CSV export, initials filter, settings and translations (every language has the same keys and placeholders).

## Run it

No build step and no dependencies. You need any modern browser; Node 22+ is needed only for the tests and tools.

| Where | How |
|---|---|
| WebStorm | Open the folder and use the shared run configurations: *Play: booth server*, *Tests: all*, *Balance: calibrate*, *Soak: booth cycles*. |
| Any machine with Node | `npm start`, then open http://localhost:5173 (crowd screen: `/leaderboard.html`) |
| Booth machine, offline | Open the GitHub Pages link once while online, then *Install app* from the browser menu. It now runs without a network. |

### Booth setup (two monitors)

1. Open the game in Chrome or Edge on the main screen and press `F` for fullscreen.
2. `Ctrl+Shift+O` → *Open crowd screen*. On Chromium with two monitors it opens directly on the second screen. Click it once for fullscreen.
3. Set the event name, and optionally a PIN, in the same panel. Done.
4. At the end of the day: *Export today (CSV)* gives every flight with time, initials and skill metrics, e.g. to award a daily prize.

## Project structure

```
index.html, leaderboard.html, styles.css   the two screens
src/game.js        one flight: timeline, targets, hit rules (pure logic, no DOM)
src/scoring.js     lift formulas, cloud levels, skill profile + coaching tips
src/config.js      every tunable number in one place
src/bot.js         simulated players (Fitts' law + reaction time + aim scatter)
src/render.js      canvas renderer: sky, parallax clouds, targets, HUD (all art drawn in code)
src/audio.js       synthesised sound effects (Web Audio, no audio files)
src/leaderboard.js offline board, daily rollover, ranking, CSV export
src/main.js        booth controller: attract → flight → results, operator panel
src/crowd.js       crowd screen
src/i18n.js        English, French and Simplified Chinese strings + t()
sw.js              offline cache
tools/             calibrate, soak test, screenshots, static server, tiny DevTools client
tests/             node:test unit tests
AGENTS.md          rules for AI coding agents working on this repo
docs/tasks/        task specs handed to agents (with the prompt used)
```

## Credits

* All code, art (drawn in code) and sound (synthesised in code) are original to this project. It uses no third-party assets, libraries, fonts or music.
* Built by a solo entrant with AI assistance: Claude (Anthropic) wrote most of the code, and Junie (JetBrains) built the translated UI in WebStorm. See [AI_SHOWCASE.md](AI_SHOWCASE.md) for how the build worked and which tools did what.
* Cloud9 and JetBrains are trademarks of their respective owners. This is an unofficial hackathon entry.

## License

[MIT](LICENSE)
