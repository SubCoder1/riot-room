import { describe, expect, it } from "vitest";

import {
  ArenaCollision,
  PLAYER_RADIUS,
  STEP_UP,
} from "../../src/world/ArenaCollision";
import {
  allSolids,
  ROOF_HIGH,
  UPPER_FLOOR_Y,
  type BoxSolid,
} from "../../src/world/ArenaLayout";
import {
  ALL_CONTAINER_SLOTS,
  CONTAINER_SLOTS,
  CONTAINERS_PER_MATCH,
  slotBox,
  type ContainerSlot,
} from "../../src/world/ContainerSlots";
import { halfExtents } from "../../src/world/MapParts";
import { CHAMBER_FLOOR } from "../../src/world/RuinsChamber";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";

/** How far from a container's side it can be searched (Game's SEARCH_REACH). */
const REACH = 1.1;
const EYE = 1.7;

/** Every drawn piece of every fitting, in world terms, as a box. */
const pieces = ARENA_LAYOUT.piles.flatMap((pile) =>
  pile.elements.map((e) => {
    const [hx, hy, hz] = halfExtents(e);
    const x = pile.x + e.x;
    const y = pile.baseY + e.y;
    const z = pile.z + e.z;

    return {
      id: pile.id,
      minX: x - hx,
      maxX: x + hx,
      minY: y - hy,
      maxY: y + hy,
      minZ: z - hz,
      maxZ: z + hz,
    };
  }),
);

/** Every solid box of the map (collision), in world terms. */
const solids = allSolids(ARENA_LAYOUT)
  .filter((s): s is BoxSolid => s.kind === "box")
  .map((s) => ({
    id: s.id,
    minX: s.minX,
    maxX: s.maxX,
    minZ: s.minZ,
    maxZ: s.maxZ,
    bottom: s.bottom ?? 0,
    top: s.height,
  }));

function solidOf(slot: ContainerSlot): BoxSolid {
  const b = slotBox(slot);

  return {
    kind: "box",
    id: `container-${slot.id}`,
    role: "prop",
    minX: b.minX,
    maxX: b.maxX,
    minZ: b.minZ,
    maxZ: b.maxZ,
    bottom: b.bottom,
    height: b.top,
  };
}

/** The map's collision with these containers in it. */
function worldWith(slots: readonly ContainerSlot[]): ArenaCollision {
  const world = new ArenaCollision(ARENA_LAYOUT);

  for (const slot of slots) {
    if (slot.solid) world.addMovable(solidOf(slot));
  }

  return world;
}

/** The floor of each site (where its players stand) and the region to walk. */
const SITES = {
  // The Storage room, on the upper floor: its storage end and the nearest end
  // of the hall's shelving.
  storage: {
    floor: UPPER_FLOOR_Y,
    region: { minX: -9, maxX: -0.8, minZ: 15.3, maxZ: 23.7 },
  },
  // The Ruins chamber, whose floor is sunk below the ground's.
  ruins: {
    floor: CHAMBER_FLOOR,
    region: { minX: 18.3, maxX: 37.4, minZ: -7.2, maxZ: 5.7 },
  },
  rooftop: {
    floor: ROOF_HIGH,
    region: { minX: -9, maxX: 32, minZ: 12, maxZ: 24 },
  },
} as const;

/**
 * The cells a body can walk to from `start` (4-way, 0.2 m apart) within the
 * box `area`, on floors within a step of `floor`.
 */
function walkable(
  world: ArenaCollision,
  floor: number,
  area: { minX: number; maxX: number; minZ: number; maxZ: number },
  start: [number, number],
): Set<string> {
  const step = 0.2;
  const key = (i: number, j: number): string => `${i},${j}`;
  const feet = new Map<string, number | null>();
  const feetAt = (i: number, j: number): number | null => {
    const k = key(i, j);

    if (!feet.has(k)) {
      const x = area.minX + i * step;
      const z = area.minZ + j * step;
      const y = world.floorBelow(x, z, floor + STEP_UP + 0.05).y;
      const ok =
        Math.abs(y - floor) <= STEP_UP + 0.05 &&
        !world.isBlocked(x, z, y, PLAYER_RADIUS);

      feet.set(k, ok ? y : null);
    }

    return feet.get(k) ?? null;
  };
  const ni = Math.round((area.maxX - area.minX) / step);
  const nj = Math.round((area.maxZ - area.minZ) / step);
  const si = Math.round((start[0] - area.minX) / step);
  const sj = Math.round((start[1] - area.minZ) / step);
  const seen = new Set<string>();
  const queue: Array<[number, number]> = [];

  if (feetAt(si, sj) !== null) {
    seen.add(key(si, sj));
    queue.push([si, sj]);
  }

  while (queue.length) {
    const [i, j] = queue.pop()!;
    const here = feetAt(i, j)!;

    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const a = i + di;
      const b = j + dj;

      if (a < 0 || b < 0 || a > ni || b > nj || seen.has(key(a, b))) continue;

      const there = feetAt(a, b);

      if (there === null || Math.abs(there - here) > STEP_UP) continue;

      seen.add(key(a, b));
      queue.push([a, b]);
    }
  }

  return seen;
}

/** Whether the straight line a-b passes through the box (slab test). */
function crosses(
  a: [number, number, number],
  b: [number, number, number],
  s: (typeof solids)[number],
): boolean {
  let t0 = 0;
  let t1 = 1;
  const lo = [s.minX, s.bottom, s.minZ];
  const hi = [s.maxX, s.top, s.maxZ];

  for (let i = 0; i < 3; i++) {
    const d = b[i] - a[i];

    if (Math.abs(d) < 1e-9) {
      if (a[i] < lo[i] || a[i] > hi[i]) return false;
      continue;
    }

    const u = (lo[i] - a[i]) / d;
    const v = (hi[i] - a[i]) / d;

    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }

  return t0 <= t1;
}

/**
 * The walking start of each site: just inside the Storage room's north door,
 * the chamber's floor at the foot of the steps down from its doorway, the
 * south ladder's top.
 */
const START: Record<keyof typeof SITES, [number, number]> = {
  storage: [-7.2, 15.9],
  ruins: [23.7, -8.6],
  rooftop: [8.5, 16.0],
};
/** The region flood-filled for each site (each room whole, the roof whole). */
const FILL: Record<
  keyof typeof SITES,
  { minX: number; maxX: number; minZ: number; maxZ: number }
> = {
  storage: { minX: -9, maxX: 17.9, minZ: 15.35, maxZ: 23.65 },
  ruins: { minX: 18.2, maxX: 37.6, minZ: -11.8, maxZ: 11.8 },
  rooftop: { minX: -9.6, maxX: 32, minZ: 11.6, maxZ: 23.9 },
};

describe("The mission containers' places", () => {
  it("has enough at each site for a match, every id once", () => {
    for (const site of ["storage", "ruins", "rooftop"] as const) {
      expect(CONTAINER_SLOTS[site].length).toBeGreaterThanOrEqual(
        CONTAINERS_PER_MATCH[site],
      );
      expect(CONTAINER_SLOTS[site].every((s) => s.site === site)).toBe(true);
    }

    // Two boxes in the Storage room, four in the Ruins chamber, the roof one
    // shipping crate.
    expect(CONTAINERS_PER_MATCH.storage).toBe(2);
    expect(CONTAINERS_PER_MATCH.ruins).toBe(4);
    expect(CONTAINERS_PER_MATCH.rooftop).toBe(1);
    expect(
      CONTAINER_SLOTS.rooftop.every((s) => s.kind === "shipping-crate"),
    ).toBe(true);
    expect(new Set(ALL_CONTAINER_SLOTS.map((s) => s.id)).size).toBe(
      ALL_CONTAINER_SLOTS.length,
    );
  });

  it("keeps the WayneTech equipment in the Storage room, none in the Ruins", () => {
    const stock = pieces.filter((p) => /waynetech/.test(p.id));

    expect(stock.length).toBeGreaterThan(20);

    for (const p of stock) {
      expect(p.id).toBe("fittings-storage-waynetech");
      expect(p.minY).toBeGreaterThan(UPPER_FLOOR_Y - 0.01);
      expect(p.minX).toBeGreaterThan(-9);
      expect(p.maxX).toBeLessThan(-1.9);
      expect(p.minZ).toBeGreaterThan(15.3);
      expect(p.maxZ).toBeLessThan(23.7);
    }

    for (const slot of CONTAINER_SLOTS.storage) {
      expect(slot.y).toBeGreaterThanOrEqual(UPPER_FLOOR_Y);
    }

    for (const slot of CONTAINER_SLOTS.ruins) {
      expect(slot.kind.startsWith("tech-"), slot.id).toBe(false);
    }
  });

  it("never puts two containers in the same space", () => {
    for (const a of ALL_CONTAINER_SLOTS) {
      for (const b of ALL_CONTAINER_SLOTS) {
        if (a === b) continue;

        const p = slotBox(a);
        const q = slotBox(b);
        const overlap =
          p.minX < q.maxX + 0.05 &&
          q.minX < p.maxX + 0.05 &&
          p.minZ < q.maxZ + 0.05 &&
          q.minZ < p.maxZ + 0.05 &&
          p.bottom < q.top &&
          q.bottom < p.top;

        expect(overlap, `${a.id} and ${b.id}`).toBe(false);
      }
    }
  });

  for (const slot of ALL_CONTAINER_SLOTS) {
    describe(slot.id, () => {
      const box = slotBox(slot);
      const site = SITES[slot.site];

      it("is inside its site", () => {
        expect(box.minX).toBeGreaterThan(site.region.minX);
        expect(box.maxX).toBeLessThan(site.region.maxX);
        expect(box.minZ).toBeGreaterThan(site.region.minZ);
        expect(box.maxZ).toBeLessThan(site.region.maxZ);
        // Its top within a searching player's reach of the floor.
        expect(box.top - site.floor).toBeGreaterThan(0.15);
        expect(box.top - site.floor).toBeLessThan(1.9);
      });

      it("rests on a surface: the floor, or a drawn top just under it", () => {
        const world = new ArenaCollision(ARENA_LAYOUT);
        const onFloor =
          Math.abs(world.floorBelow(slot.x, slot.z, slot.y + 0.05).y - slot.y) <
          0.03;
        const onPiece = pieces.some(
          (b) =>
            slot.x > b.minX &&
            slot.x < b.maxX &&
            slot.z > b.minZ &&
            slot.z < b.maxZ &&
            b.maxY > slot.y - 0.03 &&
            b.maxY < slot.y + 0.015,
        );

        expect(onFloor || onPiece).toBe(true);
      });

      it("has room: nothing drawn and nothing solid where it stands", () => {
        // (A flat piece lying on the floor, a stain, a pebble or a hazard
        // line, may be under it; and a case on a shelf is inside the rack's
        // own box, which it rests in.)
        const inside = (b: {
          minX: number;
          maxX: number;
          minZ: number;
          maxZ: number;
        }): boolean =>
          b.maxX > box.minX + 0.01 &&
          b.minX < box.maxX - 0.01 &&
          b.maxZ > box.minZ + 0.01 &&
          b.minZ < box.maxZ - 0.01;
        const restsIn = (s: (typeof solids)[number]): boolean =>
          !slot.solid &&
          slot.x > s.minX &&
          slot.x < s.maxX &&
          slot.z > s.minZ &&
          slot.z < s.maxZ &&
          slot.y > s.bottom;
        const drawn = pieces.filter(
          (b) => inside(b) && b.maxY > box.bottom + 0.07 && b.minY < box.top,
        );
        const solid = solids.filter(
          (s) =>
            inside(s) &&
            !restsIn(s) &&
            s.top > box.bottom + 0.07 &&
            s.bottom < box.top,
        );

        // (Each clash with where it is, so a failure says what to move.)
        expect(
          drawn.map(
            (d) =>
              `${d.id} x ${d.minX.toFixed(2)}..${d.maxX.toFixed(2)} ` +
              `y ${d.minY.toFixed(2)}..${d.maxY.toFixed(2)} ` +
              `z ${d.minZ.toFixed(2)}..${d.maxZ.toFixed(2)}`,
          ),
        ).toEqual([]);
        expect(solid.map((s) => s.id)).toEqual([]);
      });

      it("can be reached from the way in, and seen from where it is searched", () => {
        const world = worldWith([slot]);
        const reach = walkable(
          world,
          site.floor,
          FILL[slot.site],
          START[slot.site],
        );
        const step = 0.2;
        const fill = FILL[slot.site];
        const spots = [...reach]
          .map((k) => k.split(",").map(Number))
          .map(([i, j]) => [fill.minX + i * step, fill.minZ + j * step])
          .filter(([x, z]) => {
            const away = Math.hypot(
              Math.max(box.minX - x, 0, x - box.maxX),
              Math.max(box.minZ - z, 0, z - box.maxZ),
            );

            return away < REACH - 0.05;
          });
        const target: [number, number, number] = [
          slot.x,
          box.top + 0.02,
          slot.z,
        ];
        const own = solids.filter(
          (s) =>
            target[0] >= s.minX &&
            target[0] <= s.maxX &&
            target[2] >= s.minZ &&
            target[2] <= s.maxZ &&
            target[1] >= s.bottom &&
            target[1] <= s.top + 0.03,
        );
        const seen = spots.filter(([x, z]) =>
          solids.every(
            (s) =>
              own.includes(s) || !crosses([x, site.floor + EYE, z], target, s),
          ),
        );

        expect(spots.length).toBeGreaterThan(3);
        expect(seen.length).toBeGreaterThan(3);
      });
    });
  }

  for (const site of ["storage", "ruins", "rooftop"] as const) {
    it(`cuts no way off at the ${site}, even with every place filled`, () => {
      const area = FILL[site];
      const floor = SITES[site].floor;
      const slots = CONTAINER_SLOTS[site].filter((s) => s.solid);
      const before = walkable(worldWith([]), floor, area, START[site]);
      const after = walkable(worldWith(slots), floor, area, START[site]);
      const step = 0.2;
      // A cell lost is fine only if it is beside a container (where the
      // container itself now is): nothing further off becomes unreachable.
      const lost = [...before]
        .filter((k) => !after.has(k))
        .map((k) => k.split(",").map(Number))
        .map(([i, j]) => [area.minX + i * step, area.minZ + j * step])
        .filter(([x, z]) =>
          slots.every((s) => {
            const b = slotBox(s);

            return (
              Math.hypot(
                Math.max(b.minX - x, 0, x - b.maxX),
                Math.max(b.minZ - z, 0, z - b.maxZ),
              ) >
              PLAYER_RADIUS + 0.45
            );
          }),
        );

      expect(before.size).toBeGreaterThan(100);
      expect(lost).toEqual([]);
    });
  }
});
