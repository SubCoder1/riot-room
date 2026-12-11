/* global window, document, performance, requestAnimationFrame, setTimeout, PerformanceObserver */
// The audit's in-page half (see README.md). Injected into a running test build
// by audit.mjs; no game file is changed. It times every frame (the whole of the
// game's own work, the draw call part of it, and the GPU where the browser can
// say), and holds the benchmark's scenarios.
(() => {
  const g = window.__g;
  const view = g.renderer;
  const three = view.renderer;
  const gl = three.getContext();
  const timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  const BUDGET = 1000 / 60;

  // ------------------------------------------------------------ instrumentation

  let rec = null;
  let current = null;
  let spans = {};

  const timed = (owner, name, label) => {
    const original = owner?.[name];
    if (typeof original !== "function") return;
    owner[name] = function (...args) {
      if (!rec) return original.apply(this, args);
      const t = performance.now();
      try {
        return original.apply(this, args);
      } finally {
        spans[label] = (spans[label] ?? 0) + performance.now() - t;
      }
    };
  };

  for (const [owner, name, label] of [
    [g.player, "update", "player movement"],
    [g.character, "update", "character animation"],
    [g, "updateTacticalMap", "minimap and HUD"],
    [g, "updateWeaponWheel", "weapon wheel"],
    [g, "updateMission", "mission"],
    [g, "updateArmory", "armory"],
    [g, "updateThrowStance", "throw stance"],
    [g, "updateCombat", "combat simulation"],
    [g, "updateThrowables", "thrown items and effects"],
    [g.fireView, "update", "of which: flames"],
    [g.arena, "update", "night, weather, lamps"],
    [g.venomVessels, "update", "venom plant"],
    [g.venomBreach, "update", "venom plant"],
    [g.venomTank, "update", "venom plant"],
    [g.facilityMarkings, "update", "venom plant"],
    [g.ruinsExitView, "update", "ruins exit"],
    [g.hitFeedback, "update", "damage numbers"],
    [g, "updateShadowBudget", "shadow budget"],
    [view.scene, "updateMatrixWorld", "in drawing: position matrices"],
  ]) {
    timed(owner, name, label);
  }

  const shadowMap = three.shadowMap;
  const shadowRender = shadowMap.render;
  shadowMap.render = function (...args) {
    if (!rec || !current) return shadowRender.apply(this, args);
    const info = three.info.render;
    const calls = info.calls;
    const tris = info.triangles;
    const t = performance.now();
    shadowRender.apply(this, args);
    current.shadowMs = performance.now() - t;
    current.shadowCalls = info.calls - calls;
    current.shadowTris = info.triangles - tris;
  };

  const pending = [];
  const collect = () => {
    while (pending.length && gl.getQueryParameter(pending[0][0], gl.QUERY_RESULT_AVAILABLE)) {
      const [query, frame] = pending.shift();
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT)) frame.gpu = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(query);
    }
  };

  const draw = view.render.bind(view);
  view.render = () => {
    if (!rec || !current) return draw();
    const frame = current;
    let query = null;
    if (timer) {
      collect();
      query = gl.createQuery();
      gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
    }
    const t = performance.now();
    draw();
    frame.draw = performance.now() - t;
    if (query) {
      gl.endQuery(timer.TIME_ELAPSED_EXT);
      pending.push([query, frame]);
    }
    frame.calls = three.info.render.calls;
    frame.tris = three.info.render.triangles;
  };

  const animate = g.animate;
  g.animate = (stamp) => {
    const r = rec;
    if (!r) return animate(stamp);
    const now = performance.now();
    if (current) current.interval = now - current.start;
    const frame = { start: now };
    current = frame;
    spans = {};
    if (r.drive) {
      r.drive((now - r.began) / 1000);
      spans["benchmark driver"] = performance.now() - now;
    }
    animate(stamp);
    frame.cpu = performance.now() - now;
    frame.spans = spans;
    frame.heap = performance.memory?.usedJSHeapSize ?? 0;
    frame.lampMaps = (g.shadowLights ?? []).filter((l) => !l.isDirectionalLight && l.shadow.autoUpdate).length;
    r.frames.push(frame);
  };

  let longTasks = [];
  try {
    new PerformanceObserver((list) => {
      if (rec) for (const e of list.getEntries()) longTasks.push(e.duration);
    }).observe({ entryTypes: ["longtask"] });
  } catch {
    longTasks = null;
  }

  // ------------------------------------------------------------ statistics

  const r2 = (v) => Math.round(v * 100) / 100;
  const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
  const spread = (list) => {
    if (!list.length) return null;
    const s = [...list].sort((a, b) => a - b);
    const at = (q) => r2(s[Math.min(s.length - 1, Math.floor(q * s.length))]);
    return { avg: r2(mean(s)), p50: at(0.5), p95: at(0.95), p99: at(0.99), max: r2(s[s.length - 1]) };
  };

  function summarise(frames, long) {
    const done = frames.filter((f) => f.interval !== undefined);
    const intervals = done.map((f) => f.interval);
    const seconds = intervals.reduce((a, b) => a + b, 0) / 1000;
    const frame = spread(intervals);
    const worst = [...intervals].sort((a, b) => b - a).slice(0, Math.max(1, Math.round(intervals.length * 0.01)));

    let allocated = 0;
    let collections = 0;
    for (let i = 1; i < done.length; i++) {
      const d = done[i].heap - done[i - 1].heap;
      if (d > 0) allocated += d;
      else if (d < -1048576) collections++;
    }

    // Spikes: frames over budget and twice the typical one, and what took them.
    const limit = Math.max(BUDGET, (frame?.p50 ?? 0) * 2);
    // (Whether a collection was in one cannot be told from the heap's size: see
    // `gc` for the browser's own record of the pauses.)
    const spikes = { count: 0, cpu: 0, gpu: 0, neither: 0 };
    let longest = null;
    done.forEach((f) => {
      if (!longest || f.interval > longest.interval) longest = f;
      if (f.interval <= limit) return;
      spikes.count++;
      if (f.cpu > 0.6 * f.interval) spikes.cpu++;
      else if ((f.gpu ?? 0) > 0.6 * f.interval) spikes.gpu++;
      else spikes.neither++;
    });
    const longestFrame = longest && {
      ms: r2(longest.interval),
      cpu: r2(longest.cpu),
      draw: r2(longest.draw ?? 0),
      spans: Object.fromEntries(Object.entries(longest.spans).filter(([, v]) => v >= 1).map(([k, v]) => [k, r2(v)])),
    };

    const labels = new Set(done.flatMap((f) => Object.keys(f.spans)));
    const parts = {};
    for (const label of labels) parts[label] = r2(mean(done.map((f) => f.spans[label] ?? 0)));
    const gpu = done.map((f) => f.gpu).filter((v) => v !== undefined);

    return {
      frames: done.length,
      seconds: r2(seconds),
      fps: r2(done.length / seconds),
      low1Fps: done.length >= 100 ? r2(1000 / mean(worst)) : null,
      frame,
      overBudgetPct: r2((100 * intervals.filter((v) => v > BUDGET).length) / intervals.length),
      over33: intervals.filter((v) => v > 33.4).length,
      cpu: spread(done.map((f) => f.cpu)),
      draw: spread(done.map((f) => f.draw ?? 0)),
      update: spread(done.map((f) => f.cpu - (f.draw ?? 0))),
      shadowMs: spread(done.map((f) => f.shadowMs ?? 0)),
      gpu: gpu.length > done.length / 2 ? spread(gpu) : null,
      calls: Math.round(mean(done.map((f) => f.calls ?? 0))),
      tris: Math.round(mean(done.map((f) => f.tris ?? 0))),
      shadowCalls: Math.round(mean(done.map((f) => f.shadowCalls ?? 0))),
      shadowTris: Math.round(mean(done.map((f) => f.shadowTris ?? 0))),
      lampMaps: r2(mean(done.map((f) => f.lampMaps))),
      parts,
      allocMBps: r2(allocated / 1048576 / seconds),
      collections,
      longTasks: long === null ? null : { count: long.length, max: r2(Math.max(0, ...long)) },
      spikes,
      longestFrame,
    };
  }

  async function record(ms, drive) {
    longTasks &&= [];
    current = null;
    rec = { began: performance.now(), frames: [], drive };
    await new Promise((resolve) => {
      const check = () => (performance.now() - rec.began >= ms && rec.frames.length >= 12 ? resolve() : setTimeout(check, 50));
      check();
    });
    const { frames } = rec;
    rec.drive = null;
    // (A few more frames, for the last GPU timings to come back.)
    await new Promise((resolve) => {
      let n = 8;
      const tick = () => (--n ? requestAnimationFrame(tick) : resolve());
      requestAnimationFrame(tick);
    });
    if (timer) collect();
    const long = longTasks;
    rec = null;
    return summarise(frames.slice(0, -1), long);
  }

  // ------------------------------------------------------------ the world

  const world = g.collision;
  const layout = g.arena.layout;
  const vec = (x, y, z) => g.player.position.clone().set(x, y, z);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const standable = (x, y, z) => !world.isBlocked(x, z, y, 0.4, 1.8) && Math.abs(world.groundHeight(x, z, y + 0.3) - y) < 0.25;

  /** The standable point nearest (x, y, z). */
  const free = (x, y, z) => {
    for (let r = 0; r < 9; r += 0.4) {
      for (let a = 0; a < 6.28; a += r ? 0.4 / r : 7) {
        const px = x + Math.cos(a) * r;
        const pz = z + Math.sin(a) * r;
        if (standable(px, y, pz)) return [px, y, pz];
      }
    }
    return [x, y, z];
  };

  const place = ([x, y, z], yaw = 0, pitch = -0.05) => {
    g.player.teleport(x, y, z);
    g.input.yaw = yaw;
    g.input.pitch = pitch;
  };

  const face = (from, to) => Math.atan2(-(to[0] - from[0]), -(to[2] - from[2]));

  const rooms = () =>
    layout.rooms.map((room) => ({
      id: room.id,
      name: room.name,
      at: free((room.minX + room.maxX) / 2, room.floorY, (room.minZ + room.maxZ) / 2),
    }));

  /** A point `ahead` metres in front of `at` looking along `yaw`, `side` to its right. */
  const ahead = (at, yaw, distance, side = 0, lift = 0) =>
    vec(
      at[0] - Math.sin(yaw) * distance + Math.cos(yaw) * side,
      at[1] + lift,
      at[2] - Math.cos(yaw) * distance - Math.sin(yaw) * side,
    );

  // ------------------------------------------------------------ extra players

  const extras = [];
  async function players(count, at, yaw) {
    while (extras.length < count) {
      const body = new g.character.constructor();
      await body.load("/assets/characters/player.glb");
      view.scene.add(body.group);
      extras.push({ body, last: performance.now() });
    }
    extras.forEach((e, i) => {
      e.body.group.visible = i < count;
      if (i >= count) return;
      // Rows of three, from 4 m out.
      e.body.setTransform(ahead(at, yaw, 4 + Math.floor(i / 3) * 2, ((i % 3) - 1) * 1.6), yaw);
    });
  }
  const walkPlayers = () => {
    const t = performance.now();
    extras.forEach((e, i) => {
      if (!e.body.group.visible) return;
      const s = performance.now();
      e.body.update(Math.min((t - e.last) / 1000, 0.05), ["walk", "run", "idle"][i % 3]);
      e.last = t;
      spans["extra players' animation"] = (spans["extra players' animation"] ?? 0) + performance.now() - s;
    });
  };
  const removePlayers = () => extras.forEach((e) => (e.body.group.visible = false));

  // ------------------------------------------------------------ effects

  /** Keeps grenades, fires and smoke going in front of the camera. */
  const effects = (at, yaw, { grenades, molotovs, smoke }) => {
    let nextBlast = 0;
    let nextFire = 0;
    let nextSmoke = 0;
    let n = 0;
    return (t) => {
      g.playerCombatant.health.reset();
      if (grenades && t >= nextBlast) {
        nextBlast = t + 0.9;
        g.explosions.detonate("bench", ahead(at, yaw, 7, ((n++ % 3) - 1) * 2, 0.1));
      }
      if (molotovs && t >= nextFire) {
        nextFire = t + 5;
        for (let i = 0; i < molotovs; i++) g.fires.ignite("bench", ahead(at, yaw, 6 + (i % 2) * 2, (i - (molotovs - 1) / 2) * 2.2, 0.05));
      }
      if (smoke && t >= nextSmoke) {
        nextSmoke = t + 6;
        for (let i = 0; i < smoke; i++) g.smoke.emit("bench", ahead(at, yaw, 6, (i - (smoke - 1) / 2) * 2.5, 0.05));
      }
    };
  };
  const clearEffects = () => {
    g.fires.clear();
    g.smoke.clear();
    g.projectiles.clear();
    g.playerCombatant.health.reset();
  };

  // ------------------------------------------------------------ weather

  const lightning = g.arena.atmosphere?.lightning;
  const naturalLightning = lightning ? lightning.update.bind(lightning) : null;
  const flash = (level) => {
    if (!lightning) return;
    lightning.update = level === null ? naturalLightning : () => level;
  };
  const rain = g.arena.group.children.find((o) => o.isLineSegments && o.material?.isShaderMaterial);

  // ------------------------------------------------------------ scenarios

  const turning = (at, ms) => ({
    setup: () => place(at, 0),
    drive: (t) => (g.input.yaw = (t / (ms / 1000)) * Math.PI * 2),
  });

  const points = {
    nwYard: () => free(-27.4, 0, -20.9),
    ground: () => free(0, 0, 0),
    eastGround: () => free(13.2, 0, 0.2),
    chamberSouth: () => free(24, -1.2, 5.5),
    chamberExit: () => free(24.6, -1.2, -0.2),
    barracks: () => rooms().find((r) => r.id === "room-barracks").at,
    storage: () => free(15.2, 4, 18.6),
  };
  const ACTION = [-27.4, 0, -20.9];
  const ACTION_YAW = -1.57;

  const list = [];
  const add = (id, group, ms, parts) => list.push({ id, group, ms, ...parts });

  for (const [id, at] of [
    ["ground-nw-yard", "nwYard"],
    ["ground-centre", "ground"],
    ["ground-east", "eastGround"],
  ]) {
    add(id, "courtyard", 6000, { setup: () => place(points[at]()), drive: (t) => (g.input.yaw = (t / 6) * Math.PI * 2) });
  }
  for (const [id, at] of [
    ["chamber-south", "chamberSouth"],
    ["chamber-by-exit", "chamberExit"],
  ]) {
    add(id, "chamber", 6000, { setup: () => place(points[at]()), drive: (t) => (g.input.yaw = (t / 6) * Math.PI * 2) });
  }
  add("barracks", "barracks", 6000, { setup: () => place(points.barracks()), drive: (t) => (g.input.yaw = (t / 6) * Math.PI * 2) });

  for (const room of rooms()) {
    add(`room:${room.id}`, "rooms", 4000, { ...turning(room.at, 4000), room: room.name });
  }

  for (const room of rooms().filter((r) => r.at[1] > 3)) {
    add(`upper:${room.id}`, "upper", 5000, { ...turning(room.at, 5000), room: room.name });
  }

  // A fight in the Ruins chamber: others about and grenades going off.
  {
    let drive;
    let at;
    let yaw;
    add("chamber-combat", "combat", 8000, {
      setup: async () => {
        at = points.chamberSouth();
        yaw = face(at, [at[0] - 4, 0, at[2] - 6]);
        place(at, yaw);
        await players(5, at, yaw);
        drive = effects(at, yaw, { grenades: true });
      },
      drive: (t) => {
        walkPlayers();
        drive(t);
        g.input.yaw = yaw + Math.sin(t * 1.3) * 0.5;
      },
      teardown: () => {
        removePlayers();
        clearEffects();
        g.resetRuinsExit();
      },
    });
  }

  // Straight through every room, 1.5 s in each: what changing rooms costs.
  add("tour", "tour", 1500 * layout.rooms.length, {
    setup: () => place(rooms()[0].at),
    drive: (() => {
      let last = -1;
      let all = null;
      return (t) => {
        all ??= rooms();
        const i = Math.min(all.length - 1, Math.floor(t / 1.5));
        if (i !== last) {
          place(all[i].at, 0);
          last = i;
        }
        g.input.yaw = (t / 1.5) * Math.PI;
      };
    })(),
  });

  for (const count of [0, 1, 5, 9]) {
    add(`players-${count}`, "players", 6000, {
      setup: async () => {
        place(points.nwYard(), ACTION_YAW);
        await players(count, ACTION, ACTION_YAW);
      },
      drive: walkPlayers,
      teardown: removePlayers,
    });
  }

  for (const [id, what] of [
    ["grenades", { grenades: true }],
    ["molotovs-3", { molotovs: 3 }],
    ["smoke-3", { smoke: 3 }],
  ]) {
    const run = () => effects(ACTION, ACTION_YAW, what);
    let drive;
    add(id, "effects", 8000, {
      setup: () => {
        place(points.nwYard(), ACTION_YAW);
        drive = run();
      },
      drive: (t) => drive(t),
      teardown: clearEffects,
    });
  }

  // One throw at a time from a quiet view: the cost of the frame it goes off in.
  for (const [id, where, every, throwOne] of [
    ["hitch-grenade", "nwYard", 2, (at, yaw) => g.explosions.detonate("bench", ahead(at, yaw, 7, 0, 0.1))],
    ["hitch-molotov", "nwYard", 4, (at, yaw) => g.fires.ignite("bench", ahead(at, yaw, 6, 0, 0.05))],
    ["hitch-smoke", "nwYard", 4, (at, yaw) => g.smoke.emit("bench", ahead(at, yaw, 6, 0, 0.05))],
    ["hitch-smoke-barracks", "barracks", 4, (at, yaw) => g.smoke.emit("bench", ahead(at, yaw, 2.5, 0, 0.05))],
  ]) {
    let at;
    let next;
    add(id, "hitch", 8000, {
      setup: () => {
        at = points[where]();
        place(at, ACTION_YAW);
        next = 0.5;
      },
      drive: (t) => {
        g.playerCombatant.health.reset();
        if (t < next) return;
        next += every;
        clearEffects();
        throwOne(at, ACTION_YAW);
      },
      teardown: clearEffects,
    });
  }

  add("exit-blast", "effects", 10000, {
    setup: () => {
      const at = points.chamberExit();
      place(at, face(at, [18.6, 0, -4.2]), 0);
    },
    drive: (() => {
      let lit = false;
      return (t) => {
        g.playerCombatant.health.reset();
        if (!lit && t > 0.5) {
          lit = true;
          g.fires.ignite("bench", vec(19.36, -0.3, -5.02));
        }
        if (t < 0.4) lit = false;
      };
    })(),
    teardown: () => {
      clearEffects();
      g.resetRuinsExit();
    },
  });

  for (const [id, level] of [
    ["night-no-lightning", 0],
    ["night-lightning-held", 1],
    ["night-natural", null],
  ]) {
    add(id, "weather", 6000, {
      setup: () => {
        place(points.nwYard(), ACTION_YAW, 0.15);
        flash(level);
      },
      drive: (t) => (g.input.yaw = ACTION_YAW + Math.sin(t) * 0.8),
      teardown: () => flash(null),
    });
  }
  add("power-off", "weather", 6000, {
    setup: () => {
      place(points.storage());
      g.power.shutDown("generator-main", g.localRole, performance.now() / 1000);
      g.arena.setCircuitPower("interior", false);
    },
    drive: (t) => (g.input.yaw = (t / 6) * Math.PI * 2),
    teardown: () => {
      g.power.set("interior", true);
      g.arena.setCircuitPower("interior", true);
    },
  });

  // Everything at once, in a given place.
  const everything = (id, where) => {
    let drive;
    let at;
    let yaw;
    add(id, "worst", 10000, {
      setup: async () => {
        at = where();
        yaw = id === "worst-yard" ? ACTION_YAW : face(at, [at[0] - 6, 0, at[2] - 4]);
        place(at, yaw);
        flash(1);
        await players(9, at, yaw);
        drive = effects(at, yaw, { grenades: true, molotovs: 3, smoke: 2 });
      },
      drive: (t) => {
        walkPlayers();
        drive(t);
        g.input.yaw = yaw + Math.sin(t * 1.3) * 0.5;
      },
      teardown: () => {
        flash(null);
        removePlayers();
        clearEffects();
        // (The fires near the exit's drums blow it open.)
        g.resetRuinsExit();
      },
    });
  };
  everything("worst-yard", points.nwYard);
  everything("worst-chamber", points.chamberExit);
  everything("worst-barracks", points.barracks);

  // What the time goes on: the same view with one thing at a time taken away.
  // (Measurement only: each is put back.)
  const ratio = three.getPixelRatio();
  // Stops some of the shadow maps being redrawn, whatever the game's own rule says.
  let budget = null;
  let once = [];
  const freeze = (which) => () => {
    budget = g.updateShadowBudget;
    g.updateShadowBudget = function () {
      budget.call(this);
      for (const light of g.shadowLights) if (which(light) && light.shadow.map) light.shadow.autoUpdate = false;
    };
  };
  const thaw = () => (g.updateShadowBudget = budget);
  // Every surface drawn in one unlit colour: what is left is not the lighting.
  const unlit = () => {
    let Basic = null;
    view.scene.traverse((o) => {
      if (o.material?.isMeshBasicMaterial) Basic = o.material.constructor;
    });
    view.scene.overrideMaterial = new Basic({ color: 0x333333 });
  };
  for (const [where, at] of [
    ["yard", "nwYard"],
    ["chamber", "chamberSouth"],
  ]) {
    for (const [what, off, on] of [
      ["as-is", () => {}, () => {}],
      ["render-scale-75", () => three.setPixelRatio(ratio * 0.75), () => three.setPixelRatio(ratio)],
      ["render-scale-50", () => three.setPixelRatio(ratio * 0.5), () => three.setPixelRatio(ratio)],
      [
        "shadows-not-redrawn",
        () => (shadowMap.autoUpdate = false),
        () => (shadowMap.autoUpdate = true),
      ],
      ["sky-shadow-not-redrawn", freeze((l) => l.isDirectionalLight), thaw],
      ["lamp-shadows-not-redrawn", freeze((l) => !l.isDirectionalLight), thaw],
      ["unlit-materials", unlit, () => (view.scene.overrideMaterial = null)],
      [
        "two-sided-in-one-pass",
        () => {
          once = twoPass().map(({ material }) => material);
          for (const m of once) m.forceSinglePass = true;
        },
        () => once.forEach((m) => (m.forceSinglePass = false)),
      ],
      ["culling-off", () => g.roomVisibility && (g.roomVisibility.enabled = false), () => g.roomVisibility && (g.roomVisibility.enabled = true)],
      ["rain-hidden", () => rain && (rain.visible = false), () => rain && (rain.visible = true)],
    ]) {
      add(`what:${where}:${what}`, "diagnosis", 4000, {
        setup: () => {
          place(points[at]());
          off();
        },
        drive: (t) => (g.input.yaw = (t / 4) * Math.PI * 2),
        teardown: on,
      });
    }
  }

  // ------------------------------------------------------------ inventory

  /** The see-through two-sided surfaces three draws in two passes, re-checking the shader on each. */
  const twoPass = () => {
    const found = [];
    view.scene.traverse((o) => {
      if (!o.isMesh) return;
      let visible = true;
      for (let p = o; p; p = p.parent) visible &&= p.visible;
      if (!visible) return;
      for (const m of [o.material].flat()) {
        // (2 is three's DoubleSide.)
        if (m.visible && m.transparent && m.side === 2 && !m.forceSinglePass) found.push({ material: m, object: o });
      }
    });
    return found;
  };

  function inventory() {
    let meshes = 0;
    let shown = 0;
    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    const lights = { point: 0, spot: 0, directional: 0, hemisphere: 0, shadowPoint: 0, shadowSpot: 0, shadowDirectional: 0 };
    let shadowBytes = 0;
    view.scene.traverse((o) => {
      if (o.isMesh || o.isPoints || o.isLine) {
        meshes++;
        let visible = true;
        for (let p = o; p; p = p.parent) visible &&= p.visible;
        if (visible) shown++;
        geometries.add(o.geometry);
        for (const m of [o.material].flat()) {
          materials.add(m);
          for (const v of Object.values(m)) if (v?.isTexture) textures.add(v);
        }
      }
      if (o.isLight) {
        const kind = o.isPointLight ? "point" : o.isSpotLight ? "spot" : o.isDirectionalLight ? "directional" : "hemisphere";
        lights[kind]++;
        if (o.castShadow && o.shadow) {
          lights[`shadow${kind[0].toUpperCase()}${kind.slice(1)}`]++;
          shadowBytes += o.shadow.mapSize.x * o.shadow.mapSize.y * 4 * (o.isPointLight ? 6 : 1);
        }
      }
    });
    const buffers = new Set();
    for (const geometry of geometries) {
      for (const a of [...Object.values(geometry.attributes), geometry.index]) if (a) buffers.add((a.data ?? a).array);
    }
    let textureBytes = 0;
    for (const t of textures) textureBytes += (t.image?.width ?? 0) * (t.image?.height ?? 0) * 4 * (t.generateMipmaps ? 4 / 3 : 1);
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const mb = (v) => r2(v / 1048576);
    return {
      gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "unknown",
      gpuTimer: !!timer,
      canvas: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      pixelRatio: three.getPixelRatio(),
      meshes,
      meshesShown: shown,
      geometries: geometries.size,
      materials: materials.size,
      textures: textures.size,
      programs: three.info.programs.length,
      geometryMB: mb([...buffers].reduce((a, b) => a + b.byteLength, 0)),
      textureMB: mb(textureBytes),
      shadowMapMB: mb(shadowBytes),
      heapMB: mb(performance.memory?.usedJSHeapSize ?? 0),
      lights,
      twoPassSurfaces: twoPass().length,
      twoPassNames: [...new Set(twoPass().map(({ object }) => object.name || object.parent?.name || object.type))].slice(0, 12),
      culling: g.roomVisibility?.status ?? null,
      title: document.title,
    };
  }

  /** Frames a second counted alone, then while recording, turn about: what measuring costs. */
  async function overhead() {
    const count = (ms) =>
      new Promise((resolve) => {
        const began = performance.now();
        let frames = 0;
        const tick = () => {
          frames++;
          if (performance.now() - began >= ms) resolve(r2((frames * 1000) / (performance.now() - began)));
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    place(points.nwYard(), ACTION_YAW);
    await wait(2000);
    const plain = [];
    const measured = [];
    for (let i = 0; i < 4; i++) {
      plain.push(await count(3000));
      const counting = count(3000);
      await record(3000);
      measured.push(await counting);
    }
    return { plain, measured, differencePct: r2(100 * (1 - mean(measured) / mean(plain))) };
  }

  window.__audit = {
    overhead,
    inventory,
    scenarios: () => list.map(({ id, group, ms, room }) => ({ id, group, ms, room })),
    // One scenario's own parts, for lamps.js (the lamp profiler).
    scenario: (id) => list.find((x) => x.id === id),
    async run(id) {
      const s = list.find((x) => x.id === id);
      await s.setup();
      await wait(1200);
      const out = await record(s.ms, s.drive);
      const hidden = g.roomVisibility?.hiddenAt(view.camera.position).length ?? 0;
      // What was really going on at the end of it, to check the scenario did its job.
      const state = {
        at: g.player.position.toArray().map(r2),
        fires: g.fires.list?.length,
        smoke: g.smoke.list?.length,
        exit: g.breach.phase,
        players: extras.filter((e) => e.body.group.visible).length,
      };
      await s.teardown?.();
      return { id, group: s.group, room: s.room, culled: hidden, state, ...out, programs: three.info.programs.length };
    },
  };
  return list.length;
})();
