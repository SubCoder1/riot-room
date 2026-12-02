import {
  DOOR_HEIGHT,
  DOOR_WIDTH,
  RAILING_BLOCK_HEIGHT,
  RAILING_HEIGHT,
  RAILING_THICKNESS,
  ROOF_THICKNESS,
  ROOM_WALL_HEIGHT,
  WALL_THICKNESS,
  type ArenaLayout,
  type BoxSolid,
  type DoorDefinition,
  type LadderDefinition,
  type LedgeDefinition,
  type LightDefinition,
  type DecalDefinition,
  type OverheadMaterial,
  type PileDefinition,
  type PileElement,
  type PileKind,
  type SteelKind,
  type SteelMember,
  type Vec3,
  type PartRole,
  type FramePart,
  type FuelSpillDefinition,
  type GeneratorDefinition,
  type PickupDefinition,
  type PosterDefinition,
  type ElectricPuddleDefinition,
  type FireDrumDefinition,
  type PowerCutoffDefinition,
  type GraffitiDefinition,
  type TapeDefinition,
  type RiseDirection,
  type RoomDefinition,
  type Side,
  type StairsDefinition,
  type Zone,
  type ZoneKind,
  type SunkenFloor,
} from "./ArenaLayout";
import { buildBarrierShape, buildPile, type BarrierStyle } from "./PileShapes";

/** A stretch along a wall or railing that is left open. */
interface Gap {
  from: number;
  to: number;
}

/** How thick a floating balcony or a catwalk is. */
const FLOATING_THICKNESS = 0.5;
const CATWALK_THICKNESS = 0.25;

/** How wide the opening in a railing is where a ladder tops out. */
const LADDER_GAP = 2.2;
const LADDER_WIDTH = 0.7;
/** How far a ladder stands off the face it climbs. */
const LADDER_OFFSET = 0.12;

export type PropKind =
  | "crate"
  | "crateStack"
  | "shelf"
  | "rack"
  | "bench"
  | "machine"
  | "bed"
  | "locker"
  | "console"
  | "table"
  | "vent"
  | "cabinet";

/** Sizes (metres) of the graybox props, long side along x unless turned. */
const PROP_SIZES: Record<
  PropKind,
  { width: number; depth: number; height: number; role: PartRole }
> = {
  crate: { width: 1.1, depth: 1.1, height: 1, role: "prop" },
  crateStack: { width: 2, depth: 2, height: 1.8, role: "prop" },
  shelf: { width: 3, depth: 0.8, height: 2, role: "prop" },
  rack: { width: 3, depth: 1, height: 2, role: "machinery" },
  bench: { width: 2.4, depth: 0.9, height: 1, role: "prop" },
  machine: { width: 1.8, depth: 1.4, height: 1.6, role: "machinery" },
  bed: { width: 2, depth: 0.9, height: 0.7, role: "prop" },
  locker: { width: 0.8, depth: 0.6, height: 1.9, role: "prop" },
  console: { width: 1.4, depth: 0.8, height: 1, role: "machinery" },
  table: { width: 2.4, depth: 1.2, height: 0.8, role: "prop" },
  vent: { width: 2, depth: 1.4, height: 1, role: "machinery" },
  cabinet: { width: 1.2, depth: 0.7, height: 2, role: "machinery" },
};

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface RoomOptions {
  id: string;
  name: string;
  bounds: Bounds;
  floorY: number;
  /** Sides that get a wall (default all four). A shared wall is built by one room only. */
  walls?: Side[];
  doors: Array<{ side: Side; at: number; width?: number }>;
  /** Draw a roof (default true). It is a real slab: you can walk on it. */
  roof?: boolean;
  /** Wall height above the floor (default ROOM_WALL_HEIGHT); the roof sits on top. */
  wallHeight?: number;
}

export interface LadderOptions {
  id: string;
  /** Which way the face looks: the side the ladder is reached from. */
  normal: RiseDirection;
  /** Where the face is (x for an east / west face, z for a north / south one). */
  face: number;
  /** Position along the face. */
  along: number;
  /** Height of the floor the ladder tops out on. */
  topY: number;
  /** Height of the floor at its foot (default 0, the ground). */
  bottomY?: number;
  /** Hard to see from the main routes. */
  secret?: boolean;
}

export interface RailingOptions {
  id: string;
  /** Along a line of constant z (`axis` "x") or constant x (`axis` "z"). */
  axis: "x" | "z";
  /** The line: the edge of the floor the railing stands on. */
  at: number;
  from: number;
  to: number;
  floorY: number;
  /** Which side of `at` the railing stands on (the floor side): +1 or -1. */
  inside: 1 | -1;
  /** Extra openings (a ladder's own gap is added by itself). */
  gaps?: Gap[];
}

/**
 * Builds a map out of named parts (floor sections, rooms, balconies, walkways,
 * staircases, ladders, railings, ledges). Everything lands in a plain
 * ArenaLayout, so the map stays easy to rearrange.
 */
/** Half the size of a piece's turned box along each world axis. */
/**
 * The rotation matrix of a piece's XYZ Euler turn: rows are world x, y, z,
 * columns its own x, y, z axes (so column k is where its axis k points).
 */
function rotationRows(e: PileElement): number[][] {
  const ca = Math.cos(e.rx);
  const sa = Math.sin(e.rx);
  const cb = Math.cos(e.ry);
  const sb = Math.sin(e.ry);
  const cc = Math.cos(e.rz);
  const sc = Math.sin(e.rz);

  return [
    [cb * cc, -cb * sc, sb],
    [ca * sc + sa * sb * cc, ca * cc - sa * sb * sc, -sa * cb],
    [sa * sc - ca * sb * cc, sa * cc + ca * sb * sc, ca * cb],
  ];
}

export function halfExtents(e: PileElement): [number, number, number] {
  const m = rotationRows(e);
  const s = [e.sx / 2, e.sy / 2, e.sz / 2];

  return m.map((row) =>
    row.reduce((sum, v, i) => sum + Math.abs(v) * s[i], 0),
  ) as [number, number, number];
}

interface FitBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  top: number;
  bottom?: number;
}

/**
 * Fits a collision box to what is drawn in it (never bigger than the pieces):
 * the box's floor plan is cut into 10 cm cells, each cell's height is the top
 * of the highest piece over it, and runs of cells of one height are joined
 * into boxes. A stepped stack of crates becomes a few boxes, one to each
 * step, and the air beside and over it is empty (a shot or a throw passes).
 * Falls back to one fitted box if the shape is too ragged to split well.
 */
function fitBoxToPieces<T extends FitBox>(
  box: T,
  baseY: number,
  elements: PileElement[],
  cell = 0.1,
): T[] {
  const margin = 0.15;
  const low = baseY + (box.bottom ?? 0);
  const high = baseY + box.top;
  const pad = 0.01;
  const near: Array<{
    x0: number;
    x1: number;
    z0: number;
    z1: number;
    top: number;
  }> = [];

  for (const e of elements) {
    const y = baseY + e.y;

    if (
      e.x < box.minX - margin ||
      e.x > box.maxX + margin ||
      e.z < box.minZ - margin ||
      e.z > box.maxZ + margin ||
      y < low - margin ||
      y > high + margin
    ) {
      continue;
    }

    const [hx, hy, hz] = halfExtents(e);

    // A hair-thin piece (a label, a stain) is not an obstacle.
    if (Math.max(hx, hz) < 0.02 || hy < 0.01) {
      continue;
    }

    near.push({
      x0: e.x - hx - pad,
      x1: e.x + hx + pad,
      z0: e.z - hz - pad,
      z1: e.z + hz + pad,
      top: y + hy - baseY,
    });
  }

  if (near.length === 0) {
    return [box];
  }

  const CELL = cell;
  const STEP = 0.05;
  const cols = Math.max(1, Math.ceil((box.maxX - box.minX) / CELL));
  const rows = Math.max(1, Math.ceil((box.maxZ - box.minZ) / CELL));
  const heights: number[][] = [];

  for (let r = 0; r < rows; r++) {
    const row: number[] = [];

    for (let c = 0; c < cols; c++) {
      const x0 = box.minX + c * CELL;
      const z0 = box.minZ + r * CELL;
      let h = 0;

      // A cell is filled if any piece reaches into it.
      for (const n of near) {
        if (n.x0 < x0 + CELL && n.x1 > x0 && n.z0 < z0 + CELL && n.z1 > z0) {
          h = Math.max(h, n.top);
        }
      }

      // Round up to a step of 5 cm (so a body never stands more than that
      // above what is drawn), never above the box's own top.
      row.push(h > 0 ? Math.min(box.top, Math.ceil(h / STEP) * STEP) : 0);
    }

    heights.push(row);
  }

  // Join runs: left to right, then down while the whole run matches.
  const taken = heights.map((row) => row.map(() => false));
  const parts: T[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const h = heights[r][c];

      if (taken[r][c] || h <= 0) {
        continue;
      }

      let c1 = c;

      while (c1 + 1 < cols && !taken[r][c1 + 1] && heights[r][c1 + 1] === h) {
        c1++;
      }

      let r1 = r;

      grow: while (r1 + 1 < rows) {
        for (let k = c; k <= c1; k++) {
          if (taken[r1 + 1][k] || heights[r1 + 1][k] !== h) {
            break grow;
          }
        }

        r1++;
      }

      for (let rr = r; rr <= r1; rr++) {
        for (let cc = c; cc <= c1; cc++) {
          taken[rr][cc] = true;
        }
      }

      parts.push({
        ...box,
        minX: box.minX + c * CELL,
        maxX: Math.min(box.maxX, box.minX + (c1 + 1) * CELL),
        minZ: box.minZ + r * CELL,
        maxZ: Math.min(box.maxZ, box.minZ + (r1 + 1) * CELL),
        top: h,
      });
    }
  }

  // Too ragged (many small boxes) or a sliver: one box fitted to the extents.
  const big = parts.filter(
    (q) => q.maxX - q.minX >= 0.2 && q.maxZ - q.minZ >= 0.2,
  );

  const kept = parts.filter(
    (q) => (q.maxX - q.minX) * (q.maxZ - q.minZ) >= 0.01,
  );

  // Too ragged for this grid: try again on a coarser one (a rougher fit, but
  // still far closer than one box round everything).
  if ((big.length > 10 || kept.length > 40) && cell < 0.35) {
    return fitBoxToPieces(box, baseY, elements, cell + 0.1);
  }

  if (big.length === 0 || big.length > 10 || kept.length > 40) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let top = 0;

    for (const n of near) {
      minX = Math.min(minX, n.x0 + pad);
      maxX = Math.max(maxX, n.x1 - pad);
      minZ = Math.min(minZ, n.z0 + pad);
      maxZ = Math.max(maxZ, n.z1 - pad);
      top = Math.max(top, n.top);
    }

    return [
      {
        ...box,
        minX: Math.max(box.minX, minX - 0.02),
        maxX: Math.min(box.maxX, maxX + 0.02),
        minZ: Math.max(box.minZ, minZ - 0.02),
        maxZ: Math.min(box.maxZ, maxZ + 0.02),
        top: Math.max((box.bottom ?? 0) + 0.1, Math.min(box.top, top + 0.02)),
      },
    ];
  }

  // (The slivers beside the big parts stay too: a thin shelf edge or a leg is
  // drawn there, and a body must not walk into it.)
  return kept;
}

/**
 * Fittings whose boxes stay as authored: their gaps were set on purpose (a
 * body must not fit between them, or must clearly fit), or they are solid
 * blocks however they are drawn.
 */
const EXACT_FITTINGS = ["bunk-barracks", "armory-bay"];

/**
 * Closes the hair-thin gaps that fitting leaves between neighbouring boxes of
 * one object (a body standing over a 4 cm slot between two low boxes flickers
 * between standing on one and being pushed off it): boxes less than 15 cm
 * apart, side by side, are stretched until they meet.
 */
function closeSlivers(boxes: FitBox[]): void {
  const GAP = 0.15;

  for (const a of boxes) {
    for (const b of boxes) {
      if (a === b) {
        continue;
      }

      const alongZ = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ) > 0.05;
      const alongX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) > 0.05;

      if (alongZ && b.minX > a.maxX && b.minX - a.maxX < GAP) {
        a.maxX = b.minX;
      }

      if (alongZ && a.minX > b.maxX && a.minX - b.maxX < GAP) {
        a.minX = b.maxX;
      }

      if (alongX && b.minZ > a.maxZ && b.minZ - a.maxZ < GAP) {
        a.maxZ = b.minZ;
      }

      if (alongX && a.minZ > b.maxZ && a.minZ - b.maxZ < GAP) {
        a.minZ = b.maxZ;
      }

      // Two boxes that touch face to face line up their ends when those are
      // less than 15 cm apart (no notch for a body to stand in).
      if (Math.abs(a.maxZ - b.minZ) < 0.02) {
        if (Math.abs(a.minX - b.minX) < GAP) {
          a.minX = b.minX = Math.min(a.minX, b.minX);
        }

        if (Math.abs(a.maxX - b.maxX) < GAP) {
          a.maxX = b.maxX = Math.max(a.maxX, b.maxX);
        }
      }

      if (Math.abs(a.maxX - b.minX) < 0.02) {
        if (Math.abs(a.minZ - b.minZ) < GAP) {
          a.minZ = b.minZ = Math.min(a.minZ, b.minZ);
        }

        if (Math.abs(a.maxZ - b.maxZ) < GAP) {
          a.maxZ = b.maxZ = Math.max(a.maxZ, b.maxZ);
        }
      }
    }
  }
}

export class MapBuilder {
  private readonly layout: ArenaLayout;

  constructor(width: number, depth: number) {
    this.layout = {
      width,
      depth,
      platforms: [],
      walls: [],
      ramps: [],
      stairs: [],
      pillars: [],
      ladders: [],
      ledges: [],
      overheads: [],
      steel: [],
      hangZones: [],
      hatches: [],
      roofLevels: [],
      rooms: [],
      zones: [],
      spawnPoints: [],
      vents: { id: "ground", surfaceY: 0, grates: [], tunnels: [], closed: [] },
      upperVents: {
        id: "upper",
        surfaceY: 4,
        grates: [],
        tunnels: [],
        closed: [],
      },
      piles: [],
      decals: [],
      curves: [],
      lights: [],
      generators: [],
      fuelSpills: [],
      pickups: [],
      posters: [],
      shotSolids: [],
      panes: [],
    };
  }

  public build(): ArenaLayout {
    return this.layout;
  }

  /**
   * Takes the wall boxes with these ids out of the layout (returned) and puts
   * `added` in their place: for a wall that is broken by hand rather than
   * cut by a clean doorway.
   */
  public replaceWalls(ids: readonly string[], added: BoxSolid[]): BoxSolid[] {
    const removed = this.layout.walls.filter((w) => ids.includes(w.id));

    this.layout.walls = this.layout.walls.filter((w) => !ids.includes(w.id));
    this.layout.walls.push(...added);

    return removed.filter((w): w is BoxSolid => w.kind === "box");
  }

  // ---------------------------------------------------------------- floors

  /** A floor slab at `floorY`, solid down to the ground. */
  public createFloorSection(
    id: string,
    bounds: Bounds,
    floorY: number,
    role: PartRole = "floor",
  ): BoxSolid {
    const slab: BoxSolid = {
      kind: "box",
      id,
      role,
      ...bounds,
      height: floorY,
    };

    this.layout.platforms.push(slab);

    return slab;
  }

  private addZone(
    kind: ZoneKind,
    id: string,
    name: string,
    bounds: Bounds,
    floorY: number,
  ): Zone {
    const zone: Zone = { id, name, kind, ...bounds, floorY };

    this.layout.zones.push(zone);

    return zone;
  }

  /** A named walking strip on a floor that already exists. */
  public createWalkway(
    id: string,
    name: string,
    bounds: Bounds,
    floorY: number,
  ): Zone {
    return this.addZone("walkway", id, name, bounds, floorY);
  }

  /** A recessed balcony: a named area set back into the building, on a floor that already exists. */
  public createRecess(
    id: string,
    name: string,
    bounds: Bounds,
    floorY: number,
  ): Zone {
    return this.addZone("balcony", id, name, bounds, floorY);
  }

  /** A named open area (a plaza, a terrace) on a floor that already exists. */
  public createDeck(
    id: string,
    name: string,
    bounds: Bounds,
    floorY: number,
  ): Zone {
    return this.addZone("deck", id, name, bounds, floorY);
  }

  /**
   * A floor section that sticks out over the central arena (or a landing at the
   * top of stairs). A floating one hangs over open ground (you can walk under
   * it); otherwise it is solid down to the ground.
   */
  public createBalcony(
    id: string,
    name: string,
    bounds: Bounds,
    floorY: number,
    kind: "balcony" | "landing" = "balcony",
    floating = false,
  ): Zone {
    const slab = this.createFloorSection(id, bounds, floorY);

    // A floating balcony hangs over open ground: you can walk under it.
    if (floating) {
      slab.bottom = floorY - FLOATING_THICKNESS;
    }

    return this.addZone(kind, id, name, bounds, floorY);
  }

  // ----------------------------------------------------------------- walls

  /**
   * A straight wall box on a floor. `along` runs between `from` and `to` on the
   * line `at`; openings are left out.
   */
  public createWall(
    id: string,
    axis: "x" | "z",
    at: number,
    from: number,
    to: number,
    floorY: number,
    thickness: number,
    height: number,
    role: PartRole = "wall",
    gaps: Gap[] = [],
    glass = false,
  ): void {
    const cuts = [...gaps]
      .filter((gap) => gap.to > from && gap.from < to)
      .sort((a, b) => a.from - b.from);
    const pieces: Array<[number, number]> = [];
    let cursor = from;

    for (const gap of cuts) {
      if (gap.from > cursor) {
        pieces.push([cursor, gap.from]);
      }

      cursor = Math.max(cursor, gap.to);
    }

    if (cursor < to) {
      pieces.push([cursor, to]);
    }

    pieces.forEach(([a, b], index) => {
      const across: [number, number] = [at, at + thickness];

      this.layout.walls.push({
        kind: "box",
        id: `${id}-${index + 1}`,
        role,
        glass: glass || undefined,
        minX: axis === "x" ? a : across[0],
        maxX: axis === "x" ? b : across[1],
        minZ: axis === "x" ? across[0] : a,
        maxZ: axis === "x" ? across[1] : b,
        base: floorY,
        // Standing on a floor: it does not reach down through whatever hangs
        // below that floor (a balcony over open ground, a roof over a room).
        bottom: floorY,
        height: floorY + height,
        // A railing is drawn low but stops a body above the highest jump.
        // (and so does a low wall such as a roof parapet).
        blockTop:
          (role === "railing" || role === "wall") &&
          height < RAILING_BLOCK_HEIGHT
            ? floorY + RAILING_BLOCK_HEIGHT
            : undefined,
      });
    });
  }

  /**
   * A railing along the edge of a floor. It is waist-high: too tall to hop, low
   * enough to see and shoot over. A ladder that tops out along it leaves its
   * own opening.
   */
  public createRailing(options: RailingOptions): void {
    const { axis, at, floorY, inside } = options;
    const lo = inside > 0 ? at : at - RAILING_THICKNESS;
    const ladderGaps = this.layout.ladders
      .filter((ladder) => {
        // The ladder's top exit is on this floor, beside this edge.
        const face = axis === "x" ? ladder.exit.z : ladder.exit.x;

        return (
          Math.abs(ladder.topY - floorY) < 1e-6 &&
          Math.abs(face - (inside > 0 ? at + 0.6 : at - 0.6)) < 0.5
        );
      })
      .map((ladder) => {
        const centre = axis === "x" ? ladder.exit.x : ladder.exit.z;

        return { from: centre - LADDER_GAP / 2, to: centre + LADDER_GAP / 2 };
      });

    this.createWall(
      options.id,
      axis,
      lo,
      options.from,
      options.to,
      floorY,
      RAILING_THICKNESS,
      RAILING_HEIGHT,
      "railing",
      [...(options.gaps ?? []), ...ladderGaps],
    );

    // A proper opening: a gate post at each end and an amber landing pad on the
    // floor in front of the ladder, so it reads as the way down (or up).
    ladderGaps.forEach((gap, index) => {
      const own = (options.gaps ?? []).some(
        (other) => other.from < gap.to + 0.2 && other.to > gap.from - 0.2,
      );

      this.createOverhead(
        `${options.id}-landing-${index + 1}`,
        axis === "x"
          ? {
              minX: gap.from,
              maxX: gap.to,
              minZ: inside > 0 ? at : at - 0.9,
              maxZ: inside > 0 ? at + 0.9 : at,
            }
          : {
              minX: inside > 0 ? at : at - 0.9,
              maxX: inside > 0 ? at + 0.9 : at,
              minZ: gap.from,
              maxZ: gap.to,
            },
        floorY,
        floorY + 0.03,
        "hazard",
      );

      // Posts only where the gap is cut into a rail of its own (not where it
      // runs into another opening, or off the end of the rail).
      if (own || gap.from - 0.2 < options.from || gap.to + 0.2 > options.to) {
        return;
      }

      for (const [slot, start] of [
        [1, gap.from - 0.16],
        [2, gap.to],
      ] as const) {
        this.createWall(
          `${options.id}-post-${index + 1}-${slot}`,
          axis,
          lo - 0.04,
          start,
          start + 0.16,
          floorY,
          RAILING_THICKNESS + 0.08,
          RAILING_HEIGHT + 0.2,
          "railing",
        );
      }
    });
  }

  /**
   * A room: walls with doorways, a floor that already exists under it, and a
   * roof (drawn only; collision is a height field). A wall shared with a
   * neighbouring room is built by one of the two.
   */
  public createRoom(options: RoomOptions): RoomDefinition {
    const { bounds, floorY } = options;
    const sides = options.walls ?? ["n", "s", "e", "w"];
    const t = WALL_THICKNESS;
    const wallHeight = options.wallHeight ?? ROOM_WALL_HEIGHT;
    const doors: DoorDefinition[] = options.doors.map((door) => ({
      side: door.side,
      at: door.at,
      width: door.width ?? DOOR_WIDTH,
    }));

    for (const side of sides) {
      const mine = doors.filter((door) => door.side === side);
      const gaps = mine.map((door) => ({
        from: door.at - door.width / 2,
        to: door.at + door.width / 2,
      }));
      const id = `${options.id}-wall-${side}`;

      // North and south walls run the full width; east and west fit between them.
      if (side === "n") {
        this.createWall(
          id,
          "x",
          bounds.minZ,
          bounds.minX,
          bounds.maxX,
          floorY,
          t,
          wallHeight,
          "wall",
          gaps,
        );
      } else if (side === "s") {
        this.createWall(
          id,
          "x",
          bounds.maxZ - t,
          bounds.minX,
          bounds.maxX,
          floorY,
          t,
          wallHeight,
          "wall",
          gaps,
        );
      } else if (side === "w") {
        this.createWall(
          id,
          "z",
          bounds.minX,
          bounds.minZ + t,
          bounds.maxZ - t,
          floorY,
          t,
          wallHeight,
          "wall",
          gaps,
        );
      } else {
        this.createWall(
          id,
          "z",
          bounds.maxX - t,
          bounds.minZ + t,
          bounds.maxZ - t,
          floorY,
          t,
          wallHeight,
          "wall",
          gaps,
        );
      }
    }

    // Above each doorway: drawn only, so the opening stays walkable.
    doors.forEach((door, index) => {
      const half = door.width / 2;
      const across =
        door.side === "n"
          ? [bounds.minZ, bounds.minZ + t]
          : door.side === "s"
            ? [bounds.maxZ - t, bounds.maxZ]
            : door.side === "w"
              ? [bounds.minX, bounds.minX + t]
              : [bounds.maxX - t, bounds.maxX];
      const horizontal = door.side === "n" || door.side === "s";

      // The wall above the door: solid from the top of the doorway up, so
      // nobody (on a prop, or jumping) passes through it.
      this.layout.walls.push({
        kind: "box",
        id: `${options.id}-lintel-${index + 1}`,
        role: "wall",
        minX: horizontal ? door.at - half : across[0],
        maxX: horizontal ? door.at + half : across[1],
        minZ: horizontal ? across[0] : door.at - half,
        maxZ: horizontal ? across[1] : door.at + half,
        bottom: floorY + DOOR_HEIGHT,
        height: floorY + wallHeight,
      });
    });

    if (options.roof !== false) {
      this.createRoofSection(
        `${options.id}-roof`,
        bounds,
        floorY + wallHeight + ROOF_THICKNESS,
      );
    }

    const room: RoomDefinition = {
      id: options.id,
      name: options.name,
      kind: "room",
      ...bounds,
      floorY,
      doors,
    };

    this.layout.rooms.push(room);

    return room;
  }

  // ----------------------------------------------------------------- roofs

  /**
   * A roof slab with its top at `top`. It is a real surface: you can walk on
   * it, and a character underneath is not blocked by it.
   */
  public createRoofSection(
    id: string,
    area: Bounds,
    top: number,
    thickness = ROOF_THICKNESS,
    hole?: Bounds,
  ): BoxSolid {
    const make = (name: string, part: Bounds): BoxSolid => ({
      kind: "box",
      id: name,
      role: "roof",
      ...part,
      bottom: top - thickness,
      height: top,
    });
    // With a hole (for a hatch) the slab is built from the pieces around it.
    const pieces: Bounds[] = hole
      ? [
          { ...area, maxX: hole.minX },
          { ...area, minX: hole.maxX },
          { ...area, minX: hole.minX, maxX: hole.maxX, maxZ: hole.minZ },
          { ...area, minX: hole.minX, maxX: hole.maxX, minZ: hole.maxZ },
        ].filter((p) => p.maxX - p.minX > 0.01 && p.maxZ - p.minZ > 0.01)
      : [area];
    const slabs = pieces.map((part, index) =>
      make(hole ? `${id}-${index + 1}` : id, part),
    );
    const slab = slabs[0];

    this.layout.platforms.push(...slabs);

    if (!this.layout.roofLevels.some((level) => Math.abs(level - top) < 1e-6)) {
      this.layout.roofLevels.push(top);
      this.layout.roofLevels.sort((a, b) => a - b);
    }

    return slab;
  }

  /**
   * A hatch in a roof, over a ladder's climb: the roof must have been built
   * with this hole. Shut it is solid like the roof; once opened (in the game) it
   * is a hole, and the ladder can pass.
   */
  public createHatch(
    id: string,
    ladderId: string,
    hole: Bounds,
    top: number,
    thickness = ROOF_THICKNESS,
  ): void {
    const bottom = top - thickness;

    this.layout.platforms.push({
      kind: "box",
      id,
      role: "hatch",
      ...hole,
      bottom,
      height: top,
    });
    this.layout.hatches.push({ id, ladderId, ...hole, bottom, top });

    const ladder = this.layout.ladders.find((l) => l.id === ladderId);

    if (ladder) {
      // The head must stay under the hatch: 1.8 m of body, a little to spare.
      ladder.hatch = { id, stopY: bottom - 1.85 };
    }
  }

  /**
   * A fixed slab set in a roof's opening, to be broken through later: solid
   * like the roof until the game opens it by id (`ArenaCollision.setOpen`).
   * Drawn by `ArenaBuilder`, which recognises its id (see `CeilingSlab`).
   */
  public createBreakableSlab(
    id: string,
    area: Bounds,
    top: number,
    thickness = ROOF_THICKNESS,
  ): void {
    this.layout.platforms.push({
      kind: "box",
      id,
      role: "roof",
      ...area,
      bottom: top - thickness,
      height: top,
    });
  }

  /**
   * A fixed grating set in a roof's opening: solid to stand on, drawn as open
   * bars (see `ArenaBuilder`, which recognises its `vent-grating-` id).
   */
  public createGrating(
    id: string,
    area: Bounds,
    top: number,
    thickness = ROOF_THICKNESS,
  ): void {
    this.layout.platforms.push({
      kind: "box",
      id,
      role: "catwalk",
      ...area,
      bottom: top - thickness,
      height: top,
    });
  }

  /** A narrow steel walkway hanging at `top`, with open ground or air beneath. */
  public createCatwalk(id: string, area: Bounds, top: number): BoxSolid {
    const slab: BoxSolid = {
      kind: "box",
      id,
      role: "catwalk",
      ...area,
      bottom: top - CATWALK_THICKNESS,
      height: top,
    };

    this.layout.platforms.push(slab);

    return slab;
  }

  // ----------------------------------------------------------------- steel

  /**
   * An I-beam column standing on a floor at (x, z), flush to the walls it sits
   * against. It is solid (a thin steel post), so it stops bodies like the wall
   * it hugs. `size` is the flange width.
   */
  public createSteelColumn(
    id: string,
    x: number,
    z: number,
    fromY: number,
    toY: number,
    size = 0.4,
    flangeAlong: "x" | "z" = "x",
  ): void {
    const half = size / 2;

    this.layout.steel.push({
      id,
      kind: "column",
      from: [x, fromY, z],
      to: [x, toY, z],
      profile: "i",
      width: size,
      depth: size,
      flangeAlong,
      solid: {
        kind: "box",
        id: `${id}-solid`,
        role: "machinery",
        minX: x - half,
        maxX: x + half,
        minZ: z - half,
        maxZ: z + half,
        bottom: fromY,
        height: toY,
      },
    });
  }

  /**
   * A drawn steel member (a beam, a brace, a truss chord): no collision, unless
   * `collide` is set, which registers a solid box round an axis-aligned member
   * (a ledge arm you can stand on and shoot at).
   */
  public createSteel(
    id: string,
    kind: SteelKind,
    from: Vec3,
    to: Vec3,
    profile: "i" | "box" = "i",
    width = 0.3,
    depth = 0.4,
    collide = false,
    shot = false,
  ): void {
    const member: SteelMember = { id, kind, from, to, profile, width, depth };

    // A member that stops shots and throws (never a body): its own blocks.
    if (shot) {
      this.addShotAlong(id, from, to, width, depth);
    }

    if (collide) {
      const alongX = Math.abs(to[0] - from[0]) >= Math.abs(to[2] - from[2]);
      const yMid = (from[1] + to[1]) / 2;

      member.solid = {
        kind: "box",
        id: `${id}-solid`,
        role: "machinery",
        minX: alongX ? Math.min(from[0], to[0]) : from[0] - width / 2,
        maxX: alongX ? Math.max(from[0], to[0]) : from[0] + width / 2,
        minZ: alongX ? from[2] - width / 2 : Math.min(from[2], to[2]),
        maxZ: alongX ? from[2] + width / 2 : Math.max(from[2], to[2]),
        bottom: yMid - depth / 2,
        height: yMid + depth / 2,
      };
    }

    this.layout.steel.push(member);
  }

  /**
   * A Warren truss under a flat roof: a top chord at the roof's underside, a
   * bottom chord `rise` below it, and diagonals zig-zagging between, with a post
   * at each end. Runs from `from` to `to` (same height), flush to what holds it.
   */
  public createTruss(
    id: string,
    from: Vec3,
    to: Vec3,
    rise: number,
    bays: number,
  ): void {
    const [x0, y0, z0] = from;
    const [x1, , z1] = to;
    const point = (t: number, y: number): Vec3 => [
      x0 + (x1 - x0) * t,
      y,
      z0 + (z1 - z0) * t,
    ];
    const bottom = y0 - rise;

    this.createSteel(`${id}-top`, "truss", from, to, "i", 0.28, 0.3);
    this.createSteel(
      `${id}-bottom`,
      "truss",
      point(0, bottom),
      point(1, bottom),
      "i",
      0.28,
      0.3,
    );
    this.createSteel(
      `${id}-post-a`,
      "truss",
      point(0, y0),
      point(0, bottom),
      "box",
      0.2,
      0.2,
    );
    this.createSteel(
      `${id}-post-b`,
      "truss",
      point(1, y0),
      point(1, bottom),
      "box",
      0.2,
      0.2,
    );

    for (let i = 0; i < bays; i++) {
      const a = i / bays;
      const b = (i + 1) / bays;
      const up = i % 2 === 0;

      this.createSteel(
        `${id}-diag-${i + 1}`,
        "truss",
        point(a, up ? bottom : y0),
        point(b, up ? y0 : bottom),
        "box",
        0.16,
        0.16,
      );
    }
  }

  /** A support column from `fromY` up to `toY` (a roof's underside). */
  public createColumn(
    id: string,
    x: number,
    z: number,
    fromY: number,
    toY: number,
    size = 0.6,
  ): BoxSolid {
    const column: BoxSolid = {
      kind: "box",
      id,
      role: "machinery",
      minX: x - size / 2,
      maxX: x + size / 2,
      minZ: z - size / 2,
      maxZ: z + size / 2,
      bottom: fromY,
      height: toY,
    };

    this.layout.walls.push(column);

    return column;
  }

  // ------------------------------------------------------------- corridors

  /**
   * A roofed passage with walls on its two long sides and open ends. `openings`
   * are doorways in the long walls. It is listed as a zone, not a room.
   */
  public createCorridor(
    id: string,
    name: string,
    area: Bounds,
    floorY: number,
    along: "x" | "z",
    options: { openings?: number[]; roof?: boolean; walled?: boolean } = {},
  ): Zone {
    const t = WALL_THICKNESS;
    const gaps = (options.openings ?? []).map((at) => ({
      from: at - DOOR_WIDTH / 2,
      to: at + DOOR_WIDTH / 2,
    }));

    // Walls that already belong to the rooms beside it are not built twice.
    for (const side of options.walled === false
      ? []
      : (["low", "high"] as const)) {
      if (along === "x") {
        const z = side === "low" ? area.minZ : area.maxZ - t;

        this.createWall(
          `${id}-wall-${side}`,
          "x",
          z,
          area.minX,
          area.maxX,
          floorY,
          t,
          ROOM_WALL_HEIGHT,
          "wall",
          gaps,
        );
      } else {
        const x = side === "low" ? area.minX : area.maxX - t;

        this.createWall(
          `${id}-wall-${side}`,
          "z",
          x,
          area.minZ,
          area.maxZ,
          floorY,
          t,
          ROOM_WALL_HEIGHT,
          "wall",
          gaps,
        );
      }
    }

    if (options.roof !== false) {
      this.createRoofSection(
        `${id}-roof`,
        area,
        floorY + ROOM_WALL_HEIGHT + ROOF_THICKNESS,
      );
    }

    return this.addZone("corridor", id, name, area, floorY);
  }

  // ------------------------------------------------------------ industrial

  /**
   * A simple graybox prop standing on a surface at `baseY`. Boxes are solid
   * (and only block someone standing on that surface, not a room below a roof).
   */
  public createIndustrialProp(
    kind: PropKind,
    id: string,
    x: number,
    z: number,
    baseY: number,
    along: "x" | "z" = "x",
    size?: { width?: number; depth?: number; height?: number },
  ): BoxSolid {
    const spec = PROP_SIZES[kind];
    const width = size?.width ?? spec.width;
    const depth = size?.depth ?? spec.depth;
    const height = size?.height ?? spec.height;
    const [sx, sz] = along === "x" ? [width, depth] : [depth, width];
    const prop: BoxSolid = {
      kind: "box",
      id,
      role: spec.role,
      minX: x - sx / 2,
      maxX: x + sx / 2,
      minZ: z - sz / 2,
      maxZ: z + sz / 2,
      bottom: baseY,
      height: baseY + height,
    };

    this.layout.walls.push(prop);

    return prop;
  }

  /**
   * A pile of building material (bags, bricks, rubble, boards, a brick
   * barricade) standing on a surface at `baseY`. Its pieces are drawn from the
   * layout's `piles`, and it stops a body with hidden boxes that follow them.
   * `touch` puts a side of the pile exactly on a wall or edge (no gap), the
   * way a pile is stacked against a wall; the others are as given.
   */
  public createPile(
    kind: PileKind,
    id: string,
    x: number,
    z: number,
    baseY: number,
    touch: Partial<{
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
    }> = {},
    /** The way a long pile (a wall of bags, a barricade) runs. */
    along: "x" | "z" = "x",
  ): PileDefinition {
    const built = buildPile(kind, id);
    // Shapes are built running along x; turn the whole thing to run along z.
    const shape =
      along === "x"
        ? built
        : {
            ...built,
            width: built.depth,
            depth: built.width,
            elements: built.elements.map((e) => ({
              ...e,
              x: e.z,
              z: e.x,
              sx: e.sz,
              sz: e.sx,
            })),
            boxes: built.boxes.map((b) => ({
              minX: b.minZ,
              maxX: b.maxZ,
              minZ: b.minX,
              maxZ: b.maxX,
              top: b.top,
            })),
          };
    let cx = x;
    let cz = z;

    // The outline of the whole pile: its first box spans it for most kinds; a
    // barricade's boxes together span its wall, plus the bricks fallen round it.
    const halfW = shape.width / 2;
    const halfD = shape.depth / 2;

    if (touch.minX !== undefined) cx = touch.minX + halfW;
    if (touch.maxX !== undefined) cx = touch.maxX - halfW;
    if (touch.minZ !== undefined) cz = touch.minZ + halfD;
    if (touch.maxZ !== undefined) cz = touch.maxZ - halfD;

    const solids: string[] = [];

    shape.boxes.forEach((b, index) => {
      const solidId = shape.boxes.length === 1 ? id : `${id}-${index + 1}`;

      this.layout.walls.push({
        kind: "box",
        id: solidId,
        role: "prop",
        hidden: true,
        minX: cx + b.minX,
        maxX: cx + b.maxX,
        minZ: cz + b.minZ,
        maxZ: cz + b.maxZ,
        bottom: baseY,
        height: baseY + b.top,
      });
      solids.push(solidId);
    });

    const pile: PileDefinition = {
      id,
      kind,
      x: cx,
      z: cz,
      baseY,
      elements: shape.elements,
      solids,
    };

    this.layout.piles.push(pile);

    return pile;
  }

  /**
   * Furniture and fittings for a room: pieces placed in world x and z (the
   * pile's own centre is the map's origin) and a hidden collision box for each
   * of the big things, `top` above `baseY`. Small items (tools, parts) are only
   * drawn.
   */
  public createFitting(
    id: string,
    baseY: number,
    elements: PileElement[],
    boxes: Array<{
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
      top: number;
      /** Underside above `baseY` (default: it stands on it): for a part that hangs. */
      bottom?: number;
      /** Parts that stop a shot (a framework); the box still stops a body. */
      frame?: FramePart[];
      /** Keep the box exactly as given (do not fit it to the drawn pieces). */
      exact?: boolean;
      /** What the solid is to a body (default a prop, which can be vaulted). */
      role?: PartRole;
    }>,
  ): PileDefinition {
    const solids: string[] = [];

    // Nothing sinks into the floor: a piece whose underside is a little below
    // the surface it stands on is lifted until it rests on it.
    for (const e of elements) {
      const [, hy] = halfExtents(e);
      const sink = hy - e.y;

      if (sink > 0.04 && sink < 0.4 && e.sy > 0.05) {
        e.y += sink;
      }
    }

    // The border is strict: a box is never bigger than what is drawn in it,
    // so a shot or a throw passes through what looks like an opening.
    const fitted: Array<{ box: (typeof boxes)[number]; id: string }> = [];

    boxes.forEach((given, index) => {
      const base = boxes.length === 1 ? id : `${id}-${index + 1}`;
      const parts =
        given.frame ||
        given.exact ||
        EXACT_FITTINGS.some((prefix) => id.startsWith(prefix))
          ? [given]
          : fitBoxToPieces(given, baseY, elements);

      // The first part keeps the box's own id, the rest are numbered after it.
      parts.forEach((part, k) =>
        fitted.push({ box: part, id: k === 0 ? base : `${base}+${k + 1}` }),
      );
    });

    closeSlivers(fitted.map((f) => f.box));

    fitted.forEach(({ box: b, id: solidId }) => {
      this.layout.walls.push({
        kind: "box",
        id: solidId,
        role: b.role ?? "prop",
        hidden: true,
        ...(b.frame
          ? {
              frame: b.frame.map((part) => ({
                ...part,
                minY: part.minY + baseY,
                maxY: part.maxY + baseY,
              })),
            }
          : {}),
        minX: b.minX,
        maxX: b.maxX,
        minZ: b.minZ,
        maxZ: b.maxZ,
        bottom: baseY + (b.bottom ?? 0),
        // A body standing on top needs 1.8 m under a 3.8 m ceiling: a piece of
        // furniture a body can climb onto is never 1.9 to 2.1 m, or it would
        // put a head into the roof and be thrown out. (Its drawing is unchanged.)
        height: baseY + (b.top > 1.9 && b.top <= 2.1 ? 1.9 : b.top),
      });
      solids.push(solidId);
    });

    const pile: PileDefinition = {
      id,
      kind: "fittings",
      x: 0,
      z: 0,
      baseY,
      elements,
      solids,
    };

    this.layout.piles.push(pile);

    return pile;
  }

  /**
   * A slanted glass cover along z: a row of panes tilted from `lowY` at x =
   * `lowX` up to `highY` at x = `highX`, on a steel frame (a rail along every
   * seam and a horizontal one at the top and bottom). Pane number `open`
   * (counted along z; or a list of them) is left out: an open pane to go through. The panes are
   * drawn tinted; their collision is a row of hidden slices that follow the
   * slope, so nobody walks through a closed pane.
   */
  public createGlassSlope(
    id: string,
    lowX: number,
    highX: number,
    lowY: number,
    highY: number,
    zFrom: number,
    zTo: number,
    panes: number,
    open: number | number[],
    solid = true,
  ): void {
    const openPanes = new Set(Array.isArray(open) ? open : [open]);
    const step = (zTo - zFrom) / panes;
    const rise = highY - lowY;
    const run = highX - lowX;

    for (let i = 0; i <= panes; i++) {
      const z = zFrom + step * i;

      this.createSteel(
        `${id}-rail-${i}`,
        "brace",
        [lowX, lowY, z],
        [highX, highY, z],
        "box",
        0.07,
        0.09,
      );
    }

    for (const [name, x, y] of [
      ["low", lowX, lowY],
      ["high", highX, highY],
    ] as const) {
      this.createSteel(
        `${id}-${name}`,
        "brace",
        [x, y, zFrom],
        [x, y, zTo],
        "box",
        0.09,
        0.11,
      );
    }

    for (let i = 0; i < panes; i++) {
      if (openPanes.has(i)) {
        continue;
      }

      const z0 = zFrom + step * i;
      const z1 = z0 + step;

      this.layout.panes.push({
        id: `${id}-pane-${i + 1}`,
        corners: [
          [lowX, lowY, z0],
          [highX, highY, z0],
          [highX, highY, z1],
          [lowX, lowY, z1],
        ],
      });

      // A cover that is only drawn has no collision at all.
      if (!solid) {
        continue;
      }

      // Collision: slices 0.4 m wide in x, each solid from where the pane is
      // lowest over it up to the roof (bottom is above any head below it).
      const slices = Math.max(1, Math.ceil(Math.abs(run) / 0.4));

      for (let k = 0; k < slices; k++) {
        const xa = lowX + (run * k) / slices;
        const xb = lowX + (run * (k + 1)) / slices;
        const bottom = lowY + (rise * k) / slices;

        this.layout.walls.push({
          kind: "box",
          id: `${id}-pane-${i + 1}-s${k + 1}`,
          role: "railing",
          glass: true,
          hidden: true,
          minX: Math.min(xa, xb),
          maxX: Math.max(xa, xb),
          minZ: z0,
          maxZ: z1,
          bottom,
          height: highY,
          blockTop: highY + 0.5,
        });
      }
    }
  }

  /** A short-range point light over a work area (or a focused floodlight). */
  public addLight(light: LightDefinition): void {
    this.layout.lights.push(light);
  }

  /** A pickup lying at (x, y, z) that adds to a player's utility. */
  public addPickup(pickup: PickupDefinition): void {
    this.layout.pickups.push(pickup);
  }

  /**
   * Makes a small drawn prop stop shots, throws and sight (not bodies): one
   * block from `bottom` to `top` above `baseY`.
   */
  public addShotBlock(
    id: string,
    baseY: number,
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    top: number,
    bottom = 0,
  ): void {
    (this.layout.shotSolids ??= []).push({
      kind: "box",
      id,
      role: "prop",
      hidden: true,
      minX,
      maxX,
      minZ,
      maxZ,
      bottom: baseY + bottom,
      height: baseY + top,
    });
  }

  /**
   * Makes a drawn straight member (a beam, a brace) stop shots, throws and
   * sight: one block for an axis-aligned one, a run of small blocks for a
   * diagonal (a single box round a diagonal would block the open air beside
   * it). `thick` is its size across, `high` its height.
   */
  public addShotAlong(
    id: string,
    from: Vec3,
    to: Vec3,
    thick: number,
    high: number,
  ): void {
    const dx = Math.abs(to[0] - from[0]);
    const dy = Math.abs(to[1] - from[1]);
    const dz = Math.abs(to[2] - from[2]);
    const axisAligned = [dx, dy, dz].filter((d) => d > 0.05).length <= 1;
    const solids = (this.layout.shotSolids ??= []);
    const box = (
      cx: number,
      cy: number,
      cz: number,
      hx: number,
      hy: number,
      hz: number,
      name: string,
    ): void => {
      solids.push({
        kind: "box",
        id: name,
        role: "prop",
        hidden: true,
        minX: cx - hx,
        maxX: cx + hx,
        minZ: cz - hz,
        maxZ: cz + hz,
        bottom: cy - hy,
        height: cy + hy,
      });
    };

    if (axisAligned) {
      box(
        (from[0] + to[0]) / 2,
        (from[1] + to[1]) / 2,
        (from[2] + to[2]) / 2,
        dx / 2 + (dx > 0.05 ? 0 : thick / 2),
        dy / 2 + (dy > 0.05 ? 0 : high / 2),
        dz / 2 + (dz > 0.05 ? 0 : thick / 2),
        `${id}-shot`,
      );

      return;
    }

    const size = Math.max(thick, high);
    const pieces = Math.max(2, Math.ceil(Math.hypot(dx, dy, dz) / size));

    for (let i = 0; i <= pieces; i++) {
      const t = i / pieces;

      box(
        from[0] + (to[0] - from[0]) * t,
        from[1] + (to[1] - from[1]) * t,
        from[2] + (to[2] - from[2]) * t,
        size / 2,
        size / 2,
        size / 2,
        `${id}-shot-${i}`,
      );
    }
  }

  /**
   * Makes every substantial piece of a drawn fitting stop shots, throws and
   * sight (never a body), each by its own shape: a piece that lies square to
   * the axes is one block round it; a turned one (a sloping pipe, a leaning
   * timber, a tilted panel, a fallen column), however little it is turned, is
   * cut across each of its wide sides into small blocks that follow it, so
   * the open air beside it stays open. Pieces shorter than
   * `minLength` or thinner across than `minThick` (wire, a pencil, a sheet of
   * paper) and soft cables are left out. `baseY` is the fitting's floor. A
   * block wholly inside one of `within` (the fitting's own solid collision
   * boxes, which stop a shot already) is left out. Returns how many blocks
   * were added.
   */
  public addShotBlocksAlong(
    id: string,
    baseY: number,
    elements: readonly PileElement[],
    {
      minLength = 0.35,
      minThick = 0.05,
      within = [] as readonly BoxSolid[],
    } = {},
  ): number {
    const solids = (this.layout.shotSolids ??= []);
    const before = solids.length;

    elements.forEach((e, i) => {
      if (e.shape === "cable") {
        return;
      }

      const sizes = [e.sx, e.sy, e.sz];
      const sorted = [...sizes].sort((a, b) => a - b);

      if (sorted[2] < minLength || sorted[1] < minThick) {
        return;
      }

      const m = rotationRows(e);
      const [hx0, hy0, hz0] = halfExtents(e);
      // How much bigger one box round the whole piece is than the piece.
      const overshoot = (8 * hx0 * hy0 * hz0) / (e.sx * e.sy * e.sz);
      // Cut it into cells across each of its own sides wider than `cell`, so
      // each cell's box stays close to it: a turned panel, slab or leaning
      // beam (even one turned only a few degrees) is covered by a run or a
      // sheet of small boxes that follow it, not one box round the lot. A
      // piece square to the axes (or near enough that one box hardly grows)
      // stays one box.
      let cell = Math.min(Math.max(sorted[0] * 1.5, 0.12), sorted[2] / 2);
      // (A side that still runs straight along a world axis, a panel's width
      // when it only leans over, is not cut: its cells' boxes would be the
      // same as one.)
      const square = [0, 1, 2].map(
        (c) => Math.max(...[0, 1, 2].map((r) => Math.abs(m[r][c]))) > 0.9995,
      );
      const counts = (): number[] =>
        overshoot < 1.25
          ? [1, 1, 1]
          : sizes.map((s, c) =>
              square[c] ? 1 : Math.max(1, Math.round(s / cell)),
            );

      // (A cap on blocks per piece: coarser cells for the very largest.)
      while (counts().reduce((a, b) => a * b, 1) > 160) {
        cell *= 1.25;
      }

      const [nx, ny, nz] = counts();
      const part: PileElement = {
        ...e,
        sx: e.sx / nx,
        sy: e.sy / ny,
        sz: e.sz / nz,
      };
      const [hx, hy, hz] = halfExtents(part);
      let k = 0;

      for (let a = 0; a < nx; a++) {
        for (let b = 0; b < ny; b++) {
          for (let c = 0; c < nz; c++) {
            // The cell's centre in the piece's own axes, then in the world.
            const u = ((a + 0.5) / nx - 0.5) * e.sx;
            const v = ((b + 0.5) / ny - 0.5) * e.sy;
            const w = ((c + 0.5) / nz - 0.5) * e.sz;
            const x = e.x + m[0][0] * u + m[0][1] * v + m[0][2] * w;
            const y = baseY + e.y + m[1][0] * u + m[1][1] * v + m[1][2] * w;
            const z = e.z + m[2][0] * u + m[2][1] * v + m[2][2] * w;

            if (
              within.some(
                (s) =>
                  x - hx >= s.minX &&
                  x + hx <= s.maxX &&
                  z - hz >= s.minZ &&
                  z + hz <= s.maxZ &&
                  y - hy >= (s.bottom ?? 0) &&
                  // (A line grazing a solid's top is let through: a piece in
                  // that band keeps its block.)
                  y + hy <= s.height - 0.03,
              )
            ) {
              continue;
            }

            solids.push({
              kind: "box",
              id: `${id}-shot-${i}-${k++}`,
              role: "prop",
              hidden: true,
              minX: x - hx,
              maxX: x + hx,
              minZ: z - hz,
              maxZ: z + hz,
              bottom: y - hy,
              height: y + hy,
            });
          }
        }
      }
    });

    return solids.length - before;
  }

  /**
   * Makes the larger pieces of a drawn fitting (a beam, a duct, a tray: any
   * piece 0.6 m or longer) stop shots, throws and sight, each as a block round
   * its own extent. `baseY` is the fitting's floor.
   */
  public addShotBlocksFor(
    id: string,
    baseY: number,
    elements: PileElement[],
    longest = 0.6,
  ): void {
    elements.forEach((e, i) => {
      const [hx, hy, hz] = halfExtents(e);

      if (Math.max(hx, hy, hz) * 2 < longest) {
        return;
      }

      (this.layout.shotSolids ??= []).push({
        kind: "box",
        id: `${id}-shot-${i}`,
        role: "prop",
        hidden: true,
        minX: e.x - hx,
        maxX: e.x + hx,
        minZ: e.z - hz,
        maxZ: e.z + hz,
        bottom: baseY + e.y - hy,
        height: baseY + e.y + hy,
      });
    });
  }

  /** A site plan poster on a wall. */
  public addPoster(poster: PosterDefinition): void {
    this.layout.posters.push(poster);
  }

  /** A puddle the current runs through. */
  public addElectricPuddle(puddle: ElectricPuddleDefinition): void {
    (this.layout.electricPuddles ??= []).push(puddle);
  }

  /** The switch that cuts the current. */
  public setPowerCutoff(cutoff: PowerCutoffDefinition): void {
    this.layout.powerCutoff = cutoff;
  }

  /** A drum with a fire burning in it (its mouth at `y`). */
  public addFireDrum(drum: FireDrumDefinition): void {
    (this.layout.fireDrums ??= []).push(drum);
  }

  /** Spray paint on a wall. */
  public addGraffiti(graffiti: GraffitiDefinition): void {
    (this.layout.graffiti ??= []).push(graffiti);
  }

  /** Police tape strung round a place. */
  public addTape(tape: TapeDefinition): void {
    (this.layout.tapes ??= []).push(tape);
  }

  /** The staircases defined so far (to dress their steps). */
  public getStairs(): readonly StairsDefinition[] {
    return this.layout.stairs;
  }

  /** A pool of spilled fuel that fire and blasts can set alight. */
  public addFuelSpill(spill: FuelSpillDefinition): void {
    (this.layout.fuelSpills ??= []).push(spill);
  }

  /** A generator with a filler cap at (x, y, z) that players can fuel. */
  public addGenerator(generator: GeneratorDefinition): void {
    this.layout.generators.push(generator);
  }

  /**
   * Builds something with `build`, then moves everything it added by `dz` along
   * z: its piles, collision boxes, platforms, lights, decals, posters and fire drums. For a
   * set of furnishings authored in one place that now belongs in another (the
   * Server room's racks, moved into the unified spawn room).
   */
  public translateZ(dz: number, build: () => void): void {
    const layout = this.layout;
    const before = {
      piles: layout.piles.length,
      walls: layout.walls.length,
      platforms: layout.platforms.length,
      lights: layout.lights.length,
      decals: layout.decals.length,
      posters: layout.posters.length,
      shotSolids: layout.shotSolids?.length ?? 0,
      fireDrums: layout.fireDrums?.length ?? 0,
    };

    build();

    // Every z in the item (a z, a minZ or maxZ, inside nested parts too).
    const shift = (value: unknown): void => {
      if (Array.isArray(value)) {
        value.forEach(shift);

        return;
      }

      if (value === null || typeof value !== "object") {
        return;
      }

      const item = value as Record<string, unknown>;

      for (const key of Object.keys(item)) {
        if (
          (key === "z" || key === "minZ" || key === "maxZ") &&
          typeof item[key] === "number"
        ) {
          item[key] = (item[key] as number) + dz;
        } else if (key !== "elements") {
          shift(item[key]);
        }
      }
    };

    // A pile's pieces are placed from its own origin: moving that moves all.
    layout.piles.slice(before.piles).forEach((pile) => {
      pile.z += dz;
    });

    for (const key of [
      "walls",
      "platforms",
      "lights",
      "decals",
      "posters",
    ] as const) {
      layout[key].slice(before[key]).forEach(shift);
    }

    (layout.shotSolids ?? []).slice(before.shotSolids).forEach(shift);
    (layout.fireDrums ?? []).slice(before.fireDrums).forEach(shift);
  }

  /** Sinks parts of the ground floor (see ArenaLayout.sunkenFloors). */
  public sinkFloor(areas: SunkenFloor[]): void {
    (this.layout.sunkenFloors ??= []).push(...areas);
  }

  /**
   * Builds something with `build`, then moves everything it added by `dy`
   * up (or down): its rooms' floors, piles, collision boxes (and their
   * frames), platforms, lights, decals, posters, fire drums, spray paint,
   * structural steel and broken concrete. For a part of the map authored on
   * a floor at 0 that really lies lower (the Ruins chamber, sunk below the
   * ground floor).
   */
  public translateY(dy: number, build: () => void): void {
    const layout = this.layout;
    const before = {
      rooms: layout.rooms.length,
      piles: layout.piles.length,
      walls: layout.walls.length,
      platforms: layout.platforms.length,
      lights: layout.lights.length,
      decals: layout.decals.length,
      posters: layout.posters.length,
      shotSolids: layout.shotSolids?.length ?? 0,
      fireDrums: layout.fireDrums?.length ?? 0,
      graffiti: layout.graffiti?.length ?? 0,
      steel: layout.steel.length,
      brokenConcrete: layout.brokenConcrete?.length ?? 0,
    };

    build();

    const box = (b: BoxSolid): void => {
      b.height += dy;
      b.bottom = (b.bottom ?? 0) + dy;

      if (b.base !== undefined) b.base += dy;
      if (b.blockTop !== undefined) b.blockTop += dy;

      for (const part of b.frame ?? []) {
        part.minY += dy;
        part.maxY += dy;
      }
    };

    layout.rooms.slice(before.rooms).forEach((r) => {
      r.floorY += dy;
    });
    layout.piles.slice(before.piles).forEach((pile) => {
      pile.baseY += dy;
    });

    for (const b of [
      ...layout.walls.slice(before.walls),
      ...layout.platforms.slice(before.platforms),
      ...(layout.shotSolids ?? []).slice(before.shotSolids),
    ]) {
      if (b.kind === "box") box(b);
    }

    layout.lights.slice(before.lights).forEach((l) => {
      l.y += dy;

      if (l.target) l.target.y += dy;
    });

    for (const item of [
      ...layout.decals.slice(before.decals),
      ...layout.posters.slice(before.posters),
      ...(layout.fireDrums ?? []).slice(before.fireDrums),
      ...(layout.graffiti ?? []).slice(before.graffiti),
    ]) {
      item.y += dy;
    }

    layout.steel.slice(before.steel).forEach((member) => {
      member.from = [member.from[0], member.from[1] + dy, member.from[2]];
      member.to = [member.to[0], member.to[1] + dy, member.to[2]];

      // (A column's solid is also among the walls it was pushed to, or not:
      // move it here only if it is not one of those, so it moves once.)
      if (member.solid && !layout.walls.includes(member.solid)) {
        box(member.solid);
      }
    });

    const rust = (bars: Array<[number, number, number, number, number, number]>): void => {
      for (const bar of bars) {
        bar[1] += dy;
        bar[4] += dy;
      }
    };

    (layout.brokenConcrete ?? []).slice(before.brokenConcrete).forEach((def) => {
      if (def.kind === "column") {
        def.bottom += dy;
        def.top += dy;

        for (const b of def.breaks) {
          b.y0 += dy;
          b.y1 += dy;
        }
      } else {
        def.y0 += dy;
        def.y1 += dy;
      }

      rust(def.rust);
    });
  }

  /** A flat mark on a floor (drawn only), such as oil or a faded line. */
  public addDecal(decal: DecalDefinition): void {
    this.layout.decals.push(decal);
  }

  /**
   * Re-dresses a railing or low barrier as a stack of pipes or as brick without moving it.
   * It keeps its footprint and its body-blocking height (a railing still
   * cannot be vaulted); what changes is what is drawn, and the drawn height
   * where bricks are missing (shots, grenades and sight follow the drawn
   * profile, so a gap in the top is a real gap). Collision slices are hidden
   * copies of the original with the new heights.
   */
  public restyleBarrier(id: string, style: BarrierStyle): void {
    const solid = this.removeSolid(id);
    const alongX = solid.maxX - solid.minX >= solid.maxZ - solid.minZ;
    const length = alongX ? solid.maxX - solid.minX : solid.maxZ - solid.minZ;
    const thick = alongX ? solid.maxZ - solid.minZ : solid.maxX - solid.minX;
    const base = solid.base ?? solid.bottom ?? 0;
    const rise = solid.height - base;
    const shape = buildBarrierShape(style, id, length, thick, rise);
    const cx = (solid.minX + solid.maxX) / 2;
    const cz = (solid.minZ + solid.maxZ) / 2;
    const lo = alongX ? solid.minX : solid.minZ;
    const solids: string[] = [];

    // The pieces are built along x: turn them to run along z when it does
    // (mirrored across the diagonal, so the columns of the collision line up).
    // A pipe is a cylinder along its own x: it is turned a quarter instead of
    // swapping its sizes.
    const elements = shape.elements.map((e) =>
      alongX
        ? e
        : e.shape === "pipe" || e.shape === "cable"
          ? { ...e, x: e.z, z: e.x, ry: Math.PI / 2 - e.ry }
          : { ...e, x: e.z, z: e.x, sx: e.sz, sz: e.sx },
    );

    shape.boxes.forEach((b, index) => {
      const a = lo + (length / 2 + b.minX);
      const z = lo + (length / 2 + b.maxX);
      const sliceId = shape.boxes.length === 1 ? id : `${id}~${index + 1}`;

      this.layout.walls.push({
        ...solid,
        id: sliceId,
        hidden: true,
        minX: alongX ? a : solid.minX,
        maxX: alongX ? z : solid.maxX,
        minZ: alongX ? solid.minZ : a,
        maxZ: alongX ? solid.maxZ : z,
        height: base + b.top,
      });
      solids.push(sliceId);
    });

    this.layout.piles.push({
      id: `${id}-${style.startsWith("brick") ? "brick" : style}`,
      kind: style === "pipes" ? "pipes" : "barricade",
      x: cx,
      z: cz,
      baseY: base,
      elements,
      solids,
    });
  }

  /** Takes a prop or wall out of the layout (to put a pile or a broken piece in its place). */
  public removeSolid(id: string): BoxSolid {
    const index = this.layout.walls.findIndex((w) => w.id === id);

    if (index < 0) {
      throw new Error(`No wall or prop called ${id}`);
    }

    return this.layout.walls.splice(index, 1)[0];
  }

  /**
   * Gives a barrier a smoothly wavy top: `shareAt(t)` (t from 0 at the low end
   * to 1 at the high end of its long side) is its height as a share of the
   * original, never below `minRise` metres. It is drawn as one curved mesh, and
   * its collision is a row of thin hidden slices under the same curve, so a
   * body, a shot and a grenade all meet the top where it is drawn.
   */
  public curveSolid(
    id: string,
    shareAt: (t: number) => number,
    minRise = 0.55,
  ): void {
    const solid = this.removeSolid(id);
    const alongX = solid.maxX - solid.minX >= solid.maxZ - solid.minZ;
    const base = solid.base ?? solid.bottom ?? 0;
    const rise = solid.height - base;
    const length = alongX ? solid.maxX - solid.minX : solid.maxZ - solid.minZ;
    const lo = alongX ? solid.minX : solid.minZ;
    const samples = Math.max(8, Math.ceil(length / 0.1)) + 1;
    const floor = Math.min(minRise, rise);
    const heights: number[] = [];

    for (let i = 0; i < samples; i++) {
      const share = shareAt(i / (samples - 1));

      heights.push(base + Math.min(rise, Math.max(rise * share, floor)));
    }

    // Collision: slices about 40 cm wide, each as high as the curve's highest
    // point over it (a body never stands inside the drawn barrier).
    const slices = Math.max(1, Math.ceil(length / 0.4));

    for (let k = 0; k < slices; k++) {
      const from = Math.floor((k / slices) * (samples - 1));
      const to = Math.ceil(((k + 1) / slices) * (samples - 1));
      const a = lo + (length * k) / slices;
      const b = lo + (length * (k + 1)) / slices;

      this.layout.walls.push({
        ...solid,
        id: `${id}~${k + 1}`,
        hidden: true,
        minX: alongX ? a : solid.minX,
        maxX: alongX ? b : solid.maxX,
        minZ: alongX ? solid.minZ : a,
        maxZ: alongX ? solid.maxZ : b,
        height: Math.max(...heights.slice(from, to + 1)),
      });
    }

    this.layout.curves.push({
      id,
      minX: solid.minX,
      maxX: solid.maxX,
      minZ: solid.minZ,
      maxZ: solid.maxZ,
      base,
      alongX,
      heights,
    });
  }

  /**
   * Breaks a wall or a block: it becomes `profile.length` slices side by side
   * along its long side, each as high as `profile` says (a share of its height
   * above where it stands, 1 = unbroken). A slice is never lower than
   * `minRise` metres above its base, so a broken wall stays a wall: too tall to
   * vault or jump, and nothing opens through it. The collision is the slices:
   * what is missing is not in the way.
   */
  public breakSolid(id: string, profile: number[], minRise = 1.7): void {
    const solid = this.removeSolid(id);
    const alongX = solid.maxX - solid.minX >= solid.maxZ - solid.minZ;
    const base = solid.base ?? solid.bottom ?? 0;
    const rise = solid.height - base;
    const length = alongX ? solid.maxX - solid.minX : solid.maxZ - solid.minZ;
    const lo = alongX ? solid.minX : solid.minZ;

    profile.forEach((share, index) => {
      const a = lo + (length * index) / profile.length;
      const b = lo + (length * (index + 1)) / profile.length;
      const top = base + Math.max(rise * share, Math.min(minRise, rise));

      this.layout.walls.push({
        ...solid,
        id: `${id}~${index + 1}`,
        minX: alongX ? a : solid.minX,
        maxX: alongX ? b : solid.maxX,
        minZ: alongX ? solid.minZ : a,
        maxZ: alongX ? solid.maxZ : b,
        height: top,
      });
    });
  }

  /**
   * A water tank on a steel stand, standing on a surface at `baseY`. It is one
   * solid cylinder, as wide as the tank and as tall as the stand, the tank and
   * its domed lid together (`height`).
   */
  public createTank(
    id: string,
    x: number,
    z: number,
    baseY: number,
    radius = 1.6,
    height = 4.4,
  ): void {
    this.layout.pillars.push({
      kind: "cylinder",
      id,
      x,
      z,
      radius,
      height: baseY + height,
      bottom: baseY,
    });
  }

  /** A drawn-only part (a pipe, a duct, a truss) that nothing collides with. */
  public createOverhead(
    id: string,
    area: Bounds,
    bottom: number,
    top: number,
    material: OverheadMaterial,
  ): void {
    this.layout.overheads.push({ id, material, ...area, bottom, top });
  }

  /**
   * A strong overhead beam a later hanging system can use: drawn as a steel
   * beam, and recorded as data. Nothing hangs from it yet.
   */
  public createHangZone(
    id: string,
    name: string,
    x: number,
    z: number,
    y: number,
    axis: "x" | "z",
    length: number,
    floorY = 0,
  ): void {
    const half = length / 2;
    const w = 0.18;

    this.layout.hangZones.push({ id, name, x, z, y, axis, length, floorY });
    this.createOverhead(
      `${id}-beam`,
      axis === "x"
        ? { minX: x - half, maxX: x + half, minZ: z - w, maxZ: z + w }
        : { minX: x - w, maxX: x + w, minZ: z - half, maxZ: z + half },
      y,
      y + 0.4,
      "steel",
    );
    // The hanger: a plate bolted flat under the beam and a short hook rod, so
    // the hang point is visibly part of the beam.
    this.createSteel(
      `${id}-plate`,
      "support",
      [x, y, z],
      [x, y - 0.1, z],
      "box",
      0.5,
      0.5,
    );
    this.createSteel(
      `${id}-hook`,
      "support",
      [x, y - 0.1, z],
      [x, y - 0.45, z],
      "box",
      0.07,
      0.07,
    );
  }

  /**
   * A framed glass panel that fills an opening in a roof (a skylight): it holds
   * you up like the roof beside it, so the roofline stays continuous. The
   * steel frame runs round its edge, and `mullions` bars cross it.
   */
  public createGlassSkylight(
    id: string,
    area: Bounds,
    top: number,
    thickness = ROOF_THICKNESS,
    mullions = 1,
    across: "x" | "z" = "x",
  ): void {
    this.layout.platforms.push({
      kind: "box",
      id,
      role: "roof",
      glass: true,
      ...area,
      base: top - 0.1,
      bottom: top - thickness,
      height: top,
    });

    const y = top - 0.06;
    const edge = (name: string, a: Vec3, b: Vec3): void =>
      this.createSteel(`${id}-frame-${name}`, "beam", a, b, "i", 0.16, 0.12);

    edge(
      "n",
      [area.minX, y, area.minZ + 0.08],
      [area.maxX, y, area.minZ + 0.08],
    );
    edge(
      "s",
      [area.minX, y, area.maxZ - 0.08],
      [area.maxX, y, area.maxZ - 0.08],
    );
    edge(
      "w",
      [area.minX + 0.08, y, area.minZ],
      [area.minX + 0.08, y, area.maxZ],
    );
    edge(
      "e",
      [area.maxX - 0.08, y, area.minZ],
      [area.maxX - 0.08, y, area.maxZ],
    );

    for (let i = 1; i <= mullions; i++) {
      const t = i / (mullions + 1);

      if (across === "x") {
        const z = area.minZ + (area.maxZ - area.minZ) * t;

        edge(`m${i}`, [area.minX, y, z], [area.maxX, y, z]);
      } else {
        const x = area.minX + (area.maxX - area.minX) * t;

        edge(`m${i}`, [x, y, area.minZ], [x, y, area.maxZ]);
      }
    }
  }

  /**
   * A glass barrier along an edge: a pane that stops bodies like a railing (and
   * is no thicker than one), a steel top rail and a post every few metres. It
   * leaves the openings in `gaps` (a ladder's exit) bare.
   */
  public createGlassBarrier(
    id: string,
    axis: "x" | "z",
    at: number,
    from: number,
    to: number,
    floorY: number,
    gaps: Gap[] = [],
    height = 1.3,
  ): void {
    this.createWall(
      id,
      axis,
      at,
      from,
      to,
      floorY,
      0.1,
      height,
      "railing",
      gaps,
      true,
    );

    const cuts = [...gaps].sort((a, b) => a.from - b.from);
    const runs: Array<[number, number]> = [];
    let cursor = from;

    for (const gap of cuts) {
      if (gap.from > cursor) runs.push([cursor, gap.from]);
      cursor = Math.max(cursor, gap.to);
    }

    if (cursor < to) runs.push([cursor, to]);

    const point = (along: number, y: number): Vec3 =>
      axis === "x" ? [along, y, at + 0.05] : [at + 0.05, y, along];

    runs.forEach(([a, b], run) => {
      this.createSteel(
        `${id}-rail-${run + 1}`,
        "beam",
        point(a, floorY + height),
        point(b, floorY + height),
        "box",
        0.12,
        0.08,
      );

      const posts = Math.max(1, Math.round((b - a) / 3));

      for (let i = 0; i <= posts; i++) {
        const along = a + ((b - a) * i) / posts;

        this.createSteel(
          `${id}-post-${run + 1}-${i + 1}`,
          "column",
          point(along, floorY),
          point(along, floorY + height),
          "box",
          0.12,
          0.12,
        );
      }
    });
  }

  // ------------------------------------------------------- vertical routes

  public createStaircase(stairs: StairsDefinition): void {
    this.layout.stairs.push(stairs);
  }

  /**
   * A ladder up a vertical face. Climbing is not built yet; the ladder is
   * drawn, and its approach and exit points mark where a player will start and
   * finish. Add it before the railings so they leave a gap for it.
   */
  public createLadder(options: LadderOptions): LadderDefinition {
    const { normal, face, along, topY } = options;
    const sign = normal.startsWith("+") ? 1 : -1;
    const faceIsX = normal.endsWith("x");
    const place = (offset: number): { x: number; z: number } =>
      faceIsX
        ? { x: face + sign * offset, z: along }
        : { x: along, z: face + sign * offset };
    const ladder: LadderDefinition = {
      id: options.id,
      ...place(LADDER_OFFSET),
      normal,
      width: LADDER_WIDTH,
      bottomY: options.bottomY ?? 0,
      topY,
      approach: place(0.9),
      exit: place(-0.7),
      secret: options.secret,
    };

    this.layout.ladders.push(ladder);

    return ladder;
  }

  /** Marks an existing edge as a climb: `fromY` is the lower floor, `topY` the ledge. */
  public declareLedge(
    id: string,
    area: Bounds,
    fromY: number,
    topY: number,
  ): void {
    this.layout.ledges.push({ id, fromY, topY, ...area });
  }

  /** A low step to climb onto, standing on a floor at `fromY`. */
  public createLedge(
    id: string,
    bounds: Bounds,
    fromY: number,
    rise: number,
  ): LedgeDefinition {
    this.layout.platforms.push({
      kind: "box",
      id,
      role: "ledge",
      ...bounds,
      base: fromY,
      bottom: fromY,
      height: fromY + rise,
    });

    const ledge: LedgeDefinition = {
      id,
      fromY,
      topY: fromY + rise,
      ...bounds,
    };

    this.layout.ledges.push(ledge);

    return ledge;
  }
}

/** A rectangle from its corners, in any order. */
export function bounds(x0: number, x1: number, z0: number, z1: number): Bounds {
  return {
    minX: Math.min(x0, x1),
    maxX: Math.max(x0, x1),
    minZ: Math.min(z0, z1),
    maxZ: Math.max(z0, z1),
  };
}
