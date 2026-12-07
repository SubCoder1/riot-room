import { Pieces } from "./FittingPieces";
import type { MapBuilder } from "./MapParts";

/**
 * The stolen WayneTech equipment kept in the Storage room, besides the
 * searchable containers (see ContainerSlots): a few pieces put down where
 * there was room and left. A power regulation unit on the big crate's lid, a
 * stack of loose circuit boards on the island's north shelving, and a power
 * conditioning cabinet against the end of the hall's first shelving run with
 * a cable reel and a spares tin by it. Dark graphite, worn and dusty, a small
 * identification plate with a dull gold edge: salvage stored for a while, not
 * a display.
 */

const GRAPHITE = 0x202327;
const GRAPHITE_WORN = 0x373b40;
const FIN = 0x141619;
const PLATE = 0x86847a;
/** Dull brass, well short of the bright access yellow (see AccessPaint). */
const GOLD = 0x7a652f;
const DUST = 0x4d473d;
const PCB = 0x1f3d2a;
const PCB_EDGE = 0x5e6b4a;
const CHIP = 0x121416;
const COPPER = 0x7a5a36;
const BLACK = 0x0f1012;

export function furnishWayneTechStock(map: MapBuilder, floorY: number): void {
  const p = new Pieces();

  // ---- A power regulation unit on the big crate's lid, beside the carton:
  // a finned case, terminals, a plate.
  {
    const x = -5.665;
    const z = 23.17;
    const ry = -0.08;
    const top = 1.15;

    p.box(x, top, z, 0.34, 0.16, 0.28, GRAPHITE, ry);
    for (let k = 0; k < 6; k++) {
      p.box(x - 0.125 + k * 0.05, top + 0.16, z, 0.012, 0.035, 0.24, FIN, ry);
    }
    p.box(x + 0.06, top + 0.05, z - 0.145, 0.12, 0.05, 0.006, PLATE, ry);
    p.box(x + 0.06, top + 0.085, z - 0.147, 0.12, 0.012, 0.006, GOLD, ry);
    for (const dx of [-0.09, -0.04]) {
      p.post(x + dx, top + 0.06, z - 0.15, 0.04, 0.025, COPPER);
    }
  }

  // ---- Loose circuit boards on the island's north unit, third deck, its
  // bare east end: three boards in a slipping stack, chips and a connector
  // strip on each.
  {
    const x = -4.64;
    const z = 18.38;
    const top = 1.18;

    [0.18, -0.12, 0.42].forEach((ry, k) => {
      const y = top + k * 0.014;
      const dx = k * 0.02;

      p.box(x + dx, y, z, 0.26, 0.012, 0.18, PCB, ry);
      p.box(x + dx - 0.08, y + 0.012, z + 0.02, 0.05, 0.008, 0.05, CHIP, ry);
      p.box(x + dx + 0.04, y + 0.012, z - 0.03, 0.07, 0.006, 0.04, CHIP, ry);
      p.box(x + dx, y + 0.012, z + 0.075, 0.2, 0.01, 0.015, PCB_EDGE, ry);
    });
  }

  // ---- A power conditioning cabinet against the end of the hall's first
  // shelving run, its front west into the storage end: a tall case on a
  // plinth with vents, a dead meter and a plate; a cable reel and a spares
  // tin by it.
  const x = -2.342;
  const z = 17.45;

  {
    p.box(x, 0, z, 0.44, 0.06, 0.5, FIN);
    p.box(x, 0.06, z, 0.42, 0.86, 0.48, GRAPHITE);
    p.box(x, 0.92, z, 0.44, 0.03, 0.5, GRAPHITE_WORN);
    // Dust settled on the top, thicker toward the back.
    p.box(x + 0.05, 0.95, z + 0.04, 0.26, 0.003, 0.34, DUST, 0.1);
    for (let k = 0; k < 4; k++) {
      p.box(x - 0.212, 0.22 + k * 0.05, z, 0.006, 0.018, 0.3, FIN);
    }
    p.box(x - 0.212, 0.66, z + 0.08, 0.006, 0.12, 0.16, BLACK);
    p.box(x - 0.214, 0.52, z - 0.12, 0.006, 0.05, 0.14, PLATE);
    p.box(x - 0.216, 0.555, z - 0.12, 0.006, 0.012, 0.14, GOLD);
    // A dull gold line round the top of the front.
    p.box(x - 0.213, 0.86, z, 0.006, 0.014, 0.44, GOLD);
    // Scuffs at the foot, where it was dragged in.
    p.box(x - 0.2, 0.08, z + 0.1, 0.012, 0.03, 0.18, GRAPHITE_WORN);

    // The reel on its side, the tin beside it.
    p.bar(x, 0.18, z + 0.5, 0.34, 0.36, 0x3a2e24);
    p.bar(x, 0.18, z + 0.5, 0.2, 0.2, 0x1a1c20);
    p.post(x + 0.06, 0, z - 0.34, 0.12, 0.16, 0x4a4e52);
  }

  map.createFitting("fittings-storage-waynetech", floorY, p.elements, [
    {
      minX: x - 0.22,
      maxX: x + 0.22,
      minZ: z - 0.25,
      maxZ: z + 0.25,
      top: 0.95,
      exact: true,
    },
  ]);
}
