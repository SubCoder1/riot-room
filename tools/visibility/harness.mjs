// Runs steps in the game in a headless Chrome of its own (stopped when done),
// against one of:
//  - "build" (default): a production build (same bundler, same minification) of
//    the game plus the checks page; no game file changes, the build hands the
//    running game to the page (window.__g) as it bundles Game.ts;
//  - "prod": the plain production build (`vite build`), untouched;
//  - "blank": a page with no game, from a dev server (the shadow test).
/* global console, URL, setTimeout, fetch, WebSocket, process, Buffer */
import { spawn, spawnSync, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { build, createServer, preview } from "vite";

export const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../..");
export const OUT = path.join(ROOT, "shots.local/visibility");

const PORT = 5198;
const DEBUG = 9334;
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const HOOK_AT = "this.arena.group.add(this.facilityMarkings.group);";

const exposeGame = {
  name: "expose-game",
  enforce: "pre",
  transform(code, id) {
    if (!id.replace(/\\/g, "/").endsWith("/src/game/Game.ts")) return null;
    if (!code.includes(HOOK_AT)) throw new Error("expose-game: Game.ts changed; update the hook point");
    return { code: code.replace(HOOK_AT, `${HOOK_AT}\n    (window as unknown as { __g: unknown }).__g = this;`), map: null };
  },
};

export const gitHead = () => {
  const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT }).toString().trim();
  const dirty = execFileSync("git", ["status", "--porcelain", "--", "src", "public"], { cwd: ROOT }).toString().trim();
  return dirty ? `${head}+uncommitted` : head;
};

export const buildDir = (mode) => path.join(OUT, mode === "prod" ? "dist-prod" : "dist-checks");

export async function buildGame(mode) {
  const outDir = buildDir(mode);
  await build({
    configFile: false,
    root: ROOT,
    logLevel: "error",
    plugins: mode === "prod" ? [] : [exposeGame],
    build: {
      outDir,
      emptyOutDir: true,
      chunkSizeWarningLimit: 4000,
      rollupOptions: mode === "prod" ? undefined : { input: path.join(ROOT, "tools/visibility/page/validation.html") },
    },
  });
  return outDir;
}

export async function withGame(logName, work, options = {}) {
  const mode = options.mode ?? "build";
  fs.mkdirSync(OUT, { recursive: true });
  const log = path.join(OUT, logName);
  fs.writeFileSync(log, `# ${new Date().toISOString()} commit ${gitHead()} mode ${mode}\n`);
  const say = (line) => {
    fs.appendFileSync(log, line + "\n");
    console.log(line);
  };
  let server;
  if (mode === "blank") {
    server = await createServer({ configFile: false, root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true, watch: { ignored: ["**/shots.local/**"] } } });
    await server.listen();
  } else {
    const outDir = await buildGame(mode);
    server = await preview({ configFile: false, root: ROOT, logLevel: "error", build: { outDir }, preview: { port: PORT, strictPort: true } });
  }
  const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${path.join(ROOT, "node_modules/.cache/chrome-visibility")}`, "--window-size=1600,900", "--use-angle=d3d11", "--enable-gpu", "--disable-gpu-vsync", "--disable-frame-rate-limit", "--enable-precise-memory-info", "about:blank"], { stdio: "ignore" });
  try {
    let target = null;
    for (let i = 0; i < 100 && !target; i++) {
      await new Promise((r) => setTimeout(r, 200));
      try {
        target = (await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json()).find((t) => t.type === "page");
      } catch {
        /* not up yet */
      }
    }
    if (!target) throw new Error("Chrome did not start");
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    let id = 0;
    const pending = new Map();
    const consoleLines = [];
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      } else if (msg.method === "Runtime.exceptionThrown") {
        consoleLines.push("EXCEPTION " + JSON.stringify(msg.params.exceptionDetails).slice(0, 400));
      } else if (msg.method === "Runtime.consoleAPICalled") {
        const text = msg.params.args.map((a) => a.value ?? a.description).join(" ");
        if (msg.params.type === "error" || msg.params.type === "warning" || text.startsWith("[visibility]")) consoleLines.push(`${msg.params.type}: ${text.slice(0, 600)}`);
      }
    };
    await new Promise((r) => (ws.onopen = r));
    const send = (method, params = {}) =>
      new Promise((r) => {
        const i = ++id;
        pending.set(i, r);
        ws.send(JSON.stringify({ id: i, method, params }));
      });
    const evaluate = async (expression) => {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 800));
      return r.result?.result?.value;
    };
    await send("Runtime.enable");
    await send("Page.enable");
    await send("Network.enable");
    await send("Network.setCacheDisabled", { cacheDisabled: true });
    await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
    const screenshot = async (file) => {
      const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 84 });
      fs.writeFileSync(path.join(OUT, file), Buffer.from(shot.result.data, "base64"));
    };
    // GAME_QUERY=msaa=2 runs the same checks on a game started with that address option.
    const extra = process.env.GAME_QUERY ?? "";
    const navigate = (url) =>
      send("Page.navigate", {
        url: `http://localhost:${PORT}${url}${extra ? (url.includes("?") ? "&" : "?") + extra : ""}`,
      });
    const load = async () => {
      if (mode === "blank") {
        await navigate("/tools/visibility/page/blank.html");
        await new Promise((r) => setTimeout(r, 1500));
        await evaluate(`import("/tools/visibility/page/shadow.ts").then(() => true)`);
        return;
      }
      await navigate("/tools/visibility/page/validation.html");
      for (let i = 0; i < 240; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        if (await evaluate("!!window.__v5e").catch(() => false)) break;
      }
      await evaluate("window.__g.ready.then(() => true)");
      await new Promise((r) => setTimeout(r, 3000));
    };
    if (mode !== "prod") await load();
    const step = async (name, expression) => {
      const t0 = Date.now();
      try {
        const value = await evaluate(expression);
        say(`${name} (${((Date.now() - t0) / 1000).toFixed(0)} s) -> ${typeof value === "string" ? value : JSON.stringify(value)}`);
        return value;
      } catch (e) {
        say(`${name} -> ERROR ${e.message}`);
        throw e;
      }
    };
    await work({ step, evaluate, load, navigate, screenshot, say, consoleLines, outDir: mode === "blank" ? null : buildDir(mode) });
    if (consoleLines.length && mode !== "prod") say(`console (first 40):\n${[...new Set(consoleLines)].slice(0, 40).join("\n")}`);
    ws.close();
  } finally {
    spawnSync("taskkill", ["/PID", String(chrome.pid), "/T", "/F"], { stdio: "ignore" });
    await server.close();
  }
}
