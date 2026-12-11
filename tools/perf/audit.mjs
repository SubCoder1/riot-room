// The performance audit's runner (see README.md):
//   npm run perf:audit -- <profile> [<profile> ...] [--passes=2] [--only=group,group]
// Builds the game as for production (handing the running game to the page), then
// for each profile loads it in a fresh headless Chrome and runs the scenarios in
// page.js. Results go to shots.local/perf-audit/. No game file is changed.
/* global process, console, fetch, WebSocket, setTimeout, Buffer */
import { spawn, spawnSync, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build, preview } from "vite";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "shots.local/perf-audit");
const PORT = 5195;
const DEBUG = 9337;
const CHROME =
  process.env.CHROME_PATH ??
  "C:/Program Files/Google/Chrome/Application/chrome.exe";
const HOOK_AT = "this.arena.group.add(this.facilityMarkings.group);";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** gpu "low": the machine's power-saving adapter. cpu: DevTools' slow-down factor. */
export const PROFILES = {
  dev: { gpu: "high", width: 1920, height: 1080, cpu: 1 },
  "dev-1440p": { gpu: "high", width: 2560, height: 1440, cpu: 1 },
  "dev-4k": { gpu: "high", width: 1920, height: 1080, cpu: 1, scale: 2 },
  "cpu-2x": { gpu: "high", width: 1920, height: 1080, cpu: 2 },
  "cpu-4x": { gpu: "high", width: 1920, height: 1080, cpu: 4 },
  igpu: { gpu: "low", width: 1920, height: 1080, cpu: 1 },
  "igpu-720p": { gpu: "low", width: 1280, height: 720, cpu: 1 },
  "low-end": { gpu: "low", width: 1920, height: 1080, cpu: 4 },
};

const args = process.argv.slice(2);
const names = args.filter((a) => !a.startsWith("--"));
const option = (name) =>
  args.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const passes = Number(option("passes") ?? 1);
const only = option("only")?.split(",");
// Saves a picture from the middle of each scenario, to check what it shows.
// (Taking one stalls a frame: do not use the figures from such a run.)
const shots = args.includes("--shots");
// Added to the result files' names, so a later run does not overwrite an earlier.
const tag = option("tag");
// Attributes processor time and memory allocation to functions, in a build that
// is not minified (so names can be read). Sampling slows frames a little: take
// frame times from a plain run.
const profiling = args.includes("--profile");
// Switches optimisations off, for a "before": --off=depthfirst,shadowcache
const off = option("off")?.split(",") ?? [];
// With the game's low graphics setting on.
const lowGraphics = args.includes("--low-graphics");
// Any address options of the game for the visit: --query=msaa=2
const extra = args.find((a) => a.startsWith("--query="))?.slice(8);
const query = [
  ...off.map((name) => `${name}=off`),
  ...(lowGraphics ? ["graphics=low"] : []),
  ...(extra ? [extra] : []),
].join("&");
// The lamp profiler (lamps.js) instead of the scenarios: --lamps=inventory|groups|lamps|each|structure|far|census
// --views=chamber-south,... (scenario ids) and --only-changes=word,word (keeps the
// changes whose label has one of the words). Results: <profile>-lamps-<tag>.json
const lampsMode = option("lamps");
const lampViews = option("views")?.split(",") ?? ["chamber-south"];
const lampOnly = option("only-changes")?.split(",") ?? null;
// Builds these files as last committed, for a "before": --committed=src/a.ts,src/b.ts
const committed = option("committed")?.split(",") ?? [];
// Or builds files from saved copies: --instead=src/a.ts:path/to/copy.ts,...
const instead = (option("instead")?.split(",") ?? []).map((pair) =>
  pair.split(":"),
);
if (!names.length || names.some((n) => !PROFILES[n])) {
  console.log(`profiles: ${Object.keys(PROFILES).join(", ")}`);
  process.exit(1);
}

const expose = {
  name: "expose-game",
  enforce: "pre",
  transform(code, id) {
    const copy = instead.find(([f]) =>
      id.replace(/\\/g, "/").endsWith(`/${f}`),
    );
    if (copy)
      return {
        code: fs.readFileSync(path.join(ROOT, copy[1]), "utf8"),
        map: null,
      };
    const file = committed.find((f) =>
      id.replace(/\\/g, "/").endsWith(`/${f}`),
    );
    if (file)
      return {
        code: execFileSync("git", ["show", `HEAD:${file}`], {
          cwd: ROOT,
        }).toString(),
        map: null,
      };
    if (!id.replace(/\\/g, "/").endsWith("/src/game/Game.ts")) return null;
    if (!code.includes(HOOK_AT))
      throw new Error("expose-game: Game.ts changed; update the hook point");
    return {
      code: code.replace(
        HOOK_AT,
        `${HOOK_AT}\n    (window as unknown as { __g: unknown }).__g = this;`,
      ),
      map: null,
    };
  },
};

const label = (f) =>
  `${f.functionName || "(anonymous)"}${f.url ? `:${f.lineNumber + 1}` : ""}`;
const top = (totals, whole, unit) =>
  [...totals]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(
      ([name, v]) =>
        `${((100 * v) / whole).toFixed(1)}% ${name} (${(v / unit).toFixed(0)})`,
    );

/** Where the processor's own time went (idle left out), most first; ms in brackets. */
function hotFunctions(profile) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const totals = new Map();
  let whole = 0;
  profile.samples.forEach((id, i) => {
    const name = label(byId.get(id).callFrame);
    if (name === "(idle)") return;
    const us = profile.timeDeltas[i] ?? 0;
    totals.set(name, (totals.get(name) ?? 0) + us);
    whole += us;
  });
  return top(totals, whole, 1000);
}

/** Which functions allocated the memory, most first; MB in brackets. */
function allocators(profile) {
  const totals = new Map();
  let whole = 0;
  const walk = (node, caller) => {
    const name = `${label(node.callFrame)} < ${caller}`;
    if (node.selfSize) {
      totals.set(name, (totals.get(name) ?? 0) + node.selfSize);
      whole += node.selfSize;
    }
    for (const child of node.children) walk(child, label(node.callFrame));
  };
  walk(profile.head, "");
  return top(totals, whole, 1048576);
}

async function chromeSession(profile, work) {
  const dir = path.join(ROOT, `node_modules/.cache/chrome-audit-${Date.now()}`);
  const flags = [
    "--headless=new",
    `--remote-debugging-port=${DEBUG}`,
    `--user-data-dir=${dir}`,
    "--use-angle=d3d11",
    "--enable-gpu",
    // (Headless Chrome holds no steady 60 Hz limit, so none is imitated: frame
    // times are the machine's own, and pacing on a screen is not measured.)
    "--disable-gpu-vsync",
    "--disable-frame-rate-limit",
    "--enable-precise-memory-info",
    profile.gpu === "low"
      ? "--force_low_power_gpu"
      : "--force_high_performance_gpu",
    "about:blank",
  ];
  const chrome = spawn(CHROME, flags, { stdio: "ignore" });
  try {
    let target = null;
    for (let i = 0; i < 100 && !target; i++) {
      await sleep(200);
      try {
        target = (
          await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json()
        ).find((t) => t.type === "page");
      } catch {
        /* not up yet */
      }
    }
    if (!target) throw new Error("Chrome did not start");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    let id = 0;
    const pending = new Map();
    const problems = [];
    let trace = null;
    let traced = null;
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      } else if (msg.method === "Runtime.exceptionThrown") {
        problems.push(
          JSON.stringify(msg.params.exceptionDetails).slice(0, 400),
        );
      } else if (
        msg.method === "Runtime.consoleAPICalled" &&
        ["error", "warning"].includes(msg.params.type)
      ) {
        problems.push(
          msg.params.args
            .map((a) => a.value ?? a.description)
            .join(" ")
            .slice(0, 300),
        );
      } else if (msg.method === "Tracing.dataCollected") {
        trace?.push(...msg.params.value);
      } else if (msg.method === "Tracing.tracingComplete") {
        traced?.();
      }
    };
    await new Promise((r) => (ws.onopen = r));
    const send = (method, params = {}) =>
      new Promise((r) => {
        pending.set(++id, r);
        ws.send(JSON.stringify({ id, method, params }));
      });
    const evaluate = async (expression) => {
      const r = await send("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (r.result?.exceptionDetails)
        throw new Error(
          JSON.stringify(r.result.exceptionDetails).slice(0, 800),
        );
      return r.result?.result?.value;
    };
    /** Runs `work` while the browser traces its garbage collections. */
    const collections = async (run) => {
      trace = [];
      await send("Tracing.start", {
        categories: "devtools.timeline",
        transferMode: "ReportEvents",
      });
      const value = await run();
      const ended = new Promise((r) => (traced = r));
      await send("Tracing.end");
      await ended;
      const pauses = trace
        .filter((e) => (e.name === "MinorGC" || e.name === "MajorGC") && e.dur)
        .map((e) => e.dur / 1000);
      trace = null;
      return {
        value,
        gc: {
          count: pauses.length,
          totalMs: +pauses.reduce((a, b) => a + b, 0).toFixed(1),
          maxMs: +Math.max(0, ...pauses).toFixed(1),
        },
      };
    };
    await send("Runtime.enable");
    await send("Page.enable");
    await send("Emulation.setDeviceMetricsOverride", {
      width: profile.width,
      height: profile.height,
      deviceScaleFactor: profile.scale ?? 1,
      mobile: false,
    });
    await send("Emulation.setCPUThrottlingRate", { rate: profile.cpu });
    const load = async () => {
      await send("Page.navigate", {
        url: `http://localhost:${PORT}/${query && `?${query}`}`,
      });
      await sleep(1500);
      for (let i = 0; i < 1800; i++) {
        if (
          await evaluate(
            "performance.getEntriesByName('rr:first-frame').length > 0",
          ).catch(() => false)
        )
          break;
        await sleep(500);
      }
      return evaluate(`(() => {
        const at = (n) => { const e = performance.getEntriesByName(n)[0]; return e ? +(e.startTime / 1000).toFixed(2) : null; };
        const files = performance.getEntriesByType("resource");
        return {
          worldBuilt: at("rr:world-built"), charactersLoaded: at("rr:characters-loaded"),
          compileStart: at("rr:warmup-compile-start"), shadersCompiled: at("rr:shaders-compiled"),
          ready: at("rr:ready"), firstFrame: at("rr:first-frame"),
          files: files.length, decodedMB: +(files.reduce((a, f) => a + f.decodedBodySize, 0) / 1048576).toFixed(2),
        };
      })()`);
    };
    await work({ evaluate, load, collections, send, problems });
    ws.send(JSON.stringify({ id: ++id, method: "Browser.close" }));
    await sleep(1500);
  } finally {
    spawnSync("taskkill", ["/PID", String(chrome.pid), "/T", "/F"], {
      stdio: "ignore",
    });
    await sleep(1500);
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch (e) {
      console.log(`browser profile left behind: ${e.message}`);
    }
  }
}

fs.mkdirSync(OUT, { recursive: true });
const outDir = path.join(OUT, "dist");
await build({
  configFile: false,
  root: ROOT,
  logLevel: "error",
  plugins: [expose],
  build: {
    outDir,
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000,
    minify: !profiling,
  },
});
const server = await preview({
  configFile: false,
  root: ROOT,
  logLevel: "error",
  build: { outDir },
  preview: { port: PORT, strictPort: true },
});
const page = fs.readFileSync(path.join(ROOT, "tools/perf/page.js"), "utf8");
const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
  cwd: ROOT,
})
  .toString()
  .trim();

try {
  for (let pass = 1; pass <= passes; pass++) {
    for (const name of names) {
      const profile = PROFILES[name];
      const suffix = [shots ? "shots" : profiling ? "profile" : pass, tag]
        .filter(Boolean)
        .join("-");
      const file = path.join(OUT, `${name}-${suffix}.json`);
      console.log(`\n== ${name} pass ${pass} ${JSON.stringify(profile)}`);
      await chromeSession(
        profile,
        async ({ evaluate, load, collections, send, problems }) => {
          const result = {
            profile: name,
            pass,
            settings: profile,
            switchedOff: off,
            lowGraphics,
            asCommitted: committed,
            builtFromCopies: instead,
            commit,
            date: new Date().toISOString(),
            machine: {
              cpu: os.cpus()[0].model.trim(),
              memoryGB: Math.round(os.totalmem() / 1073741824),
            },
            cold: await load(),
            runs: [],
            problems,
          };
          console.log(`cold load: ${JSON.stringify(result.cold)}`);
          // (Lamps fade in over the first seconds.)
          await sleep(8000);
          await evaluate(page);
          result.inventory = await evaluate("__audit.inventory()");
          console.log(
            `gpu: ${result.inventory.gpu}  canvas ${result.inventory.canvas.join("x")}`,
          );
          if (args.includes("--overhead")) {
            result.overhead = await evaluate("__audit.overhead()");
            console.log(
              `cost of measuring: ${JSON.stringify(result.overhead)}`,
            );
          }
          if (lampsMode) {
            await evaluate(
              fs.readFileSync(path.join(ROOT, "tools/perf/lamps.js"), "utf8"),
            );
            const lampFile = path.join(
              OUT,
              `${name}-lamps-${[lampsMode, tag].filter(Boolean).join("-")}.json`,
            );
            result.lamps = await evaluate(
              `__lamps.main(${JSON.stringify({ mode: lampsMode, views: lampViews, only: lampOnly })})`,
            );
            fs.writeFileSync(lampFile, JSON.stringify(result, null, 1));
            console.log(`lamps: ${lampFile}`);
            if (problems.length)
              console.log(
                `console:\n${[...new Set(problems)].slice(0, 12).join("\n")}`,
              );
            return;
          }
          const list = await evaluate("__audit.scenarios()");
          for (const s of list) {
            if (only && !only.includes(s.group)) continue;
            const run = () => evaluate(`__audit.run(${JSON.stringify(s.id)})`);
            let out;
            if (shots) {
              const running = run();
              await sleep(1200 + s.ms * 0.4);
              const picture = await send("Page.captureScreenshot", {
                format: "jpeg",
                quality: 70,
              });
              fs.mkdirSync(path.join(OUT, "shots"), { recursive: true });
              fs.writeFileSync(
                path.join(OUT, "shots", `${s.id.replace(/:/g, "_")}.jpg`),
                Buffer.from(picture.result.data, "base64"),
              );
              out = await running;
            } else if (profiling) {
              await send("Profiler.enable");
              await send("Profiler.setSamplingInterval", { interval: 200 });
              await send("HeapProfiler.enable");
              await send("HeapProfiler.startSampling", {
                samplingInterval: 65536,
                includeObjectsCollectedByMajorGC: true,
                includeObjectsCollectedByMinorGC: true,
              });
              await send("Profiler.start");
              out = await run();
              const cpu = (await send("Profiler.stop")).result.profile;
              const heap = (await send("HeapProfiler.stopSampling")).result
                .profile;
              out.hot = {
                cpu: hotFunctions(cpu),
                allocation: allocators(heap),
              };
            } else if (
              s.group === "tour" ||
              s.id === "molotovs-3" ||
              s.id === "worst-chamber"
            ) {
              const traced = await collections(run);
              out = { ...traced.value, gc: traced.gc };
            } else {
              out = await run();
            }
            result.runs.push(out);
            fs.writeFileSync(file, JSON.stringify(result, null, 1));
            console.log(
              `${out.id.padEnd(34)} fps ${String(out.fps).padStart(6)}  frame p50 ${out.frame.p50} p95 ${out.frame.p95} p99 ${out.frame.p99}  cpu ${out.cpu.p50}  gpu ${out.gpu?.p50 ?? "-"}  calls ${out.calls}  spikes ${out.spikes.count}`,
            );
          }
          result.after = await evaluate("__audit.inventory()");
          await send("HeapProfiler.enable");
          await send("HeapProfiler.collectGarbage");
          result.after.heapAfterGcMB = +(
            (await send("Runtime.getHeapUsage")).result.usedSize / 1048576
          ).toFixed(1);
          result.reload = await load();
          console.log(`reload: ${JSON.stringify(result.reload)}`);
          fs.writeFileSync(file, JSON.stringify(result, null, 1));
          if (problems.length)
            console.log(
              `console:\n${[...new Set(problems)].slice(0, 12).join("\n")}`,
            );
        },
      );
    }
  }
} finally {
  server.httpServer.closeAllConnections?.();
  server.httpServer.close();
}
process.exit(0);
