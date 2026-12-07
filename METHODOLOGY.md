# Methodology

## The problem

Category 3 asks for a mini game that a fan can play in a few minutes while waiting in line at a Cloud9 or JetBrains booth. It must be:
* easy to pick up, with no tutorial;
* fun and replayable;
* reliable for a whole event day: it resets cleanly between players and stays responsive.

Two things make this harder than it sounds. **The audience is mixed**: pro-level players and people who have never held a gaming mouse stand in the same line. And **the venue works against you**: Wi-Fi is bad, staff are busy, and the screen is public.

## Approach

### 1. One run = three real esports skills

Instead of a single generic aim trainer, a 60-second flight chains three 20-second layers. Each trains a skill that competitive VALORANT and League players actually rely on:

| Layer | Skill | Why it matters |
|---|---|---|
| Flick | Fast, accurate target acquisition | Peeks, first-bullet duels, skill-shot aim |
| Track | Smooth tracking of a moving target | Spraying moving enemies, kiting, following a champion |
| Reflex | Speed *and* friend-or-foe decisions | Not shooting teammates under pressure, reading the fight before clicking |

Changing the task every 20 seconds keeps a one-minute round varied. The end screen can then show a **skill profile** (three 0–100 scores backed by raw numbers) instead of a single score. Each fan leaves knowing which skill to train, which is the "showcase a useful gamer skill" goal.

### 2. Altitude as one readable score

Everything a player does turns into **altitude**. Every 1,000 m is a new cloud level, and the goal is *Cloud 9*: a nod to the host and an instantly understandable target. Altitude also drives the visuals: the sky darkens into night and stars, parallax clouds rush downward, and an altimeter on the left fills up. A spectator who has never seen the game understands at a glance how well someone is doing.

### 3. Scoring calibrated with simulated players

The cloud levels have to mean something for *everyone*. A casual fan should still see several level-ups, and Cloud 9 should be rare enough to brag about. We built simulated players (`src/bot.js`) with a simple human-movement model:
* click time = reaction time + **Fitts' law** movement time (`a + b·log2(D/W + 1)`);
* aim error = Gaussian scatter around the target centre;
* tracking = first-order lag behind the target, plus slow hand drift (an Ornstein–Uhlenbeck process);
* Reflex mistakes = occasional friendly fire or hesitation.

Four profiles (button masher, casual fan, regular gamer, pro) each fly 300 complete flights through the *same* game code the browser runs. We tuned `src/config.js` until the distribution matched our design goals:

| Profile (300 flights each, 60 s, Standard) | Median altitude | 10th–90th percentile | Median cloud | Reached Cloud 9 | Skill scores F / T / R |
|---|---:|---:|:---:|---:|---|
| Button masher (random clicks) | 0 m | 0–0 m | Runway | 0% | – |
| Casual fan | 3,279 m | 2,922–3,760 m | Cloud 3 | 0% | 38 / 45 / 25 |
| Regular gamer | 6,177 m | 5,699–6,541 m | Cloud 6 | 0% | 64 / 79 / 57 |
| Pro player | 8,939 m | 8,561–9,344 m | Cloud 8 | 43% | 85 / 100 / 87 |

Design choices this produced:
* **Slow hits still pay.** A slow hit earns at least 55–62% of the full lift, so beginners always climb.
* **Missed clicks cost altitude.** That makes button mashing worthless: it scores 0.
* **Streak bonuses are capped**, so one long streak does not decide the round.
* **Results do not depend on round length.** Lifts are normalised, so 45, 60 and 90-second rounds give the same cloud levels for the same skill (the tests check this within 10%).
* **Difficulty presets only change target size, speed and reaction windows.** Chill > Standard > Pro for the same player, and each preset has its own board.

`npm test` turns the targets into regression tests. If someone retunes a number and the curve drifts, a test fails.

### 4. Built for booth operations, not just gameplay

* **Throughput.** The round is 60 s. There are no menus to read: a three-second countdown shows the first instruction, and an animated hit/spare legend teaches the Reflex layer during the 1.6-second transition. The results screen saves and resets by itself. A full visit takes about 1.5 minutes.
* **Crowd screen.** `leaderboard.html` runs on a second monitor. It shows the daily top 10, the current flight's altitude live (its sky climbs with the player) and booth stats. It talks to the game over `BroadcastChannel`, so it needs no server and no network.
* **Offline.** The game is static files plus a service worker: after one visit it runs with the network unplugged. The board lives in `localStorage` and is split by event day, with a configurable rollover hour so a late session does not split at midnight, and by game mode.
* **Operator panel.** Staff can change the event name, round length, difficulty, rollover hour, results timeout and an optional PIN; export a CSV (Excel-ready, e.g. for a daily prize); reset the board; open the crowd screen on the second monitor via the Window Management API; and toggle fullscreen. On touch kiosks it opens with five taps in the corner.
* **Safety and privacy.** There are no accounts or personal data, just three initials, with a filter that also catches look-alike digits. All markup is built with `textContent`, so nothing typed at the booth can inject HTML.

### 5. Reliability, measured

"Responsive during sustained use" is a judging requirement, so we test it directly. `tools/soak.mjs` drives a real headless browser through a zero-dependency DevTools Protocol client. It plays complete booth cycles (attract → flight → results → initials → attract) with the crowd screen open, cycling through player profiles, including fans who walk away from the results screen. It forces garbage collection and samples heap, DOM nodes and event listeners every 10 flights.

Latest run ([docs/soak-report.md](docs/soak-report.md)):
* **153 cycles, 0 page errors.**
* Heap levelled off at about 1.7 MB.
* DOM nodes 403 → 406, listeners 56 → 56.
* Real-time frame work: p50 0.3 ms, p99 0.4 ms. The budget is 16.7 ms.

The soak test also found a real bug before any fan could. On the frame a target spawns, its pop-in animation computed a radius of −2·10⁻¹⁶ (floating-point rounding). The canvas threw, and the error handler aborted the flight. We clamped the easing curve, and we split error handling so that a drawing glitch can only cost one frame, never a fan's flight.

## How it answers the judging criteria

* **Complete playable loop.** Attract → countdown → 3 layers → "TIME!" → results with rank and skill profile → initials → attract.
* **Repeated booth use.** Clean reset (a fresh run object, pooled effects), auto-save on walk-away, a self-recovering loop, offline storage, and soak-tested stability.
* **Useful gamer skill.** Three measured skills, a 0–100 profile and a coaching tip per run.
* **Local live leaderboard on a separate monitor, without Wi-Fi.** The crowd screen over `BroadcastChannel` and `localStorage`.
