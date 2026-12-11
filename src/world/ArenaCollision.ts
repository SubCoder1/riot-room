import {
  ARENA_HALF_Z,
  ARENA_MAX_X,
  ARENA_MIN_X,
  allSolids,
  groundBase,
  type ArenaLayout,
  type BoxSolid,
  type RampSolid,
  type Solid,
} from "./ArenaLayout";
import { ARENA_LAYOUT } from "./UpperFloorMap";

/** The tallest ledge a walking character steps up without jumping. */
export const STEP_UP = 0.45;

/** Parts a character vaults over: no floors, ledges or roofs. */
const VAULT_ROLES: ReadonlySet<string> = new Set([
  "wall",
  "railing",
  "prop",
  "machinery",
]);
const VAULT_MAX_RISE = 1.45;
const VAULT_MAX_DEPTH = 1.7;
/** At the top of a vault the feet are this far below the obstacle's top (the hips are over it). */
export const VAULT_SINK = 0.4;

export interface VaultPlan {
  /** Drawn top of the obstacle. */
  topY: number;
  /** Distances from the start (centre) to the obstacle's near and far edges. */
  near: number;
  far: number;
  /** Horizontal distance from the start to the landing. */
  distance: number;
  landFeet: number;
  /** Feet height at the end of the vault (the landing, or a little lower than the top). */
  endFeet: number;
  /** Feet height at the top of the arc. */
  clearFeet: number;
}

/**
 * How much clear height a standing character needs. A solid whose underside is
 * higher than the head (feet + this) is overhead, not in the way: a balcony
 * hanging over the arena, a roof over a room, a beam over a deck.
 */
export const HEADROOM = 1.8;
/** The height a crouching body needs overhead (m): it can duck under a half-lowered shutter. */
export const CROUCH_HEADROOM = 1.1;

/** Walking down stairs or a ramp keeps the feet glued to the surface up to this drop. */
export const SNAP_DOWN = 0.4;

/**
 * How close the body's centre may get to scenery. The head/camera reach about
 * 0.4 m ahead of the centre (more when sprinting and looking down) and a fist
 * about 0.46 m, so this keeps both outside walls and cover.
 */
export const PLAYER_RADIUS = 0.5;

const NO_SURFACE = Number.NEGATIVE_INFINITY;

/** A wall, railing or post narrower than this (m) is not a surface to stand on. */
const THIN_TOP = 0.85;

/** A machinery box taller than this (m) counts as a post, not a step. */
const TALL_POST = 1.4;

/** Spatial lookup: cells of this size, and the furthest a query can reach past a solid's edge. */
/** How far a wedged body may be moved to free it (m). */
const FREE_SPOT_REACH = 1.5;

const CELL_SIZE = 4;
const CELL_REACH = 1;
const CELL_OFFSET = 64;
const CELL_STRIDE = 256;
/**
 * The shot-stopping props' own cells, finer than the solids' (every drawn
 * piece of a room's furnishings has its blocks, thousands to a room): a line's
 * sample looks only at the few beside it.
 */
const SHOT_CELL_SIZE = 1;
/** A cell with no shot-stopping props in it. */
const NO_PROPS: readonly BoxSolid[] = [];

/** Horizontal distance from (x, z) to a rectangle (0 when inside). */
function distanceToRect(
  x: number,
  z: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): number {
  const dx = Math.max(minX - x, 0, x - maxX);
  const dz = Math.max(minZ - z, 0, z - maxZ);

  return Math.hypot(dx, dz);
}

/** Where along A to B (0 to 1) the line first enters a box: 1 if it does not. */
function entry(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
): number {
  let from = 0;
  let to = 1;

  for (let axis = 0; axis < 3; axis++) {
    const a = axis === 0 ? ax : axis === 1 ? ay : az;
    const d = (axis === 0 ? bx : axis === 1 ? by : bz) - a;
    const low = axis === 0 ? minX : axis === 1 ? minY : minZ;
    const high = axis === 0 ? maxX : axis === 1 ? maxY : maxZ;

    if (d === 0) {
      if (a < low || a > high) {
        return 1;
      }

      continue;
    }

    const near = ((d > 0 ? low : high) - a) / d;
    const far = ((d > 0 ? high : low) - a) / d;

    from = Math.max(from, near);
    to = Math.min(to, far);

    if (from > to) {
      return 1;
    }
  }

  return from;
}

function rampHeightAt(ramp: RampSolid, x: number, z: number): number {
  const cx = Math.min(Math.max(x, ramp.minX), ramp.maxX);
  const cz = Math.min(Math.max(z, ramp.minZ), ramp.maxZ);
  const sign = ramp.direction.startsWith("+") ? 1 : -1;
  const alongX = ramp.direction.endsWith("x");
  const low = alongX
    ? sign > 0
      ? ramp.minX
      : ramp.maxX
    : sign > 0
      ? ramp.minZ
      : ramp.maxZ;
  const length = alongX ? ramp.maxX - ramp.minX : ramp.maxZ - ramp.minZ;
  const along = alongX ? cx : cz;
  const t = Math.min(Math.max(((along - low) * sign) / length, 0), 1);

  return t * ramp.height;
}

/**
 * Collision for the arena. It works on the same layout the meshes are built
 * from. Everything is a height field over (x, z): the floor is 0, platforms and
 * cover are flat tops, ramps are inclined, and a character can walk onto a
 * surface at most STEP_UP above its feet. Anything taller is a wall until the
 * character is high enough (by jumping) to land on top of it.
 */
export class ArenaCollision {
  public readonly minX = ARENA_MIN_X;
  public readonly maxX = ARENA_MAX_X;
  public readonly halfZ = ARENA_HALF_Z;

  private readonly solids: Solid[];
  /** Props that stop shots and throws but never a body (see ArenaLayout.shotSolids). */
  private readonly shotSolids: BoxSolid[];
  /** The same, sorted into the cells they cover (a point test looks in one cell). */
  private readonly shotCells = new Map<number, BoxSolid[]>();

  /** Boxes whose edges a line meets exactly (see `BoxSolid.sharp`). */
  private readonly sharp: readonly BoxSolid[];

  /** Solids that are open (a hatch that has been opened): they are not there. */
  private readonly opened = new Set<Solid>();

  /**
   * The roof pieces around a hatch hole, with the hole and the hatch panel:
   * a body whose centre is over an open hole drops through it instead of
   * being pushed out by the hole's edges (the hole is narrower than a body).
   */
  private readonly holeEdges = new Map<
    Solid,
    { minX: number; maxX: number; minZ: number; maxZ: number; panel: Solid }
  >();

  /** Walls, railings, posts and lids too narrow to stand on: they block, but are no floor. */
  private readonly thin = new Set<Solid>();

  /**
   * The steps of every flight, with the way it rises: a flight is climbed from
   * its low end only, never from the side (or from behind a wall beside it).
   */
  private readonly stepInfo = new Map<
    Solid,
    { alongX: boolean; sign: number; min: number; max: number }
  >();

  /** Solids sorted into coarse square cells, so a query only looks at its neighbours. */
  private readonly cells = new Map<number, Solid[]>();

  /** Solids that are not boxes or ramps (always checked). */
  private readonly loose: Solid[] = [];

  /** Where the ground lies below 0 (the sunk Ruins chamber). */
  private readonly sunken: Pick<ArenaLayout, "sunkenFloors">;

  constructor(layout: ArenaLayout = ARENA_LAYOUT) {
    this.solids = allSolids(layout);
    this.sharp = this.solids.filter(
      (s): s is BoxSolid => s.kind === "box" && s.sharp === true,
    );
    this.sunken = { sunkenFloors: layout.sunkenFloors ?? [] };
    this.shotSolids = layout.shotSolids ?? [];

    for (const prop of this.shotSolids) {
      for (
        let j = this.shotCellIndex(prop.minZ);
        j <= this.shotCellIndex(prop.maxZ);
        j++
      ) {
        for (
          let i = this.shotCellIndex(prop.minX);
          i <= this.shotCellIndex(prop.maxX);
          i++
        ) {
          const key = j * CELL_STRIDE + i;
          const list = this.shotCells.get(key);

          if (list) {
            list.push(prop);
          } else {
            this.shotCells.set(key, [prop]);
          }
        }
      }
    }

    for (const solid of this.solids) {
      // Walls, railings, hatch lids and tall posts too narrow to stand on. A low
      // box (a console, a maintenance box) is a step, however narrow it is.
      const standsTall =
        solid.kind === "box" &&
        solid.height - (solid.bottom ?? 0) > TALL_POST &&
        solid.role === "machinery";

      if (
        solid.kind === "box" &&
        (solid.role === "wall" ||
          solid.role === "railing" ||
          solid.role === "hatch" ||
          standsTall) &&
        Math.min(solid.maxX - solid.minX, solid.maxZ - solid.minZ) < THIN_TOP
      ) {
        this.thin.add(solid);
      }
    }

    for (const stairs of layout.stairs) {
      const info = {
        alongX: stairs.direction.endsWith("x"),
        sign: stairs.direction.startsWith("+") ? 1 : -1,
        min: stairs.crossMin,
        max: stairs.crossMax,
      };

      for (const solid of this.solids) {
        if (solid.id.startsWith(`${stairs.id}-step`)) {
          this.stepInfo.set(solid, info);
        }
      }
    }

    // An opened hatch's lid is there only while the hatch is open.
    for (const hatch of layout.hatches) {
      const lid = this.solids.find((s) => s.id === `${hatch.id}-lid`);

      if (lid) {
        this.opened.add(lid);
      }
    }

    for (const hatch of layout.hatches) {
      const panel = this.solids.find((s) => s.id === hatch.id);

      if (!panel) {
        continue;
      }

      for (const solid of this.solids) {
        if (
          solid.kind === "box" &&
          solid !== panel &&
          // The roof pieces round the hole, and the lid standing at its edge.
          (solid.id === `${hatch.id}-lid` ||
            Math.abs(solid.height - hatch.top) < 1e-6) &&
          solid.minX <= hatch.maxX + 0.02 &&
          solid.maxX >= hatch.minX - 0.02 &&
          solid.minZ <= hatch.maxZ + 0.02 &&
          solid.maxZ >= hatch.minZ - 0.02
        ) {
          this.holeEdges.set(solid, { ...hatch, panel });
        }
      }
    }

    for (const solid of this.solids) {
      if (solid.kind === "cylinder") {
        this.loose.push(solid);

        continue;
      }

      const i0 = this.cellIndex(solid.minX - CELL_REACH);
      const i1 = this.cellIndex(solid.maxX + CELL_REACH);
      const j0 = this.cellIndex(solid.minZ - CELL_REACH);
      const j1 = this.cellIndex(solid.maxZ + CELL_REACH);

      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const key = j * CELL_STRIDE + i;
          const list = this.cells.get(key);

          if (list) {
            list.push(solid);
          } else {
            this.cells.set(key, [solid]);
          }
        }
      }
    }
  }

  private cellIndex(v: number): number {
    return Math.floor(v / CELL_SIZE) + CELL_OFFSET;
  }

  private shotCellIndex(v: number): number {
    return Math.floor(v / SHOT_CELL_SIZE) + CELL_OFFSET;
  }

  /**
   * The solids that can reach (x, z) within `margin` (at most CELL_REACH). Every
   * query is a point lookup in a cell, so the cost no longer grows with the map.
   */
  private near(x: number, z: number, margin: number): Solid[] {
    if (margin > CELL_REACH) {
      return this.solids;
    }

    const list = this.cells.get(
      this.cellIndex(z) * CELL_STRIDE + this.cellIndex(x),
    );

    if (!list) {
      return this.loose;
    }

    if (!this.loose.length) {
      return list;
    }

    // (The cell's solids and the loose ones, joined once and kept: joined
    // anew on every query, a line's test made an array every 10 cm of it.)
    let joined = this.withLoose.get(list);

    if (!joined) {
      joined = [...list, ...this.loose];
      this.withLoose.set(list, joined);
    }

    return joined;
  }

  /** Each cell's solids with the loose ones after them (see `near`). */
  private readonly withLoose = new Map<Solid[], Solid[]>();

  /**
   * The underside of the lowest solid over (x, z) that starts at or above
   * `headY`: the ceiling a rising head would hit (Infinity if there is none).
   * Anything already open (a hatch) is not there.
   */
  public ceilingHeight(
    x: number,
    z: number,
    headY: number,
    radius: number,
  ): number {
    let lowest = Number.POSITIVE_INFINITY;

    for (const solid of this.near(x, z, radius)) {
      const bottom = this.solidBottom(solid);

      if (
        bottom >= headY - 0.02 &&
        bottom < lowest &&
        this.solidHeight(solid, x, z, radius) > NO_SURFACE
      ) {
        lowest = bottom;
      }
    }

    return lowest;
  }

  /**
   * Counts the times something solid has come or gone (a hatch, a door, a
   * barrel), so that whatever keeps an answer about the world knows to ask
   * again. A door sliding (its `bottom` or `height` changed in place) is not
   * counted: a kept answer must also run out by itself.
   */
  public get changes(): number {
    return this.changeCount;
  }

  private changeCount = 0;

  /**
   * Adds a solid that is not part of the layout: a door or shutter that moves.
   * The caller changes its `bottom` or `height` as it moves and switches it on
   * and off with `setSolidActive`. Only its footprint is fixed.
   */
  public addMovable(solid: BoxSolid): void {
    this.changeCount++;
    this.solids.push(solid);
    // (A cell's list changes: its joined copy is made again when next asked.)
    this.withLoose.clear();

    for (
      let j = this.cellIndex(solid.minZ - CELL_REACH);
      j <= this.cellIndex(solid.maxZ + CELL_REACH);
      j++
    ) {
      for (
        let i = this.cellIndex(solid.minX - CELL_REACH);
        i <= this.cellIndex(solid.maxX + CELL_REACH);
        i++
      ) {
        const key = j * CELL_STRIDE + i;
        const list = this.cells.get(key);

        if (list) {
          list.push(solid);
        } else {
          this.cells.set(key, [solid]);
        }
      }
    }

    if (
      solid.role === "wall" &&
      Math.min(solid.maxX - solid.minX, solid.maxZ - solid.minZ) < THIN_TOP
    ) {
      this.thin.add(solid);
    }
  }

  /** Switches a movable solid on or off (off: it is not there). */
  public setSolidActive(solid: BoxSolid, active: boolean): void {
    // (Told every frame for the doors: only a change counts.)
    if (active === this.opened.has(solid)) {
      this.changeCount++;
    }

    if (active) {
      this.opened.delete(solid);
    } else {
      this.opened.add(solid);
    }
  }

  /** Opens or shuts a solid by id (a hatch). Returns false if there is no such solid. */
  public setOpen(id: string, open: boolean): boolean {
    const solid = this.solids.find((s) => s.id === id);

    if (!solid) {
      return false;
    }

    // The lid stands up exactly when the panel leaves the roof.
    const lid = this.solids.find((s) => s.id === `${id}-lid`);

    if (
      this.opened.has(solid) !== open ||
      (lid && this.opened.has(lid) === open)
    ) {
      this.changeCount++;
    }

    if (lid) {
      if (open) {
        this.opened.delete(lid);
      } else {
        this.opened.add(lid);
      }
    }

    if (open) {
      this.opened.add(solid);
    } else {
      this.opened.delete(solid);
    }

    return true;
  }

  /** Underside of a solid: 0 for the usual column from the ground, higher for anything overhead. */
  private solidBottom(solid: Solid): number {
    return solid.kind === "ramp" ? 0 : (solid.bottom ?? 0);
  }

  /**
   * Does `solid` get in the way of a body of `margin` at (x, z)? Its top must be
   * above `topLimit` (not something to step onto) and its underside below
   * `headTop` (not overhead).
   */
  private obstructs(
    solid: Solid,
    x: number,
    z: number,
    margin: number,
    topLimit: number,
    headTop: number,
    body = true,
  ): boolean {
    const drawn = this.solidHeight(solid, x, z, margin);

    if (drawn === NO_SURFACE) {
      return false;
    }

    // Over an open hatch hole: the body goes down through it.
    const edge = this.holeEdges.get(solid);

    if (
      edge &&
      this.opened.has(edge.panel) &&
      x > edge.minX &&
      x < edge.maxX &&
      z > edge.minZ &&
      z < edge.maxZ
    ) {
      return false;
    }

    // A wall, railing or post is not a step: however low it is, once it is
    // above the feet it is in the way (a body does not wade into it).
    // A step seen from the side of its flight is a wall too: stairs are climbed
    // from the front.
    const info = this.stepInfo.get(solid);
    const across = info ? (info.alongX ? z : x) : 0;
    const fromSide =
      info !== undefined && (across < info.min || across > info.max);
    const limit =
      body && (this.thin.has(solid) || fromSide)
        ? topLimit - STEP_UP
        : topLimit;

    // A railing stops a body higher than it is drawn.
    const top =
      body && solid.kind === "box" && solid.blockTop !== undefined
        ? Math.max(drawn, solid.blockTop)
        : drawn;

    return top > limit && this.solidBottom(solid) < headTop;
  }

  /** The bare ground at (x, z): 0, or lower where the floor is sunk. */
  public groundBase(x: number, z: number): number {
    return groundBase(this.sunken, x, z);
  }

  /**
   * The surface something dropped at (x, z) from `fromY` comes to rest on:
   * the highest top at or below it, ignoring walls and railings (a thing that
   * hits a wall falls beside it, never onto its top). Returns its height and
   * the id of the solid.
   */
  public floorBelow(
    x: number,
    z: number,
    fromY: number,
    ignoring?: (id: string) => boolean,
  ): { y: number; id: string } {
    let best = { y: this.groundBase(x, z), id: "ground" };

    for (const solid of this.near(x, z, 0)) {
      if (
        (solid.kind === "box" &&
          (solid.role === "wall" || solid.role === "railing")) ||
        solid.id.endsWith("-lid") ||
        (ignoring?.(solid.id) ?? false)
      ) {
        continue;
      }

      const height = this.solidHeight(solid, x, z, 0);

      if (height !== NO_SURFACE && height <= fromY + 0.05 && height > best.y) {
        best = { y: height, id: solid.id };
      }
    }

    return best;
  }

  /** Top of one solid at (x, z), or NO_SURFACE if the circle of `margin` misses it. */
  private solidHeight(
    solid: Solid,
    x: number,
    z: number,
    margin: number,
  ): number {
    if (this.opened.has(solid)) {
      return NO_SURFACE;
    }

    if (solid.kind === "cylinder") {
      if (Math.hypot(x - solid.x, z - solid.z) <= solid.radius + margin) {
        return solid.height;
      }

      // A column built into a corner also holds up the square corner beyond
      // its circle, so standing on top never drops you through a gap by the walls.
      const wallSideX =
        solid.x + solid.radius >= ARENA_MAX_X - 0.1
          ? 1
          : solid.x - solid.radius <= ARENA_MIN_X + 0.1
            ? -1
            : 0;
      const touchesWalls =
        wallSideX !== 0 &&
        Math.abs(solid.z) + solid.radius >= ARENA_HALF_Z - 0.1;

      if (
        touchesWalls &&
        (x - solid.x) * wallSideX >= 0 &&
        (z - solid.z) * Math.sign(solid.z) >= 0
      ) {
        return solid.height;
      }

      return NO_SURFACE;
    }

    if (
      distanceToRect(x, z, solid.minX, solid.maxX, solid.minZ, solid.maxZ) >
      margin
    ) {
      return NO_SURFACE;
    }

    return solid.kind === "ramp" ? rampHeightAt(solid, x, z) : solid.height;
  }

  /**
   * Height of the surface a character at (x, z) with its feet at `feetY` would
   * stand on: the highest surface that is no more than STEP_UP above the feet
   * (the floor if none).
   */
  public groundHeight(
    x: number,
    z: number,
    feetY: number,
    stepReach = 0,
    headX = 0,
    headZ = 0,
  ): number {
    let ground = this.groundBase(x, z);
    const heading = Math.hypot(headX, headZ);

    for (const solid of this.near(x, z, stepReach)) {
      // Nobody stands on top of a wall, a railing or a post.
      if (this.thin.has(solid)) {
        continue;
      }

      let height = this.solidHeight(solid, x, z, 0);

      // A step is climbed as the feet meet it, not once the body's centre is
      // over it: a block just above the feet is stepped onto from `stepReach` away.
      // (A tread of a flight already reached keeps counting while the centre
      // is still short of it: without that, once the feet stood on it the next
      // frame dropped them to the tread below and they climbed again, up and
      // down, until the centre was over the edge.)
      if (
        height === NO_SURFACE &&
        stepReach > 0 &&
        solid.kind === "box" &&
        (solid.height > feetY + 0.02 ||
          (this.stepInfo.has(solid) && solid.height >= feetY - 0.02)) &&
        this.reachesFromFront(solid, x, z) &&
        (heading === 0 || this.headsToward(solid, x, z, headX, headZ, heading))
      ) {
        height = this.solidHeight(solid, x, z, stepReach);
      }

      if (height <= feetY + STEP_UP && height > ground) {
        ground = height;
      }
    }

    return ground;
  }

  /** Whether moving along (headX, headZ) from (x, z) goes toward the box. */
  private headsToward(
    solid: BoxSolid,
    x: number,
    z: number,
    headX: number,
    headZ: number,
    heading: number,
  ): boolean {
    const nearX = Math.min(Math.max(x, solid.minX), solid.maxX);
    const nearZ = Math.min(Math.max(z, solid.minZ), solid.maxZ);

    return (
      ((nearX - x) * headX + (nearZ - z) * headZ) / heading > 1e-6 ||
      // (Already against it, level with its edge: still counts as toward.)
      (nearX === x && nearZ === z)
    );
  }

  /**
   * Whether (x, z) is in front of `solid` for climbing it from a distance. Only
   * a step of a flight is picky: it is climbed from straight in front of the
   * flight, not from beside it or from behind (a wall in the way).
   */
  private reachesFromFront(solid: BoxSolid, x: number, z: number): boolean {
    const info = this.stepInfo.get(solid);

    if (!info) {
      return true;
    }

    const across = info.alongX ? z : x;

    if (across < info.min || across > info.max) {
      return false;
    }

    const along = info.alongX ? x : z;
    const low = info.alongX ? solid.minX : solid.minZ;
    const high = info.alongX ? solid.maxX : solid.maxZ;

    return info.sign > 0 ? along <= low + 1e-6 : along >= high - 1e-6;
  }

  /**
   * A vault over what is straight ahead (railing, low wall, box or bench): from
   * (x, z) along the unit direction (dx, dz), the obstacle's near and far edges
   * (distance from the centre), its drawn top, and where to land. Null if there
   * is nothing to vault, it is too high or too deep, or the far side is not free.
   */
  public findVault(
    x: number,
    z: number,
    dx: number,
    dz: number,
    feetY: number,
  ): VaultPlan | null {
    const topAt = (s: number): number => {
      const px = x + dx * s;
      const pz = z + dz * s;
      let top = NO_SURFACE;

      for (const solid of this.near(px, pz, 0)) {
        if (
          solid.kind !== "box" ||
          !VAULT_ROLES.has(solid.role ?? "floor") ||
          this.solidBottom(solid) >= feetY + 1
        ) {
          continue;
        }

        top = Math.max(top, this.solidHeight(solid, px, pz, 0));
      }

      return top;
    };
    const blocks = (s: number): boolean => topAt(s) - feetY > STEP_UP + 0.02;

    let near = -1;

    for (let s = 0.2; s <= PLAYER_RADIUS + 0.9; s += 0.05) {
      if (blocks(s)) {
        near = s;
        break;
      }
    }

    if (near < 0) {
      return null;
    }

    let topY = NO_SURFACE;
    let far = near;

    while (blocks(far)) {
      topY = Math.max(topY, topAt(far));
      far += 0.05;

      if (far - near > VAULT_MAX_DEPTH || topY - feetY > VAULT_MAX_RISE) {
        return null;
      }
    }

    if (topY - feetY < 0.5) {
      return null;
    }

    const clearFeet = topY - VAULT_SINK;
    // Landing 0.1 m clear of the far side; if something stands there (a wall
    // crossing at the end of a short barricade), a little nearer in.
    let distance = far + PLAYER_RADIUS + 0.1;
    let landFeet = NO_SURFACE;
    let endFeet = NO_SURFACE;
    let landed = false;

    for (const slack of [0.1, 0.05, 0.0]) {
      distance = far + PLAYER_RADIUS + slack;
      landFeet = this.groundHeight(x + dx * distance, z + dz * distance, topY);
      endFeet = Math.max(landFeet, clearFeet - 0.5);

      if (
        !this.isBlocked(
          x + dx * distance,
          z + dz * distance,
          endFeet,
          PLAYER_RADIUS,
        )
      ) {
        landed = true;

        break;
      }
    }

    if (!landed) {
      return null;
    }

    // Head room all along the way over.
    for (const s of [0, distance / 2, distance]) {
      const ceiling = this.ceilingHeight(
        x + dx * s,
        z + dz * s,
        feetY + 1,
        PLAYER_RADIUS - 0.1,
      );

      if (ceiling < clearFeet + HEADROOM + 0.05) {
        return null;
      }
    }

    return { topY, near, far, distance, landFeet, endFeet, clearFeet };
  }

  /** True if the feet at (x, z) are on or at a flight of stairs. */
  public onStairs(x: number, z: number, feetY: number): boolean {
    for (const solid of this.near(x, z, 0.3)) {
      if (!solid.id.includes("-step")) {
        continue;
      }

      const height = this.solidHeight(solid, x, z, 0.3);

      if (height !== NO_SURFACE && Math.abs(height - feetY) < 0.6) {
        return true;
      }
    }

    return false;
  }

  /** True if a character of `radius` at (x, z), feet at `feetY`, would be inside a wall. */
  public isBlocked(
    x: number,
    z: number,
    feetY: number,
    radius: number,
    headroom = HEADROOM,
  ): boolean {
    if (
      x < this.minX + radius ||
      x > this.maxX - radius ||
      Math.abs(z) > this.halfZ - radius
    ) {
      return true;
    }

    for (const solid of this.near(x, z, radius)) {
      if (
        this.obstructs(
          solid,
          x,
          z,
          radius,
          feetY + STEP_UP + 1e-6,
          feetY + headroom,
        )
      ) {
        return true;
      }
    }

    return false;
  }

  /**
   * Moves by (dx, dz) and slides along whatever is in the way. The arena walls
   * and any solid too tall to step onto stop the move.
   */
  public moveHorizontal(
    x: number,
    z: number,
    dx: number,
    dz: number,
    feetY: number,
    radius = PLAYER_RADIUS,
    headroom = HEADROOM,
  ): { x: number; z: number } {
    if (!this.isBlocked(x + dx, z + dz, feetY, radius, headroom)) {
      return { x: x + dx, z: z + dz };
    }

    // Slide along the surface that was hit, so a diagonal run round a corner
    // keeps going instead of stopping where both axes are blocked.
    const normal = this.contactNormal(x + dx, z + dz, feetY, radius, headroom);

    if (normal) {
      const into = dx * normal.x + dz * normal.z;

      if (into < 0) {
        // A tangent step can land fractionally inside the contact distance,
        // so also allow a small push outward along the normal.
        for (const push of [0, 0.02, 0.05]) {
          const sx = dx - into * normal.x + normal.x * push;
          const sz = dz - into * normal.z + normal.z * push;

          // A push that sends the body back against where it was headed would
          // bounce it off the next wall in a corner, frame after frame.
          if (
            sx * dx + sz * dz >= 0 &&
            !this.isBlocked(x + sx, z + sz, feetY, radius, headroom)
          ) {
            return { x: x + sx, z: z + sz };
          }
        }
      }
    }

    if (dx !== 0 && !this.isBlocked(x + dx, z, feetY, radius, headroom)) {
      return { x: x + dx, z };
    }

    if (dz !== 0 && !this.isBlocked(x, z + dz, feetY, radius, headroom)) {
      return { x, z: z + dz };
    }

    return { x, z };
  }

  /** Direction pointing away from the solid a blocked character at (x, z) is touching. */
  private contactNormal(
    x: number,
    z: number,
    feetY: number,
    radius: number,
    headroom: number,
  ): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bestDistance = Infinity;

    for (const solid of this.near(x, z, radius)) {
      if (
        !this.obstructs(
          solid,
          x,
          z,
          radius,
          feetY + STEP_UP + 1e-6,
          feetY + headroom,
        )
      ) {
        continue;
      }

      let nx: number;
      let nz: number;

      if (solid.kind === "cylinder") {
        nx = x - solid.x;
        nz = z - solid.z;
      } else {
        nx = x - Math.min(Math.max(x, solid.minX), solid.maxX);
        nz = z - Math.min(Math.max(z, solid.minZ), solid.maxZ);
      }

      const length = Math.hypot(nx, nz);

      // Inside the shape (no usable direction) or farther than another hit.
      if (length < 1e-6 || length >= bestDistance) {
        continue;
      }

      bestDistance = length;
      best = { x: nx / length, z: nz / length };
    }

    return best;
  }

  /**
   * Pushes a character that has ended up inside a wall (for example shoved by
   * another body) back out, so nobody can get trapped in the scenery.
   */
  public pushOut(
    x: number,
    z: number,
    feetY: number,
    radius = PLAYER_RADIUS,
    topLimitGiven?: number,
    headTop = feetY + HEADROOM,
  ): { x: number; z: number } {
    // A body (no height given) is held by walls, railings and posts as such; the
    // camera (it gives its own height) only by what is at its height.
    const body = topLimitGiven === undefined;
    const topLimit = topLimitGiven ?? feetY + STEP_UP + 1e-6;
    let px = x;
    let pz = z;

    for (let pass = 0; pass < 4; pass++) {
      for (const solid of this.near(px, pz, radius)) {
        if (!this.obstructs(solid, px, pz, radius, topLimit, headTop, body)) {
          continue;
        }

        if (solid.kind === "cylinder") {
          let dx = px - solid.x;
          const dz = pz - solid.z;
          let distance = Math.hypot(dx, dz);

          // Dead centre has no direction to leave by: pick one.
          if (distance < 1e-6) {
            dx = 1;
            distance = 0;
          }

          const push = solid.radius + radius - distance;

          if (push > 0) {
            const length = distance || 1;

            px += (dx / length) * push;
            pz += (dz / length) * push;
          }

          continue;
        }

        const nearestX = Math.min(Math.max(px, solid.minX), solid.maxX);
        const nearestZ = Math.min(Math.max(pz, solid.minZ), solid.maxZ);
        const dx = px - nearestX;
        const dz = pz - nearestZ;
        const distance = Math.hypot(dx, dz);

        if (distance > 1e-6) {
          const push = radius - distance;

          if (push > 0) {
            px += (dx / distance) * push;
            pz += (dz / distance) * push;
          }

          continue;
        }

        // Centre is inside the footprint: leave by the nearest side.
        const exits: Array<[number, number, number]> = [
          [px - solid.minX, -1, 0],
          [solid.maxX - px, 1, 0],
          [pz - solid.minZ, 0, -1],
          [solid.maxZ - pz, 0, 1],
        ];
        const [depth, ex, ez] = exits.reduce((best, e) =>
          e[0] < best[0] ? e : best,
        );

        px += ex * (depth + radius);
        pz += ez * (depth + radius);
      }
    }

    const limitZ = this.halfZ - radius;

    px = Math.min(Math.max(px, this.minX + radius), this.maxX - radius);
    pz = Math.min(Math.max(pz, -limitZ), limitZ);

    // Pushing away from a corner column can land in the sealed corner behind
    // it, which is still inside the column's reach. If anything still holds
    // the character, free it:
    if (this.heldBySolid(px, pz, radius, topLimit, headTop, body)) {
      if (this.heldBySolid(px, pz, 0.02, topLimit, headTop, body)) {
        // Its centre is inside a solid: walk it toward the middle of the arena
        // until it is out.
        for (
          let n = 0;
          n < 40 && this.heldBySolid(px, pz, radius, topLimit, headTop, body);
          n++
        ) {
          const length = Math.hypot(px, pz) || 1;

          px -= (px / length) * 0.25;
          pz -= (pz / length) * 0.25;
        }
      } else {
        // Only wedged between solids (its centre is clear): to the nearest
        // free place close by that is not through a wall. If there is none it
        // stays where it is: carrying a wedged body across the map (through
        // walls, out of a room) is worse than leaving it wedged.
        const spot = this.nearestFreeSpot(
          px,
          pz,
          radius,
          topLimit,
          headTop,
          body,
        );

        if (spot) {
          px = spot.x;
          pz = spot.z;
        }
      }
    }

    return { x: px, z: pz };
  }

  /**
   * The nearest place within a short walk where the body is free, reached
   * without its centre crossing any wall or solid (so never out of the room it
   * is in). Null if there is none.
   */
  private nearestFreeSpot(
    x: number,
    z: number,
    radius: number,
    topLimit: number,
    headTop: number,
    body: boolean,
  ): { x: number; z: number } | null {
    // The centre line of the walk must stay clear of every solid (a point
    // test), so the spot is never on the far side of a wall.
    const crosses = (cx: number, cz: number): boolean => {
      const length = Math.hypot(cx - x, cz - z);

      for (let s = 0.05; s < length; s += 0.05) {
        const t = s / length;

        if (
          this.heldBySolid(
            x + (cx - x) * t,
            z + (cz - z) * t,
            0.02,
            topLimit,
            headTop,
            body,
          )
        ) {
          return true;
        }
      }

      return false;
    };

    // Looking toward the middle of the arena first (where it has always led a
    // body that is held), then round the circle.
    const toMiddle = Math.atan2(-z, -x);

    for (let r = 0.1; r <= FREE_SPOT_REACH; r += 0.1) {
      for (let k = 0; k < 16; k++) {
        const a = toMiddle + (k / 16) * Math.PI * 2;
        const cx = x + Math.cos(a) * r;
        const cz = z + Math.sin(a) * r;

        if (
          !this.heldBySolid(cx, cz, radius, topLimit, headTop, body) &&
          !crosses(cx, cz)
        ) {
          return { x: cx, z: cz };
        }
      }
    }

    return null;
  }

  private heldBySolid(
    x: number,
    z: number,
    radius: number,
    topLimit: number,
    headTop: number,
    body: boolean,
  ): boolean {
    return this.near(x, z, radius).some((solid) =>
      this.obstructs(solid, x, z, radius - 0.01, topLimit, headTop, body),
    );
  }

  /**
   * True if the straight line between two points passes through solid scenery
   * (cover, pillars, platforms, ramps, steps). A line over the top of a low
   * wall is clear; one through a block is not.
   */
  public segmentBlocked(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ): boolean {
    return this.segmentClearFraction(ax, ay, az, bx, by, bz) < 1;
  }

  /**
   * How much of the line from A to B is free before it enters scenery: 1 if
   * the whole line is clear, otherwise the fraction (0 to 1) up to the first
   * solid it meets. Used to stop arms and fists at walls.
   */
  public segmentClearFraction(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ): number {
    return Math.min(
      this.sampledClearFraction(ax, ay, az, bx, by, bz),
      this.sharpClearFraction(ax, ay, az, bx, by, bz),
    );
  }

  /**
   * The same for the boxes met exactly: how far the line gets before the first
   * face of one (a millimetre short of it, so the point it stops at is clear).
   */
  private sharpClearFraction(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ): number {
    let first = 1;

    for (let k = 0; k < this.sharp.length; k++) {
      const solid = this.sharp[k];

      if (
        this.opened.has(solid) ||
        Math.max(ax, bx) < solid.minX ||
        Math.min(ax, bx) > solid.maxX ||
        Math.max(az, bz) < solid.minZ ||
        Math.min(az, bz) > solid.maxZ
      ) {
        continue;
      }

      const frame = solid.frame;

      if (!frame) {
        first = Math.min(
          first,
          entry(
            ax,
            ay,
            az,
            bx,
            by,
            bz,
            solid.minX,
            solid.maxX,
            solid.bottom ?? 0,
            // (Its top grazed by 2 cm is clear, as for the sampled test.)
            solid.height - 0.02,
            solid.minZ,
            solid.maxZ,
          ),
        );

        continue;
      }

      for (let p = 0; p < frame.length; p++) {
        const part = frame[p];

        first = Math.min(
          first,
          entry(
            ax,
            ay,
            az,
            bx,
            by,
            bz,
            part.minX,
            part.maxX,
            part.minY,
            part.maxY,
            part.minZ,
            part.maxZ,
          ),
        );
      }
    }

    if (first >= 1) {
      return 1;
    }

    return Math.max(0, first - 0.001 / Math.hypot(bx - ax, by - ay, bz - az));
  }

  private sampledClearFraction(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ): number {
    const length = Math.hypot(bx - ax, by - ay, bz - az);
    const samples = Math.max(1, Math.ceil(length / 0.1));
    const blockedAt = (t: number): boolean =>
      this.pointBlocked(
        ax + (bx - ax) * t,
        ay + (by - ay) * t,
        az + (bz - az) * t,
      );

    for (let i = 0; i <= samples; i++) {
      if (!blockedAt(i / samples)) {
        continue;
      }

      if (i === 0) {
        return 0;
      }

      // Somewhere between the last clear sample and this one: narrowed down
      // by halving, so the answer moves smoothly as the line does (sampled
      // alone it jumped a tenth of a metre at a time, and a hand held against
      // a wall moved in steps as the view turned).
      let clear = (i - 1) / samples;
      let blocked = i / samples;

      for (let n = 0; n < 7; n++) {
        const mid = (clear + blocked) / 2;

        if (blockedAt(mid)) {
          blocked = mid;
        } else {
          clear = mid;
        }
      }

      return clear;
    }

    return 1;
  }

  /**
   * Whether a point is inside something that stops a line: a shot-stopping
   * prop, or a solid (its top grazed by 2 cm is clear; a framework only in its
   * parts). Every sample of every line asks this: it makes nothing new.
   */
  private pointBlocked(x: number, y: number, z: number): boolean {
    const props =
      this.shotCells.get(
        this.shotCellIndex(z) * CELL_STRIDE + this.shotCellIndex(x),
      ) ?? NO_PROPS;

    for (let k = 0; k < props.length; k++) {
      const prop = props[k];

      if (
        x >= prop.minX &&
        x <= prop.maxX &&
        z >= prop.minZ &&
        z <= prop.maxZ &&
        y >= (prop.bottom ?? 0) &&
        y <= prop.height
      ) {
        return true;
      }
    }

    const solids = this.near(x, z, 0);

    for (let k = 0; k < solids.length; k++) {
      const solid = solids[k];

      // A little tolerance so grazing a top edge is not a block.
      if (
        !(this.solidHeight(solid, x, z, 0) > y + 0.02) ||
        !(this.solidBottom(solid) <= y)
      ) {
        continue;
      }

      // A framework (a loaded shelf) stops a line only inside its parts.
      if (solid.kind !== "box" || !solid.frame) {
        return true;
      }

      for (let p = 0; p < solid.frame.length; p++) {
        const part = solid.frame[p];

        if (
          x >= part.minX &&
          x <= part.maxX &&
          z >= part.minZ &&
          z <= part.maxZ &&
          y >= part.minY &&
          y <= part.maxY
        ) {
          return true;
        }
      }
    }

    return false;
  }

  /** Distance from (x, z) to the nearest solid footprint (0 if inside one). */
  public clearanceAt(x: number, z: number, feetY = 0): number {
    let nearest = Number.POSITIVE_INFINITY;

    for (const solid of this.solids) {
      // A roof or deck far overhead is no obstacle on the ground.
      if (solid.kind === "box" && (solid.bottom ?? 0) > 6) {
        continue;
      }

      // On an upper floor (feet above the ground): the floor itself, and
      // anything overhead (a roof, a deck), are not obstacles to stand among.
      if (
        feetY > 0.5 &&
        solid.kind === "box" &&
        (solid.height <= feetY + 0.05 ||
          (solid.bottom ?? 0) >= feetY + HEADROOM)
      ) {
        continue;
      }

      const distance =
        solid.kind === "cylinder"
          ? Math.max(Math.hypot(x - solid.x, z - solid.z) - solid.radius, 0)
          : distanceToRect(
              x,
              z,
              solid.minX,
              solid.maxX,
              solid.minZ,
              solid.maxZ,
            );

      nearest = Math.min(nearest, distance);
    }

    return nearest;
  }

  /** Distance from (x, z) to the nearest outer wall. */
  public wallClearanceAt(x: number, z: number): number {
    return Math.min(x - this.minX, this.maxX - x, this.halfZ - Math.abs(z));
  }
}
