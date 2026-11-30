import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import type { GeneratorDefinition } from "../world/ArenaLayout";
import { AccessMarks, accessPaint } from "../world/materials/AccessPaint";

/** The access marks' id of a generator's control panel (see AccessMarks). */
export function generatorMarkId(id: string): string {
  return `generator:${id}`;
}

/**
 * A generator's control panel in access paint, in world terms (see
 * PowerGrid's `buildGenerator`: the plate is 0.26 m high from 0.22 m above
 * the skid, its face 14.5 mm behind the indicator lamp; three toggle switches
 * stand out of it, 0.24 to 0.29 m up). A border round the plate's face,
 * wrapped onto its edges, and a sleeve on the tip of each switch; the gauge,
 * the lamps and the sockets are left clear.
 */
function panelMarks(g: GeneratorDefinition): THREE.BufferGeometry {
  // Out of the panel (n), and along it (the plate's width).
  const nx0 = g.panel.x - g.indicator.x;
  const nz0 = g.panel.z - g.indicator.z;
  const len = Math.hypot(nx0, nz0) || 1;
  const nx = nx0 / len;
  const nz = nz0 / len;
  const tx = nz;
  const tz = -nx;
  const turn = Math.atan2(nx, nz);
  const base = g.indicator.y - 0.32;
  const W = g.panelWidth ?? 0.42;
  const H = 0.26;
  const mid = base + 0.22 + H / 2;
  const band = 0.016;
  const t = 0.005;
  const wrap = 0.02;
  const parts: THREE.BufferGeometry[] = [];
  /** A box: `a` along the panel, `y` up, `b` out from the plate's face. */
  const box = (
    w: number,
    h: number,
    d: number,
    a: number,
    y: number,
    b: number,
  ): void => {
    const out = b - 0.0145;

    parts.push(
      new THREE.BoxGeometry(w, h, d)
        .rotateY(turn)
        .translate(
          g.indicator.x + tx * a + nx * out,
          y,
          g.indicator.z + tz * a + nz * out,
        ),
    );
  };

  for (const s of [-1, 1]) {
    // The border on the face...
    box(W, band, t, 0, mid + s * (H / 2 - band / 2), t / 2);
    box(band, H - 2 * band, t, s * (W / 2 - band / 2), mid, t / 2);
    // ...and round its edges.
    box(t, H + 2 * t, wrap, s * (W / 2 + t / 2), mid, t - wrap / 2);
    box(W, t, wrap, 0, mid + s * (H / 2 + t / 2), t - wrap / 2);
  }

  // The switches' tips (each 35 mm wide and 25 mm deep, its face 12.5 mm out).
  for (const a of [-0.08, 0.02, 0.1]) {
    box(0.039, 0.024, 0.029, a, base + 0.278, 0.0025);
  }

  const merged = mergeGeometries(parts, false);

  for (const p of parts) p.dispose();

  return merged;
}

/** A soft round glow, drawn once and shared. */
function glowTexture(): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot((x + 0.5) / size - 0.5, (y + 0.5) / size - 0.5) * 2;
      const a = Math.max(0, Math.exp(-d * d * 6) - Math.exp(-6));
      const o = (y * size + x) * 4;

      data[o] = 255;
      data[o + 1] = 70;
      data[o + 2] = 50;
      data[o + 3] = Math.round(255 * a);
    }
  }

  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);

  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  return texture;
}

interface Running {
  /** The generator's body (the animated group named `anim:<pile id>`). */
  body: THREE.Object3D | null;
  lamp: THREE.Mesh;
  halo: THREE.Sprite;
  seed: number;
  /** When a start-up shudder began (the clock `update` is given), or -1. */
  kickedAt: number;
}

/**
 * What shows a generator is running: its body shakes a little (a fine, fast
 * tremor over a slow heavy sway, a few millimetres at most), and a small red
 * indicator lamp glows with a slow, shallow pulse. Drawn only: the on/off
 * state is `PowerState`. A generator that is off stands still and its lamp
 * stays lit (it shows the unit has its own supply, not that it is running).
 */
export class GeneratorView {
  private readonly running = new Map<string, Running>();
  /** The panels' access paint (their geometry is this view's to dispose). */
  private readonly markMeshes: THREE.Mesh[] = [];
  private readonly texture = glowTexture();
  private readonly lampGeometry = new THREE.SphereGeometry(0.018, 10, 8);
  private readonly lampMaterial = new THREE.MeshBasicMaterial({
    color: 0xff4a3a,
    toneMapped: false,
    fog: false,
  });
  private readonly haloMaterial = new THREE.SpriteMaterial({
    map: this.texture,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.55,
    fog: false,
  });

  /**
   * Finds each generator's body in the arena and puts its lamp on it, and its
   * control panel's access paint (registered in `marks` as
   * `generatorMarkId(id)`).
   */
  public attach(
    arena: THREE.Object3D,
    generators: readonly GeneratorDefinition[],
    marks: AccessMarks = new AccessMarks(),
  ): void {
    for (const g of generators) {
      const body = arena.getObjectByName(`anim:${g.body}`) ?? null;
      const lamp = new THREE.Mesh(this.lampGeometry, this.lampMaterial);
      const halo = new THREE.Sprite(this.haloMaterial.clone());

      lamp.position.set(g.indicator.x, g.indicator.y, g.indicator.z);
      halo.position.copy(lamp.position);
      halo.scale.setScalar(0.16);
      halo.renderOrder = 6;
      // On the body, so the lamp shakes with the panel it sits in.
      (body ?? arena).add(lamp, halo);

      const paint = new THREE.Mesh(panelMarks(g), accessPaint());

      paint.name = "access-marks";
      (body ?? arena).add(paint);
      marks.add(generatorMarkId(g.id), paint);
      this.markMeshes.push(paint);
      this.running.set(g.id, {
        body,
        lamp,
        halo,
        seed: g.x * 3.1 + g.z * 1.7,
        kickedAt: -1,
      });
    }
  }

  /** A generator has just been started: its body shudders harder for a moment. */
  public kick(id: string, time: number): void {
    const g = this.running.get(id);

    if (g) {
      g.kickedAt = time;
    }
  }

  /** `on(id)`: whether each generator is running. */
  public update(time: number, on: (id: string) => boolean): void {
    for (const [id, g] of this.running) {
      const t = time + g.seed;

      if (g.body) {
        // A slow heavy sway and a fine fast tremor: a few millimetres while it
        // runs (you see it as a hum in the metal), more for the first second or
        // two after a start.
        const shudder =
          g.kickedAt >= 0 ? Math.max(0, 1 - (time - g.kickedAt) / 2) : 0;
        const amount = on(id) ? 1 + 2.2 * shudder : 0;

        g.body.position.set(
          amount * (0.004 * Math.sin(t * 61) + 0.0025 * Math.sin(t * 7.3)),
          amount * (0.0055 * Math.sin(t * 83 + 1.3)),
          amount *
            (0.0035 * Math.sin(t * 53 + 0.4) + 0.002 * Math.sin(t * 5.1)),
        );
      }

      // A slow, shallow pulse (never a flash).
      const pulse = 0.8 + 0.2 * Math.sin(t * 1.3);

      g.halo.material.opacity = 0.55 * pulse;
      g.halo.scale.setScalar(0.14 + 0.03 * pulse);
    }
  }

  public dispose(): void {
    for (const m of this.markMeshes) {
      m.geometry.dispose();
      m.removeFromParent();
    }

    this.texture.dispose();
    this.lampGeometry.dispose();
    this.lampMaterial.dispose();
    this.haloMaterial.dispose();

    for (const g of this.running.values()) {
      g.lamp.removeFromParent();
      g.halo.removeFromParent();
      g.halo.material.dispose();
    }
  }
}
