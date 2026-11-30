import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { ArenaCollision } from "../../src/world/ArenaCollision";
import type { PileDefinition } from "../../src/world/ArenaLayout";
import {
  ARENA_LAYOUT,
  RUINS_FITTINGS_PREFIX,
  blocksShotsByPiece,
} from "../../src/world/UpperFloorMap";

const world = new ArenaCollision();
const F = 4;

/** A block made for one drawn piece (`<pile>-shot-<piece>-<cell>`): it follows the piece. */
const PIECE_BLOCK = /-shot-\d+-\d+$/;

describe.each([
  {
    where: "The Ruins",
    piles: (p: PileDefinition) => p.id.startsWith(RUINS_FITTINGS_PREFIX),
    least: 40,
  },
  {
    where: "Every room's furnishings (the Storage room, the Power Room, ...)",
    piles: (p: PileDefinition) =>
      blocksShotsByPiece(p) && !p.id.startsWith(RUINS_FITTINGS_PREFIX),
    least: 40,
  },
])("$where stop shots and throws at what is drawn there", ({ piles, least }) => {
  const pieces = ARENA_LAYOUT.piles
    .filter(piles)
    .flatMap((pile) => pile.elements.map((e, index) => ({ pile, e, index })))
    .filter(({ e }) => {
      const [, mid, long] = [e.sx, e.sy, e.sz].sort((a, b) => a - b);

      return (e.shape === "pipe" || e.shape === "plank") && long >= 1 && mid >= 0.06;
    });
  /** A point along a piece's length (`t` from -0.5 to 0.5), and its long axis. */
  const along = (
    { pile, e }: (typeof pieces)[number],
    t: number,
  ): { at: THREE.Vector3; axis: THREE.Vector3 } => {
    const sizes = [e.sx, e.sy, e.sz];
    const long = sizes.indexOf(Math.max(...sizes));
    const axis = new THREE.Vector3(
      long === 0 ? 1 : 0,
      long === 1 ? 1 : 0,
      long === 2 ? 1 : 0,
    ).applyEuler(new THREE.Euler(e.rx, e.ry, e.rz));
    const at = new THREE.Vector3(
      pile.x + e.x,
      pile.baseY + e.y,
      pile.z + e.z,
    ).addScaledVector(
      axis,
      t * sizes[long],
    );

    return { at, axis };
  };

  it("has long pipes and beams to test", () => {
    expect(pieces.length).toBeGreaterThan(least);
  });

  it("every pipe and beam stops a shot along its whole length", () => {
    const open: string[] = [];

    for (const piece of pieces) {
      for (const t of [-0.4, 0, 0.4]) {
        const { at } = along(piece, t);

        if (
          !world.segmentBlocked(at.x, at.y, at.z, at.x, at.y + 0.01, at.z)
        ) {
          open.push(`${piece.pile.id} #${piece.index} at ${t}`);
        }
      }
    }

    expect(open).toEqual([]);
  });

  it("a turned piece's blocks follow it: the air beside its middle stays open to it", () => {
    const shots = ARENA_LAYOUT.shotSolids ?? [];
    const crowded: string[] = [];

    for (const piece of pieces) {
      const { at, axis } = along(piece, 0);
      const flat = Math.hypot(axis.x, axis.z);

      // Only pieces that run at a slant (a leaning timber, a sloping pipe).
      if (Math.abs(axis.y) < 0.2 || Math.abs(axis.y) > 0.95 || flat < 0.2) {
        continue;
      }

      // Across it, level, well clear of its thickness.
      const [, mid] = [piece.e.sx, piece.e.sy, piece.e.sz].sort((a, b) => a - b);
      const side = new THREE.Vector3(-axis.z, 0, axis.x).normalize();
      const p = at.clone().addScaledVector(side, mid / 2 + 0.3);
      // Off along its slope too: a level step from its middle is beside it.
      const own = `${piece.pile.id}-shot-${piece.index}-`;

      for (const b of shots) {
        if (
          b.id.startsWith(own) &&
          p.x >= b.minX &&
          p.x <= b.maxX &&
          p.z >= b.minZ &&
          p.z <= b.maxZ &&
          p.y >= (b.bottom ?? 0) &&
          p.y <= b.height
        ) {
          crowded.push(`${piece.pile.id} #${piece.index}`);
          break;
        }
      }
    }

    expect(crowded).toEqual([]);
  });
});

describe("Shot blocks for drawn-only props", () => {
  it("a line through a barracks seat is stopped, a line over it is not", () => {
    // Along x through seat 1 (x -25.5, z -10.3).
    expect(
      world.segmentBlocked(-26.2, F + 0.3, -11.1, -24.8, F + 0.3, -11.1),
    ).toBe(true);
    expect(
      world.segmentBlocked(-26.2, F + 1.4, -11.1, -24.8, F + 1.4, -11.1),
    ).toBe(false);
  });

  it("they never stop a body: the same seat can be walked through", () => {
    expect(world.isBlocked(-25.5, -11.1, F, 0.3)).toBe(false);
  });

  it("every block stands on the first floor and is inside the map", () => {
    // (A block on a hung or raised thing, a beam, a brace or a lamp head,
    // starts higher: it stands above the first floor.)
    const overhead = /^(fittings-server-|steel-catwalk-|halogen-wall-)/;

    for (const b of ARENA_LAYOUT.shotSolids ?? []) {
      // (The Ruins' blocks follow their pieces, down into the sunk chamber.)
      if (b.id.startsWith(RUINS_FITTINGS_PREFIX)) continue;

      // (A drawn piece's own blocks follow it, wherever it is: see above.)
      if (PIECE_BLOCK.test(b.id)) {
        expect(b.height, b.id).toBeGreaterThan(b.bottom ?? 0);
        expect(Math.abs(b.minX), b.id).toBeLessThan(33);
        expect(Math.abs(b.minZ), b.id).toBeLessThan(25);
        continue;
      }

      if (overhead.test(b.id)) {
        expect(b.bottom, b.id).toBeGreaterThanOrEqual(F);
      } else {
        expect(b.bottom, b.id).toBe(F);
      }

      expect(b.height, b.id).toBeGreaterThan(F);
      expect(Math.abs(b.minX), b.id).toBeLessThan(32);
      expect(Math.abs(b.minZ), b.id).toBeLessThan(24);
    }
  });
});

describe("Junk room heaps you can stand on", () => {
  it("none is tall enough to put a standing player's head into the 3.8 m ceiling", () => {
    for (const w of ARENA_LAYOUT.walls.filter(
      (s) => s.id === "rack-junk-fallen",
    )) {
      // Feet on the top, 1.8 m of body, the ceiling 3.8 m over the floor.
      expect(w.height + 1.8, w.id).toBeLessThanOrEqual(F + 3.8 + 1e-6);
    }
  });
});

describe("Stair handrails", () => {
  it("are solid on the open edge: walking off the side of a flight is stopped", () => {
    for (const id of ["stairs-spawn-nw"]) {
      const stairs = ARENA_LAYOUT.stairs.find((s) => s.id === id)!;
      const step = 6;
      const sign = stairs.direction.startsWith("+") ? 1 : -1;
      const x = stairs.start + sign * (stairs.tread * (step + 0.5));
      const feet = stairs.rise * (step + 1);
      let at = { x, z: stairs.crossMin + 0.6 };

      // Walk off the open side in frame-sized steps.
      for (let k = 0; k < 14; k++) {
        at = world.moveHorizontal(at.x, at.z, 0, -0.1, feet);
      }

      const moved = at;

      expect(moved.z, id).toBeGreaterThan(stairs.crossMin);
    }
  });
});

describe("Junk room heaps can be vaulted", () => {
  it("each is low enough to vault (1.45 m at most) from the aisle in front of it", () => {
    for (const id of ["rack-junk-fallen"]) {
      const s = ARENA_LAYOUT.walls.find((w) => w.id === id)!;

      expect(s.height - F, id).toBeLessThanOrEqual(1.45);
    }
  });
});

describe("Archive: nobody is thrown out through its walls", () => {
  it("random walking and jumping never leaves the room except by a door", async () => {
    const { spawnPlayer, rng } = await import("./playerHarness");
    const room = ARENA_LAYOUT.rooms.find((r) => r.id === "room-archive")!;
    const throughDoor = (x: number, z: number): boolean =>
      room.doors.some((d) => {
        const along = d.side === "n" || d.side === "s" ? x : z;

        return Math.abs(along - d.at) < d.width / 2 + 0.5;
      });
    const random = rng(23);
    const bad: string[] = [];

    for (let i = 0; i < 350; i++) {
      const x = room.minX + 0.6 + random() * (room.maxX - room.minX - 1.2);
      const z = room.minZ + 0.6 + random() * (room.maxZ - room.minZ - 1.2);

      if (world.isBlocked(x, z, F, 0.5)) continue;

      const p = spawnPlayer(x, F, z, random() * Math.PI * 2);
      let last = [x, z];

      for (let k = 0; k < 24 && bad.length < 5; k++) {
        p.input.yaw = random() * 6.28;
        p.input.keys.clear();
        p.input.keys.add("KeyW");
        p.input.jumpQueued = random() < 0.8;
        p.step(0.25, () => {
          const px = p.player.position.x;
          const pz = p.player.position.z;
          const outside =
            px < room.minX ||
            px > room.maxX ||
            pz < room.minZ ||
            pz > room.maxZ;

          if (outside && !throughDoor(last[0], last[1])) {
            bad.push(
              `${x.toFixed(1)},${z.toFixed(1)} last ${last.map((v) => v.toFixed(2))} now ${px.toFixed(2)},${pz.toFixed(2)}`,
            );
          }

          if (!outside) last = [px, pz];
        });
      }
    }

    expect(bad).toEqual([]);
  }, 60000);
});
