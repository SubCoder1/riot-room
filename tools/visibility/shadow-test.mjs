// The shadow regression test, on a page with no game on it (exits non-zero
// unless all pass): npm run visibility:shadow-test
/* global process */
import { withGame } from "./harness.mjs";

await withGame(
  "shadow-test.log",
  async ({ step }) => {
    const result = await step("shadow regression", "__shadowTest()");
    if (!/^three r\d+: 3\/3 passed/.test(result)) process.exitCode = 1;
  },
  { mode: "blank" },
);
