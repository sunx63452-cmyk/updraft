# Devpost submission text (copy into the form)

---

## Project name
Updraft · Flight to Cloud 9

## Elevator pitch (tagline)
A 60-second, booth-proof aim & reflex game: flick, track and react your way to Cloud 9, with a live offline leaderboard on a second screen.

## Category
Category 3 (Event Mini Game). Also entering: Bonus Prize, Best AI-Powered Workflow Story.

## About the project

### Inspiration
Booth lines are long, Wi-Fi is bad, and the crowd mixes pros with people who have never touched a gaming mouse. I wanted one minute of play that is instantly readable for spectators, teaches you something real about your aim, and never needs staff to babysit it. Cloud9 plus "Sky's the Limit" made the theme obvious: climb through the clouds to **Cloud 9**.

### What it does
* **One 60-second flight, three pro skills.**
  * **Flick**: snap to far-apart orbs; speed, precision and streaks lift you.
  * **Track**: hold your sight on a moving core; the longer the lock, the faster you climb.
  * **Reflex**: hit the spiky storms and spare the round allies, because friendly fire costs altitude.
* **Altitude is the score.** Every 1,000 m is a new cloud level, and the sky turns to night as you climb.
* **Results screen**:
  * your rank today;
  * a 0–100 **skill profile** for Flick / Track / Reflex, backed by real numbers (ms per orb, % on target, friendly fire);
  * a coaching tip for your weakest skill;
  * arcade initials with an offensive-word filter.
* **Crowd screen** (`leaderboard.html`) for a second monitor: daily top 10, the current flight's altitude **live** (its sky climbs with the player) and booth stats. It works without any network.
* **Operator panel**:
  * event name, round length (45/60/90 s), difficulty (Chill/Standard/Pro), daily board rollover hour, optional PIN;
  * CSV export for daily prizes, and board reset;
  * one click to open the crowd screen on the second monitor.
* **Three languages**: everything a fan or spectator reads is available in English, French and Simplified Chinese, switched from the operator panel; the crowd screen follows.
* **Booth-proof**: works offline as an installable web app, resets and saves on its own when a fan walks away, recovers from errors, and blocks context menu, drag and pinch zoom. It keeps no personal data, only three initials.

### How I built it
* Plain HTML, CSS and JavaScript modules with an HTML5 canvas renderer, and no dependencies. All art is drawn in code and all sound is synthesised with Web Audio, so there are no third-party assets.
* Game logic is pure (no DOM), so the same code runs in the browser, in the attract-mode demo and in Node tests.
* **Calibration by simulation.** Simulated players (reaction time + Fitts' law + aim scatter) fly 300 flights per profile. Medians: casual fan Cloud 3, regular gamer Cloud 6, pro Cloud 8 (43% of pro flights reach Cloud 9), button masher 0 m. These targets are unit tests.
* **Soak test.** A zero-dependency DevTools Protocol client plays complete booth cycles in a real browser with the crowd screen open. Results: 153 cycles, 0 errors, heap flat at about 1.7 MB, real-time frame work p99 0.4 ms.
* Developed with an AI coding agent (Claude), which at my request also operated **WebStorm** on my computer: the project was opened, tested and shared to GitHub from WebStorm. See *Tooling* below and AI_SHOWCASE.md.
* **Two agents, one review loop.** For v1.1.0, Claude wrote a task spec and house rules (`AGENTS.md`), JetBrains' agent **Junie** built the three-language UI inside WebStorm, and Claude reviewed the diff and ran the game in every language before anything was committed.

### Challenges I ran into
* **Balancing for everyone.** Early tuning left casual fans at Cloud 2 and a huge gap to pros. Simulation let me flatten the curve so every fan sees several level-ups while Cloud 9 stays special.
* **A bug no human would catch.** On the frame a target spawns, the pop-in animation produced a radius of −2·10⁻¹⁶ (floating-point rounding). The canvas threw and the safety net ended the flight. The soak test found it; the fix was a clamp, plus a rule that drawing errors can cost one frame but never a flight.
* **Green tests, broken countdown.** Junie's translation work passed all 38 tests, but the countdown code already had a local variable named `t`, which hid the new translation function `t()` and made the countdown title throw on every frame. Review caught it before it was committed; a new test now guards against it.
* **Making the crowd screen work with zero network.** `BroadcastChannel` + `localStorage` between two windows of the same browser, with a watchdog for a game window that closes mid-flight.

### Accomplishments that I'm proud of
* A complete booth product, not just a game loop: attract mode, crowd screen, operator tools, CSV export, offline mode.
* Balance and stability backed by numbers instead of hope.

### What I learned
Give an AI measurable goals and ask it to build the tools that check its own work. Simulations, unit tests and a soak test turned "it seems fine" into evidence.

### What's next for Updraft
* Optional GRID data mode: replay real pro-match moments as Reflex scenarios.
* Head-to-head mode for two stations, with the crowd screen showing both climbs.
* More languages (Spanish, Korean, Portuguese). Adding one is a single string catalog, and the tests already check it has every key.

## Built with
javascript, html5, canvas, css, web-audio-api, service-worker, broadcastchannel, node.js, webstorm, junie, jetbrains-air, claude

## "Try it out" links
* https://sunx63452-cmyk.github.io/updraft/
* https://github.com/sunx63452-cmyk/updraft

## Video demo link
https://youtu.be/C9mIyQkV9DE

(2:15, public. The demo flight is flown by the game's built-in test bot, as the video says; see docs/video-script.md.)

---

## Methodology write-up (short version for the form)
* Updraft turns one minute at the booth into three 20-second layers: Flick (target acquisition), Track (smooth tracking) and Reflex (speed plus friend-or-foe decisions). These are skills VALORANT and League players actually use.
* Everything turns into altitude, so spectators understand the score instantly, and the results screen gives each fan a measured skill profile and a coaching tip.
* I calibrated scoring with simulated players (reaction time + Fitts' law + aim scatter) playing the real game code: casual fans reach about Cloud 3, regular gamers about Cloud 6, Cloud 9 needs near-pro play, and button mashing scores 0.
* For booth reliability:
  * the game resets and saves on its own;
  * it works offline as an installable web app;
  * it drives a second-monitor crowd screen over `BroadcastChannel` with no network;
  * it has an operator panel with CSV export.
* A soak test ran 153 complete booth cycles in a real browser: 0 errors, flat memory, frame work p99 0.4 ms. Full details: METHODOLOGY.md.

## Tooling explanation (JetBrains tools used and what each did)
* **WebStorm.** The IDE for the project, operated by the AI agent through computer use at my request:
  * opened the project (the `.idea` folder is committed as evidence);
  * ran the unit tests (33/33 passing) and the calibration tool from the Run tool window;
  * opened the booth screen and the crowd screen in Chrome through WebStorm's built-in web server;
  * published the repository with the GitHub integration (*Share Project on GitHub*);
  * four shared run configurations (*Play*, *Tests*, *Balance*, *Soak*) give every agent and person the same one-click checks.
* **Junie in JetBrains Air (inside WebStorm).** JetBrains' coding agent built v1.1.0, the English/French/Chinese UI, from a written task spec and the repo's `AGENTS.md` rules. It changed 11 files, added its own tests and verified them with the *Tests: all* run configuration (38/38). Its commit is kept exactly as it left it, and the review fix is a separate commit.
* **AI coding agent.** Claude (Anthropic) wrote most of the code to my brief, operated the tools, wrote Junie's task and reviewed its work. How I directed and checked both agents is described in AI_SHOWCASE.md.

## Bonus prize link
https://github.com/sunx63452-cmyk/updraft/blob/main/AI_SHOWCASE.md
