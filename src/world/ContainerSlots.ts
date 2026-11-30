import type { ContainerSite } from "../mission/VenomComponents";
import { ROOF_HIGH } from "./ArenaLayout";
import { CHAMBER_FLOOR, FAR_STORE } from "./RuinsChamber";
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
 * How many of each site's places are used in a match: four boxes in the whole
 * of the Ruins (two in its storage bay, two in the chamber), each at a place
 * drawn at random from its site's, and the roof's one shipping crate.
 */
export const CONTAINERS_PER_MATCH: Readonly<Record<ContainerSite, number>> = {
  storage: 2,
  ruins: 2,
  rooftop: 1,
};

const { back, levels, rack, crates, bench, pallets } = FAR_STORE;

/**
 * The Ruins' storage bay (the Storage Room): the stolen WayneTech equipment.
 * Three cases on the surfaces (the rack, the big crate, the bench) and five
 * storage containers on the floor (on the pallets and against the west, back
 * and east walls and in the back corner). The middle of the bay stays open.
 */
const STORAGE: ContainerSlot[] = [
  {
    id: "storage-rack",
    site: "storage",
    kind: "tech-case",
    // The east bay's middle deck, its clear west half, toward the front.
    x: (rack.a + rack.b) / 2 + 0.45,
    y: levels[1],
    z: back - rack.depth / 2 - 0.06,
    yaw: Math.PI + 0.06,
    solid: false,
  },
  {
    id: "storage-crate-large",
    site: "storage",
    kind: "tech-case",
    // On the lid between its two battens.
    x: crates[0].x,
    y: crates[0].h,
    z: crates[0].z,
    yaw: Math.PI / 2 - 0.2,
    solid: false,
  },
  {
    id: "storage-floor-corner",
    site: "storage",
    kind: "tech-crate",
    // The back corner west of the rack, its front to the bay.
    x: 21.47,
    y: 0,
    z: 11.25,
    yaw: Math.PI / 2,
    solid: true,
  },
  {
    id: "storage-bench",
    site: "storage",
    kind: "tech-case",
    // The clear middle of the top, between the vise and the spanner.
    x: (bench.x0 + bench.x1) / 2 - 0.05,
    y: bench.top,
    z: (bench.z0 + bench.z1) / 2 - 0.25,
    yaw: -Math.PI / 2,
    solid: false,
  },
  {
    id: "storage-pallets",
    site: "storage",
    kind: "tech-crate",
    x: pallets.x - 0.02,
    y: 0.25,
    z: pallets.z,
    yaw: Math.PI + 0.04,
    solid: true,
  },
  {
    id: "storage-floor-west",
    site: "storage",
    kind: "tech-crate",
    x: 21.64,
    y: 0,
    z: 7.45,
    yaw: Math.PI / 2,
    solid: true,
  },
  {
    id: "storage-floor-back",
    site: "storage",
    kind: "tech-crate",
    x: 25.5,
    y: 0,
    z: back - 0.34,
    yaw: Math.PI,
    solid: true,
  },
  {
    id: "storage-floor-east",
    site: "storage",
    kind: "tech-crate",
    x: 26.68,
    y: 0,
    z: 9.35,
    yaw: -Math.PI / 2,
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
    // Against the hall's south wall, east of the way into the storage bay.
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
 * The chamber's places are set out on its own floor (at 0, as it is
 * authored): in the world that floor is sunk to CHAMBER_FLOOR.
 */
const sunk = (slots: ContainerSlot[]): ContainerSlot[] =>
  slots.map((s) => ({ ...s, y: s.y + CHAMBER_FLOOR }));
const STORAGE_PLACED = sunk(STORAGE);
const RUINS_PLACED = sunk(RUINS);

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
