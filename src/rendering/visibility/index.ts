/**
 * Room visibility culling: which rooms, the switch, and where the baked data
 * comes from. See runtime.ts for how it hides things, and
 * tools/visibility/README.md for how to rebake after the map changes.
 */

/** Master switch: false turns room culling off for everyone. */
export const ROOM_CULLING = true;

/** The only rooms culled (the NW yard and the Ruins). */
export const CULLED_ROOMS: readonly string[] = ["room-spawn-nw", "room-ruins-chamber"];

/** The baked data, served from public/. */
export const DATA_PATH = "visibility/rooms.json";

/** Off by the switch, or for one visit by `?visibility=off`. */
export function roomCullingWanted(search: string = location.search): boolean {
  return ROOM_CULLING && new URLSearchParams(search).get("visibility") !== "off";
}

/** The baked data, or null when it cannot be had (nothing is then culled). */
export async function loadVisibilityData(base: string = import.meta.env.BASE_URL): Promise<unknown> {
  try {
    const response = await fetch(`${base}${DATA_PATH}`, { cache: "no-cache" });

    return response.ok ? ((await response.json()) as unknown) : null;
  } catch {
    return null;
  }
}
