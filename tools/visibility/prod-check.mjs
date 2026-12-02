// The plain production build, untouched: it starts and runs with good data,
// switched off, and with the data missing, broken or stale (culling then off,
// the game as ever): npm run visibility:prod-check
/* global process, setTimeout */
import fs from "node:fs";
import path from "node:path";

import { withGame } from "./harness.mjs";

await withGame(
  "prod-check.log",
  async ({ navigate, evaluate, screenshot, say, consoleLines, outDir }) => {
    const file = path.join(outDir, "visibility/rooms.json");
    const good = fs.readFileSync(file, "utf8");
    const stale = JSON.parse(good);
    stale.meshes[0] = stale.meshes[0] + "0";
    const cases = [
      ["good data", "/", good, /room culling on in room-spawn-nw, room-ruins-chamber/],
      ["switched off", "/?visibility=off", good, /room culling switched off/],
      ["data missing", "/", null, /room visibility is off: no visibility data/],
      ["data broken", "/", "{ not json", /room visibility is off: no visibility data/],
      ["data stale", "/", JSON.stringify(stale), /room visibility is off: stale visibility data/],
    ];
    let failed = 0;
    for (const [name, url, data, expected] of cases) {
      if (data === null) fs.rmSync(file, { force: true });
      else fs.writeFileSync(file, data);
      consoleLines.length = 0;
      await navigate(url);
      // Up and running: the first frame marked and frames drawn.
      let up = false;
      for (let i = 0; i < 180 && !up; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        up = await evaluate("performance.getEntriesByName('rr:first-frame').length > 0").catch(() => false);
      }
      await new Promise((r) => setTimeout(r, 2500));
      const frames = await evaluate("new Promise((res) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t < 1000) requestAnimationFrame(f); else res(n); }; requestAnimationFrame(f); })");
      const lines = [...new Set(consoleLines)];
      const errors = lines.filter((l) => l.startsWith("error") || l.startsWith("EXCEPTION"));
      const ok = up && frames > 10 && !errors.length && lines.some((l) => expected.test(l));
      if (!ok) failed++;
      await screenshot(`prod-${name.replace(/[^a-z]+/gi, "-")}.jpg`);
      say(`${ok ? "PASS" : "FAIL"} ${name}: started ${up}, ${frames} frames/s, ${errors.length} errors; ${lines.filter((l) => l.includes("[visibility]")).join(" | ").slice(0, 400)}${errors.length ? " ERRORS " + errors.join(" | ").slice(0, 600) : ""}`);
    }
    fs.writeFileSync(file, good);
    say(`${cases.length - failed}/${cases.length} passed`);
    if (failed) process.exitCode = 1;
  },
  { mode: "prod" },
);
