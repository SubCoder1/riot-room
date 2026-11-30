import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { CONTAINER_SIZE, type ContainerKind } from "./ContainerSlots";

/**
 * The mission containers as they are drawn: each is a body (a tray with its
 * floor, walls and fittings) and a lid on a hinge along its back edge, each
 * one merged mesh in vertex colours, plus a small printed label or two. The
 * geometry of each kind is made once and shared, so a container costs a few
 * draw calls. Local terms: the base's centre at the origin, its width along
 * x, its front looking along +z; the lid opens up and back.
 */

export interface ContainerModel {
  group: THREE.Group;
  /** The lid's hinge: turn it about x (negative opens it). */
  lid: THREE.Object3D;
  /** How far the lid opens (radians). */
  openAngle: number;
  /** Height above the base where what it holds rests. */
  itemY: number;
  /**
   * The safety-yellow access markings (corner angles, the lid's front edge,
   * the handles), one on the body and one on the lid: hidden until the
   * container stands where searchable things are marked (see
   * MissionContainersView).
   */
  marks: THREE.Mesh[];
}

/**
 * The outline the access markings are fitted to: the body's outer size (its
 * corner fittings included), where its markings run from, and its handles.
 */
interface MarkFit {
  /** How far the corner fittings stand out past the shell's w x d. */
  out: number;
  /** Where the body's walls start (above any feet). */
  bottom: number;
  /** The lid's own outer size, past its w x d. */
  lidOut: number;
  /** Side handles (on the x faces): their centre height, length along z. */
  sideHandles?: { y: number; length: number };
  /** A front handle (on the +z face): its centre height and length along x. */
  frontHandle?: { y: number; length: number; out: number };
}

interface KindGeometry {
  body: THREE.BufferGeometry;
  lid: THREE.BufferGeometry;
  marks: { body: THREE.BufferGeometry; lid: THREE.BufferGeometry };
  /** The hinge's height and its z (the back edge). */
  hinge: { y: number; z: number };
  openAngle: number;
  itemY: number;
  labels: LabelSpec[];
}

interface LabelSpec {
  text: readonly string[];
  /** Background, ink. */
  colors: [string, string];
  w: number;
  h: number;
  x: number;
  y: number;
  z: number;
  /** On the lid (moves with it) or on the body. */
  onLid: boolean;
  /** Lies flat (on a lid's top) instead of standing on the front. */
  flat: boolean;
}

/** Collects coloured boxes and cylinders, then merges them into one geometry. */
class Kit {
  private readonly parts: THREE.BufferGeometry[] = [];

  private add(
    g: THREE.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
  ): void {
    const c = new THREE.Color(color);
    const n = g.getAttribute("position").count;
    const colors = new Float32Array(n * 3);

    for (let i = 0; i < n; i++) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.rotateX(rx);
    g.rotateY(ry);
    g.rotateZ(rz);
    g.translate(x, y, z);
    this.parts.push(g);
  }

  /** A box by its bottom centre. */
  public box(
    x: number,
    bottom: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    ry = 0,
    rz = 0,
  ): void {
    this.add(
      new THREE.BoxGeometry(w, h, d),
      color,
      x,
      bottom + h / 2,
      z,
      0,
      ry,
      rz,
    );
  }

  /** A cylinder by its centre, along `axis`. */
  public cyl(
    x: number,
    y: number,
    z: number,
    r: number,
    length: number,
    color: number,
    axis: "x" | "y" | "z" = "y",
    segments = 12,
  ): void {
    this.add(
      new THREE.CylinderGeometry(r, r, length, segments),
      color,
      x,
      y,
      z,
      axis === "z" ? Math.PI / 2 : 0,
      0,
      axis === "x" ? Math.PI / 2 : 0,
    );
  }

  /** An open tray: a floor and four walls of thickness `t`. */
  public tray(
    w: number,
    h: number,
    d: number,
    t: number,
    color: number,
    bottom = 0,
  ): void {
    this.box(0, bottom, 0, w, t, d, color);
    this.box(0, bottom, d / 2 - t / 2, w, h, t, color);
    this.box(0, bottom, -d / 2 + t / 2, w, h, t, color);
    this.box(w / 2 - t / 2, bottom, 0, t, h, d - 2 * t, color);
    this.box(-w / 2 + t / 2, bottom, 0, t, h, d - 2 * t, color);
  }

  /**
   * A band round the outside of a w x d body (a rib, a painted stripe, a
   * gasket line), `h` high from `bottom`: four strips, the inside left open.
   */
  public band(
    w: number,
    d: number,
    bottom: number,
    h: number,
    color: number,
    e = 0.006,
  ): void {
    this.box(0, bottom, d / 2 + e / 2, w + 2 * e, h, e, color);
    this.box(0, bottom, -d / 2 - e / 2, w + 2 * e, h, e, color);
    this.box(w / 2 + e / 2, bottom, 0, e, h, d, color);
    this.box(-w / 2 - e / 2, bottom, 0, e, h, d, color);
  }

  public build(): THREE.BufferGeometry {
    const merged = mergeGeometries(this.parts, false);

    for (const p of this.parts) p.dispose();

    return merged;
  }
}

// ------------------------------------------------------------------ colours
const GUNMETAL = 0x262b31;
const GUNMETAL_LIGHT = 0x3a4048;
const RUBBER = 0x121315;
const STEEL_BARE = 0x80868c;
/** Grey cut foam lining: what lies in it shows against it. */
const FOAM = 0x3c4044;
const WT_STRIPE = 0x2e3f55;
const CHEM_STEEL = 0x3b403d;
const CHEM_GREEN = 0x2b5a32;
const LOCKER = 0x2e3933;
const HAZARD = 0x9a8836;
const BLACK = 0x15171a;
const CRATE = 0x5a6150;
const CRATE_DARK = 0x3a4036;
const CRATE_EDGE = 0x727866;
const SCRATCH = 0x8a8c80;
const RUST = 0x4e3626;
/**
 * Safety yellow: the mark of something that can be searched. Brighter and
 * cleaner than any warning paint on the chamber's props (those are a faded
 * ochre), and drawn with a faint glow of its own so it reads in the dark.
 */
export const ACCESS_YELLOW = 0xf0b40c;

/**
 * The access markings fitted to a container: an angle of yellow on each of
 * the body's four upright corners, a strip along the lid's front edge (the
 * edge you lift), small angles on the lid's top corners, and the handles
 * sleeved in yellow. All in the body's (and the lid's hinge) terms.
 */
function accessMarks(
  w: number,
  h: number,
  d: number,
  split: number,
  fit: MarkFit,
): { body: THREE.BufferGeometry; lid: THREE.BufferGeometry } {
  const body = new Kit();
  const lid = new Kit();
  const t = 0.008;
  const a = Math.min(0.055, w * 0.12);
  const hx = w / 2 + fit.out;
  const hz = d / 2 + fit.out;
  const height = split - fit.bottom - 0.012;

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      // One leaf on the front or back face, one on the side.
      body.box(
        sx * (hx - a / 2 + t),
        fit.bottom,
        sz * (hz + t / 2),
        a,
        height,
        t,
        ACCESS_YELLOW,
      );
      body.box(
        sx * (hx + t / 2),
        fit.bottom,
        sz * (hz - a / 2 + t),
        t,
        height,
        a,
        ACCESS_YELLOW,
      );
    }
  }

  if (fit.sideHandles) {
    const { y, length } = fit.sideHandles;

    for (const sx of [-1, 1]) {
      body.box(
        sx * (w / 2 + 0.012),
        y - 0.022,
        0,
        0.026,
        0.044,
        length + 0.02,
        ACCESS_YELLOW,
      );
    }
  }

  if (fit.frontHandle) {
    const { y, length, out } = fit.frontHandle;

    body.box(0, y - 0.02, d / 2 + out, length + 0.02, 0.04, 0.034, ACCESS_YELLOW);
  }

  // The lid (from its hinge: its back edge at z 0, its front at z = d).
  const lh = h - split;
  const lx = w / 2 + fit.lidOut;
  const front = d + fit.lidOut;
  const band = Math.min(0.045, lh * 0.55);

  lid.box(0, (lh - band) / 2, front + t / 2, w * 0.72, band, t, ACCESS_YELLOW);

  for (const sx of [-1, 1]) {
    for (const z of [front - a / 2 - 0.004, a / 2 + 0.004 - fit.lidOut]) {
      lid.box(sx * (lx - a), lh + 0.001, z, a * 2, 0.006, a, ACCESS_YELLOW);
    }

    lid.box(sx * (lx - a / 2), lh + 0.001, front - a * 1.5, a, 0.006, a * 2, ACCESS_YELLOW);
    lid.box(sx * (lx - a / 2), lh + 0.001, a * 1.5 - fit.lidOut, a, 0.006, a * 2, ACCESS_YELLOW);
  }

  return { body: body.build(), lid: lid.build() };
}

/** A WayneTech hard case: gunmetal shell, rubber corners, two latches, a label. */
function techCase(): KindGeometry {
  const { w, h, d } = CONTAINER_SIZE["tech-case"];
  const split = 0.125;
  const body = new Kit();
  const lid = new Kit();

  body.tray(w, split, d, 0.016, GUNMETAL);
  body.box(0, 0.016, 0, w - 0.04, 0.04, d - 0.04, FOAM);
  // A rib round the shell, rubber corners, the handle and two latches.
  body.band(w, d, 0.05, 0.018, GUNMETAL_LIGHT);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      body.box(
        (sx * (w - 0.03)) / 2,
        0,
        (sz * (d - 0.03)) / 2,
        0.04,
        split,
        0.04,
        RUBBER,
      );
    }
    body.box(
      sx * 0.13,
      split - 0.045,
      d / 2 + 0.006,
      0.04,
      0.05,
      0.012,
      STEEL_BARE,
    );
  }
  body.box(0, 0.075, d / 2 + 0.014, 0.12, 0.022, 0.022, RUBBER);

  // The lid, built from the hinge (its back edge at z = 0 here).
  const lh = h - split;

  lid.box(0, 0, d / 2, w, lh, d, GUNMETAL);
  lid.box(0, lh, d / 2 - 0.08, w - 0.08, 0.008, 0.03, GUNMETAL_LIGHT);
  lid.box(0, lh, d / 2 + 0.08, w - 0.08, 0.008, 0.03, GUNMETAL_LIGHT);
  for (const sx of [-1, 1]) {
    lid.box((sx * (w - 0.03)) / 2, 0, d / 2, 0.04, lh + 0.004, d, RUBBER);
  }

  return {
    body: body.build(),
    lid: lid.build(),
    hinge: { y: split, z: -d / 2 },
    marks: accessMarks(w, h, d, split, {
      out: 0.006,
      bottom: 0,
      lidOut: 0.006,
      frontHandle: { y: 0.086, length: 0.12, out: 0.014 },
    }),
    openAngle: 1.85,
    itemY: 0.03,
    labels: [
      {
        text: ["WAYNETECH", "ASSET 7741-A"],
        colors: ["#9aa0a6", "#1b1f24"],
        w: 0.17,
        h: 0.05,
        x: 0.07,
        y: lh + 0.009,
        z: d / 2,
        onLid: true,
        flat: true,
      },
    ],
  };
}

/** A WayneTech electronics storage container: ribbed steel box, stacking corners. */
function techCrate(): KindGeometry {
  const { w, h, d } = CONTAINER_SIZE["tech-crate"];
  const split = 0.38;
  const body = new Kit();
  const lid = new Kit();

  body.tray(w, split, d, 0.02, GUNMETAL);
  // A foam cradle for what it carries.
  body.box(0, 0.02, 0, w - 0.08, 0.16, d - 0.08, FOAM);
  for (const y of [0.1, 0.24]) {
    body.box(0, y, d / 2 + 0.005, w - 0.1, 0.03, 0.012, GUNMETAL_LIGHT);
    body.box(0, y, -d / 2 - 0.005, w - 0.1, 0.03, 0.012, GUNMETAL_LIGHT);
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      body.box(
        (sx * (w - 0.04)) / 2,
        0,
        (sz * (d - 0.04)) / 2,
        0.05,
        split,
        0.05,
        BLACK,
      );
    }
    // Side handles and front latches.
    body.box((sx * w) / 2 + sx * 0.008, 0.26, 0, 0.016, 0.03, 0.16, BLACK);
    body.box(
      sx * 0.24,
      split - 0.07,
      d / 2 + 0.008,
      0.06,
      0.07,
      0.014,
      STEEL_BARE,
    );
  }
  // The asset stripe along the front.
  body.box(0, 0.165, d / 2 + 0.008, w - 0.14, 0.045, 0.006, WT_STRIPE);
  // A scuff and a dent's bright edge.
  body.box(-0.22, 0.05, d / 2 + 0.006, 0.12, 0.012, 0.004, SCRATCH, 0, 0.2);

  const lh = h - split;

  lid.box(0, 0, d / 2, w, lh, d, GUNMETAL);
  lid.box(0, lh, d / 2, w - 0.12, 0.01, d - 0.12, GUNMETAL_LIGHT);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      lid.box(
        (sx * (w - 0.04)) / 2,
        0,
        d / 2 + (sz * (d - 0.04)) / 2,
        0.05,
        lh + 0.012,
        0.05,
        BLACK,
      );
    }
  }

  return {
    body: body.build(),
    lid: lid.build(),
    hinge: { y: split, z: -d / 2 },
    marks: accessMarks(w, h, d, split, {
      out: 0.006,
      bottom: 0,
      lidOut: 0.006,
      sideHandles: { y: 0.275, length: 0.16 },
    }),
    openAngle: 1.7,
    itemY: 0.18,
    labels: [
      {
        text: ["WAYNETECH", "ELECTRONICS · ESD"],
        colors: ["#8d939a", "#181c21"],
        w: 0.24,
        h: 0.07,
        x: -0.12,
        y: 0.29,
        z: d / 2 + 0.013,
        onLid: false,
        flat: false,
      },
    ],
  };
}

/** A protective chemical case: grey steel, a green band, a hazard diamond. */
function chemCase(): KindGeometry {
  const { w, h, d } = CONTAINER_SIZE["chem-case"];
  const split = 0.17;
  const body = new Kit();
  const lid = new Kit();

  body.tray(w, split, d, 0.016, CHEM_STEEL);
  body.box(0, 0.016, 0, w - 0.04, 0.05, d - 0.04, FOAM);
  body.band(w, d, split - 0.04, 0.03, CHEM_GREEN);
  for (const sx of [-1, 1]) {
    body.box(
      sx * 0.17,
      split - 0.06,
      d / 2 + 0.008,
      0.05,
      0.07,
      0.014,
      STEEL_BARE,
    );
    body.box((sx * w) / 2 + sx * 0.008, 0.08, 0, 0.014, 0.025, 0.12, BLACK);
  }
  body.box(-0.16, 0.03, d / 2 + 0.004, 0.1, 0.01, 0.004, SCRATCH, 0, -0.15);

  const lh = h - split;

  lid.box(0, 0, d / 2, w, lh, d, CHEM_STEEL);
  lid.box(0, lh, d / 2, w - 0.06, 0.008, d - 0.06, 0x464b47);
  // The hazard diamond on the lid.
  lid.box(0.14, lh + 0.008, d / 2, 0.08, 0.004, 0.08, BLACK, Math.PI / 4);
  lid.box(0.14, lh + 0.01, d / 2, 0.066, 0.004, 0.066, HAZARD, Math.PI / 4);

  return {
    body: body.build(),
    lid: lid.build(),
    hinge: { y: split, z: -d / 2 },
    marks: accessMarks(w, h, d, split, {
      out: 0.008,
      bottom: 0,
      lidOut: 0.002,
      sideHandles: { y: 0.0925, length: 0.12 },
    }),
    openAngle: 1.85,
    itemY: 0.035,
    labels: [
      {
        text: ["TOXIC · V-COMPOUND", "KEEP SEALED"],
        colors: ["#b8b08a", "#1c1d16"],
        w: 0.2,
        h: 0.055,
        x: -0.1,
        y: 0.075,
        z: d / 2 + 0.002,
        onLid: false,
        flat: false,
      },
    ],
  };
}

/** A steel chemical storage chest: hazard stripes, hasps, a placard, feet. */
function chemLocker(): KindGeometry {
  const { w, h, d } = CONTAINER_SIZE["chem-locker"];
  const split = 0.5;
  const body = new Kit();
  const lid = new Kit();

  // Feet, then the chest on them.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      body.box(
        (sx * (w - 0.08)) / 2,
        0,
        (sz * (d - 0.08)) / 2,
        0.06,
        0.05,
        0.06,
        BLACK,
      );
    }
  }
  body.tray(w, split - 0.05, d, 0.022, LOCKER, 0.05);
  body.box(0, 0.07, 0, w - 0.08, 0.15, d - 0.08, FOAM);
  // Hazard stripes along the front's foot.
  for (let k = 0; k < 9; k++) {
    body.box(
      -w / 2 + 0.06 + k * 0.1,
      0.07,
      d / 2 + 0.006,
      0.05,
      0.07,
      0.006,
      k % 2 ? BLACK : HAZARD,
      0,
      0.6,
    );
  }
  body.box(0, 0.06, d / 2 + 0.004, w, 0.012, 0.006, BLACK);
  body.box(0, 0.145, d / 2 + 0.004, w, 0.012, 0.006, BLACK);
  // A placard, two heavy hasps, a reinforcing band, rust at a corner.
  body.box(0.26, 0.24, d / 2 + 0.006, 0.13, 0.13, 0.006, BLACK, 0, Math.PI / 4);
  body.box(
    0.26,
    0.24,
    d / 2 + 0.009,
    0.11,
    0.11,
    0.006,
    HAZARD,
    0,
    Math.PI / 4,
  );
  for (const sx of [-1, 1]) {
    body.box(
      sx * 0.3,
      split - 0.12,
      d / 2 + 0.012,
      0.08,
      0.12,
      0.02,
      STEEL_BARE,
    );
    body.box((sx * w) / 2 + sx * 0.006, 0.3, 0, 0.012, 0.04, d - 0.1, BLACK);
  }
  body.box(-w / 2 + 0.04, 0.05, d / 2 + 0.005, 0.07, 0.12, 0.006, RUST);

  const lh = h - split;

  lid.box(0, 0, d / 2, w + 0.01, lh, d + 0.01, LOCKER);
  lid.box(0, lh, d / 2, w - 0.1, 0.012, 0.06, 0x3c4740);
  lid.box(0, lh, d / 2 - 0.16, w - 0.1, 0.012, 0.06, 0x3c4740);
  lid.box(0, lh, d / 2 + 0.16, w - 0.1, 0.012, 0.06, 0x3c4740);

  return {
    body: body.build(),
    lid: lid.build(),
    hinge: { y: split, z: -d / 2 },
    marks: accessMarks(w, h, d, split, {
      out: 0.008,
      bottom: 0.05,
      lidOut: 0.006,
      sideHandles: { y: 0.32, length: d - 0.1 },
    }),
    openAngle: 1.75,
    itemY: 0.22,
    labels: [
      {
        text: ["CHEMICAL STORAGE", "TOXIC · NO NAKED FLAME"],
        colors: ["#b3ab86", "#1a1b15"],
        w: 0.28,
        h: 0.075,
        x: -0.17,
        y: 0.3,
        z: d / 2 + 0.007,
        onLid: false,
        flat: false,
      },
    ],
  };
}

/** The roof's shipping crate: reinforced, weatherproof, latched, weathered. */
function shippingCrate(): KindGeometry {
  const { w, h, d } = CONTAINER_SIZE["shipping-crate"];
  const split = 0.82;
  const body = new Kit();
  const lid = new Kit();

  body.tray(w, split, d, 0.03, CRATE);
  // A raised foam cradle inside (high, so what it holds is seen over the rim).
  body.box(0, 0.03, 0, w - 0.2, 0.5, d - 0.2, FOAM);
  // Corrugation: vertical ribs on the long faces, two on the ends.
  for (let k = 0; k < 7; k++) {
    const x = -w / 2 + 0.17 + k * ((w - 0.34) / 6);

    body.box(x, 0.06, d / 2 + 0.012, 0.05, split - 0.12, 0.024, CRATE_EDGE);
    body.box(x, 0.06, -d / 2 - 0.012, 0.05, split - 0.12, 0.024, CRATE_EDGE);
  }
  for (const sx of [-1, 1]) {
    for (const z of [-0.2, 0.2]) {
      body.box(
        (sx * w) / 2 + sx * 0.012,
        0.06,
        z,
        0.024,
        split - 0.12,
        0.05,
        CRATE_EDGE,
      );
    }
  }
  // Reinforced corners: posts and castings.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = (sx * (w - 0.06)) / 2 + sx * 0.012;
      const z = (sz * (d - 0.06)) / 2 + sz * 0.012;

      body.box(x, 0, z, 0.09, split, 0.09, CRATE_DARK);
      body.box(x, 0, z, 0.1, 0.09, 0.1, BLACK);
      body.box(x, split - 0.06, z, 0.1, 0.06, 0.1, BLACK);
    }
  }
  // Skids under it.
  for (const z of [-0.3, 0.3]) {
    body.box(0, -0.0, z, w - 0.1, 0.04, 0.1, CRATE_DARK);
  }
  // Heavy lever latches on the front (and their keepers), a gasket line.
  for (const x of [-0.5, 0, 0.5]) {
    body.box(x, split - 0.2, d / 2 + 0.026, 0.12, 0.16, 0.02, STEEL_BARE);
    body.box(x, split - 0.12, d / 2 + 0.04, 0.04, 0.2, 0.024, BLACK);
  }
  body.band(w, d, split - 0.012, 0.012, RUBBER);
  // Weathering: scratches through the paint, rust weeping from a latch,
  // darker rain streaks down the front.
  body.box(-0.3, 0.42, d / 2 + 0.026, 0.22, 0.012, 0.004, SCRATCH, 0, 0.25);
  body.box(0.32, 0.26, d / 2 + 0.026, 0.16, 0.01, 0.004, SCRATCH, 0, -0.4);
  body.box(0.5, 0.32, d / 2 + 0.027, 0.03, 0.26, 0.004, RUST);
  for (const x of [-0.62, -0.12, 0.22]) {
    body.box(x, 0.1, d / 2 + 0.026, 0.035, split - 0.25, 0.003, CRATE_DARK);
  }
  // A hazardous-material diamond on the end.
  body.box(w / 2 + 0.03, 0.42, 0.1, 0.006, 0.18, 0.18, BLACK, 0, 0);
  body.box(w / 2 + 0.034, 0.43, 0.1, 0.006, 0.15, 0.15, 0xa8642a);

  const lh = h - split;

  lid.box(0, 0, d / 2, w + 0.02, lh, d + 0.02, CRATE);
  for (const x of [-0.45, 0, 0.45]) {
    lid.box(x, lh, d / 2, 0.08, 0.025, d - 0.04, CRATE_EDGE);
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      lid.box(
        (sx * (w - 0.06)) / 2 + sx * 0.012,
        0,
        d / 2 + (sz * (d - 0.06)) / 2 + sz * 0.012,
        0.1,
        lh + 0.02,
        0.1,
        BLACK,
      );
    }
  }
  lid.box(0.2, lh, d / 2 + 0.15, 0.3, 0.004, 0.008, SCRATCH);

  // The lid's diamond rotation is not needed: its markings are the labels.
  return {
    body: body.build(),
    lid: lid.build(),
    hinge: { y: split, z: -d / 2 },
    marks: accessMarks(w, h, d, split, {
      out: 0.034,
      bottom: 0,
      lidOut: 0.034,
    }),
    openAngle: 1.6,
    itemY: 0.53,
    labels: [
      {
        text: ["KEEP DRY · THIS SIDE UP", "SHP 47-1180  ·  14 PKG"],
        colors: ["#a9a690", "#1b1c17"],
        w: 0.36,
        h: 0.11,
        x: -0.37,
        y: 0.5,
        z: d / 2 + 0.028,
        onLid: false,
        flat: false,
      },
      {
        text: ["HAZARDOUS MATERIAL", "UN 2810 · TOXIC"],
        colors: ["#b38a3a", "#1d1608"],
        w: 0.26,
        h: 0.08,
        x: 0.27,
        y: 0.5,
        z: d / 2 + 0.028,
        onLid: false,
        flat: false,
      },
    ],
  };
}

const BUILDERS: Record<ContainerKind, () => KindGeometry> = {
  "tech-case": techCase,
  "tech-crate": techCrate,
  "chem-case": chemCase,
  "chem-locker": chemLocker,
  "shipping-crate": shippingCrate,
};

/**
 * Makes the containers' meshes, sharing each kind's geometry and the
 * materials between every container it makes.
 */
export class ContainerMeshFactory {
  private readonly kinds = new Map<ContainerKind, KindGeometry>();
  private readonly labels = new Map<string, THREE.Material | null>();
  private readonly labelGeometries: THREE.BufferGeometry[] = [];
  private readonly material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.35,
  });
  /**
   * The access markings' paint: safety yellow with a faint glow of its own
   * (like reflective tape catching what light there is), so a marked
   * container reads from across a dark room.
   */
  private readonly markMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.5,
    metalness: 0.05,
    emissive: ACCESS_YELLOW,
    emissiveIntensity: 0.28,
  });

  public create(kind: ContainerKind): ContainerModel {
    let geometry = this.kinds.get(kind);

    if (!geometry) {
      geometry = BUILDERS[kind]();
      this.kinds.set(kind, geometry);
    }

    const group = new THREE.Group();
    const body = new THREE.Mesh(geometry.body, this.material);
    const hinge = new THREE.Group();
    const lid = new THREE.Mesh(geometry.lid, this.material);

    body.castShadow = true;
    body.receiveShadow = true;
    lid.castShadow = true;
    hinge.position.set(0, geometry.hinge.y, geometry.hinge.z);
    hinge.add(lid);
    group.add(body, hinge);

    // The access markings, hidden until the container's place asks for them.
    const bodyMarks = new THREE.Mesh(geometry.marks.body, this.markMaterial);
    const lidMarks = new THREE.Mesh(geometry.marks.lid, this.markMaterial);

    bodyMarks.name = "access-marks";
    lidMarks.name = "access-marks";
    bodyMarks.visible = false;
    lidMarks.visible = false;
    group.add(bodyMarks);
    hinge.add(lidMarks);

    for (const spec of geometry.labels) {
      const mesh = this.label(spec);

      if (!mesh) continue;

      if (spec.onLid) {
        // The lid's own terms: from the hinge.
        mesh.position.set(spec.x, spec.y, spec.z);
        hinge.add(mesh);
      } else {
        mesh.position.set(spec.x, spec.y, spec.z);
        group.add(mesh);
      }
    }

    return {
      group,
      lid: hinge,
      openAngle: geometry.openAngle,
      itemY: geometry.itemY,
      marks: [bodyMarks, lidMarks],
    };
  }

  /** A printed label (a small canvas texture), or null where there is no canvas. */
  private label(spec: LabelSpec): THREE.Mesh | null {
    const key = `${spec.text.join("|")}|${spec.colors.join("|")}`;
    let material = this.labels.get(key);

    if (material === undefined) {
      material = makeLabelMaterial(spec.text, spec.colors);
      this.labels.set(key, material);
    }

    if (!material) {
      return null;
    }

    const geometry = new THREE.PlaneGeometry(spec.w, spec.h);

    if (spec.flat) {
      geometry.rotateX(-Math.PI / 2);
    }

    this.labelGeometries.push(geometry);

    return new THREE.Mesh(geometry, material);
  }

  public dispose(): void {
    for (const g of this.kinds.values()) {
      g.body.dispose();
      g.lid.dispose();
      g.marks.body.dispose();
      g.marks.lid.dispose();
    }
    for (const g of this.labelGeometries) g.dispose();
    for (const m of this.labels.values()) {
      if (m) {
        (m as THREE.MeshStandardMaterial).map?.dispose();
        m.dispose();
      }
    }
    this.material.dispose();
    this.markMaterial.dispose();
  }
}

/** Two lines of stencilled text on a worn plate (256 x 80 canvas). */
export function makeLabelMaterial(
  lines: readonly string[],
  [background, ink]: readonly [string, string],
): THREE.Material | null {
  if (typeof document === "undefined") {
    return null;
  }

  const canvas = document.createElement("canvas");

  canvas.width = 256;
  canvas.height = 80;

  const g = canvas.getContext("2d");

  if (!g) {
    return null;
  }

  g.fillStyle = background;
  g.fillRect(0, 0, 256, 80);
  // Wear: a few darker smudges and a lighter scrape.
  g.globalAlpha = 0.18;
  g.fillStyle = "#000";
  for (let k = 0; k < 6; k++) {
    g.fillRect((k * 53) % 240, (k * 29) % 70, 40 - k * 3, 6 + (k % 3) * 4);
  }
  g.globalAlpha = 1;
  g.strokeStyle = ink;
  g.lineWidth = 4;
  g.strokeRect(4, 4, 248, 72);
  g.fillStyle = ink;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "bold 30px 'Bebas Neue', 'Arial Narrow', sans-serif";
  g.fillText(lines[0] ?? "", 128, lines.length > 1 ? 30 : 40, 236);

  if (lines[1]) {
    g.font = "16px 'Arial Narrow', sans-serif";
    g.fillText(lines[1], 128, 58, 236);
  }

  const texture = new THREE.CanvasTexture(canvas);

  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  return new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.85,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}
