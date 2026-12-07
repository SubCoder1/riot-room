import type { BrokenConcreteDefinition } from "./BrokenConcrete";
import type { BrokenSlabDefinition } from "./BrokenSlab";
import { SLIDE_COVER_SCALE, isSlideHatch, slideDistance } from "./SlideHatch";

/**
 * The graybox map as plain data: no Three.js, no rendering. The mesh builder,
 * the collision module, the spawn system and the tests all read this one
 * description, so the map is defined in exactly one place. The pieces
 * themselves are made by MapParts and placed in UpperFloorMap.
 *
 * Coordinates: the map is centred on (0, 0). North is -z, east is +x. Heights
 * are metres above the main floor (y = 0).
 *
 * Collision is a height field over (x, z): every solid is a column from the
 * floor up to its top, so nothing can be walked under. Roofs are drawn but do
 * not collide.
 */

export type RiseDirection = "+x" | "-x" | "+z" | "-z";

/** What a box is, so the builder can colour it and the tests can find it. */
export type PartRole =
  | "floor"
  | "wall"
  | "railing"
  | "ledge"
  | "roof"
  | "catwalk"
  | "hatch"
  | "prop"
  | "machinery";

/** A flat-topped block standing on the floor (floor slab, wall, railing, ledge, stair step). */
export interface BoxSolid {
  kind: "box";
  id: string;
  role?: PartRole;
  /**
   * Where the drawn block starts (default: `bottom`). Collision counts the
   * block as solid from `bottom` (the ground by default) up to `height`; `base`
   * only stops a wall standing on a floor from being drawn through it.
   */
  base?: number;
  /**
   * Underside for collision (default 0, a column from the ground). Anything
   * hanging over open space, such as a balcony, a roof or a catwalk, sets it so
   * a character can walk underneath.
   */
  bottom?: number;
  /**
   * How high the solid stops a walking or jumping body, if more than it is
   * drawn: a railing looks hip-high but cannot be vaulted. Shots, grenades and
   * sight lines only count its drawn height.
   */
  blockTop?: number;
  /**
   * Collision only: something else draws it (a pile of bags, bricks, rubble or
   * planks, whose pieces fill this box). The box is the pile's outline.
   */
  hidden?: boolean;
  /**
   * A wall section that is structurally weak: solid to a player like any wall,
   * but marked as one Batman will be able to break through (not implemented
   * yet: nothing reads this flag so far).
   */
  weak?: boolean;
  /**
   * Drawn as tinted glass instead of its role's material. Collision is by role
   * as usual (a glass barrier stops a body like a railing, a glass roof panel
   * holds you up like a roof).
   */
  glass?: boolean;
  /**
   * For shots, grenades and sight lines only: the box is a framework (a loaded
   * shelving unit), and a line is stopped only inside one of these parts, so it
   * passes through the open gaps. A walking body still treats the whole box as
   * solid.
   */
  frame?: FramePart[];
  /**
   * For the same lines: its edges are met exactly. A line is otherwise tested
   * every 10 cm, and slips across a corner cut shorter than that: a bottle
   * thrown past the ragged edge of a break went through the brick. (Dearer, so
   * only where a hole invites such throws.)
   */
  sharp?: boolean;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

/** One solid piece of a framework: its box, with heights above the world's floor. */
export interface FramePart {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
}

/** An inclined surface that rises from the floor to `height` along `direction`. */
export interface RampSolid {
  kind: "ramp";
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  direction: RiseDirection;
}

export interface CylinderSolid {
  kind: "cylinder";
  id: string;
  x: number;
  z: number;
  radius: number;
  height: number;
  /** Underside, like BoxSolid.bottom (a tank on a roof does not block the room below). */
  bottom?: number;
}

export type Solid = BoxSolid | RampSolid | CylinderSolid;

/** A flight of steps. It expands into one BoxSolid per step. */
export interface StairsDefinition {
  id: string;
  /** Low edge of the first step, along the rise axis. */
  start: number;
  direction: RiseDirection;
  /** Across-the-stairs extent. */
  crossMin: number;
  crossMax: number;
  steps: number;
  rise: number;
  tread: number;
}

export interface SpawnPoint {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  /** Camera yaw that looks at the point the spawn faces. */
  yaw: number;
}

export type Side = "n" | "s" | "e" | "w";

export interface DoorDefinition {
  side: Side;
  /** Centre of the opening along the wall (x for n / s walls, z for e / w). */
  at: number;
  width: number;
}

/** Something you can stand in or on, kept as data for the tests, the debug view and later game modes. */
export type ZoneKind =
  "room" | "balcony" | "walkway" | "deck" | "landing" | "corridor";

export interface Zone {
  id: string;
  name: string;
  kind: ZoneKind;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Height of the floor you stand on. */
  floorY: number;
}

export interface RoomDefinition extends Zone {
  kind: "room";
  doors: DoorDefinition[];
}

/** A ladder against a vertical face. Climbing itself is not built yet; this is where it will go. */
export interface LadderDefinition {
  id: string;
  /** Centre of the ladder, a hand's width off the face. */
  x: number;
  z: number;
  /** Which way the face looks (out into the open space the ladder is reached from). */
  normal: RiseDirection;
  width: number;
  bottomY: number;
  topY: number;
  /** Where a player stands to start climbing (on the floor at the foot). */
  approach: { x: number; z: number };
  /** Where a player ends up standing at the top. */
  exit: { x: number; z: number };
  /** Hard to see from the main routes (still usable by everyone). */
  secret?: boolean;
  /**
   * A roof hatch above the ladder that must be opened (E) before the climb can
   * pass. `stopY` is the highest foot height with the head still under it.
   */
  hatch?: { id: string; stopY: number };
}

/** A hatch in a roof: shut it is part of the roof, opened it leaves a hole. */
export interface HatchDefinition {
  id: string;
  ladderId: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Underside and top of the roof it sits in. */
  bottom: number;
  top: number;
}

/** A low step a player can climb onto (jump now, a proper climb later). */
export interface LedgeDefinition {
  id: string;
  /** Floor you climb up from. */
  fromY: number;
  /** Height of the top. */
  topY: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Drawn but not solid: roofs over rooms and the lintels above doors. Collision
 * is a height field, so anything overhead would otherwise act as a wall.
 */
export type OverheadMaterial =
  "roof" | "steel" | "pipe" | "duct" | "glass" | "hazard";

export interface Overhead {
  id: string;
  /** How it is drawn (default "roof"). */
  material?: OverheadMaterial;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  bottom: number;
  top: number;
}

/**
 * The arena's x range. It was -32 to 32; the Ruins' chamber has since been
 * extended east, so the east edge stands ARENA_EAST_EXTENSION further out and
 * the map is no longer centred on x = 0 (use ARENA_MIN_X and ARENA_MAX_X for
 * its edges). ARENA_HALF_X is the old half width: where the west edge, and the
 * rooms built against the old east one, still stand.
 */
export const ARENA_EAST_EXTENSION = 6;
export const ARENA_HALF_X = 32;
export const ARENA_MIN_X = -ARENA_HALF_X;
export const ARENA_MAX_X = ARENA_HALF_X + ARENA_EAST_EXTENSION;
export const ARENA_WIDTH = ARENA_MAX_X - ARENA_MIN_X;
export const ARENA_DEPTH = 48;
export const ARENA_HALF_Z = ARENA_DEPTH / 2;

export const OUTER_WALL_THICKNESS = 0.45;

/** Height of the upper floor above the ground. */
export const UPPER_FLOOR_Y = 4;

/**
 * The three roof layers (tops). Each is a jump or a short climb above the last:
 * room roofs, a medium roof over the decks and walkways, and a raised high roof.
 */
export const ROOF_LOW = 8.1;

export const ROOF_MID = 9.3;
export const ROOF_HIGH = 10.8;

/**
 * The wall round the whole edge of the map: well above the highest roof you
 * can stand on, so from any roof it reads as the edge of the world and not
 * something to jump over.
 */
export const PERIMETER_WALL_HEIGHT = ROOF_HIGH + 2.4;

/** Room walls above their floor, and the height of a doorway. */
export const ROOM_WALL_HEIGHT = 3.8;
export const DOOR_HEIGHT = 2.6;
export const DOOR_WIDTH = 2;
export const WALL_THICKNESS = 0.3;

/**
 * A railing is drawn hip-high and can be shot over, but it stops a body like a
 * wall (see RAILING_BLOCK_HEIGHT): nobody walks, runs or jumps over it. The way
 * off an edge is a gap, a stair or a ladder.
 */
export const RAILING_HEIGHT = 1.1;

/** What a railing stops a body at: above the highest jump and step (about 1.4 m). */
export const RAILING_BLOCK_HEIGHT = 1.6;
export const RAILING_THICKNESS = 0.2;
export const ROOF_THICKNESS = 0.3;

/** Expands a flight of stairs into its individual steps. */
export function stairsToSteps(stairs: StairsDefinition): BoxSolid[] {
  const steps: BoxSolid[] = [];
  const sign = stairs.direction.startsWith("+") ? 1 : -1;
  const alongX = stairs.direction.endsWith("x");

  for (let i = 0; i < stairs.steps; i++) {
    // Each step spans [a, b] along the rise axis.
    const a = stairs.start + sign * stairs.tread * i;
    const b = a + sign * stairs.tread;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);

    steps.push({
      kind: "box",
      id: `${stairs.id}-step${i + 1}`,
      minX: alongX ? lo : stairs.crossMin,
      maxX: alongX ? hi : stairs.crossMax,
      minZ: alongX ? stairs.crossMin : lo,
      maxZ: alongX ? stairs.crossMax : hi,
      height: stairs.rise * (i + 1),
    });
  }

  return steps;
}

/**
 * A strong overhead anchor (a steel beam or truss, a rail) that a later
 * hanging or swinging system can use. Data only: nothing hangs from it yet.
 */
export interface HangZone {
  id: string;
  name: string;
  x: number;
  z: number;
  /** Height of the underside of the beam. */
  y: number;
  /** Which way the beam runs and how long it is (metres). */
  axis: "x" | "z";
  length: number;
  /** The floor under the hang point (the arena ground, a deck, a warehouse floor). */
  floorY: number;
}

/** How far below the beam's underside a hanging character's feet hang. */
export const HANG_DROP = 1.7;

/** A metal grate in the arena floor: a way into the vents, for the vigilante only. */
export interface VentGrate {
  id: string;
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
}

/**
 * The ventilation system under the arena floor: grates in the floor and the
 * tunnels joining them (axis-aligned rectangles on a 0.6 m grid). It is
 * entered and left only by the vigilante, through a grate, by an interaction:
 * the floor itself stays solid for everyone.
 */
export interface VentNetwork {
  id: string;
  /** Height of the floor the grating is set in (0 the arena floor, 4 the upper floor). */
  surfaceY: number;
  grates: VentGrate[];
  /**
   * The tunnels. A tunnel with `grated: false` is a plain connector under the
   * floor: no grating over it and no way in or out of it from above.
   */
  tunnels: Array<{
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    grated?: boolean;
  }>;
  /**
   * Spots over the tunnels left as plain solid floor (no grating, no way in or
   * out): where a ladder starts, so its foot is not a vent.
   */
  closed: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
}

/** What a pile of building material is made of. */
export type PileKind =
  | "cement"
  | "bags"
  | "bagwall"
  | "bricks"
  | "rubble"
  | "wood"
  | "barricade"
  | "pipes"
  | "fittings";

/** One piece of a pile (a bag, a brick, a plank or a chunk), centred on the pile. */
export interface PileElement {
  shape:
    "bag" | "brick" | "plank" | "chunk" | "rock" | "slab" | "pipe" | "cable";
  /** Centre, metres: x and z from the pile's centre, y above the surface it stands on. */
  x: number;
  y: number;
  z: number;
  /** Full size along each of its own axes. */
  sx: number;
  sy: number;
  sz: number;
  /** Turn (radians, XYZ order). */
  rx: number;
  ry: number;
  rz: number;
  /** 0xRRGGBB, a little different for every piece. */
  color: number;
  /**
   * Set for masonry seen close (see MasonryGeometry): a worn brick, its bed of
   * mortar, a block of cast concrete, a broken-off fragment of it, a drift of
   * grit, a heap of sand and cement, or a sack of cement (long along x;
   * `broken` 2: burst at its far end).
   */
  finish?: "clay" | "mortar" | "stone" | "fragment" | "dust" | "heap" | "sack";
  /** Which ends along z are snapped off: 1 the near, 2 the far, 3 both. */
  broken?: number;
  /** A brick built into a wall: shaded where it goes back into its joints. */
  laid?: boolean;
}

/**
 * A pile of building material: drawn from its `elements`, stopping a body by
 * its hidden collision boxes (listed in `solids`, which fit the pieces).
 */
export interface PileDefinition {
  id: string;
  kind: PileKind;
  /** Centre on the surface, and the height of the surface it stands on. */
  x: number;
  z: number;
  baseY: number;
  elements: PileElement[];
  /** Ids of its collision boxes in `ArenaLayout.walls`. */
  solids: string[];
  /**
   * Drawn as a group of its own (named `anim:<id>`) instead of merged into
   * the map's piles, so the game can move it (a running generator's shake).
   */
  animated?: boolean;
}

/**
 * A flat soft mark laid on a floor: worn dirt in front of a doorway, an oil
 * stain under machinery, dust round a pile. Drawn only; never collides.
 */
export interface DecalDefinition {
  id: string;
  kind: "wear" | "stain" | "dust";
  x: number;
  z: number;
  /** Height of the floor it lies on. */
  y: number;
  /** Size along x and z before it is turned. */
  width: number;
  depth: number;
  /** Turn about the vertical (radians). */
  rotation: number;
  /** 0xRRGGBB and how opaque it is at its middle (0 to 1). */
  color: number;
  alpha: number;
}

export interface ArenaLayout {
  width: number;
  depth: number;
  /** Floor slabs, piers, ledges (anything you stand on). */
  platforms: BoxSolid[];
  /** Room walls and railings. */
  walls: BoxSolid[];
  ramps: RampSolid[];
  stairs: StairsDefinition[];
  pillars: CylinderSolid[];
  ladders: LadderDefinition[];
  ledges: LedgeDefinition[];
  overheads: Overhead[];
  /** Exposed structural steel: drawn as one merged mesh; only columns are solid. */
  steel: SteelMember[];
  hangZones: HangZone[];
  hatches: HatchDefinition[];
  /** Heights of the walkable roof layers, lowest first. */
  roofLevels: number[];
  rooms: RoomDefinition[];
  /** Balconies, landings, walkways and open decks (rooms are in `rooms`). */
  zones: Zone[];
  spawnPoints: SpawnPoint[];
  /** The ventilation system under the arena floor. */
  vents: VentNetwork;
  /** The ventilation system in the upper floor (along the walkways, touching the rooms). */
  upperVents: VentNetwork;
  /** Piles of cement bags, bricks, rubble and planks (drawn from pieces). */
  piles: PileDefinition[];
  /** Dirt, stains and dust on floors (drawn only). */
  decals: DecalDefinition[];
  /** Barriers with a wavy top (drawn as one mesh; their slices are the collision). */
  curves: CurvedTopDefinition[];
  /** Small local lights over work areas (no shadows, short range). */
  lights: LightDefinition[];
  /** Fuel-powered generators players can refuel. */
  generators: GeneratorDefinition[];
  /** Pools of spilled fuel that a Molotov or a grenade blast can set alight. */
  fuelSpills?: FuelSpillDefinition[];
  /** Items lying where players take them (none yet: an armory will use this). */
  pickups: PickupDefinition[];
  /** Site plans on the spawn-area walls. */
  posters: PosterDefinition[];
  /** Police tape strung across approaches (drawn only, never solid). */
  tapes?: TapeDefinition[];
  /** Spray paint on walls (drawn only). */
  graffiti?: GraffitiDefinition[];
  /** Steel drums with a fire burning in them (the fire and its glow are drawn only). */
  fireDrums?: FireDrumDefinition[];
  /** A puddle with a live current through it, until the power is cut. */
  electricPuddles?: ElectricPuddleDefinition[];
  /** The one switch that cuts that current (mounted on a wall, facing `nx`, `nz`). */
  powerCutoff?: PowerCutoffDefinition;
  /**
   * Blocks that stop a shot, a throw or a line of sight but never a body: the
   * small drawn props (a chair, a bucket, a cable reel) that are not worth a
   * collision box a player would have to walk round.
   */
  shotSolids?: BoxSolid[];
  /** Slanted panes of tinted glass (drawn; their collision is hidden boxes). */
  panes: GlassPaneDefinition[];
  /**
   * Broken concrete drawn in its real shape (a column with a corner gone, a
   * wall face burst in); its collision is the wall solids round it.
   */
  brokenConcrete?: BrokenConcreteDefinition[];
  /**
   * Floor slabs whose edge has broken away, drawn in their real shape; their
   * collision is the slab's own boxes in `platforms` (marked hidden there).
   */
  brokenSlabs?: BrokenSlabDefinition[];
  /**
   * Parts of the ground floor sunk below it (the Ruins chamber): inside each
   * the ground is at `y`, not 0, and the arena's floor slab is cut away over
   * it (a lower slab is drawn there instead).
   */
  sunkenFloors?: SunkenFloor[];
}

/** A rectangle of the ground floor whose ground lies at `y` (below 0). */
export interface SunkenFloor {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
}

/** Where the ground is at (x, z): 0, or a sunken floor's level there. */
export function groundBase(
  layout: Pick<ArenaLayout, "sunkenFloors">,
  x: number,
  z: number,
): number {
  // (Edges included: sunk areas that share an edge leave no seam at 0 on it.)
  for (const s of layout.sunkenFloors ?? []) {
    if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) {
      return s.y;
    }
  }

  return 0;
}

/** One tilted pane of tinted glass: four corners, in order round its edge. */
export interface GlassPaneDefinition {
  id: string;
  corners: [Vec3, Vec3, Vec3, Vec3];
}

/** A short-range point light: a task light or a pendant lamp. */
/** A shallow puddle (an ellipse on the floor `y`) the current runs through. */
export interface ElectricPuddleDefinition {
  id: string;
  x: number;
  z: number;
  y: number;
  /** Half sizes along x and z, metres. */
  rx: number;
  rz: number;
  /** A strip across it (z from, to) with no water and no current: a vent grate's way stays open. */
  gap?: { minZ: number; maxZ: number };
  /** Further pools run into it (each an uneven ellipse of its own), so one water has an irregular spread. */
  lobes?: ReadonlyArray<{ x: number; z: number; rx: number; rz: number }>;
  /** Open to the sky: raindrops land on it (rings on the water). */
  rain?: boolean;
}

/** Where the cutoff lever is: on a wall at (x, y, z), facing out along (nx, nz). */
export interface PowerCutoffDefinition {
  id: string;
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
}

/** A drum with a fire in it: where its mouth is (the floor it stands on is `y` - 0.88). */
export interface FireDrumDefinition {
  id: string;
  x: number;
  y: number;
  z: number;
  /**
   * Whether its light casts shadows (the default). Each one costs a texture
   * slot in every lit material and the GPU has only 16, so the drums in
   * rooms of their own go without and are kept inside their room by its light
   * region instead.
   */
  shadow?: boolean;
  /** How strong its light is, against the usual 1. */
  glow?: number;
}

export interface LightDefinition {
  id: string;
  x: number;
  y: number;
  z: number;
  /** 0xRRGGBB. */
  color: number;
  intensity: number;
  /** Range in metres: nothing is lit beyond it. */
  distance: number;
  /**
   * A focused floodlight instead of a point light: it points at `target` and
   * lights a cone of `angle` radians (default 0.8). No shadows unless asked.
   */
  target?: { x: number; y: number; z: number };
  angle?: number;
  castShadow?: boolean;
}

/** One length of tape: its ends (absolute) and how far its middle hangs. */
export interface TapeRun {
  from: [number, number, number];
  to: [number, number, number];
  sag: number;
  /** Where along the printed text the strip starts, in tiles (a torn piece). */
  textStart?: number;
  /** Lies on its side: its width runs level, across the strip (hanging or on the floor). */
  flat?: boolean;
}

/** Tape strung round one place, and where it is read from (its text faces there). */
export interface TapeDefinition {
  id: string;
  runs: TapeRun[];
  /** What is left of it once it has been blown apart (hidden until then). */
  torn?: TapeRun[];
  viewer: [number, number, number];
}

/** Spray paint on a wall: painted onto a plane a hair off the wall (see WallGraffiti). */
export interface GraffitiDefinition {
  id: string;
  /** Centre of the piece, and the wall's normal (x, z) pointing into the room. */
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  width: number;
  height: number;
  kind:
    | "tag"
    | "hand"
    | "cross"
    | "warning"
    | "crown"
    | "tally"
    | "target"
    | "skull"
    | "claws"
    | "rules"
    | "damp"
    | "streaks"
    | "soot";
  /** The lettering (uppercase letters and digits it knows). */
  text?: string;
  /** Groups of five, for a tally. */
  count?: number;
  /** How worn the paint is (0 fresh to 1 nearly gone). */
  fade?: number;
  seed: number;
}

/** A site plan hung on a wall: drawn from the layout when the arena is built. */
export interface PosterDefinition {
  id: string;
  /** Centre of the poster, and how big it is. */
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  /** The unit step out from the wall it hangs on. */
  nx: number;
  nz: number;
  /** Which spawn area this one is in (its "you are here"). */
  here: "nw";
}

/** The Venom components' pickups (mission items, never utilities). */
export type MissionPickupType =
  | "WT_STABILIZER"
  | "VENOM_COMPOUND"
  | "VENOM_DELIVERY";

/** An item lying on a surface that a player can take (it comes back later). */
export interface PickupDefinition {
  id: string;
  /**
   * Which of the player's utilities it adds to. A Venom component is not a
   * utility (it is not in the inventory or the weapon wheel): taking it is a
   * mission event only (see mission/VenomComponents).
   */
  type: "GRENADE" | "SMOKE" | "MOLOTOV" | MissionPickupType;
  x: number;
  y: number;
  z: number;
  amount: number;
  /** Seconds until it is there again after it is taken. */
  respawn: number;
}

/**
 * A pool of fuel on a floor (with the trail that runs to it): the ONE
 * designated fuel hazard of its place. `radius` reaches the edge of the pool
 * and the end of its trail; a bottle that breaks inside it, or a blast close
 * to it, sets it alight (once a round).
 */
export interface FuelSpillDefinition {
  id: string;
  /** Centre of the pool, on the floor. */
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Where the oil comes from (the leaking drum's mouth), for the trail. */
  source: { x: number; z: number };
  /**
   * The trail from the leak on through the pool (and past it), as points on
   * the floor: the oil is drawn along it, and a bottle that breaks within
   * `TRAIL_REACH` of it (a body's width) lights the spill too.
   */
  path?: Array<{ x: number; z: number }>;
  /** Further lobes of the pool (a wide puddle runs into several), drawn and lit like it. */
  lobes?: Array<{ x: number; z: number; r: number }>;
  /** Where the fuel fire burns (the heart of the burning), if not the pool's centre. */
  fire?: { x: number; z: number };
  /**
   * Warning signs on the walls round it (a flammable-spill notice): where one
   * hangs (`y` above the floor) and the unit step out from its wall.
   */
  signs?: Array<{ x: number; y: number; z: number; nx: number; nz: number }>;
}

/** A fuel-powered generator with a filler cap a player can pour into. */
export interface GeneratorDefinition {
  id: string;
  name: string;
  /** The filler cap (drawn only: nothing is poured into it). */
  x: number;
  y: number;
  z: number;
  /** The lighting circuit it runs (see `PowerCircuits`). */
  circuit: "interior" | "exterior";
  /** In front of its control panel: where a player stands to switch it off. */
  panel: { x: number; z: number };
  /** Its red indicator lamp (world position), drawn by the game. */
  indicator: { x: number; y: number; z: number };
  /** How wide its control panel's plate is (centred on the indicator), for its access paint. */
  panelWidth?: number;
  /** Id of the pile (`PileDefinition.id`) that is its body. */
  body: string;
  /** Where its exhaust comes out (world), for the smoke. */
  exhaust: { x: number; y: number; z: number };
}

/**
 * A barrier whose top follows a curve: `heights` are the absolute tops, evenly
 * spaced from the low end to the high end of its long side (x when `alongX`).
 */
export interface CurvedTopDefinition {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  base: number;
  alongX: boolean;
  heights: number[];
}

/** Camera yaw at (x, z) that looks toward (lookX, lookZ). */
export function yawToward(
  x: number,
  z: number,
  lookX: number,
  lookZ: number,
): number {
  return Math.atan2(-(lookX - x), -(lookZ - z));
}

export function spawn(
  index: number,
  x: number,
  z: number,
  lookX: number,
  lookZ: number,
): SpawnPoint {
  return {
    id: `spawn-${index}`,
    label: `S${index}`,
    x,
    y: 0,
    z,
    yaw: yawToward(x, z, lookX, lookZ),
  };
}

/** How high a sliding cover lies above the roof (m): a low plate, a step. */
export const SLIDE_COVER_THICKNESS = 0.05;

/**
 * The lid of an opened hatch: the panel standing on its hinge (the hole's west
 * edge), a solid you cannot walk through. It only exists while the hatch is open.
 */
export function hatchLid(hatch: HatchDefinition): BoxSolid {
  const width = (hatch.maxX - hatch.minX) * 0.96;

  // A sliding cover: when open it lies flat on the roof, clear of the opening.
  if (isSlideHatch(hatch.id)) {
    const depth = hatch.maxZ - hatch.minZ;
    const shift = slideDistance(depth);
    const centre = (hatch.minZ + hatch.maxZ) / 2 - shift;
    const half = (depth * SLIDE_COVER_SCALE) / 2;

    return {
      kind: "box",
      id: `${hatch.id}-lid`,
      role: "hatch",
      minX: hatch.minX + 0.02,
      maxX: hatch.minX + 0.02 + width,
      minZ: centre - half,
      maxZ: centre + half,
      bottom: ROOF_HIGH,
      height: ROOF_HIGH + SLIDE_COVER_THICKNESS,
    };
  }

  return {
    kind: "box",
    id: `${hatch.id}-lid`,
    role: "hatch",
    minX: hatch.minX - 0.15,
    maxX: hatch.minX + 0.15,
    minZ:
      (hatch.minZ + hatch.maxZ) / 2 - ((hatch.maxZ - hatch.minZ) * 0.96) / 2,
    maxZ:
      (hatch.minZ + hatch.maxZ) / 2 + ((hatch.maxZ - hatch.minZ) * 0.96) / 2,
    bottom: hatch.top,
    height: hatch.top + width,
  };
}

/**
 * A ladder's body: a slim solid against its face, so nobody walks through the
 * rails. It stops 0.3 m under the top, so it never makes a ledge at the floor
 * the ladder tops out on.
 */
export function ladderBody(ladder: LadderDefinition): BoxSolid {
  const alongX = ladder.normal.endsWith("z");
  const sign = ladder.normal.startsWith("+") ? 1 : -1;
  // The ladder stands 0.12 m off its face; its body reaches 0.18 m out from it.
  const face = (alongX ? ladder.z : ladder.x) - sign * 0.12;
  const out = [face, face + sign * 0.18].sort((a, b) => a - b);
  const half = ladder.width / 2 + 0.04;
  const across = alongX ? ladder.x : ladder.z;

  return {
    kind: "box",
    id: `${ladder.id}-body`,
    role: "machinery",
    minX: alongX ? across - half : out[0],
    maxX: alongX ? across + half : out[1],
    minZ: alongX ? out[0] : across - half,
    maxZ: alongX ? out[1] : across + half,
    bottom: ladder.bottomY,
    height: ladder.topY - 0.3,
  };
}

export type SteelKind = "column" | "beam" | "brace" | "truss" | "support";

export type Vec3 = [x: number, y: number, z: number];

/**
 * One piece of exposed structural steel from `from` to `to`: an I-beam (flanges
 * and a web) or a plain rectangular bar. Drawn only; a column that stands on a
 * floor also carries the solid that stops bodies walking through it.
 */
export interface SteelMember {
  id: string;
  kind: SteelKind;
  from: Vec3;
  to: Vec3;
  profile: "i" | "box";
  /** Across the flanges (the wider way) and the section's depth, in metres. */
  width: number;
  depth: number;
  /** For an I column: which way the flanges run (default x). */
  flangeAlong?: "x" | "z";
  /** The collision of a column that stands on a floor. */
  solid?: BoxSolid;
}

/** Every collidable solid in the layout, stair steps included. */
export function allSolids(layout: ArenaLayout): Solid[] {
  return [
    ...layout.platforms,
    ...layout.walls,
    ...layout.ramps,
    ...layout.stairs.flatMap(stairsToSteps),
    ...layout.pillars,
    ...layout.hatches.map(hatchLid),
    ...layout.ladders.map(ladderBody),
    ...layout.steel.flatMap((member) => (member.solid ? [member.solid] : [])),
  ];
}
