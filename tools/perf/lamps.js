/* global window, performance, requestAnimationFrame, setTimeout */
// The lamp profiler (development only; see README.md). Injected by audit.mjs
// --lamps=... after page.js, into the test build the audit makes: no game file is
// changed, nothing is saved into the map, and every change it makes to a lamp is
// put back (`apply()` with nothing, or the end of `main`).
//
// What it measures, in the frames the game really draws:
//   - for each lamp with a shadow, its share of the shadow pass: GPU time (a timer
//     query round the cache's `draw(light)`, which holds the lamp's restore, its
//     movers and three's own drawing of the map), CPU time, draw calls, triangles,
//     and what the cache did (drew it, only restored it, skipped it, or the lamp
//     was not asked for a map at all);
//   - the rest of the frame's GPU time (everything after the shadow pass);
//   - the same with parts taken away, one change at a time, each bracketed by
//     unchanged runs on both sides (the chip drifts 1.5% to 2.5% between runs):
//       frozen     the lamp's map is not redrawn (the shadow pass of it only);
//       silenced   the lamp's intensity is 0: the shader skips its shadow read and
//                  its lighting (the map is still drawn);
//       noshadow   castShadow off: no map, no read; the lamp still lights (the
//                  shaders are built again);
//       off        visible off: nothing of it at all (the shaders are built again).
// So, per lamp: pass = base - frozen; reads and lighting = base - silenced;
// and for groups noshadow and off split the rest.
(() => {
  const g = window.__g;
  const view = g.renderer;
  const three = view.renderer;
  const gl = three.getContext();
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const cache = g.shadowCache;
  if (!cache)
    throw new Error("lamps.js: the shadow cache is off (?shadowcache=off)");
  const shadowMap = three.shadowMap;
  const info = three.info.render;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const r2 = (v) => Math.round(v * 100) / 100;
  const mean = (list) =>
    list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;

  // ------------------------------------------------------------ the lamps

  const allLights = [];
  view.scene.traverse((o) => {
    if (o.isLight) allLights.push(o);
  });
  const shadowLights = allLights.filter((l) => l.castShadow);
  const kindOf = (l) =>
    l.isPointLight
      ? "point"
      : l.isSpotLight
        ? "spot"
        : l.isDirectionalLight
          ? "sky"
          : "hemisphere";
  const at = (l) => {
    l.updateWorldMatrix(true, false);
    const e = l.matrixWorld.elements;
    return [r2(e[12]), r2(e[13]), r2(e[14])];
  };
  const nameOf = new Map();
  for (const l of allLights) {
    const p = at(l);
    nameOf.set(
      l,
      l.name ||
        (l.isDirectionalLight
          ? "sky"
          : `${kindOf(l)}@${Math.round(p[0] * 10) / 10},${Math.round(p[2] * 10) / 10}`),
    );
  }
  const orig = new Map(
    allLights.map((l) => [l, { visible: l.visible, cast: l.castShadow }]),
  );

  /** What the lamps are, as they stand now. */
  function inventory() {
    const eye = view.camera.position;
    const lamps = shadowLights.map((l) => {
      const p = at(l);
      const d = Math.hypot(p[0] - eye.x, p[1] - eye.y, p[2] - eye.z);
      const reach = (l.distance ?? 0) * 1.5 + 3;
      return {
        name: nameOf.get(l),
        kind: kindOf(l),
        at: p,
        mapSize: l.shadow.mapSize.x,
        faces: l.isPointLight ? 6 : 1,
        distance: l.distance ?? null,
        intensity: r2(l.intensity),
        lit: l.color.r + l.color.g + l.color.b > 0.02 && l.intensity > 0,
        visible: l.visible,
        autoUpdate: l.shadow.autoUpdate,
        metresFromEye: r2(d),
        withinReach: l.isDirectionalLight ? true : d <= reach,
      };
    });
    const kinds = { point: 0, spot: 0, sky: 0, hemisphere: 0 };
    const lit = { point: 0, spot: 0 };
    for (const l of allLights) {
      if (!l.visible) continue;
      kinds[kindOf(l)]++;
      if (
        !l.castShadow &&
        (l.isPointLight || l.isSpotLight) &&
        l.intensity > 0 &&
        l.color.r + l.color.g + l.color.b > 0.02
      )
        lit[kindOf(l)]++;
    }
    return {
      eye: [r2(eye.x), r2(eye.y), r2(eye.z)],
      visibleLights: kinds,
      nonShadowLampsOn: lit,
      shadowLamps: lamps,
    };
  }

  // ------------------------------------------------------------ changes

  const saved = new Map();
  let frozen = new Set();
  let silenced = new Set();
  let budget = null;

  const pick = (tokens = []) => {
    const out = new Set();
    for (const t of tokens) {
      if (t === "@all") shadowLights.forEach((l) => out.add(l));
      else if (t === "@lamps")
        shadowLights
          .filter((l) => !l.isDirectionalLight)
          .forEach((l) => out.add(l));
      else if (t === "@sky")
        shadowLights
          .filter((l) => l.isDirectionalLight)
          .forEach((l) => out.add(l));
      // (The lamps no frame of this view could ask for a map: out of the game's reach for them.)
      else if (t === "@far")
        inventory()
          .shadowLamps.filter((x) => !x.withinReach)
          .forEach((x) =>
            out.add(allLights.find((l) => nameOf.get(l) === x.name)),
          );
      else if (t === "@near")
        inventory()
          .shadowLamps.filter((x) => x.withinReach && x.kind !== "sky")
          .forEach((x) =>
            out.add(allLights.find((l) => nameOf.get(l) === x.name)),
          );
      else if (t === "@nonshadow")
        allLights
          .filter((l) => !orig.get(l).cast && (l.isPointLight || l.isSpotLight))
          .forEach((l) => out.add(l));
      else {
        const l = allLights.find((x) => nameOf.get(x) === t);
        if (!l) throw new Error(`lamps.js: no lamp called ${t}`);
        out.add(l);
      }
    }
    return out;
  };

  /** Lets the cache draw a lamp's map from scratch (its kept depth went stale while the lamp had no shadow). */
  const forget = (l) => {
    const kept = cache.kept.get(l);
    if (kept) {
      cache.free(gl, kept);
      cache.kept.delete(l);
    }
  };

  /** Puts everything back as the game has it. */
  function restoreAll() {
    if (budget) {
      g.updateShadowBudget = budget;
      budget = null;
    }
    let rebuilt = false;
    for (const [l, o] of orig) {
      if (l.visible !== o.visible) {
        l.visible = o.visible;
        rebuilt = true;
      }
      if (l.castShadow !== o.cast) {
        l.castShadow = o.cast;
        if (o.cast) forget(l);
        rebuilt = true;
      }
    }
    for (const [l, v] of saved) l.intensity = v;
    saved.clear();
    frozen = new Set();
    silenced = new Set();
    // (Only a build copy with the probe switch has it; see plan("probe").)
    window.__lrProbe?.(0);
    return rebuilt;
  }

  /** Sets one change (or none) and says whether the shaders have to be built again. */
  function apply(cfg = {}) {
    restoreAll();
    frozen = pick(cfg.frozen);
    silenced = pick(cfg.silenced);
    const noshadow = pick(cfg.noshadow);
    const off = pick(cfg.off);
    for (const l of noshadow) l.castShadow = false;
    for (const l of off) l.visible = false;
    if (cfg.probe) window.__lrProbe?.(cfg.probe);
    if (frozen.size) {
      budget = g.updateShadowBudget;
      g.updateShadowBudget = function () {
        budget.call(this);
        for (const l of frozen) if (l.shadow.map) l.shadow.autoUpdate = false;
      };
    }
    return noshadow.size + off.size > 0;
  }

  // ------------------------------------------------------------ the timers

  const pending = [];
  const collect = () => {
    while (
      pending.length &&
      gl.getQueryParameter(pending[0][0], gl.QUERY_RESULT_AVAILABLE)
    ) {
      const [query, set] = pending.shift();
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT))
        set(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(query);
    }
  };

  let P = null;

  const plainDraw = cache.draw;
  cache.draw = function (light, plain) {
    if (!P?.frame) return plainDraw.call(this, light, plain);
    const t0 = performance.now();
    const calls0 = info.calls;
    const tris0 = info.triangles;
    const c0 = { ...cache.lastFrame };
    const query = timer ? gl.createQuery() : null;
    if (query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
    try {
      return plainDraw.call(this, light, plain);
    } finally {
      if (query) gl.endQuery(timer.TIME_ELAPSED_EXT);
      const c1 = cache.lastFrame;
      const seg = {
        name: nameOf.get(light),
        kind:
          c1.drawn > c0.drawn
            ? "drawn"
            : c1.restored > c0.restored
              ? "restored"
              : c1.skipped > c0.skipped
                ? "skipped"
                : "off",
        cpu: performance.now() - t0,
        calls: info.calls - calls0,
        tris: info.triangles - tris0,
        gpu: undefined,
      };
      P.frame.segs.push(seg);
      if (query) pending.push([query, (ms) => (seg.gpu = ms)]);
    }
  };

  const plainShadow = shadowMap.render;
  shadowMap.render = function (...args) {
    if (!P?.frame) return plainShadow.apply(this, args);
    const t0 = performance.now();
    try {
      plainShadow.apply(this, args);
    } finally {
      P.frame.shadowCpu = performance.now() - t0;
      if (timer) {
        // (Everything the frame does after the shadow pass.)
        const query = gl.createQuery();
        gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
        P.main = { query, frame: P.frame };
      }
    }
  };

  const plainRender = view.render;
  view.render = () => {
    // (Applied on every frame, recording or not: the game sets some intensities itself.)
    for (const l of silenced) {
      if (!saved.has(l)) saved.set(l, l.intensity);
      l.intensity = 0;
    }
    if (!P) return plainRender();
    if (timer) collect();
    const t0 = performance.now();
    const frame = { start: t0, segs: [], shadowCpu: 0, gpuMain: undefined };
    P.frame = frame;
    P.main = null;
    try {
      plainRender();
    } finally {
      if (P.main) {
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        const { query, frame: f } = P.main;
        pending.push([query, (ms) => (f.gpuMain = ms)]);
      }
      frame.draw = performance.now() - t0;
      frame.calls = info.calls;
      frame.tris = info.triangles;
      frame.cache = { ...cache.lastFrame };
      P.frames.push(frame);
      P.frame = null;
    }
  };

  const plainAnimate = g.animate;
  g.animate = (stamp) => {
    if (!P) return plainAnimate(stamp);
    if (P.drive) P.drive((performance.now() - P.began) / 1000);
    const t0 = performance.now();
    plainAnimate(stamp);
    P.animate.push(performance.now() - t0);
  };

  // ------------------------------------------------------------ recording

  /** Waits until the frames are ordinary again (the shaders built, the maps drawn). */
  async function settle(rebuilt) {
    await wait(rebuilt ? 2500 : 600);
    let good = 0;
    let last = performance.now();
    const limit = 400;
    const began = last;
    await new Promise((resolve) => {
      const tick = () => {
        const now = performance.now();
        good = now - last < limit ? good + 1 : 0;
        last = now;
        if (good >= 8 || now - began > 90000) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  async function record(ms, drive) {
    P = {
      frames: [],
      animate: [],
      frame: null,
      main: null,
      began: performance.now(),
      drive,
    };
    await new Promise((resolve) => {
      const check = () =>
        performance.now() - P.began >= ms && P.frames.length >= 12
          ? resolve()
          : setTimeout(check, 50);
      check();
    });
    const { frames, animate } = P;
    P = null;
    // (A few more frames for the last timer results.)
    for (let i = 0; timer && pending.length && i < 90; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      collect();
    }
    return summarise(frames.slice(1, -1), animate);
  }

  function summarise(frames, animate) {
    for (let i = 1; i < frames.length; i++)
      frames[i].interval = frames[i].start - frames[i - 1].start;
    const done = frames.filter((f) => f.interval !== undefined);
    const withGpu = done.filter(
      (f) =>
        f.gpuMain !== undefined && f.segs.every((s) => s.gpu !== undefined),
    );
    const sum = (f) => f.segs.reduce((a, s) => a + s.gpu, 0);
    const names = new Set(done.flatMap((f) => f.segs.map((s) => s.name)));
    const lamps = {};
    for (const name of names) {
      const rows = done.flatMap((f) => f.segs.filter((s) => s.name === name));
      const timed = rows.filter((s) => s.gpu !== undefined);
      const kinds = {};
      for (const s of rows) kinds[s.kind] = (kinds[s.kind] ?? 0) + 1;
      lamps[name] = {
        frames: rows.length,
        gpu: r2(mean(timed.map((s) => s.gpu))),
        cpu: r2(mean(rows.map((s) => s.cpu))),
        calls: Math.round(mean(rows.map((s) => s.calls))),
        tris: Math.round(mean(rows.map((s) => s.tris))),
        kinds: Object.fromEntries(
          Object.entries(kinds).map(([k, v]) => [k, r2(v / rows.length)]),
        ),
      };
    }
    return {
      frames: done.length,
      frameMs: r2(mean(done.map((f) => f.interval))),
      animateMs: r2(mean(animate)),
      drawCpuMs: r2(mean(done.map((f) => f.draw))),
      shadowCpuMs: r2(mean(done.map((f) => f.shadowCpu))),
      gpuMs: r2(mean(withGpu.map((f) => sum(f) + f.gpuMain))),
      gpuShadowMs: r2(mean(withGpu.map(sum))),
      gpuMainMs: r2(mean(withGpu.map((f) => f.gpuMain))),
      gpuFrames: withGpu.length,
      calls: Math.round(mean(done.map((f) => f.calls))),
      tris: Math.round(mean(done.map((f) => f.tris))),
      cache: {
        drawn: r2(mean(done.map((f) => f.cache.drawn))),
        restored: r2(mean(done.map((f) => f.cache.restored))),
        skipped: r2(mean(done.map((f) => f.cache.skipped))),
        texelsK: Math.round(mean(done.map((f) => f.cache.texels)) / 1000),
      },
      lamps,
    };
  }

  // ------------------------------------------------------------ the run

  /** The changes to try, from the lamps that have a shadow in this build. */
  function plan(mode) {
    const names = shadowLights
      .filter((l) => !l.isDirectionalLight)
      .map((l) => nameOf.get(l));
    const groups = [
      ["frozen all lamps", { frozen: ["@lamps"] }],
      ["frozen sky", { frozen: ["@sky"] }],
      ["frozen all", { frozen: ["@all"] }],
      ["silenced all lamps", { silenced: ["@lamps"] }],
      ["silenced sky", { silenced: ["@sky"] }],
      ["silenced all", { silenced: ["@all"] }],
      ["noshadow all lamps", { noshadow: ["@lamps"] }],
      ["noshadow sky", { noshadow: ["@sky"] }],
      ["noshadow all", { noshadow: ["@all"] }],
      ["off all lamps", { off: ["@lamps"] }],
      ["off all", { off: ["@all"] }],
      ["off non-shadow lamps", { off: ["@nonshadow"] }],
    ];
    if (mode === "inventory") return [];
    if (mode === "groups") return groups;
    if (mode === "each") {
      return [
        ...groups,
        ...names.flatMap((n) => [
          [`frozen ${n}`, { frozen: [n] }],
          [`silenced ${n}`, { silenced: [n] }],
        ]),
      ];
    }
    if (mode === "lamps")
      return names.flatMap((n) => [
        [`frozen ${n}`, { frozen: [n] }],
        [`silenced ${n}`, { silenced: [n] }],
      ]);
    // Needs a build copy whose shader has the probe switch (a lamp loop body that every
    // pixel skips as if out of reach, with no recompile): what is left is the
    // code's own price, not what it does. `off far lamps` for the whole price.
    if (mode === "probe") {
      return [
        ["probe: every shadow lamp skipped", { probe: 1 }],
        ["off far lamps", { off: ["@far"] }],
        [
          "probe: every shadow lamp skipped, maps frozen",
          { probe: 1, frozen: ["@all"] },
        ],
      ];
    }
    // The ceiling of a constant-count lamp set: the lamps that are out of reach are gone / shadowless, and the same for the near ones.
    if (mode === "far") {
      return [
        ["off far lamps", { off: ["@far"] }],
        ["noshadow far lamps", { noshadow: ["@far"] }],
        ["off near lamps", { off: ["@near"] }],
      ];
    }
    // What each lamp costs the shaders: its shadow taken away (it still lights), then the lamp gone.
    if (mode === "structure") {
      return [
        ...groups.filter(([label]) => /^(noshadow|off)/.test(label)),
        ...names.flatMap((n) => [
          [`noshadow ${n}`, { noshadow: [n] }],
          [`off ${n}`, { off: [n] }],
        ]),
      ];
    }
    throw new Error(`lamps.js: mode ${mode}`);
  }

  /**
   * How many shadow lamps could light anything in view: over many poses, the lamps whose light
   * sphere (centre, reach) meets the camera's view volume, by kind, and those within the game's
   * map-redraw reach of the eye. (A lamp outside both cannot change a pixel.)
   */
  function census() {
    const cam = view.camera;
    const layout = g.arena.layout;
    let seed = 4242;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const poses = [];
    const group = [];
    for (const r of layout.rooms) {
      for (let i = 0; i < 12; i++) {
        poses.push([
          r.minX + 0.5 + random() * (r.maxX - r.minX - 1),
          r.floorY + 1.6,
          r.minZ + 0.5 + random() * (r.maxZ - r.minZ - 1),
          random() * 0.9 - 0.55,
          random() * 6.283,
        ]);
        group.push(r.id === "room-ruins-chamber" ? "chamber" : "rooms");
      }
    }
    for (let i = 0; i < 300; i++) {
      poses.push([
        -34 + random() * 74,
        [1.6, 1.6, 5.6, 9.5, -0.2][i % 5],
        -26 + random() * 52,
        random() * 0.9 - 0.55,
        random() * 6.283,
      ]);
      group.push("outdoors");
    }
    const lamps = shadowLights.filter((l) => !l.isDirectionalLight);
    const centres = lamps.map((l) => at(l));
    const before = { p: cam.position.clone(), r: cam.rotation.clone() };
    const rows = [];
    for (let k = 0; k < poses.length; k++) {
      const [x, y, z, pitch, yaw] = poses[k];
      cam.position.set(x, y, z);
      cam.rotation.set(pitch, yaw, 0, "YXZ");
      cam.updateMatrixWorld(true);
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      const m = cam.projectionMatrix
        .clone()
        .multiply(cam.matrixWorldInverse).elements;
      const row = (i) => [m[i], m[i + 4], m[i + 8], m[i + 12]];
      const add = (a, b, s) => a.map((v, i) => v + s * b[i]);
      const r3 = row(3);
      const planes = [
        add(r3, row(0), 1),
        add(r3, row(0), -1),
        add(r3, row(1), 1),
        add(r3, row(1), -1),
        add(r3, row(2), 1),
        add(r3, row(2), -1),
      ];
      let point = 0;
      let spot = 0;
      let reachPoint = 0;
      let reachSpot = 0;
      lamps.forEach((l, i) => {
        const c = centres[i];
        const radius = l.distance;
        const inView = planes.every(
          ([a, b, cc, d]) =>
            (a * c[0] + b * c[1] + cc * c[2] + d) / Math.hypot(a, b, cc) >=
            -radius,
        );
        const near =
          Math.hypot(c[0] - x, c[1] - y, c[2] - z) <= radius * 1.5 + 3;
        if (inView) {
          if (l.isPointLight) point++;
          else spot++;
        }
        if (near) {
          if (l.isPointLight) reachPoint++;
          else reachSpot++;
        }
      });
      rows.push({ group: group[k], point, spot, reachPoint, reachSpot });
    }
    cam.position.copy(before.p);
    cam.rotation.copy(before.r);
    cam.updateMatrixWorld(true);
    const stat = (list) => {
      const s = [...list].sort((a, b) => a - b);
      const hist = {};
      for (const v of s) hist[v] = (hist[v] ?? 0) + 1;
      return {
        max: s[s.length - 1],
        mean: r2(mean(s)),
        p90: s[Math.floor(s.length * 0.9)],
        hist,
      };
    };
    const out = {
      lamps: {
        point: lamps.filter((l) => l.isPointLight).length,
        spot: lamps.filter((l) => !l.isPointLight).length,
      },
    };
    for (const grp of ["all", "chamber", "rooms", "outdoors"]) {
      const sel = rows.filter((r) => grp === "all" || r.group === grp);
      out[grp] = {
        poses: sel.length,
        inView: {
          point: stat(sel.map((r) => r.point)),
          spot: stat(sel.map((r) => r.spot)),
          both: stat(sel.map((r) => r.point + r.spot)),
        },
        withinReach: {
          point: stat(sel.map((r) => r.reachPoint)),
          spot: stat(sel.map((r) => r.reachSpot)),
          both: stat(sel.map((r) => r.reachPoint + r.reachSpot)),
        },
      };
    }
    return out;
  }

  async function main({ mode = "inventory", views, only = null }) {
    if (mode === "census") return { mode, census: census() };
    const out = { mode, timer: !!timer, views: {} };
    for (const id of views) {
      const s = window.__audit.scenario(id);
      const record1 = async (cfg) => {
        const rebuilt = apply(cfg);
        await s.setup();
        await settle(rebuilt);
        // (Shaders built again are built when a surface first comes into view:
        // one whole turn, not recorded, so the recorded one has none to build.)
        if (rebuilt) await record(s.ms, s.drive);
        const r = await record(s.ms, s.drive);
        await s.teardown?.();
        return r;
      };
      const entry = { id, ms: s.ms };
      await s.setup();
      await settle(false);
      entry.inventory = inventory();
      await s.teardown?.();
      entry.base = [];
      entry.runs = [];
      const base = async () => {
        const r = await record1();
        entry.base.push(r);
        return r;
      };
      let before = await base();
      for (const [label, cfg] of plan(mode)) {
        if (only && !only.some((p) => label.includes(p))) continue;
        const run = await record1(cfg);
        const after = await base();
        entry.runs.push({
          label,
          cfg,
          run: { ...run, lamps: undefined },
          before: before.frameMs,
          after: after.frameMs,
          gpuBefore: before.gpuMs,
          gpuAfter: after.gpuMs,
        });
        before = after;
      }
      apply();
      out.views[id] = entry;
    }
    apply();
    return out;
  }

  window.__lamps = { main, inventory, apply, record, settle };
})();
