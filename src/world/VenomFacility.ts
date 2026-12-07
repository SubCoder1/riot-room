import type { BeaconDefinition, SignDefinition } from "./FacilitySigns";
import { Pieces, rng } from "./FittingPieces";
import type { MapBuilder } from "./MapParts";
import { CHAMBER_FLOOR } from "./RuinsChamber";
import { drum } from "./StorageRoom";

/**
 * The rest of the Ruins chamber as the old chemical research facility it was:
 * abandoned for years, then taken over by Bane's people to process Venom (the
 * processing corner itself is VenomStore). Each cluster stands where it had a
 * purpose, against a wall or a column, and the middle of the hall and of its
 * east extension stay open:
 *
 *   decon      the decontamination station by the way in from the vestibule:
 *              a shower frame and drain, a suit locker hanging open, gloves
 *              and a respirator dropped on the floor;
 *   vent plant the ventilation plant in the north-west corner: a fan housing
 *              on the wall, its grille hanging off, a duct section fallen;
 *   cabinet    a burnt-out distribution cabinet on the west wall, its door
 *              on the floor;
 *   electrics  the east wall's electrical corner: a cabinet that burned, a
 *              cable reel, junction boxes, a cart with a broken wheel;
 *   drums      chemical drums staged against the extension's column, one
 *              tipped over and weeping;
 *   cart       a parts cart left by the hall's south column, carboys on it;
 *   services   rusted pipe runs carried on along the north wall, conduits and
 *              a damaged grille on the south wall, cables hanging;
 *   marks      the facility's signs (FacilitySigns), its containment beacons,
 *              water stains, soot, and the thugs' spray paint.
 *
 * Everything that stands on the floor has a collision box; what lies flat or
 * hangs overhead is drawn only.
 */

const STEEL = 0x4a5048;
const STEEL_DARK = 0x2c3130;
const STEEL_BARE = 0x7d837c;
const PAINT_GREY = 0x4a5450;
const PAINT_GREEN = 0x3a463e;
const RUST = 0x5e3420;
const RUST_DEEP = 0x40241a;
const RUST_LIGHT = 0x7a4a2a;
const BLOOM = 0x7e8a76;
const BLACK = 0x15171a;
const SOOT = 0x0e0d0c;
const PIPE = 0x59606a;
const PIPE_OLD = 0x6a5a48;
const CABLE = 0x1a1c1f;
const RUBBER = 0x202224;
const CONCRETE = [0x3d3f43, 0x45474b, 0x4b4d51];
const SUIT = 0x7c7238;
const GLOVE = 0x8a7a30;
const CURTAIN = 0x5e665e;
const WOOD = 0x5a4632;
const CARBOY = 0x6e7a6a;
const VENOM_DARK = 0x1d4a24;

/** The signs, floor markings and beacons the clusters carry (FacilitySigns draws them). */
export const FACILITY_SIGNS: readonly SignDefinition[] = [
  // The way in from the vestibule: the facility's own notice (since crossed
  // out by the thugs: see the spray paint below).
  {
    id: "vestibule-restricted",
    design: "restricted",
    x: 21.72,
    y: 1.85,
    z: -8.4,
    nx: 1,
    nz: 0,
    w: 0.9,
    h: 0.45,
    tilt: 0.03,
  },
  // The decontamination station: its sign over the shower, a biohazard plate
  // on the suit locker, the stencilled floor in front.
  {
    id: "decon",
    design: "decon",
    x: 25.95,
    y: 2.35,
    z: -7.18,
    nx: 0,
    nz: 1,
    w: 0.86,
    h: 0.43,
  },
  {
    id: "decon-locker",
    design: "biohazard",
    x: 26.87,
    y: 1.45,
    z: -6.64,
    nx: 0,
    nz: 1,
    w: 0.28,
    h: 0.35,
  },
  {
    id: "decon-floor",
    design: "floor",
    x: 25.95,
    y: 0,
    z: -5.95,
    nx: 0,
    nz: 1,
    w: 1.5,
    h: 0.6,
  },
  // The hall's east column: a contamination notice facing the hall.
  // (The columns are 0.9 m square: their faces are 0.45 m from the centre.)
  {
    id: "column-contamination",
    design: "contamination",
    x: 26.44,
    y: 1.6,
    z: -3.1,
    nx: -1,
    nz: 0,
    w: 0.8,
    h: 0.4,
    tilt: -0.04,
  },
  // The south column: chemical storage, over the parts cart.
  {
    id: "column-chemstore",
    design: "chemstore",
    x: 26.9,
    y: 1.6,
    z: 1.46,
    nx: 0,
    nz: 1,
    w: 0.42,
    h: 0.42,
  },
  // The extension's column, over the drums.
  {
    id: "drums-biohazard",
    design: "biohazard",
    x: 32.4,
    y: 1.6,
    z: -2.76,
    nx: 0,
    nz: -1,
    w: 0.36,
    h: 0.45,
    tilt: 0.06,
  },
  // The processing corner: a biohazard plate over the old drum, the Venom
  // containment notice past the panel, the contaminated floor in front.
  {
    id: "venom-biohazard",
    design: "biohazard",
    x: 28.6,
    y: 1.6,
    z: -7.18,
    nx: 0,
    nz: 1,
    w: 0.3,
    h: 0.38,
  },
  {
    id: "venom-containment",
    design: "venom",
    x: 35.35,
    y: 1.55,
    z: -7.18,
    nx: 0,
    nz: 1,
    w: 0.84,
    h: 0.42,
  },
  {
    id: "venom-floor",
    design: "floor",
    x: 32.3,
    y: 0,
    z: -5.45,
    nx: 0,
    nz: 1,
    w: 2.4,
    h: 0.9,
  },
  // The experimentation wing (VenomLab): the old plant's wing sign on the
  // extension's column, facing the hall; the containment notice on its
  // south face, toward the tube; a biohazard plate over the waste drums;
  // the stencilled floor in front of the tube, the spill over it.
  {
    id: "lab-gotham",
    design: "gotham",
    x: 31.95,
    y: 2.25,
    z: -2.3,
    nx: -1,
    nz: 0,
    w: 0.84,
    h: 0.42,
    tilt: 0.02,
  },
  {
    id: "lab-containment",
    design: "containment",
    x: 32.4,
    y: 1.75,
    z: -1.85,
    nx: 0,
    nz: 1,
    w: 0.8,
    h: 0.4,
    tilt: -0.03,
  },
  {
    id: "lab-drums-biohazard",
    design: "biohazard",
    x: 31.62,
    y: 1.55,
    z: 5.69,
    nx: 0,
    nz: -1,
    w: 0.28,
    h: 0.35,
    tilt: 0.05,
  },
  // The storage bay's equipment rack (RuinsChamber): a small biohazard plate
  // on the back wall over it, above the header pipe.
  {
    id: "bay-rack-biohazard",
    design: "biohazard",
    x: 23.45,
    y: 2.56,
    z: 11.69,
    nx: 0,
    nz: -1,
    w: 0.24,
    h: 0.3,
    tilt: -0.04,
  },
  {
    id: "lab-floor",
    design: "floor",
    x: 31.05,
    y: 0,
    z: 0.75,
    nx: 0,
    nz: 1,
    w: 2.2,
    h: 0.8,
    yaw: 0.62,
  },
  // The storage bay's other notices: chemical storage over the equipment
  // cases, high voltage by the distribution board, restricted on the east wall.
  {
    id: "bay-cases-chemstore",
    design: "chemstore",
    x: 21.42,
    y: 1.45,
    z: 11.69,
    nx: 0,
    nz: -1,
    w: 0.42,
    h: 0.42,
    tilt: 0.05,
  },
  {
    id: "bay-board-electrical",
    design: "electrical",
    x: 20.91,
    y: 1.7,
    z: 8.45,
    nx: 1,
    nz: 0,
    w: 0.4,
    h: 0.4,
    tilt: -0.05,
  },
  {
    id: "bay-east-restricted",
    design: "restricted",
    x: 27.09,
    y: 1.85,
    z: 9.55,
    nx: -1,
    nz: 0,
    w: 0.8,
    h: 0.4,
    tilt: 0.04,
  },
];

export const FACILITY_BEACONS: readonly BeaconDefinition[] = [
  { id: "beacon-decon", x: 26.55, y: 2.55, z: -7.18, nx: 0, nz: 1, phase: 0 },
  {
    id: "beacon-vestibule",
    x: 21.72,
    y: 2.5,
    z: -7.95,
    nx: 1,
    nz: 0,
    phase: 0,
    dead: true,
  },
  { id: "beacon-panel", x: 34.12, y: 1.82, z: -7.17, nx: 0, nz: 1, phase: 0.4 },
  { id: "beacon-skid", x: 33.76, y: 1.32, z: -6.2, nx: 0, nz: 1, phase: 0.7 },
  {
    id: "beacon-electrics",
    x: 37.38,
    y: 2.35,
    z: -1.95,
    nx: -1,
    nz: 0,
    phase: 0.55,
  },
  { id: "beacon-vent", x: 20.62, y: 2.35, z: -7.18, nx: 0, nz: 1, phase: 0.85 },
  {
    id: "beacon-column",
    x: 26.44,
    y: 2.3,
    z: -3.1,
    nx: -1,
    nz: 0,
    phase: 0.25,
  },
];

type Box = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  top: number;
  exact: true;
};

const solid = (
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  top: number,
): Box => ({ minX, maxX, minZ, maxZ, top, exact: true });

/** A sign's rusted frame and its corner bolts, on a wall facing (nx, nz). */
function frame(p: Pieces, s: SignDefinition): void {
  const along = s.nx !== 0 ? "z" : "x";
  const t = 0.025;
  const out = 0.006;
  const fx = s.x + s.nx * out;
  const fz = s.z + s.nz * out;
  const w = s.w + 0.04;
  const h = s.h + 0.04;

  if (along === "x") {
    p.box(fx, s.y - h / 2, fz, w, t, 0.012, RUST);
    p.box(fx, s.y + h / 2 - t, fz, w, t, 0.012, RUST_DEEP);
    p.box(fx - w / 2 + t / 2, s.y - h / 2, fz, t, h, 0.012, RUST);
    p.box(fx + w / 2 - t / 2, s.y - h / 2, fz, t, h, 0.012, RUST_DEEP);
    p.box(
      fx,
      s.y - h / 2 + t,
      fz - s.nz * 0.004,
      s.w,
      s.h - 0.01,
      0.006,
      STEEL_DARK,
    );
  } else {
    p.box(fx, s.y - h / 2, fz, 0.012, t, w, RUST);
    p.box(fx, s.y + h / 2 - t, fz, 0.012, t, w, RUST_DEEP);
    p.box(fx, s.y - h / 2, fz - w / 2 + t / 2, 0.012, h, t, RUST);
    p.box(fx, s.y - h / 2, fz + w / 2 - t / 2, 0.012, h, t, RUST_DEEP);
    p.box(
      fx - s.nx * 0.004,
      s.y - h / 2 + t,
      fz,
      0.006,
      s.h - 0.01,
      s.w,
      STEEL_DARK,
    );
  }
}

/** A beacon's housing: a base plate, a short cage of bars round its lens. */
function beaconHousing(p: Pieces, b: BeaconDefinition): void {
  const x = b.x + b.nx * 0.02;
  const z = b.z + b.nz * 0.02;

  p.box(
    x,
    b.y - 0.06,
    z,
    b.nx ? 0.03 : 0.12,
    0.12,
    b.nx ? 0.12 : 0.03,
    STEEL_DARK,
  );

  for (const k of [-1, 1]) {
    p.box(
      b.x + b.nx * 0.06 + (b.nx ? 0 : k * 0.04),
      b.y - 0.045,
      b.z + b.nz * 0.06 + (b.nx ? k * 0.04 : 0),
      0.008,
      0.09,
      0.008,
      BLACK,
    );
  }
}

export function furnishVenomFacility(map: MapBuilder): void {
  const p = new Pieces();
  const boxes: Box[] = [];
  const random = rng(4411);

  // ================================================== decontamination station
  // Against the north wall just east of the way in from the vestibule
  // (x 25.45 to 27.15). Sealed suits were stripped and hosed here; nobody
  // has hosed anything for years.
  {
    // The floor drain: a sunk grate with its slats, rust in the gaps.
    p.box(25.95, 0, -6.78, 0.72, 0.012, 0.68, BLACK);
    for (let k = 0; k < 7; k++) {
      p.box(
        25.66 + k * 0.095,
        0.012,
        -6.78,
        0.03,
        0.006,
        0.62,
        k % 3 ? STEEL : RUST,
      );
    }

    // The shower frame, all on the wall (nothing stands in the way out of the
    // vestibule): two uprights against it, two arms out over the drain at
    // 2.25 m carrying the curtain rail, the head on its drop pipe, a valve.
    for (const x of [25.55, 26.35]) {
      p.post(x, 0, -7.14, 2.25, 0.05, STEEL);
      p.post(x, 0, -7.14, 0.12, 0.08, RUST_DEEP);
      p.alongZ(x, 2.25, -7.14, -6.46, 0.045, STEEL);
      // A brace under each arm, back to the wall.
      p.box(x, 1.95, -6.95, 0.03, 0.03, 0.42, STEEL, 0, 0, 0.62);
    }
    p.alongX(25.55, 26.35, 2.25, -6.46, 0.045, STEEL);
    p.alongX(25.55, 26.35, 2.25, -7.14, 0.045, RUST);
    p.post(25.95, 2.05, -6.8, 0.2, 0.035, STEEL);
    p.post(25.95, 2.0, -6.8, 0.04, 0.2, STEEL_BARE);
    p.alongZ(25.95, 2.25, -7.14, -6.8, 0.035, STEEL);
    p.bar(25.75, 1.2, -7.12, 0.06, 0.12, RUST, Math.PI / 2);
    p.bar(25.75, 1.2, -7.07, 0.16, 0.016, 0x5a2a22, 0, 0, Math.PI / 4);
    p.bar(25.75, 1.2, -7.07, 0.16, 0.016, 0x5a2a22, 0, 0, -Math.PI / 4);
    // What is left of the curtain: short torn strips high on the rail (over
    // head height), the rest fallen in a heap on the drain.
    for (const [x, len] of [
      [25.62, 0.32],
      [26.12, 0.22],
      [26.28, 0.4],
    ] as const) {
      p.box(
        x,
        2.23 - len,
        -6.45,
        0.15,
        len,
        0.01,
        CURTAIN,
        0,
        (random() - 0.5) * 0.06,
      );
    }
    p.box(25.85, 0.002, -6.85, 0.5, 0.03, 0.3, CURTAIN, 0.4, 0.05);

    // The suit locker, its door hanging open, a suit and a respirator inside.
    const lx = 26.875;
    const lz = -6.92;

    p.box(lx, 0, lz, 0.55, 1.92, 0.52, PAINT_GREY);
    p.box(lx, 0, lz + 0.25, 0.55, 0.12, 0.03, RUST_DEEP);
    p.box(lx, 0.02, lz + 0.24, 0.5, 1.84, 0.02, BLACK);
    p.box(
      lx - 0.27 + 0.27 * Math.cos(0.55),
      0.04,
      lz + 0.26 + 0.27 * Math.sin(0.55),
      0.53,
      1.84,
      0.02,
      PAINT_GREY,
      -0.55,
    );
    p.box(lx, 1.72, lz + 0.05, 0.4, 0.02, 0.02, STEEL_BARE);
    p.box(lx, 0.62, lz + 0.03, 0.36, 1.05, 0.2, SUIT);
    p.box(lx - 0.08, 0.06, lz + 0.03, 0.14, 0.58, 0.16, SUIT);
    p.box(lx + 0.08, 0.06, lz + 0.03, 0.14, 0.58, 0.16, SUIT);
    p.chunk(lx + 0.1, 1.55, lz + 0.12, 0.12, BLACK);
    boxes.push(solid(26.6, 27.15, -7.18, -6.66, 1.92));

    // Dropped on the floor: gloves, a respirator with its two filters.
    for (const [x, z, ry] of [
      [26.5, -6.28, 0.4],
      [26.62, -6.18, 1.9],
      [25.3, -6.3, 2.6],
    ] as const) {
      p.chunk(x, 0, z, 0.1, GLOVE, ry);
    }
    p.chunk(26.2, 0, -6.15, 0.13, BLACK, 0.7);
    p.post(26.26, 0, -6.08, 0.05, 0.06, 0x3a3d3a);
    p.post(26.14, 0, -6.1, 0.05, 0.06, 0x3a3d3a);
  }

  // ================================================== ventilation plant
  // The north-west corner (x 19.3 to 21.5): a fan housing high on the wall
  // with its duct up into the slab, the louvred grille hanging off one
  // corner, a section of duct fallen along the wall.
  {
    p.box(20.0, 1.75, -7.0, 0.9, 0.9, 0.36, PAINT_GREEN);
    p.box(20.0, 2.65, -7.0, 0.5, 1.05 - CHAMBER_FLOOR, 0.34, STEEL);
    p.box(20.0, 2.65, -6.82, 0.52, 0.04, 0.02, RUST);
    // The fan behind the opening, a blade bent.
    p.bar(20.0, 2.2, -6.86, 0.06, 0.6, BLACK, Math.PI / 2);
    for (let k = 0; k < 4; k++) {
      p.box(
        20.0,
        2.2 - 0.02,
        -6.83,
        0.26,
        0.04,
        0.012,
        STEEL_DARK,
        0,
        (k * Math.PI) / 4 + 0.3,
      );
    }
    // The grille on one hinge, its louvres, one missing.
    p.box(20.2, 1.18, -6.78, 0.62, 0.62, 0.02, PAINT_GREEN, 0, 0.55);
    for (let k = 0; k < 5; k++) {
      if (k === 2) continue;

      p.box(
        20.2 + (k - 2) * 0.06,
        1.48 - (k - 2) * 0.1,
        -6.76,
        0.54,
        0.025,
        0.03,
        STEEL_DARK,
        0,
        0.55,
      );
    }
    // Rust weeping from its seams.
    p.box(19.6, 1.45, -6.81, 0.03, 0.3, 0.004, RUST_DEEP);
    p.box(20.38, 1.5, -6.81, 0.025, 0.25, 0.004, RUST_DEEP);

    // The fallen duct: a rectangular section along the wall, dented at its
    // end, its lagging torn.
    p.box(20.08, 0, -6.92, 1.58, 0.42, 0.46, STEEL, 0.04);
    p.box(20.08, 0.42, -6.92, 1.5, 0.012, 0.4, RUST, 0.04);
    p.box(20.9, 0.04, -6.88, 0.06, 0.38, 0.5, PAINT_GREEN, 0.3);
    p.box(19.5, 0.1, -6.68, 0.4, 0.28, 0.015, 0x8b8676, 0.1, 0.2, 0.3);
    boxes.push(solid(19.28, 20.95, -7.18, -6.64, 0.45));

    // Broken concrete and a bent sheet at its foot.
    for (let k = 0; k < 5; k++) {
      p.chunk(
        21.05 + random() * 0.4,
        0,
        -6.95 + random() * 0.3,
        0.06 + random() * 0.06,
        CONCRETE[k % 3],
        random() * 3,
      );
    }
    p.box(21.3, 0.003, -6.65, 0.4, 0.01, 0.3, RUST, 0.7, 0.05);
  }

  // ================================================== burnt cabinet
  // On the west wall north of the first weakened section (never in front of
  // it): a distribution cabinet that burned out, its door on the floor, soot
  // up the wall (the soot is spray-painted marks: see below).
  {
    p.box(18.54, 0, -5.68, 0.46, 1.75, 0.55, PAINT_GREY);
    p.box(18.775, 0.1, -5.68, 0.012, 1.55, 0.47, SOOT);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        p.box(
          18.77,
          0.45 + r * 0.28,
          -5.84 + c * 0.16,
          0.05,
          0.12,
          0.1,
          r === 1 ? SOOT : STEEL_DARK,
        );
      }
    }
    // Wires hanging out of it.
    for (const [z, len] of [
      [-5.8, 0.5],
      [-5.62, 0.32],
      [-5.5, 0.62],
    ] as const) {
      p.cable(18.8, 1.3 - len / 2, z, len, 0.015, CABLE, 0, Math.PI / 2 - 0.1);
    }
    // (Up into the slab: in the chamber's terms it is CHAMBER_FLOOR higher.)
    p.post(18.5, 1.75, -5.68, 3.7 - CHAMBER_FLOOR - 1.75, 0.05, STEEL);
    p.box(18.54, 0, -5.4, 0.47, 0.18, 0.012, RUST);
    // The door on the floor in front, a boot-print dent.
    p.box(19.15, 0, -5.7, 0.5, 0.02, 1.6, PAINT_GREY, 0.18);
    p.box(19.12, 0.02, -5.55, 0.18, 0.004, 0.3, SOOT, 0.18);
    boxes.push(solid(18.3, 18.8, -5.96, -5.4, 1.75));

    p.chunk(19.0, 0, -6.15, 0.09, CONCRETE[1], 0.4);
    p.chunk(18.85, 0, -6.05, 0.06, CONCRETE[2], 1.2);
  }

  // ================================================== east electrical corner
  // Between the switchgear and the boiler on the east wall (z -2.4 to 0.6): a
  // cabinet that burned, a cable reel, junction boxes on the wall, a cart.
  {
    p.box(37.15, 0, -1.95, 0.46, 2.0, 0.8, PAINT_GREY);
    p.box(36.915, 0.12, -1.95, 0.012, 1.75, 0.72, SOOT);
    for (let r = 0; r < 5; r++) {
      p.box(
        36.92,
        0.35 + r * 0.3,
        -1.95,
        0.05,
        0.08,
        0.6,
        r === 2 ? SOOT : STEEL_DARK,
      );
    }
    p.box(37.15, 2.0, -1.95, 0.48, 0.05, 0.82, RUST);
    // Its door, torn off and lying on the floor before it.
    p.box(36.55, 0, -1.92, 0.7, 0.02, 1.68, PAINT_GREY, 1.5);
    boxes.push(solid(36.9, 37.38, -2.36, -1.54, 2.05));

    // The cable reel on its side: two wooden discs, the drum, old cable wound.
    for (const x of [36.72, 37.18]) {
      p.bar(x, 0.4, -0.95, 0.05, 0.8, WOOD, 0, 0, 0);
    }
    p.bar(36.95, 0.4, -0.95, 0.42, 0.58, CABLE, 0, 0, 0);
    p.bar(36.95, 0.4, -0.95, 0.46, 0.2, WOOD, 0, 0, 0);
    // Its free end trailing on the floor.
    p.cable(36.55, 0.02, -0.55, 0.8, 0.03, CABLE, 0.7);
    boxes.push(solid(36.67, 37.23, -1.36, -0.54, 0.8));

    // Junction boxes on the wall, conduit up from them.
    for (const [z, y] of [
      [-0.05, 1.3],
      [0.35, 1.55],
    ] as const) {
      p.box(37.34, y, z, 0.08, 0.22, 0.2, PAINT_GREY);
      p.box(37.3, y + 0.05, z, 0.008, 0.06, 0.12, RUST);
      p.post(37.36, y + 0.22, z, 2.75 - y - 0.22, 0.03, STEEL);
    }

    // The cart: a steel parts trolley, a wheel gone (it leans), a box of
    // fittings on it.
    p.box(37.05, 0.2, 0.12, 0.5, 0.04, 0.84, STEEL, 0, 0.08);
    p.box(37.05, 0.75, 0.12, 0.5, 0.04, 0.84, STEEL, 0, 0.08);
    for (const dz of [-0.4, 0.4]) {
      for (const dx of [-0.23, 0.23]) {
        p.box(37.05 + dx, 0.08, 0.12 + dz, 0.03, 0.72, 0.03, STEEL_DARK);
      }
    }
    p.post(36.82, 0, -0.28, 0.1, 0.1, RUBBER);
    p.post(37.28, 0, 0.52, 0.1, 0.1, RUBBER);
    p.post(36.82, 0, 0.52, 0.1, 0.1, RUBBER);
    p.box(37.05, 0.79, 0.12, 0.36, 0.16, 0.4, 0x3d4652, 0.1);
    boxes.push(solid(36.78, 37.32, -0.32, 0.56, 0.95));

    // Offcuts of conduit and a crushed box at its foot.
    p.bar(36.45, 0.02, 0.2, 0.6, 0.03, STEEL, 0.4);
    p.bar(36.5, 0.02, 0.3, 0.45, 0.03, RUST, 0.6);
  }

  // ================================================== drums at the column
  // The extension's standing column: two chemical drums staged against its
  // north face, one tipped against its east face, weeping.
  {
    drum(p, 31.95, -3.2, 0x3a4a3c, true);
    drum(p, 32.62, -3.24, 0x35402f);
    p.box(31.95, 0.93, -3.2, 0.3, 0.005, 0.2, RUST, 0.3);
    boxes.push(solid(31.63, 32.94, -3.56, -2.88, 0.93));

    // The tipped one: lying along x, its bung out, the cap beside it.
    p.bar(33.4, 0.3, -2.0, 0.88, 0.58, 0x3a4a3c, 0, 0, 0);
    for (const dx of [-0.25, 0, 0.25]) {
      p.bar(33.4 + dx, 0.3, -2.0, 0.04, 0.61, BLACK, 0, 0, 0);
    }
    p.bar(33.85, 0.3, -2.0, 0.03, 0.5, RUST_DEEP, 0, 0, 0);
    p.post(34.05, 0, -1.8, 0.03, 0.08, STEEL_BARE);
    boxes.push(solid(32.95, 33.86, -2.31, -1.69, 0.6));
  }

  // ================================================== parts cart by the column
  // Against the hall's south column (its south face): a cart of carboys left
  // where it was last pushed, one carboy fallen off.
  {
    const cz = 1.87;

    for (const y of [0.18, 0.78]) {
      p.box(26.9, y, cz, 0.9, 0.04, 0.5, PAINT_GREY);
    }
    for (const dx of [-0.42, 0.42]) {
      for (const dz of [-0.22, 0.22]) {
        p.box(26.9 + dx, 0.08, cz + dz, 0.03, 0.74, 0.03, STEEL_DARK);
        p.post(26.9 + dx, 0, cz + dz, 0.08, 0.09, RUBBER);
      }
    }
    p.box(27.38, 0.82, cz, 0.03, 0.3, 0.46, STEEL_DARK);
    for (const dx of [-0.25, 0.05]) {
      p.post(26.9 + dx, 0.82, cz, 0.42, 0.26, CARBOY);
      p.post(26.9 + dx, 1.24, cz, 0.06, 0.08, BLACK);
      p.post(26.9 + dx, 0.95, cz, 0.08, 0.265, VENOM_DARK);
    }
    p.post(27.2, 0.22, cz, 0.3, 0.22, CARBOY);
    // The fallen one, on its side by the wheel.
    p.cable(27.55, 0.13, cz + 0.4, 0.42, 0.26, CARBOY, 0.6);
    boxes.push(solid(26.43, 27.4, cz - 0.27, cz + 0.27, 1.3));
  }

  // ================================================== services on the walls
  // The extension's pipe runs (y 2.85 and 2.52 on the north wall, from x
  // 30.3) carried on west along the hall to the vestibule, through a
  // corroded coupling, on brackets, with a gate valve; west of the vestibule
  // an older run whose small pipe has broken and sagged.
  {
    p.alongX(25.45, 30.3, 2.85, -7.0, 0.2, PIPE);
    p.alongX(25.45, 30.3, 2.52, -7.05, 0.12, PIPE_OLD);

    for (const x of [26.2, 27.8, 29.4]) {
      p.box(x, 2.62, -7.1, 0.06, 0.34, 0.06, RUST_DEEP);
    }

    // The coupling where the runs meet, crusted.
    p.bar(30.3, 2.85, -7.0, 0.06, 0.28, RUST, 0);
    p.chunk(30.32, 2.68, -6.9, 0.06, BLOOM);
    p.bar(30.3, 2.52, -7.05, 0.05, 0.18, RUST, 0);
    // Blind flanges at the west ends, and a gate valve on the big run.
    p.bar(25.45, 2.85, -7.0, 0.04, 0.3, RUST_DEEP, 0);
    p.bar(25.45, 2.52, -7.05, 0.04, 0.2, RUST_DEEP, 0);
    p.post(27.0, 2.85, -6.88, 0.18, 0.1, STEEL_DARK);
    p.bar(27.0, 3.05, -6.88, 0.24, 0.02, 0x5a2a22, 0, 0, 0);
    p.bar(27.0, 3.05, -6.88, 0.24, 0.02, 0x5a2a22, Math.PI / 2);
    // Rust along the underside of the big run in patches.
    for (const x of [26.6, 28.4, 29.7]) {
      p.box(x, 2.74, -6.9, 0.3, 0.01, 0.06, RUST);
    }

    // West of the vestibule: an older run, its small pipe broken and hanging.
    p.alongX(18.4, 21.6, 3.05, -7.02, 0.16, PIPE_OLD);
    p.alongX(18.4, 20.7, 2.72, -7.06, 0.1, PIPE);
    p.bar(21.12, 2.5, -7.0, 0.95, 0.1, PIPE, 0, -0.48);
    p.bar(20.7, 2.72, -7.06, 0.04, 0.15, RUST, 0);
    for (const x of [18.9, 20.4]) {
      p.box(x, 2.8, -7.1, 0.05, 0.3, 0.05, RUST_DEEP);
    }

    // The south wall east of the bay: two conduits and a cable tray on
    // brackets, a damaged grille, cables sagging out of the tray.
    p.alongX(27.3, 35.9, 2.75, 5.6, 0.05, STEEL);
    p.alongX(27.3, 35.9, 2.66, 5.62, 0.04, RUST);
    p.box(31.6, 2.9, 5.5, 8.6, 0.04, 0.3, STEEL_DARK);
    for (const x of [28.0, 30.0, 32.0, 34.0, 35.6]) {
      p.box(x, 2.94, 5.6, 0.05, 0.2, 0.05, RUST_DEEP);
    }
    for (const [a, b, sag] of [
      [28.4, 29.6, 0.5],
      [32.6, 33.4, 0.35],
    ] as const) {
      const steps = 8;

      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const x0 = a + (b - a) * t0;
        const x1 = a + (b - a) * t1;
        const y0 = 2.88 - sag * 4 * t0 * (1 - t0);
        const y1 = 2.88 - sag * 4 * t1 * (1 - t1);

        p.cable(
          (x0 + x1) / 2,
          (y0 + y1) / 2,
          5.42,
          Math.hypot(x1 - x0, y1 - y0) + 0.01,
          0.022,
          CABLE,
          0,
          Math.atan2(y1 - y0, x1 - x0),
        );
      }
    }
    // The grille: a frame with slats, two bent out and one gone.
    p.box(31.0, 2.3, 5.64, 0.62, 0.42, 0.08, STEEL_DARK);
    for (let k = 0; k < 6; k++) {
      if (k === 4) continue;

      p.box(
        31.0,
        2.34 + k * 0.06,
        5.58,
        0.56,
        0.02,
        0.03,
        PAINT_GREEN,
        0,
        0,
        k === 1 ? 0.6 : 0,
      );
    }
  }

  // ================================================== the Venom corner's supports
  // A pressure regulator on the wall between the rack and the tank, a carboy
  // under it, a spare vessel head leaning on the wall past the panel.
  {
    p.box(30.82, 1.35, -7.1, 0.16, 0.22, 0.12, STEEL_DARK);
    p.bar(30.82, 1.5, -7.03, 0.03, 0.1, PAINT_GREY, Math.PI / 2);
    p.bar(30.82, 1.5, -7.01, 0.004, 0.08, 0x8e8a78, Math.PI / 2);
    p.post(30.82, 1.57, -7.1, 0.55, 0.035, STEEL);
    p.post(30.82, 1.0, -7.1, 0.35, 0.035, RUST);
    p.chunk(30.86, 1.33, -7.04, 0.04, BLOOM);
    p.post(30.82, 0, -6.88, 0.42, 0.3, CARBOY);
    p.post(30.82, 0.42, -6.88, 0.05, 0.08, BLACK);
    boxes.push(solid(30.66, 30.98, -7.04, -6.72, 0.47));

    p.bar(35.95, 0.3, -7.08, 0.05, 0.56, STEEL, Math.PI / 2, 0, -0.25);
    p.chunk(36.0, 0.12, -7.0, 0.05, RUST_LIGHT);
  }

  // ================================================== signs and beacons
  for (const s of FACILITY_SIGNS) {
    if (s.design !== "floor") frame(p, s);
  }
  for (const b of FACILITY_BEACONS) {
    beaconHousing(p, b);
  }

  map.createFitting("fittings-ruins-facility", 0, p.elements, boxes);

  // ================================================== marks on the walls
  // Water down the concrete and damp at the feet of the walls, soot over the
  // burnt cabinets, and the thugs' spray paint: the facility's notice crossed
  // out, "BANE" by the way in, "VENOM" over the processing corner.
  const mark = (
    id: string,
    kind: "damp" | "streaks" | "soot" | "tag" | "hand" | "cross",
    x: number,
    y: number,
    z: number,
    nx: number,
    nz: number,
    width: number,
    height: number,
    seed: number,
    text?: string,
    fade?: number,
  ): void =>
    map.addGraffiti({
      id: `ruins-facility-${id}`,
      kind,
      x,
      y,
      z,
      nx,
      nz,
      width,
      height,
      seed,
      text,
      fade,
    });

  mark("streaks-nw", "streaks", 18.95, 2.4, -7.19, 0, 1, 1.0, 1.9, 31);
  mark("damp-sw", "damp", 18.31, 0.45, 4.9, 1, 0, 1.6, 0.9, 32);
  mark("damp-south", "damp", 31.3, 0.4, 5.69, 0, -1, 2.4, 0.8, 33);
  mark("streaks-south", "streaks", 34.6, 2.2, 5.69, 0, -1, 1.1, 1.7, 34);
  mark("soot-west", "soot", 18.31, 2.4, -5.68, 1, 0, 1.0, 1.4, 35);
  mark("soot-east", "soot", 37.37, 2.6, -1.95, -1, 0, 1.3, 1.6, 36);
  mark(
    "cross-restricted",
    "cross",
    21.73,
    1.85,
    -8.4,
    1,
    0,
    1.0,
    0.5,
    37,
    "WT",
    0.3,
  );
  mark(
    "bane-vestibule",
    "hand",
    25.29,
    1.5,
    -9.2,
    -1,
    0,
    1.2,
    0.45,
    38,
    "BANE",
    0.35,
  );
  mark(
    "venom-tag",
    "tag",
    29.8,
    2.32,
    -7.19,
    0,
    1,
    1.4,
    0.34,
    39,
    "VENOM",
    0.25,
  );

  // Grime round the new clusters' feet, and Venom weeping from the tipped drum.
  const decal = (
    id: string,
    x: number,
    z: number,
    w: number,
    d: number,
    rotation: number,
    kind: "stain" | "dust",
    color: number,
    alpha: number,
  ): void =>
    map.addDecal({
      id: `decal-room-chamber-facility-${id}`,
      kind,
      x,
      z,
      y: 0,
      width: w,
      depth: d,
      rotation,
      color,
      alpha,
    });

  decal("grime-decon", 26.3, -6.7, 1.9, 1.1, 0.05, "dust", 0x151410, 0.38);
  decal("grime-vent", 20.1, -6.75, 2.0, 0.9, 0.1, "dust", 0x151410, 0.35);
  decal("grime-electrics", 36.8, -0.9, 1.2, 3.0, 0.0, "dust", 0x151410, 0.35);
  decal("grime-drums", 32.6, -2.9, 2.2, 1.6, 0.3, "dust", 0x151410, 0.35);
  decal("stain-drum", 34.15, -1.85, 0.8, 0.5, 0.5, "stain", 0x0a2410, 0.5);
  decal("stain-cart", 27.6, 2.35, 0.5, 0.35, 1.0, "stain", 0x0a2410, 0.4);
}
