# Demo video (final cut: 2:15, hard limit 3:00)

Rules respected:
* under 3 minutes;
* shows the project running in the environment it is built for (a PC browser on a booth screen, plus a second "crowd" screen);
* public on YouTube;
* no third-party trademarks, logos or copyrighted music. The only audio is the game's own synthesised sound effects.

## How it was recorded

* **OBS Studio** (profile and scene collection "Updraft", 1920×1080, 60 fps, MP4), with two **browser sources**, so there is no browser UI and no desktop in the shot:
  * *Booth screen*: `http://localhost:5173/?test=1&autopilot=pro`
  * *Crowd screen*: `http://localhost:5173/leaderboard.html`

  Both sources run in the same browser engine, so the crowd screen receives the live flight over `BroadcastChannel`, exactly as on a real two-monitor booth.
* **Autopilot (disclosed in the video).** `?test=1&autopilot=<casual|gamer|pro|spammer>` makes the game's built-in test bot (`src/bot.js`, the same bot used by the soak test) fly every run. The demo flight is flown by the `pro` bot, and caption 2 says so. Everything else (clicks on *Click or tap to fly*, initials, crowd screen, operator panel) is the real UI.
* Scenes: *1 Booth screen*, *2 Booth + crowd* (side by side), *3 WebStorm* (window capture of the IDE running the `test` script).
* **Clipchamp** (built into Windows 11) for the cut and the captions, exported at 1080p.

Source clips:
* `A-booth-and-crowd.mp4` (2:10): attract screen → flight → results → initials → crowd board → operator panel → attract.
* `B-webstorm-tests.mp4` (0:37): WebStorm runs the tests, `pass 33 fail 0`.

## Final cut

| Time | On screen | Caption |
|---|---|---|
| 0:00–0:06 | Attract screen, today's board | UPDRAFT · a 60-second mini game for Cloud9 event booths |
| 0:06–0:11 | *Click or tap to fly*, countdown | One click to start. (Demo flown by the built-in test bot.) |
| 0:11–0:31 | Layer 1, Flick | Layer 1 · FLICK: snap to each orb, fast and precise |
| 0:31–0:45 | Layer 2, Track | Layer 2 · TRACK: hold your sight on the moving core |
| 0:45–0:57 | Booth + crowd screen side by side, live altitude | Crowd screen (2nd monitor) follows the flight live |
| 0:57–1:16 | Layer 3, Reflex | Layer 3 · REFLEX: hit the storms, spare the allies |
| 1:16–1:29 | Results: altitude, cloud level, rank, skill bars, tip | Every player gets a skill profile and a coaching tip |
| 1:29–1:37 | Initials entry | Initials go straight onto today's board |
| 1:37–1:50 | Crowd screen: top 10 and booth stats | Crowd screen: today's top 10 and booth stats, offline |
| 1:50–1:57 | `Ctrl+Shift+O` operator panel | Staff panel: round length, difficulty, PIN, CSV export |
| 1:57–2:07 | WebStorm: Run `test`, `pass 33 fail 0` | Built in WebStorm · 33 unit tests passing |
| 2:07–2:15 | Back to the attract screen | How high can you fly? / sunx63452-cmyk.github.io/updraft |

## Re-recording

1. `npm start` (serves the game on port 5173).
2. Open OBS with the "Updraft" profile and scene collection, start recording on scene 1 or 2.
3. In OBS, right-click the *Booth screen* source → *Interact*, click *Click or tap to fly*. The bot flies; type initials on the on-screen keys at the end.
4. Switch to scene 2 for the crowd screen; press `Ctrl+Shift+O` in the Interact window for the operator panel.
5. Record the WebStorm clip on scene 3, then cut and caption in Clipchamp.
