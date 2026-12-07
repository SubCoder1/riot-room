import { ROOF_HIGH } from "./ArenaLayout";
import { Pieces } from "./FittingPieces";
import { POWER_BULB } from "./JunkRoom";
import type { MapBuilder } from "./MapParts";
import { extinguisher, warningSign } from "./RoomKit";
import { EXTRA_LAMPS } from "./NightLights";
import { RUINS_EXIT } from "./RuinsExit";
import { drum } from "./StorageRoom";

/**
 * The map's exterior power and work lights: a temporary site installation.
 *
 *   - Four floodlight masts (steel masts braced to the walls, twin-head or
 *     single, two with a service platform) and three wall work lamps (a caged
 *     lamp on a bracket at the end of a conduit), each light a restrained
 *     amber or neutral white.
 *   - Every light has its own lead from a junction box at its foot, run
 *     straight along the foot of the wall, clipped every metre or so, with a
 *     rubber ramp wherever it crosses a doorway or a ladder's foot, to a
 *     distribution board (north walkway, outside the power room's south door)
 *     or straight to the generator.
 *   - The power room's petrol generator (Switch room, against the east wall)
 *     feeds the north walkway and the dock through two output sockets. A
 *     smaller one on the Storage room's roof feeds the south walkway: its
 *     cable crosses the roof and goes down the wall in a steel conduit. A
 *     third, a service area on the east deck, feeds its own work lamp.
 *   - Each fuelled generator has a filler cap (a fuel point in the layout).
 *
 * Drawn only, except the generators, masts and service platforms. Each head
 * has one spotlight aimed at the walkway; the two main supports cast shadows.
 */

const CHARCOAL = 0x353b46;
const GUNMETAL = 0x2c333d;
const BLACK = 0x14161a;
const STEEL_BARE = 0x8791a0;
const LENS = 0xd9e1e8;
const GAUGE = 0x9fb0a8;
/** Weathered dark steel for the masts, brackets and lamp housings. */
const MAST = 0x383e46;
const MAST_WORN = 0x464d56;
/** A fixture head's steel, lighter than the masts so it shows in the dark. */
const HEAD_BODY = 0x59626e;
const HEAD_RIM = 0x7a8592;
const GRIME = 0x2b3036;
const RUST = 0x5a4a3c;
/** Generator: dark weathered body, faded tank, a little faded orange. */
const BODY = 0x3b4148;
const BODY_DARK = 0x2a3036;
const TANK = 0x6b3d30;
const FADED_ORANGE = 0x9a6a2a;
const LABEL = 0xc9c6b4;
/** Faded safety yellow, for small markings only. */
const FADED_YELLOW = 0x9a8836;
const EXTINGUISHER = 0x70281f;
const CABINET = 0x383e46;
/** Insulated supply cable: muted weathered red, a little different along it. */
const CABLES = [0x68261f, 0x5b221c, 0x722b23, 0x4f1e19];
/**
 * The outdoor site wiring: black rubber trunk and extension leads, with one
 * faded orange extension. A tone of 10 or more picks from these, so the power
 * room's own red cables are left as they were.
 */
const SITE_CABLES = [0x23262b, 0x2a2d33, 0x1b1d21, 0x8a5a1e];

function cableColor(tone: number): number {
  return tone >= 10
    ? SITE_CABLES[(tone - 10) % SITE_CABLES.length]
    : CABLES[tone % CABLES.length];
}

type XZ = readonly [number, number];

// --------------------------------------------------------------- helpers
/** A small repeatable generator so the mess is the same every run. */
function lcg(seed: number): () => number {
  let a = seed >>> 0;

  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;

    return a / 4294967296;
  };
}

/** A cable segment lying on the floor between two plan points. */
function lay(
  p: Pieces,
  a: XZ,
  b: XZ,
  y: number,
  d: number,
  tone: number,
): void {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);

  if (length < 0.01) {
    return;
  }

  p.cable(
    (a[0] + b[0]) / 2,
    y,
    (a[1] + b[1]) / 2,
    length + d * 0.9,
    d,
    cableColor(tone),
    Math.atan2(-(b[1] - a[1]), b[0] - a[0]),
  );
}

/**
 * A cable on the floor through the given plan points as one smooth curve (a
 * Catmull-Rom spline cut into short straight pieces), lying on the floor: its
 * height is half its thickness, unless `y` is a real height (a roof, say).
 */
function run(p: Pieces, points: XZ[], d = 0.045, y = 0, tone = 0): XZ[] {
  const base = y > 0.3 ? y : d / 2 + 0.004;
  const pts: XZ[] = [points[0], ...points, points[points.length - 1]];
  const out: XZ[] = [points[0]];

  for (let i = 1; i < pts.length - 2; i++) {
    const [p0, p1, p2, p3] = [pts[i - 1], pts[i], pts[i + 1], pts[i + 2]];
    const span = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const n = Math.max(2, Math.ceil(span / 0.13));

    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const at = (a: number, b: number, c: number, e: number): number =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - e) * t2 +
          (-a + 3 * b - 3 * c + e) * t3);

      out.push([
        at(p0[0], p1[0], p2[0], p3[0]),
        at(p0[1], p1[1], p2[1], p3[1]),
      ]);
    }
  }

  for (let i = 1; i < out.length; i++) {
    // One colour the whole length: a change of colour every few pieces put
    // two colours in the overlap of neighbouring pieces, which flickered.
    lay(p, out[i - 1], out[i], base, d, tone);
  }

  return out;
}

/** The drawn curve of a run from its start to the point nearest `until`. */
function upTo(curve: XZ[], until: XZ): XZ[] {
  let best = 0;

  curve.forEach(([x, z], i) => {
    const [bx, bz] = curve[best];

    if (
      Math.hypot(x - until[0], z - until[1]) <
      Math.hypot(bx - until[0], bz - until[1])
    ) {
      best = i;
    }
  });

  return curve.slice(0, best + 1);
}

/**
 * A loop of spare cable gathered on the floor, still part of the run (and in
 * its colour, `tone`): it starts on the run at (ax, az) and winds one and a
 * half slightly oval turns inward on the side `dir` (an angle), each turn
 * lying beside the last (never on it), and is tied across them.
 */
function coil(
  p: Pieces,
  ax: number,
  az: number,
  dir: number,
  r = 0.26,
  d = 0.042,
  tone = 0,
): void {
  const wob = lcg(Math.floor(ax * 31 + az * 17) + 7);
  const squash = 0.78 + wob() * 0.12;
  const cx = ax + Math.cos(dir) * r;
  const cz = az + Math.sin(dir) * r * squash;
  const pts: XZ[] = [];
  const steps = 30;
  const turns = 1.5;
  // Each turn sits a cable's width and a little more inside the last, so
  // the turns lie side by side (the oval squash is allowed for).
  const inward = (d * 1.5) / squash;

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    // Start at the anchor (opposite the centre from `dir`) and wind round.
    const a = dir + Math.PI + u * turns * Math.PI * 2;
    const rad = (r - inward * turns * u) * (0.98 + wob() * 0.04);

    pts.push([cx + Math.cos(a) * rad, cz + Math.sin(a) * rad * squash]);
  }

  // The start sits exactly on the run.
  pts[0] = [ax, az];

  for (let i = 1; i < pts.length; i++) {
    lay(p, pts[i - 1], pts[i], d / 2 + 0.004, d, tone);
  }

  // The tie, across the turns on the far side.
  p.box(cx + r * 0.8, d * 0.2, cz, 0.04, d * 1.3, 0.06 + inward * turns, GRIME);
}

/**
 * A cable's plug into a generator socket: from the floor run's end (0.22 m
 * out from the socket, along `out`, a unit step away from the generator) the
 * cable rises, bends and runs level straight into the socket's face, ending in
 * a dark plug body that touches it.
 */
function plug(
  p: Pieces,
  socket: { x: number; z: number },
  out: XZ,
  d: number,
  tone: number,
  baseY = 0,
): void {
  const y = baseY + 0.135;
  const ox = socket.x + out[0] * 0.22;
  const oz = socket.z + out[1] * 0.22;
  const fx = socket.x + out[0] * 0.04;
  const fz = socket.z + out[1] * 0.04;
  const color = cableColor(tone);

  // Up from the floor run, a rounded corner, then level into the socket.
  p.cableUp(ox, baseY + d / 2, oz, y - baseY - d / 2, d, color);
  p.chunk(ox, y - 0.03, oz, d * 1.2, color);
  p.cable(
    (ox + fx) / 2,
    y,
    (oz + fz) / 2,
    Math.hypot(fx - ox, fz - oz),
    d,
    color,
    Math.atan2(-(fz - oz), fx - ox),
  );

  // The plug body on its end, against the socket.
  const px = socket.x + out[0] * 0.075;
  const pz = socket.z + out[1] * 0.075;

  p.box(
    px,
    y - 0.045,
    pz,
    Math.abs(out[0]) * 0.07 + 0.09,
    0.09,
    Math.abs(out[1]) * 0.07 + 0.09,
    BLACK,
  );
}

/** A worn rubber cable protector across a run at (x, z), `ry` along the run. */
function ramp(p: Pieces, x: number, z: number, ry: number): void {
  p.box(x, 0, z, 0.62, 0.08, 0.34, BLACK, ry);
  p.box(x, 0.08, z, 0.42, 0.02, 0.22, GRIME, ry);
}

/**
 * Cable clips along a run that hugs a wall: a small steel strap over the cable
 * every `gap` metres, so it reads as fixed, not dropped.
 */
function clips(p: Pieces, points: XZ[], gap = 0.9, d = 0.045): void {
  // Spaced along the whole length (the points are the drawn curve, short
  // pieces), so each clip sits on the cable where it really lies.
  let next = gap / 2;
  let walked = 0;

  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ry = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);

    while (next <= walked + length) {
      const u = (next - walked) / length;

      p.box(
        a[0] + (b[0] - a[0]) * u,
        0,
        a[1] + (b[1] - a[1]) * u,
        0.03,
        d + 0.012,
        d + 0.05,
        STEEL_BARE,
        ry,
      );
      next += gap;
    }

    walked += length;
  }
}

/** A cable reel standing on its edge: two flanges, a core, wound cable and a handle. */
function reel(p: Pieces, x: number, z: number, ry: number, tone: number): void {
  const color = cableColor(tone);
  const cx = Math.cos(ry);
  const sx = Math.sin(ry);
  const at = (a: number, b: number): XZ => [
    x + a * cx + b * sx,
    z - a * sx + b * cx,
  ];

  for (const side of [-1, 1]) {
    const [fx, fz] = at(0, side * 0.17);

    p.bar(fx, 0.27, fz, 0.03, 0.54, MAST_WORN, ry + Math.PI / 2, 0, 0);
  }

  p.bar(x, 0.27, z, 0.34, 0.2, color, ry + Math.PI / 2, 0, 0);
  p.bar(x, 0.27, z, 0.3, 0.44, color, ry + Math.PI / 2, 0, 0);
  p.bar(x, 0.27, z, 0.4, 0.07, STEEL_BARE, ry + Math.PI / 2, 0, 0);

  // A short tail off the reel, and a steel frame handle across the top.
  const [tx, tz] = at(0.3, 0.1);

  lay(p, [x + 0.0, z], [tx, tz], 0.03, 0.03, tone);
  p.box(x, 0.52, z, 0.04, 0.05, 0.4, MAST, ry + Math.PI / 2);
}

/**
 * A temporary distribution board on a short steel stand, its back to the wall
 * (the front looks +z): a louvred door with a hasp and a padlock, a hazard
 * plate, and three cables entering from below through glands.
 */
/**
 * A site distribution board on two legs against a wall, its front toward +z.
 * Each feed rises from the floor under it into its underside: `feeds` gives
 * each riser's offset along the board, thickness and colour, so the floor
 * cable that comes to it carries straight on up into the board.
 */
function distributionBoard(
  p: Pieces,
  x: number,
  z: number,
  feeds: ReadonlyArray<readonly [number, number, number]>,
): void {
  for (const dx of [-0.32, 0.32]) {
    p.box(x + dx, 0, z, 0.05, 0.42, 0.05, MAST_WORN);
  }

  p.box(x, 0.18, z, 0.7, 0.04, 0.05, MAST_WORN);
  p.box(x, 0.4, z, 0.8, 0.9, 0.28, MAST);
  p.box(x, 0.43, z + 0.145, 0.7, 0.82, 0.02, BODY_DARK);
  p.box(x, 1.3, z, 0.86, 0.04, 0.34, GUNMETAL);

  for (let i = 0; i < 6; i++) {
    p.box(x - 0.16, 0.95 + i * 0.05, z + 0.158, 0.26, 0.012, 0.008, BLACK);
  }

  p.box(x + 0.22, 0.7, z + 0.158, 0.12, 0.2, 0.012, LABEL);
  p.box(x + 0.22, 0.8, z + 0.165, 0.08, 0.03, 0.006, FADED_YELLOW);
  p.box(x + 0.3, 0.83, z + 0.16, 0.04, 0.12, 0.03, STEEL_BARE);
  p.box(x + 0.3, 0.7, z + 0.17, 0.05, 0.07, 0.04, FADED_ORANGE);
  p.chunk(x - 0.3, 1.25, z + 0.16, 0.03, STEEL_BARE);
  p.chunk(x + 0.3, 1.25, z + 0.16, 0.03, STEEL_BARE);

  for (const [dx, d, color] of feeds) {
    p.cableUp(x + dx, 0, z + 0.04, 0.42, d, color);
  }
}

/** A weathered jerrycan standing on the floor, turned by `ry`. */
function jerrycan(p: Pieces, x: number, z: number, ry: number): void {
  p.box(x, 0, z, 0.34, 0.46, 0.16, 0x7a3a2e, ry);
  p.box(x, 0.46, z, 0.34, 0.03, 0.16, BODY_DARK, ry);
  p.box(
    x - Math.cos(ry) * 0.1,
    0.49,
    z + Math.sin(ry) * 0.1,
    0.14,
    0.05,
    0.06,
    BODY_DARK,
    ry,
  );
  p.post(
    x + Math.cos(ry) * 0.1,
    0.49,
    z - Math.sin(ry) * 0.1,
    0.07,
    0.045,
    STEEL_BARE,
  );
  p.box(x, 0.22, z, 0.34, 0.012, 0.162, BODY_DARK, ry);
}

/** A junction box on the floor, patched and bolted. */
function junction(p: Pieces, x: number, z: number, big = false): void {
  const w = big ? 0.5 : 0.26;
  const d = big ? 0.34 : 0.2;
  const h = big ? 0.3 : 0.2;

  p.box(x, 0, z, w, h, d, CHARCOAL);
  p.box(x, h, z, w + 0.03, 0.025, d + 0.03, GUNMETAL);
  p.chunk(x - w * 0.35, h + 0.025, z, 0.035, STEEL_BARE);
  p.chunk(x + w * 0.35, h + 0.025, z, 0.035, STEEL_BARE);
  p.box(x + w * 0.2, h * 0.3, z + d / 2, 0.08, 0.06, 0.012, FADED_ORANGE);
}

// -------------------------------------------------------------- supports
interface Support {
  id: string;
  /** The point on the wall face the mast stands against. */
  x: number;
  z: number;
  /** The unit step from the wall out onto the walkway. */
  nx: number;
  nz: number;
  /** Mast height over the floor. */
  height: number;
  /** "twin": a crossbar with two heads; "single": one head on an arm. */
  kind: "twin" | "single";
  /** How far the heads are tilted down, in radians. */
  tilt: number;
  /** A protective cage over the lens. */
  cage: boolean;
  /** Which side the service platform is on (+1/-1), or 0. */
  platform: number;
  /** Casts a shadow. */
  shadow?: boolean;
  /** Aim the heads at this world point instead of straight out and down. */
  aim?: readonly [number, number, number];
  /** "wall": a work lamp on a bracket at the end of a conduit, not a mast. */
  style?: "mast" | "wall";
  /** The colour of its light (a restrained amber or neutral white). */
  color?: number;
  /** Its light's strength, if not the usual for its kind. */
  power?: number;
}

const SUPPORTS: Support[] = [
  {
    id: "support-north-1",
    x: -12.4,
    z: -16,
    nx: 0,
    nz: 1,
    height: 3.3,
    kind: "single",
    tilt: 0.55,
    cage: true,
    platform: 0,
    style: "wall",
    color: 0xffd9a0,
  },
  {
    id: "support-north-2",
    x: -3.5,
    z: -16,
    nx: 0,
    nz: 1,
    height: 5.1,
    kind: "twin",
    tilt: 0.36,
    cage: false,
    platform: -1,
    shadow: true,
    color: 0xffe3b8,
    // Turned down: its twin heads lit the whole walkway too hard.
    power: 36,
  },
  {
    id: "support-dock-1",
    x: 14.2,
    z: -24,
    nx: 0,
    nz: 1,
    height: 5.9,
    kind: "single",
    tilt: 0.44,
    cage: true,
    platform: 0,
    shadow: true,
    color: 0xffe3b8,
    // One head carries the dock now: a little stronger than either twin was.
    power: 90,
  },
  {
    id: "support-south-1",
    x: -4.3,
    z: 15,
    nx: 0,
    nz: -1,
    height: 3.3,
    kind: "single",
    tilt: 0.5,
    cage: true,
    platform: 0,
    style: "wall",
    color: 0xffd9a0,
  },
  {
    id: "support-south-2",
    x: 14.5,
    z: 15,
    nx: 0,
    nz: -1,
    height: 4.9,
    kind: "twin",
    tilt: 0.32,
    cage: true,
    platform: 1,
    color: 0xffe3b8,
  },
];

/**
 * The supply of the halogen beside the Ruins' blocked exit
 * (`halogen-wall-ruins-exit`, see NightLights), laid as the spawn yard's is: a
 * box at the wall's foot, a lead along it to a clamped conduit, a sleeve box on
 * the face and the line along the face into the lamp's bracket.
 */
function buildExitFeed(map: MapBuilder): void {
  const lamp = EXTRA_LAMPS.find((l) => l.id === "halogen-wall-ruins-exit")!;
  const p = new Pieces();
  const wall = RUINS_EXIT.face;
  const x = wall - 0.09;
  // (Short of the vent's grille, past which the line may not run.)
  const z = lamp.z + 0.45;
  const box = lamp.y - 0.52;
  const line = lamp.y - 0.38;
  const supply = lamp.z + 3.05;

  junction(p, wall - 0.15, supply);
  run(
    p,
    [
      [wall - 0.15, supply],
      [wall - 0.07, supply - 0.7],
      [wall - 0.06, z + 0.9],
      [x, z + 0.12],
      [x, z],
    ],
    0.04,
    0,
    1,
  );
  p.post(x, 0.02, z, box, 0.07, MAST);

  for (const y of [0.7, 1.55, 2.4]) {
    p.box(x, y, z, 0.1, 0.06, 0.12, MAST_WORN);
  }

  p.box(wall - 0.08, box, z, 0.16, 0.3, 0.26, CHARCOAL);
  p.box(wall - 0.09, box + 0.3, z, 0.18, 0.025, 0.28, GUNMETAL);
  p.chunk(wall - 0.17, box + 0.12, z - 0.08, 0.035, STEEL_BARE);
  p.chunk(wall - 0.17, box + 0.12, z + 0.08, 0.035, STEEL_BARE);
  run(
    p,
    [
      [x, z],
      [x, lamp.z],
    ],
    0.04,
    line,
    1,
  );
  p.box(wall - 0.09, line - 0.12, lamp.z, 0.1, 0.42, 0.1, CHARCOAL);
  map.createFitting("fittings-ruins-exit-lamp-feed", 0, p.elements, []);
}

/** A world position from a support's frame: `u` out from the wall, `v` along it. */
function at(s: Support, u: number, v = 0): XZ {
  return [s.x + s.nx * u - s.nz * v, s.z + s.nz * u + s.nx * v];
}

/** A box in a support's frame, bottom on `bottom`, optionally tilted down. */
function box(
  p: Pieces,
  s: Support,
  u: number,
  v: number,
  bottom: number,
  su: number,
  sv: number,
  height: number,
  color: number,
  tilt = 0,
): void {
  const [x, z] = at(s, u, v);
  const wx = Math.abs(s.nx) * su + Math.abs(s.nz) * sv;
  const wz = Math.abs(s.nz) * su + Math.abs(s.nx) * sv;

  // Tilting turns the lens toward the walkway: about x for a wall on a z
  // line, about z for a wall on an x line.
  p.box(x, bottom, z, wx, height, wz, color, 0, s.nx * tilt, -s.nz * tilt);
}

/** The junction box position at a support's foot, beside the base plate. */
function foot(s: Support): XZ {
  return at(s, 0.18, s.platform > 0 ? -0.42 : 0.42);
}

/** Where a head's lens is: out from the wall, along the wall, and how high. */
interface Head {
  u: number;
  v: number;
  y: number;
}

function buildSupport(map: MapBuilder, F: number, s: Support): void {
  const p = new Pieces();
  const H = s.height;
  const top = H + 0.04;
  const wall = s.style === "wall";
  const [mx, mz] = at(s, wall ? 0.09 : 0.21);

  if (wall) {
    // A work lamp on the wall: a conduit up the wall from the foot box, a
    // wall plate and a short bracket, bolted at the wall and at the lamp.
    box(p, s, 0.05, 0, 0.04, 0.1, 0.1, H - 0.1, MAST_WORN);

    for (const y of [0.6, 1.5, 2.4]) {
      box(p, s, 0.07, 0, y, 0.14, 0.12, 0.05, GRIME);
    }

    box(p, s, 0.03, 0, H - 0.45, 0.04, 0.34, 0.56, MAST);

    for (const y of [H - 0.4, H - 0.0]) {
      const [bx, bz] = at(s, 0.055, 0.12);

      p.chunk(bx, y - 0.02, bz, 0.035, STEEL_BARE);
    }
  } else {
    // Base plate with four bolts, the box-section mast, a collar low down, a
    // patched weld, and plate brackets back to the wall.
    box(p, s, 0.21, 0, 0, 0.42, 0.42, 0.04, MAST_WORN);

    for (const du of [0.05, 0.37]) {
      for (const dv of [-0.15, 0.15]) {
        const [bx, bz] = at(s, du, dv);

        p.chunk(bx, 0.04, bz, 0.04, STEEL_BARE);
      }
    }

    box(p, s, 0.21, 0, 0.04, 0.17, 0.17, H, MAST);
    box(p, s, 0.21, 0, 0.55, 0.22, 0.22, 0.1, MAST_WORN);
    box(p, s, 0.21, 0, 1.9, 0.2, 0.2, 0.18, GRIME);
    box(p, s, 0.21, 0, 0.04, 0.19, 0.19, 0.12, RUST);

    for (const y of [1.5, H - 0.8]) {
      box(p, s, 0.08, 0, y, 0.16, 0.14, 0.22, MAST_WORN);
    }
  }

  // A head: heavy angular housing with a recessed lens, a protective rim, an
  // optional cage, a visor, a yoke and an adjustable arm (with a pivot bolt).
  const heads: Head[] = [];
  // Hidden solids for what hangs up there (heads, crossbar, arm): shots,
  // grenades and sight lines stop on them. They are high over any head.
  const hanging: Array<{
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    bottom: number;
    top: number;
  }> = [];
  const hang = (
    u: number,
    v: number,
    su: number,
    sv: number,
    bottom: number,
    topY: number,
  ): void => {
    const [x, z] = at(s, u, v);
    const wx = Math.abs(s.nx) * su + Math.abs(s.nz) * sv;
    const wz = Math.abs(s.nz) * su + Math.abs(s.nx) * sv;

    hanging.push({
      minX: x - wx / 2,
      maxX: x + wx / 2,
      minZ: z - wz / 2,
      maxZ: z + wz / 2,
      bottom,
      top: topY,
    });
  };
  const head = (v: number, u: number, y: number): void => {
    const t = s.tilt;
    // A part's centre relative to the head centre, turned with the head.
    const part = (
      du: number,
      dy: number,
      su: number,
      sv: number,
      sh: number,
      color: number,
    ): void => {
      const cu = u + du * Math.cos(t) - dy * Math.sin(t);
      const cy = y + du * Math.sin(t) + dy * Math.cos(t);

      box(p, s, cu, v, cy - sh / 2, su, sv, sh, color, t);
    };

    // (Weathered steel a shade lighter than the masts, so a head reads as a
    // fixture against the dark wall and not as a lens hanging in the air.)
    part(0, 0, 0.3, 0.48, 0.22, HEAD_BODY); // the housing
    part(0, 0, 0.34, 0.52, 0.06, GRIME); // its dirty mid band
    part(0, -0.13, 0.36, 0.52, 0.04, HEAD_RIM); // the front rim
    part(0, -0.115, 0.26, 0.4, 0.015, LENS); // the recessed lens
    part(-0.02, 0.14, 0.4, 0.54, 0.035, HEAD_BODY); // the visor
    part(0, 0, 0.1, 0.56, 0.3, HEAD_RIM); // the yoke's side plates

    if (s.cage) {
      for (let i = 0; i < 5; i++) {
        part(-0.1 + i * 0.05, -0.145, 0.012, 0.44, 0.012, BLACK);
      }
    }

    // Arm from the mast to the head, and a pivot bolt on the yoke.
    box(
      p,
      s,
      0.21 + (u - 0.21) / 2,
      v,
      y + 0.16,
      u - 0.21,
      0.07,
      0.08,
      HEAD_BODY,
    );

    const [bx, bz] = at(s, u, v + 0.3);

    p.chunk(bx, y + 0.12, bz, 0.04, STEEL_BARE);
    heads.push({ u: u + 0.15 * Math.sin(t), v, y: y - 0.15 });
    // The housing, its visor and yoke: one solid over the whole head.
    hang(u, v, 0.5, 0.58, y - 0.24, y + 0.2);
  };

  if (wall) {
    // One caged lamp on a short arm, level with the bracket.
    box(p, s, 0.3, 0, top - 0.5, 0.5, 0.08, 0.07, MAST);
    hang(0.4, 0, 0.5, 0.1, top - 0.5, top - 0.4);
    head(0, 0.62, top - 0.35);
  } else if (s.kind === "twin") {
    // Twin heads at different heights on a crossbar, as if re-aimed over time.
    box(p, s, 0.3, 0, top - 0.2, 0.14, 1.7, 0.1, MAST);
    box(p, s, 0.3, 0, top - 0.6, 0.06, 0.06, 0.4, MAST_WORN);
    hang(0.3, 0, 0.14, 1.7, top - 0.2, top - 0.1);
    head(-0.62, 0.62, top - 0.4);
    head(0.62, 0.55, top - 0.5);
  } else {
    box(p, s, 0.4, 0, top - 0.2, 0.46, 0.1, 0.1, MAST);
    box(p, s, 0.31, 0, top - 0.55, 0.06, 0.08, 0.36, MAST_WORN);
    hang(0.4, 0, 0.46, 0.1, top - 0.2, top - 0.1);
    head(0, 0.78, top - 0.4);
  }

  // The foot junction box: this support's own cable's end.
  const [jx, jz] = foot(s);

  junction(p, jx, jz);

  // The exposed vertical run from the junction box up the mast's front,
  // clamped, to the lamp, then off along the arm and a short droop into the
  // housing's back.
  const [vx, vz] = at(s, 0.31, 0);
  const rise = top - 0.7;

  const last = heads[heads.length - 1];

  if (wall) {
    // The feed goes up inside the conduit; only a short flexible droop from
    // the bracket into the lamp's back shows.
    const [hx, hz] = at(s, last.u - 0.15, last.v);

    p.cableUp(hx, top - 0.82, hz, 0.34, 0.036, SITE_CABLES[0]);
    lay(
      p,
      [jx, jz],
      at(s, 0.12, s.platform > 0 ? -0.42 : 0.42),
      0.1,
      0.036,
      10,
    );
  } else {
    // Out of the junction box's side, low, and up the mast's front.
    lay(p, [jx, jz], [vx, vz], 0.1, 0.042, 1);
    p.cableUp(vx, 0.08, vz, rise - 0.06, 0.042, SITE_CABLES[0]);

    for (const y of [0.9, 2.0, 3.2]) {
      if (y < rise - 0.2) {
        p.box(vx, y, vz, 0.13, 0.05, 0.13, GRIME);
      }
    }

    const [hx, hz] = at(s, last.u - 0.15, last.v);

    lay(p, [vx, vz], [hx, hz], rise + 0.14, 0.042, 12);
    p.cableUp(hx, rise - 0.04, hz, 0.18, 0.042, SITE_CABLES[2]);
  }

  const half = wall ? 0.09 : 0.21;

  map.createFitting(s.id, F, p.elements, [
    { minX: mx - half, maxX: mx + half, minZ: mz - half, maxZ: mz + half, top },
    ...hanging,
  ]);

  // Each head's light: a cone aimed at the walkway in front of it, tight
  // enough for a focused pool, with the cold harsh white of old halogen.
  heads.forEach((h, index) => {
    const [lx, lz] = at(s, h.u, h.v);
    const [ax, tz0] = at(s, h.u + 0.5 + s.tilt * 1.5, h.v * 0.5);
    const tx = s.aim ? s.aim[0] : ax;
    const tz = s.aim ? s.aim[2] : tz0;

    map.addLight({
      id: `light-${s.id}${heads.length > 1 ? `-${index + 1}` : ""}`,
      x: lx,
      y: F + h.y,
      z: lz,
      color: s.color ?? 0xeaf0f7,
      // (Option C of the lamp comparison: 2.2 times brighter, a wider cone.)
      intensity: 3.2 * (s.power ?? (wall ? 45 : heads.length > 1 ? 60 : 75)),
      // (A tight, short cone: a wide one spilled past the walkway's edge and
      // lit the ground floor below.)
      distance: 13,
      target: { x: tx, y: s.aim ? s.aim[1] : F + 0.2, z: tz },
      angle: 0.72,
      castShadow: s.shadow === true && index === 0,
    });
  });
}

/** A service platform beside a mast: 1.2 x 0.9 m, 1.2 m up, grated top. */
function buildPlatform(map: MapBuilder, F: number, s: Support): void {
  const p = new Pieces();
  const v0 = s.platform > 0 ? 0.21 : -0.21 - 1.2;
  const centre = v0 + 0.6;
  const top = 1.2;

  // The deck: a frame, grating bars across it and a toe-plate along its edge.
  box(p, s, 0.45, centre, top - 0.06, 0.9, 1.2, 0.06, MAST);

  for (let i = 0; i < 6; i++) {
    box(p, s, 0.45, v0 + 0.1 + i * 0.2, top, 0.86, 0.05, 0.02, MAST_WORN);
  }

  box(p, s, 0.88, centre, top, 0.03, 1.2, 0.1, MAST_WORN);

  // Two legs at the outer corners, and a bracket back to the wall.
  for (const v of [v0 + 0.1, v0 + 1.1]) {
    box(p, s, 0.8, v, 0, 0.08, 0.08, top - 0.06, MAST);
    box(p, s, 0.1, v, top - 0.4, 0.2, 0.06, 0.06, MAST_WORN);
  }

  const [cx, cz] = at(s, 0.45, centre);
  const wx = Math.abs(s.nx) * 0.9 + Math.abs(s.nz) * 1.2;
  const wz = Math.abs(s.nz) * 0.9 + Math.abs(s.nx) * 1.2;

  map.createFitting(`${s.id}-platform`, F, p.elements, [
    {
      minX: cx - wx / 2,
      maxX: cx + wx / 2,
      minZ: cz - wz / 2,
      maxZ: cz + wz / 2,
      top,
    },
  ]);
}

/**
 * How far the east deck's service area (and the work lamp over it) moved north
 * with the wall it stands against: the Server room's south wall (z -5) is now
 * the unified spawn room's (z -10).
 */
export const DECK_SHIFT = -5;

/** The two generators that run a lighting circuit. */
const CIRCUIT_BODIES: ReadonlySet<string> = new Set([
  "fittings-generator",
  "fittings-generator-roof",
]);

// ------------------------------------------------------------- generator
interface GeneratorSpec {
  id: string;
  baseY: number;
  /** "z": front toward +z, back at `back`, length from `from` along x.
   *  "x": front toward -x, back at `back`, length from `from` along z. */
  facing: "z" | "x";
  back: number;
  from: number;
  length: number;
  depth: number;
}

interface GeneratorParts {
  /** The filler cap in world coordinates. */
  cap: { x: number; y: number; z: number };
  /** The output sockets, in world plan coordinates. */
  sockets: Array<{ x: number; z: number }>;
  /** In front of the control panel (world plan). */
  panel: { x: number; z: number };
  /** The red indicator lamp's place (world). */
  indicator: { x: number; y: number; z: number };
  /** The control panel plate's width (it is centred on the indicator). */
  panelWidth: number;
  /** The top of the muffler outlet (world): the smoke comes out here. */
  exhaust: { x: number; y: number; z: number };
}

/**
 * A compact petrol generator: tubular steel skid on rubber feet, an engine
 * and alternator in a dented guard, a faded fuel tank with a filler neck, a
 * cap and a fuel gauge, a recoil starter, a muffler with a heat shield, a
 * control panel with switches, lamps and a meter, cooling louvres, a hinged
 * access panel, output sockets and faded labels. One hidden collision box.
 */
function buildGenerator(map: MapBuilder, g: GeneratorSpec): GeneratorParts {
  const p = new Pieces();
  const { length: L, depth: D } = g;
  // Local (a along the length, b out from the back) to world.
  const wx = (a: number, b: number): number =>
    g.facing === "z" ? g.from + a : g.back - b;
  const wz = (a: number, b: number): number =>
    g.facing === "z" ? g.back + b : g.from + a;
  const bx = (
    a: number,
    b: number,
    y: number,
    sa: number,
    sb: number,
    sh: number,
    color: number,
  ): void => {
    p.box(
      wx(a, b),
      y,
      wz(a, b),
      g.facing === "z" ? sa : sb,
      sh,
      g.facing === "z" ? sb : sa,
      color,
    );
  };
  const pillar = (
    a: number,
    b: number,
    y: number,
    h: number,
    d: number,
    color: number,
  ): void => {
    p.post(wx(a, b), y, wz(a, b), h, d, color);
  };
  const along = (
    a: number,
    b: number,
    y: number,
    len: number,
    d: number,
    color: number,
  ): void => {
    p.bar(
      wx(a, b),
      y,
      wz(a, b),
      len,
      d,
      color,
      g.facing === "z" ? 0 : Math.PI / 2,
    );
  };
  const front = D;

  // Skid: two long rails, three cross bars, rubber feet.
  for (const b of [0.08, D - 0.08]) {
    bx(L / 2, b, 0.04, L, 0.06, 0.07, MAST);
  }

  for (const a of [0.1, L / 2, L - 0.1]) {
    bx(a, D / 2, 0.04, 0.06, D - 0.1, 0.06, MAST);
  }

  for (const a of [0.12, L - 0.12]) {
    for (const b of [0.1, D - 0.1]) {
      bx(a, b, 0, 0.1, 0.1, 0.05, BLACK);
    }
  }

  // Engine guard (left) and alternator (right), with a step between.
  const split = L * 0.6;

  bx(split / 2, D / 2, 0.11, split - 0.04, D - 0.16, 0.52, BODY);
  bx(split / 2, D / 2, 0.63, split - 0.08, D - 0.2, 0.05, BODY_DARK);
  bx(
    split + (L - split) / 2,
    D / 2,
    0.11,
    L - split - 0.04,
    D - 0.2,
    0.46,
    BODY_DARK,
  );

  // Louvres on the engine guard's front, and cooling slots on the alternator.
  for (let i = 0; i < 5; i++) {
    bx(
      split * 0.45,
      front - 0.06,
      0.2 + i * 0.07,
      split * 0.5,
      0.025,
      0.035,
      BLACK,
    );
  }

  for (let i = 0; i < 4; i++) {
    bx(
      split + (L - split) * 0.5,
      front - 0.08,
      0.16 + i * 0.06,
      (L - split) * 0.55,
      0.02,
      0.03,
      BLACK,
    );
  }

  // The hinged access panel on the engine guard's back, with bolts and a
  // faded orange warning plate.
  bx(split * 0.4, 0.08, 0.2, split * 0.45, 0.025, 0.3, GRIME);
  bx(split * 0.4, 0.075, 0.38, split * 0.2, 0.02, 0.06, FADED_ORANGE);

  for (const dy of [0.22, 0.42]) {
    for (const da of [-0.18, 0.18]) {
      p.chunk(
        wx(split * 0.4 + da, 0.07),
        dy,
        wz(split * 0.4 + da, 0.07),
        0.03,
        STEEL_BARE,
      );
    }
  }

  // The fuel tank on top of the engine: a faded saddle tank, straps, filler
  // neck, cap with a faded ring, and a small fuel gauge.
  const tankLen = split - 0.2;
  const tankA = split / 2;

  bx(tankA, D / 2, 0.68, tankLen, D - 0.28, 0.26, TANK);
  bx(tankA, D / 2, 0.94, tankLen - 0.1, D - 0.4, 0.04, TANK);

  for (const a of [tankA - tankLen * 0.3, tankA + tankLen * 0.3]) {
    bx(a, D / 2, 0.68, 0.05, D - 0.24, 0.3, GRIME);
  }

  const capA = tankA - tankLen * 0.28;
  const capB = D / 2;

  pillar(capA, capB, 0.98, 0.08, 0.1, MAST_WORN);
  pillar(capA, capB, 1.06, 0.045, 0.14, BLACK);
  pillar(capA, capB, 1.065, 0.012, 0.16, FADED_ORANGE);
  bx(tankA + tankLen * 0.2, front - 0.13, 0.76, 0.14, 0.015, 0.1, GAUGE);
  bx(tankA + tankLen * 0.2, front - 0.125, 0.75, 0.17, 0.01, 0.12, BLACK);

  // The muffler at the engine's back end with a heat shield, and its outlet.
  along(split * 0.55, 0.16, 0.78, 0.4, 0.13, GRIME);
  along(split * 0.55, 0.16, 0.78, 0.3, 0.17, MAST_WORN);
  pillar(split * 0.55 + 0.22, 0.16, 0.7, 0.2, 0.06, MAST);

  // Recoil starter on the engine's end with its handle.
  bx(0.02, D / 2, 0.3, 0.06, 0.2, 0.2, MAST_WORN);
  bx(-0.04, D / 2 + 0.05, 0.36, 0.05, 0.1, 0.03, BLACK);

  // Control panel on the alternator's front face: switches, lamps, meter.
  const panelA = split + (L - split) / 2;

  bx(panelA, front - 0.02, 0.22, (L - split) * 0.7, 0.035, 0.26, CHARCOAL);
  bx(panelA, front, 0.4, 0.14, 0.012, 0.06, GAUGE);
  p.chunk(
    wx(panelA - 0.1, front + 0.01),
    0.32,
    wz(panelA - 0.1, front + 0.01),
    0.03,
    0x4c7a50,
  );
  // The red indicator lamp of the two circuit generators is drawn by the game,
  // so it can glow (see `GeneratorView`); the service generator keeps its
  // plain lamp.
  if (!CIRCUIT_BODIES.has(g.id)) {
    p.chunk(
      wx(panelA, front + 0.01),
      0.32,
      wz(panelA, front + 0.01),
      0.03,
      0x86322a,
    );
  }

  for (const da of [-0.08, 0.02, 0.1]) {
    bx(panelA + da, front, 0.24, 0.035, 0.025, 0.05, STEEL_BARE);
  }

  // Output sockets: three, each a dark housing with a plug.
  const sockets: GeneratorParts["sockets"] = [];

  for (const da of [-0.12, 0, 0.12]) {
    bx(panelA + da, front + 0.02, 0.1, 0.07, 0.07, 0.07, BLACK);
    sockets.push({
      x: wx(panelA + da, front + 0.08),
      z: wz(panelA + da, front + 0.08),
    });
  }

  bx(panelA, front - 0.01, 0.06, (L - split) * 0.6, 0.012, 0.05, LABEL);

  // The collision box: the whole machine.
  const x0 = Math.min(wx(0, 0), wx(L, D));
  const x1 = Math.max(wx(0, 0), wx(L, D));
  const z0 = Math.min(wz(0, 0), wz(L, D));
  const z1 = Math.max(wz(0, 0), wz(L, D));

  const pile = map.createFitting(g.id, g.baseY, p.elements, [
    { minX: x0, maxX: x1, minZ: z0, maxZ: z1, top: 1.1 },
  ]);

  // The body is drawn on its own so the game can make it shake while it runs.
  pile.animated = true;

  return {
    cap: { x: wx(capA, capB), y: g.baseY + 1.1, z: wz(capA, capB) },
    sockets,
    panel: { x: wx(panelA, front + 0.6), z: wz(panelA, front + 0.6) },
    indicator: {
      x: wx(panelA, front + 0.012),
      y: g.baseY + 0.32,
      z: wz(panelA, front + 0.012),
    },
    panelWidth: (L - split) * 0.7,
    exhaust: {
      x: wx(split * 0.55 + 0.22, 0.16),
      y: g.baseY + 0.92,
      z: wz(split * 0.55 + 0.22, 0.16),
    },
  };
}

// ----------------------------------------------------------------- main
export function furnishPowerGrid(map: MapBuilder, floorY: number): void {
  const F = floorY;
  const sup = (id: string): Support =>
    SUPPORTS.find((s) => s.id === id) as Support;

  // ---------------------------------------------------- power-room generator
  // Against the east wall (front facing west), x 5.8 to 6.7, z -23.7 to -22.0.
  const main = buildGenerator(map, {
    id: "fittings-generator",
    baseY: F,
    facing: "x",
    back: 6.7,
    from: -23.7,
    length: 1.7,
    depth: 0.9,
  });

  map.addGenerator({
    id: "generator-main",
    name: "Power room generator",
    x: main.cap.x,
    y: main.cap.y,
    z: main.cap.z,
    circuit: "interior",
    panel: main.panel,
    indicator: main.indicator,
    panelWidth: main.panelWidth,
    exhaust: main.exhaust,
    body: "fittings-generator",
  });

  {
    const p = new Pieces();

    // A breaker panel on the Archive's wall, west side of the room.
    p.box(-0.93, 1.2, -22.6, 0.14, 1.1, 0.8, MAST);
    p.box(-0.85, 1.28, -22.6, 0.02, 0.94, 0.66, CHARCOAL);

    for (let i = 0; i < 4; i++) {
      p.box(-0.84, 1.4 + i * 0.2, -22.85, 0.02, 0.1, 0.12, STEEL_BARE);
      p.box(-0.84, 1.4 + i * 0.2, -22.35, 0.02, 0.1, 0.12, STEEL_BARE);
    }

    p.box(-0.84, 1.1, -22.6, 0.012, 0.08, 0.5, LABEL);
    map.createFitting("fittings-breaker-panel", F, p.elements, []);
  }

  // The service point outside the power room's south door: a temporary
  // distribution board on the wall, a cable reel beside it, and the leads from
  // the floodlights and work lamps, each fixed along the wall's foot. One heavy
  // trunk goes from the board through the door to the generator's first socket.
  const DB: XZ = [4.5, -16.55];
  const [n1s, n2s] = [sup("support-north-1"), sup("support-north-2")];

  {
    const p = new Pieces();
    const s1 = main.sockets[0];
    // Black rubber, like the rest of the site wiring. Inside the room it runs
    // nearly straight from the generator to the door's east side (west of the
    // live lead out of the generator's third socket: they never cross), out
    // along the wall's outside face and in under the board's back.
    const trunk: XZ[] = [
      [s1.x - 0.22, s1.z],
      [5.22, -22.3],
      [5.0, -21.7],
      [4.78, -20.6],
      [4.66, -19.4],
      [4.6, -18.3],
      [4.4, -17.66],
      [3.95, -17.52],
      [3.6, -17.32],
      [3.62, -17.02],
      [3.85, -16.96],
      [4.15, -16.96],
      [DB[0] - 0.22, DB[1] - 0.4],
      [DB[0] - 0.22, DB[1] - 0.25],
    ];
    const T = 0.05;

    const trunkCurve = run(p, trunk, T, 0, 10);
    // The plug lead: a short vertical piece from the floor run up into the
    // socket, so the cable visibly enters the generator.
    plug(p, s1, [-1, 0], T, 10);
    ramp(p, 3.6, -17.15, Math.PI / 2);
    trunkDamage(p, trunkCurve, [4.7, -20.1], [4.62, -18.7], T);
    // The trunk, the walkway lead and the reel's lead each rise into it.
    distributionBoard(p, DB[0], DB[1] - 0.29, [
      [-0.22, T, cableColor(10)],
      [0, 0.044, cableColor(11)],
      [0.22, 0.036, cableColor(13)],
    ]);

    // Each lead runs straight along the wall's foot, clipped, to the board.
    // The archive wall's lead: along the wall to the corner, round it to the
    // switchroom wall, across the door on a ramp.
    const lead2: XZ[] = [
      foot(n2s),
      [-1.6, -15.84],
      [-1.0, -16.2],
      [-0.55, -16.84],
      [2.4, -16.88],
      [3.0, -16.88],
      [3.7, -16.84],
      [4.2, -16.66],
      [DB[0], DB[1] - 0.12],
      [DB[0], DB[1] - 0.25],
    ];

    clips(p, upTo(run(p, lead2, 0.044, 0, 11), lead2[4]), 0.9, 0.044);
    ramp(p, 3.0, -16.88, Math.PI / 2);

    // The work lamp by the alcove (north-1) taps this mast's foot box: its
    // lead runs along the wall's foot into the box's west side.
    const box2 = foot(n2s);
    const lead1: XZ[] = [foot(n1s), [-8.4, -15.84], [box2[0] - 0.14, box2[1]]];

    clips(p, run(p, lead1, 0.036, 0, 12), 0.9, 0.036);

    // A cable reel beside the mast, its lead taken to the board.
    reel(p, 6.55, -16.45, Math.PI / 2, 13);

    // Two sockets on its east flange: the vault puddle's live leads are
    // plugged in there (ElectricPuddleView draws them).
    for (const dz of [-0.06, 0.06]) {
      p.box(6.745, 0.2, -16.45 + dz, 0.03, 0.1, 0.07, BLACK);
    }
    run(
      p,
      [
        [6.3, -16.4],
        [5.9, -16.34],
        [DB[0] + 0.22, DB[1] - 0.12],
        [DB[0] + 0.22, DB[1] - 0.25],
      ],
      0.036,
      0,
      13,
    );

    // Fuel: two jerrycans and a drip tray on the floor by the wall.
    jerrycan(p, 6.2, -16.85, 0.1);
    jerrycan(p, 6.5, -16.88, -0.2);
    p.box(6.35, 0, -16.86, 0.7, 0.02, 0.28, GUNMETAL);

    // (The board is solid, its back flat to the wall: nobody walks through it.)
    map.createFitting("fittings-grid-north", F, p.elements, [
      {
        minX: DB[0] - 0.43,
        maxX: DB[0] + 0.43,
        minZ: DB[1] - 0.45,
        maxZ: DB[1] - 0.14,
        top: 1.34,
        exact: true,
      },
    ]);

    // The dock mast's lead: along the north wall's foot outside, round the
    // corner and down the power room's east wall's outside face (x 8.5), up
    // into a gland box on it, through the wall, and up the wall inside into
    // the distribution box there (see `furnishPowerRoomWiring`).
    const q = new Pieces();
    const D = 0.05;
    const color = cableColor(11);
    const lead: XZ[] = [
      foot(sup("support-dock-1")),
      [10.0, -23.82],
      [8.9, -23.8],
      [8.64, -23.4],
      [8.62, -22.3],
      [8.62, -21.75],
    ];
    const boxZ = -21.5;

    clips(q, run(q, lead, D, 0, 11), 0.9, D);
    // Outside: a weatherproof box on the wall, the lead rising into its bottom.
    q.box(8.56, 0.22, boxZ, 0.12, 0.26, 0.22, CHARCOAL);
    q.box(8.625, 0.25, boxZ, 0.01, 0.2, 0.18, GUNMETAL);
    cable3(
      q,
      [
        [8.62, D / 2 + 0.004, -21.75],
        [8.6, 0.06, -21.6],
        [8.565, 0.14, -21.52],
        gland(q, 8.56, 0.22, boxZ, "y", -1, D),
      ],
      D,
      color,
      0.04,
    );
    // Inside: a plate over the hole; the lead out of its gland, up the wall
    // (clipped) and into a gland in the distribution box's south side (the box
    // x 8.06 to 8.2, z -22.5 to -22.1, 1.15 to 1.6 up).
    const wallX = 8.2 - D / 2 - 0.006;

    q.box(8.17, 0.15, boxZ, 0.06, 0.3, 0.26, GUNMETAL);
    cable3(
      q,
      [
        // (Out of the top of the plate, straight up the wall.)
        gland(q, wallX, 0.45, boxZ, "y", 1, D),
        [wallX, 0.62, boxZ - 0.02],
        [wallX, 0.85, boxZ - 0.15],
        [wallX, 1.15, -21.85],
        [wallX - 0.01, 1.33, -22.0],
        gland(q, 8.13, 1.36, -22.1, "z", 1, D),
      ],
      D,
      color,
      0.06,
    );

    for (const [y, z] of [
      [0.62, boxZ - 0.06],
      [1.05, -21.78],
    ]) {
      q.box(wallX - 0.034, y, z, 0.012, 0.03, 0.09, GUNMETAL);
    }

    // The live lead to the puddle by the door is plugged into the generator's
    // third socket (ElectricPuddleView draws it from this plug's foot on).
    plug(q, main.sockets[2], [-1, 0], 0.032, 12);
    map.createFitting("fittings-grid-dock", F, q.elements, []);
  }

  // ----------------------------------------------- power room furnishing
  furnishPowerRoom(map, F);
  furnishPowerRoomWiring(map, F);
  furnishOpenSwitchgear(map, F);

  // ---------------------------------------------------- roof generator
  const roof = ROOF_HIGH;
  const rise = roof - F;
  const roofGen = buildGenerator(map, {
    id: "fittings-generator-roof",
    baseY: roof,
    facing: "z",
    back: 17.2,
    from: -4.2,
    length: 1.5,
    depth: 0.8,
  });

  map.addGenerator({
    id: "generator-roof",
    name: "Roof generator",
    x: roofGen.cap.x,
    y: roofGen.cap.y,
    z: roofGen.cap.z,
    circuit: "exterior",
    panel: roofGen.panel,
    indicator: roofGen.indicator,
    panelWidth: roofGen.panelWidth,
    exhaust: roofGen.exhaust,
    body: "fittings-generator-roof",
  });

  {
    // The roof cable: from the generator's socket round to the roof's edge,
    // slack and a bend, then over into a steel conduit down the wall.
    const p = new Pieces();
    const x = -3.4;
    const sk = roofGen.sockets[0];

    run(
      p,
      [
        [sk.x, sk.z + 0.22],
        [-2.5, sk.z + 0.5],
        [-2.1, 17.7],
        [-2.2, 16.5],
        [-2.8, 15.7],
        [x, 15.25],
        [x, 14.96],
      ],
      0.058,
      rise + 0.033,
      1,
    );
    // The plug lead up into the generator's socket.
    plug(p, sk, [0, 1], 0.058, 1, rise);
    // The conduit stands on the junction box and runs up to the roof's edge.
    p.post(x, 0.3, 14.92, rise - 0.2, 0.12, MAST);

    for (const y of [1.0, 2.4, 3.8, 5.2]) {
      p.box(x, y, 14.94, 0.22, 0.06, 0.05, MAST_WORN);
    }

    // The conduit's foot: a junction box where the two south cables meet.
    junction(p, x, 14.78, true);

    // South 1: the work lamp's lead, a short run to the box.
    run(p, [foot(sup("support-south-1")), [x - 0.12, 14.8]], 0.036, 0, 12);

    // South 2: its lead along the wall's foot, clipped, with ramps at the door
    // (x 11.5) and the ladder's foot (x 8.5).
    const lead: XZ[] = [
      foot(sup("support-south-2")),
      [13.0, 14.8],
      [8.0, 14.8],
      [0.0, 14.8],
      [-2.4, 14.8],
      [x + 0.15, 14.8],
    ];

    clips(p, upTo(run(p, lead, 0.046, 0, 10), lead[4]), 0.9, 0.046);
    ramp(p, 11.5, 14.8, Math.PI / 2);
    ramp(p, 8.5, 14.8, Math.PI / 2);

    map.createFitting("fittings-grid-south", F, p.elements, []);
  }

  // ------------------------------------------- floodlight supports
  for (const support of SUPPORTS) {
    buildSupport(map, F, support);

    if (support.platform !== 0) {
      buildPlatform(map, F, support);
    }
  }

  buildExitFeed(map);
}

/**
 * The power room's own equipment, around the generator: the main distribution
 * cabinet (it takes the place of the third switchgear cabinet, against the
 * north wall, 1.8 m from the generator's front corner; its supply comes down
 * from the tray above, see `furnishPowerRoomWiring`), a fire extinguisher by
 * the south door, a work lamp on the north wall over the generator's controls
 * and a bare hanging bulb.
 */
function furnishPowerRoom(map: MapBuilder, F: number): void {
  const p = new Pieces();
  const X0 = 2.8;
  const X1 = 4.0;
  const cx = (X0 + X1) / 2;
  const zBack = -23.7;
  const zf = -23.1;
  const zc = (zBack + zf) / 2;

  // ----------------------------------------------- main distribution panel
  p.box(cx, 0, zc, X1 - X0, 2.1, zf - zBack, CABINET);
  p.box(cx, 2.1, zc, X1 - X0 + 0.06, 0.06, zf - zBack + 0.06, GUNMETAL);
  p.box(cx, 0.02, zc, X1 - X0 + 0.04, 0.08, zf - zBack + 0.04, GUNMETAL);
  // The door seam, hinges and a heavy latch with a hasp.
  p.box(cx, 0.3, zf + 0.005, 0.012, 1.75, 0.01, BLACK);

  for (const y of [0.5, 1.1, 1.7]) {
    p.box(X0 + 0.04, y, zf + 0.01, 0.05, 0.14, 0.035, STEEL_BARE);
  }

  p.box(cx + 0.1, 0.9, zf + 0.02, 0.05, 0.3, 0.05, STEEL_BARE);
  p.box(cx + 0.1, 0.78, zf + 0.03, 0.08, 0.1, 0.04, GUNMETAL);

  // Three meters, in square bezels with a pale face and a needle.
  for (const [i, mx] of [3.05, 3.4, 3.75].entries()) {
    p.box(mx, 1.62, zf + 0.01, 0.22, 0.22, 0.04, BLACK);
    p.box(mx, 1.65, zf + 0.035, 0.16, 0.16, 0.012, GAUGE);
    p.box(mx, 1.68, zf + 0.045, 0.012, 0.09, 0.01, BLACK, 0, 0, 0.5 - i * 0.5);
  }

  // Two groups of breaker handles with label plates (each a plate with a few
  // dark marks standing in for lettering): GENERATOR, EXTERIOR LIGHTS and
  // AUXILIARY POWER.
  for (let i = 0; i < 6; i++) {
    const bx = 2.92 + i * 0.2;
    const up = i === 2 || i === 5;

    p.box(bx, 1.2, zf + 0.01, 0.13, 0.22, 0.04, CHARCOAL);
    p.box(bx, up ? 1.3 : 1.22, zf + 0.04, 0.04, 0.1, 0.05, STEEL_BARE);
  }

  for (const [i, lx] of [3.02, 3.42, 3.82].entries()) {
    p.box(lx, 1.02, zf + 0.012, 0.34, 0.07, 0.012, LABEL);

    for (let k = 0; k < 3 + (i % 2); k++) {
      p.box(
        lx - 0.12 + k * 0.08,
        1.035,
        zf + 0.02,
        0.05,
        0.02,
        0.006,
        GUNMETAL,
      );
    }
  }

  // Three small indicator lamps, dim.
  for (const [i, col] of [0x3f6a48, 0x8a6a2a, 0x7a2a22].entries()) {
    p.chunk(3.1 + i * 0.3, 0.86, zf + 0.04, 0.045, col);
  }

  // A faded warning label, a diamond on a square plate.
  p.box(X0 + 0.2, 1.88, zf + 0.012, 0.22, 0.18, 0.01, FADED_YELLOW);
  p.box(X0 + 0.2, 1.8, zf + 0.02, 0.1, 0.1, 0.008, BLACK, 0, 0, Math.PI / 4);

  // The gland plate along the bottom: three glands, two with the cables out to
  // the switchgear (see `furnishPowerRoomWiring`), the right-hand one with the
  // live lead out to the puddle by the door (see ElectricPuddleView).
  p.box(cx, 0.05, zf + 0.015, 1.0, 0.24, 0.03, GUNMETAL);

  for (const gx of [3.2, 3.4, 3.6]) {
    p.bar(gx, 0.135, zf + 0.08, 0.1, 0.075, CHARCOAL, Math.PI / 2);
    p.chunk(gx - 0.05, 0.19, zf + 0.04, 0.03, STEEL_BARE);
  }

  // ------------------------------------------------------- the entrance
  // A fire extinguisher by the south door, on a wall bracket and strap.
  const ex = 4.75;
  const ez = -17.4;

  p.box(ex, 0.8, ez + 0.02, 0.1, 0.4, 0.03, MAST_WORN);
  p.post(ex, 0.88, ez - 0.07, 0.42, 0.14, EXTINGUISHER);
  p.post(ex, 1.3, ez - 0.07, 0.08, 0.06, STEEL_BARE);
  p.box(ex, 1.1, ez - 0.07, 0.17, 0.045, 0.17, GUNMETAL);
  p.box(ex + 0.06, 1.32, ez - 0.07, 0.1, 0.03, 0.03, BLACK);

  // ---------------------------------------------------------------- lights
  // A caged work lamp on the north wall over the generator's controls.
  p.box(5.2, 2.28, zBack + 0.08, 0.28, 0.1, 0.1, MAST_WORN);
  p.box(5.2, 2.0, zBack + 0.17, 0.2, 0.24, 0.16, GUNMETAL);

  for (let i = 0; i < 3; i++) {
    p.box(5.2 - 0.07 + i * 0.07, 2.0, zBack + 0.26, 0.012, 0.24, 0.012, BLACK);
  }

  // The bare hanging bulb in the middle of the room: its rose, flex and
  // socket hang from the wooden slab and are drawn with it (see
  // `CeilingSlabMesh`), and its glass with `createJunkBulbGlow`: they go when
  // the slab breaks.

  map.createFitting("fittings-main-panel", F, p.elements, [
    { minX: X0, maxX: X1, minZ: zBack, maxZ: zf, top: 2.16 },
  ]);

  map.addLight({
    id: "light-power-room-work",
    x: 5.2,
    y: F + 1.95,
    z: zBack + 0.25,
    color: 0xe8eef4,
    intensity: 14,
    distance: 7,
    target: { x: 6.0, y: F + 0.5, z: -22.6 },
    angle: 0.95,
  });
  // The bulb's light: a downward cone with visible rays, like the Junk Room's.
  map.addLight({
    id: "bulb-power-a",
    castShadow: true,
    x: POWER_BULB.x,
    y: F + POWER_BULB.y - 0.16,
    z: POWER_BULB.z,
    color: 0xffbd70,
    intensity: 110,
    distance: 10,
    target: { x: POWER_BULB.x, y: F, z: POWER_BULB.z },
    angle: 1.15,
  });
}

/** A cable along 3D points: a short straight length between each pair. */
function wire3(
  p: Pieces,
  points: ReadonlyArray<readonly [number, number, number]>,
  diameter: number,
  color: number,
): void {
  for (let i = 1; i < points.length; i++) {
    const [ax, ay, az] = points[i - 1];
    const [bx, by, bz] = points[i];
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const flat = Math.hypot(dx, dz);

    p.cable(
      (ax + bx) / 2,
      (ay + by) / 2,
      (az + bz) / 2,
      Math.hypot(flat, dy) + diameter * 0.8,
      diameter,
      color,
      // Yaw to the heading in the floor plane, then pitch up or down it.
      Math.atan2(-dz, dx),
      Math.atan2(dy, flat),
    );
  }
}

/** A point in a room: x, height over its floor, z. */
type P3 = readonly [number, number, number];

/** Bare copper, where a cable's sheath is cut or torn. */
const COPPER = 0x9a6438;
/** A cable tray's steel, dull and dusty; its rungs a little darker. */
const TRAY = 0x5d646d;
const TRAY_DARK = 0x474d55;

/**
 * A cable through points in space as one smooth curve (a Catmull-Rom spline
 * cut into short straight lengths), so it bends the way it is led instead of
 * turning at hard elbows like a pipe.
 */
function cable3(
  p: Pieces,
  points: readonly P3[],
  d: number,
  color: number,
  step = 0.12,
): void {
  const pts = [points[0], ...points, points[points.length - 1]];
  const out: P3[] = [points[0]];

  for (let i = 1; i < pts.length - 2; i++) {
    const [p0, p1, p2, p3] = [pts[i - 1], pts[i], pts[i + 1], pts[i + 2]];
    const span = Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
    const n = Math.max(1, Math.ceil(span / step));

    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const at = (j: number): number =>
        0.5 *
        (2 * p1[j] +
          (-p0[j] + p2[j]) * t +
          (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 +
          (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);

      out.push([at(0), at(1), at(2)]);
    }
  }

  wire3(p, out, d, color);
}

/** A cable hanging slack between two points, `sag` under the straight line at its middle. */
function droop(
  p: Pieces,
  a: P3,
  b: P3,
  sag: number,
  d: number,
  color: number,
): void {
  const span = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.max(6, Math.ceil(span / 0.1));
  const pts: P3[] = [];

  for (let i = 0; i <= n; i++) {
    const t = i / n;

    pts.push([
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t),
      a[2] + (b[2] - a[2]) * t,
    ]);
  }

  wire3(p, pts, d, color);
}

/**
 * A cable gland where a cable enters a box: a short threaded body standing out
 * of the box's face and a hex nut against the face. (x, y, z) is on the face;
 * the gland points along `axis`, out of the box toward `dir`. Returns its tip,
 * where the cable starts.
 */
function gland(
  p: Pieces,
  x: number,
  y: number,
  z: number,
  axis: "x" | "y" | "z",
  dir: 1 | -1,
  d: number,
): P3 {
  const s = d + 0.02;
  const L = 0.035;
  const nut = s * 1.25;

  if (axis === "y") {
    p.post(x, dir > 0 ? y : y - L, z, L, s, GUNMETAL);
    p.box(x, dir > 0 ? y : y - 0.014, z, nut, 0.014, nut, MAST_WORN, Math.PI / 6);

    return [x, y + dir * L, z];
  }

  if (axis === "x") {
    p.bar(x + (dir * L) / 2, y, z, L, s, GUNMETAL);
    p.box(x + dir * 0.007, y - nut / 2, z, 0.014, nut, nut, MAST_WORN);

    return [x + dir * L, y, z];
  }

  p.bar(x, y, z + (dir * L) / 2, L, s, GUNMETAL, Math.PI / 2);
  p.box(x, y - nut / 2, z + dir * 0.007, nut, nut, 0.014, MAST_WORN);

  return [x, y, z + dir * L];
}

/**
 * A small faded hazard label, a dark diamond on yellow, centred at (x, y, z)
 * on a face whose normal is along `axis` toward `dir`.
 */
function hazardTag(
  p: Pieces,
  x: number,
  y: number,
  z: number,
  axis: "x" | "z",
  dir: 1 | -1,
  size = 0.07,
): void {
  const k = size * 0.42;

  if (axis === "z") {
    p.box(x, y - size / 2, z + dir * 0.003, size, size, 0.006, FADED_YELLOW);
    p.box(x, y - k / 2, z + dir * 0.007, k, k, 0.004, BLACK, 0, Math.PI / 4);
  } else {
    p.box(x + dir * 0.003, y - size / 2, z, 0.006, size, size, FADED_YELLOW);
    p.box(x + dir * 0.007, y - k / 2, z, 0.004, k, k, BLACK, 0, 0, Math.PI / 4);
  }
}

/**
 * A steel ladder cable tray: two lipped side rails and rungs every 0.3 m, the
 * rungs' tops at `y`. Along x (centred on z = `at`) or along z (on x = `at`).
 */
function ladderTray(
  p: Pieces,
  along: "x" | "z",
  from: number,
  to: number,
  y: number,
  at: number,
  width = 0.3,
): void {
  const lo = Math.min(from, to);
  const len = Math.abs(to - from);
  const put = (
    u: number,
    v: number,
    bottom: number,
    su: number,
    sh: number,
    sv: number,
    color: number,
  ): void =>
    along === "x"
      ? p.box(u, bottom, v, su, sh, sv, color)
      : p.box(v, bottom, u, sv, sh, su, color);

  for (const side of [-1, 1]) {
    const v = at + (side * width) / 2;

    // The rail's web, its bottom flange and its top lip, both turned in.
    put(lo + len / 2, v, y - 0.025, len, 0.09, 0.012, TRAY);
    put(lo + len / 2, v - side * 0.012, y - 0.025, len, 0.01, 0.026, TRAY);
    put(lo + len / 2, v - side * 0.009, y + 0.055, len, 0.01, 0.02, TRAY);
  }

  const n = Math.max(1, Math.round((len - 0.1) / 0.3));

  for (let i = 0; i <= n; i++) {
    put(lo + 0.05 + ((len - 0.1) * i) / n, at, y - 0.015, 0.035, 0.015, width - 0.01, TRAY_DARK);
  }
}

/** A cut cable's end: three cores out of the sheath, two with bare copper splayed. */
function cutEnd(p: Pieces, x: number, y: number, z: number, seed: number): void {
  const r = lcg(seed);
  const cores = [0x5a2a1c, 0x1b1d21, 0x3a4458];

  cores.forEach((color, i) => {
    const a = (i / 3) * Math.PI * 2 + r();
    const len = 0.035 + r() * 0.03;
    const ex = x + Math.cos(a) * 0.012;
    const ez = z + Math.sin(a) * 0.012;

    wire3(
      p,
      [
        [x + Math.cos(a) * 0.004, y + 0.01, z + Math.sin(a) * 0.004],
        [ex, y - len, ez],
      ],
      0.008,
      color,
    );

    if (i !== 1) {
      wire3(
        p,
        [
          [ex, y - len, ez],
          [ex + Math.cos(a) * 0.01, y - len - 0.018, ez + Math.sin(a) * 0.01],
        ],
        0.004,
        COPPER,
      );
    }
  });
}

/**
 * Wear on a floor cable where it lies in the water (`curve` is its drawn
 * line, `d` its thickness): an old repair wrapped in black tape at `tape`,
 * and a split in the sheath at `split` with two copper conductors showing.
 */
function trunkDamage(
  p: Pieces,
  curve: XZ[],
  tape: XZ,
  split: XZ,
  d: number,
): void {
  /** The drawn point nearest `at`, and the cable's heading there. */
  const near = (at: XZ): [XZ, number] => {
    let best = 1;

    curve.forEach(([x, z], i) => {
      const [bx, bz] = curve[best];

      if (
        i > 0 &&
        Math.hypot(x - at[0], z - at[1]) < Math.hypot(bx - at[0], bz - at[1])
      ) {
        best = i;
      }
    });

    const [a, b] = [curve[best - 1], curve[best]];

    return [b, Math.atan2(-(b[1] - a[1]), b[0] - a[0])];
  };

  const [t, tYaw] = near(tape);

  p.cable(t[0], d / 2 + 0.004, t[1], 0.16, d + 0.012, 0x111214, tYaw);

  const [s, sYaw] = near(split);

  for (const off of [-0.008, 0.008]) {
    p.cable(
      s[0] + Math.sin(sYaw) * off,
      d + 0.002,
      s[1] + Math.cos(sYaw) * off,
      0.07,
      0.009,
      COPPER,
      sYaw,
    );
  }
}

/**
 * The power room's wiring, as one installation patched over the years:
 *   - the generator's output: a terminal box on the alternator, two heavy
 *     feeders and a control cable down its back, over the floor behind it and
 *     up a cable ladder in the north-east corner into a ladder tray along the
 *     north wall, which carries them to a gland box on the main panel. From
 *     that box smaller feeders go back up into the tray and drop to the two
 *     switchgear cabinets and the breaker panel; a thin one runs to the work
 *     lamp, and the hanging bulb's supply comes down the wall into it too;
 *   - a distribution box on the east wall, fed over the floor from the
 *     generator's south end, with a riser up the wall into a ladder tray hung
 *     from the ceiling on rods. From it, branches along the ceiling to the two
 *     junction boxes on the south wall (the west one feeds the lamps' cabinet,
 *     the east one hangs open, dead, its wires cut), a run on through the west
 *     wall to the Junk Room, a loop slipped out of the tray where its tie gave
 *     way, and an old cable cut off and left hanging over the side;
 *   - short floor cables close to the equipment: from the main panel's glands
 *     to the switchgear bases, and the Junk Room's leads through the west wall
 *     into the transformer cabinet.
 * Mostly black and charcoal rubber, a few in old muted red. Drawn only:
 * nothing here blocks a player or a shot.
 */
function furnishPowerRoomWiring(map: MapBuilder, F: number): void {
  const p = new Pieces();
  const rnd = lcg(5151);
  const jit = (n: number): number => (rnd() - 0.5) * n;

  // The room's inside faces.
  const NORTH = -23.7;
  const SOUTH = -17.3;
  const EAST = 8.2;
  const WEST = -1.0;
  const CEILING = 3.8;

  const BLACK_A = 0x1b1d21;
  const BLACK_B = 0x24272c;
  const CHAR = 0x2f3237;
  const GREY = 0x3e4147;
  const RED_A = 0x4f1e19;
  const RED_B = 0x4c1f1a;
  const PORCELAIN = 0x8f8b7e;

  // ------------------------------------------ the generator's terminal box
  // On the alternator's top (x 5.9 to 6.6, z -22.66 to -22.02, 0.57 up),
  // clear of the exhaust; its leads leave through glands in its east side.
  const tb = { x: 6.4, y: 0.57, z: -22.45 };

  p.box(tb.x, tb.y, tb.z, 0.28, 0.19, 0.3, CHARCOAL);
  p.box(tb.x, tb.y + 0.19, tb.z, 0.3, 0.02, 0.32, GUNMETAL);

  for (const [dx, dz] of [
    [-0.12, -0.13],
    [0.12, -0.13],
    [-0.12, 0.13],
    [0.12, 0.13],
  ] as const) {
    p.chunk(tb.x + dx, tb.y + 0.205, tb.z + dz, 0.022, STEEL_BARE);
  }

  hazardTag(p, tb.x - 0.14, tb.y + 0.12, tb.z, "x", -1, 0.06);

  // ------------------------------------- the riser in the north-east corner
  // A cable ladder on the north wall between the generator's back (x 6.7)
  // and the east wall, from just over the floor up to the north wall tray.
  const RX0 = 6.8;
  const RX1 = 7.05;

  for (const x of [RX0, RX1]) {
    p.box(x, 0.15, NORTH + 0.03, 0.012, 2.47, 0.06, TRAY);
  }

  for (let y = 0.3; y < 2.5; y += 0.3) {
    p.box((RX0 + RX1) / 2, y, NORTH + 0.04, RX1 - RX0, 0.03, 0.02, TRAY_DARK);
  }

  for (let y = 0.55; y < 2.4; y += 0.6) {
    p.box((RX0 + RX1) / 2, y, NORTH + 0.105, RX1 - RX0 - 0.02, 0.025, 0.01, GUNMETAL);
  }

  // ------------------------------------------------- the north wall tray
  // 2.55 m up, over the switchgear row, the main panel and the work lamp,
  // on wall brackets, from the riser to short of the west wall (its cables
  // turn out of its open end to the breaker panel).
  const TY = 2.55;
  const TZ = NORTH + 0.21;

  ladderTray(p, "x", -0.55, RX1 + 0.01, TY, TZ);

  for (const x of [-0.4, 0.45, 1.7, 2.75, 3.6, 4.7, 5.85, 6.6]) {
    // A plate on the wall, an arm under the rungs and a brace under the arm.
    p.box(x, TY - 0.3, NORTH + 0.008, 0.06, 0.3, 0.016, MAST);
    p.box(x, TY - 0.05, NORTH + 0.19, 0.04, 0.035, 0.36, MAST);
    p.box(x, TY - 0.2, NORTH + 0.12, 0.03, 0.03, 0.26, MAST, 0, 0, -0.65);
  }

  // Ties round the bundle.
  for (const x of [6.25, 5.15, 4.3, 2.2, 1.0, 0.0]) {
    p.box(x, TY, TZ, 0.014, 0.05, 0.27, BLACK);
  }

  // The gland box on the main panel's top (x 2.8 to 4, z -23.7 to -23.1, 2.16
  // up): the generator's leads come down into its top, the feeders leave by
  // its west side, the bulb's supply comes in at its east side.
  const GB = { x: 3.08, z: -23.46 };

  p.box(GB.x, 2.16, GB.z, 0.44, 0.18, 0.24, CHARCOAL);
  p.box(GB.x, 2.34, GB.z, 0.46, 0.02, 0.26, GUNMETAL);
  hazardTag(p, GB.x + 0.13, 2.3, GB.z + 0.12, "z", 1, 0.06);
  p.box(GB.x - 0.07, 2.2, GB.z + 0.121, 0.16, 0.05, 0.006, LABEL);

  // The generator's three leads: out of the terminal box, down its back to the
  // floor, along behind it to the corner, up the ladder and west in the tray.
  for (const f of [
    { d: 0.042, color: BLACK_A, gy: 0.67, gz: -22.53, fx: 6.79, rx: 6.865, lane: -23.58, px: 2.94, pz: -23.52 },
    { d: 0.042, color: RED_B, gy: 0.67, gz: -22.43, fx: 6.845, rx: 6.93, lane: -23.5, px: 3.06, pz: -23.43 },
    { d: 0.022, color: GREY, gy: 0.64, gz: -22.34, fx: 6.9, rx: 6.99, lane: -23.42, px: 3.19, pz: -23.38 },
  ]) {
    const r = f.d / 2;
    const rz = NORTH + 0.052 + r;
    const ty = TY + r + 0.003;

    cable3(
      p,
      [
        gland(p, 6.54, f.gy, f.gz, "x", 1, f.d),
        [6.64, f.gy - 0.015, f.gz],
        [f.fx - 0.01, f.gy - 0.2, f.gz - 0.02],
        [f.fx, 0.12, f.gz - 0.1],
        [f.fx, r + 0.004, f.gz - 0.3],
        [f.fx + 0.01, r + 0.004, -23.15],
        [f.rx, r + 0.03, -23.48],
        [f.rx, 0.22, rz],
        [f.rx, 2.25, rz],
        [f.rx - 0.04, 2.48, rz + 0.02],
        [f.rx - 0.2, ty, f.lane],
        [5.9, ty, f.lane + jit(0.03)],
        [4.9, ty, f.lane + jit(0.03)],
        [3.9, ty, f.lane + jit(0.02)],
        [f.px + 0.22, ty, f.lane],
        [f.px + 0.04, ty - 0.1, (f.lane + f.pz) / 2],
        [f.px, 2.45, f.pz],
        gland(p, f.px, 2.34, f.pz, "y", 1, f.d),
      ],
      f.d,
      f.color,
    );
  }

  // Feeders out of the gland box's west side, up into the tray and west.
  const westOut = (gy: number, gz: number, d: number): P3 =>
    gland(p, GB.x - 0.22, gy, gz, "x", -1, d);

  // To the relay cabinet (x 1.6 to 2.8, its top 2.01 up).
  {
    const d = 0.032;
    const ty = TY + d / 2 + 0.003;

    cable3(
      p,
      [
        westOut(2.29, -23.52, d),
        [2.76, 2.3, -23.53],
        [2.68, 2.42, -23.56],
        [2.6, ty, -23.57],
        [2.48, ty, -23.57],
        [2.36, ty - 0.08, -23.55],
        [2.3, 2.3, -23.5],
        gland(p, 2.3, 2.01, -23.5, "y", 1, d),
      ],
      d,
      BLACK_B,
    );
  }

  // To the transformer cabinet (x 0.4 to 1.6).
  {
    const d = 0.032;
    const ty = TY + d / 2 + 0.003;

    cable3(
      p,
      [
        westOut(2.29, -23.41, d),
        [2.76, 2.31, -23.42],
        [2.66, 2.44, -23.46],
        [2.56, ty, -23.5],
        [2.0, ty, -23.5 + jit(0.03)],
        [1.4, ty, -23.49],
        [1.24, ty - 0.08, -23.47],
        [1.16, 2.3, -23.45],
        gland(p, 1.15, 2.01, -23.45, "y", 1, d),
      ],
      d,
      RED_A,
    );
  }

  // Two to the breaker panel on the west wall (x -1.0 to -0.86, z -23.0 to
  // -22.2, its top 2.3 up): out of the tray's end and along the wall to it.
  for (const [gz, lane, d, color, pz] of [
    [-23.52, -23.43, 0.03, CHAR, -22.88],
    [-23.41, -23.37, 0.026, BLACK_A, -22.74],
  ] as const) {
    const ty = TY + d / 2 + 0.003;

    cable3(
      p,
      [
        westOut(2.21, gz, d),
        [2.74, 2.24, gz + 0.01],
        [2.62, 2.42, (gz + lane) / 2],
        [2.5, ty, lane],
        [1.4, ty, lane + jit(0.03)],
        [0.2, ty, lane + jit(0.03)],
        [-0.45, ty, lane],
        [-0.62, ty - 0.02, lane + 0.03],
        [-0.8, 2.53, -23.3],
        [-0.93, 2.5, -23.05],
        [-0.945, 2.47, pz - 0.12],
        [-0.94, 2.4, pz],
        gland(p, -0.94, 2.3, pz, "y", 1, d),
      ],
      d,
      color,
    );
  }

  // The Junk Room's supply, from the breaker panel: two cables out of the
  // bush where the Junk Room's conduit comes through the wall (x -1.0 to
  // -0.95, z -23.68 to -23.58, 2.58 to 2.84 up), along the wall over the two
  // above and down into the panel's top.
  for (const [y, d, color, pz] of [
    [2.68, 0.03, RED_A, -22.56],
    [2.76, 0.026, BLACK_B, -22.44],
  ] as const) {
    const wx = WEST + 0.03 + d / 2;

    cable3(
      p,
      [
        gland(p, WEST + 0.05, y, -23.6, "x", 1, d),
        [-0.9, y - 0.02, -23.56],
        [wx + 0.01, y - 0.05, -23.4],
        [wx, y - 0.08, -23.0],
        [wx, y - 0.1, pz - 0.15],
        [wx + 0.005, 2.45, pz],
        gland(p, -0.94, 2.3, pz, "y", 1, d),
      ],
      d,
      color,
    );
  }

  // A clip holding the four to the west wall.
  p.box(WEST + 0.01, 2.44, -23.05, 0.02, 0.3, 0.12, GUNMETAL);
  p.box(-0.915, 2.485, -23.05, 0.012, 0.03, 0.12, GUNMETAL);
  p.box(-0.93, 2.585, -23.05, 0.012, 0.11, 0.12, GUNMETAL);

  // The work lamp's supply (its housing x 5.1 to 5.3, 2.0 to 2.24 up): up
  // from the panel's top into the tray, east, and down into the housing.
  {
    const d = 0.018;
    const ty = TY + d / 2 + 0.003;

    cable3(
      p,
      [
        gland(p, 3.92, 2.16, -23.5, "y", 1, d),
        [3.92, 2.35, -23.48],
        [3.93, 2.5, -23.4],
        [4.02, ty, -23.37],
        [4.6, ty, -23.37],
        [5.3, ty, -23.38],
        [5.42, ty - 0.06, -23.42],
        [5.42, 2.35, -23.5],
        [5.38, 2.16, -23.53],
        gland(p, 5.3, 2.12, -23.53, "x", 1, d),
      ],
      d,
      BLACK_A,
    );
  }

  // The hanging bulb's supply: from the edge of the wooden slab's opening
  // along the ceiling to the north wall, down it behind the tray, into the
  // gland box's east side.
  {
    const d = 0.026;

    cable3(
      p,
      [
        [3.24, 3.775, -21.6],
        [3.24, 3.775, -23.35],
        [3.28, 3.74, -23.6],
        [3.36, 3.5, -23.66],
        [3.36, 2.45, -23.66],
        [3.37, 2.28, -23.6],
        [3.35, 2.25, -23.55],
        gland(p, GB.x + 0.22, 2.25, -23.53, "x", 1, d),
      ],
      d,
      BLACK_B,
    );

    for (const z of [-22.3, -23.1]) {
      p.box(3.24, 3.745, z, 0.05, 0.055, 0.04, MAST_WORN);
    }

    for (const y of [3.0, 2.7]) {
      p.box(3.36, y, NORTH + 0.03, 0.05, 0.03, 0.04, MAST_WORN);
    }
  }

  // --------------------------------------------- the ceiling tray
  // Hung from the ceiling on rods, east to west across the room clear of the
  // wooden slab's opening (z -21.675 to -19.325), from the east wall's riser
  // into a sleeve through the west wall.
  const CY = 3.3;
  const CZ = -22.3;

  ladderTray(p, "x", WEST + 0.03, EAST - 0.1, CY, CZ);

  for (const x of [-0.55, 0.95, 2.35, 3.95, 5.25, 6.75, 7.85]) {
    // A trapeze hanger: a channel under the rungs on two threaded rods.
    p.box(x, CY - 0.055, CZ, 0.04, 0.04, 0.42, MAST);

    for (const side of [-1, 1]) {
      p.post(x, CY - 0.05, CZ + side * 0.19, CEILING - CY + 0.05, 0.012, STEEL_BARE);
      p.box(x, CEILING - 0.012, CZ + side * 0.19, 0.06, 0.012, 0.06, MAST);
    }
  }

  p.box(WEST + 0.03, CY - 0.06, CZ, 0.06, 0.2, 0.38, GUNMETAL);

  for (const x of [7.4, 6.2, 4.95, 2.15, 1.3, -0.2]) {
    p.box(x, CY, CZ, 0.014, 0.045, 0.27, BLACK);
  }

  // ------------------------------------------------- the east wall
  // The distribution box, its lid toward the room, and the cable ladder up
  // the wall from its top to the ceiling tray.
  const EB = { x: EAST - 0.07, y: 1.15, z: CZ };

  p.box(EB.x, EB.y, EB.z, 0.14, 0.45, 0.4, CHARCOAL);
  p.box(EB.x - 0.075, EB.y + 0.03, EB.z, 0.015, 0.39, 0.34, GUNMETAL);

  for (const dz of [-0.15, 0.15]) {
    for (const dy of [0.06, 0.39]) {
      p.chunk(EB.x - 0.085, EB.y + dy, EB.z + dz, 0.022, STEEL_BARE);
    }
  }

  p.box(EB.x - 0.085, EB.y + 0.19, EB.z + 0.15, 0.02, 0.07, 0.03, STEEL_BARE);
  hazardTag(p, EB.x - 0.083, EB.y + 0.34, EB.z - 0.06, "x", -1, 0.07);
  p.box(EB.x - 0.085, EB.y + 0.1, EB.z - 0.04, 0.006, 0.05, 0.18, LABEL);

  for (const z of [CZ - 0.12, CZ + 0.12]) {
    p.box(EAST - 0.03, EB.y + 0.47, z, 0.06, CY + 0.06 - EB.y - 0.47, 0.012, TRAY);
  }

  for (let y = EB.y + 0.65; y < CY - 0.1; y += 0.3) {
    p.box(EAST - 0.04, y, CZ, 0.02, 0.03, 0.24, TRAY_DARK);
  }

  for (const y of [EB.y + 0.85, EB.y + 1.45]) {
    p.box(EAST - 0.105, y, CZ, 0.01, 0.025, 0.22, GUNMETAL);
  }

  // The four cables up the riser and along the ceiling tray.
  const up = (z: number, d: number, lane: number): P3[] => {
    const x = EAST - 0.05 - d / 2;
    const ty = CY + d / 2 + 0.003;

    return [
      gland(p, x, EB.y + 0.45, z, "y", 1, d),
      [x, EB.y + 0.7, z],
      [x, CY - 0.2, z],
      [x - 0.03, CY - 0.03, z],
      [EAST - 0.25, ty, lane],
      [7.0, ty, lane + jit(0.03)],
      [6.0, ty, lane + jit(0.03)],
    ];
  };

  // The main one, on to the Junk Room; a tie has given way, and it has
  // slipped over the tray's side and hangs in a loop near the slab.
  {
    const d = 0.034;
    const lane = -22.385;
    const ty = CY + d / 2 + 0.003;
    const lifted = ty + 0.06;

    cable3(
      p,
      [
        ...up(-22.385, d, lane),
        [4.6, ty, lane + jit(0.02)],
        [4.0, ty, lane],
        [3.88, lifted, -22.3],
        [3.78, CY + 0.092, -22.14],
      ],
      d,
      BLACK_A,
    );
    droop(p, [3.78, CY + 0.092, -22.14], [2.78, CY + 0.092, -22.14], 0.5, d, BLACK_A);
    cable3(
      p,
      [
        [2.78, CY + 0.092, -22.14],
        [2.68, lifted, -22.3],
        [2.56, ty, lane],
        [1.6, ty, lane + jit(0.02)],
        [0.4, ty, lane + jit(0.02)],
        [-0.6, ty, lane],
        [WEST + 0.02, ty, lane],
      ],
      d,
      BLACK_A,
    );
  }

  // A branch off the tray along the ceiling to a south wall junction box:
  // out over the tray's south side, up to the ceiling, along it (clipped) to
  // the bend box on the top of the box's conduit.
  const branch = (from: P3[], x: number, d: number, color: number, lane: number): void => {
    const ty = CY + d / 2 + 0.003;
    const y = CEILING - 0.07;

    cable3(
      p,
      [
        ...from,
        [x + 0.5, ty, lane],
        [x + 0.38, ty + 0.05, -22.22],
        [x + 0.3, CY + 0.1, -22.12],
        [x + 0.2, 3.6, -21.98],
        [x + 0.08, y - 0.005, -21.75],
        [x + 0.03, y, -21.3],
        [x + 0.01, y, -19.6],
        [x, y, -17.75],
        [x, y - 0.005, SOUTH - 0.2],
        gland(p, x, y - 0.005, SOUTH - 0.136, "z", -1, d),
      ],
      d,
      color,
    );

    // Clips from the ceiling round it.
    for (let z = -21.2; z < SOUTH - 0.4; z += 0.85) {
      const cx = x + (z < -21 ? 0.03 : 0.01);

      p.box(cx - d / 2 - 0.008, y - d / 2 - 0.008, z, 0.008, CEILING - y + d / 2 + 0.008, 0.022, GUNMETAL);
      p.box(cx + d / 2 + 0.008, y - d / 2 - 0.008, z, 0.008, CEILING - y + d / 2 + 0.008, 0.022, GUNMETAL);
      p.box(cx, y - d / 2 - 0.008, z, d + 0.024, 0.008, 0.022, GUNMETAL);
    }
  };

  branch([...up(-22.33, 0.03, -22.32), [3.0, CY + 0.018, -22.32], [1.4, CY + 0.018, -22.31]], 0.22, 0.03, RED_B, -22.32);
  branch(up(-22.28, 0.024, -22.255), 5.12, 0.024, CHAR, -22.255);

  // An old cable, cut off and abandoned: over the tray's side and hanging,
  // its end bare.
  {
    const d = 0.028;
    const ty = CY + d / 2 + 0.003;

    cable3(
      p,
      [
        ...up(-22.23, d, -22.2),
        [4.9, ty, -22.2],
        [4.47, ty + 0.04, -22.18],
        [4.37, CY + 0.085, -22.13],
        [4.3, CY, -22.09],
        [4.27, 3.05, -22.07],
        [4.26, 2.75, -22.06],
        [4.27, 2.52, -22.06],
      ],
      d,
      BLACK_B,
    );
    cutEnd(p, 4.27, 2.52, -22.06, 77);
  }

  // The east box's feeds: down the wall from its bottom, over the floor in a
  // loose group to the generator's south end (z -22.0), into glands on it.
  [
    { gz: -22.42, d: 0.032, color: BLACK_A, gx: 6.45, lane: -21.86 },
    { gz: -22.3, d: 0.03, color: RED_A, gx: 6.25, lane: -21.8 },
    { gz: -22.18, d: 0.026, color: CHAR, gx: 6.05, lane: -21.74 },
  ].forEach((e) => {
    const r = e.d / 2;
    const wx = EAST - 0.012 - r;

    cable3(
      p,
      [
        gland(p, EB.x - 0.01, EB.y, e.gz, "y", -1, e.d),
        [EB.x - 0.012, EB.y - 0.15, e.gz],
        [wx, 0.7, e.gz + 0.01],
        [wx, 0.16, e.gz + 0.03],
        [EAST - 0.14, r + 0.004, e.gz + 0.2],
        [7.6, r + 0.004, e.lane - 0.05 + jit(0.04)],
        [7.0, r + 0.004, e.lane + jit(0.04)],
        [e.gx + 0.18, r + 0.004, e.lane],
        [e.gx + 0.02, r + 0.004, e.lane - 0.04],
        [e.gx, 0.07, -21.92],
        gland(p, e.gx, 0.14, -22.01, "z", 1, e.d),
      ],
      e.d,
      e.color,
    );
  });

  for (const y of [0.75, 0.35]) {
    p.box(EAST - 0.05, y, -22.3, 0.012, 0.025, 0.34, GUNMETAL);
  }

  warningSign(p, EAST, 1.5, -20.8, "x", -1);
  warningSign(p, 7.55, 1.55, NORTH, "z", 1);

  // ------------------------------------------------- the south wall
  // A steel conduit up the wall from a box's top to a bend box at the
  // ceiling, saddled to the wall, with a coupling.
  const conduit = (x: number, from: number): void => {
    p.post(x, from, SOUTH - 0.025, 3.64 - from, 0.034, MAST_WORN);

    for (let y = from + 0.35; y < 3.5; y += 0.6) {
      p.box(x, y, SOUTH - 0.022, 0.08, 0.024, 0.044, GUNMETAL);
    }

    p.post(x, from + 0.95, SOUTH - 0.025, 0.05, 0.042, MAST);
    p.box(x, 3.64, SOUTH - 0.065, 0.12, 0.14, 0.13, CHARCOAL);
    p.box(x, 3.65, SOUTH - 0.132, 0.1, 0.12, 0.008, GUNMETAL);
  };

  // West of the door: the lamps' supply. Two cables from its bottom go down
  // the wall and over the floor into the lamps' cabinet (PowerFeeds: 0.8 to
  // 1.7 along x, its face toward the door at z -18.85, half a metre high).
  const SW = { x: 0.3, y: 1.55, z: SOUTH - 0.06 };

  p.box(SW.x, SW.y, SW.z, 0.34, 0.3, 0.12, CHARCOAL);
  p.box(SW.x, SW.y + 0.03, SW.z - 0.065, 0.3, 0.24, 0.012, GUNMETAL);

  for (const dx of [-0.13, 0.13]) {
    p.chunk(SW.x + dx, SW.y + 0.26, SW.z - 0.07, 0.02, STEEL_BARE);
    p.chunk(SW.x + dx, SW.y + 0.04, SW.z - 0.07, 0.02, STEEL_BARE);
  }

  hazardTag(p, SW.x + 0.07, SW.y + 0.2, SW.z - 0.071, "z", -1, 0.06);
  conduit(0.22, SW.y + 0.3);

  [
    [0.24, 0.026, BLACK_B, 0.92],
    [0.36, 0.022, CHAR, 1.02],
  ].forEach(([x, d, color, cx], k) => {
    const r = d / 2;
    const wz = SOUTH - 0.012 - r;

    cable3(
      p,
      [
        gland(p, x, SW.y, SW.z, "y", -1, d),
        [x, SW.y - 0.15, SW.z + 0.02],
        [x + 0.01, 1.0, wz],
        [x + 0.02, 0.18, wz],
        [x + 0.06, r + 0.004, SOUTH - 0.13],
        [x + 0.2 + k * 0.04, r + 0.004, -17.75],
        [cx - 0.12 + jit(0.06), r + 0.004, -18.25],
        [cx, r + 0.004, -18.56],
        [cx, 0.07, -18.74],
        gland(p, cx, 0.22, -18.85, "z", 1, d),
      ],
      d,
      color,
    );
  });

  p.box(0.3, 0.6, SOUTH - 0.045, 0.24, 0.025, 0.012, GUNMETAL);

  // East of the door: an old box, dead, its lid hanging open on one hinge:
  // the terminal strip, two fuse holders and cut wire tails show.
  const SE = { x: 5.2, y: 1.6, z: SOUTH - 0.05 };

  p.box(SE.x, SE.y, SE.z, 0.34, 0.3, 0.1, CHARCOAL);
  p.box(SE.x, SE.y + 0.03, SE.z - 0.051, 0.28, 0.24, 0.004, 0x1f2328);
  p.box(SE.x, SE.y + 0.17, SE.z - 0.06, 0.25, 0.04, 0.02, PORCELAIN);

  for (let i = 0; i < 5; i++) {
    p.chunk(SE.x - 0.1 + i * 0.05, SE.y + 0.2, SE.z - 0.07, 0.016, STEEL_BARE);
  }

  for (const dx of [-0.08, 0.0]) {
    p.box(SE.x + dx, SE.y + 0.05, SE.z - 0.065, 0.05, 0.08, 0.03, BLACK);
  }

  p.box(SE.x - 0.19, SE.y - 0.01, SE.z - 0.17, 0.012, 0.26, 0.28, GUNMETAL, 0.35, 0.06);
  conduit(5.12, SE.y + 0.3);

  for (const [dx, color, len, bare] of [
    [-0.09, RED_B, 0.2, true],
    [-0.03, BLACK_A, 0.13, false],
    [0.05, 0x3a4458, 0.25, true],
  ] as const) {
    const x0 = SE.x + dx;
    const end: P3 = [x0 + 0.02, SE.y + 0.18 - len, SE.z - 0.11];

    cable3(
      p,
      [
        [x0, SE.y + 0.18, SE.z - 0.075],
        [x0 - 0.01, SE.y + 0.12, SE.z - 0.1],
        [x0 + 0.01, SE.y + 0.18 - len * 0.7, SE.z - 0.115],
        end,
      ],
      0.012,
      color,
      0.04,
    );

    if (bare) {
      wire3(p, [end, [end[0] + 0.006, end[1] - 0.02, end[2] - 0.004]], 0.005, COPPER);
    }
  }

  warningSign(p, 5.7, 1.5, SOUTH, "z", -1);

  // ------------------------- the Junk Room's leads, through the west wall
  // Out of a plate on the wall, down it and over the floor into glands on the
  // transformer cabinet's plinth (its front at z -23.0, 0.25 high).
  p.box(WEST + 0.025, 0.7, -22.2, 0.05, 0.4, 0.45, GUNMETAL);

  for (const dz of [-0.18, 0.18]) {
    for (const dy of [0.05, 0.35]) {
      p.chunk(WEST + 0.055, 0.7 + dy, -22.2 + dz, 0.02, STEEL_BARE);
    }
  }

  [
    [-22.34, BLACK_B, 0.028, 0.5, 0.84],
    [-22.22, RED_A, 0.026, 0.62, 0.92],
    [-22.1, CHAR, 0.024, 0.74, 0.84],
  ].forEach(([z, color, d, ix, gy]) => {
    const r = d / 2;

    cable3(
      p,
      [
        gland(p, WEST + 0.05, gy, z, "x", 1, d),
        [WEST + 0.12, gy - 0.03, z],
        [WEST + 0.16, 0.4, z + 0.02],
        [WEST + 0.22, r + 0.004, z - 0.1],
        [-0.2 + jit(0.08), r + 0.004, -22.62 + jit(0.06)],
        [ix - 0.12, r + 0.004, -22.78],
        [ix, r + 0.004, -22.8],
        [ix, 0.06, -22.92],
        gland(p, ix, 0.12, -23.0, "z", 1, d),
      ],
      d,
      color,
    );
  });

  // ----------------------------- the main panel's glands to the switchgear
  // From two of the three glands on the panel's gland plate (x 3.2 and 3.4,
  // their ends at z -22.97, 0.135 up), along the foot of the row into glands
  // on each cabinet's plinth: black to the relay cabinet, red to the
  // transformer with a loop of spare on the floor.
  for (const [gx, ix, path, tone] of [
    [3.4, 1.12, [[3.1, -22.66], [2.5, -22.66], [1.8, -22.7], [1.3, -22.74]], 3],
    [3.2, 2.26, [[2.8, -22.86], [2.42, -22.84]], 10],
  ] as const) {
    const d = 0.032;
    const r = d / 2;
    const color = cableColor(tone);
    const start: XZ = [gx - 0.02, -22.8];
    const end: XZ = [ix, -22.8];

    cable3(p, [[gx, 0.135, -22.97], [gx, 0.1, -22.9], [start[0], r + 0.004, start[1]]], d, color, 0.04);
    run(p, [start, ...path, end], d, 0, tone);
    cable3(
      p,
      [
        [end[0], r + 0.004, end[1]],
        [ix, 0.06, -22.92],
        gland(p, ix, 0.12, -23.0, "z", 1, d),
      ],
      d,
      color,
      0.04,
    );
  }

  coil(p, 1.8, -22.7, Math.PI / 2, 0.17, 0.032, 3);

  map.createFitting("fittings-power-room-wiring", F, p.elements, []);
}

/**
 * The two switchgear cabinets, opened up: an open transformer cabinet and a
 * relay and switch cabinet, each 1.2 x 0.7 m against the north wall, the front
 * open (one door leaf swung wide, the other gone), so the inside shows:
 *   - the transformer: a laminated steel core, two copper-brown coils with
 *     bands, ceramic insulators on top joined by a bus bar, red leads, a tap
 *     changer and a terminal block;
 *   - the relay cabinet: a green circuit board with traces, chips and
 *     capacitors, a bank of knife switches (one open), a row of fuses, a
 *     contactor and a wire bundle to a terminal strip.
 * A plinth keeps the floor cables' plugs where they were. Each has one hidden
 * collision box over its whole footprint, as before.
 */
function furnishOpenSwitchgear(map: MapBuilder, F: number): void {
  const COPPER = 0x6a4a2c;
  const CERAMIC = 0xb9b4a4;
  const BOARD = 0x2f3b34;
  const TRACE = 0x4a6a58;
  const CORE = 0x3b4046;
  const PANEL = 0x4a5058;
  const BLUE = 0x3a4a68;
  const WIRE_BLACK = 0x1b1d21;
  const zc = -23.35;

  const shell = (q: Pieces, cx: number): void => {
    q.box(cx, 0, zc, 1.2, 0.25, 0.7, CABINET);
    q.box(cx - 0.58, 0.25, zc, 0.04, 1.75, 0.7, CABINET);
    q.box(cx + 0.58, 0.25, zc, 0.04, 1.75, 0.7, CABINET);
    q.box(cx, 1.94, zc, 1.2, 0.07, 0.7, GUNMETAL);
    q.box(cx, 0.25, -23.68, 1.12, 1.69, 0.04, GRIME);
    q.box(cx, 0.35, -23.64, 1.0, 1.5, 0.025, PANEL);

    for (const x of [-0.46, 0.46]) {
      for (const y of [0.4, 1.78]) {
        q.chunk(cx + x, y, -23.62, 0.035, STEEL_BARE);
      }
    }
  };

  // One door leaf swung wide on `side`, its inside pale with a placard; the
  // other leaf is gone, leaving bare hinge pins.
  const leaf = (q: Pieces, cx: number, side: number): void => {
    const x = cx + side * 0.62;

    q.box(x, 0.25, -22.7, 0.03, 1.75, 0.6, CABINET);
    q.box(x - side * 0.02, 0.45, -22.7, 0.012, 1.3, 0.5, PANEL);
    q.box(x - side * 0.03, 1.5, -22.7, 0.01, 0.2, 0.28, FADED_YELLOW);
    q.box(
      x - side * 0.035,
      1.5,
      -22.7,
      0.008,
      0.1,
      0.1,
      BLACK,
      0,
      0,
      Math.PI / 4,
    );

    for (const y of [0.5, 1.1, 1.7]) {
      q.box(cx + side * 0.58, y, -23.0, 0.06, 0.12, 0.05, STEEL_BARE);
      q.post(cx - side * 0.58, y, -23.0, 0.12, 0.025, STEEL_BARE);
    }
  };

  // ------------------------------------------------ the open transformer
  {
    const q = new Pieces();
    const cx = 1.0;

    shell(q, cx);
    leaf(q, cx, -1);

    // Core: a laminated stack with a lighter edge on each plate.
    q.box(cx, 0.5, -23.5, 0.7, 0.85, 0.2, CORE);

    for (let i = 0; i < 8; i++) {
      q.box(cx, 0.58 + i * 0.1, -23.395, 0.68, 0.012, 0.006, 0x6a727c);
    }

    // Two coils on the legs, with bands and a rim of insulation.
    for (const dx of [-0.24, 0.24]) {
      q.post(cx + dx, 0.62, -23.38, 0.58, 0.27, COPPER);

      for (const y of [0.66, 0.94, 1.12]) {
        q.post(cx + dx, y, -23.38, 0.04, 0.29, BLACK);
      }

      q.post(cx + dx, 1.2, -23.38, 0.03, 0.2, GUNMETAL);
    }

    // Three ceramic insulators on top, joined by a bus bar; red leads up from
    // the coils to the outer two.
    for (const dx of [-0.26, 0, 0.26]) {
      q.post(cx + dx, 1.4, -23.5, 0.2, 0.06, CERAMIC);
      q.post(cx + dx, 1.5, -23.5, 0.02, 0.1, CERAMIC);
      q.post(cx + dx, 1.6, -23.5, 0.02, 0.1, CERAMIC);
      q.chunk(cx + dx, 1.62, -23.5, 0.05, STEEL_BARE);
    }

    q.bar(cx, 1.66, -23.5, 0.62, 0.035, STEEL_BARE);
    q.cableUp(cx - 0.24, 1.22, -23.45, 0.44, 0.04, CABLES[0]);
    q.cableUp(cx + 0.24, 1.22, -23.45, 0.44, 0.04, CABLES[2]);

    // A tap changer: three dials with pointers, and a nameplate.
    for (const [i, y] of [0.7, 1.0, 1.3].entries()) {
      q.post(cx - 0.46, y, -23.6, 0.05, 0.12, BLACK);
      q.box(
        cx - 0.46,
        y + 0.04,
        -23.55,
        0.01,
        0.09,
        0.012,
        STEEL_BARE,
        0,
        0,
        0.6 * i - 0.5,
      );
    }

    q.box(cx + 0.38, 1.35, -23.6, 0.2, 0.08, 0.012, LABEL);

    // A terminal block along the bottom with its screws, and wires down.
    q.box(cx, 0.32, -23.58, 0.9, 0.08, 0.08, CHARCOAL);

    for (let i = 0; i < 7; i++) {
      q.chunk(cx - 0.4 + i * 0.133, 0.4, -23.53, 0.025, STEEL_BARE);
    }

    q.cableUp(cx - 0.3, 0.2, -23.55, 0.15, 0.035, CABLES[3]);
    q.cableUp(cx, 0.2, -23.55, 0.15, 0.035, WIRE_BLACK);
    q.cableUp(cx + 0.3, 0.2, -23.55, 0.15, 0.035, CABLES[0]);

    map.createFitting("fittings-open-transformer", F, q.elements, [
      { minX: 0.4, maxX: 1.6, minZ: -23.7, maxZ: -23.0, top: 2.0 },
    ]);
  }

  // ------------------------------------------- the relay and switch cabinet
  {
    const q = new Pieces();
    const cx = 2.2;

    shell(q, cx);
    leaf(q, cx, 1);

    // The circuit board: green, with traces, chips, capacitors and a header.
    q.box(cx - 0.22, 0.95, -23.61, 0.5, 0.46, 0.015, BOARD);

    for (let i = 0; i < 5; i++) {
      q.box(cx - 0.22, 1.0 + i * 0.075, -23.6, 0.44, 0.008, 0.004, TRACE);
    }

    for (const [dx, dy] of [
      [-0.35, 1.15],
      [-0.2, 1.15],
      [-0.28, 0.98],
      [-0.1, 1.05],
    ] as const) {
      q.box(cx + dx, dy, -23.6, 0.09, 0.05, 0.02, BLACK);
    }

    for (const dx of [-0.38, -0.3, -0.12]) {
      q.post(cx + dx, 0.75, -23.6, 0.06, 0.035, BLUE);
    }

    for (let i = 0; i < 6; i++) {
      q.box(cx - 0.4 + i * 0.03, 1.2, -23.6, 0.012, 0.04, 0.02, STEEL_BARE);
    }

    // A bank of three knife switches on ceramic bases, one of them open.
    for (const [i, dx] of [0.18, 0.3, 0.42].entries()) {
      q.box(cx + dx, 0.75, -23.6, 0.09, 0.62, 0.03, CERAMIC);
      q.chunk(cx + dx, 0.78, -23.57, 0.04, STEEL_BARE);
      q.chunk(cx + dx, 1.32, -23.57, 0.04, STEEL_BARE);
      q.box(
        cx + dx,
        0.8,
        -23.56,
        0.025,
        0.5,
        0.02,
        STEEL_BARE,
        0,
        i === 1 ? 0.35 : 0,
      );
      q.box(cx + dx, 1.28, -23.54, 0.05, 0.1, 0.05, BLACK);
    }

    // A row of fuses in clips, a contactor, and its pale label.
    for (let i = 0; i < 4; i++) {
      q.box(cx - 0.4 + i * 0.12, 0.5, -23.58, 0.08, 0.06, 0.05, CHARCOAL);
      q.post(cx - 0.4 + i * 0.12, 0.54, -23.58, 0.12, 0.04, CERAMIC);
    }

    q.box(cx + 0.28, 1.45, -23.57, 0.26, 0.26, 0.12, GUNMETAL);
    q.box(cx + 0.28, 1.5, -23.5, 0.14, 0.08, 0.006, LABEL);
    q.chunk(cx + 0.2, 1.6, -23.5, 0.035, 0x4c7a50);
    q.chunk(cx + 0.36, 1.6, -23.5, 0.035, 0x86322a);

    // A terminal strip, and a bundle of three wires up the left side, over
    // to the board and back.
    q.box(cx - 0.2, 0.3, -23.58, 0.7, 0.07, 0.07, CHARCOAL);

    for (let i = 0; i < 6; i++) {
      q.chunk(cx - 0.45 + i * 0.1, 0.37, -23.53, 0.022, STEEL_BARE);
    }

    for (const [dx, color] of [
      [-0.5, CABLES[0]],
      [-0.47, WIRE_BLACK],
      [-0.44, BLUE],
    ] as const) {
      q.cableUp(cx + dx, 0.34, -23.56, 1.4, 0.03, color);
    }

    q.cable(cx - 0.1, 1.74, -23.56, 0.78, 0.03, WIRE_BLACK);
    q.cable(cx - 0.1, 1.7, -23.57, 0.78, 0.03, CABLES[0]);
    q.cableUp(cx + 0.28, 1.58, -23.56, 0.14, 0.03, WIRE_BLACK);

    // Wires below, bundled into the plinth.
    q.cableUp(cx - 0.1, 0.2, -23.55, 0.15, 0.035, CABLES[2]);
    q.cableUp(cx + 0.1, 0.2, -23.55, 0.15, 0.035, WIRE_BLACK);

    map.createFitting("fittings-open-switchgear", F, q.elements, [
      { minX: 1.6, maxX: 2.8, minZ: -23.7, maxZ: -23.0, top: 2.0 },
    ]);
  }
}

/**
 * The two spawn areas' lamp posts: the same mast and head as the walkway
 * floodlights, standing on the ground floor against the wall beside each
 * area's poster, aimed at the poster and the floor below it. Each has its own
 * cable from its junction box along the floor to a sleeve box on the wall
 * face at 3.6 m (the line carries on inside the wall), and on the first floor
 * above a matching box with a cable on to the nearest walkway support's
 * junction box, so it reads as a tap off the same wiring.
 */
export function furnishSpawnLamps(map: MapBuilder): void {
  const F = 4;
  const nw: Support = {
    id: "lamp-spawn-nw",
    x: -21.0,
    z: -20.8,
    nx: -1,
    nz: 0,
    // A caged work lamp on a bracket at the end of a conduit, bolted to the
    // wall (not a mast standing out from it), with its flex from the conduit.
    height: 4.3,
    kind: "single",
    tilt: 0.5,
    cage: true,
    platform: 0,
    style: "wall",
    power: 85,
    aim: [-26.0, 0.8, -17.2],
    // The room's principal light: warm amber, not the cold white of the masts.
    color: 0xffc27a,
  };
  for (const [lamp, wallX, boxZ, target] of [
    [nw, -21.0, -21.8, foot(SUPPORTS[0])],
  ] as const) {
    // (The lamp itself is the wall halogen `halogen-wall-spawn` (see
    // NightLights), a proper bracketed head on the wall; this is its feed.)

    // The ground part: from the foot box along the floor to below the sleeve
    // box, then up the wall's face in a clamped conduit.
    const p = new Pieces();
    const out = lamp.nx; // the room is on this side of the wall
    const [fx, fz] = foot(lamp);
    const bx = wallX + out * 0.1;

    junction(p, fx, fz);

    run(
      p,
      [
        [fx, fz],
        [fx + out * 0.1, (fz + boxZ) / 2 + 0.15],
        [bx + out * 0.05, boxZ + 0.1],
        [bx, boxZ],
      ],
      0.042,
      0,
      1,
    );
    p.post(bx, 0.04, boxZ, 3.5, 0.07, MAST);

    for (const y of [0.8, 1.8, 2.8]) {
      p.box(bx, y, boxZ, 0.1, 0.06, 0.12, MAST_WORN);
    }

    // The sleeve box on the face, where the line goes into the wall.
    p.box(bx, 3.5, boxZ, 0.16, 0.3, 0.26, CHARCOAL);
    p.box(bx, 3.8, boxZ, 0.18, 0.025, 0.28, GUNMETAL);
    p.chunk(bx + out * 0.08, 3.62, boxZ - 0.08, 0.035, STEEL_BARE);
    p.chunk(bx + out * 0.08, 3.62, boxZ + 0.08, 0.035, STEEL_BARE);
    // From the sleeve box along the wall's face to the lamp's bracket (1 m on
    // along the wall), and up its last 30 cm into the plate.
    run(
      p,
      [
        [bx, boxZ],
        [bx, -20.85],
      ],
      0.04,
      3.62,
      1,
    );
    p.box(bx, 3.5, -20.8, 0.1, 0.5, 0.1, CHARCOAL);
    p.cableUp(bx, 3.64, -20.8, 0.3, 0.04, SITE_CABLES[0]);
    map.createFitting(`${lamp.id}-feed`, 0, p.elements, []);

    // The first-floor part: a matching box on the floor above the same spot,
    // and a cable on to the walkway support's junction box.
    const q = new Pieces();
    const ax = wallX - out * 0.6;

    junction(q, ax, boxZ, true);
    // Straight along the wall's foot to the work light's (or the mast's) box.
    const tap: XZ[] =
      lamp.id === "lamp-spawn-nw"
        ? [
            [ax - out * 0.1, boxZ],
            [-20.78, boxZ + 0.5],
            [-20.78, -16.4],
            [-20.2, -15.84],
            [-16.5, -15.84],
            [target[0], target[1]],
          ]
        : [
            [ax - out * 0.1, boxZ],
            [21.3, -22.4],
            [20.7, -23.82],
            [14.3, -23.82],
            [target[0], target[1]],
          ];

    // Clipped from its second point on (the first piece leaves the box).
    const tapCurve = run(q, tap, 0.042, 0, 10);
    const fromSecond = upTo(tapCurve, tap[1]).length - 1;

    clips(q, tapCurve.slice(fromSecond), 0.9, 0.042);
    map.createFitting(`${lamp.id}-tap`, F, q.elements, []);
  }
}

/**
 * The service area on the east deck, where the machinery of a working site
 * would be kept together: a petrol generator against the Server room's wall,
 * a temporary distribution board beside it, a cable reel, two fuel drums on a
 * drip tray, jerrycans and an extinguisher. The mains lead runs from the
 * generator to the board along the wall's foot; a short lead goes on to the
 * work lamp above. (It replaces the grey box that stood here.)
 */
export function furnishDeckService(map: MapBuilder, floorY: number): void {
  const F = floorY;
  const gen = buildGenerator(map, {
    id: "generator-east-deck",
    baseY: F,
    facing: "z",
    back: -4.7,
    from: 22.75,
    length: 1.8,
    depth: 0.9,
  });
  const p = new Pieces();
  const boardX = 26.4;
  const sock = gen.sockets[0];

  // The board, back to the wall, and the mains lead to it (red, the heavy supply).
  // The mains (west) and the reel's lead (east) each rise into its underside.
  distributionBoard(p, boardX, -4.84, [
    [-0.22, 0.065, cableColor(0)],
    [0.22, 0.036, cableColor(13)],
  ]);

  const mains: XZ[] = [
    [sock.x, sock.z + 0.22],
    [sock.x + 0.35, -3.48],
    [25.4, -3.5],
    [26.0, -3.9],
    [boardX - 0.22, -4.62],
    [boardX - 0.22, -4.8],
  ];

  run(p, mains, 0.065, 0, 0);
  plug(p, sock, [0, 1], 0.065, 0);

  // A reel with its lead taken to the board, beside it.
  reel(p, 27.5, -4.15, 0.3, 13);
  run(
    p,
    [
      [27.3, -4.25],
      [27.0, -4.5],
      [boardX + 0.22, -4.62],
      [boardX + 0.22, -4.8],
    ],
    0.036,
    0,
    13,
  );
  // Jerrycans and a drip tray by the generator's east end, an extinguisher on the wall.
  jerrycan(p, 25.15, -3.4, 0.2);
  jerrycan(p, 25.45, -3.45, -0.1);
  p.box(25.3, 0, -3.42, 0.7, 0.02, 0.28, GUNMETAL);
  extinguisher(p, 24.3, 0.9, -5.0, "z", 1);
  warningSign(p, 23.3, 1.7, -5.0, "z", 1);
  map.createFitting("deck-service", F, p.elements, []);

  // Two fuel drums on a drip tray, touching the generator's end.
  const q = new Pieces();

  q.box(24.9, 0, -4.1, 0.74, 0.04, 1.28, GUNMETAL);
  drum(q, 24.9, -4.4, 0x6b3d30, true, 0.04);
  drum(q, 24.9, -3.8, 0x3f5a4a, false, 0.04);
  // A pump on a hose across the drums.
  q.box(24.9, 0.94, -4.1, 0.1, 0.1, 0.5, 0x8791a0);
  q.cable(24.9, 0.96, -4.1, 0.7, 0.03, SITE_CABLES[0], Math.PI / 2);
  map.createFitting("deck-fuel", F, q.elements, [
    { minX: 24.6, maxX: 25.2, minZ: -4.7, maxZ: -3.5, top: 1.0 },
  ]);

  // A drum with a fire in it, on the deck under the bridge: scorched steel,
  // vent holes punched round its foot, a few charred sticks across the mouth
  // (the flames and their glow are drawn by BarrelFire).
  const fx = 27.1;
  // (This area is built five metres south of where it stands: world z -0.5.)
  const fz = 4.5;
  const f = new Pieces();

  f.post(fx, 0, fz, 0.88, 0.58, 0x3b312a);
  f.post(fx, 0.2, fz, 0.04, 0.6, 0x241f1b);
  f.post(fx, 0.6, fz, 0.04, 0.6, 0x241f1b);
  f.post(fx, 0.8, fz, 0.06, 0.52, 0x120e0b);

  for (const a of [0.3, 1.4, 2.5, 3.6, 4.7, 5.8]) {
    f.box(
      fx + Math.cos(a) * 0.29,
      0.06,
      fz + Math.sin(a) * 0.29,
      0.05,
      0.07,
      0.05,
      0x0d0a08,
      -a,
    );
  }

  f.bar(fx, 0.9, fz, 0.5, 0.05, 0x1a1411, 0.5, 0, 0.1);
  f.bar(fx, 0.93, fz, 0.46, 0.05, 0x1a1411, -0.8, 0, -0.1);
  f.bar(fx, 0.96, fz, 0.4, 0.045, 0x1a1411, 1.9, 0, 0.05);
  // Some scrap timber stacked beside it for the next while.
  f.box(fx + 0.62, 0, fz + 0.1, 0.9, 0.05, 0.12, 0x6a5238, 0.5);
  f.box(fx + 0.6, 0.05, fz + 0.12, 0.8, 0.05, 0.1, 0x5c4630, 0.42);
  // (A jump gets onto it, but it is no ledge to vault: a drum is not a wall.)
  map.createFitting("deck-fire-drum", F, f.elements, [
    {
      minX: fx - 0.29,
      maxX: fx + 0.29,
      minZ: fz - 0.29,
      maxZ: fz + 0.29,
      top: 0.9,
      role: "ledge",
    },
  ]);
  map.addFireDrum({ id: "fire-drum-bridge", x: fx, y: F + 0.82, z: fz });
  map.addDecal({
    id: "decal-site-fire-soot",
    kind: "stain",
    x: fx,
    z: fz,
    y: F,
    width: 1.8,
    depth: 1.8,
    rotation: 0.4,
    color: 0x0d0c0b,
    alpha: 0.5,
  });

  // Oil under the generator and the drums.
  map.addDecal({
    id: "decal-site-deck-oil",
    kind: "stain",
    x: 24.2,
    z: -3.8,
    y: F,
    width: 2.4,
    depth: 1.4,
    rotation: 0.2,
    color: 0x14161a,
    alpha: 0.46,
  });
}
