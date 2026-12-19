# Match Center

## Watching and controlling a match

Open a season and choose **Cinema** for the illustrative canvas ground, **Watch** for the compact scoreboard, or **Fast** for a quicker reveal. Use **1×, 2× or 4×** to change the playback rate. **Broadcast / Lite** removes the canvas in Lite mode; **Day / Night** changes the ground lighting. These choices and the view are saved on this device. Match sound is off until explicitly enabled, and follows the global mute control.

The score, over dots, commentary, mini-cards and highlights show only deliveries already revealed. A wide adds its runs but not a legal ball. At the end of the first innings an innings-break message shows the target. **Pause**, **Next ball** and **Skip to result** are available to the controller. Highlight **Replay** opens an independent local replay of an already revealed ball; it does not rewind the match.

The scorecard's **Analysis** tab provides the illustrative wagon wheel, cumulative worm, runs-per-over Manhattan, and tables for both the directional sectors and the overs. The share button creates a 1080 × 1350 match poster, using the device share sheet when available and a PNG download otherwise.

## Online rooms and older saves

The host controls the shared ball step, pause, view, rate, Lite and day/night settings. Guests see the host's current step and cannot control it. Network delivery may introduce visual latency: the result is synchronized by the host's step, not by frame-perfect animation timing. Match sound is a local opt-in. Room outages pause authoritative playback; the host must remain connected for the room to continue.

Completed deliveries are stored in a compact, lossless archive when a later match is played, so their scorecards retain analysis without making room snapshots grow excessively. Older matches whose deliveries were already discarded use deterministic estimated over summaries instead of invented balls. Older over-based playback positions are converted to delivery steps where recordings exist. Shot direction and length on new deliveries are deterministic synthetic data, **not real tracking**. Matches saved before those fields were added use the same deterministic illustrative fallback. The animation and wagon wheel are not evidence of actual player positioning or shots.

The canvas caches its static field until resized, limits animation frames, and stops its animation loop when paused or unmounted. Reduced-motion preferences show the outcome without animation. Live playable matches use the same illustrative ground unless Lite is selected.

## Verification

`npm test` includes delivery-timeline, no-future-HUD, extras, geometry, analysis sums, legacy-save and poster-model checks. `npm run build` checks TypeScript and the production bundle. The mock-relay browser tests used during development verify host/guest step, playback rate and Lite synchronization; they do not establish that a live Supabase deployment is reachable or secure against malicious participants.

Browser smoke tests are tracked in `tests/browser/` and run in CI. To run them locally, install Chromium once with `npx playwright install chromium`, then run `npm run test:browser`. The room test uses a local mock relay; it is not a substitute for a live Supabase connection test.
