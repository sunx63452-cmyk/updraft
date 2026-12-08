# Agent instructions for Updraft

Updraft is a booth-ready 60-second aim and reflex mini game (Cloud9 × JetBrains hackathon, Category 3).
It runs as a static web app: plain HTML, CSS and JavaScript ES modules, an HTML5 canvas and Web Audio.

## Commands

| What | Command | WebStorm run configuration |
|---|---|---|
| Serve the game on http://localhost:5173 | `npm start` | Play: booth server |
| Unit tests (Node's built-in runner) | `npm test` | Tests: all |
| Balance simulation (300 flights per player profile) | `npm run calibrate` | Balance: calibrate |
| Soak test in a real browser | `npm run soak` | Soak: booth cycles |

Node 22 or newer. There is no build step and no `npm install`: the project has no dependencies.

## Layout

- `src/game.js`, `src/scoring.js`, `src/leaderboard.js`, `src/settings.js`, `src/initials.js`, `src/bot.js`, `src/rng.js`, `src/config.js`: pure logic, no DOM. They run in the browser and in Node tests.
- `src/main.js`: the booth game screen (DOM, input, overlays, operator panel).
- `src/render.js`: canvas renderer. `src/audio.js`: synthesised sound.
- `src/crowd.js` + `leaderboard.html`: the crowd screen for a second monitor.
- `src/channel.js`: BroadcastChannel + localStorage link between the two windows.
- `sw.js`: offline cache. Every file the app loads must be listed in `APP`.
- `tests/*.test.js`: `node:test` suites. `tools/`: dev server, calibration, soak test, screenshots.

## Rules

1. Keep `npm test` green. Add or update tests for every behaviour change.
2. No dependencies and no third-party assets (fonts, images, sounds). Art is drawn in code, sound is synthesised.
3. Pure modules stay pure: no `document`, `window` or `localStorage` access in them (pass storage in as a parameter, as `settings.js` does).
4. The game must keep working offline: when you add a file the app loads, add it to `APP` in `sw.js` and bump the `CACHE` name.
5. Do not change scoring or balance numbers unless the task asks for it; the calibration targets in `tests/scoring.test.js` guard them.
6. Booth safety: never let a rendering or UI error end a flight; follow the existing try/catch patterns in `main.js` and `render.js`.
7. Keep player data minimal: three initials, nothing else.
8. Code style: 2-space indent, single quotes, semicolons, small named functions, comments only where the reason is not obvious.
