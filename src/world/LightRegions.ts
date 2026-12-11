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
 * the cell of the map the pixel is in: only the lamps that can light some point
 * of that cell (see LAMP_GRID). Their values and the lists are read from a small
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
  /** The boxes a pixel is looked for in, in order: the first holding it answers. */
  rooms: Held[];
  doors: Held[];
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
/** A box and the number to answer with for a point it holds. */
export interface Held extends Box {
  value: number;
}

/**
 * A search for the first box that holds a point: the map is halved along x or z
 * until only a few boxes are left on a side, which are tried in their order.
 */
export type Search =
  { boxes: Held[] } | { axis: 0 | 2; at: number; below: Search; above: Search };

/** The most boxes left to try one by one. */
const FEW = 3;

export function searchOf(boxes: Held[]): Search {
  let best: { axis: 0 | 2; at: number; below: Held[]; above: Held[] } | null =
    null;
  const worst = (c: { below: Held[]; above: Held[] }): number =>
    Math.max(c.below.length, c.above.length) * 100 +
    c.below.length +
    c.above.length;

  for (const axis of boxes.length > FEW ? ([0, 2] as const) : []) {
    for (const box of boxes) {
      for (const at of [box.min[axis], box.max[axis]]) {
        // ("below" is p < at; "above" the rest, so a face at `at` is in both.)
        const cut = {
          axis,
          at,
          below: boxes.filter((b) => b.min[axis] < at),
          above: boxes.filter((b) => b.max[axis] >= at),
        };

        if (
          Math.max(cut.below.length, cut.above.length) < boxes.length &&
          (!best || worst(cut) < worst(best))
        ) {
          best = cut;
        }
      }
    }
  }

  return best
    ? {
        axis: best.axis,
        at: best.at,
        below: searchOf(best.below),
        above: searchOf(best.above),
      }
    : { boxes };
}

/** The search as shader text, setting `name` (left alone if no box holds p). */
function searchGlsl(search: Search, name: string): string {
  if ("boxes" in search) {
    return search.boxes
      .map(
        (b) =>
          `if ( all( greaterThanEqual( p, ${vec(b.min)} ) ) && all( lessThanEqual( p, ${vec(b.max)} ) ) ) ${name} = ${b.value};`,
      )
      .join("\nelse ");
  }

  const p = search.axis === 0 ? "p.x" : "p.z";

  return `if ( ${p} < ${f(search.at)} ) {
${searchGlsl(search.below, name)}
} else {
${searchGlsl(search.above, name)}
}`;
}

/** The boxes as the shader will read them (to three places), with their numbers. */
const held = (boxes: Box[], values: number[]): Held[] =>
  boxes.map((b, i) => ({
    min: b.min.map((n) => Number(f(n))) as Box["min"],
    max: b.max.map((n) => Number(f(n))) as Box["max"],
    value: values[i],
  }));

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
/** Each region's upper level (or -1), once built. */
let regionUpOf: number[] = [];
/** The boxes a pixel's room and door are looked for in, as the shader has them. */
let gridRooms: Held[] = [];
let gridDoors: Held[] = [];
/** What each cell of the map is like (see mapCell), once asked. */
let mapCells: MapCell[] | null = null;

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
  const roomBoxes = held(rooms, regionOf);
  const doorHeld = held(doorBoxes, doorRoom);
  const findRoom = searchGlsl(searchOf(roomBoxes), "inRoom");
  const findDoor = searchGlsl(searchOf(doorHeld), "atDoor");

  // For each region: the upper region of the same room (or -1). A lamp hung
  // from the roof (above 8 m) lights both levels of its room, so no edge shows.
  regionUpOf = rooms.map((_, r) => upper.get(r) ?? -1);
  gridRooms = roomBoxes;
  gridDoors = doorHeld;
  mapCells = null;

  const upList = regionUpOf.join(", ") || "-1";

  const glsl = /* glsl */ `
    const vec3 AMB[${rn}] = vec3[${rn}](${ambList});
    const int SKY_OK[${rn}] = int[${rn}](${skyList});
    const int UP_OF[${rn}] = int[${rn}](${upList});

    // Once per pixel: the room it is inside (-1 if none), and the room whose
    // door it is beside (-1 if none).
    vec3 lrWorld;
    void lrLocate( vec3 viewPosition, out int inRoom, out int atDoor ) {
      vec3 p = ( ( vec4( viewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
      lrWorld = p;

      inRoom = -1;
      atDoor = -1;

      // (Written out, not looped over arrays: far cheaper for every pixel.)
      ${findRoom}

      ${findDoor}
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

  return { decays, glsl, rooms: roomBoxes, doors: doorHeld };
}

/**
 * The cells the map is cut into for the lamp lists: squares of `size` metres from
 * (x, z), in layers cut at `heights`. A point beyond the outer cells counts as in
 * the nearest of them. (The cuts at 3.9 are the deck rule's own: see lrAllow.)
 */
export const LAMP_GRID = {
  x: -42,
  z: -33,
  size: 3,
  across: 30,
  deep: 22,
  heights: [1.9, 3.9, 3.95, 6, 8],
} as const;

/** How many cells there are. */
const CELLS =
  LAMP_GRID.across * LAMP_GRID.deep * (LAMP_GRID.heights.length + 1);

/**
 * The lamps without shadows as the shader reads them: one small texture of
 * floats, read with texelFetch and addressed as one long row of texels.
 *
 * - from `pointAt`: two texels a point lamp, at its place in three's order
 *   (view position, reach | colour times strength, decay);
 * - from `spotAt`: four texels a spot lamp (view position, reach | colour,
 *   decay | direction, cone cosine | penumbra cosine);
 * - at `globalAt`: how many point lamps, then spot lamps, every pixel asks (the
 *   moving ones that are lit); their places from `globalPointsAt` and
 *   `globalSpotsAt`;
 * - from `cellsAt`: one texel for each cell of the map: where its list of point
 *   lamps begins and how long it is, then the same for its spot lamps;
 * - after those: the cells' lists.
 *
 * In the lists a lamp's place is one number, four to a texel, and where a list
 * begins is counted in numbers from the start of the texture.
 */
export const LAMP_DATA = {
  width: 256,
  /** The rows it starts with; it grows if the lists ever need more. */
  rows: 32,
  pointAt: 0,
  spotAt: 256,
  globalAt: 512,
  globalPointsAt: 513,
  globalSpotsAt: 545,
  cellsAt: 576,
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
vec4 lrData( int at ) { return texelFetch( lrLampData, ivec2( at & ${LAMP_DATA.width - 1}, at >> ${Math.log2(LAMP_DATA.width)} ), 0 ); }
// A number of the lists, four to a texel.
int lrEntry( int at ) { vec4 four = lrData( at >> 2 ); return int( four[ at & 3 ] ); }
// The cell of the map this pixel is in (see LAMP_GRID).
int lrCell() {
	int x = clamp( int( floor( ( lrWorld.x - ( ${f(LAMP_GRID.x)} ) ) / ${f(LAMP_GRID.size)} ) ), 0, ${LAMP_GRID.across - 1} );
	int z = clamp( int( floor( ( lrWorld.z - ( ${f(LAMP_GRID.z)} ) ) / ${f(LAMP_GRID.size)} ) ), 0, ${LAMP_GRID.deep - 1} );
	int y = ${LAMP_GRID.heights.map((at) => `int( lrWorld.y >= ${f(at)} )`).join(" + ")};
	return ( y * ${LAMP_GRID.deep} + z ) * ${LAMP_GRID.across} + x;
}`;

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
      // A pixel at or beyond the lamp's reach gets exactly nothing from it (the
      // distance falloff ends in a saturate that is 0 there), so it is not asked
      // for its direction, distance and two pow() calls: three's own loops over
      // the lamps with shadows ran those for every pixel, however far the lamp.
      begin = begin.replace(
        info,
        `{
			vec3 lrReach = ${light}.position - geometryPosition;
			if ( ${light}.distance > 0.0 && dot( lrReach, lrReach ) >= ${light}.distance * ${light}.distance ) {
				directLight.color = vec3( 0.0 );
				directLight.direction = vec3( 0.0, 0.0, 1.0 );
				directLight.visible = false;
			} else {
				${info}
			}
		}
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
  // by the loops over the lists of this pixel's cell (see lampLoop).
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

/**
 * The shader code that lights a pixel with one kind of lamp without shadows
 * (`P`: point, `S`: spot): ONE loop over the lamps asked everywhere and then
 * those of the pixel's cell (see writeLists), each lamp read from the lamp
 * texture and asked exactly what three's own loop asks of a lamp. The text is
 * the same whatever the lamps are, and holds the lighting calculation once.
 */
function lampLoop(kind: "P" | "S"): string {
  const point = kind === "P";
  const type = point ? "PointLight" : "SpotLight";
  const info = point ? "getPointLightInfo" : "getSpotLightInfo";
  const count = point ? "NUM_POINT_LIGHTS" : "NUM_SPOT_LIGHTS";
  const shadows = point ? "NUM_POINT_LIGHT_SHADOWS" : "NUM_SPOT_LIGHT_SHADOWS";
  const base = point ? LAMP_DATA.pointAt : LAMP_DATA.spotAt;
  const stride = point ? 2 : 4;
  const everywhere =
    (point ? LAMP_DATA.globalPointsAt : LAMP_DATA.globalSpotsAt) * 4;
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
		ivec2 lrRun = ivec2( lrData( ${LAMP_DATA.cellsAt} + lrCell() ).${point ? "xy" : "zw"} );
		int lrAll = int( lrData( ${LAMP_DATA.globalAt} ).${point ? "x" : "y"} );
		${type} lrLamp;
		for ( int lrK = 0; lrK < lrAll + lrRun.y; lrK ++ ) {
			int lrAt = ${base} + ${stride} * lrEntry( lrK < lrAll ? ${everywhere} + lrK : lrRun.x + lrK - lrAll );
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
  // A lamp that has changed since it was listed by cell is asked everywhere
  // from now on, and the lists are written without it, before it is drawn.
  if (hasMoved()) {
    writeLists();
  }

  const view = camera.matrixWorldInverse;
  const data = lampValues();

  // The lamps every pixel asks: the moving ones that give light just now.
  for (const kind of ["P", "S"] as const) {
    const from =
      (kind === "P" ? LAMP_DATA.globalPointsAt : LAMP_DATA.globalSpotsAt) * 4;
    let count = 0;

    ordered[kind].forEach((light, i) => {
      const { r, g, b } = (light as THREE.PointLight).color;

      if (
        !light.castShadow &&
        askedEverywhere(light) &&
        light.intensity !== 0 &&
        (r !== 0 || g !== 0 || b !== 0)
      ) {
        data[from + count++] = i;
      }
    });
    data[LAMP_DATA.globalAt * 4 + (kind === "P" ? 0 : 1)] = count;
  }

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

/** One cell of the map, as the lamp lists need to know it. */
interface MapCell {
  /** Every point of it, and a little over. */
  box: Box;
  /** The heights its own points lie between. */
  low: number;
  high: number;
  /** The rooms, and the doors' rooms, its points can find themselves in. */
  rooms: Set<number>;
  doors: Set<number>;
  /** All of it is outside the open middle of the map (see lrAllow). */
  under: boolean;
}

/** Further than anything: where the outer cells reach to. */
const FAR = 10000;
/** How much more than itself a cell is taken to be (m). */
const SPARE = 0.05;

/** What a point of `cell` may be told it is in: -1 unless one box holds it all. */
function found(boxes: Held[], cell: Box): Set<number> {
  const values = new Set<number>();
  let held = false;

  for (const box of boxes) {
    if ([0, 1, 2].every((i) => box.min[i] <= cell.max[i] && box.max[i] >= cell.min[i])) {
      values.add(box.value);
      held ||= [0, 1, 2].every((i) => box.min[i] <= cell.min[i] && box.max[i] >= cell.max[i]);
    }
  }

  if (!held) {
    values.add(-1);
  }

  return values;
}

/** The cells, in the shader's order (see lrCell). */
function cells(): MapCell[] {
  if (mapCells) {
    return mapCells;
  }

  const { x, z, size, across, deep, heights } = LAMP_GRID;
  const edge = (from: number, i: number, count: number): [number, number] => [
    i === 0 ? -FAR : from + i * size - SPARE,
    i === count - 1 ? FAR : from + (i + 1) * size + SPARE,
  ];

  mapCells = Array.from({ length: CELLS }, (_, at) => {
    const layer = Math.floor(at / (across * deep));
    const [x0, x1] = edge(x, at % across, across);
    const [z0, z1] = edge(z, Math.floor(at / across) % deep, deep);
    const low = layer === 0 ? -FAR : heights[layer - 1];
    const high = layer === heights.length ? FAR : heights[layer];
    const box: Box = {
      min: [x0, low - SPARE, z0],
      max: [x1, high + SPARE, z1],
    };

    return {
      box,
      low,
      high,
      rooms: found(gridRooms, box),
      doors: found(gridDoors, box),
      under: x0 > 18 || x1 < -18 || z0 > 12 || z1 < -12,
    };
  });

  return mapCells;
}

/**
 * Whether the region test (lrAllow) can let a lamp light any point of a cell. A
 * lamp near one of the test's heights is given the benefit of the doubt: which
 * side of it the shader finds the lamp is not for the lists to guess.
 */
function mayAllow(decay: number, lampY: number, cell: MapCell): boolean {
  const tag = tagOf(Math.fround(decay));
  const room = tag - 2;
  const roof = room >= 0 && lampY > 7.7 ? (regionUpOf[room] ?? -1) : -1;
  const ok =
    tag <= 0 ||
    cell.rooms.has(room) ||
    (roof >= 0 && cell.rooms.has(roof)) ||
    (room >= 0
      ? cell.doors.has(room)
      : [...cell.doors].some((door) => door >= 0 && cell.rooms.has(door)));

  if (!ok || (tag > 0 && room >= 0)) {
    return ok;
  }

  const deck = lampY > 4.15 && lampY < 11.95;

  if (!deck && !cell.under) {
    return true;
  }

  return !(
    (cell.high <= 3.9 && lampY > 4.15) ||
    (cell.low >= 3.95 && lampY < 3.75)
  );
}

const lampAt = new THREE.Vector3();
const lampAim = new THREE.Vector3();
const toCell = new THREE.Vector3();

/** Calls `add` with every cell some point of which the lamp can light. */
function cellsLit(light: THREE.Light, add: (cell: number) => void): void {
  const { distance: range, decay } = light as THREE.PointLight;
  const spot = (light as THREE.SpotLight).isSpotLight
    ? (light as THREE.SpotLight)
    : null;

  light.getWorldPosition(lampAt);
  spot?.target.getWorldPosition(lampAim).sub(lampAt).normalize();

  cells().forEach((cell, at) => {
    const { min, max } = cell.box;

    // (Nil past its distance; none given, it reaches without end.)
    if (range > 0 && !reaches(lampAt, range, cell.box)) {
      return;
    }

    if (spot) {
      // The ball round the cell against the cone.
      toCell.set(
        (min[0] + max[0]) / 2 - lampAt.x,
        (min[1] + max[1]) / 2 - lampAt.y,
        (min[2] + max[2]) / 2 - lampAt.z,
      );

      const away = toCell.length();
      const round = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2;

      if (
        away > round &&
        Math.acos(THREE.MathUtils.clamp(toCell.dot(lampAim) / away, -1, 1)) -
          Math.asin(round / away) >
          spot.angle + 0.001
      ) {
        return;
      }
    }

    if (mayAllow(decay, lampAt.y, cell)) {
      add(at);
    }
  });
}

/** Everything of a lamp that its place in the lists comes from. */
function shapeOf(light: THREE.Light, out: number[]): number[] {
  const lamp = light as THREE.SpotLight;
  const place = light.matrixWorld.elements;

  out[0] = place[12];
  out[1] = place[13];
  out[2] = place[14];
  out[3] = lamp.distance;
  out[4] = lamp.decay;
  out[5] = lamp.isSpotLight ? lamp.angle : 0;
  out[6] = lamp.isSpotLight ? lamp.target.matrixWorld.elements[12] : 0;
  out[7] = lamp.isSpotLight ? lamp.target.matrixWorld.elements[13] : 0;
  out[8] = lamp.isSpotLight ? lamp.target.matrixWorld.elements[14] : 0;

  return out;
}

/** Lamps that have changed after being listed: asked everywhere from then on. */
const moved = new WeakSet<THREE.Light>();
/** The lamps listed by cell, as they were when listed. */
let listedAs: { light: THREE.Light; shape: number[] }[] = [];
const shapeNow: number[] = [];

/** Asked at every pixel: a light marked `roaming` (a flame, a blast), or one that has moved. */
const askedEverywhere = (light: THREE.Light): boolean =>
  light.userData.roaming === true || moved.has(light);

/** Whether a listed lamp has changed since; those that have are marked. */
function hasMoved(): boolean {
  let any = false;

  for (const { light, shape } of listedAs) {
    if (
      !moved.has(light) &&
      shapeOf(light, shapeNow).some((v, i) => Math.abs(v - shape[i]) > 1e-6)
    ) {
      moved.add(light);
      any = true;
    }
  }

  return any;
}

/**
 * Writes into the lamp texture, for every cell of the map, which of the lamps
 * that stay put it asks: those that can light some point of it.
 */
function writeLists(): void {
  if (
    ordered.P.length > LAMP_DATA.points ||
    ordered.S.length > LAMP_DATA.spots
  ) {
    throw new Error("More lamps than the lamp texture has places for.");
  }

  const lists = (["P", "S"] as const).map((kind) => {
    const byCell: number[][] = Array.from({ length: CELLS }, () => []);

    ordered[kind].forEach((light, index) => {
      if (light.castShadow || askedEverywhere(light)) {
        return;
      }

      cellsLit(light, (cell) => byCell[cell].push(index));
    });

    return byCell;
  });

  listedAs = [...ordered.P, ...ordered.S]
    .filter((light) => !light.castShadow && !askedEverywhere(light))
    .map((light) => ({ light, shape: shapeOf(light, []) }));

  const first = (LAMP_DATA.cellsAt + CELLS) * 4;
  const heads: number[] = [];
  const entries: number[] = [];
  // Where each list already written starts: many cells share one.
  const seen = new Map<string, number>();

  for (let cell = 0; cell < CELLS; cell++) {
    for (const byCell of lists) {
      const asked = byCell[cell];
      const key = asked.join(",");
      let start = seen.get(key);

      if (start === undefined) {
        start = first + entries.length;
        entries.push(...asked);
        seen.set(key, start);
      }

      heads.push(start, asked.length);
    }
  }

  holdTexels(LAMP_DATA.cellsAt + CELLS + Math.ceil(entries.length / 4));

  const data = lampValues();

  data.fill(0, LAMP_DATA.cellsAt * 4);
  data.set(heads, LAMP_DATA.cellsAt * 4);
  data.set(entries, first);
  lampTexture.needsUpdate = true;
}

/** The lamps the lists were last made for (see syncLightLists). */
let listedSignature = "";
let knownLights: THREE.Light[] | null = null;
let framesSinceSearch = 0;

/** Whether a lamp's light can reach into a box at all (it is nil past `distance`). */
function reaches(position: THREE.Vector3, range: number, box: Box): boolean {
  return distanceTo(box, position.x, position.y, position.z) <= range + 0.01;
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

  const signature = (["P", "S"] as const)
    .map((kind) =>
      lists[kind]
        .map((l) => `${l.id}:${l.castShadow ? 1 : 0}:${askedEverywhere(l) ? 1 : 0}`)
        .join(","),
    )
    .join("|");

  if (signature === listedSignature) {
    return;
  }

  listedSignature = signature;
  writeLists();

  // The first time, three's loops give way to the loops over the lists.
  if (!listed) {
    listed = true;
    writeChunks();
  }
}
