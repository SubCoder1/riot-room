/**
 * Shadow regression test on a page of its own (three and the shadow fix only,
 * no game code): a box hidden from the camera by layer must still cast its
 * shadow and not show; three on its own must drop that shadow (if it stops
 * doing so, the fix needs rechecking).
 */
import * as THREE from "three";

import { keepShadowsOfCulled } from "../../../src/rendering/visibility/runtime";

/** A scene of its own: a box hidden from the camera by layer must still cast, and not show. */
export function shadowRegression(): string {
  const canvas = document.createElement("canvas");
  const r = new THREE.WebGLRenderer({ canvas, antialias: false });

  r.setSize(256, 256, false);
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;

  const out: string[] = [];
  const kinds: Array<[string, () => THREE.Light]> = [
    ["directional", () => new THREE.DirectionalLight(0xffffff, 2)],
    ["spot", () => new THREE.SpotLight(0xffffff, 80, 30, 0.9)],
    ["point", () => new THREE.PointLight(0xffffff, 60, 30)],
  ];

  for (const [name, make] of kinds) {
    const scene = new THREE.Scene();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshStandardMaterial({ color: 0x909090 }));
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xff00ff }));
    const light = make() as THREE.DirectionalLight;
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 50);

    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    crate.position.set(0, 1, 0);
    crate.castShadow = true;
    light.position.set(-3, 5, 0);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    scene.add(floor, crate, light, new THREE.AmbientLight(0xffffff, 0.15));
    camera.position.set(3, 4, 5);
    camera.lookAt(1, 0, 0);
    camera.layers.enableAll();

    const target = new THREE.WebGLRenderTarget(256, 256);
    const shot = (culled: boolean): { px: Uint8Array; calls: number } => {
      crate.layers.mask = culled ? 1 << 31 : 1;
      camera.layers.enableAll();
      if (culled) camera.layers.disable(31);
      light.shadow.needsUpdate = true;
      r.info.reset();
      r.setRenderTarget(target);
      r.render(scene, camera);
      const px = new Uint8Array(256 * 256 * 4);
      r.readRenderTargetPixels(target, 0, 0, 256, 256, px);
      r.setRenderTarget(null);

      return { px, calls: r.info.render.calls };
    };
    const magenta = (p: Uint8Array, i: number): boolean => p[i] > 200 && p[i + 1] < 60 && p[i + 2] > 200;
    const compare = (a: Uint8Array, b: Uint8Array): { box: number; floorDiff: number } => {
      let boxPx = 0;
      let floorDiff = 0;

      for (let i = 0; i < a.length; i += 4) {
        if (magenta(b, i)) boxPx++;
        if (!magenta(a, i) && (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2])) floorDiff++;
      }

      return { box: boxPx, floorDiff };
    };

    const normal = shot(false);

    // The test only means something if this light's shadow shows at all.
    crate.castShadow = false;

    const unshadowed = shot(false);

    crate.castShadow = true;

    const visibleShadow = compare(normal.px, unshadowed.px).floorDiff;
    const undo = keepShadowsOfCulled(r);
    const kept = shot(true);

    undo();

    const lost = shot(true);
    const a = compare(normal.px, kept.px);
    const b = compare(normal.px, lost.px);
    let boxNormal = 0;

    for (let i = 0; i < normal.px.length; i += 4) if (magenta(normal.px, i)) boxNormal++;

    const ok = visibleShadow > 200 && boxNormal > 200 && a.box === 0 && a.floorDiff === 0 && kept.calls === normal.calls - 1 && b.floorDiff > 200;

    out.push(
      `${ok ? "PASS" : "FAIL"} ${name}: box seen normally ${boxNormal}px, its shadow ${visibleShadow}px; hidden with the fix: box ${a.box}px, floor/shadow differing ${a.floorDiff}px, draws ${normal.calls} -> ${kept.calls}; without the fix (three's own behaviour): floor/shadow differing ${b.floorDiff}px${visibleShadow <= 200 ? " (test setup casts no visible shadow)" : b.floorDiff <= 200 ? " — three no longer drops hidden casters: the fix may now be unnecessary or wrong, recheck it" : ""}`,
    );
    target.dispose();
  }

  r.dispose();

  return `three r${THREE.REVISION}: ${out.filter((l) => l.startsWith("PASS")).length}/${out.length} passed\n${out.join("\n")}`;
}

(window as unknown as { __shadowTest: () => string }).__shadowTest = shadowRegression;
