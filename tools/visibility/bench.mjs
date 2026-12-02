// Off/on benchmarks on a production build: npm run visibility:bench
import { withGame } from "./harness.mjs";

await withGame("bench.log", async ({ step }) => {
  await step("install", "__v5e.install()");
  await step("gpu", "(() => { const gl = __g.renderer.renderer.getContext(); const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()");
  await step("bench 1x", "__v5e.bench(4, 1)");
  await step("bench 2x", "__v5e.bench(4, 2)");
  await step("status", "__v5e.status() + ' warnings: ' + JSON.stringify(__v5e.warnings())");
});
