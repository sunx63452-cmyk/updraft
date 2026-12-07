# AI-Powered Workflow Story

I am a solo entrant with basic programming experience. Updraft exists because I could direct an AI coding agent the way a producer directs a team. The agent (Claude, in the Claude desktop app) wrote the code, and at my request it also operated the tools on my computer, including WebStorm. I made the decisions and approved every step that installs, publishes or accepts terms. This is an honest account of who did what.

## The split

| Who / what | Role in this project |
|---|---|
| **Me** | Gave the brief (a project I could enter in an online hackathon), approved the choice of hackathon and category, made the calls at each step (which licence, which recording tools, what to keep), created my own accounts, and approved every install and publish step. |
| **Claude (Anthropic), as an AI coding agent** | Wrote the code, tests, tools and documentation: game logic, renderer, crowd screen, operator panel, simulated players, calibration and soak-test tools. Through computer use, and only when I asked, it also installed Git and WebStorm and operated WebStorm on my machine. |
| **WebStorm (JetBrains IDE)** | Where the project was opened, run and shipped: the Run tool window for the unit tests (33/33 passing) and the calibration tool, the built-in web server to open the booth screen and the crowd screen in Chrome, and the GitHub integration (*Share Project on GitHub*) to publish the repository. The `.idea` folder is committed as evidence. |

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

## What I learned

* AI is fastest when the goal is **measurable**. "Casual median between 2,500 and 4,500 m" works better than "balanced".
* Ask the AI to **build the tools that check its own work**: simulations, unit tests, a soak test. The soak test found the one bug that mattered.
* Let the agent use **the same tools a person would**. Because it ran the tests in WebStorm's Run window and opened both screens from the built-in server, its results were things I could check with my own eyes: a green 33/33, a live crowd screen. I didn't have to take its word for it.
