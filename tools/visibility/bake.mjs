// Bakes the room culling data from a production build and proves a fresh load
// accepts it: npm run visibility:bake
/* global process */
import fs from "node:fs";
import path from "node:path";

import { formatData } from "./format.mjs";
import { gitHead, ROOT, withGame } from "./harness.mjs";

await withGame("bake.log", async ({ step, load, say, outDir }) => {
  await step("bake", `__v5e.bake(${JSON.stringify(gitHead())}).then(r => (window.__baked = r.data, r.report.join(" | ")))`);
  const text = formatData(JSON.parse(await step("export", "JSON.stringify(window.__baked)")));
  for (const file of [path.join(ROOT, "public/visibility/rooms.json"), path.join(outDir, "visibility/rooms.json")]) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  say(`wrote public/visibility/rooms.json (${(text.length / 1024).toFixed(0)} KB)`);
  // A fresh page of the same build: every baked mesh must be found, none unknown.
  await load();
  const check = await step("verify after reload", "__v5e.install()");
  if (!check.startsWith("status active") || !/ 0 unknown/.test(check)) {
    process.exitCode = 1;
    say("VERIFY FAILED: the data does not describe a freshly loaded build");
  } else {
    say("verified: every baked mesh matched, none unknown");
  }
});
