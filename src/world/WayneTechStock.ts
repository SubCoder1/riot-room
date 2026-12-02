import { Pieces } from "./FittingPieces";
import type { MapBuilder } from "./MapParts";
import { FAR_STORE } from "./RuinsChamber";

/**
 * The stolen WayneTech equipment kept in the Ruins' storage bay (the Storage
 * Room), besides the searchable containers (see ContainerSlots): a few
 * pieces put down where there was room and left. A power regulation unit and
 * a stack of loose circuit boards at the two ends of the rack's middle deck, a power
 * conditioning cabinet by the bay's way in with a cable reel and a spares
 * tin beside it. Dark gunmetal, worn, a small pale identification plate on
 * each: salvage stored for a while, not a display.
 */

const GUNMETAL = 0x2a2f35;
const GUNMETAL_WORN = 0x3c424a;
const FIN = 0x1e2226;
const PLATE = 0x8f949a;
const STRIPE = 0x2b3a4c;
const PCB = 0x1f3d2a;
const PCB_EDGE = 0x5e6b4a;
const CHIP = 0x121416;
const COPPER = 0x7a5a36;
const BLACK = 0x111315;

export function furnishWayneTechStock(map: MapBuilder): void {
  const p = new Pieces();
  const { back, levels, rack } = FAR_STORE;
  const zMid = back - rack.depth / 2;

  // (The rack is the Venom equipment rack now: its top decks carry the
  // tanks and the tube, so these went to the middle deck's two ends.)
  // ---- A power regulation unit at the east end of the middle deck (its
  // west half is the component's place): a finned case, terminals, a plate.
  {
    const x = rack.b - 0.25;
    const z = zMid + 0.02;
    const ry = -0.08;
    const top = levels[1];

    p.box(x, top, z, 0.34, 0.16, 0.28, GUNMETAL, ry);
    for (let k = 0; k < 6; k++) {
      p.box(x - 0.125 + k * 0.05, top + 0.16, z, 0.012, 0.035, 0.24, FIN, ry);
    }
    p.box(x + 0.06, top + 0.05, z - 0.145, 0.12, 0.05, 0.006, PLATE, ry);
    p.box(x + 0.06, top + 0.085, z - 0.147, 0.12, 0.012, 0.006, STRIPE, ry);
    for (const dx of [-0.09, -0.04]) {
      p.post(x + dx, top + 0.06, z - 0.15, 0.04, 0.025, COPPER);
    }
  }

  // ---- Loose circuit boards at the west end of the middle deck, beside
  // the Venom tube: three boards in a slipping stack, chips and a connector
  // strip on each.
  {
    const x = rack.a + 0.22;
    const z = zMid + 0.03;
    const top = levels[1];

    [0.18, -0.12, 0.42].forEach((ry, k) => {
      const y = top + k * 0.014;
      const dx = k * 0.02;

      p.box(x + dx, y, z, 0.26, 0.012, 0.18, PCB, ry);
      p.box(x + dx - 0.08, y + 0.012, z + 0.02, 0.05, 0.008, 0.05, CHIP, ry);
      p.box(x + dx + 0.04, y + 0.012, z - 0.03, 0.07, 0.006, 0.04, CHIP, ry);
      p.box(x + dx, y + 0.012, z + 0.075, 0.2, 0.01, 0.015, PCB_EDGE, ry);
    });
  }

  // ---- A power conditioning cabinet just inside the bay's west side, out
  // of the way in: a tall case on a plinth with vents, a dead meter and a
  // plate; a cable reel and a spares tin by it.
  {
    const x = 21.32;
    const z = 6.42;

    p.box(x, 0, z, 0.44, 0.06, 0.5, FIN);
    p.box(x, 0.06, z, 0.42, 0.86, 0.48, GUNMETAL);
    p.box(x, 0.92, z, 0.44, 0.03, 0.5, GUNMETAL_WORN);
    for (let k = 0; k < 4; k++) {
      p.box(x + 0.212, 0.22 + k * 0.05, z, 0.006, 0.018, 0.3, FIN);
    }
    p.box(x + 0.212, 0.66, z - 0.08, 0.006, 0.12, 0.16, BLACK);
    p.box(x + 0.214, 0.52, z + 0.12, 0.006, 0.05, 0.14, PLATE);
    p.box(x + 0.216, 0.555, z + 0.12, 0.006, 0.012, 0.14, STRIPE);
    // Scuffs at the foot, where it was dragged in.
    p.box(x + 0.2, 0.08, z - 0.1, 0.012, 0.03, 0.18, GUNMETAL_WORN);

    // The reel on its side, the tin beside it.
    p.bar(x + 0.5, 0.17, z + 0.02, 0.18, 0.34, 0x3a2e24, 0, 0, 0);
    p.bar(x + 0.5, 0.17, z + 0.02, 0.2, 0.2, 0x1a1c20, 0, 0, 0);
    p.post(x + 0.42, 0, z - 0.3, 0.12, 0.16, 0x4a4e52);
  }

  map.createFitting("fittings-ruins-store-waynetech", 0, p.elements, [
    {
      minX: 21.08,
      maxX: 21.56,
      minZ: 6.15,
      maxZ: 6.69,
      top: 0.95,
      exact: true,
    },
  ]);
}
