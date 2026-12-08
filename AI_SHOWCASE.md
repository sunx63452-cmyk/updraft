# AI-Powered Workflow Story

I am a solo entrant with basic programming experience. Updraft exists because I could direct AI coding agents the way a producer directs a team. Claude, in the Claude desktop app, wrote most of the code, and at my request it also operated the tools on my computer, including WebStorm. For version 1.1.0 a second agent joined: **Junie**, JetBrains' coding agent, running in JetBrains Air inside WebStorm, built the English/French/Chinese interface while Claude wrote the task and reviewed the result. I made the decisions and approved every step that installs, publishes or accepts terms. This is an honest account of who did what.

## The split

| Who / what | Role in this project |
|---|---|
| **Me** | Gave the brief (a project I could enter in an online hackathon), approved the choice of hackathon and category, made the calls at each step (which licence, which recording tools, what to keep), created my own accounts, and approved every install and publish step. |
| **Claude (Anthropic), as an AI coding agent** | Wrote the code, tests, tools and documentation: game logic, renderer, crowd screen, operator panel, simulated players, calibration and soak-test tools. Wrote the shared agent rules (`AGENTS.md`) and the i18n task for Junie, then reviewed and tested Junie's work. Through computer use, and only when I asked, it also installed Git and WebStorm and operated WebStorm on my machine. |
| **Junie (JetBrains), in JetBrains Air** | Implemented v1.1.0, the player-facing UI in English, French and Simplified Chinese: 2 new files and 11 changed ones, including its own tests. It worked inside WebStorm and checked itself with the shared *Tests: all* run configuration. |
| **WebStorm (JetBrains IDE)** | Where the project was opened, run and shipped: the Run tool window for the unit tests (33/33 in v1.0, 38/38 when Junie finished v1.1) and the calibration tool, the built-in web server to open the booth screen and the crowd screen in Chrome, and the GitHub integration (*Share Project on GitHub*) to publish the repository. JetBrains Air hosts Junie. The `.idea` folder, with four shared run configurations, is committed as evidence. |

## How AI accelerated the build

**1. From rules to a design in one session.** The agent read the category brief and turned each judging sentence into a concrete feature. "Repeated booth use" became auto-reset and auto-save. "Local leaderboard on a separate monitor without Wi-Fi" became a crowd screen over `BroadcastChannel`. "Useful gamer skill" became three measured skill layers.

**2. Game balance by simulation instead of guesswork.** Asking the AI to "make it fun for everyone" is vague, so I asked for something measurable. The agent built simulated players (reaction time + Fitts' law + aim scatter) that play the real game code thousands of times in about a second. After two tuning passes the curve hit the targets I set: casual fan ≈ Cloud 3, regular gamer ≈ Cloud 6, Cloud 9 only for near-pro play, button mashing = 0. Those targets are now unit tests, so balance cannot silently drift.

**3. Tests that caught a real bug.** I asked for proof that the game survives a full event day. The agent wrote a zero-dependency DevTools Protocol client and a soak test that plays complete booth cycles in a real browser. The first short run failed: on the frame an orb spawns, its pop-in animation computed a radius of −2·10⁻¹⁶ (floating-point rounding). The canvas threw, and the safety net aborted the fan's flight.
* A human play-test would probably never have caught it.
* The fix was a one-line clamp plus a better rule: drawing errors cost one frame, never a flight.
* The full soak afterwards: 153 cycles, 0 errors, flat memory.

**4. Fast iteration on feel.** Small requests turned into changes within minutes. Examples:
* "The reflex skill score is too harsh for beginners" led to new score ranges checked against all player profiles.
* "The tip repeats the skill name" was fixed the same way.
* "Clouds pop at the screen edge" led to a wrap-around fix.

**5. Two agents, one review loop (v1.1.0: English, French, Chinese).** Cloud9 runs booths at international events, so I wanted fans who don't read English to understand the game too. Instead of asking Claude to do it, I tried the hand-off a real team would use: one agent writes the ticket, another builds it, the first one reviews.
* **The ticket.** Claude wrote [`AGENTS.md`](AGENTS.md) (house rules any agent must follow: keep tests green, no dependencies, pure modules stay pure, update the offline cache) and [`docs/tasks/i18n.md`](docs/tasks/i18n.md), a spec with a *Done when* checklist. It also added four shared WebStorm run configurations so either agent could run the same checks.
* **The build.** I signed in to JetBrains Air with my JetBrains Account and pasted a short prompt into Junie ([`docs/tasks/i18n-junie-prompt.md`](docs/tasks/i18n-junie-prompt.md)). Junie read the rules and the spec, added `src/i18n.js` and `tests/i18n.test.js`, changed 11 files, ran *Tests: all* (38/38 green) and, as asked, stopped without committing.
* **The review.** Claude read the diff before anything was committed and found a bug the green tests could not see. In `render.js`, the countdown code already had a local variable named `t` (from v1.0). Junie added `t()` translation calls inside that block, where `t` was a number, so drawing the countdown title would throw on every frame. The unit tests never run the renderer, so they stayed green.
* **The fix and the proof.** A one-line rename, plus a new test that fails if any module hides `t()` again (it fails on Junie's original file and passes now). Claude also changed one French line from the formal *vous* to the *tu* the spec asks for. Then it ran one live autopilot flight per language in a real browser: every screen switched language, including the crowd screen, with 0 page errors.
* **The history shows who did what.** Commit `cc3662b` is Junie's work exactly as it left it. Commit `7b9d1fd` is the review fix.

| French, in flight | Chinese, results |
|---|---|
| ![Reflex legend in French](docs/screenshots/11-reflex-fr.png) | ![Results screen in Chinese](docs/screenshots/12-results-zh.png) |

## What I learned

* AI is fastest when the goal is **measurable**. "Casual median between 2,500 and 4,500 m" works better than "balanced".
* Ask the AI to **build the tools that check its own work**: simulations, unit tests, a soak test. The soak test found the one bug that mattered.
* Let the agent use **the same tools a person would**. Because it ran the tests in WebStorm's Run window and opened both screens from the built-in server, its results were things I could check with my own eyes: a green 33/33, a live crowd screen. I didn't have to take its word for it.
* **Green tests are not the finish line.** Junie's tests passed while the countdown was broken. A written spec made the work easy to hand off, and a second agent reviewing the diff, then running the real game, caught what the tests missed.
