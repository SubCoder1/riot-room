import type { MissionPickupType } from "../world/ArenaLayout";

/**
 * The three Venom components the thugs have gathered, one at each of three
 * places. Each is a mission pickup: it lies hidden in one container of its
 * place (see MatchContainers), and taking it completes its objective.
 */

/** The three places a component is hidden in. */
export type ContainerSite = "storage" | "ruins" | "rooftop";

export interface VenomComponent {
  /** The component's own id (also its pickup's, prefixed `mission-`). */
  readonly id: string;
  readonly label: string;
  /** The pickup type taken (what the objective listens for). */
  readonly pickupType: MissionPickupType;
  readonly objectiveId: string;
  /** Where it is hidden. */
  readonly site: ContainerSite;
}

export const VENOM_COMPONENTS: readonly VenomComponent[] = [
  {
    id: "stabilization-module",
    label: "WayneTech Stabilization Module",
    pickupType: "WT_STABILIZER",
    objectiveId: "recover-stabilization-module",
    site: "storage",
  },
  {
    id: "venom-compound",
    label: "Venom Compound",
    pickupType: "VENOM_COMPOUND",
    objectiveId: "recover-venom-compound",
    site: "ruins",
  },
  {
    id: "delivery-assembly",
    label: "Venom Delivery Assembly",
    pickupType: "VENOM_DELIVERY",
    objectiveId: "recover-delivery-assembly",
    site: "rooftop",
  },
];

/** The component hidden at a place. */
export function componentAt(site: ContainerSite): VenomComponent {
  const found = VENOM_COMPONENTS.find((c) => c.site === site);

  if (!found) {
    throw new Error(`No component at ${site}`);
  }

  return found;
}

/** Whether a pickup type is one of the Venom components'. */
export function isMissionPickup(type: string): type is MissionPickupType {
  return VENOM_COMPONENTS.some((c) => c.pickupType === type);
}

/** The component taken as a pickup of this type. */
export function componentForPickup(type: MissionPickupType): VenomComponent {
  const found = VENOM_COMPONENTS.find((c) => c.pickupType === type);

  if (!found) {
    throw new Error(`No component for ${type}`);
  }

  return found;
}
