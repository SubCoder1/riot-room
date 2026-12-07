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
 * test is one comparison of whole numbers, with no extra pass.
 *
 * The lamps without shadows are lit by one loop for each kind, over the list of
 * the pixel's room and door; their values and the lists are read from a small
 * texture (see LAMP_DATA, and there too what this relies on inside three.js and
 * what it costs in texture slots). Written out lamp by lamp in the shader, as
 * they once were, they took each lit program some 15 s to compile, over two
 * minutes in all.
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

/** The share of its first-set ambient light the Ruins chamber is left with. */
const CHAMBER_AMBIENT = 0.75;

/**
 * The shadow the Ruins chamber falls into round its blocked exit (at x, z): the
 * share of the ambient light left within `near` metres of it, rising to all of
 * it by `far`.
 */
export const EXIT_SHADE = { x: 19, z: -5.6, keep: 0.66, near: 2.2, far: 8 };
/** Down in the Ruins' pit the faces round it (the north wing's slab on its west, the pit walls) lie on or outside its room box: its lower region reaches out past them. */
const wallOf = (room: RoomDefinition): number =>
  room.id === "room-server" ? -0.35 : WALL;
/**
 * Up on its walkway level the Ruins' walls stand just inside the room box
 * (0.3 m thick, from the bound inward). Its upper boxes begin just short of
 * their inner faces: reaching further out let the lamps inside light the dock's
 * floor and the wall ends along the front, a bright line through a solid wall.
 */
const upperWallOf = (room: RoomDefinition): number =>
  room.id === "room-server" ? 0.27 : WALL;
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
 * a room is two regions, split at this height (just under the top of its upper
 * floor: the underside of the floor and the faces of its edges belong to the
 * lower level, its top to the upper). The Ruins: its lower floor (y 0) lies
 * under the walkway (a slab 0.5 m thick at y 3.5 to 4), and the lamps in the
 * pit lit the walls, crates and ceiling of the walkway level through it.
 */
const SPLIT_AT: Record<string, number> = { "room-server": 3.99 };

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
  const wall = upperWallOf(room);
  const minX = room.minX + wall;
  const maxX = room.maxX - wall;
  const minZ = room.minZ + wall;
  const maxZ = room.maxZ - wall;

  return {
    over: {
      min: [minX, SPLIT_AT[room.id], open ? open.maxZ : minZ],
      max: [maxX, Math.min(top, HIGH_AT), maxZ],
    },
    open: open
      ? {
          min: [minX, SPLIT_AT[room.id], Math.max(open.minZ, minZ)],
          max: [maxX, top, open.maxZ],
        }
      : null,
    high: {
      min: [minX, HIGH_AT, minZ],
      max: [maxX, top, maxZ],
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
  const chamberIndex = layout.rooms.findIndex(
    (room) => room.id === "room-ruins-chamber",
  );
  // Rooms that are open to the sky (the lightning's sky light may reach them);
  // in every other room it is kept out, so a flash cannot show at a corner.
  const OPEN_SKY = new Set(["room-spawn-nw", "room-hall", "room-server"]);
  // How much of the hemisphere (ambient) light each region gets, per colour: a
  // deep underground chamber gets about two fifths of it, a dark grey with a
  // little green in it (the green tubes' bounce, not blue), so the tubes are
  // what is seen but the shapes in their shadow (broken concrete, bars,
  // rubble) still read instead of going black. (Darkened since, but less
  // than the lamps are by CHAMBER_LIGHT: dimmed as far as they are, the
  // stairs and pipework in the unlit corners vanished.)
  const gloom = [5.6, 8.0, 5.2]
    .map((share) => (share * CHAMBER_AMBIENT).toFixed(2))
    .join(", ");
  const ambList =
    rooms
      .map((_, r) =>
        layout.rooms[r]?.id === "room-ruins-chamber"
          ? `vec3( ${gloom} )`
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

    // How much of the ambient light a pixel gets. The Ruins chamber falls into
    // shadow toward its broken exit, so a flash coming through there tells.
    vec3 lrAmbient( int inRoom ) {
      if ( inRoom < 0 ) {
        return vec3( 1.0 );
      }

      if ( inRoom == ${chamberIndex} ) {
        float away = distance( lrWorld.xz, vec2( ${EXIT_SHADE.x.toFixed(2)}, ${EXIT_SHADE.z.toFixed(2)} ) );

        return AMB[ inRoom ] * mix( ${EXIT_SHADE.keep.toFixed(2)}, 1.0, smoothstep( ${EXIT_SHADE.near.toFixed(2)}, ${EXIT_SHADE.far.toFixed(2)}, away ) );
      }

      return AMB[ inRoom ];
    }

    // The sky light: 1 outdoors and in rooms open to the sky, 0 in a roofed room.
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

/**
 * The lamps without shadows as the shader reads them: one small texture of
 * floats, read with texelFetch and addressed as one long row of texels.
 *
 * - from `pointAt`: two texels a point lamp, at its place in three's order
 *   (view position, reach | colour times strength, decay);
 * - from `spotAt`: four texels a spot lamp (view position, reach | colour,
 *   decay | direction, cone cosine | penumbra cosine);
 * - from `pairsAt`: for every (room, door) a pixel can find itself in, one
 *   texel: where its point lamps' list begins and how long it is, then the same
 *   for its spot lamps;
 * - after those: the lists, one lamp's place to a texel.
 */
export const LAMP_DATA = {
  width: 256,
  /** The rows it starts with; it grows if the lists ever need more. */
  rows: 16,
  pointAt: 0,
  spotAt: 256,
  pairsAt: 512,
  /** The most lamps of each kind it has places for. */
  points: 128,
  spots: 64,
} as const;

export const lampTexture = new THREE.DataTexture(
  new Float32Array(LAMP_DATA.width * LAMP_DATA.rows * 4),
  LAMP_DATA.width,
  LAMP_DATA.rows,
  THREE.RGBAFormat,
  THREE.FloatType,
);

// Three gives each program its own clone of every uniform value (see
// shareLampTexture): all of them must read this one texture.
(lampTexture as { clone: () => THREE.Texture }).clone = () => lampTexture;

const lampValues = (): Float32Array => lampTexture.image.data as Float32Array;

const LAMP_DATA_GLSL = /* glsl */ `
uniform highp sampler2D lrLampData;
vec4 lrData( int at ) { return texelFetch( lrLampData, ivec2( at & ${LAMP_DATA.width - 1}, at >> ${Math.log2(LAMP_DATA.width)} ), 0 ); }`;

/**
 * Gives every lit material's program the lamp texture.
 *
 * THREE.JS INTERNALS RELIED ON (tests/world/lampLists.test.ts checks them;
 * look at them again at every three.js upgrade):
 * - built-in materials take their uniforms from THREE.ShaderLib when their
 *   program is built, so a uniform added there reaches all of them without any
 *   material being touched;
 * - those values are cloned (UniformsUtils.clone), a texture by its own
 *   clone(): the lamp texture's returns itself;
 * - the text of the chunks lights_pars_begin and lights_fragment_begin, which
 *   writeChunks edits by looking for exact lines in it;
 * - the order of three's lights (those with shadows first, otherwise scene
 *   order) and what it puts in a point and a spot light's uniforms, which
 *   syncLightLists and writeLamps repeat.
 *
 * A ShaderMaterial with `lights: true` would not be given the texture (the game
 * has none).
 *
 * TEXTURE SLOTS: a fragment shader has 16. This texture takes one in every lit
 * material, and the materials with the most maps now use all 16. So at most TEN
 * lights may cast shadows, the sky light included: with an eleventh those
 * materials (the roofs first) stop drawing. tests/world/lightRegions.test.ts
 * holds the map to that.
 */
function shareLampTexture(): void {
  const library = THREE.ShaderLib as unknown as Record<
    string,
    { uniforms: Record<string, { value: unknown }> }
  >;

  for (const id of [
    "standard",
    "physical",
    "lambert",
    "phong",
    "toon",
    "shadow",
  ]) {
    library[id].uniforms.lrLampData = { value: lampTexture };
  }
}

const originals: { pars?: string; begin?: string } = {};

/** The regions' shader text (see buildLightRegions), once installed. */
let regionsGlsl = "";

/**
 * Whether the lamp lists have been made (see syncLightLists): until then every
 * lamp is asked at every pixel by three's own loops.
 */
let listed = false;

/**
 * Writes the regions into the lighting shader chunks every lit material shares.
 * Do it before anything is first drawn (a program is built from the chunks
 * once); doing it again replaces the regions.
 */
export function installLightRegions(glsl: string): void {
  regionsGlsl = glsl;
  // Lists made for other regions are made again.
  listedSignature = "";
  shareLampTexture();
  writeChunks();
}

function writeChunks(): void {
  const chunks = THREE.ShaderChunk as unknown as Record<string, string>;

  originals.pars ??= chunks.lights_pars_begin;
  originals.begin ??= chunks.lights_fragment_begin;

  chunks.lights_pars_begin = `${originals.pars}
${regionsGlsl}
${LAMP_DATA_GLSL}`;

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

  // With the lamp lists made: three's own loops run over the lamps with
  // shadows only (they come first in its arrays), and the lamps without are lit
  // by the loops over the lists of this pixel's room and door (see lampLoop).
  const pointLoop = "for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {";
  const spotLoop = "for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {";
  const afterPoint = "#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )";
  const afterSpot = "#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )";

  if (
    listed &&
    begin.includes(pointLoop) &&
    begin.includes(spotLoop) &&
    begin.includes(afterPoint) &&
    begin.includes(afterSpot)
  ) {
    begin = begin
      .replace(pointLoop, "for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {")
      .replace(spotLoop, "for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {")
      .replace(afterPoint, `${lampLoop("P")}\n${afterPoint}`)
      .replace(afterSpot, `${lampLoop("S")}\n${afterSpot}`);
  }

  chunks.lights_fragment_begin = begin;
}

/** A lamp's tag as the shader reads it (0 or less: none; 1: outdoors; room + 2). */
function tagOf(decay: number): number {
  return Math.floor((decay - 2) / STEP + 0.5);
}

/** One kind of lamp's lists (places in three's order of that kind). */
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
 * (`P`: point, `S`: spot): ONE loop over the list of the pixel's room and door
 * (see writeLists), each lamp read from the lamp texture and asked exactly what
 * three's own loop asks of a lamp. The text is the same whatever the lamps are,
 * and holds the lighting calculation once.
 */
function lampLoop(kind: "P" | "S"): string {
  const point = kind === "P";
  const type = point ? "PointLight" : "SpotLight";
  const info = point ? "getPointLightInfo" : "getSpotLightInfo";
  const count = point ? "NUM_POINT_LIGHTS" : "NUM_SPOT_LIGHTS";
  const shadows = point ? "NUM_POINT_LIGHT_SHADOWS" : "NUM_SPOT_LIGHT_SHADOWS";
  const base = point ? LAMP_DATA.pointAt : LAMP_DATA.spotAt;
  const stride = point ? 2 : 4;
  const cone = point
    ? ""
    : /* glsl */ `
			vec4 lrC = lrData( lrAt + 2 );
			lrLamp.direction = lrC.xyz;
			lrLamp.coneCos = lrC.w;
			lrLamp.penumbraCos = lrData( lrAt + 3 ).x;`;

  return /* glsl */ `
#if ( ${count} > ${shadows} ) && defined( RE_Direct )
	{
		ivec2 lrRun = ivec2( lrData( ${LAMP_DATA.pairsAt} + ( lrInRoom + 1 ) * ( LR_ROOMS + 1 ) + lrAtDoor + 1 ).${point ? "xy" : "zw"} );
		${type} lrLamp;
		for ( int lrK = 0; lrK < lrRun.y; lrK ++ ) {
			int lrAt = ${base} + ${stride} * int( lrData( lrRun.x + lrK ).x );
			vec4 lrA = lrData( lrAt );
			vec3 lrTo = lrA.xyz - geometryPosition;
			// (Past its reach a lamp gives nothing: nothing more of it is read.)
			if ( lrA.w > 0.0 && dot( lrTo, lrTo ) >= lrA.w * lrA.w ) continue;
			vec4 lrB = lrData( lrAt + 1 );
			// (Nor of one that is off, or may not light this pixel.)
			if ( lrB.rgb == vec3( 0.0 ) || lrAllow( lrB.w, lrInRoom, lrAtDoor, lrA.xyz ) == 0.0 ) continue;
			lrLamp.position = lrA.xyz;
			lrLamp.distance = lrA.w;
			lrLamp.color = lrB.rgb;
			lrLamp.decay = lrB.w;${cone}
			${info}( lrLamp, geometryPosition, directLight );
			if ( directLight.visible ) RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		}
	}
#endif`;
}

/** The lamps the texture is filled for, by their places in three's order. */
let ordered: Record<"P" | "S", THREE.Light[]> = { P: [], S: [] };
const viewAt = new THREE.Vector3();
const aim = new THREE.Vector3();
const tint = new THREE.Color();

/**
 * Writes each lamp without a shadow into the lamp texture as three hands a
 * lamp to the shader, for this camera: place and direction in view space,
 * colour times strength. (Three does the same sums in WebGLLights.)
 */
function writeLamps(camera: THREE.Camera): void {
  const view = camera.matrixWorldInverse;
  const data = lampValues();

  ordered.P.forEach((light, i) => {
    if (light.castShadow) {
      return;
    }

    const lamp = light as THREE.PointLight;
    const at = (LAMP_DATA.pointAt + 2 * i) * 4;

    viewAt.setFromMatrixPosition(lamp.matrixWorld).applyMatrix4(view);
    tint.copy(lamp.color).multiplyScalar(lamp.intensity);
    data.set([viewAt.x, viewAt.y, viewAt.z, lamp.distance], at);
    data.set([tint.r, tint.g, tint.b, lamp.decay], at + 4);
  });

  ordered.S.forEach((light, i) => {
    if (light.castShadow) {
      return;
    }

    const lamp = light as THREE.SpotLight;
    const at = (LAMP_DATA.spotAt + 4 * i) * 4;

    viewAt.setFromMatrixPosition(lamp.matrixWorld).applyMatrix4(view);
    tint.copy(lamp.color).multiplyScalar(lamp.intensity);
    data.set([viewAt.x, viewAt.y, viewAt.z, lamp.distance], at);
    data.set([tint.r, tint.g, tint.b, lamp.decay], at + 4);
    viewAt.setFromMatrixPosition(lamp.matrixWorld);
    aim.setFromMatrixPosition(lamp.target.matrixWorld);
    viewAt.sub(aim).transformDirection(view);
    data.set([viewAt.x, viewAt.y, viewAt.z, Math.cos(lamp.angle)], at + 8);
    data[at + 12] = Math.cos(lamp.angle * (1 - lamp.penumbra));
  });

  // The whole texture goes up (it is small): sending only the lamps' rows
  // would leave the lists behind if the browser ever made the texture anew
  // (a lost and restored graphics context).
  lampTexture.needsUpdate = true;
}

/** The scenes whose lamps are written before each frame. */
const filled = new WeakSet<THREE.Scene>();

/** Has the lamps written each time `scene` is about to be drawn, for its camera. */
function fillBeforeDrawing(scene: THREE.Object3D): void {
  const target = scene as THREE.Scene;

  if (!target.isScene || filled.has(target)) {
    return;
  }

  filled.add(target);

  const before = target.onBeforeRender;

  target.onBeforeRender = (...args) => {
    before.apply(target, args);
    writeLamps(args[2]);
  };
}

/** Makes the texture tall enough to hold `texels` of them. */
function holdTexels(texels: number): void {
  const rows = Math.ceil(texels / LAMP_DATA.width);

  if (rows <= lampTexture.image.height) {
    return;
  }

  const height = rows + 8;
  const data = new Float32Array(LAMP_DATA.width * height * 4);

  data.set(lampValues());
  // (Three makes its texture again at the new size.)
  lampTexture.dispose();
  lampTexture.image = { data, width: LAMP_DATA.width, height };
}

/**
 * Writes into the lamp texture, for every (room, door) a pixel can find itself
 * in, which lamps it asks, in order: the lamps asked everywhere, those of its
 * room (outdoors: the outdoor lamps), those of the room whose door it is at,
 * and, at its own room's door, the outdoor lamps.
 */
function writeLists(made: Record<"P" | "S", KindLists>): void {
  if (
    ordered.P.length > LAMP_DATA.points ||
    ordered.S.length > LAMP_DATA.spots
  ) {
    throw new Error("More lamps than the lamp texture has places for.");
  }

  const side = regionCount + 1;
  const first = LAMP_DATA.pairsAt + side * side;
  const pairs: number[] = [];
  const entries: number[] = [];
  // Where each list already written starts: most rooms and doors share one.
  const seen = new Map<string, number>();
  const at = new THREE.Vector3();
  const run = (indexes: number[]): number => {
    const key = indexes.join(",");
    let start = seen.get(key);

    if (start === undefined) {
      start = first + entries.length;
      entries.push(...indexes);
      seen.set(key, start);
    }

    return start;
  };

  for (let inRoom = -1; inRoom < regionCount; inRoom++) {
    for (let atDoor = -1; atDoor < regionCount; atDoor++) {
      for (const kind of ["P", "S"] as const) {
        const lists = made[kind];
        const asked = [...lists.global, ...(lists.rooms[inRoom + 1] ?? [])];

        if (atDoor >= 0 && atDoor !== inRoom) {
          for (const index of lists.doors[atDoor] ?? []) {
            // (A roof lamp of that room lighting this, its upper level, was
            // asked with this room's own lamps.)
            const roofAsked =
              inRoom >= 0 &&
              regionUpOf[atDoor] === inRoom &&
              ordered[kind][index].getWorldPosition(at).y > 8;

            if (!roofAsked) {
              asked.push(index);
            }
          }
        }

        if (atDoor >= 0 && atDoor === inRoom) {
          asked.push(...lists.outdoors);
        }

        pairs.push(run(asked), asked.length);
      }
    }
  }

  holdTexels(first + entries.length);

  const data = lampValues();

  data.fill(0, LAMP_DATA.pairsAt * 4);
  data.set(pairs, LAMP_DATA.pairsAt * 4);
  entries.forEach((index, k) => {
    data[(first + k) * 4] = index;
  });
  lampTexture.needsUpdate = true;
}

/** The lamps the lists were last made for (see syncLightLists). */
let listedSignature = "";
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
 * Makes the lamp lists for the lights in `scene` as three will draw them (the
 * shown point and spot lights in scene order, those with shadows first) and has
 * the lamps' values written before each frame of it. Call it before a frame is
 * drawn (and before shaders are compiled): it costs next to nothing when
 * nothing changed. If the lights change (one shown, hidden, added or retagged),
 * the lists are written into the lamp texture again; the shaders loop over
 * whatever it holds, so nothing is compiled again for it.
 */
export function syncLightLists(scene: THREE.Object3D): void {
  fillBeforeDrawing(scene);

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

  ordered = lists;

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

    made[kind] = { global, rooms, doors, outdoors };
  }

  listedSignature = signature;
  writeLists(made);

  // The first time, three's loops give way to the loops over the lists.
  if (!listed) {
    listed = true;
    writeChunks();
  }
}
