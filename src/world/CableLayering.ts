import type { ArenaLayout, PileDefinition, PileElement } from "./ArenaLayout";

/**
 * Cable layering: the last pass over the map's drawn cables, so that where two
 * cables meet, one lies over the other instead of the two passing through each
 * other.
 *
 * Every module draws a cable as a run of short straight `cable` pieces, each a
 * little longer than its stretch so neighbours overlap at the bend. This pass
 * puts the runs back together (pieces of one pile, one colour and one
 * thickness meeting end to end), then lays them one at a time in the order
 * they were drawn: where a run comes within a body's thickness of one already
 * laid, it is moved clear, out of the plane of the two (a cable crossing
 * another on the floor or in a tray is lifted over it; one passing a riser is
 * moved aside), the move eased in and out along the run so it bends over the
 * other instead of kinking. A run's two ends stay where they are (they go into
 * a gland, a box, a plug, or lie on the floor). Only the runs that had to move
 * are cut into pieces again; every other piece is left as it was.
 *
 * Drawn only: cables have no collision box and stop nothing, so nothing a
 * player can do or meet changes.
 */

type V = [number, number, number];

/** A cable piece in world terms. */
interface Piece {
  pile: PileDefinition;
  index: number;
  a: V;
  b: V;
  /** Radius. */
  r: number;
  color: number;
}

/** A run put back together: its pieces in order and its points (world). */
interface Run {
  pile: PileDefinition;
  pieces: Piece[];
  points: V[];
  r: number;
  color: number;
}

/** A laid stretch, for the clearance checks. */
interface Laid {
  a: V;
  b: V;
  r: number;
}

/** The clear gap kept between two cables. */
const GAP = 0.003;
/** The spacing of the points a moved run is checked and drawn at. */
const STEP = 0.04;
/** The spatial grid's cell (m) for the laid stretches. */
const CELL = 0.5;
/** More than the thickest cable's radius plus a gap: how far a check reaches. */
const MARGIN = 0.1;

const sub = (p: V, q: V): V => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const add = (p: V, q: V): V => [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
const scale = (p: V, k: number): V => [p[0] * k, p[1] * k, p[2] * k];
const dot = (p: V, q: V): number => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const length = (p: V): number => Math.hypot(p[0], p[1], p[2]);
const cross = (p: V, q: V): V => [
  p[1] * q[2] - p[2] * q[1],
  p[2] * q[0] - p[0] * q[2],
  p[0] * q[1] - p[1] * q[0],
];
const lerp = (p: V, q: V, t: number): V => [
  p[0] + (q[0] - p[0]) * t,
  p[1] + (q[1] - p[1]) * t,
  p[2] + (q[2] - p[2]) * t,
];

/** Where a piece's own x axis points (column 0 of its XYZ turn). */
function axisOf(e: PileElement): V {
  const ca = Math.cos(e.rx);
  const sa = Math.sin(e.rx);
  const cb = Math.cos(e.ry);
  const sb = Math.sin(e.ry);
  const cc = Math.cos(e.rz);
  const sc = Math.sin(e.rz);

  return [cb * cc, ca * sc + sa * sb * cc, sa * sc - ca * sb * cc];
}

function pieceOf(pile: PileDefinition, index: number): Piece {
  const e = pile.elements[index];
  const axis = axisOf(e);
  const c: V = [pile.x + e.x, pile.baseY + e.y, pile.z + e.z];
  const half = e.sx / 2;

  return {
    pile,
    index,
    a: sub(c, scale(axis, half)),
    b: add(c, scale(axis, half)),
    r: e.sy / 2,
    color: e.color,
  };
}

/** The closest point on segment ab to p. */
function closestOn(p: V, a: V, b: V): V {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 > 1e-12 ? Math.min(Math.max(dot(sub(p, a), ab) / l2, 0), 1) : 0;

  return lerp(a, b, t);
}

/** The point on segment ab closest to p seen from above (on x and z only). */
function closestOnPlan(p: V, a: V, b: V): V {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const l2 = dx * dx + dz * dz;
  const t =
    l2 > 1e-12
      ? Math.min(Math.max(((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / l2, 0), 1)
      : 0;

  return lerp(a, b, t);
}

/**
 * Puts each pile's cable pieces back into runs: pieces of one colour and one
 * thickness whose ends meet (within the overlap a module leaves at a bend).
 */
function runsOf(pile: PileDefinition): Run[] {
  const pieces: Piece[] = [];

  pile.elements.forEach((e, i) => {
    if (e.shape === "cable" && e.sx > 0.012) pieces.push(pieceOf(pile, i));
  });

  /** For each piece, the piece joined at its a end and at its b end. */
  const joinA = new Map<Piece, Piece>();
  const joinB = new Map<Piece, Piece>();
  const ends: Array<{ piece: Piece; end: "a" | "b"; p: V }> = [];

  for (const piece of pieces) {
    ends.push({ piece, end: "a", p: piece.a }, { piece, end: "b", p: piece.b });
  }

  // Candidate joins, closest first.
  const grid = new Map<string, number[]>();
  const key = (p: V): string =>
    `${Math.floor(p[0] / 0.1)},${Math.floor(p[1] / 0.1)},${Math.floor(p[2] / 0.1)}`;

  ends.forEach((e, i) => {
    const k = key(e.p);
    const list = grid.get(k);

    if (list) list.push(i);
    else grid.set(k, [i]);
  });

  const candidates: Array<[number, number, number]> = [];

  ends.forEach((e, i) => {
    const [gx, gy, gz] = [e.p[0], e.p[1], e.p[2]].map((v) => Math.floor(v / 0.1));

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          for (const j of grid.get(`${gx + dx},${gy + dy},${gz + dz}`) ?? []) {
            if (j <= i) continue;

            const f = ends[j];

            if (f.piece === e.piece) continue;
            if (f.piece.color !== e.piece.color) continue;
            if (Math.abs(f.piece.r - e.piece.r) > 1e-4) continue;

            const d = length(sub(e.p, f.p));

            if (d >= e.piece.r * 2.6 + 0.012) continue;

            // A real joint carries on the way the cable was going (it may
            // bend, but not double back): two ends that merely meet do not.
            const outE = sub(e.p, e.end === "a" ? e.piece.b : e.piece.a);
            const inF = sub(f.end === "a" ? f.piece.b : f.piece.a, f.p);
            const turn =
              dot(outE, inF) / Math.max(length(outE) * length(inF), 1e-9);

            // Neighbours overlap: each one's end lies back inside the other,
            // never out ahead of it (a piece two along, where the pieces are
            // short, can be nearer but lies ahead).
            const outF = scale(inF, -1);
            const ahead = Math.max(
              dot(sub(f.p, e.p), outE) / Math.max(length(outE), 1e-9),
              dot(sub(e.p, f.p), outF) / Math.max(length(outF), 1e-9),
            );

            if (ahead > e.piece.r * 0.5) continue;

            // (At a sharp bend the two ends overlap almost exactly: still one
            // cable, so a tight turn is allowed when they are that close.)
            if (turn > 0.2 || (d < e.piece.r * 1.8 && turn > -0.5)) {
              candidates.push([d, i, j]);
            }
          }
        }
      }
    }
  });

  candidates.sort((p, q) => p[0] - q[0]);

  for (const [, i, j] of candidates) {
    const e = ends[i];
    const f = ends[j];
    const mapE = e.end === "a" ? joinA : joinB;
    const mapF = f.end === "a" ? joinA : joinB;

    if (mapE.has(e.piece) || mapF.has(f.piece)) continue;

    mapE.set(e.piece, f.piece);
    mapF.set(f.piece, e.piece);
  }

  // Walk the chains from their free ends (a closed ring is opened anywhere).
  const used = new Set<Piece>();
  const runs: Run[] = [];
  const walk = (start: Piece): void => {
    const ordered: Piece[] = [];
    const forward: boolean[] = [];
    let piece: Piece | undefined = start;
    // The end of `start` that is free (or, for a ring, either).
    let from: "a" | "b" = joinA.has(start) && !joinB.has(start) ? "b" : "a";

    while (piece && !used.has(piece)) {
      used.add(piece);
      ordered.push(piece);
      forward.push(from === "a");

      const out: "a" | "b" = from === "a" ? "b" : "a";
      const next: Piece | undefined = (out === "a" ? joinA : joinB).get(piece);

      if (!next) break;

      from = joinA.get(next) === piece ? "a" : "b";
      piece = next;
    }

    // Its points: the free start, each joint (the middle of the overlap), the free end.
    const points: V[] = [];
    const startOf = (k: number): V => (forward[k] ? ordered[k].a : ordered[k].b);
    const endOf = (k: number): V => (forward[k] ? ordered[k].b : ordered[k].a);

    points.push(startOf(0));

    for (let k = 1; k < ordered.length; k++) {
      points.push(lerp(endOf(k - 1), startOf(k), 0.5));
    }

    points.push(endOf(ordered.length - 1));
    runs.push({
      pile: start.pile,
      pieces: ordered,
      points,
      r: start.r,
      color: start.color,
    });
  };

  for (const piece of pieces) {
    if (!used.has(piece) && (!joinA.has(piece) || !joinB.has(piece))) walk(piece);
  }

  for (const piece of pieces) {
    if (!used.has(piece)) walk(piece);
  }

  return runs;
}

/** The laid stretches, in a grid on x and z. */
class LaidSet {
  private readonly cells = new Map<string, Laid[]>();

  public add(s: Laid): void {
    // (Out to the furthest any cable has to keep from it, so a point just
    // over a cell's edge still finds it.)
    const m = s.r + MARGIN;
    const x0 = Math.floor((Math.min(s.a[0], s.b[0]) - m) / CELL);
    const x1 = Math.floor((Math.max(s.a[0], s.b[0]) + m) / CELL);
    const z0 = Math.floor((Math.min(s.a[2], s.b[2]) - m) / CELL);
    const z1 = Math.floor((Math.max(s.a[2], s.b[2]) + m) / CELL);

    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const k = `${x},${z}`;
        const list = this.cells.get(k);

        if (list) list.push(s);
        else this.cells.set(k, [s]);
      }
    }
  }

  public near(p: V): readonly Laid[] {
    return this.cells.get(`${Math.floor(p[0] / CELL)},${Math.floor(p[2] / CELL)}`) ?? [];
  }
}

/** Points along a polyline every `step` or so (its own points kept). */
function resample(points: V[], step: number): V[] {
  const out: V[] = [points[0]];

  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1];
    const b = points[k];
    const n = Math.max(1, Math.ceil(length(sub(b, a)) / step));

    for (let i = 1; i <= n; i++) out.push(lerp(a, b, i / n));
  }

  return out;
}

/**
 * How far each point of a run has to move to clear what is laid (a vector per
 * point, zero where it is clear), and whether any had to.
 */
function clearances(points: V[], r: number, laid: LaidSet): [V[], boolean] {
  let any = false;
  const moves = points.map((p, k): V => {
    const prev = points[Math.max(k - 1, 0)];
    const next = points[Math.min(k + 1, points.length - 1)];
    const t = sub(next, prev);
    // Running level (on a floor, in a tray, along a ceiling) or up a wall.
    const level = Math.abs(t[1]) < 0.6 * length(t);
    let best: V = [0, 0, 0];
    let bestLength = 0;

    for (const s of laid.near(p)) {
      const need = r + s.r + GAP;
      const along2 = sub(s.b, s.a);
      const upright = Math.abs(along2[1]) > 0.7 * length(along2);
      let move: V;

      if (level && !upright) {
        // Lifted over it, as a cable laid across another lies on it: high
        // enough that, at its distance across from the other, it clears.
        const q = closestOnPlan(p, s.a, s.b);
        const across = Math.hypot(p[0] - q[0], p[2] - q[2]);

        if (across >= need) continue;

        const clearY = q[1] + Math.sqrt(need * need - across * across);

        // (Well under the other one, it passes beneath: nothing to do.)
        if (p[1] <= q[1] - need || p[1] >= clearY) continue;

        move = [0, clearY - p[1], 0];
      } else {
        // Up a wall beside a riser, or past one: moved aside, straight away.
        const q = closestOn(p, s.a, s.b);
        const apart = sub(p, q);
        const d = length(apart);

        if (d >= need) continue;

        const flat: V = [apart[0], 0, apart[2]];
        const fl = length(flat);
        const n: V =
          fl > 1e-6
            ? scale(flat, 1 / fl)
            : (() => {
                const side = cross(t, [0, 1, 0]);
                const sl = length(side);

                return sl > 1e-6 ? scale(side, 1 / sl) : ([1, 0, 0] as V);
              })();

        move = scale(n, need - d);
      }

      const amount = length(move);

      if (amount > bestLength) {
        best = move;
        bestLength = amount;
      }
    }

    if (bestLength > 0) any = true;

    return best;
  });

  return [moves, any];
}

/**
 * Eases the moves along the run: each point takes the largest move near it,
 * faded with distance over `reach`, so the run rises smoothly over what it
 * crosses. Its two ends stay put.
 */
function ease(points: V[], moves: V[], reach: number): V[] {
  const along: number[] = [0];

  for (let k = 1; k < points.length; k++) {
    along.push(along[k - 1] + length(sub(points[k], points[k - 1])));
  }

  const total = along[along.length - 1];

  return points.map((_, k): V => {
    let best: V = [0, 0, 0];
    let bestLength = 0;

    for (let j = 0; j < points.length; j++) {
      const m = moves[j];
      const ml = length(m);

      if (ml === 0) continue;

      const gap = Math.abs(along[j] - along[k]);

      if (gap > reach) continue;

      const w = 0.5 + 0.5 * Math.cos((Math.PI * gap) / reach);

      if (ml * w > bestLength) {
        best = scale(m, w);
        bestLength = ml * w;
      }
    }

    // Held at the ends: eased out over the first and last few centimetres.
    const fromEnd = Math.min(along[k], total - along[k]);
    const hold = Math.min(1, fromEnd / Math.min(0.05, total / 4));

    return scale(best, hold);
  });
}

/**
 * A straight offcut lying level across a cable already laid, tipped up onto
 * it: its end further from the crossing stays on the floor and the piece
 * pivots on it until it clears where it crosses (as a stick dropped across
 * another lies). Null when it is clear, not level, or would stand too steep.
 */
function tipOver(run: Run, laid: LaidSet): [V, V] | null {
  const [a, b] = [run.points[0], run.points[run.points.length - 1]];
  const span = length(sub(b, a));

  if (Math.abs(b[1] - a[1]) > 0.1 * span) return null;

  const samples = resample([a, b], STEP);
  const [moves, any] = clearances(samples, run.r, laid);

  if (!any) return null;

  // The worst crossing: where, and how high it has to clear there.
  let at = 0;
  let lift = 0;

  moves.forEach((m, k) => {
    if (m[1] > lift) {
      lift = m[1];
      at = k / (samples.length - 1);
    }
  });

  // Pivot on the far end; the near end rises as far beyond as it is.
  const pivotAtA = at > 0.5;
  const reach = pivotAtA ? at : 1 - at;

  if (reach < 0.2 || lift / (reach * span) > 0.35) return null;

  const rise = lift / reach;

  return pivotAtA
    ? [a, [b[0], b[1] + rise, b[2]]]
    : [[a[0], a[1] + rise, a[2]], b];
}

/**
 * The fewest points that keep a polyline within `tolerance` of itself
 * (Douglas-Peucker), so a moved run is not drawn in a piece every few
 * centimetres where it runs straight.
 */
function simplify(points: V[], tolerance: number): V[] {
  if (points.length <= 2) return points;

  const keep = new Array<boolean>(points.length).fill(false);

  keep[0] = true;
  keep[points.length - 1] = true;

  const stack: Array<[number, number]> = [[0, points.length - 1]];

  while (stack.length > 0) {
    const [i, j] = stack.pop()!;
    let far = -1;
    let farDistance = tolerance;

    for (let k = i + 1; k < j; k++) {
      const d = length(sub(points[k], closestOn(points[k], points[i], points[j])));

      if (d > farDistance) {
        far = k;
        farDistance = d;
      }
    }

    if (far >= 0) {
      keep[far] = true;
      stack.push([i, far], [far, j]);
    }
  }

  return points.filter((_, k) => keep[k]);
}

/** A piece from a to b (world), as the modules draw them: a touch long. */
function pieceElement(pile: PileDefinition, a: V, b: V, r: number, color: number): PileElement {
  const d = sub(b, a);
  const flat = Math.hypot(d[0], d[2]);
  const c = lerp(a, b, 0.5);

  return {
    shape: "cable",
    x: c[0] - pile.x,
    y: c[1] - pile.baseY,
    z: c[2] - pile.z,
    sx: length(d) + r * 1.6,
    sy: r * 2,
    sz: r * 2,
    rx: 0,
    ry: Math.atan2(-d[2], d[0]),
    rz: Math.atan2(d[1], flat),
    color,
  };
}

/** Lays the map's cables so none passes through another (see above). */
export function layerCables(layout: ArenaLayout): void {
  const laid = new LaidSet();
  const replaced = new Map<PileDefinition, { drop: Set<number>; add: PileElement[] }>();

  for (const pile of layout.piles) {
    // (A pile drawn to shake, like a running generator, keeps its pieces.)
    if (pile.animated) continue;
    // (The ceilings' wiring is laid by hand, and much of it is rigid conduit:
    // easing one run round another would bend it up into the slab.)
    if (pile.id.startsWith("wiring-ceiling-")) continue;

    for (const run of runsOf(pile)) {
      let points = run.points;
      let moved = false;
      let runLength = 0;

      for (let k = 1; k < points.length; k++) {
        runLength += length(sub(points[k], points[k - 1]));
      }

      // Only a routed run is bent: a coil, a tie round a drum or a tail
      // (short, or a piece or two) stays as it was drawn, and is only
      // something the routed runs keep clear of. A loose straight offcut
      // lying across another cable is tipped up onto it instead.
      const movable = run.pieces.length >= 3 && runLength >= 0.5;

      if (run.pieces.length === 1 && runLength >= 0.2) {
        const tipped = tipOver(run, laid);

        if (tipped) {
          const entry = replaced.get(pile) ?? { drop: new Set<number>(), add: [] };

          replaced.set(pile, entry);
          entry.drop.add(run.pieces[0].index);
          entry.add.push(pieceElement(pile, tipped[0], tipped[1], run.r, run.color));
          points = tipped;
        }
      }

      // A couple of rounds: moving clear of one can bring it onto another.
      for (let round = 0; round < (movable ? 3 : 0); round++) {
        const dense = moved ? points : resample(points, STEP);
        const [moves, any] = clearances(dense, run.r, laid);

        if (!any) {
          points = dense;
          break;
        }

        const eased = ease(dense, moves, Math.max(0.14, run.r * 7));

        points = dense.map((p, k) => add(p, eased[k]));
        moved = true;
      }

      if (moved) {
        const entry = replaced.get(pile) ?? { drop: new Set<number>(), add: [] };

        replaced.set(pile, entry);

        for (const piece of run.pieces) entry.drop.add(piece.index);

        // Drawn again from its points, a piece between each two where it
        // bends (one piece along each straight stretch).
        points = simplify(points, 0.003);

        for (let k = 1; k < points.length; k++) {
          entry.add.push(pieceElement(pile, points[k - 1], points[k], run.r, run.color));
        }
      }

      for (let k = 1; k < points.length; k++) {
        laid.add({ a: points[k - 1], b: points[k], r: run.r });
      }
    }
  }

  for (const [pile, { drop, add: extra }] of replaced) {
    pile.elements = [
      ...pile.elements.filter((_, i) => !drop.has(i)),
      ...extra,
    ];
  }
}
