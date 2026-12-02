import { Pieces } from "./FittingPieces";
import type { MapBuilder } from "./MapParts";

/**
 * The steel table just inside the Ruins' collapsed entrance (south of the way
 * in, out of the rack lanes), where the old target component used to lie, and
 * the extraction point the Venom components are carried to, back in the
 * north-west spawn yard. (The components themselves are hidden in containers:
 * see mission/MatchContainers.)
 */

/** Where the player must bring the components (the spawn yard's open floor). */
export const EXTRACTION_POINT = {
  x: -26,
  y: 0,
  z: -19.4,
  radius: 2.2,
} as const;

const STEEL = 0x4f5f74;
const STEEL_DARK = 0x353b46;
const STEEL_BARE = 0x8791a0;

/** The steel table inside the entrance. */
export function furnishVaultCase(map: MapBuilder, floorY: number): void {
  const x = 27.4;
  const z = -11.4;
  const p = new Pieces();

  // A plain steel work table: a top, four legs and a low shelf.
  p.box(x, 0.8, z, 0.9, 0.04, 0.7, STEEL);
  p.box(x, 0.77, z, 0.84, 0.03, 0.64, STEEL_DARK);

  for (const dx of [-0.4, 0.4]) {
    for (const dz of [-0.3, 0.3]) {
      p.box(x + dx, 0, z + dz, 0.05, 0.8, 0.05, STEEL_DARK);
    }
  }

  p.box(x, 0.25, z, 0.82, 0.025, 0.62, STEEL_BARE);

  map.createFitting("fittings-vault-case-table", floorY, p.elements, [
    {
      minX: x - 0.45,
      maxX: x + 0.45,
      minZ: z - 0.35,
      maxZ: z + 0.35,
      top: 0.84,
    },
  ]);
}
