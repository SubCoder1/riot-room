/* global window, __g, performance, requestAnimationFrame */
// Injected into the page by perf.mjs (local only). Measures the running game.
(() => {
  const pct = (list, p) => {
    if (!list.length) return 0;
    const s = [...list].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.floor(p * s.length))];
  };
  const avg = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
  const r2 = (v) => Math.round(v * 100) / 100;

  window.__gpuInfo = () => {
    const gl = __g.renderer.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "unknown";
  };

  /** What is drawn this frame, from the scene graph. */
  window.__sceneStats = () => {
    const g = __g;
    let meshes = 0, visibleMeshes = 0, shadowCasters = 0, tris = 0;
    const geos = new Set(), mats = new Set();
    const lights = { point: 0, spot: 0, dir: 0, shadowPoint: 0, shadowSpot: 0, shadowDir: 0, liveShadowPoint: 0, liveShadowSpot: 0 };
    g.renderer.scene.traverse((o) => {
      if (o.isMesh || o.isInstancedMesh || o.isPoints || o.isLine) {
        meshes++;
        let vis = true;
        for (let p = o; p; p = p.parent) if (!p.visible) { vis = false; break; }
        if (vis) visibleMeshes++;
        if (vis && o.castShadow) shadowCasters++;
        if (o.geometry) {
          geos.add(o.geometry);
          const idx = o.geometry.index;
          const n = idx ? idx.count : o.geometry.attributes.position?.count ?? 0;
          if (vis && o.isMesh) tris += (n / 3) * (o.isInstancedMesh ? o.count : 1);
        }
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m && mats.add(m));
      }
      if (o.isLight) {
        const k = o.isPointLight ? "point" : o.isSpotLight ? "spot" : o.isDirectionalLight ? "dir" : null;
        if (!k) return;
        lights[k]++;
        if (o.castShadow) {
          const K = k[0].toUpperCase() + k.slice(1);
          lights["shadow" + K]++;
          if (o.shadow.autoUpdate && (k !== "dir")) lights["liveShadow" + K]++;
        }
      }
    });
    return { meshes, visibleMeshes, shadowCasters, sceneTris: Math.round(tris), geometries: geos.size, materials: mats.size, lights };
  };

  /** Runs the game for `ms`, timing every frame. */
  window.__measure = async (ms = 4000) => {
    const g = __g;
    const R = g.renderer;
    const gl = R.renderer.getContext();
    const px = new Uint8Array(4);
    const origRender = R.render;
    const origAnimate = g.animate;
    const frame = [], cpu = [], renderJs = [], renderSync = [];
    let calls = [], tris = [];
    const shadowTris = [], shadowCalls = [];
    const sm = R.renderer.shadowMap;
    const origSm = sm.render;
    let sT = 0, sC = 0;

    // Per light: where each light's shadow pass starts (its map bound as the target).
    let marks = [];
    let lampT = 0, lampC = 0, lampM = 0;
    const lampMaps = [];
    const lampTris = [], lampCalls = [];
    const wrapped = [];
    const shadowLights = [];
    g.renderer.scene.traverse((o) => {
      if (o.isLight && o.castShadow && o.shadow) shadowLights.push(o);
    });
    const origTarget = R.renderer.setRenderTarget;
    let lastTarget = null;
    R.renderer.setRenderTarget = function (target, ...rest) {
      if (target && target !== lastTarget) {
        const light = shadowLights.find((l) => l.shadow.map === target);
        if (light) marks.push([light.isDirectionalLight, R.renderer.info.render.triangles, R.renderer.info.render.calls]);
      }
      lastTarget = target;
      return origTarget.call(this, target, ...rest);
    };
    wrapped.push([R.renderer, origTarget]);
    sm.render = function (lights, scene, camera) {
      const t0 = R.renderer.info.render.triangles, c0 = R.renderer.info.render.calls;
      marks = [];
      lastTarget = null;
      origSm.call(this, lights, scene, camera);
      const tEnd = R.renderer.info.render.triangles, cEnd = R.renderer.info.render.calls;
      sT += tEnd - t0;
      sC += cEnd - c0;
      marks.forEach(([dir, t, c], i) => {
        const nt = i + 1 < marks.length ? marks[i + 1][1] : tEnd;
        const nc = i + 1 < marks.length ? marks[i + 1][2] : cEnd;
        if (!dir) {
          lampT += nt - t;
          lampC += nc - c;
          lampM++;
        }
      });
    };

    R.render = function () {
      const t0 = performance.now();
      origRender.call(R);
      const t1 = performance.now();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const t2 = performance.now();
      renderJs.push(t1 - t0);
      renderSync.push(t2 - t0);
      calls.push(R.renderer.info.render.calls);
      tris.push(R.renderer.info.render.triangles);
      shadowTris.push(sT);
      shadowCalls.push(sC);
      lampTris.push(lampT);
      lampCalls.push(lampC);
      lampMaps.push(lampM);
      lampM = 0;
      sT = 0;
      sC = 0;
      lampT = 0;
      lampC = 0;
    };
    g.animate = (t) => {
      const s = performance.now();
      origAnimate(t);
      cpu.push(performance.now() - s);
    };

    await new Promise((res) => {
      let last = performance.now();
      const t0 = last;
      const f = () => {
        const n = performance.now();
        frame.push(n - last);
        last = n;
        if (n - t0 < ms) requestAnimationFrame(f);
        else res();
      };
      requestAnimationFrame(f);
    });

    R.render = origRender;
    g.animate = origAnimate;
    sm.render = origSm;
    R.renderer.setRenderTarget = origTarget;
    frame.shift();
    const update = cpu.map((c, i) => c - (renderSync[i] ?? 0));
    const mem = R.renderer.info.memory;

    return {
      fps: r2(1000 / avg(frame)),
      frameMs: { avg: r2(avg(frame)), p95: r2(pct(frame, 0.95)), max: r2(Math.max(...frame)) },
      updateMs: { avg: r2(avg(update)), p95: r2(pct(update, 0.95)) },
      renderJsMs: { avg: r2(avg(renderJs)), p95: r2(pct(renderJs, 0.95)) },
      renderSyncMs: { avg: r2(avg(renderSync)), p95: r2(pct(renderSync, 0.95)) },
      calls: Math.round(avg(calls)),
      tris: Math.round(avg(tris)),
      cameraTris: Math.round(avg(tris) - avg(shadowTris)),
      shadowTris: Math.round(avg(shadowTris)),
      cameraCalls: Math.round(avg(calls) - avg(shadowCalls)),
      shadowCalls: Math.round(avg(shadowCalls)),
      lampShadowTris: Math.round(avg(lampTris)),
      lampShadowCalls: Math.round(avg(lampCalls)),
      lampMapsPerFrame: r2(avg(lampMaps)),
      geometries: mem.geometries,
      textures: mem.textures,
      programs: R.renderer.info.programs?.length ?? 0,
      heapMB: performance.memory ? r2(performance.memory.usedJSHeapSize / 1048576) : null,
    };
  };
})();
