import type { ContainerSite } from "../mission/VenomComponents";
import { ROOF_HIGH, UPPER_FLOOR_Y } from "./ArenaLayout";
import { CHAMBER_FLOOR } from "./RuinsChamber";
import { VENOM_RACK } from "./VenomStore";

/**
 * The places a mission container can stand, prepared by hand at each of the
 * three sites: each on a surface left clear for it (a shelf deck, a crate's
 * lid, a bench, a pallet, open floor against a wall), reachable from open
 * floor and out of the ways through. Which of them are used in a match, and
 * which one holds the component, is chosen per match (see MatchContainers);
 * this only says where the places are.
 */

/** The kinds of container, each with its own look (see ContainerMeshes). */
export type ContainerKind =
  /** A WayneTech hard equipment case (on a shelf, a crate, a bench). */
  | "tech-case"
  /** A WayneTech electronics storage container (on the floor or a pallet). */
  | "tech-crate"
  /** A protective chemical transport case (Venom). */
  | "chem-case"
  /** A steel chemical storage chest with hazard markings (Venom). */
  | "chem-locker"
  /** A weatherproof, reinforced industrial shipping crate (the roof). */
  | "shipping-crate";

/** Outer size of each kind (m): `w` along its own x, `d` along its own z. */
export const CONTAINER_SIZE: Readonly<
  Record<ContainerKind, { w: number; h: number; d: number }>
> = {
  "tech-case": { w: 0.46, h: 0.19, d: 0.32 },
  "tech-crate": { w: 0.78, h: 0.46, d: 0.52 },
  "chem-case": { w: 0.56, h: 0.27, d: 0.38 },
  "chem-locker": { w: 0.92, h: 0.6, d: 0.56 },
  "shipping-crate": { w: 1.5, h: 0.95, d: 0.95 },
};

export interface ContainerSlot {
  id: string;
  site: ContainerSite;
  kind: ContainerKind;
  /**
   * The centre of its base (on the surface it stands on), and its turn: its
   * front (latches, labels) looks along +z turned by `yaw`, toward the room.
   */
  x: number;
  y: number;
  z: number;
  yaw: number;
  /**
   * It stands on the floor (or a pallet) and is big enough to be in a body's
   * way: it gets a collision box while it is used. A case on a shelf, a lid
   * or a bench does not (what it stands on already stops a body).
   */
  solid: boolean;
}

/**
 * How many of each site's places are used in a match: two WayneTech boxes in
 * the Storage room and four chemical boxes in the Ruins chamber, each at a
 * place drawn at random from its site's, and the roof's one shipping crate.
 * One box at each site holds the component; the rest are empty.
 */
export const CONTAINERS_PER_MATCH: Readonly<Record<ContainerSite, number>> = {
  storage: 2,
  ruins: 4,
  rooftop: 1,
};

/**
 * The Storage room (on the upper floor, its storage end and the nearest end of
 * the hall's shelving): the stolen WayneTech equipment. Three cases on the
 * surfaces (two shelf decks and a crate's lid) and five storage containers on
 * the floor, against the walls and the ends and sides of the shelving, each
 * turned a little differently. The lanes between the doorways stay open.
 * (Heights are above the room's floor.)
 */
const STORAGE: ContainerSlot[] = [
  {
    id: "storage-shelf-west",
    site: "storage",
    kind: "tech-case",
    // The west unit's third deck, its bare south end, facing the aisle.
    x: -8.66,
    y: 1.18,
    z: 18.85,
    yaw: Math.PI / 2 - 0.05,
    solid: false,
  },
  {
    id: "storage-shelf-island",
    site: "storage",
    kind: "tech-case",
    // The island's south unit, second deck, its bare east end.
    x: -4.75,
    y: 0.68,
    z: 19.03,
    yaw: 0.07,
    solid: false,
  },
  {
    id: "storage-crate-lid",
    site: "storage",
    kind: "tech-case",
    // On the low crate's lid between its two battens (south-east corner).
    x: -3.85,
    y: 0.7,
    z: 23.2,
    yaw: Math.PI + 0.12,
    solid: false,
  },
  {
    id: "storage-floor-north",
    site: "storage",
    kind: "tech-crate",
    // The north wall, between the north door and the column.
    x: -5.75,
    y: 0,
    z: 15.62,
    yaw: -0.05,
    solid: true,
  },
  {
    id: "storage-floor-south",
    site: "storage",
    kind: "tech-crate",
    // The south wall, between the drums and the big crate.
    x: -6.82,
    y: 0,
    z: 23.36,
    yaw: Math.PI + 0.07,
    solid: true,
  },
  {
    id: "storage-floor-island-end",
    site: "storage",
    kind: "tech-crate",
    // Set against the island's east end, its front to the aisle.
    x: -3.99,
    y: 0,
    z: 18.74,
    yaw: Math.PI / 2 + 0.1,
    solid: true,
  },
  {
    id: "storage-floor-island-side",
    site: "storage",
    kind: "tech-crate",
    // Left against the island's south side.
    x: -6.42,
    y: 0,
    z: 19.62,
    yaw: 0.13,
    solid: true,
  },
  {
    id: "storage-floor-hall",
    site: "storage",
    kind: "tech-crate",
    // Against the end of the hall's second shelving run.
    x: -1.13,
    y: 0,
    z: 20.72,
    yaw: -Math.PI / 2 - 0.08,
    solid: true,
  },
];

/**
 * The Ruins chamber: chemical cases and chests round its edges (the Venom
 * store's rack, the corners and walls of the hall and its east extension),
 * never in the walk down the middle or in front of the weakened walls.
 */
const RUINS: ContainerSlot[] = [
  {
    id: "ruins-venom-rack",
    site: "ruins",
    kind: "chem-case",
    // The containment rack's middle deck, its east end.
    x: VENOM_RACK.x1 - 0.42,
    y: VENOM_RACK.decks[1],
    z: VENOM_RACK.z0 + VENOM_RACK.depth / 2,
    yaw: 0,
    solid: false,
  },
  {
    id: "ruins-north-wall",
    site: "ruins",
    kind: "chem-locker",
    // Against the hall's north wall, east of the vestibule.
    x: 27.75,
    y: 0,
    z: -6.86,
    yaw: 0,
    solid: true,
  },
  {
    id: "ruins-south-west",
    site: "ruins",
    kind: "chem-locker",
    // The hall's south-west corner, south of the second weak wall.
    x: 19.95,
    y: 0,
    z: 5.32,
    yaw: Math.PI,
    solid: true,
  },
  {
    id: "ruins-east-south",
    site: "ruins",
    kind: "chem-locker",
    // The east extension's south-east corner, past the boiler.
    x: 36.42,
    y: 0,
    z: 4.36,
    yaw: 0,
    solid: true,
  },
  {
    id: "ruins-east-north",
    site: "ruins",
    kind: "chem-case",
    // On the floor past the Venom installation's panel, just off the north
    // wall (in front of the rubble lying against it).
    x: 34.58,
    y: 0,
    z: -6.55,
    yaw: 0.08,
    solid: true,
  },
  {
    id: "ruins-south-wall",
    site: "ruins",
    kind: "chem-case",
    // Against the hall's south wall, east of the way into the far end's bay.
    x: 29.6,
    y: 0,
    z: 5.45,
    yaw: Math.PI - 0.06,
    solid: true,
  },
];

/**
 * The south roof (the Storage room's, the plaza's and the Warehouse's, one
 * level, reached by the south ladder): one shipping crate, at one of these.
 * Each is clear of the roof huts, vents and ducts, with room all round it.
 */
const ROOFTOP: ContainerSlot[] = [
  {
    id: "roof-plaza",
    site: "rooftop",
    kind: "shipping-crate",
    x: 3.6,
    y: ROOF_HIGH,
    z: 22.6,
    yaw: Math.PI + 0.05,
    solid: true,
  },
  {
    id: "roof-storage",
    site: "rooftop",
    kind: "shipping-crate",
    x: -7.35,
    y: ROOF_HIGH,
    z: 20.6,
    yaw: Math.PI / 2 - 0.04,
    solid: true,
  },
  {
    id: "roof-warehouse-west",
    site: "rooftop",
    kind: "shipping-crate",
    x: 20.35,
    y: ROOF_HIGH,
    z: 16.7,
    yaw: Math.PI / 2 + 0.06,
    solid: true,
  },
  {
    id: "roof-warehouse-east",
    site: "rooftop",
    kind: "shipping-crate",
    x: 29.4,
    y: ROOF_HIGH,
    z: 15.6,
    yaw: -0.05,
    solid: true,
  },
];

/**
 * Both are set out from their own room's floor (at 0): the Storage room's is
 * the upper floor, and the chamber's, as it is authored, is sunk in the world
 * to CHAMBER_FLOOR.
 */
const onFloor = (slots: ContainerSlot[], floor: number): ContainerSlot[] =>
  slots.map((s) => ({ ...s, y: s.y + floor }));
const STORAGE_PLACED = onFloor(STORAGE, UPPER_FLOOR_Y);
const RUINS_PLACED = onFloor(RUINS, CHAMBER_FLOOR);

/** Every prepared place, by site. */
export const CONTAINER_SLOTS: Readonly<
  Record<ContainerSite, readonly ContainerSlot[]>
> = {
  storage: STORAGE_PLACED,
  ruins: RUINS_PLACED,
  rooftop: ROOFTOP,
};

/** Every prepared place, all sites together. */
export const ALL_CONTAINER_SLOTS: readonly ContainerSlot[] = [
  ...STORAGE_PLACED,
  ...RUINS_PLACED,
  ...ROOFTOP,
];

/**
 * The axis-aligned box round a container at a place (world terms), as a
 * collision solid takes it.
 */
export function slotBox(slot: ContainerSlot): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  bottom: number;
  top: number;
} {
  const { w, h, d } = CONTAINER_SIZE[slot.kind];
  const c = Math.abs(Math.cos(slot.yaw));
  const s = Math.abs(Math.sin(slot.yaw));
  const hx = (c * w + s * d) / 2;
  const hz = (s * w + c * d) / 2;

  return {
    minX: slot.x - hx,
    maxX: slot.x + hx,
    minZ: slot.z - hz,
    maxZ: slot.z + hz,
    bottom: slot.y,
    top: slot.y + h,
  };
}
