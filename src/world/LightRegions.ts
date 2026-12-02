import * as THREE from "three";

import type {
  ArenaLayout,
  LightDefinition,
  RoomDefinition,
} from "./ArenaLayout";

/**
 * Room-aware lighting. A lamp with no shadow lights whatever is in its range,
 * walls or not; shadows for every lamp would cost a render pass and a texture
 * slot each. Instead the lighting shader finds out once per pixel which room
 * the pixel is inside (or beside the door of), and each lamp, tagged with the
 * room it belongs to (or "outdoors"), only lights pixels that are in its room,
 * at its room's doors, or, for an outdoor lamp, not inside any room. Each lamp's
 * test is one comparison of whole numbers: no loops, no arrays, no texture, no
 * extra pass, so it costs next to nothing however many lamps there are.
 *
 * A lamp's tag is a tiny change to its `decay` (2 plus a number of 0.0004s: a
 * few per cent dimmer far away, and nothing else reads it). The rooms' boxes
 * are constants written into the shader text, so every ordinary lit material
 * picks them up without being touched. Lights that come and go while the game
 * runs (a fire, a blast) are tagged again every frame with `dynamicDecayAt`.
 */

/** How much each region adds to a lamp's decay (so the shader can tell it which). */
const STEP = 0.0004;
/** The tag of a light that is outdoors (room -1; the tag is room + 2). */
export const OUTDOORS_DECAY = 2 + 1 * STEP;
/** The tag a moving light starts with (it is tagged again every frame). */
export const DYNAMIC_DECAY = OUTDOORS_DECAY;
/** How far a light is let through a door, each way (m). */
const PORTAL = 3.5;
/**
 * How far a room's inside begins from its bounds. The walls are centred on the
 * bounds (0.15 m each side of them), so their inside faces are 0.15 m in: the
 * inside must begin just short of that, or the walls' inner faces and the strip
 * of floor along them count as outdoors and an outdoor lamp lights them (a thin
 * bright line along every wall's foot and edges). The outer faces, 0.15 m the
 * other way, stay outside.
 */
const WALL = 0.12;
/** The Ruins' walls (the north wing's slab on its west, the pit walls) have their faces outside its room box: its regions reach out past them. */
const wallOf = (room: RoomDefinition): number =>
  room.id === "room-server" ? -0.35 : WALL;
/** Lamps whose light is meant to cross a wall (a glass cover over a room). */
const THROUGH_GLASS = new Set(["halogen-wall-storage", "halogen-roof-east"]);

interface Box {
  min: [number, number, number];
  max: [number, number, number];
}

export interface LightRegions {
  /** Each region's lamp, and the decay that marks it. */
  decays: Map<string, number>;
  /** Shader text: the constants and the function that is asked. */
  glsl: string;
}

/**
 * Rooms whose lit volume reaches below their floor: the Ruins' north half has
 * no floor and the ground is its lower level (y 0), so its lamps light that too.
 */
const LOWER_FLOOR: Record<string, number> = { "room-server": 0 };

const floorOf = (room: RoomDefinition): number =>
  LOWER_FLOOR[room.id] ?? room.floorY;

/**
 * Rooms of two levels with a floor between them: a lamp down below must not
 * light the level above through it, nor one up above the level below. A shadowless
 * lamp lights whatever faces it inside its region, solid floor or not, so such
 * a room is two regions, split at this height (the middle of its upper
 * floor's thickness: the underside of the floor belongs to the lower level,
 * its top to the upper). The Ruins: its lower floor (y 0) lies under the
 * walkway (a slab 0.5 m thick at y 3.5 to 4), and the lamps in the pit lit the
 * walls, crates and ceiling of the walkway level through it.
 */
const SPLIT_AT: Record<string, number> = { "room-server": 3.75 };

/**
 * Above this height the walkway level's roof space belongs to the lower region
 * too: a lamp hung from the roof over the opening lights the whole of the roof
 * and the walls up there, with no hard edge where the floor below begins.
 */
const HIGH_AT = 7.5;

/**
 * Where the floor between the levels is missing (open over the lower level,
 * so its lamps do light the walls and roof above there): the part of a split
 * room's upper level that belongs to the lower region. The Ruins' walkway
 * floor has broken away north of z -17.4 (every slice ends south of it).
 */
const OPEN_ABOVE: Record<string, { minZ: number; maxZ: number }> = {
  "room-server": { minZ: -24, maxZ: -17.4 },
};

/** Where a room's ceiling is: the top of its tallest wall. */
function ceilingOf(layout: ArenaLayout, room: RoomDefinition): number {
  let top = room.floorY + 3.8;

  for (const wall of layout.walls) {
    if (wall.id.startsWith(`${room.id}-wall`)) {
      top = Math.max(top, wall.height);
    }
  }

  return Math.min(top, room.floorY + 8);
}

/** The inside of a room: what its lamp may light (its lower level, if it is split). */
function inside(layout: ArenaLayout, room: RoomDefinition): Box {
  const split = SPLIT_AT[room.id];

  return {
    min: [
      room.minX + wallOf(room),
      floorOf(room) - 0.05,
      room.minZ + wallOf(room),
    ],
    max: [
      room.maxX - wallOf(room),
      split ?? ceilingOf(layout, room) + 0.02,
      room.maxZ - wallOf(room),
    ],
  };
}

/** The upper level of a split room: over its floor, and over the opening in it. */
function upperInside(
  layout: ArenaLayout,
  room: RoomDefinition,
): { over: Box; open: Box | null; high: Box } {
  const open = OPEN_ABOVE[room.id];
  const top = ceilingOf(layout, room) + 0.02;
  const minZ = room.minZ + wallOf(room);
  const maxZ = room.maxZ - wallOf(room);

  return {
    over: {
      min: [
        room.minX + wallOf(room),
        SPLIT_AT[room.id],
        open ? open.maxZ : minZ,
      ],
      max: [room.maxX - wallOf(room), Math.min(top, HIGH_AT), maxZ],
    },
    open: open
      ? {
          min: [
            room.minX + wallOf(room),
            SPLIT_AT[room.id],
            Math.max(open.minZ, minZ),
          ],
          max: [room.maxX - wallOf(room), top, open.maxZ],
        }
      : null,
    high: {
      min: [room.minX + wallOf(room), HIGH_AT, minZ],
      max: [room.maxX - wallOf(room), top, maxZ],
    },
  };
}

/** The light that goes through each of a room's doors, both ways. */
function portals(room: RoomDefinition): Box[] {
  return room.doors.map((door) => {
    const half = door.width / 2 + 0.2;
    const y: [number, number] = [room.floorY - 0.05, room.floorY + 3.6];

    if (door.side === "e" || door.side === "w") {
      const x = door.side === "e" ? room.maxX : room.minX;

      return {
        min: [x - PORTAL, y[0], door.at - half],
        max: [x + PORTAL, y[1], door.at + half],
      };
    }

    const z = door.side === "n" ? room.minZ : room.maxZ;

    return {
      min: [door.at - half, y[0], z - PORTAL],
      max: [door.at + half, y[1], z + PORTAL],
    };
  });
}

const f = (n: number): string => n.toFixed(3);
const vec = (v: readonly number[]): string => `vec3(${v.map(f).join(", ")})`;
const list = (items: Box[], pick: "min" | "max"): string =>
  items.map((b) => vec(b[pick])).join(", ");

/** The distance from a point to a box (0 inside it). */
function distanceTo(box: Box, x: number, y: number, z: number): number {
  return Math.hypot(
    Math.max(box.min[0] - x, 0, x - box.max[0]),
    Math.max(box.min[1] - y, 0, y - box.max[1]),
    Math.max(box.min[2] - z, 0, z - box.max[2]),
  );
}

/** Every room's inside, in layout order, once the regions are built. */
let dynamicRooms: Box[] = [];
/** The region each of those boxes belongs to. */
let dynamicIds: number[] = [];
/** How many regions there are, and each one's upper level (or -1), once built. */
let regionCount = 0;
let regionUpOf: number[] = [];
/** The tag (decay) each lamp of the layout was given, by its name. */
let staticDecays = new Map<string, number>();

/**
 * The tag for a light at (x, y, z) that moves (a fire, a blast): the room it is
 * in, or outdoors (a fire in an alley does not light the room beside it).
 */
export function dynamicDecayAt(x: number, y: number, z: number): number {
  for (let r = 0; r < dynamicRooms.length; r++) {
    if (distanceTo(dynamicRooms[r], x, y, z) === 0) {
      return 2 + (dynamicIds[r] + 2) * STEP;
    }
  }

  return OUTDOORS_DECAY;
}

/** Works out each lamp's tag and writes the shader text for the rooms. */
export function buildLightRegions(
  layout: ArenaLayout,
  lights: readonly LightDefinition[],
): LightRegions {
  const decays = new Map<string, number>();
  const rooms = layout.rooms.map((r) => inside(layout, r));
  // Which region each box belongs to (a room's own box is its own region).
  const regionOf: number[] = rooms.map((_, i) => i);
  // The upper level of each split room is a region of its own, after the
  // rooms; the part of it over the opening in the floor between the levels
  // belongs to the lower region.
  const upper = new Map<number, number>();

  layout.rooms.forEach((r, i) => {
    if (SPLIT_AT[r.id] !== undefined) {
      const levels = upperInside(layout, r);

      upper.set(i, rooms.length);
      rooms.push(levels.over);
      regionOf.push(rooms.length - 1);

      // (The roof space belongs to the walkway level: a fire on it lights the
      // walls up to the roof, and the roof's own lamps light both levels.)
      rooms.push(levels.high);
      regionOf.push(upper.get(i) as number);

      if (levels.open) {
        rooms.push(levels.open);
        regionOf.push(i);
      }
    }
  });

  const doorBoxes: Box[] = [];
  const doorRoom: number[] = [];

  layout.rooms.forEach((r, i) => {
    for (const box of portals(r)) {
      doorBoxes.push(box);
      // (A split room's doors are on its upper level.)
      doorRoom.push(upper.get(i) ?? i);
    }
  });

  dynamicRooms = rooms;
  dynamicIds = regionOf;

  for (const light of lights) {
    if (light.castShadow === true || THROUGH_GLASS.has(light.id)) {
      continue;
    }

    let home = layout.rooms.findIndex(
      (r) =>
        light.x > r.minX &&
        light.x < r.maxX &&
        light.z > r.minZ &&
        light.z < r.maxZ &&
        light.y > floorOf(r) &&
        light.y < ceilingOf(layout, r),
    );

    // A lamp in the upper level of a split room lights that level only.
    if (
      home >= 0 &&
      upper.has(home) &&
      light.y >= SPLIT_AT[layout.rooms[home].id] &&
      // (A lamp over the opening in the floor lights the lower level too.)
      !(
        OPEN_ABOVE[layout.rooms[home].id] &&
        light.z < OPEN_ABOVE[layout.rooms[home].id].maxZ
      )
    ) {
      home = upper.get(home) as number;
    }

    decays.set(light.id, home >= 0 ? 2 + (home + 2) * STEP : OUTDOORS_DECAY);
  }

  const rn = Math.max(rooms.length, 1);
  // Rooms that are open to the sky (the lightning's sky light may reach them);
  // in every other room it is kept out, so a flash cannot show at a corner.
  const OPEN_SKY = new Set(["room-spawn-nw", "room-hall", "room-server"]);
  // How much of the hemisphere (ambient) light each region gets, per colour: a
  // deep underground chamber gets about two fifths of it, a dark grey with a
  // little green in it (the green tubes' bounce, not blue), so the tubes are
  // what is seen but the shapes in their shadow (broken concrete, bars,
  // rubble) still read instead of going black.
  const ambList =
    rooms
      .map((_, r) =>
        layout.rooms[r]?.id === "room-ruins-chamber"
          ? "vec3( 5.6, 8.0, 5.2 )"
          : "vec3( 1.0 )",
      )
      .join(", ") || "vec3( 1.0 )";
  const skyList =
    rooms
      .map((_, r) => {
        const own = layout.rooms.findIndex(
          (room, i) => i === r && OPEN_SKY.has(room.id),
        );

        return own >= 0 ? 1 : 0;
      })
      .join(", ") || "0";
  const dn = Math.max(doorBoxes.length, 1);
  const rl = (items: Box[], pick: "min" | "max"): string =>
    items.length ? list(items, pick) : "vec3(0.0)";

  // For each region: the upper region of the same room (or -1). A lamp hung
  // from the roof (above 8 m) lights both levels of its room, so no edge shows.
  regionUpOf = rooms.map((_, r) => upper.get(r) ?? -1);
  regionCount = rooms.length;
  staticDecays = decays;

  const upList = regionUpOf.join(", ") || "-1";

  const glsl = /* glsl */ `
    const int LR_ROOMS = ${rooms.length};
    const int LR_DOORS = ${doorBoxes.length};
    const vec3 RM_MIN[${rn}] = vec3[${rn}](${rl(rooms, "min")});
    const vec3 RM_MAX[${rn}] = vec3[${rn}](${rl(rooms, "max")});
    const vec3 AMB[${rn}] = vec3[${rn}](${ambList});
    const int SKY_OK[${rn}] = int[${rn}](${skyList});
    const int UP_OF[${rn}] = int[${rn}](${upList});
    const int RM_ID[${rn}] = int[${rn}](${regionOf.length ? regionOf.join(", ") : "0"});
    const vec3 DR_MIN[${dn}] = vec3[${dn}](${rl(doorBoxes, "min")});
    const vec3 DR_MAX[${dn}] = vec3[${dn}](${rl(doorBoxes, "max")});
    const int DR_ROOM[${dn}] = int[${dn}](${doorRoom.length ? doorRoom.join(", ") : "0"});

    // Once per pixel: the room it is inside (-1 if none), and the room whose
    // door it is beside (-1 if none).
    vec3 lrWorld;
    void lrLocate( vec3 viewPosition, out int inRoom, out int atDoor ) {
      vec3 p = ( ( vec4( viewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
      lrWorld = p;

      inRoom = -1;
      atDoor = -1;

      for ( int r = 0; r < LR_ROOMS; r ++ ) {
        if ( all( greaterThanEqual( p, RM_MIN[ r ] ) ) && all( lessThanEqual( p, RM_MAX[ r ] ) ) ) {
          inRoom = RM_ID[ r ];
          break;
        }
      }

      for ( int k = 0; k < LR_DOORS; k ++ ) {
        if ( all( greaterThanEqual( p, DR_MIN[ k ] ) ) && all( lessThanEqual( p, DR_MAX[ k ] ) ) ) {
          atDoor = DR_ROOM[ k ];
          break;
        }
      }
    }

    // The sky light: 1 outdoors and in rooms open to the sky, 0 in a roofed room.
    vec3 lrAmbient( int inRoom ) {
      return inRoom < 0 ? vec3( 1.0 ) : AMB[ inRoom ];
    }

    float lrSky( int inRoom ) {
      return ( inRoom < 0 || SKY_OK[ inRoom ] == 1 ) ? 1.0 : 0.0;
    }

    // Per lamp: 1 where it may light the pixel, 0 where not. The lamp's tag
    // is its room plus 2 (outdoors is 1); an ordinary light has none.
    float lrAllow( float decay, int inRoom, int atDoor, vec3 lampView ) {
      int tag = int( floor( ( decay - 2.0 ) / ${STEP} + 0.5 ) );
      int room = tag - 2;
      // (An outdoor lamp has no room: "no door here" must not count as its
      // room, or it would light every interior away from the doors.)
      float roofY = ( ( vec4( lampView, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).y;
      bool both = room >= 0 && roofY > 8.0 && inRoom >= 0 && UP_OF[ room ] == inRoom;
      bool ok = tag <= 0 || both || inRoom == room || ( room >= 0 && atDoor == room ) || ( room < 0 && atDoor >= 0 && atDoor == inRoom );

      // A lamp above a deck must not light the ground under it (nor one below
      // light the deck above), whatever its region: the decks are 4 m up, round
      // the open middle of the map (x -18 to 18, z -12 to 12), and a lamp with
      // no shadows (or the roof floodlights that shine through glass) ignores them.
      // (A lamp in a room of the ground floor, or the fires, are below 3.8 m.)
      if ( ok && ( tag <= 0 || room < 0 ) ) {
        float lampY = ( ( vec4( lampView, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).y;
        // (A lamp on the decks, 4 to 12 m up, never lights the ground at all,
        // the open middle included; the tall roof floodlights still do.)
        bool deckLamp = lampY > 4.1 && lampY < 12.0;
        bool under = deckLamp || abs( lrWorld.x ) > 18.0 || abs( lrWorld.z ) > 12.0;

        if ( under && ( ( lrWorld.y < 3.9 && lampY > 4.1 ) || ( lrWorld.y > 3.9 && lampY < 3.8 ) ) ) {
          ok = false;
        }
      }

      return ok ? 1.0 : 0.0;
    }
  `;

  return { decays, glsl };
}

const originals: { pars?: string; begin?: string } = {};

/** The regions' shader text (see buildLightRegions), once installed. */
let regionsGlsl = "";

/**
 * Each region's lamps, as indexes into three's light arrays (see
 * syncLightLists), or null until they are known: then every lamp is asked at
 * every pixel, as before.
 */
let lampLists: { glsl: string; point: string; spot: string } | null = null;

/**
 * Writes the regions into the lighting shader chunks every lit material shares.
 * Do it before anything is first drawn (a program is built from the chunks
 * once); doing it again replaces the regions.
 */
export function installLightRegions(glsl: string): void {
  regionsGlsl = glsl;
  writeChunks();
}

function writeChunks(): void {
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;

  originals.pars ??= chunks.lights_pars_begin;
  originals.begin ??= chunks.lights_fragment_begin;

  chunks.lights_pars_begin = `${originals.pars}
${regionsGlsl}
${lampLists?.glsl ?? ""}`;

  let begin = originals.begin;
  const locate = "vec3 geometryPosition = - vViewPosition;";

  if (begin.includes(locate)) {
    begin = begin.replace(
      locate,
      `${locate}
	int lrInRoom;
	int lrAtDoor;
	lrLocate( geometryPosition, lrInRoom, lrAtDoor );`,
    );
  }

  const hemi =
    "irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );";

  if (begin.includes(hemi)) {
    begin = begin.replace(
      hemi,
      "irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal ) * lrAmbient( lrInRoom );",
    );
  }

  const sky = "getDirectionalLightInfo( directionalLight, directLight );";

  if (begin.includes(sky)) {
    begin = begin.replace(
      sky,
      `${sky}
		directLight.color *= lrSky( lrInRoom );
		directLight.visible = directLight.visible && directLight.color != vec3( 0.0 );`,
    );
  }

  for (const [info, light] of [
    [
      "getPointLightInfo( pointLight, geometryPosition, directLight );",
      "pointLight",
    ],
    [
      "getSpotLightInfo( spotLight, geometryPosition, directLight );",
      "spotLight",
    ],
  ] as const) {
    if (begin.includes(info)) {
      begin = begin.replace(
        info,
        `${info}
		// (Out of its reach or its cone, its colour is nil already: no need to ask.)
		if ( directLight.visible ) directLight.color *= lrAllow( ${light}.decay, lrInRoom, lrAtDoor, ${light}.position );
		directLight.visible = directLight.visible && directLight.color != vec3( 0.0 );`,
      );
    }
  }

  // A lamp that gives this pixel no light (out of its reach or its cone, in
  // another room, or switched off) is skipped: its shadow map is not read
  // (the shadow lookups already ask `visible`) and its lighting is not worked
  // out. Every term of that lighting is scaled by the lamp's colour, so a lamp
  // whose colour here is nil added exactly nothing; with some forty-seven
  // lamps on the map, every pixel worked them all out.
  const direct =
    "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";

  begin = begin
    .split(direct)
    .join(`if ( directLight.visible ) ${direct}`);

  // With the lamp lists known: three's own loops run over the lamps with
  // shadows only (they come first in its arrays), and the lamps without go
  // through the lists of this pixel's room and door (see syncLightLists).
  const pointLoop = "for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {";
  const spotLoop = "for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {";
  const afterPoint = "#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )";
  const afterSpot = "#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )";

  if (
    lampLists &&
    begin.includes(pointLoop) &&
    begin.includes(spotLoop) &&
    begin.includes(afterPoint) &&
    begin.includes(afterSpot)
  ) {
    begin = begin
      .replace(pointLoop, "for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {")
      .replace(spotLoop, "for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {")
      .replace(afterPoint, `${lampLists.point}\n${afterPoint}`)
      .replace(afterSpot, `${lampLists.spot}\n${afterSpot}`);
  }

  chunks.lights_fragment_begin = begin;
}

/** A lamp's tag as the shader reads it (0 or less: none; 1: outdoors; room + 2). */
function tagOf(decay: number): number {
  return Math.floor((decay - 2) / STEP + 0.5);
}

/** A list of whole numbers as a shader constant (never empty). */
function intArray(name: string, values: readonly number[]): string {
  const items = values.length ? values : [0];

  return `const int ${name}[${items.length}] = int[${items.length}](${items.join(", ")});`;
}

/** Lists per key as one flat array and the offsets of each key's run in it. */
function flatLists(name: string, lists: readonly number[][]): string {
  const offsets = [0];
  const flat: number[] = [];

  for (const list of lists) {
    flat.push(...list);
    offsets.push(flat.length);
  }

  return `${intArray(name, flat)}\n${intArray(`${name}_AT`, offsets)}`;
}

/** One kind of lamp's lists (indexes into three's array of that kind). */
interface KindLists {
  /** The lamps asked at every pixel. */
  global: number[];
  /** Per region + 1 (0: outdoors): the lamps that may light a pixel in it. */
  rooms: number[][];
  /** Per region: the lamps that may light a pixel at its doors. */
  doors: number[][];
  /** The outdoor lamps, for a pixel inside a room at its own door. */
  outdoors: number[];
}

/**
 * The shader code that lights a pixel with one kind of lamp without shadows
 * (`P`: point, `S`: spot), from its lists: the lamps no region holds (fires,
 * blasts and the flame in hand), the lamps of the pixel's room (outdoors: the
 * outdoor lamps), those of the room whose door it is at, and, at its own
 * room's door, the outdoor lamps. Each lamp is asked exactly what three's own
 * loop asked of every lamp. Every lamp is read at a fixed place in three's
 * array, chosen by a switch on the pixel's room: read at a place worked out
 * while drawing, the array was copied whole for every read.
 */
function lampCode(kind: "P" | "S", lists: KindLists): string {
  const point = kind === "P";
  const type = point ? "PointLight" : "SpotLight";
  const array = point ? "pointLights" : "spotLights";
  const info = point ? "getPointLightInfo" : "getSpotLightInfo";
  const count = point ? "NUM_POINT_LIGHTS" : "NUM_SPOT_LIGHTS";
  const shadows = point ? "NUM_POINT_LIGHT_SHADOWS" : "NUM_SPOT_LIGHT_SHADOWS";
  const lamp = (index: number, onlyIf = ""): string => {
    const body = /* glsl */ `
			${info}( lrLamp, geometryPosition, directLight );
			if ( directLight.visible ) directLight.color *= lrAllow( lrLamp.decay, lrInRoom, lrAtDoor, lrLamp.position );
			directLight.visible = directLight.visible && directLight.color != vec3( 0.0 );
			if ( directLight.visible ) RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );`;

    return /* glsl */ `
			lrLamp = ${array}[ ${index} ];
			${onlyIf ? `if ( ${onlyIf} ) {${body}\n\t\t\t}` : body}`;
  };
  const cases = (
    on: string,
    lists: number[][],
    keyOf: (i: number) => number,
    onlyIf: (key: number) => string = () => "",
  ): string => {
    const filled = lists
      .map((list, i) => ({ key: keyOf(i), list }))
      .filter((c) => c.list.length > 0);

    if (filled.length === 0) {
      return "";
    }

    return /* glsl */ `
		switch ( ${on} ) {${filled
      .map(
        (c) => `
			case ${c.key}: {${c.list.map((index) => lamp(index, onlyIf(c.key))).join("")}
			} break;`,
      )
      .join("")}
			default: break;
		}`;
  };

  return /* glsl */ `
#if ( ${count} > ${shadows} ) && defined( RE_Direct )
	{
		${type} lrLamp;
		${lists.global.map((index) => lamp(index)).join("")}
		${cases("lrInRoom", lists.rooms, (i) => i - 1)}
		if ( lrAtDoor >= 0 && lrAtDoor != lrInRoom ) {
			${cases(
        "lrAtDoor",
        lists.doors,
        (i) => i,
        // (A roof lamp of that room lighting this, its upper level, was asked
        // with this room's own lamps.)
        (door) =>
          `!( lrInRoom >= 0 && UP_OF[ ${door} ] == lrInRoom && ( ( vec4( lrLamp.position, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).y > 8.0 )`,
      )}
		}
		if ( lrAtDoor >= 0 && lrAtDoor == lrInRoom ) {
			${lists.outdoors.map((index) => lamp(index)).join("")}
		}
	}
#endif`;
}

/** The lamps the lists were last made for (see syncLightLists). */
let listedSignature = "";
let listsVersion = 0;
let knownLights: THREE.Light[] | null = null;
let framesSinceSearch = 0;
const worldPosition = new THREE.Vector3();
/**
 * The untagged lamps listed by their reach (see syncLightLists), and where
 * each stood when listed; and those that have since moved, which are asked
 * everywhere from then on (a lamp that moves would otherwise be listed again
 * every frame).
 */
const placedAt = new Map<THREE.Light, THREE.Vector3>();
const moving = new WeakSet<THREE.Light>();

/** Whether a lamp's light can reach into a box at all (it is nil past `distance`). */
function reaches(position: THREE.Vector3, range: number, box: Box): boolean {
  return distanceTo(box, position.x, position.y, position.z) <= range + 0.01;
}

/** Whether a lamp's whole reach lies inside one room's box (none of it outdoors). */
function enclosed(position: THREE.Vector3, range: number): boolean {
  return dynamicRooms.some(
    (b) =>
      position.x - range >= b.min[0] &&
      position.x + range <= b.max[0] &&
      position.y - range >= b.min[1] &&
      position.y + range <= b.max[1] &&
      position.z - range >= b.min[2] &&
      position.z + range <= b.max[2],
  );
}

/** Whether three draws this object: it and everything it hangs from are shown. */
function shown(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) {
    if (!o.visible) {
      return false;
    }
  }

  return true;
}

/**
 * Makes the lamp lists for the lights in `scene` as three will draw them: the
 * shown point and spot lights in scene order, those with shadows first. Call
 * it before a frame is drawn (and before shaders are compiled): it costs next
 * to nothing when nothing changed. If the lights change (one shown, hidden,
 * added or retagged), the lists are made again; programs already built with
 * the same counts of lights are rebuilt (their materials get a new define), as
 * a program with old lists would light with the wrong lamps.
 */
export function syncLightLists(scene: THREE.Object3D): void {
  // (The lamps are found once, and looked for again now and then in case one
  // was added: the game keeps a fixed set, at no strength when not lit.)
  if (!knownLights || framesSinceSearch++ >= 120) {
    framesSinceSearch = 0;

    const found: THREE.Light[] = [];

    scene.traverse((o) => {
      if ((o as THREE.PointLight).isPointLight || (o as THREE.SpotLight).isSpotLight) {
        found.push(o as THREE.Light);
      }
    });
    knownLights = found;
  }

  const lists = { P: [] as THREE.Light[], S: [] as THREE.Light[] };

  for (const light of knownLights) {
    if (!shown(light)) {
      continue;
    }

    lists[(light as THREE.PointLight).isPointLight ? "P" : "S"].push(light);
  }

  // Three's order: the lights with shadows first, otherwise in scene order.
  for (const kind of ["P", "S"] as const) {
    lists[kind] = [
      ...lists[kind].filter((l) => l.castShadow),
      ...lists[kind].filter((l) => !l.castShadow),
    ];
  }

  // A lamp is listed by its room only if its tag is the one the layout gave
  // it (a moving light is retagged every frame: it is asked everywhere).
  const roomOf = (light: THREE.Light): number | null => {
    const decay = (light as THREE.PointLight).decay;
    const given = staticDecays.get(light.name);

    if (given === undefined || given !== decay || tagOf(decay) <= 0) {
      return null;
    }

    return tagOf(decay) - 2;
  };
  // An untagged lamp listed by its reach that has moved is asked everywhere
  // from now on (so the lists change once, not every frame it moves).
  for (const [light, at] of placedAt) {
    if (light.getWorldPosition(worldPosition).distanceTo(at) > 0.01) {
      moving.add(light);
      placedAt.delete(light);
    }
  }

  const signature = (["P", "S"] as const)
    .map((kind) =>
      lists[kind]
        .map(
          (l) =>
            `${l.id}:${l.castShadow ? 1 : 0}:${roomOf(l)}:${moving.has(l) ? 1 : 0}`,
        )
        .join(","),
    )
    .join("|");

  if (signature === listedSignature) {
    return;
  }

  placedAt.clear();

  const glsl: string[] = [];
  const made: Record<"P" | "S", KindLists> = {
    P: { global: [], rooms: [], doors: [], outdoors: [] },
    S: { global: [], rooms: [], doors: [], outdoors: [] },
  };

  for (const kind of ["P", "S"] as const) {
    const global: number[] = [];
    // Per region + 1 (0: outdoors).
    const rooms: number[][] = Array.from({ length: regionCount + 1 }, () => []);
    const doors: number[][] = Array.from({ length: Math.max(regionCount, 1) }, () => []);
    const outdoors: number[] = [];

    lists[kind].forEach((light, index) => {
      if (light.castShadow) {
        return;
      }

      const room = roomOf(light);
      const range = (light as THREE.PointLight).distance;

      light.getWorldPosition(worldPosition);

      // Any other light that stays put (the Venom lights, the floodlights over
      // glass), tagged or not: it gives nothing past its distance, so it is
      // listed for each region its reach gets into, and for outdoors unless
      // all of its reach is inside one room; its tag is asked at the pixel as
      // ever. (A light marked `roaming`, which goes wherever a flame or a
      // blast is, is asked everywhere, as is one that has moved or reaches
      // without end.)
      const untagged =
        room === null &&
        light.userData.roaming !== true &&
        !moving.has(light) &&
        range > 0;

      if (untagged) {
        placedAt.set(light, worldPosition.clone());

        if (!enclosed(worldPosition, range)) {
          rooms[0].push(index);
        }

        for (let region = 0; region < regionCount; region++) {
          const inside = dynamicRooms.some(
            (box, b) => dynamicIds[b] === region && reaches(worldPosition, range, box),
          );

          if (inside) {
            rooms[region + 1].push(index);
          }
        }

        return;
      }

      // (A lamp hung near the 8 m line of the roof rule is asked everywhere:
      // which side of it the shader finds it is not for the lists to guess.)
      if (room === null || room >= regionCount || Math.abs(worldPosition.y - 8) < 0.3) {
        global.push(index);

        return;
      }

      if (room < 0) {
        rooms[0].push(index);
        outdoors.push(index);

        return;
      }

      rooms[room + 1].push(index);
      doors[room].push(index);

      // A roof lamp lights the upper level of its room too.
      if (worldPosition.y > 8 && regionUpOf[room] >= 0) {
        rooms[regionUpOf[room] + 1].push(index);
      }
    });

    // (The lists as constants too, unused by the code: a check can read them
    // from a built shader.)
    glsl.push(
      flatLists(`LR_${kind}G`, [global]),
      flatLists(`LR_${kind}R`, rooms),
      flatLists(`LR_${kind}D`, doors),
      flatLists(`LR_${kind}O`, [outdoors]),
    );
    made[kind] = { global, rooms, doors, outdoors };
  }

  const rebuilt = listedSignature !== "";

  listedSignature = signature;
  listsVersion++;
  lampLists = {
    glsl: glsl.join("\n"),
    point: lampCode("P", made.P),
    spot: lampCode("S", made.S),
  };
  writeChunks();

  // Programs already built for these counts of lights hold the old lists:
  // their materials get a new define, so they are built again.
  if (rebuilt) {
    scene.traverse((o) => {
      const material = (o as THREE.Mesh).material;

      for (const m of Array.isArray(material) ? material : material ? [material] : []) {
        m.defines = { ...(m.defines ?? {}), LR_LISTS: listsVersion };
        m.needsUpdate = true;
      }
    });
  }
}
