import { Pieces, rng } from "./FittingPieces";
import type { MapBuilder } from "./MapParts";
import { furnishWorkshopPipes } from "./WorkshopPipes";

/**
 * The Workshop: a heavy industrial repair and maintenance bay. The focal point
 * is the tool wall over the main bench (a shadow board of large, readable
 * tools under a yellow-and-charcoal safety header and a task light); around it
 * are the bench with a vise and repair parts, a toolbox chest, a steel cabinet,
 * a curated parts rack, a work trolley, a machining station with a drill press
 * and a hydraulic press (these two replace the old plain grey boxes, on the
 * same footprints), a pipe rack and a corner of timber and cement bags.
 *
 * Everything is drawn from boxes (painted steel, timber, bins) and pipes (bare
 * steel), merged into a few meshes with the colours in the vertices. Only the
 * big things stop a body (one hidden box each, the same as before for the two
 * machines); tools and parts are drawn only. Two point lights (a cool task
 * light over the bench and a pendant over the machines) light the work areas.
 *
 * Room: x 6.3 to 18, z 15.3 to 23.7 on the upper floor. Doors: north at
 * x = 11.5, west at z = 21, and the Warehouse's opening at x = 18, z = 19.5.
 */

// Painted steel is charcoal and blue-grey; bare steel is lighter and metallic.
const CHARCOAL = 0x353b46;
const STEEL = 0x4f5f74;
const STEEL_LIGHT = 0x66768c;
const STEEL_BARE = 0x8791a0;
const BLACK = 0x14161a;
const TIMBER = 0x7a5c3c;
const TIMBER_DARK = 0x5a4430;
/** A muted blue-grey accent (yellow is kept for interactive objects). */
const ACCENT = 0x5a667a;
const CARDBOARD = 0x7c694a;
const GREY_BIN = 0x606873;
const RUST = 0x7a5b44;
const OIL = 0x1e2024;
/** A tool's worn red grip (dull, nothing like the access yellow). */
const GRIP_RED_CHEST = 0x6a3a30;

export function furnishWorkshop(map: MapBuilder, floorY: number): void {
  const F = floorY;
  const WEST = 6.3;
  const NORTH = 15.3;
  const SOUTH = 23.7;

  // The two plain grey blocks are replaced, on the same footprints, by the
  // machines below.
  map.removeSolid("machine-ws-1");
  map.removeSolid("press-ws-2");

  // ============================================================ workbench
  const benchX0 = 13.4;
  const benchX1 = 17.0;
  const benchCx = (benchX0 + benchX1) / 2;
  const benchZ1 = NORTH + 0.9;

  {
    const p = new Pieces();
    const length = benchX1 - benchX0;
    const top = 0.9;
    const thick = 0.12;

    // A heavy worktop: three boards, worn, a little different in tone, laid
    // on a charcoal steel apron that runs all round.
    p.box(benchCx, top - thick, NORTH + 0.16, length, thick, 0.3, 0x7a5c3c);
    p.box(benchCx, top - thick, NORTH + 0.46, length, thick, 0.3, 0x6d5236);
    p.box(benchCx, top - thick, NORTH + 0.75, length, thick, 0.3, 0x805f3d);
    // Worn corners and dents: darker patches at the front edge.
    p.box(
      benchX0 + 0.12,
      top - 0.005,
      benchZ1 - 0.08,
      0.2,
      0.012,
      0.14,
      TIMBER_DARK,
    );
    p.box(
      benchX1 - 0.4,
      top - 0.005,
      benchZ1 - 0.12,
      0.3,
      0.012,
      0.16,
      TIMBER_DARK,
    );
    p.box(
      benchCx,
      top - thick - 0.13,
      benchZ1 - 0.04,
      length - 0.04,
      0.13,
      0.05,
      CHARCOAL,
    );
    p.box(
      benchCx,
      top - thick - 0.13,
      NORTH + 0.04,
      length - 0.04,
      0.13,
      0.05,
      CHARCOAL,
    );
    for (const ex of [benchX0 + 0.03, benchX1 - 0.03]) {
      p.box(ex, top - thick - 0.13, NORTH + 0.45, 0.05, 0.13, 0.86, CHARCOAL);
    }

    // Legs: square steel tube with base plates and gusset plates at the top.
    const legX = [benchX0 + 0.14, benchCx, benchX1 - 0.14];

    for (const lx of legX) {
      for (const lz of [NORTH + 0.16, benchZ1 - 0.16]) {
        p.box(lx, 0, lz, 0.1, top - thick - 0.13, 0.1, STEEL);
        p.box(lx, 0, lz, 0.18, 0.025, 0.18, CHARCOAL);
        p.box(lx, top - thick - 0.2, lz, 0.17, 0.07, 0.17, CHARCOAL);
        p.chunk(lx + 0.06, 0.02, lz + 0.06, 0.03, STEEL_BARE);
        p.chunk(lx - 0.06, 0.02, lz - 0.06, 0.03, STEEL_BARE);
      }
    }

    // Cross-bracing: stretchers front and back at 0.32 m, ties across each
    // frame, and a diagonal flat bar in each bay of the front and the back.
    for (const lz of [NORTH + 0.16, benchZ1 - 0.16]) {
      p.box(benchCx, 0.3, lz, length - 0.3, 0.05, 0.05, STEEL);

      for (const bay of [0, 1]) {
        const x0 = legX[bay] + 0.06;
        const x1 = legX[bay + 1] - 0.06;
        const rise = top - thick - 0.2 - 0.36;
        const run = x1 - x0;
        const len = Math.hypot(run, rise);

        p.box(
          (x0 + x1) / 2,
          0.36 + rise / 2 - 0.02,
          lz,
          len,
          0.04,
          0.025,
          CHARCOAL,
          0,
          Math.atan2(rise, run) * (bay === 0 ? 1 : -1),
        );
      }
    }

    for (const lx of legX) {
      p.box(lx, 0.3, (NORTH + benchZ1) / 2, 0.05, 0.05, 0.56, STEEL);
    }

    // A steel under-shelf with a raised lip.
    const shelfY = 0.2;
    const midZ = (NORTH + benchZ1) / 2;

    p.box(benchCx, shelfY, midZ, length - 0.3, 0.03, 0.56, CHARCOAL);
    p.box(benchCx, shelfY, benchZ1 - 0.12, length - 0.3, 0.07, 0.025, CHARCOAL);
    // On it: a grey parts case, a tin and a coil of hose.
    p.box(benchCx - 0.95, shelfY + 0.03, midZ, 0.5, 0.2, 0.34, GREY_BIN);
    p.box(benchCx - 0.95, shelfY + 0.23, midZ, 0.52, 0.03, 0.36, CHARCOAL);
    p.post(benchCx + 0.3, shelfY + 0.03, midZ + 0.02, 0.26, 0.2, STEEL_LIGHT);
    p.post(benchCx + 0.3, shelfY + 0.29, midZ + 0.02, 0.03, 0.2, STEEL_BARE);
    p.bar(benchCx + 0.85, shelfY + 0.15, midZ, 0.14, 0.26, OIL, Math.PI / 2);

    // --- On the bench, west to east: vise, bracket and fitting, tools, housing.
    const t = top;
    const fz = benchZ1 - 0.2;

    // Bench vise at the west end, front edge: a base plate, a cast body, two
    // jaws, a screw bar out of the front with a cross handle.
    const vx = benchX0 + 0.42;

    p.box(vx, t, fz, 0.36, 0.035, 0.3, CHARCOAL);
    p.box(vx, t + 0.035, fz - 0.02, 0.28, 0.17, 0.2, STEEL);
    p.box(vx, t + 0.17, fz + 0.1, 0.3, 0.07, 0.07, STEEL_BARE);
    p.box(vx, t + 0.035, fz + 0.2, 0.24, 0.11, 0.06, CHARCOAL);
    p.alongZ(vx, t + 0.09, fz + 0.1, fz + 0.4, 0.035, STEEL_BARE);
    p.alongX(vx - 0.12, vx + 0.12, t + 0.09, fz + 0.4, 0.025, STEEL_BARE);
    p.chunk(vx - 0.13, t + 0.06, fz + 0.4, 0.045, ACCENT);
    p.chunk(vx + 0.13, t + 0.06, fz + 0.4, 0.045, ACCENT);

    // A metal bracket (an L) and a pipe fitting with a flange (a T).
    const bx = benchX0 + 1.0;

    p.box(bx, t, fz - 0.15, 0.3, 0.035, 0.18, STEEL_BARE, 0.3);
    p.box(bx - 0.05, t + 0.035, fz - 0.19, 0.3, 0.2, 0.035, STEEL_BARE, 0.3);
    p.chunk(bx + 0.1, t + 0.035, fz - 0.14, 0.035, BLACK);
    const fx = benchX0 + 1.5;

    p.alongX(fx - 0.14, fx + 0.14, t + 0.07, fz - 0.1, 0.1, STEEL_LIGHT);
    p.post(fx, t, fz - 0.1, 0.22, 0.1, STEEL_LIGHT);
    p.post(fx - 0.14, t, fz - 0.1, 0.14, 0.17, STEEL_BARE);
    p.post(fx + 0.14, t, fz - 0.1, 0.14, 0.17, STEEL_BARE);

    // Tools laid out for the job: a hammer, an adjustable wrench, pliers, a
    // screwdriver and a tape measure, each large enough to read.
    const hx = benchX0 + 1.95;

    p.box(hx, t, fz + 0.0, 0.46, 0.045, 0.05, TIMBER, 0.25);
    p.box(hx + 0.22, t, fz - 0.07, 0.15, 0.075, 0.07, CHARCOAL, 0.25);
    p.box(hx + 0.55, t, fz - 0.14, 0.46, 0.04, 0.055, STEEL_BARE, -0.12);
    p.box(hx + 0.8, t, fz - 0.16, 0.12, 0.055, 0.1, STEEL_BARE, -0.12);
    p.box(hx + 0.4, t, fz + 0.12, 0.34, 0.025, 0.045, STEEL_BARE, 0.18);
    p.box(hx + 0.4, t + 0.025, fz + 0.14, 0.34, 0.02, 0.045, STEEL_BARE, -0.06);
    p.box(hx + 0.54, t, fz + 0.1, 0.16, 0.04, 0.06, ACCENT, 0.06);
    p.alongX(hx + 0.95, hx + 1.12, t + 0.025, fz + 0.12, 0.05, ACCENT);
    p.alongX(hx + 0.65, hx + 0.95, t + 0.012, fz + 0.12, 0.018, STEEL_BARE);
    p.box(hx + 1.15, t, fz - 0.12, 0.11, 0.07, 0.11, ACCENT, 0.3);

    // A mechanical housing (a gearbox) with a shaft stub, at the east, opened
    // up: its lid unbolted and leant against the wall behind it, the gear
    // train showing in the dark of the case (its loose gears and bolts are
    // laid out beside it: see the workstation's details).
    const gx = benchX1 - 0.4;

    p.box(gx, t, fz - 0.1, 0.34, 0.2, 0.26, CHARCOAL);
    p.box(gx, t + 0.2, fz - 0.1, 0.34, 0.012, 0.26, STEEL);
    p.box(gx, t + 0.206, fz - 0.1, 0.28, 0.008, 0.2, BLACK);
    p.post(gx - 0.05, t + 0.205, fz - 0.12, 0.016, 0.13, STEEL_BARE);
    p.post(gx + 0.07, t + 0.205, fz - 0.07, 0.016, 0.08, STEEL_LIGHT);
    p.box(gx, t, NORTH + 0.055, 0.38, 0.3, 0.03, STEEL, 0, 0, -0.12);
    p.alongZ(gx - 0.08, t + 0.1, fz - 0.23, fz - 0.4, 0.07, STEEL_BARE);
    p.box(gx + 0.27, t, fz + 0.03, 0.14, 0.012, 0.12, OIL, 0.4);

    map.createFitting("fittings-workbench", F, p.elements, [
      {
        minX: benchX0,
        maxX: benchX1,
        minZ: NORTH,
        maxZ: benchZ1,
        top: top + 0.02,
      },
    ]);
  }

  // ===================================================== tool wall (focal)
  {
    const p = new Pieces();
    const wallZ = NORTH + 0.02;
    const boardX0 = benchX0 + 0.05;
    const boardX1 = benchX1 - 0.05;
    const boardCx = (boardX0 + boardX1) / 2;
    const boardW = boardX1 - boardX0;
    const y0 = 1.22;
    const y1 = 2.18;

    // The board: charcoal blue panel in a steel frame, yellow along its foot.
    p.box(boardCx, y0, wallZ, boardW, y1 - y0, 0.04, 0x434d5c);
    p.box(boardCx, y0 - 0.04, wallZ + 0.01, boardW + 0.06, 0.05, 0.06, ACCENT);
    p.box(boardCx, y1, wallZ + 0.01, boardW + 0.06, 0.04, 0.06, CHARCOAL);
    for (const ex of [boardX0 - 0.02, boardX1 + 0.02]) {
      p.box(ex, y0 - 0.04, wallZ + 0.01, 0.05, y1 - y0 + 0.08, 0.06, CHARCOAL);
    }

    // A header of yellow and charcoal safety stripes above the board.
    const stripes = 17;
    const stripeW = boardW / stripes;

    for (let i = 0; i < stripes; i++) {
      p.box(
        boardX0 + stripeW * (i + 0.5),
        y1 + 0.07,
        wallZ + 0.005,
        stripeW * 0.98,
        0.12,
        0.035,
        i % 2 === 0 ? ACCENT : CHARCOAL,
      );
    }

    // A narrow tray along the foot for small parts, with a few bolts in it.
    p.box(boardCx, y0 + 0.02, wallZ + 0.1, boardW - 0.1, 0.035, 0.14, CHARCOAL);
    p.box(
      boardCx,
      y0 + 0.05,
      wallZ + 0.165,
      boardW - 0.1,
      0.05,
      0.02,
      CHARCOAL,
    );
    p.chunk(boardX0 + 0.9, y0 + 0.055, wallZ + 0.1, 0.04, STEEL_BARE);
    p.chunk(boardX0 + 0.98, y0 + 0.055, wallZ + 0.12, 0.035, RUST, 1);
    p.chunk(boardX0 + 2.1, y0 + 0.055, wallZ + 0.1, 0.04, STEEL_BARE, 2);

    // A shadow board in two rows, all inside the board: each tool hangs on
    // pegs or a rail over its outline painted a shade darker than the board,
    // so the gaps where tools were taken and not put back show. A faded tag
    // over each group.
    const SHADOW = 0x2c333d;
    const TAG = 0x8d8a7e;
    const GRIP_RED = 0x6a3a30;
    const zt = wallZ + 0.045;
    /** An outline from `bottom` up `h`, `w` wide, centred on x. */
    const outline = (x: number, bottom: number, w: number, h: number): void => {
      p.box(x, bottom - 0.02, wallZ + 0.025, w + 0.04, h + 0.04, 0.008, SHADOW);
    };
    const peg = (x: number, y: number): void => {
      p.alongZ(x, y, wallZ + 0.02, wallZ + 0.09, 0.016, STEEL_BARE);
    };
    /** A faded paper tag, its marker text a couple of dark strokes. */
    const tag = (x: number, w: number): void => {
      p.box(x, 2.1, wallZ + 0.026, w, 0.04, 0.006, TAG);
      p.box(x - w * 0.15, 2.115, wallZ + 0.03, w * 0.45, 0.009, 0.003, BLACK);
      p.box(x + w * 0.22, 2.115, wallZ + 0.03, w * 0.2, 0.009, 0.003, BLACK);
    };

    // ---- The upper row, hanging from pegs at 2.07 m.
    // A claw hammer, head up.
    outline(13.68, 1.66, 0.17, 0.41);
    p.box(13.68, 1.66, zt, 0.045, 0.34, 0.03, TIMBER);
    p.box(13.68, 1.995, zt, 0.17, 0.075, 0.045, CHARCOAL);
    p.box(13.6, 1.97, zt, 0.04, 0.05, 0.04, STEEL_BARE);
    peg(13.62, 1.98);
    peg(13.74, 1.98);

    // A rubber mallet: a short handle and a black head.
    outline(13.98, 1.66, 0.15, 0.39);
    p.box(13.98, 1.66, zt, 0.04, 0.3, 0.03, TIMBER_DARK);
    p.box(13.98, 1.96, zt, 0.15, 0.09, 0.06, 0x24272b);
    peg(13.93, 1.95);
    peg(14.03, 1.95);

    // An adjustable wrench, its jaw up, the knurl dark.
    outline(14.25, 1.66, 0.11, 0.38);
    p.box(14.25, 1.66, zt, 0.05, 0.32, 0.025, STEEL_BARE);
    p.box(14.25, 1.96, zt, 0.11, 0.08, 0.03, STEEL_BARE);
    p.box(14.27, 1.98, zt + 0.01, 0.03, 0.05, 0.02, BLACK);
    p.post(14.25, 1.67, zt, 0.018, 0.012, BLACK);
    peg(14.25, 1.99);

    // (Gone: a big spanner's outline and its two pegs, empty.)
    outline(14.5, 1.72, 0.07, 0.32);
    peg(14.5, 1.97);
    peg(14.5, 1.8);

    // A hacksaw: the frame, the blade under it and the grip.
    outline(14.95, 1.85, 0.42, 0.2);
    p.box(14.95, 2.02, zt, 0.36, 0.025, 0.02, STEEL);
    p.box(15.12, 1.86, zt, 0.025, 0.185, 0.02, STEEL);
    p.box(14.97, 1.865, zt + 0.006, 0.33, 0.014, 0.008, STEEL_LIGHT);
    p.box(14.77, 1.86, zt, 0.05, 0.13, 0.035, GRIP_RED);
    peg(14.85, 2.06);
    peg(15.05, 2.06);

    // Pliers and a pair of side cutters, crossed arms with dull grips.
    for (const [x, len, grip] of [
      [15.33, 0.3, GRIP_RED],
      [15.52, 0.24, ACCENT],
    ] as const) {
      outline(x, 2.0 - len, 0.12, len);
      p.box(x - 0.018, 2.0 - len, zt, 0.025, len, 0.02, STEEL_BARE, 0, -0.08);
      p.box(x + 0.018, 2.0 - len, zt + 0.01, 0.025, len, 0.02, STEEL_BARE, 0, 0.08);
      p.box(x - 0.03, 2.0 - len, zt + 0.004, 0.035, len * 0.5, 0.03, grip, 0, -0.08);
      p.box(x + 0.03, 2.0 - len, zt + 0.014, 0.035, len * 0.5, 0.03, grip, 0, 0.08);
      peg(x, 1.99);
    }

    // (Gone: a second pair of pliers.)
    outline(15.7, 1.7, 0.12, 0.3);
    peg(15.7, 1.99);

    // A tape measure on its clip.
    outline(16.0, 1.82, 0.16, 0.2);
    p.box(16.0, 1.82, zt, 0.15, 0.15, 0.05, 0x4a4840);
    p.box(16.0, 1.85, zt + 0.026, 0.09, 0.09, 0.006, CHARCOAL);
    p.box(16.06, 1.83, zt + 0.02, 0.05, 0.01, 0.03, STEEL_BARE);
    peg(16.0, 1.99);

    // A try square: a timber stock and a steel blade.
    outline(16.37, 1.75, 0.26, 0.27);
    p.box(16.28, 1.75, zt, 0.05, 0.25, 0.035, TIMBER_DARK);
    p.box(16.4, 1.96, zt, 0.22, 0.035, 0.012, STEEL_BARE);
    peg(16.33, 2.04);

    // A coil of copper wire on a hook.
    p.bar(16.74, 1.86, zt + 0.01, 0.05, 0.2, 0x6a4a2c, Math.PI / 2);
    p.bar(16.74, 1.86, zt + 0.037, 0.006, 0.11, 0x434d5c, Math.PI / 2);
    peg(16.74, 1.98);

    tag(13.84, 0.3);
    tag(14.4, 0.2);
    tag(15.0, 0.26);
    tag(15.5, 0.3);
    tag(16.2, 0.36);

    // ---- The lower row, from a rail and a rack at about 1.6 m.
    // Combination spanners, graduated, on one rail: one missing.
    p.alongX(13.55, 14.27, 1.62, wallZ + 0.07, 0.012, STEEL_BARE);
    peg(13.55, 1.62);
    peg(14.27, 1.62);

    [0.14, 0.16, 0.18, 0.2, 0.22, 0.25].forEach((len, k) => {
      const x = 13.6 + k * 0.125;

      outline(x, 1.6 - len, 0.05, len);

      if (k === 4) return;

      p.box(x, 1.6 - len + 0.035, zt, 0.022, len - 0.06, 0.012, STEEL_BARE);
      p.post(x, 1.56, zt, 0.012, 0.05, STEEL_BARE);
      p.box(x, 1.6 - len, zt, 0.045, 0.04, 0.012, STEEL_BARE);
      p.box(x, 1.6 - len + 0.012, zt + 0.007, 0.016, 0.03, 0.004, SHADOW);
    });

    // A screwdriver rack: a steel strip with the drivers dropped through it,
    // handles up; one slot empty.
    p.box(14.75, 1.555, wallZ + 0.05, 0.62, 0.025, 0.06, STEEL);

    [0.22, 0.18, 0.2, 0.15, 0.12, 0.17].forEach((len, k) => {
      const x = 14.5 + k * 0.1;

      if (k === 2) return;

      p.box(x, 1.58, wallZ + 0.055, 0.035, 0.1, 0.035, k % 2 ? CHARCOAL : GRIP_RED);
      p.box(x, 1.555 - len, wallZ + 0.055, 0.01, len, 0.01, STEEL_BARE);
    });

    // Files and two cold chisels on pegs.
    for (const [x, len, handle] of [
      [15.22, 0.2, TIMBER],
      [15.3, 0.17, TIMBER_DARK],
      [15.38, 0.19, TIMBER],
    ] as const) {
      outline(x, 1.6 - len - 0.08, 0.04, len + 0.08);
      p.box(x, 1.6 - len - 0.08, zt, 0.028, len, 0.01, STEEL);
      p.box(x, 1.6 - 0.08, zt, 0.032, 0.08, 0.025, handle);
      peg(x, 1.61);
    }

    for (const x of [15.5, 15.57]) {
      p.box(x, 1.38, zt, 0.022, 0.2, 0.022, STEEL_BARE);
      peg(x, 1.59);
    }

    // (Gone: a hand drill.)
    outline(15.8, 1.32, 0.16, 0.26);
    peg(15.8, 1.6);

    // Sockets along a rail, smallest to largest, and the ratchet that goes
    // with them.
    p.alongX(16.02, 16.55, 1.5, wallZ + 0.04, 0.014, STEEL);

    [0.028, 0.032, 0.036, 0.04, 0.044, 0.05, 0.056].forEach((d, k) => {
      p.alongZ(16.06 + k * 0.075, 1.5, wallZ + 0.04, wallZ + 0.09, d, STEEL_BARE);
    });

    outline(16.75, 1.34, 0.07, 0.26);
    p.box(16.75, 1.34, zt, 0.03, 0.2, 0.02, CHARCOAL);
    p.box(16.75, 1.53, zt, 0.065, 0.055, 0.03, STEEL_BARE);
    peg(16.75, 1.58);

    // The task light: a bracket on the wall, an arm, and a conical hood over
    // the bench with a bright lens in its mouth.
    const lampX = benchCx - 0.3;
    const lampY = 2.62;

    p.box(lampX, lampY - 0.16, NORTH + 0.02, 0.14, 0.3, 0.03, CHARCOAL);
    p.alongZ(lampX, lampY, NORTH + 0.03, NORTH + 0.62, 0.045, CHARCOAL);
    p.post(lampX, lampY - 0.06, NORTH + 0.62, 0.09, 0.05, CHARCOAL);
    p.post(lampX, lampY - 0.2, NORTH + 0.62, 0.15, 0.2, CHARCOAL);
    p.post(lampX, lampY - 0.3, NORTH + 0.62, 0.1, 0.34, CHARCOAL);
    // (A warm, not a white, lens: the bench is what it lights.)
    p.post(lampX, lampY - 0.32, NORTH + 0.62, 0.025, 0.3, 0xdcceb0);

    map.createFitting("fittings-toolwall", F, p.elements, []);
  }

  // ========================================================= toolbox chest
  {
    const p = new Pieces();
    const x0 = benchX1;
    const x1 = benchX1 + 0.62;
    const z0 = NORTH;
    const z1 = NORTH + 0.56;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;

    // A tall roller chest: four drawers with yellow pulls and a hinged lid.
    p.box(cx, 0.08, cz, x1 - x0, 0.72, z1 - z0, STEEL);
    p.box(cx, 0.0, cz, x1 - x0 - 0.04, 0.08, z1 - z0 - 0.04, CHARCOAL);
    p.box(cx, 0.8, cz, x1 - x0 + 0.02, 0.06, z1 - z0 + 0.02, CHARCOAL);
    p.box(cx, 0.86, z0 + 0.05, x1 - x0 - 0.05, 0.1, 0.08, CHARCOAL);

    // The second drawer left pulled right out (its tools in it), the top one
    // ajar: whoever used it last did not close up.
    for (let i = 0; i < 4; i++) {
      const y = 0.14 + i * 0.165;
      const out = i === 1 ? 0.25 : i === 3 ? 0.05 : 0;
      const w = x1 - x0 - 0.06;

      p.box(
        cx,
        y,
        z1 + 0.005 + out,
        w,
        0.145,
        0.02,
        i % 2 === 0 ? STEEL_LIGHT : STEEL,
      );
      p.alongX(cx - 0.17, cx + 0.17, y + 0.1, z1 + 0.035 + out, 0.025, ACCENT);

      if (out > 0) {
        // The drawer's sides and floor where they show out of the chest.
        for (const s of [-1, 1]) {
          p.box(cx + s * (w / 2 - 0.01), y + 0.01, z1 - 0.005 + out / 2, 0.012, 0.11, out, STEEL);
        }

        p.box(cx, y + 0.01, z1 - 0.005 + out / 2, w - 0.02, 0.01, out, CHARCOAL);
      }

      if (i === 1) {
        // In it: a row of spanners, a few sockets and a screwdriver.
        for (let k = 0; k < 5; k++) {
          p.box(cx - 0.18 + k * 0.05, y + 0.02, z1 + 0.13, 0.03, 0.012, 0.2 - k * 0.015, STEEL_BARE);
        }

        for (let k = 0; k < 4; k++) {
          p.post(cx + 0.1 + (k % 2) * 0.06, y + 0.02, z1 + 0.06 + Math.floor(k / 2) * 0.07, 0.04, 0.035, STEEL_BARE);
        }

        p.box(cx + 0.14, y + 0.02, z1 + 0.2, 0.2, 0.025, 0.03, GRIP_RED_CHEST, 0.1);
      }
    }

    for (const wx of [x0 + 0.06, x1 - 0.06]) {
      p.alongX(wx - 0.02, wx + 0.02, 0.05, z1 - 0.06, 0.1, BLACK);
      p.alongX(wx - 0.02, wx + 0.02, 0.05, z0 + 0.06, 0.1, BLACK);
    }

    map.createFitting("fittings-chest", F, p.elements, [
      { minX: x0, maxX: x1, minZ: z0, maxZ: z1, top: 0.95 },
    ]);
  }

  // ============================================ the workstation's details
  // What was being worked on when the place was left, in small groups on
  // the bench; drawers left open; a parts crate in the corner by it; the
  // wall socket the bench lamp and the work are plugged into; a drawing and
  // a notice on the wall. Drawn only, but for the crate (against the walls,
  // off every way through).
  {
    const p = new Pieces();
    const t = 0.9;
    const WEAR = 0x2c2218;
    const PCB = 0x2f4a36;
    const PORCELAIN = 0x8f8b7e;
    const COPPER = 0x7a5a36;
    const PAPER = 0x99947f;
    const RAG = 0x4a4438;
    const LEATHER = 0x5a4a38;
    const CABLE = 0x1c1e22;
    const random = rng(5021);

    // ---- A control box at the back of the bench by the vise, its cover off
    // and laid beside it: a circuit board, two relays, a terminal strip with
    // its wires cut and hanging out.
    {
      const cx = 13.86;
      const face = NORTH + 0.15;

      p.box(cx, t, NORTH + 0.09, 0.3, 0.26, 0.12, CHARCOAL);
      p.box(cx, t + 0.02, face + 0.001, 0.26, 0.22, 0.004, 0x1f2328);
      p.box(cx - 0.05, t + 0.08, face + 0.004, 0.13, 0.1, 0.006, PCB);

      for (const [dx, dy] of [
        [-0.08, 0.12],
        [-0.03, 0.1],
        [-0.06, 0.09],
      ] as const) {
        p.box(cx + dx, t + dy, face + 0.008, 0.025, 0.012, 0.006, BLACK);
      }

      p.box(cx + 0.08, t + 0.1, face + 0.004, 0.04, 0.05, 0.03, BLACK);
      p.box(cx + 0.08, t + 0.16, face + 0.004, 0.04, 0.05, 0.03, BLACK);
      p.box(cx, t + 0.035, face + 0.006, 0.22, 0.03, 0.02, PORCELAIN);

      for (let k = 0; k < 4; k++) {
        p.chunk(cx - 0.08 + k * 0.055, t + 0.06, face + 0.016, 0.014, STEEL_BARE);
      }

      // Wire tails out of the strip, over the lip and onto the bench.
      for (const [dx, color] of [
        [-0.07, 0x6a2a22],
        [0.0, CABLE],
        [0.06, 0x3a4458],
      ] as const) {
        const x = cx + dx;

        p.cable(x, t + 0.045, face + 0.04, 0.07, 0.008, color, Math.PI / 2, -0.6);
        p.cable(x + 0.01, t + 0.006, face + 0.12, 0.08, 0.008, color, Math.PI / 2 - 0.2);
        p.cable(x + 0.02, t + 0.006, face + 0.165, 0.015, 0.004, COPPER, Math.PI / 2 - 0.2);
      }

      // The cover, face down, and its four screws beside it.
      p.box(cx + 0.38, t, NORTH + 0.22, 0.3, 0.012, 0.24, CHARCOAL, 0.15);

      for (let k = 0; k < 4; k++) {
        p.chunk(cx + 0.57 + (k % 2) * 0.03, t, NORTH + 0.16 + Math.floor(k / 2) * 0.04, 0.014, STEEL_BARE);
      }
    }

    // ---- A small motor half stripped: the end bell off and stood on the
    // bench, the rotor drawn part way out showing its copper, the terminal
    // box's lid off. Its lead runs along the back of the bench to the socket.
    const mx = 15.22;
    const mz = NORTH + 0.25;

    p.box(mx, t, mz, 0.24, 0.03, 0.2, CHARCOAL);
    p.bar(mx, t + 0.12, mz, 0.26, 0.2, STEEL);

    for (const dx of [-0.08, 0, 0.08]) {
      p.bar(mx + dx, t + 0.12, mz, 0.012, 0.215, STEEL_LIGHT);
    }

    p.bar(mx + 0.13, t + 0.12, mz, 0.008, 0.17, 0x16181a);
    p.bar(mx + 0.2, t + 0.12, mz, 0.14, 0.13, COPPER);
    p.bar(mx + 0.32, t + 0.12, mz, 0.12, 0.024, STEEL_BARE);
    p.post(mx + 0.42, t, mz + 0.02, 0.05, 0.2, STEEL);
    p.post(mx + 0.42, t + 0.05, mz + 0.02, 0.008, 0.06, STEEL_BARE);
    p.box(mx - 0.04, t + 0.22, mz, 0.08, 0.05, 0.08, CHARCOAL);
    p.box(mx - 0.04, t + 0.268, mz, 0.06, 0.004, 0.06, BLACK);
    p.box(mx + 0.03, t, mz + 0.16, 0.08, 0.012, 0.08, CHARCOAL, 0.6);

    for (const [k, color] of [0x6a2a22, CABLE, 0x3a4458].entries()) {
      p.cable(mx - 0.04 + (k - 1) * 0.02, t + 0.28, mz + 0.05, 0.12, 0.007, color, Math.PI / 2, -0.9);
    }

    // ---- The gearbox's loose parts: a magnetic tray of its bolts, and two
    // gears laid out on the boards by it.
    {
      const tx = 16.05;
      const tz = NORTH + 0.23;

      p.box(tx, t, tz, 0.2, 0.012, 0.13, CHARCOAL);

      for (const s of [-1, 1]) {
        p.box(tx, t + 0.012, tz + s * 0.06, 0.2, 0.02, 0.01, CHARCOAL);
        p.box(tx + s * 0.095, t + 0.012, tz, 0.01, 0.02, 0.13, CHARCOAL);
      }

      for (let k = 0; k < 7; k++) {
        p.chunk(tx - 0.07 + random() * 0.14, t + 0.014, tz - 0.04 + random() * 0.08, 0.016, k % 3 ? STEEL_BARE : RUST);
      }

      for (const [gxx, gzz, r] of [
        [15.82, NORTH + 0.22, 0.06],
        [16.3, NORTH + 0.2, 0.045],
      ] as const) {
        p.post(gxx, t, gzz, 0.02, r * 2, STEEL_BARE);
        p.post(gxx, t, gzz, 0.024, 0.02, BLACK);

        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;

          p.box(gxx + Math.cos(a) * r, t, gzz + Math.sin(a) * r, 0.016, 0.02, 0.012, STEEL_BARE, -a);
        }
      }
    }

    // ---- Left in a hurry: a mug, a glove, a rag over the front edge, a tin
    // of screws knocked over behind the gearbox, and a clipboard of notes.
    p.post(14.6, t, 16.08, 0.1, 0.085, 0x5c5850);
    p.post(14.6, t + 0.094, 16.08, 0.004, 0.07, 0x1a1410);
    p.box(14.65, t + 0.03, 16.08, 0.02, 0.05, 0.012, 0x5c5850);

    p.box(14.96, t, 16.1, 0.11, 0.025, 0.09, LEATHER, 0.5);

    for (let k = 0; k < 4; k++) {
      const a = 0.5 + (k - 1.5) * 0.18;

      p.box(14.96 + Math.cos(a) * 0.09, t, 16.1 - Math.sin(a) * 0.09, 0.06, 0.02, 0.018, LEATHER, a);
    }

    p.box(16.8, t, 16.12, 0.2, 0.012, 0.14, RAG, 0.1);
    p.box(16.8, t - 0.15, 16.205, 0.2, 0.16, 0.012, RAG, 0.1, 0, 0.08);

    p.bar(16.86, t + 0.035, NORTH + 0.24, 0.09, 0.07, 0x5a6066, 0.3);

    for (let k = 0; k < 9; k++) {
      p.box(16.84 - random() * 0.2, t, NORTH + 0.3 + random() * 0.12, 0.03, 0.008, 0.008, STEEL_BARE, random() * 3);
    }

    // The clipboard leant against the wall, a sheet of notes on it.
    p.box(14.62, t, NORTH + 0.05, 0.23, 0.26, 0.012, TIMBER_DARK, 0, 0, -0.2);
    p.box(14.62, t + 0.02, NORTH + 0.062, 0.2, 0.2, 0.004, PAPER, 0, 0, -0.2);
    p.box(14.62, t + 0.22, NORTH + 0.035, 0.08, 0.025, 0.015, STEEL_BARE, 0, 0, -0.2);

    // ---- The worktop's wear: oil soaked into the boards under the motor
    // and the gearbox, a scorch, and scratches along the front.
    p.box(15.25, t + 0.001, NORTH + 0.3, 0.42, 0.003, 0.3, WEAR, 0.2);
    p.box(16.45, t + 0.001, 15.92, 0.3, 0.003, 0.22, WEAR, -0.3);
    p.box(14.3, t + 0.001, 16.0, 0.12, 0.003, 0.09, 0x1a1512, 0.7);

    for (let k = 0; k < 6; k++) {
      p.box(13.8 + k * 0.5 + random() * 0.2, t + 0.001, 16.1 + random() * 0.06, 0.18 + random() * 0.2, 0.002, 0.004, 0x8a7a62, (random() - 0.5) * 0.3);
    }

    // ---- Two drawers hung under the bench, one pulled out with its tools,
    // one left ajar.
    for (const [x0, x1, out] of [
      [16.24, 16.76, 0.2],
      [13.66, 14.16, 0.05],
    ] as const) {
      const cx = (x0 + x1) / 2;
      const w = x1 - x0;
      // The housing's front: the drawer slides out of it.
      const front = NORTH + 0.77;

      // The housing, on straps from under the top.
      p.box(cx, 0.5, NORTH + 0.47, w + 0.02, 0.13, 0.6, CHARCOAL);

      for (const s of [-1, 1]) {
        p.box(cx + s * (w / 2 - 0.02), 0.63, NORTH + 0.3, 0.03, 0.15, 0.03, STEEL);
        p.box(cx + s * (w / 2 - 0.02), 0.63, front - 0.06, 0.03, 0.15, 0.03, STEEL);
      }

      // The drawer: sides and floor where they show, the front and its pull.
      for (const s of [-1, 1]) {
        p.box(cx + s * (w / 2 - 0.02), 0.51, front + out / 2, 0.012, 0.1, out, STEEL);
      }

      p.box(cx, 0.51, front + out / 2, w - 0.04, 0.01, out, CHARCOAL);
      p.box(cx, 0.505, front + out + 0.01, w - 0.02, 0.12, 0.02, STEEL_LIGHT);
      p.alongX(cx - 0.12, cx + 0.12, 0.6, front + out + 0.035, 0.02, ACCENT);

      if (out > 0.1) {
        p.box(cx - 0.12, 0.52, front + out / 2, 0.18, 0.012, 0.025, STEEL_BARE, 0.1);
        p.box(cx - 0.1, 0.52, front + out / 2 + 0.05, 0.16, 0.012, 0.022, STEEL_BARE, -0.05);
        p.post(cx + 0.1, 0.52, front + out / 2, 0.04, 0.035, STEEL_BARE);
        p.post(cx + 0.16, 0.52, front + out / 2 + 0.04, 0.035, 0.03, STEEL_BARE);
        p.box(cx + 0.05, 0.52, front + out / 2 + 0.07, 0.12, 0.008, 0.008, TIMBER);
      }
    }

    // ---- The wall socket above the chest, the bench lamp's flex and the
    // motor's lead both plugged into it.
    const sx = 17.2;
    const sy = 1.02;

    p.box(sx, sy, NORTH + 0.025, 0.16, 0.12, 0.05, CHARCOAL);

    for (const dx of [-0.04, 0.04]) {
      p.box(sx + dx, sy + 0.03, NORTH + 0.052, 0.05, 0.06, 0.006, 0x1a1c20);
      p.box(sx + dx, sy + 0.035, NORTH + 0.06, 0.04, 0.05, 0.04, BLACK);
    }

    p.box(sx, sy + 0.124, NORTH + 0.03, 0.05, 0.03, 0.004, 0x9a8836);

    // The lamp's flex: from its bracket up, east along the wall over the
    // board's header, and down to the socket, clipped.
    {
      const lampX = benchCx - 0.3;
      const y = 2.86;
      const z = NORTH + 0.012;

      p.cableUp(lampX, 2.76, z, y - 2.76, 0.012, CABLE);
      p.cable((lampX + sx + 0.04) / 2, y, z, sx + 0.04 - lampX, 0.012, CABLE);
      // (Into the socket box's top.)
      p.cableUp(sx + 0.04, sy + 0.12, z, y - sy - 0.12, 0.012, CABLE);

      for (let x = lampX + 0.4; x < sx; x += 0.6) {
        p.box(x, y - 0.012, z, 0.02, 0.024, 0.02, GREY_BIN);
      }

      for (let yy = sy + 0.5; yy < y; yy += 0.6) {
        p.box(sx + 0.04, yy, z, 0.024, 0.02, 0.02, GREY_BIN);
      }
    }

    // The motor's lead: out of its back end, along the back of the bench
    // (behind the gearbox's lid), up the wall at the bench's end, along it
    // over the chest's back and into the socket's left plug.
    {
      const z = NORTH + 0.13;
      const y = t + 0.006;
      const wallY = 1.06;
      const wallZ = NORTH + 0.035;
      const pts: Array<[number, number, number]> = [
        [mx - 0.13, t + 0.1, mz - 0.02],
        [mx - 0.17, y + 0.02, z + 0.03],
        [mx - 0.1, y, z],
        [16.9, y, z],
        [16.97, y + 0.04, z - 0.05],
        [16.98, wallY, wallZ],
        [sx - 0.04, wallY, wallZ],
        [sx - 0.04, sy + 0.04, NORTH + 0.08],
      ];

      for (let k = 1; k < pts.length; k++) {
        const [ax, ay, az] = pts[k - 1];
        const [bx2, by, bz] = pts[k];
        const dx = bx2 - ax;
        const dy = by - ay;
        const dz = bz - az;

        p.cable(
          (ax + bx2) / 2,
          (ay + by) / 2,
          (az + bz) / 2,
          Math.hypot(dx, dy, dz) + 0.01,
          0.012,
          CABLE,
          Math.atan2(-dz, dx),
          Math.atan2(dy, Math.hypot(dx, dz)),
        );
      }

      p.box(16.98, 0.98, wallZ - 0.005, 0.03, 0.02, 0.02, GREY_BIN);
    }

    // ---- A parts crate in the corner by the bench's west end: offcuts of
    // bar and angle out of it, a grey bin of fittings on it.
    {
      const cx = 13.15;
      const cz = NORTH + 0.29;

      p.box(cx, 0, cz, 0.38, 0.3, 0.42, TIMBER_DARK);

      for (const y of [0.08, 0.2]) {
        p.box(cx, y, cz + 0.212, 0.38, 0.05, 0.008, TIMBER);
      }

      p.box(cx, 0.3, cz, 0.36, 0.005, 0.4, 0x1a1714);

      for (const [dx, dz, len, rz, color] of [
        [-0.08, -0.08, 0.6, 0.15, STEEL_BARE],
        [0.05, -0.1, 0.5, -0.1, RUST],
        [0.1, 0.05, 0.45, 0.2, STEEL],
      ] as const) {
        p.bar(cx + dx, 0.3 + len * 0.3, cz + dz, len, 0.025, color, Math.PI / 2, Math.PI / 2 - rz);
      }

      p.box(cx - 0.02, 0.305, cz + 0.1, 0.22, 0.12, 0.16, GREY_BIN);

      for (let k = 0; k < 5; k++) {
        p.chunk(cx - 0.1 + random() * 0.16, 0.42, cz + 0.04 + random() * 0.1, 0.018, STEEL_BARE);
      }
    }

    // ---- On the wall over the crate: a technical drawing of the gearbox
    // (an exploded view, faded), and a maintenance notice under a warning
    // strip, both pinned up and curling.
    {
      const z = NORTH + 0.006;

      p.box(12.98, 1.35, z, 0.42, 0.3, 0.004, 0x8f8f86);
      p.box(12.98, 1.37, z + 0.003, 0.38, 0.26, 0.002, 0x7f8a8e);

      for (const [dx, dy, w, h] of [
        [-0.1, 0.1, 0.1, 0.08],
        [0.02, 0.07, 0.08, 0.14],
        [0.12, 0.12, 0.06, 0.06],
        [-0.12, 0.0, 0.16, 0.004],
        [0.0, 0.22, 0.3, 0.004],
      ] as const) {
        p.box(12.98 + dx, 1.37 + dy, z + 0.005, w, h, 0.002, 0x3c4448);
      }

      p.box(13.17, 1.86, z, 0.21, 0.3, 0.004, PAPER);
      p.box(13.17, 2.1, z + 0.003, 0.21, 0.05, 0.002, 0x9a8836);

      for (let k = 0; k < 6; k++) {
        p.box(13.17 - 0.03 + (k % 2) * 0.02, 1.9 + k * 0.03, z + 0.004, 0.14 - (k % 3) * 0.03, 0.008, 0.002, 0x3a3a36);
      }

      for (const [x, y, color] of [
        [12.79, 1.62, STEEL_BARE],
        [13.17, 1.62, 0x8a3a2a],
        [13.08, 2.13, 0x8a3a2a],
        [13.26, 2.13, STEEL_BARE],
      ] as const) {
        p.chunk(x, y, z + 0.006, 0.014, color);
      }
    }

    map.createFitting("fittings-workstation", F, p.elements, [
      {
        minX: 12.96,
        maxX: 13.34,
        minZ: NORTH,
        maxZ: NORTH + 0.5,
        top: 0.31,
      },
    ]);
  }

  // =============================================================== cabinet
  {
    const p = new Pieces();
    const w = 1.2;
    const d = 0.7;
    const h = 1.95;
    const cx = WEST + w / 2;
    const cz = NORTH + d / 2;
    const face = NORTH + d;

    p.box(cx, 0.06, cz, w, h - 0.06, d, STEEL);
    p.box(cx, 0, cz, w + 0.03, 0.08, d + 0.03, CHARCOAL);
    p.box(cx, h, cz, w + 0.05, 0.05, d + 0.05, CHARCOAL);

    // Two doors set in a frame, with a clear seam between them.
    for (const side of [-1, 1]) {
      p.box(
        cx + side * 0.29,
        0.14,
        face + 0.008,
        0.54,
        h - 0.2,
        0.02,
        STEEL_LIGHT,
      );
      p.box(cx + side * 0.29, 0.2, face + 0.02, 0.44, h - 0.32, 0.008, STEEL);

      // Three hinges on the outer edge.
      for (const y of [0.3, 1.0, 1.65]) {
        p.box(cx + side * 0.57, y, face + 0.02, 0.04, 0.12, 0.03, BLACK);
      }
    }

    p.box(cx, 0.14, face + 0.012, 0.02, h - 0.2, 0.022, BLACK);

    // Tall yellow handles by the seam and a lock plate.
    for (const side of [-1, 1]) {
      p.box(cx + side * 0.07, 0.85, face + 0.04, 0.035, 0.34, 0.03, ACCENT);
    }

    p.box(cx, 0.95, face + 0.03, 0.09, 0.1, 0.02, STEEL_BARE);

    // A louvred vent near the top, and a warning label (yellow with a dark mark).
    for (let i = 0; i < 4; i++) {
      p.box(cx - 0.28, 1.58 + i * 0.045, face + 0.032, 0.34, 0.02, 0.01, BLACK);
    }

    p.box(cx + 0.28, 1.5, face + 0.03, 0.16, 0.16, 0.01, ACCENT);
    p.box(cx + 0.28, 1.54, face + 0.038, 0.04, 0.08, 0.006, BLACK);
    p.chunk(cx + 0.28, 1.5, face + 0.04, 0.025, BLACK);

    // Chipped paint and rust at the foot.
    p.box(cx - 0.45, 0.09, face + 0.03, 0.18, 0.08, 0.006, RUST);
    p.box(cx + 0.47, 0.12, face + 0.03, 0.1, 0.05, 0.006, RUST);

    map.createFitting("fittings-cabinet", F, p.elements, [
      { minX: WEST, maxX: WEST + w, minZ: NORTH, maxZ: NORTH + d, top: h },
    ]);
  }

  // ============================================ cabinets (east wall, south)
  // Two tall steel cabinets side by side against the Warehouse wall, just
  // beside the Warehouse opening, north of the pipe rack's corner, fronts to the west. One is a double-door
  // cabinet (a seam, handles, hinges, a louvred vent and a warning label),
  // the other a locker with three narrow doors and a number plate. The
  // Warehouse's opening (z 18.5 to 20.5) is left clear.
  {
    const p = new Pieces();
    const wall = 18.0;
    const depth = 0.7;
    const front = wall - depth;
    const cx = wall - depth / 2;
    const zA = 20.5;
    const widthA = 1.0;
    const zB = zA + widthA;
    const widthB = 1.0;
    const heightA = 1.85;
    const heightB = 1.75;

    // Cabinet A: two doors with a seam between them.
    const czA = zA + widthA / 2;

    p.box(cx, 0.06, czA, depth, heightA - 0.06, widthA, STEEL);
    p.box(cx, 0, czA, depth + 0.03, 0.08, widthA + 0.03, CHARCOAL);
    p.box(cx, heightA, czA, depth + 0.05, 0.05, widthA + 0.05, CHARCOAL);

    for (const side of [-1, 1]) {
      p.box(
        front - 0.008,
        0.14,
        czA + side * 0.24,
        0.02,
        heightA - 0.2,
        0.46,
        STEEL_LIGHT,
      );
      p.box(
        front - 0.02,
        0.2,
        czA + side * 0.24,
        0.008,
        heightA - 0.32,
        0.38,
        STEEL,
      );

      for (const y of [0.3, 1.0, 1.65]) {
        p.box(front - 0.02, y, czA + side * 0.47, 0.03, 0.12, 0.04, BLACK);
      }
    }

    p.box(front - 0.012, 0.14, czA, 0.022, heightA - 0.2, 0.02, BLACK);

    for (const side of [-1, 1]) {
      p.box(front - 0.04, 0.85, czA + side * 0.07, 0.03, 0.34, 0.035, ACCENT);
    }

    for (let i = 0; i < 4; i++) {
      p.box(front - 0.03, 1.55 + i * 0.045, czA, 0.01, 0.02, 0.4, BLACK);
    }

    p.box(front - 0.03, 1.15, czA + 0.25, 0.01, 0.16, 0.16, ACCENT);
    p.box(front - 0.038, 1.19, czA + 0.25, 0.006, 0.08, 0.04, BLACK);
    p.box(front - 0.03, 0.12, czA - 0.3, 0.006, 0.07, 0.16, RUST);

    // Cabinet B: a locker, three narrow doors each with a vent slot, a pull
    // and a number plate.
    const czB = zB + widthB / 2;

    p.box(cx, 0.06, czB, depth, heightB - 0.06, widthB, 0x4a586b);
    p.box(cx, 0, czB, depth + 0.03, 0.08, widthB + 0.03, CHARCOAL);
    p.box(cx, heightB, czB, depth + 0.05, 0.05, widthB + 0.05, CHARCOAL);

    for (let i = 0; i < 3; i++) {
      const dz = czB + (i - 1) * 0.32;

      p.box(front - 0.008, 0.14, dz, 0.02, heightB - 0.2, 0.3, 0x5a6a7f);
      p.box(front - 0.03, heightB - 0.5, dz, 0.01, 0.025, 0.18, BLACK);
      p.box(front - 0.03, heightB - 0.56, dz, 0.01, 0.025, 0.18, BLACK);
      p.box(front - 0.035, 0.9, dz + 0.1, 0.03, 0.14, 0.03, STEEL_BARE);
      p.box(front - 0.03, heightB - 0.3, dz, 0.01, 0.08, 0.1, 0xc9c6b4);
    }

    // A tag and a bit of wear on the locker.
    p.box(front - 0.03, 0.18, czB + 0.3, 0.006, 0.12, 0.1, RUST);

    map.createFitting("fittings-cabinets-east", F, p.elements, [
      { minX: front, maxX: wall, minZ: zA, maxZ: zA + widthA, top: heightA },
      { minX: front, maxX: wall, minZ: zB, maxZ: zB + widthB, top: heightB },
    ]);
  }

  // ===================================================== parts rack (west)
  {
    const p = new Pieces();
    const x0 = WEST;
    const x1 = WEST + 0.6;
    const z0 = NORTH + 0.7;
    const z1 = z0 + 2.7;
    const cx = (x0 + x1) / 2;
    const levels = [0.14, 0.62, 1.1, 1.58];
    const top = 1.96;

    // Heavy uprights with foot plates, a top rail and shelves with a lip.
    for (const px of [x0 + 0.05, x1 - 0.05]) {
      for (const pz of [z0 + 0.05, (z0 + z1) / 2, z1 - 0.05]) {
        p.box(px, 0, pz, 0.07, top, 0.07, CHARCOAL);
        p.box(px, 0, pz, 0.14, 0.02, 0.14, CHARCOAL);
      }
    }

    p.box(cx, top - 0.04, (z0 + z1) / 2, 0.64, 0.05, z1 - z0 + 0.04, CHARCOAL);

    for (const y of levels) {
      p.box(cx, y, (z0 + z1) / 2, 0.58, 0.04, z1 - z0 - 0.06, STEEL);
      p.box(
        x1 - 0.03,
        y + 0.04,
        (z0 + z1) / 2,
        0.03,
        0.05,
        z1 - z0 - 0.06,
        CHARCOAL,
      );
      // Yellow end caps on the front of each shelf.
      p.box(x1 - 0.01, y, z0 + 0.03, 0.03, 0.05, 0.08, ACCENT);
      p.box(x1 - 0.01, y, z1 - 0.03, 0.03, 0.05, 0.08, ACCENT);
    }

    const sx = cx;
    const base = (level: number): number => levels[level] + 0.04;
    // An open parts tray: a box with a dark mouth and a pale label strip.
    const tray = (
      level: number,
      z: number,
      w: number,
      h: number,
      d: number,
      color: number,
    ): void => {
      p.box(sx, base(level), z + d / 2, w, h, d, color);
      p.box(
        sx,
        base(level) + h - 0.005,
        z + d / 2,
        w - 0.06,
        0.012,
        d - 0.06,
        BLACK,
      );
      p.box(
        x1 - 0.045,
        base(level) + h * 0.35,
        z + d / 2,
        0.01,
        0.045,
        d * 0.6,
        0xaab0b6,
      );
    };
    const zA = z0 + 0.1;

    // Level 0: an oil drum, a big bin, a taped cardboard box.
    p.post(sx, base(0), zA + 0.28, 0.46, 0.38, 0x3c5365);
    p.post(sx, base(0) + 0.2, zA + 0.28, 0.04, 0.39, ACCENT);
    tray(0, zA + 0.7, 0.46, 0.3, 0.6, GREY_BIN);
    p.box(sx, base(0), zA + 1.45, 0.42, 0.34, 0.5, CARDBOARD, 0.04);
    p.box(sx, base(0) + 0.34, zA + 1.45, 0.08, 0.004, 0.5, 0x9a8a68, 0.04);

    // Level 1: parts bins of different sizes and colours, one gap.
    tray(1, zA + 0.0, 0.4, 0.16, 0.34, GREY_BIN);
    tray(1, zA + 0.4, 0.42, 0.2, 0.26, ACCENT);
    tray(1, zA + 0.72, 0.36, 0.12, 0.3, 0x4c5a6b);
    tray(1, zA + 1.5, 0.44, 0.22, 0.4, GREY_BIN);

    // Level 2: a cable drum, two flat boxes, spare pipe fittings; room left.
    p.bar(sx, base(2) + 0.15, zA + 0.2, 0.34, 0.3, 0x2c3138, Math.PI / 2);
    p.bar(sx, base(2) + 0.15, zA + 0.2, 0.36, 0.1, STEEL_BARE, Math.PI / 2);
    p.box(sx, base(2), zA + 0.8, 0.44, 0.14, 0.36, CARDBOARD, 0.03);
    p.box(sx, base(2) + 0.14, zA + 0.8, 0.4, 0.12, 0.32, 0x8a7852, -0.05);

    for (let i = 0; i < 3; i++) {
      p.post(sx - 0.1 + i * 0.1, base(2), zA + 1.5, 0.2, 0.07, STEEL_LIGHT);
      p.post(
        sx - 0.1 + i * 0.1,
        base(2) + 0.2,
        zA + 1.5,
        0.03,
        0.11,
        STEEL_BARE,
      );
    }

    // Level 3: two lidded steel containers and a small box; the rest empty.
    p.box(sx, base(3), zA + 0.1, 0.44, 0.26, 0.5, STEEL_LIGHT);
    p.box(sx, base(3) + 0.26, zA + 0.1, 0.46, 0.04, 0.52, ACCENT);
    p.box(sx, base(3), zA + 0.85, 0.4, 0.2, 0.34, CHARCOAL);
    p.box(sx, base(3) + 0.2, zA + 0.85, 0.42, 0.03, 0.36, STEEL_BARE);
    p.box(sx, base(3), zA + 1.4, 0.3, 0.16, 0.24, CARDBOARD, -0.1);

    map.createFitting("fittings-shelving", F, p.elements, [
      { minX: x0, maxX: x1, minZ: z0, maxZ: z1, top },
    ]);
  }

  // ================================================================ trolley
  {
    const p = new Pieces();
    const cx = WEST + 1.2 + 0.45;
    const cz = NORTH + 0.3;
    const w = 0.9;
    const d = 0.55;

    // A tubular frame: four legs, two trays with lips, a push handle.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        p.box(
          cx + sx * (w / 2 - 0.03),
          0.08,
          cz + sz * (d / 2 - 0.03),
          0.045,
          0.62,
          0.045,
          STEEL_BARE,
        );
      }
    }

    for (const y of [0.17, 0.62]) {
      p.box(cx, y, cz, w, 0.035, d, CHARCOAL);
      p.box(cx, y + 0.035, cz + d / 2 - 0.01, w, 0.04, 0.02, CHARCOAL);
      p.box(cx, y + 0.035, cz - d / 2 + 0.01, w, 0.04, 0.02, CHARCOAL);
      p.box(cx - w / 2 + 0.01, y + 0.035, cz, 0.02, 0.04, d, CHARCOAL);
      p.box(cx + w / 2 - 0.01, y + 0.035, cz, 0.02, 0.04, d, CHARCOAL);
    }

    p.alongX(
      cx - w / 2 + 0.03,
      cx + w / 2 - 0.03,
      0.97,
      cz + d / 2 + 0.1,
      0.035,
      STEEL_BARE,
    );

    for (const sx of [-1, 1]) {
      p.box(
        cx + sx * (w / 2 - 0.03),
        0.62,
        cz + d / 2 - 0.03,
        0.04,
        0.35,
        0.04,
        STEEL_BARE,
      );
      p.alongZ(
        cx + sx * (w / 2 - 0.03),
        0.96,
        cz + d / 2 - 0.03,
        cz + d / 2 + 0.1,
        0.035,
        STEEL_BARE,
      );

      // Wheels: axle along x, one at each leg, resting on the floor.
      for (const sz of [-1, 1]) {
        p.alongX(
          cx + sx * (w / 2 - 0.03) - 0.025,
          cx + sx * (w / 2 - 0.03) + 0.025,
          0.07,
          cz + sz * (d / 2 - 0.03),
          0.14,
          BLACK,
        );
      }
    }

    // Supplies: a toolbox with a yellow handle, a spray can and an oil can.
    p.box(cx - 0.17, 0.655, cz, 0.4, 0.14, 0.26, STEEL);
    p.box(cx - 0.17, 0.795, cz, 0.42, 0.025, 0.28, CHARCOAL);
    p.alongX(cx - 0.3, cx - 0.04, 0.845, cz, 0.025, ACCENT);
    p.post(cx + 0.2, 0.655, cz - 0.08, 0.2, 0.07, 0x7e848c);
    p.post(cx + 0.33, 0.655, cz + 0.04, 0.17, 0.08, ACCENT);
    p.box(cx + 0.1, 0.205, cz, 0.28, 0.18, 0.28, CARDBOARD, 0.08);
    p.post(cx - 0.25, 0.205, cz + 0.03, 0.22, 0.14, 0x3c5365);

    map.createFitting("fittings-trolley", F, p.elements, [
      {
        minX: cx - w / 2,
        maxX: cx + w / 2,
        minZ: cz - d / 2,
        maxZ: cz + d / 2 + 0.08,
        top: 0.72,
      },
    ]);
  }

  // ======================================================= machining station
  // (Replaces the old plain block: same 1.8 x 1.4 footprint, 1.6 m high.)
  {
    const p = new Pieces();
    // (Pushed back against the south wall, out of the passage between the
    // storage end and the workshop end.)
    const x0 = 9.4;
    const x1 = 11.2;
    const z0 = 22.3;
    const z1 = 23.7;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const deck = 0.86;

    // A steel base cabinet with drawers on the north face, a plinth, a heavy
    // top plate and a yellow edge strip.
    p.box(cx, 0, cz, x1 - x0, 0.08, z1 - z0, CHARCOAL);
    p.box(cx, 0.08, cz, x1 - x0 - 0.06, deck - 0.14, z1 - z0 - 0.06, STEEL);
    p.box(cx, deck - 0.06, cz, x1 - x0, 0.06, z1 - z0, CHARCOAL);
    p.box(cx, deck - 0.01, z0 + 0.03, x1 - x0 - 0.02, 0.012, 0.04, ACCENT);

    for (let i = 0; i < 3; i++) {
      const y = 0.14 + i * 0.22;

      p.box(
        cx - 0.25,
        y,
        z0 - 0.005,
        1.0,
        0.19,
        0.02,
        i === 1 ? STEEL_LIGHT : 0x586a80,
      );
      p.alongX(cx - 0.45, cx - 0.05, y + 0.14, z0 - 0.03, 0.025, ACCENT);
    }

    // A cupboard door on the right with a handle.
    p.box(cx + 0.62, 0.14, z0 - 0.005, 0.5, 0.62, 0.02, 0x586a80);
    p.box(cx + 0.45, 0.42, z0 - 0.03, 0.03, 0.2, 0.03, ACCENT);

    // The drill press: a base plate, a tall column, a table with a collar, a
    // head with a motor, a chuck with a bit and a feed handle.
    const px = cx - 0.2;
    const pz = z1 - 0.38;

    p.box(px, deck, pz, 0.5, 0.045, 0.4, CHARCOAL);
    p.post(px, deck + 0.045, pz + 0.12, 0.7, 0.08, STEEL_BARE);
    p.box(px, deck + 0.28, pz, 0.3, 0.035, 0.3, STEEL);
    p.box(px, deck + 0.26, pz + 0.12, 0.13, 0.08, 0.13, CHARCOAL);
    p.box(px, deck + 0.55, pz + 0.04, 0.26, 0.2, 0.3, STEEL);
    p.box(px, deck + 0.72, pz + 0.04, 0.22, 0.04, 0.26, CHARCOAL);
    p.alongX(px - 0.17, px + 0.17, deck + 0.8, pz + 0.04, 0.13, CHARCOAL);
    p.post(px, deck + 0.38, pz - 0.1, 0.17, 0.045, STEEL_BARE);
    p.post(px, deck + 0.3, pz - 0.1, 0.1, 0.02, 0x9aa2ae);

    for (const spoke of [0, 1, 2]) {
      const angle = (spoke * Math.PI * 2) / 3 + 0.3;

      p.bar(
        px + 0.14,
        deck + 0.6 + Math.sin(angle) * 0.07,
        pz - 0.06,
        0.14,
        0.022,
        STEEL_BARE,
        0,
        angle,
      );
    }

    p.chunk(px + 0.2, deck + 0.64, pz - 0.06, 0.04, ACCENT);
    // A work piece clamped on the table.
    p.box(px, deck + 0.315, pz - 0.02, 0.14, 0.06, 0.1, STEEL_LIGHT);

    // A bench grinder at the west end and a tray of parts at the east.
    const gx = cx - 0.72;

    p.box(gx, deck, cz - 0.1, 0.22, 0.05, 0.3, CHARCOAL);
    p.alongX(gx - 0.1, gx + 0.1, deck + 0.14, cz - 0.1, 0.13, STEEL);
    p.alongX(gx - 0.17, gx - 0.12, deck + 0.14, cz - 0.1, 0.2, 0x9a9488);
    p.alongX(gx + 0.12, gx + 0.17, deck + 0.14, cz - 0.1, 0.2, 0x9a9488);
    p.box(cx + 0.65, deck, cz + 0.1, 0.4, 0.06, 0.3, GREY_BIN);
    p.chunk(cx + 0.58, deck + 0.04, cz + 0.08, 0.05, STEEL_BARE);
    p.chunk(cx + 0.7, deck + 0.04, cz + 0.12, 0.045, RUST, 2);
    // A bit of oil on the plate.
    p.box(cx + 0.2, deck, cz - 0.28, 0.2, 0.01, 0.12, OIL, 0.5);

    map.createFitting("fittings-machining", F, p.elements, [
      { minX: x0, maxX: x1, minZ: z0, maxZ: z1, top: 1.6 },
    ]);
  }

  // ================================================================== press
  // (Replaces the old plain block: same 2 x 2 footprint, 1.9 m high.)
  {
    const p = new Pieces();
    const x0 = 13.0;
    const x1 = 15.0;
    const z0 = 20.2;
    const z1 = 22.2;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;

    // A four-post hydraulic press: a low plinth and a bolster plate, four
    // slim ground posts carrying a crown with the cylinder on top, a sliding
    // platen on a ram, and a separate power unit at the back.
    p.box(cx, 0, cz, x1 - x0, 0.1, z1 - z0, CHARCOAL);
    p.box(cx, 0.1, cz, 1.3, 0.5, 1.1, STEEL);
    p.box(cx, 0.6, cz, 1.46, 0.08, 1.2, CHARCOAL);
    p.box(cx, 0.68, cz, 0.9, 0.03, 0.7, STEEL_BARE);
    // A billet on the plate, under the die.
    p.box(cx + 0.1, 0.71, cz - 0.05, 0.4, 0.07, 0.3, STEEL_LIGHT);

    // The four posts, with a collar at each foot and a sleeve in the platen.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const px = cx + sx * 0.6;
        const pz = cz + sz * 0.42;

        p.box(px, 0.68, pz, 0.2, 0.08, 0.2, CHARCOAL);
        p.post(px, 0.76, pz, 0.74, 0.1, STEEL_BARE);
        p.box(px, 1.0, pz, 0.18, 0.16, 0.18, STEEL);
      }
    }

    // The sliding platen with its die, hanging from the ram.
    p.box(cx, 0.98, cz, 1.36, 0.1, 1.0, STEEL);
    p.box(cx, 0.88, cz - 0.05, 0.5, 0.1, 0.34, CHARCOAL);
    p.post(cx, 1.08, cz, 0.36, 0.16, STEEL_BARE);

    // The crown: a thick beam across the posts, a top plate, and the
    // hydraulic cylinder standing on it with a cap.
    p.box(cx, 1.36, cz, 1.52, 0.22, 1.12, STEEL);
    p.box(cx, 1.58, cz, 1.6, 0.05, 1.2, CHARCOAL);
    p.post(cx, 1.63, cz, 0.24, 0.44, STEEL_LIGHT);
    p.box(cx, 1.87, cz, 0.5, 0.03, 0.5, CHARCOAL);
    // A faded plate and stripe on the crown's front.
    p.box(cx, 1.42, cz - 0.565, 0.5, 0.09, 0.01, 0x9a8836);
    p.box(cx - 0.55, 1.38, cz - 0.565, 0.3, 0.14, 0.01, ACCENT);

    // The power unit at the back: an oil tank, a motor, a gauge and hoses up
    // to the cylinder.
    p.box(cx + 0.28, 0.1, z1 - 0.3, 0.9, 0.5, 0.4, STEEL);
    p.box(cx + 0.28, 0.6, z1 - 0.3, 0.94, 0.04, 0.44, CHARCOAL);
    p.alongX(cx - 0.02, cx + 0.5, 0.78, z1 - 0.3, 0.3, CHARCOAL);
    p.box(cx + 0.56, 0.64, z1 - 0.3, 0.1, 0.06, 0.1, BLACK);
    p.chunk(cx - 0.12, 0.64, z1 - 0.42, 0.07, ACCENT);
    p.post(cx + 0.7, 0.64, z1 - 0.18, 0.2, 0.1, STEEL_BARE);
    p.post(cx + 0.25, 0.64, z1 - 0.46, 1.06, 0.05, OIL);
    p.alongZ(cx + 0.25, 1.7, z1 - 0.46, cz, 0.05, OIL);

    // A control stand at the front-left with a yellow and a red switch.
    p.post(cx - 0.75, 0.1, z0 + 0.16, 0.8, 0.06, STEEL_BARE);
    p.box(cx - 0.75, 0.9, z0 + 0.16, 0.3, 0.28, 0.16, CHARCOAL);
    p.chunk(cx - 0.81, 1.1, z0 + 0.06, 0.05, ACCENT);
    p.chunk(cx - 0.69, 1.1, z0 + 0.06, 0.05, 0x7a2a22);

    // A guard rail across the open front.
    for (const gx of [cx - 0.58, cx + 0.58]) {
      p.post(gx, 0.1, z0 + 0.06, 0.8, 0.04, ACCENT);
    }

    p.alongX(cx - 0.58, cx + 0.58, 0.88, z0 + 0.06, 0.04, ACCENT);
    p.alongX(cx - 0.58, cx + 0.58, 0.55, z0 + 0.06, 0.03, ACCENT);

    map.createFitting("fittings-press", F, p.elements, [
      { minX: x0, maxX: x1, minZ: z0, maxZ: z1, top: 1.9 },
    ]);
  }

  // ================================================== materials (SW corner)
  {
    const p = new Pieces();
    const random = rng(4417);
    const x0 = WEST;
    const z1 = SOUTH;

    for (let layer = 0; layer < 5; layer++) {
      for (let i = 0; i < 4; i++) {
        const len = 1.5 - random() * 0.12 - layer * 0.02;
        const shift = (random() - 0.5) * 0.08;

        p.box(
          x0 + len / 2 + shift + 0.02,
          layer * 0.075,
          z1 - 0.1 - i * 0.2,
          len,
          0.07,
          0.19,
          i % 2 === 0 ? TIMBER : 0x6d5236,
          (random() - 0.5) * 0.02,
        );
      }
    }

    p.box(x0 + 0.5, 0.375, z1 - 0.4, 0.2, 0.06, 0.6, TIMBER_DARK, 0.08);
    p.box(x0 + 1.0, 0.375, z1 - 0.45, 0.2, 0.06, 0.6, TIMBER, -0.05);

    map.createFitting("fittings-timber", F, p.elements, [
      { minX: x0, maxX: x0 + 1.55, minZ: z1 - 0.8, maxZ: z1, top: 0.42 },
    ]);

    const bags = new Pieces();
    const bx = x0 + 2.05;

    bags.bag(bx, 0, z1 - 0.3, 0.05, 0xb8b09a);
    bags.bag(bx + 0.02, 0.2, z1 - 0.3, -0.06, 0xa8a18d);
    bags.bag(bx + 0.05, 0, z1 - 0.88, 0.5, 0xbdb5a0);

    map.createFitting("fittings-bags", F, bags.elements, [
      { minX: bx - 0.42, maxX: bx + 0.45, minZ: z1 - 0.58, maxZ: z1, top: 0.4 },
      {
        minX: bx - 0.33,
        maxX: bx + 0.42,
        minZ: z1 - 1.17,
        maxZ: z1 - 0.62,
        top: 0.2,
      },
    ]);
  }

  // ===================================================== pipe rack (S wall)
  {
    const p = new Pieces();
    const x0 = 15.4;
    const x1 = 17.8;
    const cx = (x0 + x1) / 2;
    const z1 = SOUTH;
    const z0 = z1 - 0.9;
    const cz = (z0 + z1) / 2;

    // Two steel frames (a base rail, uprights and cross-arms), three layers.
    for (const fx of [x0 + 0.15, x1 - 0.15]) {
      p.box(fx, 0, cz, 0.1, 0.07, 0.86, CHARCOAL);
      p.post(fx, 0.07, z0 + 0.06, 0.62, 0.06, CHARCOAL);
      p.post(fx, 0.07, z1 - 0.06, 0.62, 0.06, CHARCOAL);
      p.box(fx, 0.34, cz, 0.08, 0.04, 0.86, CHARCOAL);
      p.box(fx, 0.66, z0 + 0.06, 0.14, 0.03, 0.12, ACCENT);
      p.box(fx, 0.66, z1 - 0.06, 0.14, 0.03, 0.12, ACCENT);
    }

    const zA = z0 + 0.15;
    const zB = z0 + 0.42;
    const zC = z0 + 0.69;

    p.bar(cx + 0.05, 0.07 + 0.075, zA, 2.2, 0.15, 0x6c7480);
    p.bar(cx - 0.05, 0.07 + 0.065, zB, 2.1, 0.13, RUST);
    p.bar(cx + 0.03, 0.07 + 0.085, zC, 2.25, 0.17, 0x56657a);
    p.bar(cx - 0.08, 0.38 + 0.07, zA + 0.13, 1.9, 0.14, 0x7d8794);
    p.bar(cx + 0.1, 0.38 + 0.075, zB + 0.13, 2.15, 0.15, 0x6c7480);
    p.bar(cx, 0.52 + 0.1, (zA + zC) / 2, 2.3, 0.04, STEEL_BARE);
    p.bar(cx - 0.1, 0.52 + 0.1, (zA + zC) / 2 + 0.12, 2.0, 0.04, 0x8a9099);

    map.createFitting("fittings-pipe-rack", F, p.elements, [
      { minX: x0, maxX: x1, minZ: z0, maxZ: z1, top: 0.7 },
    ]);
  }

  furnishWorkshopPipes(map, F);

  // ================================================================ lights
  // A task light over the bench, and a pendant over the machines. Short
  // range and modest, so the work areas read without lighting the arena.
  // The bench's is a cone out of its hood onto the worktop and the board's
  // foot (not a bare point light washing the wall above), so the tools and
  // the work read while the rest of the room stays dark.
  map.addLight({
    id: "workshop-light-bench",
    x: benchCx - 0.3,
    // (At the hood's mouth: its glowing glass sits in the lens drawn there.)
    y: F + 2.3,
    z: NORTH + 0.62,
    // Warm, like the rest of the site's work lights (not a cold white).
    color: 0xffd9b0,
    intensity: 3.2,
    distance: 5,
    target: { x: benchCx, y: F + 0.9, z: NORTH + 0.42 },
    // (Wide enough to reach both ends of the bench and the board's corners.)
    angle: 1.15,
  });
  map.addLight({
    id: "workshop-light-machines",
    x: 11.4,
    y: F + 3.15,
    z: 20.9,
    color: 0xcfdcf2,
    intensity: 1.8,
    distance: 6.5,
  });

  // The pendant lamp that goes with it (chain, a conical shade, a lens).
  {
    const p = new Pieces();

    p.post(11.4, 3.3, 20.9, 3.2, 0.025, CHARCOAL);
    p.post(11.4, 3.02, 20.9, 0.3, 0.46, CHARCOAL);
    p.post(11.4, 2.96, 20.9, 0.06, 0.34, 0xdfe6ea);
    map.createFitting("fittings-pendant", F, p.elements, []);
  }

  // ----------------------------------------------------- floor wear marks
  const stain = (
    id: string,
    x: number,
    z: number,
    w: number,
    d: number,
    rot: number,
    alpha: number,
  ): void =>
    map.addDecal({
      id,
      kind: "stain",
      x,
      z,
      y: F,
      width: w,
      depth: d,
      rotation: rot,
      color: 0x060607,
      alpha,
    });

  stain("workshop-oil-machine", 10.3, 22.7, 3.2, 2.0, 0.4, 0.4);
  stain("workshop-oil-press", 14.1, 21.5, 3.4, 2.9, 1.1, 0.34);
  stain("workshop-oil-drip", 11.2, 19.0, 1.0, 0.7, 0.3, 0.3);
  stain("workshop-oil-bench", 14.6, 17.6, 1.5, 0.9, 2.2, 0.22);
  stain("workshop-oil-vise", 13.9, 16.9, 0.8, 0.5, 0.5, 0.26);
  map.addDecal({
    id: "workshop-dust-shelving",
    kind: "dust",
    x: 7.9,
    z: 17.4,
    y: F,
    width: 2.6,
    depth: 3.6,
    rotation: 0.2,
    color: 0x9a9d9f,
    alpha: 0.26,
  });
  map.addDecal({
    id: "workshop-scratches-bench",
    kind: "wear",
    x: 15.3,
    z: 17.1,
    y: F,
    width: 3.8,
    depth: 0.6,
    rotation: 0.04,
    color: 0x8a8d92,
    alpha: 0.24,
  });

  const edge = (id: string, x: number, z: number, w: number, d: number): void =>
    map.addDecal({
      id,
      kind: "wear",
      x,
      z,
      y: F,
      width: w,
      depth: d,
      rotation: 0,
      color: 0xb89a2e,
      alpha: 0.5,
    });

  // The press's work area, and a line marking the bench's work zone.
  edge("workshop-mark-press-n", 14.0, 19.85, 2.8, 0.2);
  edge("workshop-mark-press-w", 12.65, 21.2, 0.2, 2.5);
  edge("workshop-mark-press-e", 15.35, 21.2, 0.2, 2.5);
  edge("workshop-mark-bench", benchCx, 17.4, 3.6, 0.16);
}
