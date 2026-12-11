# Performance benchmark (development only)

Measures frame times of a production build in headless Chrome. Nothing here is
part of the game: the build it makes goes to `shots.local/perf-audit/dist`, and
the only change to it is one line that hands the running game to the page.

## Run

```
npm run perf:audit -- dev                     # one profile, all scenarios
npm run perf:audit -- igpu low-end            # several profiles in turn
npm run perf:audit -- dev --passes=3          # repeat, to see the noise
npm run perf:audit -- dev --only=effects,worst
npm run perf:audit -- dev --shots             # a picture of each scenario
npm run perf:audit -- dev --profile           # time and memory by function
npm run perf:audit -- dev --overhead          # what the measuring itself costs
npm run perf:audit -- dev --tag=after         # keep an earlier run's files
npm run perf:audit -- igpu --low-graphics     # with the low graphics setting
npm run perf:audit -- igpu --instead=src/a.ts:path/copy.ts   # build from a saved copy
npm run perf:audit -- dev --off=depthfirst,shadowcache   # without those two
npm run perf:audit -- igpu --query=msaa=2     # extra address options (here the experimental 2-sample path)
npm run perf:audit -- dev --committed=src/world/LightRegions.ts   # that file as at HEAD
npm run perf:audit -- igpu --lamps=inventory --views=chamber-south,chamber-combat   # the lamp profiler (below)
```

Results: `shots.local/perf-audit/<profile>-<pass>.json`.

### The lamp profiler (`lamps.js`)

`--lamps=<mode>` replaces the scenarios with a lamp-by-lamp measurement in the views
named by `--views=` (scenario ids, default `chamber-south`). It is injected by the
runner and changes no game file; nothing it does is saved in the map.

| Mode        | What it does                                                                                                                                                                              |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `inventory` | no change: lamps lit, shadow lamps and their map draws per frame (GPU time from `EXT_disjoint_timer_query_webgl2`, CPU time, calls, triangles, cache kind), shadow pass against main pass |
| `groups`    | `frozen` (maps not redrawn), `silenced` (intensity 0: no reads, no lighting, map still drawn), for the sky, the other shadow lamps, all                                                   |
| `lamps`     | the same, each shadow lamp alone                                                                                                                                                          |
| `structure` | `noshadow` (castShadow off) and `off` (visible off), for the groups and each lamp; the shaders are rebuilt, so an unrecorded warm-up sweep runs before the recorded one                   |
| `far`       | the lamps out of the game's map-redraw reach (`@far`) and the ones in it (`@near`) gone or shadowless                                                                                     |
| `census`    | over many poses, how many shadow lamps could reach the view, and how many are within the map-redraw reach                                                                                 |
| `probe`     | every shadow lamp's reach test forced to "out of reach", the code still in the shader (no recompile); needs a build copy with a `window.__lrProbe(v)` hook, otherwise it changes nothing  |

Every change is bracketed by a baseline before and after it (`before`/`after` in the
file). `--only-changes=word,word` runs the changes whose label has those words.
Results: `shots.local/perf-audit/<profile>-lamps-<mode>[-tag].json`.

Needs Windows and Chrome (`CHROME_PATH` to point elsewhere). Uses ports 5195 and
9337 and a throw-away browser profile under `node_modules/.cache`. Close other
games and heavy programs first. A run of all scenarios takes about 8 minutes a
profile.

## Profiles

| Name        | Graphics                 | Window                     | Processor slow-down |
| ----------- | ------------------------ | -------------------------- | ------------------- |
| `dev`       | high-performance adapter | 1920x1080                  | none                |
| `dev-1440p` | high-performance adapter | 2560x1440                  | none                |
| `dev-4k`    | high-performance adapter | 3840x2160 (2x pixel ratio) | none                |
| `cpu-2x`    | high-performance adapter | 1920x1080                  | 2x                  |
| `cpu-4x`    | high-performance adapter | 1920x1080                  | 4x                  |
| `igpu`      | power-saving adapter     | 1920x1080                  | none                |
| `igpu-720p` | power-saving adapter     | 1280x720                   | none                |
| `low-end`   | power-saving adapter     | 1920x1080                  | 4x                  |

"Power-saving adapter" is the integrated graphics only on a machine that has both
kinds; the result file names the adapter actually used. The processor slow-down
is DevTools' CPU throttling. Both are estimates, not a substitute for testing on
real low-end machines.

## Scenarios

| Group       | What happens                                                    | Seconds each |
| ----------- | --------------------------------------------------------------- | ------------ |
| `courtyard` | three points of the ground floor, turning once round            | 6            |
| `chamber`   | two points of the Ruins chamber, turning                        | 6            |
| `barracks`  | the middle of the Barracks, turning                             | 6            |
| `rooms`     | every room in turn, turning                                     | 4            |
| `tour`      | jumps through every room, 1.5 s in each                         | about 20     |
| `players`   | 0, 1, 5 and 9 extra animated bodies in view                     | 6            |
| `effects`   | grenades; 3 Molotov fires; 3 smoke clouds; the Ruins exit blast | 8 to 10      |
| `hitch`     | one grenade, Molotov or smoke at a time, for the longest frame  | 8            |
| `weather`   | lightning off, held on, natural; the generator off              | 6            |
| `worst`     | 9 bodies, lightning, grenades, fires and smoke at once          | 10           |
| `diagnosis` | one view with one thing at a time taken away                    | 4            |

The extra bodies are the character model animated in place. There is no
networking in the game, so nothing here measures multiplayer traffic.

## Reading the figures

- Frame times are with the screen's frame limit off. A frame over 16.7 ms misses
  60 FPS. Headless Chrome holds no steady 60 Hz limit, so pacing on a real screen
  (skipped refreshes, judder) is not measured: check that by hand.
- Runs of the same profile differ by up to about a third. Compare several passes.
- With the processor slowed, the `gpu` figure also counts waiting for it, and
  with weak graphics the `cpu` figure counts waiting for them.
- `cpu` is the time the game's own frame function takes; `draw` the part of it
  inside the render call; `gpu` the graphics card's own timer for that frame.
- `low1Fps` is the frame rate of the slowest 1% of frames (needs 100 frames).
- `parts` splits the update time by system; "of which: flames" is inside
  "thrown items and effects".
- `gc` (on the tour, Molotov and worst-chamber runs) is the browser's own record
  of garbage-collection pauses.

## Checking by hand

Open the game with the FPS counter showing and, in Chrome DevTools, record the
Performance panel (CPU: 4x slowdown for a slower machine) while you: stand in the
courtyard and turn, walk down into the Ruins chamber, walk through the Barracks,
climb to the upper floor and cross it, throw a grenade and a Molotov, and blow
the Ruins exit. 30 seconds for each is enough.
