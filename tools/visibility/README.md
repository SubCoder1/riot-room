# Room visibility culling: bake and checks

The game skips drawing, from the main camera only, scenery that cannot be seen
from inside the **NW yard** or the **Ruins**. Shadows are drawn with everything.
Runtime: `src/rendering/visibility/`. Data: `public/visibility/rooms.json`.

## Switching it off
- For one visit: add `?visibility=off` to the address.
- For everyone: `ROOM_CULLING = false` in `src/rendering/visibility/index.ts`.
- Roll back entirely: remove the `startRoomVisibility` call and `dispose` lines
  in `src/game/Game.ts`. Without data the runtime does nothing but warn once.

## After any change to static scenery, room layout, or three.js
1. `npm test`                          (includes a check of the three.js internals relied on)
2. `npm run visibility:shadow-test`    (3/3: hidden things keep their shadows)
3. `npm run visibility:bake`           (about 5 min; writes the data; exits non-zero unless
   a fresh load of a production build finds every baked mesh and no unknown one)
4. `npm run visibility:validate`       (about 5 to 15 min; read `shots.local/visibility/validate.log`:
   safety all PASS, shadow work equal, every suite 0 misses, gameplay events stay active)
5. `npm run visibility:prod-check`     (the untouched build: 5/5)
6. `npm run visibility:bench`          (only if the gain is in question)

Checks and the bake run a **production build** of the game with a checks page added
(the build hands the game to the page; no file changes). They need Chrome (set
`CHROME_PATH` if not at the default Windows path) and ports 5198 and 9334 free.
Outputs go to `shots.local/visibility/` (ignored by git).

## What turns culling off by itself
Data missing, unreadable, from another three.js revision, or whose rooms changed;
a baked mesh missing or changed (any vertex, material or place) — until rebaked.
A baked mesh moved in play turns it off; one hidden pauses it while hidden. Each
says why once in the console. Meshes the data does not know are always drawn.
Anything that changes in play must never be baked: name it in `NEVER_STATIC`, or
set `userData.noRoomCulling` on it (see `signature.ts`).
