import * as THREE from "three";

import { rng } from "../world/FittingPieces";
import { dynamicDecayAt } from "../world/LightRegions";
import { CHAMBER_FLOOR, CHAMBER_TUBES } from "../world/RuinsChamber";
import {
  LAB_BOARD,
  LAB_DRIPS,
  LAB_DRUMS,
  LAB_LAMPS,
  LAB_MONITORS,
  LAB_PRINTS,
  LAB_SIGHT_GLASSES,
  LAB_TUBE,
  screenOf,
} from "../world/VenomLab";

/**
 * What VenomLab's steel cannot be: the burst containment tube's glass, the
 * Venom that ran out of it, and the abandoned research corner's screens and
 * paper.
 *
 *  - the glass: a thick shell with the front blown out of it (a ragged hole
 *    from near its foot to near its top, teeth of glass left round it, the
 *    edges showing the glass's thickness), cracks running out from the hole,
 *    grime, green residue, a hand smeared down the inside;
 *  - shards: a fan of broken glass across the floor in front of it (one
 *    instanced mesh) and big curved pieces lying in it;
 *  - the spill: thick, faintly glowing Venom on the floor (one mesh, one
 *    shader): the pool spreading from the breach, the run down the plinth,
 *    what is left inside, smaller spills under leaks, and huge boot prints
 *    walking out of it, fading. It reflects the green tubes overhead;
 *  - the sight glasses in the new pipes, the fluid creeping through;
 *  - the cap's lamp ring, still lit; status lamps on the console;
 *  - the monitors: two still running (containment diagnostics, assay
 *    readings), one cracked and flickering on a dead camera, one dead;
 *  - the research board (an original anatomical study, notes, formulas,
 *    photographs, warnings), loose sheets, papers on the floor, drum labels,
 *    torn hazard tape;
 *  - drips from the leaks, and two lights: a low green glow off the spill
 *    and a faint one off the screens (no shadows, kept to the chamber).
 *
 * The canvases are drawn once (the screens redraw a few times a second).
 */

type V3 = [number, number, number];

const TAU = Math.PI * 2;
const T = LAB_TUBE;
const B = T.breach;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** A 2D canvas, or null where there is none (tests). */
function canvas2d(
  w: number,
  h: number,
): { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D } | null {
  if (typeof document === "undefined") return null;

  const canvas = document.createElement("canvas");

  canvas.width = w;
  canvas.height = h;

  let g: CanvasRenderingContext2D | null;

  try {
    g = canvas.getContext("2d");
  } catch {
    g = null;
  }

  return g ? { canvas, g } : null;
}

const HAND = "'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive";
const TYPE = "'Courier New', Courier, monospace";
const MONO = "Consolas, 'Lucida Console', 'Courier New', monospace";
const STENCIL = "'Bebas Neue', 'Arial Narrow', sans-serif";

// ------------------------------------------------------------------ glass

/** The glass's height (m). */
const GLASS_H = T.top - T.base;

/**
 * Where the glass is gone, at angle `a` and `y` metres up the glass: the
 * breach (from near its foot to a little over a big man's head: the tall
 * glass above it is cracked but whole), and a smaller piece punched out.
 */
function glassGone(a: number, y: number): boolean {
  const phi = wrap(a - B);
  const o = Math.abs(phi);
  const u = y / 2.4;
  const half = 1.12 + 0.12 * Math.sin(u * 9 + 1) - 0.5 * (u - 0.5) ** 2;
  const bottom =
    0.12 + 0.14 * Math.abs(Math.sin(phi * 7 + 0.5)) + 0.44 * (o / 1.1) ** 2;
  const top =
    2.35 -
    0.17 * Math.abs(Math.sin(phi * 5.3)) -
    0.34 * Math.max(0, 1 - o / 1.0) +
    0.12 * Math.sin(phi * 11);

  if (o < half && y > bottom && y < top) return true;

  const o2 = Math.abs(wrap(a - (B + 2.15)));

  return o2 < 0.2 + 0.06 * Math.sin(y * 11) && y > 0.95 && y < 1.3;
}

/**
 * The glass shell: two skins (outside and in, 28 mm apart) with the holes cut
 * out cell by cell, the hole's edge made ragged (cells nibbled away, single
 * triangles left as teeth), and the thickness shown along every cut edge.
 */
function glassGeometry(random: () => number): THREE.BufferGeometry {
  const SEG = 72;
  const ROWS = 32;
  const height = GLASS_H;
  const rOut = T.r;
  const rIn = T.r - 0.028;
  // 0 gone, 1 whole, 2 only the lower-right triangle, 3 only the upper-left.
  const cell: number[][] = [];

  for (let j = 0; j < ROWS; j++) {
    cell.push([]);

    for (let i = 0; i < SEG; i++) {
      const a = ((i + 0.5) / SEG) * TAU;
      const t = (j + 0.5) / ROWS;

      cell[j].push(glassGone(a, t * height) ? 0 : 1);
    }
  }

  const at = (j: number, i: number): number =>
    j < 0 || j >= ROWS ? 1 : cell[j][(i + SEG) % SEG];
  const original = cell.map((row) => [...row]);
  const nearHole = (j: number, i: number): boolean =>
    [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ].some(
      ([dj, di]) =>
        j + dj >= 0 &&
        j + dj < ROWS &&
        original[j + dj][(i + di + SEG) % SEG] === 0,
    );

  // Nibble the edge, then leave teeth in it.
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < SEG; i++) {
      if (original[j][i] === 1 && nearHole(j, i) && random() < 0.3) {
        cell[j][i] = random() < 0.5 ? 2 : 3;
      } else if (original[j][i] === 0) {
        const touching = [
          [0, 1],
          [0, -1],
          [1, 0],
          [-1, 0],
        ].some(
          ([dj, di]) =>
            j + dj >= 0 &&
            j + dj < ROWS &&
            original[j + dj][(i + di + SEG) % SEG] === 1,
        );

        if (touching && random() < 0.42) cell[j][i] = random() < 0.5 ? 2 : 3;
      }
    }
  }

  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const vert = (a: number, t: number, r: number, inward: boolean): void => {
    pos.push(T.x + Math.cos(a) * r, T.base + t * height, T.z + Math.sin(a) * r);
    nor.push(
      Math.cos(a) * (inward ? -1 : 1),
      0,
      Math.sin(a) * (inward ? -1 : 1),
    );
    uv.push(a / TAU, t);
  };
  const tri = (
    p: Array<[number, number]>,
    r: number,
    inward: boolean,
  ): void => {
    for (const [a, t] of p) vert(a, t, r, inward);
  };
  /** A strip across the glass's thickness along an edge from p to q. */
  const edge = (p: [number, number], q: [number, number]): void => {
    vert(p[0], p[1], rOut, false);
    vert(q[0], q[1], rOut, false);
    vert(q[0], q[1], rIn, false);
    vert(p[0], p[1], rOut, false);
    vert(q[0], q[1], rIn, false);
    vert(p[0], p[1], rIn, false);
  };

  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < SEG; i++) {
      const s = cell[j][i];

      if (s === 0) continue;

      const a0 = (i / SEG) * TAU;
      const a1 = ((i + 1) / SEG) * TAU;
      const t0 = j / ROWS;
      const t1 = (j + 1) / ROWS;
      // A little ripple in the glass's surface so it is not a perfect drum.
      const v00: [number, number] = [a0, t0];
      const v10: [number, number] = [a1, t0];
      const v11: [number, number] = [a1, t1];
      const v01: [number, number] = [a0, t1];
      const tris: Array<Array<[number, number]>> = [];

      if (s === 1 || s === 2) tris.push([v00, v10, v11]);
      if (s === 1 || s === 3) tris.push([v00, v11, v01]);

      for (const t of tris) {
        tri(t, rOut, false);
        tri([t[0], t[2], t[1]], rIn, true);
      }

      // Thickness where this cell meets a gap.
      if (s !== 1) {
        edge(v00, v11);
      }

      if (at(j, i - 1) === 0 && (s === 1 || s === 3)) edge(v00, v01);
      if (at(j, i + 1) === 0 && (s === 1 || s === 2)) edge(v10, v11);
      if (at(j - 1, i) === 0 && (s === 1 || s === 2)) edge(v00, v10);
      if (at(j + 1, i) === 0 && (s === 1 || s === 3)) edge(v01, v11);
    }
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));

  return geometry;
}

/**
 * The glass's surface (u round it from the floor plane's angle 0, v up):
 * mostly clear, grime at the foot, green residue left inside, a hand smeared
 * down it by the breach, cracks running out from the hole, scratches.
 */
function glassTexture(random: () => number): THREE.Texture | null {
  const c = canvas2d(512, 512);

  if (!c) return null;

  const { canvas, g } = c;
  const W = 512;
  const H = 512;
  const U = (a: number): number => ((((a / TAU) % 1) + 1) % 1) * W;
  const Y = (t: number): number => (1 - t) * H;
  /** Draws `paint` at x and again one width either side (it wraps). */
  const wrapped = (paint: (dx: number) => void): void => {
    for (const dx of [-W, 0, W]) paint(dx);
  };

  g.fillStyle = "rgba(160, 184, 170, 0.24)";
  g.fillRect(0, 0, W, H);

  // Grime thick at the foot.
  const foot = g.createLinearGradient(0, H, 0, H * 0.7);

  foot.addColorStop(0, "rgba(34, 34, 22, 0.8)");
  foot.addColorStop(1, "rgba(34, 34, 22, 0)");
  g.fillStyle = foot;
  g.fillRect(0, H * 0.7, W, H * 0.3);

  // Venom dried on the inside: a tide line, and runs down from it.
  // (Heights on the glass in metres, as fractions of it.)
  const m = (metres: number): number => metres / GLASS_H;

  g.fillStyle = "rgba(40, 120, 48, 0.4)";
  g.fillRect(0, Y(m(1.9)), W, 6);

  for (let k = 0; k < 60; k++) {
    const x = random() * W;
    const top = Y(m(1.85 + random() * 0.1));

    g.fillStyle = `rgba(36, ${100 + random() * 40}, 44, ${0.18 + random() * 0.3})`;
    g.fillRect(x, top, 2 + random() * 6, 40 + random() * 220);
  }

  // A hand dragged down the glass beside the hole: palm, fingers, smears.
  {
    const hx = U(B + 1.25);
    const hy = Y(m(1.6));

    wrapped((dx) => {
      g.save();
      g.translate(hx + dx, hy);
      g.rotate(-0.15);
      g.fillStyle = "rgba(48, 150, 58, 0.55)";
      g.beginPath();
      g.ellipse(0, 0, 22, 26, 0, 0, TAU);
      g.fill();

      for (const [fx, len, w] of [
        [-17, 34, 6],
        [-6, 42, 7],
        [6, 40, 7],
        [17, 32, 6],
      ]) {
        g.beginPath();
        g.ellipse(fx, -24 - len / 2, w, len / 2, fx * 0.006, 0, TAU);
        g.fill();
      }

      g.beginPath();
      g.ellipse(-28, 8, 6, 16, 0.9, 0, TAU);
      g.fill();
      // Dragged down: four streaks from the fingertips' line.
      g.fillStyle = "rgba(48, 150, 58, 0.3)";

      for (const fx of [-17, -6, 6, 17]) {
        g.fillRect(fx - 4, 10, 8, 90 + Math.abs(fx) * 2);
      }

      g.restore();
    });
  }

  // Cracks: from points round the hole's edge, wandering away from it,
  // branching; a web of short ones close to the edge.
  g.lineCap = "round";

  for (let k = 0; k < 46; k++) {
    const side = k % 2 ? 1 : -1;
    const t = m(0.25 + random() * 2.6);
    let a = B + side * (1.0 + random() * 0.2);
    let y = t;
    let width = 1.8;

    g.strokeStyle = `rgba(226, 236, 228, ${0.45 + random() * 0.35})`;

    for (let s = 0; s < 7; s++) {
      const na = a + side * (0.05 + random() * 0.14);
      const ny = y + (random() - 0.5) * 0.08;

      wrapped((dx) => {
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(U(a) + dx, Y(y));
        g.lineTo(U(na) + dx, Y(ny));
        g.stroke();
      });

      if (random() < 0.35) {
        const ba = na + side * (0.06 + random() * 0.1);
        const by = ny + (random() - 0.5) * 0.12;

        wrapped((dx) => {
          g.lineWidth = width * 0.6;
          g.beginPath();
          g.moveTo(U(na) + dx, Y(ny));
          g.lineTo(U(ba) + dx, Y(by));
          g.stroke();
        });
      }

      a = na;
      y = ny;
      width *= 0.82;
    }
  }

  // The punched-out piece at the back: a small star of cracks round it.
  for (let k = 0; k < 14; k++) {
    const a = B + 2.15 + (random() - 0.5) * 0.4;
    const y = m(1.12 + (random() - 0.5) * 0.4);
    const d = (k / 14) * TAU;

    g.strokeStyle = "rgba(226, 236, 228, 0.6)";
    g.lineWidth = 1.2;
    wrapped((dx) => {
      g.beginPath();
      g.moveTo(U(a) + dx, Y(y));
      g.lineTo(U(a) + dx + Math.cos(d) * 30, Y(y) + Math.sin(d) * 30);
      g.stroke();
    });
  }

  // Scratches and smears.
  g.strokeStyle = "rgba(210, 220, 210, 0.28)";
  g.lineWidth = 1;

  for (let k = 0; k < 70; k++) {
    const x = random() * W;
    const y = random() * H;
    const a = random() * Math.PI;
    const l = 8 + random() * 40;

    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);

  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 4;

  return texture;
}

// ------------------------------------------------------------------ spill

const SPILL_VERTEX = /* glsl */ `
  attribute vec2 local;
  attribute float strength;
  varying vec2 vLocal;
  varying vec3 vWorld;
  varying float vStrength;
  void main() {
    vLocal = local;
    vStrength = strength;
    vec4 w = modelMatrix * vec4( position, 1.0 );
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const SPILL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uPulse;
  uniform vec3 uTube[${CHAMBER_TUBES.length}];
  uniform float uLevel[${CHAMBER_TUBES.length}];
  varying vec2 vLocal;
  varying vec3 vWorld;
  varying float vStrength;

  float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
  float noise( vec2 p ) {
    vec2 i = floor( p );
    vec2 f = fract( p );
    vec2 u = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), u.x ),
                mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
  }

  void main() {
    // A ribbon (a run, a stream) carries its across-width in x and 0 in y.
    float edge = vLocal.y == 0.0 ? abs( vLocal.x ) : length( vLocal );
    float shape = 1.0 - smoothstep( 0.8, 1.0, edge );
    if ( shape < 0.01 ) discard;

    // Thick, slow fluid: two scales of drifting noise, deeper in the middle.
    vec2 q = vWorld.xz * 2.6 + vec2( vWorld.y * 3.0, -vWorld.y * 2.0 );
    float n = noise( q + vec2( uTime * 0.05, -uTime * 0.035 ) ) * 0.6
      + noise( q * 2.9 - vec2( uTime * 0.09, uTime * 0.04 ) ) * 0.4;
    // Down the plinth's side it runs: the pattern moves with the flow.
    float run = vLocal.y == 0.0 ? noise( vec2( vWorld.x * 9.0 + vWorld.z * 9.0, vWorld.y * 7.0 + uTime * 0.9 ) ) : 0.0;
    // Full depth over most of it, thinning only near the rim.
    float thick = 1.0 - smoothstep( 0.55, 1.0, edge );
    float body = clamp( ( 0.4 + 0.75 * n ) * ( 0.55 + 0.45 * thick ) + run * 0.35, 0.0, 1.0 );

    vec3 deep = vec3( 0.004, 0.035, 0.01 );
    vec3 glow = vec3( 0.035, 0.42, 0.09 );
    vec3 col = mix( deep, glow, body );
    // Brighter veins in it.
    col += vec3( 0.03, 0.22, 0.05 ) * smoothstep( 0.62, 0.85, n ) * thick;
    // A dark, raised meniscus round its very edge.
    col *= 0.5 + 0.5 * ( 1.0 - smoothstep( 0.8, 0.97, edge ) );

    // Wet: the tubes overhead in it, broken up by the surface.
    vec3 view = normalize( vWorld - cameraPosition );
    vec3 r = vec3( view.x, -view.y, view.z );
    float fres = 0.12 + 0.88 * pow( 1.0 - clamp( -view.y, 0.0, 1.0 ), 3.0 );
    float wob = ( n - 0.5 ) * 0.25;
    vec3 shine = vec3( 0.0 );
    for ( int i = 0; i < ${CHAMBER_TUBES.length}; i ++ ) {
      float t = ( uTube[ i ].y - vWorld.y ) / max( r.y, 0.02 );
      vec3 hit = vWorld + r * t;
      float dx = abs( hit.x - uTube[ i ].x + wob );
      float dz = abs( hit.z - uTube[ i ].z + wob );
      float core = ( 1.0 - smoothstep( 0.08, 0.3, dx ) ) * ( 1.0 - smoothstep( 0.6, 1.2, dz ) );
      shine += vec3( 0.12, 0.6, 0.2 ) * core * uLevel[ i ];
    }
    col += shine * fres * ( vLocal.y == 0.0 ? 0.3 : 1.0 );

    gl_FragColor = vec4( col * uPulse * mix( 0.55, 1.0, vStrength ), shape * mix( 0.62, 0.95, thick ) * vStrength );
    #include <colorspace_fragment>
  }
`;

const FLOW_VERTEX = /* glsl */ `
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  }
`;

const FLOW_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uAxis;
  varying vec3 vLocal;
  void main() {
    float along = dot( vLocal, uAxis );
    float slug = smoothstep( 0.45, 1.0, sin( along * 40.0 - uTime * 2.2 ) * 0.5 + 0.5 );
    vec3 col = mix( vec3( 0.006, 0.05, 0.014 ), vec3( 0.03, 0.3, 0.07 ), 0.35 + 0.65 * slug );
    gl_FragColor = vec4( col, 0.95 );
    #include <colorspace_fragment>
  }
`;

/** Builds the spill: pools, runs, the fluid in the tube, and the prints. */
function spillGeometry(random: () => number): THREE.BufferGeometry {
  const pos: number[] = [];
  const loc: number[] = [];
  const str: number[] = [];
  const idx: number[] = [];
  const Y = 0.012;
  const push = (
    x: number,
    y: number,
    z: number,
    lx: number,
    ly: number,
    s: number,
  ): number => {
    pos.push(x, y, z);
    loc.push(lx, ly);
    str.push(s);

    return pos.length / 3 - 1;
  };

  /** A pool: an irregular outline (lobes and bays) about (cx, cz). */
  const pool = (
    cx: number,
    cz: number,
    rx: number,
    rz: number,
    rot: number,
    s: number,
    y = Y,
    smooth = false,
  ): void => {
    const seed = random() * 10;
    const segments = 40;
    const centre = push(cx, y, cz, 0, 0, s);
    const c = Math.cos(rot);
    const sn = Math.sin(rot);

    for (let k = 0; k <= segments; k++) {
      const t = (k / segments) * TAU;
      const r = smooth
        ? 1
        : 1 +
          0.22 * Math.sin(2 * t + seed) +
          0.16 * Math.sin(3 * t + seed * 1.7) +
          0.1 * Math.sin(7 * t + seed * 0.6);
      const lx = Math.cos(t) * rx * r;
      const lz = Math.sin(t) * rz * r;

      push(
        cx + lx * c - lz * sn,
        y,
        cz + lx * sn + lz * c,
        Math.cos(t),
        Math.sin(t),
        s,
      );
    }

    for (let k = 0; k < segments; k++) {
      idx.push(centre, centre + 1 + k, centre + 2 + k);
    }
  };

  /** A ribbon through points (each with its own half-width). */
  const ribbon = (
    points: Array<{ p: V3; w: number; side: V3 }>,
    s: number,
  ): void => {
    let prev: [number, number] | null = null;

    for (const { p, w, side } of points) {
      const a = push(
        p[0] + side[0] * w,
        p[1] + side[1] * w,
        p[2] + side[2] * w,
        1,
        0,
        s,
      );
      const b = push(
        p[0] - side[0] * w,
        p[1] - side[1] * w,
        p[2] - side[2] * w,
        -1,
        0,
        s,
      );

      if (prev) idx.push(prev[0], prev[1], a, prev[1], b, a);

      prev = [a, b];
    }
  };

  // The pool from the breach (long along the way it ran, north-west), its
  // lobes, and the smaller spills under the leaks.
  const bx = Math.cos(B);
  const bz = Math.sin(B);
  const foot: [number, number] = [
    T.x + bx * (T.plinth.r + 0.05),
    T.z + bz * (T.plinth.r + 0.05),
  ];

  pool(foot[0] + bx * 0.7, foot[1] + bz * 0.7, 0.95, 0.72, B, 1);
  pool(foot[0] + bx * 1.2 - bz * 0.45, foot[1] + bz * 1.2 + bx * 0.45, 0.5, 0.36, B + 0.5, 0.92);
  pool(foot[0] + bx * 0.6 + bz * 0.7, foot[1] + bz * 0.6 - bx * 0.7, 0.46, 0.3, B - 0.6, 0.88);
  pool(31.02, -2.58, 0.3, 0.2, 0.5, 0.8);
  pool(33.94, 3.26, 0.44, 0.28, 0.3, 0.9);
  pool(31.02, 4.85, 0.38, 0.24, 0.2, 0.78);
  pool(30.08, 0.78, 0.2, 0.13, 0.4, 0.7);

  // What is left in the tube: a shallow layer at the height of the lowest
  // glass left at the breach.
  pool(T.x, T.z, T.r - 0.035, T.r - 0.035, 0, 1, T.base + 0.06, true);

  // The run over the lip and down the plinth: across the collar's top,
  // down its face, across the plinth's top, down its side, onto the floor.
  for (const [da, width, s] of [
    [0, 1, 1],
    [0.42, 0.55, 0.85],
  ] as const) {
    const a = B + da;
    const steps: Array<[number, number, number]> = [
      [T.r - 0.03, T.base + 0.065, 0.12],
      [T.r + 0.01, T.base + 0.01, 0.14],
      [T.collar + 0.01, T.base - 0.005, 0.14],
      [T.collar + 0.01, T.plinth.h + 0.012, 0.15],
      [T.plinth.r - 0.04, T.plinth.h + 0.006, 0.17],
      [T.plinth.r + 0.016, T.plinth.h - 0.02, 0.17],
      [T.plinth.r + 0.016, 0.18, 0.15],
      [T.plinth.r + 0.016, 0.03, 0.2],
      [T.plinth.r + 0.12, Y, 0.26],
    ];

    ribbon(
      steps.map(([r, y, w]) => ({
        p: [T.x + Math.cos(a) * r, y, T.z + Math.sin(a) * r] as V3,
        w: w * width,
        side: [-Math.sin(a), 0, Math.cos(a)] as V3,
      })),
      s,
    );
  }

  // A thin stream from the pool's west lobe along a crack in the floor.
  {
    const line: Array<[number, number]> = [
      [30.95, 1.0],
      [30.55, 0.8],
      [30.2, 0.86],
      [29.85, 0.7],
      [29.55, 0.74],
    ];

    ribbon(
      line.map(([x, z], k) => {
        const n = line[Math.min(k + 1, line.length - 1)];
        const p = line[Math.max(k - 1, 0)];
        const dx = n[0] - p[0];
        const dz = n[1] - p[1];
        const len = Math.hypot(dx, dz) || 1;

        return {
          p: [x, Y + 0.001, z] as V3,
          w: 0.06 * (1 - k / (line.length + 1)),
          side: [-dz / len, 0, dx / len] as V3,
        };
      }),
      0.75,
    );
  }

  // (The creature's prints walking out of it are their own mesh: see
  // footprintMaps.)

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("local", new THREE.Float32BufferAttribute(loc, 2));
  geometry.setAttribute("strength", new THREE.Float32BufferAttribute(str, 1));
  geometry.setIndex(idx);

  return geometry;
}

// ------------------------------------------------------------------ prints

/** Pixels across one print in the atlas, and the atlas's tiles (4 by 2). */
const PRINT_PX = 192;

/** Smooth value noise on a plane, 0..1 (for ragged edges and grit). */
function valueNoise(x: number, y: number, seed: number): number {
  const h = (i: number, j: number): number => {
    const s = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;

    return s - Math.floor(s);
  };
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = h(i, j) * (1 - ux) + h(i + 1, j) * ux;
  const b = h(i, j + 1) * (1 - ux) + h(i + 1, j + 1) * ux;

  return a * (1 - uy) + b * uy;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);

  return t * t * (3 - 2 * t);
};

/**
 * The depth of one print at (u, v) metres from its middle (v forward, toward
 * the toes; a left foot), 0 the floor's level, 1 the deepest. Not a human foot
 * and not a bird's: a broad, flat-bottomed weight-bearing pad pressed deep at
 * the heel, a shallower mid-pad, four uneven toes splayed irregularly, long
 * curved claws gouged deepest at their tips, a dewclaw scraped at the side.
 * Shape 2 is a stumble (deeper, splayed, the concrete cracked round it, a
 * slide behind); shape 3 is claws dragged.
 */
function printDepth(shape: number, u: number, v: number): number {
  const seed = shape * 7.3 + 1.1;
  // Ragged edges: every outline wobbles.
  const ragged = (valueNoise(u * 22 + seed, v * 22, seed) - 0.5) * 0.3;
  const pad = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rot: number,
    depth: number,
  ): number => {
    const du = u - cx;
    const dv = v - cy;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const a = (du * c + dv * s) / rx;
    const b = (-du * s + dv * c) / ry;
    const q = Math.sqrt(a * a + b * b) * (1 + ragged);

    return depth * smooth(0, 0.32, 1 - q);
  };
  /** A claw's gouge from (x0, y0) along `angle` (from +u), curving by `bend`. */
  const claw = (
    x0: number,
    y0: number,
    angle: number,
    length: number,
    bend: number,
    depth: number,
  ): number => {
    let best = 1e9;
    let at = 0;
    const steps = 10;
    let px = x0;
    let py = y0;

    // Quick reject: nowhere near it.
    if (Math.hypot(u - x0, v - y0) > length + 0.05) return 0;

    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const a = angle + bend * t;
      const qx = px + Math.cos(a) * (length / steps);
      const qy = py + Math.sin(a) * (length / steps);
      // Distance to this short segment.
      const sx = qx - px;
      const sy = qy - py;
      const w = Math.max(
        0,
        Math.min(1, ((u - px) * sx + (v - py) * sy) / (sx * sx + sy * sy)),
      );
      const d = Math.hypot(u - (px + sx * w), v - (py + sy * w));

      if (d < best) {
        best = d;
        at = (k - 1 + w) / steps;
      }

      px = qx;
      py = qy;
    }

    // Thick at the root (where it leaves the toe), tapering to the point.
    const width = 0.024 * (1 - at) ** 1.3 + 0.005;

    return depth * (0.55 + 0.45 * at) * smooth(0, 0.65, 1 - best / width);
  };
  const crack = (angle: number, length: number, k: number): number => {
    const x0 = Math.cos(angle) * 0.14;
    const y0 = -0.04 + Math.sin(angle) * 0.14;
    const jag = angle + (valueNoise(k * 3.1, seed, seed) - 0.5) * 0.6;

    return claw(x0, y0, jag, length, (valueNoise(k, seed * 2, 1) - 0.5) * 1.4, 0.4);
  };

  let d = 0;

  if (shape === 3) {
    // Claws dragged: the toes caught at the front, four long gouges pulled
    // back along the floor behind them, a shallow smear between.
    for (const [x, y] of [
      [-0.13, 0.36],
      [-0.04, 0.42],
      [0.06, 0.41],
      [0.15, 0.33],
    ]) {
      d = Math.max(d, pad(x, y, 0.045, 0.06, 0, 0.75));
      d = Math.max(d, claw(x, y - 0.04, -Math.PI / 2 + x * 0.6, 0.62 + x, x * 0.5, 0.85));
    }

    d = Math.max(d, pad(0.01, 0.05, 0.13, 0.32, 0.05, 0.22));

    return Math.min(d, 1);
  }

  const deep = shape === 2;
  const wide = deep ? 1.15 : 1;
  const flip = shape === 1 ? -1 : 1;

  // The heel pad, pressed deepest; the mid-pad shallower; a pad lobe.
  d = Math.max(d, pad(0.02 * flip, -0.15, 0.13 * wide, 0.12, 0.1 * flip, deep ? 1 : 0.92));
  d = Math.max(d, pad(0, -0.01, 0.15 * wide, 0.105, -0.15 * flip, deep ? 0.7 : 0.58));
  d = Math.max(d, pad(0.1 * flip, 0.02, 0.07, 0.09, 0.4 * flip, 0.52));

  // Four toes, each its own size, splayed unevenly, and a claw from each.
  const toes: Array<[number, number, number, number, number, number]> =
    shape === 1
      ? [
          [-0.17, 0.1, 0.05, 0.06, 0.62, 0.15],
          [-0.05, 0.2, 0.055, 0.07, 0.2, 0.14],
          [0.07, 0.17, 0.045, 0.06, -0.18, 0.1],
          [0.17, 0.09, 0.04, 0.05, -0.62, 0.08],
        ]
      : [
          [-0.15, 0.13, 0.05, 0.065, 0.5, 0.12],
          [-0.06, 0.19, 0.045, 0.06, 0.15, 0.14],
          [0.05, 0.21, 0.05, 0.068, -0.08, 0.13],
          [0.155, 0.12, 0.04, 0.055, -0.55, 0.085],
        ];

  toes.forEach(([x, y, rx, ry, turn, length], k) => {
    const tx = x * wide;
    const ty = y * (deep ? 1.08 : 1);
    const dir = Math.PI / 2 + turn * (deep ? 1.3 : 1);
    const toeDepth = (deep ? 0.95 : 0.8) - k * 0.04;

    // The toe, long along its own line, and a shallow web joining it to
    // the pad (a foot, not a pad with dots round it).
    d = Math.max(d, pad(tx, ty, rx * 1.05, ry * 1.25, -turn, toeDepth));
    d = Math.max(
      d,
      pad(tx * 0.55, ty * 0.5 + 0.02, rx * 1.2, ry * 1.1, -turn * 0.6, 0.34),
    );
    // The claw out of the toe's end, rooted inside it.
    d = Math.max(
      d,
      claw(
        tx + Math.cos(dir) * ry * 0.75,
        ty + Math.sin(dir) * ry * 0.75,
        dir,
        length * (deep ? 1.25 : 0.9),
        turn * 0.5,
        1,
      ),
    );
  });

  // The dewclaw, scraped at the outer side behind the toes.
  d = Math.max(d, claw(0.17 * flip, -0.04, flip > 0 ? -0.35 : Math.PI + 0.35, 0.07, 0.3 * flip, 0.6));

  if (deep) {
    // Cracks out of the concrete round it, and a slide behind the heel.
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + valueNoise(k, 3, 3);

      d = Math.max(d, crack(a, 0.1 + valueNoise(k, 7, 7) * 0.16, k));
    }

    d = Math.max(d, pad(0, -0.3, 0.09, 0.14, 0, 0.3));
  }

  // Wrinkled, uneven bottom: skin and weight pressed it unevenly.
  const folds = valueNoise(u * 48 + seed, v * 48, seed + 3);

  return Math.min(d * (0.84 + 0.2 * folds), 1);
}

/**
 * The prints' textures, 4 shapes by dry / with Venom left in them: colour
 * (with alpha), normals, roughness and a faint glow. The heightfield is
 * the depth field, with a raised lip of crushed concrete round each print
 * (where the depth, blurred, is more than the depth itself); the lit
 * material then shades every dent and catches every rim, so the prints
 * read in the dark as impressions, not as painted marks.
 */
function footprintMaps(): {
  map: THREE.DataTexture;
  normal: THREE.DataTexture;
  rough: THREE.DataTexture;
  glow: THREE.DataTexture;
} {
  const T = PRINT_PX;
  const W = T * 4;
  const H = T * 2;
  const color = new Uint8Array(W * H * 4);
  const normal = new Uint8Array(W * H * 4);
  const rough = new Uint8Array(W * H * 4);
  const glow = new Uint8Array(W * H * 4);

  for (let shape = 0; shape < 4; shape++) {
    // A print's tile spans 0.7 m square; the drag 0.5 by 1.0.
    const hu = shape === 3 ? 0.25 : 0.35;
    const hv = shape === 3 ? 0.5 : 0.35;
    const depth = new Float32Array(T * T);

    for (let j = 0; j < T; j++) {
      for (let i = 0; i < T; i++) {
        const u = ((i + 0.5) / T - 0.5) * 2 * hu;
        const v = ((j + 0.5) / T - 0.5) * 2 * hv;

        depth[j * T + i] = printDepth(shape, u, v);
      }
    }

    // The lip: the depth blurred (a box, both ways), less the depth.
    const blur = (src: Float32Array, r: number): Float32Array => {
      const at = (n: number): number => Math.min(T - 1, Math.max(0, n));
      const a = new Float32Array(T * T);
      const b = new Float32Array(T * T);

      for (let j = 0; j < T; j++) {
        for (let i = 0; i < T; i++) {
          let sum = 0;

          for (let k = -r; k <= r; k++) sum += src[j * T + at(i + k)];

          a[j * T + i] = sum / (2 * r + 1);
        }
      }

      for (let j = 0; j < T; j++) {
        for (let i = 0; i < T; i++) {
          let sum = 0;

          for (let k = -r; k <= r; k++) sum += a[at(j + k) * T + i];

          b[j * T + i] = sum / (2 * r + 1);
        }
      }

      return b;
    };
    const wide = blur(depth, 7);
    const height = new Float32Array(T * T);
    const lipOf = new Float32Array(T * T);

    for (let k = 0; k < T * T; k++) {
      const lip = Math.max(0, wide[k] * 1.5 - depth[k]) * (1 - depth[k]);

      lipOf[k] = Math.min(1, lip * 2.2);
      height[k] = -depth[k] * 0.035 + lipOf[k] * 0.01;
    }

    const px = (2 * hu) / T;
    const py = (2 * hv) / T;

    for (let residue = 0; residue < 2; residue++) {
      for (let j = 0; j < T; j++) {
        for (let i = 0; i < T; i++) {
          const k = j * T + i;
          const D = depth[k];
          const lip = lipOf[k];
          const u = ((i + 0.5) / T - 0.5) * 2 * hu;
          const v = ((j + 0.5) / T - 0.5) * 2 * hv;
          const grit = valueNoise(u * 140, v * 140, shape + 5) - 0.5;
          // Venom pooled in the deepest parts, patchy, a film round it.
          // (Only the deepest parts hold any: the print's shape still reads.)
          const pooled = residue
            ? smooth(0.68, 0.95, D + (valueNoise(u * 30, v * 30, 9) - 0.5) * 0.25) * 0.85
            : 0;
          const film = residue ? smooth(0.25, 0.6, D) * 0.35 : 0;
          const wet = Math.max(pooled, film);
          // Packed dark grime in the dent, crushed pale concrete on the lip.
          let r = 54 - 32 * D + grit * 16;
          let g = 55 - 32 * D + grit * 16;
          let b = 51 - 30 * D + grit * 14;

          r = r * (1 - lip) + (100 + grit * 20) * lip;
          g = g * (1 - lip) + (100 + grit * 20) * lip;
          b = b * (1 - lip) + (93 + grit * 18) * lip;
          r = r * (1 - pooled) + 10 * pooled;
          g = g * (1 - pooled) + 40 * pooled;
          b = b * (1 - pooled) + 19 * pooled;

          // Soft at the tile's edge, and nothing where the floor is untouched.
          const edge =
            smooth(0, 0.08, Math.min(i, T - 1 - i) / T) *
            smooth(0, 0.08, Math.min(j, T - 1 - j) / T);
          const alpha =
            Math.min(1, D * 3.2 + lip * 1.4 + Math.max(0, grit) * 0.15 * smooth(0.0, 0.2, wide[k])) *
            edge;

          // Normals from the heightfield (tangent space: x along u, y along v).
          const hx =
            (height[j * T + Math.min(T - 1, i + 1)] - height[j * T + Math.max(0, i - 1)]) /
            (2 * px);
          const hy =
            (height[Math.min(T - 1, j + 1) * T + i] - height[Math.max(0, j - 1) * T + i]) /
            (2 * py);
          const nl = Math.hypot(hx, hy, 1);
          const o = ((residue * T + j) * W + shape * T + i) * 4;

          color[o] = Math.max(0, Math.min(255, r));
          color[o + 1] = Math.max(0, Math.min(255, g));
          color[o + 2] = Math.max(0, Math.min(255, b));
          color[o + 3] = Math.round(alpha * 245);
          normal[o] = Math.round((-hx / nl) * 127.5 + 127.5);
          normal[o + 1] = Math.round((-hy / nl) * 127.5 + 127.5);
          normal[o + 2] = Math.round((1 / nl) * 127.5 + 127.5);
          normal[o + 3] = 255;
          rough[o] = 0;
          rough[o + 1] = Math.round((0.93 - 0.68 * wet) * 255);
          rough[o + 2] = 0;
          rough[o + 3] = 255;
          glow[o] = Math.round(10 * pooled * D);
          glow[o + 1] = Math.round(70 * pooled * D);
          glow[o + 2] = Math.round(26 * pooled * D);
          glow[o + 3] = 255;
        }
      }
    }
  }

  const make = (data: Uint8Array, srgb: boolean): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);

    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = 4;
    t.needsUpdate = true;

    return t;
  };

  return {
    map: make(color, true),
    normal: make(normal, false),
    rough: make(rough, false),
    glow: make(glow, true),
  };
}

// ------------------------------------------------------------------ paper

/** The cells of the label and paper atlas (4 by 4, 256 px each). */
const CELL = {
  biohazard: [0, 0],
  toxic: [1, 0],
  waste: [2, 0],
  plate: [3, 0],
  tape: [0, 1],
  report: [1, 1],
  chart: [2, 1],
  intake: [3, 1],
  notes: [0, 2],
  photoTube: [1, 2],
  photoVials: [2, 2],
  blueprint: [3, 2],
} as const;

type CellName = keyof typeof CELL;

/** A cell's UV rectangle [u0, v0, u1, v1] (v up). */
function uvOf(name: CellName, inset = 0.004): [number, number, number, number] {
  const [cx, cy] = CELL[name];

  return [
    cx / 4 + inset,
    1 - (cy + 1) / 4 + inset,
    (cx + 1) / 4 - inset,
    1 - cy / 4 - inset,
  ];
}

/** The biohazard trefoil (as the signs draw it). */
function trefoil(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  ink: string,
  paper: string,
): void {
  const lobe = r * 0.56;

  g.fillStyle = ink;

  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + (k * TAU) / 3;

    g.beginPath();
    g.arc(cx + Math.cos(a) * r * 0.44, cy + Math.sin(a) * r * 0.44, lobe, 0, TAU);
    g.fill();
  }

  g.fillStyle = paper;

  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + (k * TAU) / 3;

    g.beginPath();
    g.arc(cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6, lobe * 0.72, 0, TAU);
    g.fill();
  }

  g.beginPath();
  g.arc(cx, cy, r * 0.14, 0, TAU);
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = r * 0.1;

  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + Math.PI / 3 + (k * TAU) / 3;

    g.beginPath();
    g.arc(cx, cy, r * 0.5, a - 0.62, a + 0.62);
    g.stroke();
  }
}

/** Old paper: yellowed, foxed, a fold line, grime at an edge. */
function paper(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  random: () => number,
  tint = "#cdc3a2",
): void {
  g.fillStyle = tint;
  g.fillRect(x, y, w, h);

  for (let k = 0; k < 10; k++) {
    g.fillStyle = `rgba(120, 90, 40, ${0.05 + random() * 0.1})`;
    g.beginPath();
    g.arc(x + random() * w, y + random() * h, 3 + random() * 14, 0, TAU);
    g.fill();
  }

  const grime = g.createLinearGradient(x, y + h, x, y + h * 0.6);

  grime.addColorStop(0, "rgba(60, 48, 30, 0.35)");
  grime.addColorStop(1, "rgba(60, 48, 30, 0)");
  g.fillStyle = grime;
  g.fillRect(x, y, w, h);
  g.fillStyle = "rgba(90, 70, 40, 0.18)";
  g.fillRect(x, y + h * 0.48, w, 2);
}

function lines(
  g: CanvasRenderingContext2D,
  list: string[],
  x: number,
  y: number,
  step: number,
  font: string,
  color: string,
  maxW?: number,
): void {
  g.font = font;
  g.fillStyle = color;
  g.textAlign = "left";
  g.textBaseline = "alphabetic";

  list.forEach((s, k) => g.fillText(s, x, y + k * step, maxW));
}

/** Rips a ragged corner or edge out of what is drawn (it shows the board). */
function tear(
  g: CanvasRenderingContext2D,
  points: Array<[number, number]>,
): void {
  g.save();
  g.globalCompositeOperation = "destination-out";
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);

  for (const [x, y] of points.slice(1)) g.lineTo(x, y);

  g.closePath();
  g.fill();
  g.restore();
}

/** The atlas of labels, tape and loose papers (lit like everything else). */
function paperAtlas(random: () => number): THREE.Texture | null {
  const c = canvas2d(1024, 1024);

  if (!c) return null;

  const { canvas, g } = c;
  const S = 256;
  const at = (name: CellName): [number, number] => [
    CELL[name][0] * S,
    CELL[name][1] * S,
  ];

  // Biohazard label: yellow, the trefoil, the word on a black band.
  {
    const [x, y] = at("biohazard");

    g.fillStyle = "#b8992c";
    g.fillRect(x + 6, y + 6, S - 12, S - 12);
    trefoil(g, x + S / 2, y + S * 0.42, S * 0.3, "#16171a", "#b8992c");
    g.fillStyle = "#16171a";
    g.fillRect(x + 6, y + S * 0.76, S - 12, S * 0.2);
    g.font = `46px ${STENCIL}`;
    g.fillStyle = "#b8992c";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("BIOHAZARD", x + S / 2, y + S * 0.865, S - 30);
  }

  // Toxic label: a diamond, a skull and bones, TOXIC under it.
  {
    const [x, y] = at("toxic");
    const cx = x + S / 2;
    const cy = y + S * 0.42;

    g.fillStyle = "#d8d4c4";
    g.fillRect(x + 6, y + 6, S - 12, S - 12);
    g.save();
    g.translate(cx, cy);
    g.rotate(Math.PI / 4);
    g.fillStyle = "#16171a";
    g.fillRect(-72, -72, 144, 144);
    g.fillStyle = "#c86a1e";
    g.fillRect(-64, -64, 128, 128);
    g.restore();
    g.fillStyle = "#16171a";
    g.beginPath();
    g.ellipse(cx, cy - 12, 26, 28, 0, 0, TAU);
    g.fill();
    g.fillRect(cx - 14, cy + 8, 28, 16);
    g.fillStyle = "#c86a1e";

    for (const dx of [-10, 10]) {
      g.beginPath();
      g.arc(cx + dx, cy - 12, 7, 0, TAU);
      g.fill();
    }

    g.strokeStyle = "#16171a";
    g.lineWidth = 9;
    g.lineCap = "round";

    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(cx - 40, cy + 30 + s * -10);
      g.lineTo(cx + 40, cy + 30 + s * 10);
      g.stroke();
    }

    g.font = `44px ${STENCIL}`;
    g.fillStyle = "#16171a";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("TOXIC", cx, y + S * 0.88, S - 30);
  }

  // The waste sticker: GCW's, a green stripe.
  {
    const [x, y] = at("waste");

    g.fillStyle = "#cfcbbb";
    g.fillRect(x + 8, y + 30, S - 16, S - 60);
    g.fillStyle = "#2b5236";
    g.fillRect(x + 8, y + 30, S - 16, 50);
    g.font = `40px ${STENCIL}`;
    g.fillStyle = "#cfcbbb";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("V-6 COMPOUND", x + S / 2, y + 56, S - 30);
    g.fillStyle = "#16171a";
    g.font = `34px ${STENCIL}`;
    g.fillText("CONTAMINATED WASTE", x + S / 2, y + 112, S - 30);
    g.font = `22px ${TYPE}`;
    g.fillText("DO NOT OPEN - DO NOT HEAT", x + S / 2, y + 150, S - 30);
    g.fillText("GOTHAM CHEMICAL WORKS", x + S / 2, y + 182, S - 30);
    g.fillText("LOT B2-0447", x + S / 2, y + 206, S - 30);
  }

  // The tube's plate: stamped steel.
  {
    const [x, y] = at("plate");

    g.fillStyle = "#7d837c";
    g.fillRect(x + 4, y + 50, S - 8, S - 100);
    g.strokeStyle = "#3a3e3c";
    g.lineWidth = 4;
    g.strokeRect(x + 12, y + 58, S - 24, S - 116);
    g.font = `36px ${STENCIL}`;
    g.fillStyle = "#22262a";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("CONTAINMENT UNIT C-1", x + S / 2, y + 88, S - 40);
    g.font = `20px ${TYPE}`;
    g.fillText("SUBJECT ISOLATION", x + S / 2, y + 122, S - 40);
    g.fillText("RATED 300 BAR / 9 TON", x + S / 2, y + 146, S - 40);
    g.fillText("GCW-B2  1987", x + S / 2, y + 170, S - 40);

    for (const [bx, by] of [
      [x + 22, y + 66],
      [x + S - 22, y + 66],
      [x + 22, y + S - 66],
      [x + S - 22, y + S - 66],
    ]) {
      g.fillStyle = "#4a3020";
      g.beginPath();
      g.arc(bx, by, 5, 0, TAU);
      g.fill();
    }
  }

  // Hazard tape: faded ochre with black diagonals, dirty (years old: clean
  // bright yellow in the chamber marks only what can be searched).
  {
    const [x, y] = at("tape");

    g.fillStyle = "#857b50";
    g.fillRect(x, y, S, S);
    g.fillStyle = "#17181a";

    for (let k = -S; k < S * 2; k += 36) {
      g.beginPath();
      g.moveTo(x + k, y + S);
      g.lineTo(x + k + 18, y + S);
      g.lineTo(x + k + 18 + S, y);
      g.lineTo(x + k + S, y);
      g.fill();
    }

    g.fillStyle = "rgba(60, 50, 30, 0.35)";

    for (let k = 0; k < 30; k++) {
      g.fillRect(x + random() * S, y + random() * S, 4 + random() * 30, 2 + random() * 10);
    }
  }

  // The incident report, typed.
  {
    const [x, y] = at("report");

    paper(g, x + 8, y + 4, S - 16, S - 8, random);
    lines(
      g,
      ["GCW  B2  INCIDENT REPORT", "", "UNIT: C-1   SUBJ: B-01", "TIME: 03:12", "", "SUBJECT RESISTED", "SEDATION AT 9cc.", "RESTRAINTS 3,4", "FAILED. GLASS", "FAILED.", "", "ALL STAFF TO", "LEVEL 1. SEAL B2."],
      x + 20,
      y + 30,
      17,
      `bold 15px ${TYPE}`,
      "#2a2620",
      S - 40,
    );
    g.strokeStyle = "rgba(30, 60, 120, 0.7)";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x + 30, y + 236);
    g.bezierCurveTo(x + 70, y + 220, x + 100, y + 248, x + 150, y + 230);
    g.stroke();
  }

  // The dosage chart: a curve climbing, a red-brown pen line past "LIMIT".
  {
    const [x, y] = at("chart");

    paper(g, x + 8, y + 4, S - 16, S - 8, random, "#d4ccb0");
    lines(g, ["DOSE / RESPONSE  V-6"], x + 22, y + 30, 16, `bold 15px ${TYPE}`, "#2a2620");
    g.strokeStyle = "#2a2620";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x + 30, y + 50);
    g.lineTo(x + 30, y + 220);
    g.lineTo(x + 230, y + 220);
    g.stroke();
    g.strokeStyle = "rgba(40, 40, 40, 0.25)";
    g.lineWidth = 1;

    for (let k = 1; k < 8; k++) {
      g.beginPath();
      g.moveTo(x + 30, y + 220 - k * 22);
      g.lineTo(x + 230, y + 220 - k * 22);
      g.stroke();
    }

    g.strokeStyle = "#1e3a6a";
    g.lineWidth = 3;
    g.beginPath();

    for (let k = 0; k <= 20; k++) {
      const px = x + 30 + k * 10;
      const py = y + 215 - Math.pow(k / 20, 2.2) * 150;

      if (k === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }

    g.stroke();
    g.strokeStyle = "#6a2a20";
    g.setLineDash([6, 5]);
    g.beginPath();
    g.moveTo(x + 30, y + 92);
    g.lineTo(x + 230, y + 92);
    g.stroke();
    g.setLineDash([]);
    g.font = `16px ${HAND}`;
    g.fillStyle = "#6a2a20";
    g.fillText("LIMIT?", x + 160, y + 86);
    g.fillText("he wants more", x + 60, y + 246);
  }

  // The intake form: a box for a photo (a dark head and shoulders), fields.
  {
    const [x, y] = at("intake");

    paper(g, x + 8, y + 4, S - 16, S - 8, random, "#d2cdb8");
    lines(g, ["SUBJECT INTAKE  B-01"], x + 20, y + 28, 16, `bold 15px ${TYPE}`, "#2a2620");
    g.fillStyle = "#3a3a36";
    g.fillRect(x + 22, y + 44, 80, 96);
    g.fillStyle = "#16171a";
    g.beginPath();
    g.ellipse(x + 62, y + 82, 20, 24, 0, 0, TAU);
    g.fill();
    g.fillRect(x + 30, y + 108, 64, 32);
    lines(
      g,
      ["HT  2.03 m", "WT  142 kg", "AGE  ??", "ORIGIN: SANTA", "  PRISON TRANSFER", "BLOOD: O-NEG"],
      x + 112,
      y + 62,
      18,
      `13px ${TYPE}`,
      "#2a2620",
      S - 124,
    );
    lines(g, ["CONSENT: ---------", "WITNESS: --------"], x + 22, y + 182, 22, `14px ${TYPE}`, "#2a2620");
    g.font = `22px ${HAND}`;
    g.fillStyle = "#6a2a20";
    g.fillText("APPROVED", x + 110, y + 236);
  }

  // Handwritten notes and a formula.
  {
    const [x, y] = at("notes");

    paper(g, x + 8, y + 4, S - 16, S - 8, random, "#d8d2b4");
    g.strokeStyle = "rgba(60, 90, 140, 0.35)";
    g.lineWidth = 1;

    for (let k = 0; k < 11; k++) {
      g.beginPath();
      g.moveTo(x + 10, y + 30 + k * 20);
      g.lineTo(x + S - 10, y + 30 + k * 20);
      g.stroke();
    }

    lines(
      g,
      ["V-6: C17 H24 N4 O3", "+ 2 HCl  -> salt", "4cc/h -> 12cc/h", "mass +31% wk 3", "rage on withdrawal", "NEVER below 6cc", "glass will not hold"],
      x + 16,
      y + 46,
      20,
      `16px ${HAND}`,
      "#22305a",
      S - 30,
    );
    tear(g, [
      [x + S - 8, y + S - 4],
      [x + S - 70, y + S - 4],
      [x + S - 50, y + S - 20],
      [x + S - 32, y + S - 14],
      [x + S - 8, y + S - 60],
    ]);
  }

  // Two photographs: the tube with a big dark figure in it; vials.
  {
    const [x, y] = at("photoTube");

    g.fillStyle = "#e4e0d4";
    g.fillRect(x + 20, y + 10, S - 40, S - 20);
    g.fillStyle = "#1c2420";
    g.fillRect(x + 30, y + 20, S - 60, S - 70);
    g.fillStyle = "rgba(60, 140, 70, 0.55)";
    g.fillRect(x + 80, y + 30, 96, 150);
    g.fillStyle = "#0c100e";
    g.beginPath();
    g.ellipse(x + 128, y + 62, 14, 16, 0, 0, TAU);
    g.fill();
    g.beginPath();
    g.moveTo(x + 92, y + 80);
    g.lineTo(x + 164, y + 80);
    g.lineTo(x + 152, y + 130);
    g.lineTo(x + 146, y + 178);
    g.lineTo(x + 110, y + 178);
    g.lineTo(x + 104, y + 130);
    g.closePath();
    g.fill();
    g.strokeStyle = "#8a948a";
    g.lineWidth = 4;
    g.strokeRect(x + 78, y + 28, 100, 154);
    g.font = `18px ${HAND}`;
    g.fillStyle = "#2a2620";
    g.fillText("wk 6", x + 34, y + 236);
  }

  {
    const [x, y] = at("photoVials");

    g.fillStyle = "#e4e0d4";
    g.fillRect(x + 20, y + 10, S - 40, S - 20);
    g.fillStyle = "#2a2a26";
    g.fillRect(x + 30, y + 20, S - 60, S - 70);

    for (let k = 0; k < 5; k++) {
      const vx = x + 52 + k * 34;

      g.fillStyle = "rgba(170, 180, 170, 0.5)";
      g.fillRect(vx, y + 70, 22, 100);
      g.fillStyle = `rgba(50, ${120 + k * 20}, 60, 0.8)`;
      g.fillRect(vx + 2, y + 120 - k * 8, 18, 48 + k * 8);
    }

    g.font = `18px ${HAND}`;
    g.fillStyle = "#2a2620";
    g.fillText("batch 7 - stable?", x + 34, y + 236);
  }

  // A blueprint scrap: the tube in section.
  {
    const [x, y] = at("blueprint");

    g.fillStyle = "#2c4a72";
    g.fillRect(x + 10, y + 10, S - 20, S - 20);
    g.strokeStyle = "rgba(210, 225, 240, 0.85)";
    g.lineWidth = 2;
    g.strokeRect(x + 80, y + 40, 96, 150);
    g.strokeRect(x + 66, y + 190, 124, 26);
    g.strokeRect(x + 70, y + 26, 116, 14);
    g.beginPath();
    g.moveTo(x + 128, y + 40);
    g.lineTo(x + 128, y + 190);
    g.stroke();
    g.font = `14px ${TYPE}`;
    g.fillStyle = "rgba(210, 225, 240, 0.9)";
    g.fillText("C-1 SECTION A-A", x + 24, y + 236);
    g.fillText("GLASS 28mm", x + 186, y + 110, 60);
    tear(g, [
      [x + 10, y + 10],
      [x + 90, y + 10],
      [x + 60, y + 30],
      [x + 30, y + 26],
      [x + 10, y + 60],
    ]);
  }

  const texture = new THREE.CanvasTexture(canvas);

  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  return texture;
}

/**
 * The research board: an anatomical study of a huge man (an original
 * drawing: skeleton inside, the muscles over it, notes on what the compound
 * did to each), notes and formulas, photographs strung together, warnings.
 */
function boardTexture(random: () => number): THREE.Texture | null {
  const W = 1024;
  const H = 672;
  const c = canvas2d(W, H);

  if (!c) return null;

  const { canvas, g } = c;

  // Cork, stained and grimy.
  g.fillStyle = "#5e4630";
  g.fillRect(0, 0, W, H);

  for (let k = 0; k < 2600; k++) {
    g.fillStyle = `rgba(${random() < 0.5 ? "30,20,12" : "140,110,70"}, ${0.15 + random() * 0.2})`;
    g.fillRect(random() * W, random() * H, 1 + random() * 3, 1 + random() * 3);
  }

  const damp = g.createRadialGradient(W * 0.8, H, 10, W * 0.8, H, 360);

  damp.addColorStop(0, "rgba(20, 14, 8, 0.6)");
  damp.addColorStop(1, "rgba(20, 14, 8, 0)");
  g.fillStyle = damp;
  g.fillRect(0, 0, W, H);

  const pin = (x: number, y: number, color = "#c8b040"): void => {
    g.fillStyle = "rgba(0, 0, 0, 0.4)";
    g.beginPath();
    g.arc(x + 3, y + 3, 6, 0, TAU);
    g.fill();
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, 6, 0, TAU);
    g.fill();
  };
  const sheet = (
    x: number,
    y: number,
    w: number,
    h: number,
    rot: number,
    draw: () => void,
    tint?: string,
  ): void => {
    g.save();
    g.translate(x + w / 2, y + h / 2);
    g.rotate(rot);
    g.translate(-w / 2, -h / 2);
    g.fillStyle = "rgba(0, 0, 0, 0.35)";
    g.fillRect(5, 6, w, h);
    paper(g, 0, 0, w, h, random, tint);
    draw();
    g.restore();
  };

  // ---- The anatomical study, big, on the left.
  sheet(24, 18, 390, 636, -0.018, () => {
    const ink = "rgba(70, 38, 26, 0.9)";
    const x0 = 195;
    const s = 1.0;
    const X = (v: number): number => x0 + v * s;
    const Yp = (v: number): number => v * s;

    g.font = `bold 15px ${TYPE}`;
    g.fillStyle = "#2a2018";
    g.fillText("SUBJECT B-01  MUSCULOSKELETAL", 16, 26);
    g.fillText("RESPONSE TO V-6  (WK 9)", 16, 44);

    // The muscle masses: filled faintly, outlined in ink.
    g.strokeStyle = ink;
    g.lineWidth = 2;
    const mass = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      rot = 0,
    ): void => {
      g.fillStyle = "rgba(150, 70, 52, 0.18)";
      g.beginPath();
      g.ellipse(X(cx), Yp(cy), rx * s, ry * s, rot, 0, TAU);
      g.fill();
      g.stroke();
      // Fibre hatching across it.
      g.save();
      g.clip();
      g.strokeStyle = "rgba(90, 40, 28, 0.35)";
      g.lineWidth = 1;

      for (let k = -rx * 2; k < rx * 2; k += 5) {
        g.beginPath();
        g.moveTo(X(cx + k), Yp(cy - ry));
        g.lineTo(X(cx + k + ry * 0.6 * Math.cos(rot + 0.6)), Yp(cy + ry));
        g.stroke();
      }

      g.restore();
      g.strokeStyle = ink;
      g.lineWidth = 2;
    };

    // Traps: the slopes from the neck to the shoulders.
    g.fillStyle = "rgba(150, 70, 52, 0.18)";
    g.beginPath();
    g.moveTo(X(-20), Yp(140));
    g.quadraticCurveTo(X(-60), Yp(150), X(-100), Yp(180));
    g.lineTo(X(100), Yp(180));
    g.quadraticCurveTo(X(60), Yp(150), X(20), Yp(140));
    g.closePath();
    g.fill();
    g.stroke();

    for (const sd of [-1, 1]) {
      mass(sd * 102, 205, 34, 40, sd * 0.3);
      mass(sd * 44, 226, 48, 30, sd * -0.15);
      mass(sd * 126, 268, 24, 40, sd * 0.1);
      mass(sd * 136, 340, 19, 44, sd * 0.06);
      mass(sd * 40, 430, 38, 74, sd * 0.06);
      mass(sd * 36, 548, 24, 46, sd * -0.04);
      // The lats down to the waist.
      g.beginPath();
      g.moveTo(X(sd * 82), Yp(236));
      g.quadraticCurveTo(X(sd * 80), Yp(300), X(sd * 52), Yp(352));
      g.stroke();
      // Hands and feet.
      g.beginPath();
      g.ellipse(X(sd * 140), Yp(398), 14, 20, 0, 0, TAU);
      g.stroke();
      g.beginPath();
      g.ellipse(X(sd * 40), Yp(604), 22, 9, 0, 0, TAU);
      g.stroke();
    }

    // The abdomen: six blocks.
    for (const sd of [-1, 1]) {
      for (let r = 0; r < 3; r++) {
        g.strokeRect(X(sd > 0 ? 3 : -31), Yp(262 + r * 28), 28 * s, 24 * s);
      }
    }

    // Neck and head.
    g.beginPath();
    g.moveTo(X(-18), Yp(130));
    g.lineTo(X(-22), Yp(150));
    g.moveTo(X(18), Yp(130));
    g.lineTo(X(22), Yp(150));
    g.stroke();
    g.beginPath();
    g.ellipse(X(0), Yp(102), 26, 32, 0, 0, TAU);
    g.stroke();

    // The skeleton inside, finer: skull, spine, ribs, pelvis, long bones.
    g.strokeStyle = "rgba(30, 24, 20, 0.85)";
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(X(0), Yp(98), 19, Math.PI * 0.95, Math.PI * 2.05);
    g.stroke();

    for (const sd of [-1, 1]) {
      g.beginPath();
      g.arc(X(sd * 8), Yp(98), 5, 0, TAU);
      g.stroke();
    }

    g.beginPath();
    g.moveTo(X(0), Yp(140));
    g.lineTo(X(0), Yp(370));
    g.stroke();

    for (let k = 0; k < 16; k++) {
      g.beginPath();
      g.moveTo(X(-4), Yp(146 + k * 14));
      g.lineTo(X(4), Yp(146 + k * 14));
      g.stroke();
    }

    for (let k = 0; k < 7; k++) {
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.ellipse(X(0), Yp(198 + k * 13), 50 - k * 2, 9, 0, sd > 0 ? 0 : Math.PI, sd > 0 ? Math.PI : TAU);
        g.stroke();
      }
    }

    g.beginPath();
    g.moveTo(X(-44), Yp(362));
    g.quadraticCurveTo(X(0), Yp(410), X(44), Yp(362));
    g.quadraticCurveTo(X(30), Yp(380), X(0), Yp(386));
    g.quadraticCurveTo(X(-30), Yp(380), X(-44), Yp(362));
    g.stroke();

    for (const sd of [-1, 1]) {
      const bone = (ax: number, ay: number, bx: number, by: number): void => {
        g.beginPath();
        g.moveTo(X(sd * ax), Yp(ay));
        g.lineTo(X(sd * bx), Yp(by));
        g.stroke();
        g.beginPath();
        g.arc(X(sd * ax), Yp(ay), 3, 0, TAU);
        g.arc(X(sd * bx), Yp(by), 3, 0, TAU);
        g.stroke();
      };

      bone(10, 176, 78, 186);
      bone(96, 200, 124, 300);
      bone(124, 304, 136, 384);
      bone(130, 304, 142, 384);
      bone(30, 384, 38, 490);
      bone(34, 500, 38, 596);
      bone(42, 500, 46, 590);
      g.beginPath();
      g.arc(X(sd * 37), Yp(494), 6, 0, TAU);
      g.stroke();
    }

    // The feed tube out of the back of the skull, off to the right.
    g.strokeStyle = "rgba(40, 110, 50, 0.9)";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(X(22), Yp(100));
    g.bezierCurveTo(X(80), Yp(70), X(130), Yp(110), X(170), Yp(84));
    g.stroke();

    // Annotations: leader lines to handwritten and typed labels.
    g.strokeStyle = "rgba(30, 30, 30, 0.8)";
    g.lineWidth = 1;
    const note = (
      fx: number,
      fy: number,
      tx: number,
      ty: number,
      text: string,
      hand = true,
    ): void => {
      g.beginPath();
      g.moveTo(X(fx), Yp(fy));
      g.lineTo(X(tx), Yp(ty));
      g.stroke();
      g.font = hand ? `13px ${HAND}` : `12px ${TYPE}`;
      g.fillStyle = hand ? "#22305a" : "#2a2018";
      g.textAlign = tx < 0 ? "right" : "left";
      g.fillText(text, X(tx + (tx < 0 ? -3 : 3)), Yp(ty + 4));
      g.textAlign = "left";
    };

    note(-102, 200, -150, 160, "DELTOID +310%");
    note(-60, 160, -140, 128, "TRAPEZIUS");
    note(22, 100, 110, 60, "V-6 PORT", false);
    note(126, 268, 160, 230, "BICEPS");
    note(-40, 430, -150, 440, "QUAD +190%");
    note(37, 494, 150, 470, "patella: stress #");
    note(0, 250, 150, 300, "ribs - density +45%", false);
    note(-136, 340, -160, 300, "tendon tear?");

    // Height and weight.
    g.strokeStyle = "rgba(30, 30, 30, 0.7)";
    g.beginPath();
    g.moveTo(X(-180), Yp(70));
    g.lineTo(X(-180), Yp(612));
    g.stroke();
    g.font = `13px ${TYPE}`;
    g.fillStyle = "#2a2018";
    g.fillText("2.03 m", X(-176), Yp(340));
    g.font = `18px ${HAND}`;
    g.fillStyle = "#6a2a20";
    g.fillText("142 -> 198 kg", X(40), Yp(632));
  });
  pin(214, 22, "#3a8a4a");
  pin(36, 30);
  pin(398, 640, "#c8c8c0");

  // ---- Notes and formulas.
  sheet(436, 30, 200, 250, 0.05, () => {
    lines(
      g,
      ["V-6  (VENOM)", "C17 H24 N4 O3", "", "+ steroid base", "+ ???  (A.)", "", "absorb: 40 min", "half-life 2 h !!", "", "dependency: TOTAL"],
      14,
      34,
      21,
      `17px ${HAND}`,
      "#22305a",
      180,
    );
    // A ring of hexagons: the molecule.
    g.strokeStyle = "#22305a";
    g.lineWidth = 1.5;

    for (const [hx, hy] of [
      [150, 200],
      [176, 215],
    ]) {
      g.beginPath();

      for (let k = 0; k <= 6; k++) {
        const a = (k / 6) * TAU;

        if (k === 0) g.lineTo(hx + Math.cos(a) * 15, hy + Math.sin(a) * 15);
        else g.lineTo(hx + Math.cos(a) * 15, hy + Math.sin(a) * 15);
      }

      g.stroke();
    }
  });
  pin(536, 36);

  sheet(440, 300, 210, 210, -0.04, () => {
    lines(g, ["DOSAGE LOG  B-01"], 12, 24, 18, `bold 14px ${TYPE}`, "#2a2620");
    const rows = [
      ["wk", "cc/h", "notes"],
      ["1", "4", "stable"],
      ["3", "6", "+mass"],
      ["5", "8", "aggressive"],
      ["7", "10", "broke strap 2"],
      ["9", "12", "?? glass"],
    ];

    rows.forEach((r, k) => {
      g.font = k === 0 ? `bold 13px ${TYPE}` : `14px ${HAND}`;
      g.fillStyle = k === 0 ? "#2a2620" : "#22305a";
      g.fillText(r[0], 14, 52 + k * 24);
      g.fillText(r[1], 50, 52 + k * 24);
      g.fillText(r[2], 96, 52 + k * 24, 106);
      g.strokeStyle = "rgba(40, 40, 40, 0.3)";
      g.beginPath();
      g.moveTo(10, 58 + k * 24);
      g.lineTo(200, 58 + k * 24);
      g.stroke();
    });
    g.font = `20px ${HAND}`;
    g.fillStyle = "#6a2a20";
    g.fillText("STOP", 120, 196);
  });
  pin(546, 304, "#3a8a4a");

  // ---- Photographs (old prints, white borders), strung with thread.
  const photo = (
    x: number,
    y: number,
    rot: number,
    draw: (w: number, h: number) => void,
    caption: string,
  ): void => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.fillStyle = "rgba(0, 0, 0, 0.4)";
    g.fillRect(-60, -64, 128, 138);
    g.fillStyle = "#dcd8cc";
    g.fillRect(-64, -70, 128, 140);
    g.fillStyle = "#121614";
    g.fillRect(-56, -62, 112, 100);
    g.save();
    g.beginPath();
    g.rect(-56, -62, 112, 100);
    g.clip();
    g.translate(-56, -62);
    draw(112, 100);
    g.restore();
    g.font = `13px ${HAND}`;
    g.fillStyle = "#2a2620";
    g.fillText(caption, -54, 60, 108);
    g.restore();
  };

  photo(
    730,
    100,
    0.06,
    (w, h) => {
      // The tube, lit green, a huge figure inside.
      g.fillStyle = "#1a2a1e";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(70, 160, 80, 0.55)";
      g.fillRect(30, 8, 52, 92);
      g.fillStyle = "#070908";
      g.beginPath();
      g.ellipse(56, 26, 9, 10, 0, 0, TAU);
      g.fill();
      g.beginPath();
      g.moveTo(36, 38);
      g.lineTo(76, 38);
      g.lineTo(68, 70);
      g.lineTo(66, 100);
      g.lineTo(46, 100);
      g.lineTo(44, 70);
      g.closePath();
      g.fill();
    },
    "B-01  wk 2",
  );
  photo(
    880,
    120,
    -0.08,
    (w, h) => {
      // An X-ray: a hand's bones.
      g.fillStyle = "#0a0e10";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "rgba(200, 220, 230, 0.8)";
      g.lineWidth = 4;

      for (let k = 0; k < 4; k++) {
        g.beginPath();
        g.moveTo(40 + k * 12, 90);
        g.lineTo(34 + k * 14, 50);
        g.lineTo(30 + k * 16, 16);
        g.stroke();
      }

      g.beginPath();
      g.moveTo(32, 90);
      g.lineTo(14, 60);
      g.stroke();
    },
    "fracture healed 3 days",
  );
  photo(
    760,
    300,
    -0.05,
    (w, h) => {
      // A vial held up, glowing.
      g.fillStyle = "#202420";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(180, 190, 180, 0.6)";
      g.fillRect(48, 10, 18, 80);
      g.fillStyle = "rgba(60, 200, 80, 0.9)";
      g.fillRect(50, 40, 14, 48);
    },
    "V-6 batch 7",
  );

  // A molecule and a warning sheet, a sticky note, a torn scrap left by a
  // sheet that was ripped down.
  sheet(860, 236, 140, 170, 0.1, () => {
    g.strokeStyle = "#2a2620";
    g.lineWidth = 1.5;
    const hex = (hx: number, hy: number): void => {
      g.beginPath();

      for (let k = 0; k <= 6; k++) {
        const a = (k / 6) * TAU + Math.PI / 6;

        g.lineTo(hx + Math.cos(a) * 18, hy + Math.sin(a) * 18);
      }

      g.stroke();
    };

    hex(46, 60);
    hex(77, 78);
    hex(77, 114);
    g.font = `12px ${TYPE}`;
    g.fillStyle = "#2a2620";

    for (const [t, tx, ty] of [
      ["N", 20, 50],
      ["OH", 98, 70],
      ["NH2", 92, 140],
      ["O", 40, 92],
    ] as const) {
      g.fillText(t, tx, ty);
    }

    lines(g, ["V-6 core"], 14, 26, 14, `bold 13px ${TYPE}`, "#2a2620");
  });
  pin(930, 240);

  // Warning labels: containment level, biohazard, "do not enter alone".
  g.save();
  g.translate(660, 470);
  g.rotate(-0.03);
  g.fillStyle = "#b8992c";
  g.fillRect(0, 0, 220, 46);
  g.fillStyle = "#16171a";
  g.fillRect(0, 0, 18, 46);
  g.font = `32px ${STENCIL}`;
  g.fillText("CONTAINMENT LVL 4", 26, 36, 188);
  g.restore();

  g.save();
  g.translate(670, 530);
  g.rotate(0.04);
  g.fillStyle = "#d8d4c4";
  g.fillRect(0, 0, 250, 70);
  g.font = `bold 15px ${TYPE}`;
  g.fillStyle = "#16171a";
  g.fillText("SUBJECT IS EXTREMELY", 10, 26);
  g.fillText("DANGEROUS. NEVER ENTER", 10, 46);
  g.fillText("C-1 ROOM ALONE.", 10, 64);
  g.restore();

  g.save();
  g.translate(936, 470);
  g.rotate(0.12);
  g.fillStyle = "#b8992c";
  g.fillRect(-40, -40, 80, 80);
  trefoil(g, 0, -4, 26, "#16171a", "#b8992c");
  g.restore();

  g.save();
  g.translate(458, 540);
  g.rotate(-0.1);
  g.fillStyle = "#c8c060";
  g.fillRect(0, 0, 120, 110);
  g.font = `16px ${HAND}`;
  g.fillStyle = "#22305a";
  g.fillText("restraints", 10, 28);
  g.fillText("rated 9 ton", 10, 50);
  g.fillText("NOT ENOUGH", 10, 78);
  g.restore();

  // The scrap: a torn corner under a pin, the rest ripped away.
  g.fillStyle = "#cdc3a2";
  g.beginPath();
  g.moveTo(612, 560);
  g.lineTo(650, 556);
  g.lineTo(642, 584);
  g.lineTo(628, 576);
  g.lineTo(614, 598);
  g.closePath();
  g.fill();
  pin(626, 566);
  pin(830, 60, "#3a8a4a");
  pin(880, 60);
  pin(760, 240);

  // Thread between the photographs and the notes.
  g.strokeStyle = "rgba(130, 34, 26, 0.85)";
  g.lineWidth = 2;

  for (const [a, b] of [
    [
      [730, 36],
      [880, 60],
    ],
    [
      [730, 36],
      [546, 304],
    ],
    [
      [760, 240],
      [930, 240],
    ],
    [
      [214, 22],
      [536, 36],
    ],
  ]) {
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.quadraticCurveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 18, b[0], b[1]);
    g.stroke();
  }

  pin(730, 36);

  // Years of grime over everything.
  g.fillStyle = "rgba(40, 32, 20, 0.16)";
  g.fillRect(0, 0, W, H);

  const texture = new THREE.CanvasTexture(canvas);

  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;

  return texture;
}

// ------------------------------------------------------------------ screens

/** The four screens' picture, a 2 by 2 atlas of 256 by 192 tiles. */
class Screens {
  public readonly texture: THREE.CanvasTexture | null;

  private readonly g: CanvasRenderingContext2D | null;
  private readonly random = rng(9091);
  private wave: number[] = [];

  constructor() {
    const c = canvas2d(512, 384);

    this.g = c?.g ?? null;
    this.texture = c ? new THREE.CanvasTexture(c.canvas) : null;

    if (this.texture) {
      this.texture.colorSpace = THREE.SRGBColorSpace;
      this.texture.anisotropy = 4;
    }

    for (let k = 0; k < 64; k++) this.wave.push(0);

    this.draw(0);
    this.dead();
  }

  /** A tile's UV rectangle [u0, v0, u1, v1]. */
  public static uv(tile: number): [number, number, number, number] {
    const cx = tile % 2;
    const cy = Math.floor(tile / 2);

    return [cx / 2, 1 - (cy + 1) / 2, (cx + 1) / 2, 1 - cy / 2];
  }

  private tile(tile: number): [number, number] {
    return [(tile % 2) * 256, Math.floor(tile / 2) * 192];
  }

  /** The tube's scanlines and a faint vignette over a tile. */
  private glass(x: number, y: number): void {
    const g = this.g!;

    g.fillStyle = "rgba(0, 0, 0, 0.22)";

    for (let k = 0; k < 192; k += 3) g.fillRect(x, y + k, 256, 1);

    const v = g.createRadialGradient(x + 128, y + 96, 60, x + 128, y + 96, 170);

    v.addColorStop(0, "rgba(0, 0, 0, 0)");
    v.addColorStop(1, "rgba(0, 0, 0, 0.6)");
    g.fillStyle = v;
    g.fillRect(x, y, 256, 192);
  }

  /** Redraws the three screens still on, for `time` (seconds). */
  public draw(time: number): void {
    const g = this.g;

    if (!g) return;

    const R = this.random;
    const blink = Math.floor(time * 1.6) % 2 === 0;
    const on = "#46e070";
    const dim = "#1f7a3a";

    // ---- 0: containment diagnostics.
    {
      const [x, y] = this.tile(0);

      g.fillStyle = "#020b05";
      g.fillRect(x, y, 256, 192);
      g.font = `bold 12px ${MONO}`;
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.fillStyle = dim;
      g.fillText("GCW-B2 CONTAINMENT CTRL 3.1", x + 8, y + 16);
      g.fillRect(x + 8, y + 20, 240, 1);

      const rows: Array<[string, string, boolean]> = [
        ["UNIT C-1   SUBJ", "B-01", false],
        ["V-6 FEED", "0.0 cc/h", true],
        ["  LINE 2", "SEVERED", true],
        ["CHAMBER PRESS", "0.00 bar", true],
        ["GLASS INTEGRITY", "FAIL", true],
        ["RESTRAINTS 1-6", "OPEN", true],
        ["VITALS", "NO SIGNAL", false],
      ];

      rows.forEach(([label, value, bad], k) => {
        g.fillStyle = on;
        g.font = `12px ${MONO}`;
        g.fillText(label, x + 8, y + 38 + k * 15);
        g.fillStyle = bad && blink ? "#c8ffd0" : on;
        g.textAlign = "right";
        g.fillText(value, x + 248, y + 38 + k * 15);
        g.textAlign = "left";
      });

      // The breach banner, flashing.
      if (blink) {
        g.fillStyle = on;
        g.fillRect(x + 8, y + 146, 240, 18);
        g.fillStyle = "#020b05";
      } else {
        g.fillStyle = on;
      }

      g.font = `bold 13px ${MONO}`;
      g.textAlign = "center";
      g.fillText("!! CONTAINMENT BREACH !!", x + 128, y + 160);
      g.textAlign = "left";

      // A log line cycling at the foot.
      const log = [
        "> RESEAL C-1 ....... NO RESPONSE",
        "> VALVE V-12 ....... ERR 0x3F",
        "> DOOR B2-EAST ..... FORCED",
        "> SUBJECT LOC ...... UNKNOWN",
        "> ALARM ............ MUTED",
      ];

      g.fillStyle = dim;
      g.font = `11px ${MONO}`;
      g.fillText(log[Math.floor(time / 2.2) % log.length], x + 8, y + 182);

      if (Math.floor(time * 2.5) % 2 === 0) {
        g.fillStyle = on;
        g.fillRect(x + 240, y + 174, 7, 10);
      }

      this.glass(x, y);
    }

    // ---- 1: assay readings: bars and a trace scrolling.
    {
      const [x, y] = this.tile(1);

      g.fillStyle = "#020a05";
      g.fillRect(x, y, 256, 192);
      g.fillStyle = dim;
      g.font = `bold 12px ${MONO}`;
      g.fillText("V-6 COMPOUND  ASSAY", x + 8, y + 16);
      g.fillRect(x + 8, y + 20, 240, 1);

      const bars = [0.87, 0.62, 0.95, 0.4, 0.71];
      const names = ["CONC", "PURE", "TEMP", "pH", "VISC"];

      bars.forEach((b, k) => {
        const wobble = b + Math.sin(time * 1.3 + k) * 0.03;

        g.fillStyle = dim;
        g.fillRect(x + 50, y + 30 + k * 15, 130, 9);
        g.fillStyle = on;
        g.fillRect(x + 50, y + 30 + k * 15, 130 * wobble, 9);
        g.font = `11px ${MONO}`;
        g.fillText(names[k], x + 8, y + 39 + k * 15);
        g.fillText(`${(wobble * 100).toFixed(1)}`, x + 190, y + 39 + k * 15);
      });

      // The trace: mostly flat (nothing is on the end of the line now), the
      // odd spike of noise.
      this.wave.shift();
      this.wave.push(R() < 0.06 ? (R() - 0.5) * 30 : (R() - 0.5) * 3);
      g.strokeStyle = dim;
      g.strokeRect(x + 8, y + 112, 240, 56);
      g.strokeStyle = on;
      g.lineWidth = 1.5;
      g.beginPath();
      this.wave.forEach((v, k) => {
        const px = x + 10 + k * 3.7;
        const py = y + 140 + v;

        if (k === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      });
      g.stroke();
      g.lineWidth = 1;
      g.fillStyle = on;
      g.font = `11px ${MONO}`;
      g.fillText("SUBJ HR  ---   SPO2 ---", x + 8, y + 184);
      this.glass(x, y);
    }

    // ---- 2: the camera on the tube (dead feed), the screen cracked; it
    // flickers and rolls.
    {
      const [x, y] = this.tile(2);
      const roll = (time * 40) % 192;
      const out = Math.sin(time * 7.3) * Math.sin(time * 2.1) > 0.82;

      g.fillStyle = out ? "#010402" : "#06140a";
      g.fillRect(x, y, 256, 192);

      if (!out) {
        // Static.
        for (let k = 0; k < 420; k++) {
          const v = Math.floor(R() * 90);

          g.fillStyle = `rgb(${v * 0.3}, ${v}, ${v * 0.45})`;
          g.fillRect(x + R() * 256, y + R() * 192, 2, 1);
        }

        // The broken tube, a shape in the noise.
        g.fillStyle = "rgba(60, 150, 80, 0.35)";
        g.fillRect(x + 100, y + 36, 56, 120);
        g.fillStyle = "#06140a";
        g.beginPath();
        g.moveTo(x + 104, y + 60);
        g.lineTo(x + 140, y + 52);
        g.lineTo(x + 150, y + 90);
        g.lineTo(x + 132, y + 140);
        g.lineTo(x + 108, y + 132);
        g.closePath();
        g.fill();
        g.fillStyle = "rgba(0, 0, 0, 0.5)";
        g.fillRect(x, y + roll, 256, 14);
        g.fillStyle = on;
        g.font = `bold 11px ${MONO}`;
        g.fillText("CAM 02  UNIT C-1", x + 8, y + 16);
        g.fillText(`REC  03:12:${(47 + Math.floor(time) % 13).toString().padStart(2, "0")}`, x + 160, y + 16);
        g.fillText("SIGNAL LOST", x + 86, y + 184);
      }

      this.cracks(x, y, 7);
      this.glass(x, y);
    }

    if (this.texture) this.texture.needsUpdate = true;
  }

  private cracks(x: number, y: number, seed: number): void {
    const g = this.g!;
    const r = rng(seed);
    const cx = x + 70 + r() * 60;
    const cy = y + 60 + r() * 50;

    g.strokeStyle = "rgba(220, 235, 225, 0.75)";
    g.lineWidth = 1.2;

    for (let k = 0; k < 11; k++) {
      let a = (k / 11) * TAU + r() * 0.4;
      let px = cx;
      let py = cy;

      g.beginPath();
      g.moveTo(px, py);

      for (let s = 0; s < 5; s++) {
        a += (r() - 0.5) * 0.5;
        px += Math.cos(a) * (12 + r() * 22);
        py += Math.sin(a) * (12 + r() * 22);
        g.lineTo(px, py);
      }

      g.stroke();
    }

    g.beginPath();
    g.arc(cx, cy, 10, 0, TAU);
    g.stroke();
  }

  /** The dead one: black glass, a star of cracks. */
  private dead(): void {
    const g = this.g;

    if (!g) return;

    const [x, y] = this.tile(3);

    g.fillStyle = "#060807";
    g.fillRect(x, y, 256, 192);

    const sheen = g.createLinearGradient(x, y, x + 256, y + 192);

    sheen.addColorStop(0, "rgba(120, 140, 130, 0.12)");
    sheen.addColorStop(0.5, "rgba(120, 140, 130, 0)");
    g.fillStyle = sheen;
    g.fillRect(x, y, 256, 192);
    this.cracks(x, y, 21);

    if (this.texture) this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture?.dispose();
  }
}

// ------------------------------------------------------------------ quads

/** A list of textured quads merged into one geometry. */
class Quads {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];

  /**
   * A quad about `c`: `r` is half its width (to the viewer's right as they
   * face it), `u` half its height (up the picture).
   */
  public add(
    c: V3,
    r: V3,
    u: V3,
    rect: [number, number, number, number],
  ): void {
    const n = new THREE.Vector3(...r)
      .cross(new THREE.Vector3(...u))
      .normalize();
    const corners: Array<[number, number, number, number]> = [
      [-1, -1, rect[0], rect[1]],
      [1, -1, rect[2], rect[1]],
      [1, 1, rect[2], rect[3]],
      [-1, -1, rect[0], rect[1]],
      [1, 1, rect[2], rect[3]],
      [-1, 1, rect[0], rect[3]],
    ];

    for (const [sr, su, s, t] of corners) {
      this.pos.push(
        c[0] + r[0] * sr + u[0] * su,
        c[1] + r[1] * sr + u[1] * su,
        c[2] + r[2] * sr + u[2] * su,
      );
      this.nor.push(n.x, n.y, n.z);
      this.uv.push(s, t);
    }
  }

  /** A quad flat on the floor at height y, turned by `yaw`, its top toward -z. */
  public floor(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    yaw: number,
    rect: [number, number, number, number],
  ): void {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);

    this.add(
      [x, y, z],
      [c * (w / 2), 0, -s * (w / 2)],
      [-s * (h / 2), 0, -c * (h / 2)],
      rect,
    );
  }

  /** A quad standing, facing (nx, nz), its top tipped by `tilt` toward its face. */
  public wall(
    x: number,
    y: number,
    z: number,
    nx: number,
    nz: number,
    w: number,
    h: number,
    rect: [number, number, number, number],
    roll = 0,
    tilt = 0,
  ): void {
    const right = new THREE.Vector3(nz, 0, -nx);
    const up = new THREE.Vector3(0, 1, 0);
    const n = new THREE.Vector3(nx, 0, nz);

    up.applyAxisAngle(right, -tilt);
    right.applyAxisAngle(n, roll);
    up.applyAxisAngle(n, roll);
    this.add(
      [x, y, z],
      [right.x * (w / 2), right.y * (w / 2), right.z * (w / 2)],
      [up.x * (h / 2), up.y * (h / 2), up.z * (h / 2)],
      rect,
    );
  }

  public geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();

    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));

    return g;
  }
}

// ------------------------------------------------------------------ the whole

export class VenomBreach {
  public readonly group = new THREE.Group();
  /** The glow off the spill (add once at start, with the other lights). */
  public readonly spillLight = new THREE.PointLight(0x2fe060, 3.2, 5.5, 2);
  /** The faint glow off the running screens. */
  public readonly deskLight = new THREE.PointLight(0x46e07a, 1.3, 3.2, 2);

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly spillUniforms: Record<string, THREE.IUniform>;
  private readonly flowUniforms: Array<Record<string, THREE.IUniform>> = [];
  private readonly screens = new Screens();
  private readonly lamps: THREE.InstancedMesh;
  private readonly lampColor = new THREE.Color();
  private readonly ring: THREE.MeshBasicMaterial;
  private readonly drops: THREE.Mesh[] = [];
  private time = 0;
  private redraw = 0;

  constructor() {
    this.group.name = "venom-breach";
    // (Set out on the chamber's own floor, which is sunk in the world.)
    this.group.position.y = CHAMBER_FLOOR;

    const random = rng(6113);

    // ---- The glass.
    const glassMap = glassTexture(random);

    if (glassMap) this.textures.push(glassMap);

    const glassMaterial = new THREE.MeshStandardMaterial({
      color: 0xc4dccd,
      map: glassMap,
      // (A faint green of its own: the cap's ring and the spill light it.)
      emissive: 0x06200d,
      transparent: true,
      opacity: glassMap ? 1 : 0.3,
      roughness: 0.12,
      metalness: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.materials.push(glassMaterial);

    const glass = this.mesh(glassGeometry(random), glassMaterial);

    glass.renderOrder = 6;
    glass.name = "venom-breach-glass";

    // ---- Shards on the floor: a fan of small pieces (instanced), and big
    // curved pieces of the wall of the tube lying among them.
    {
      const shardGeometry = new THREE.CylinderGeometry(1, 1, 1, 3);
      const shardMaterial = new THREE.MeshStandardMaterial({
        color: 0xc6dccf,
        roughness: 0.08,
        metalness: 0.45,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const COUNT = 260;
      const shards = new THREE.InstancedMesh(shardGeometry, shardMaterial, COUNT);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const s = new THREE.Vector3();
      const p = new THREE.Vector3();

      this.geometries.push(shardGeometry);
      this.materials.push(shardMaterial);

      for (let k = 0; k < COUNT; k++) {
        const where = random();
        let x: number;
        let y: number;
        let z: number;

        if (where < 0.14) {
          // On the plinth's top and the collar, round the breach.
          const a = B + (random() - 0.5) * 2.4;
          const r = T.collar + 0.02 + random() * (T.plinth.r - T.collar - 0.05);

          x = T.x + Math.cos(a) * r;
          z = T.z + Math.sin(a) * r;
          y = T.plinth.h + 0.004;
        } else if (where < 0.22) {
          // Inside, on the floor of the tube.
          const a = random() * TAU;
          const r = Math.sqrt(random()) * (T.r - 0.08);

          x = T.x + Math.cos(a) * r;
          z = T.z + Math.sin(a) * r;
          y = T.base + 0.07;
        } else {
          // The fan in front, densest near, thrown far along the breach.
          const a = B + (random() + random() + random() - 1.5) * 0.9;
          const r = T.plinth.r + 0.05 + Math.pow(random(), 1.7) * 3.1;

          x = T.x + Math.cos(a) * r;
          z = T.z + Math.sin(a) * r;
          y = 0.004;
        }

        const size = 0.015 + Math.pow(random(), 2.2) * 0.13;
        const thick = 0.004 + random() * 0.006;

        p.set(x, y + thick / 2, z);
        e.set((random() - 0.5) * 0.25, random() * TAU, (random() - 0.5) * 0.25);
        q.setFromEuler(e);
        s.set(size * (0.5 + random()), thick, size * (0.4 + random() * 0.8));
        m.compose(p, q, s);
        shards.setMatrixAt(k, m);
      }

      shards.instanceMatrix.needsUpdate = true;
      shards.frustumCulled = false;
      shards.renderOrder = 4;
      this.group.add(shards);

      // Big curved pieces: patches of the tube's wall, lying on their
      // curve on the floor, one leaning on the plinth.
      const pos: number[] = [];
      const nor: number[] = [];
      const uv: number[] = [];
      const piece = (
        at: V3,
        arc: number,
        tall: number,
        yaw: number,
        lean: number,
      ): void => {
        const mat = new THREE.Matrix4().compose(
          new THREE.Vector3(...at),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, yaw, 0, "YXZ")),
          new THREE.Vector3(1, 1, 1),
        );
        const normalMat = new THREE.Matrix3().getNormalMatrix(mat);
        const v = new THREE.Vector3();
        const n = new THREE.Vector3();
        const cols = 4;
        const u0 = random();
        const grid: Array<[number, number]> = [];

        // A patch of the shell, centred on its own origin, curving toward -z.
        for (let i = 0; i <= cols; i++) {
          grid.push([-arc / 2 + (arc * i) / cols, 0]);
        }

        for (let i = 0; i < cols; i++) {
          const corners: Array<[number, number]> = [
            [grid[i][0], -tall / 2],
            [grid[i + 1][0], -tall / 2],
            [grid[i + 1][0], tall / 2],
            [grid[i][0], -tall / 2],
            [grid[i + 1][0], tall / 2],
            [grid[i][0], tall / 2],
          ];

          for (const [a, h] of corners) {
            // A ragged top: the far corners shorter.
            const hh = h > 0 ? h * (0.6 + 0.4 * Math.cos(a * 4 + u0 * 6)) : h;

            v.set(Math.sin(a) * T.r, hh, Math.cos(a) * T.r - T.r).applyMatrix4(mat);
            n.set(Math.sin(a), 0, Math.cos(a)).applyMatrix3(normalMat).normalize();
            pos.push(v.x, v.y, v.z);
            nor.push(n.x, n.y, n.z);
            uv.push(u0 + a / TAU, 0.3 + hh / 2);
          }
        }
      };

      for (let k = 0; k < 9; k++) {
        const a = B + (random() - 0.5) * 1.5;
        const r = T.plinth.r + 0.4 + random() * 1.6;
        const arc = 0.3 + random() * 0.35;
        const tall = 0.18 + random() * 0.3;

        // Lying on its curved back on the floor (its axis along the floor).
        piece(
          [T.x + Math.cos(a) * r, T.r * (1 - Math.cos(arc / 2)) * 0.6 + 0.005, T.z + Math.sin(a) * r],
          arc,
          tall,
          random() * TAU,
          -Math.PI / 2,
        );
      }

      // One leaning against the plinth, one stood in the collar still.
      piece(
        [T.x + Math.cos(B - 0.5) * (T.plinth.r + 0.12), 0.2, T.z + Math.sin(B - 0.5) * (T.plinth.r + 0.12)],
        0.5,
        0.42,
        -(B - 0.5) + Math.PI / 2,
        0.35,
      );

      const pieceGeometry = new THREE.BufferGeometry();

      pieceGeometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      pieceGeometry.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      pieceGeometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));

      const pieces = this.mesh(pieceGeometry, glassMaterial);

      pieces.renderOrder = 6;
    }

    // ---- The spill.
    this.spillUniforms = {
      uTime: { value: 0 },
      uPulse: { value: 1 },
      uTube: {
        value: CHAMBER_TUBES.map((t) => new THREE.Vector3(t.x, 2.95, t.z)),
      },
      // (The hall's south tube is dead; the extension's south one weak.)
      uLevel: { value: CHAMBER_TUBES.map((_, i) => (i === 3 ? 0 : i === 6 ? 0.5 : 1)) },
    };

    const spill = this.mesh(
      spillGeometry(random),
      new THREE.ShaderMaterial({
        uniforms: this.spillUniforms,
        vertexShader: SPILL_VERTEX,
        fragmentShader: SPILL_FRAGMENT,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );

    spill.renderOrder = 3;
    spill.name = "venom-breach-spill";

    // ---- The prints walking out of the spill: shaped impressions, lit by
    // the room's own lights (their dents shade, their lips catch the light),
    // Venom still wet in the deepest of the first few.
    {
      const maps = footprintMaps();

      this.textures.push(maps.map, maps.normal, maps.rough, maps.glow);

      const material = new THREE.MeshStandardMaterial({
        map: maps.map,
        normalMap: maps.normal,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughnessMap: maps.rough,
        roughness: 1,
        metalness: 0,
        emissiveMap: maps.glow,
        emissive: 0xffffff,
        emissiveIntensity: 0.3,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5,
      });
      const quads = new Quads();
      const inset = 0.002;

      LAB_PRINTS.forEach((print, k) => {
        const col = print.shape;
        const row = print.residue ? 1 : 0;
        const u0 = col / 4 + inset;
        const u1 = (col + 1) / 4 - inset;
        const v0 = row / 2 + inset;
        const v1 = (row + 1) / 2 - inset;
        const drag = print.shape === 3;
        const size = print.scale;

        quads.floor(
          print.x,
          0.013 + k * 0.0004,
          print.z,
          (drag ? 0.5 : 0.7) * size,
          (drag ? 1.0 : 0.7) * size,
          print.yaw,
          // (Drawn as a left foot: a right one is the same, mirrored.)
          print.left ? [u0, v0, u1, v1] : [u1, v0, u0, v1],
        );
      });

      const prints = this.mesh(quads.geometry(), material);

      prints.renderOrder = 4;
      prints.name = "venom-breach-prints";
    }

    // ---- The sight glasses in the new pipes.
    for (const sg of LAB_SIGHT_GLASSES) {
      const uniforms = {
        uTime: { value: 0 },
        uAxis: { value: new THREE.Vector3(0, 1, 0) },
      };
      const core = new THREE.CylinderGeometry(sg.d * 0.36, sg.d * 0.36, sg.length, 12, 1, true);
      const shell = new THREE.CylinderGeometry(sg.d * 0.5, sg.d * 0.5, sg.length, 14, 1, true);
      const fluid = this.mesh(
        core,
        new THREE.ShaderMaterial({
          uniforms,
          vertexShader: FLOW_VERTEX,
          fragmentShader: FLOW_FRAGMENT,
          transparent: true,
          depthWrite: false,
        }),
      );
      const sleeve = this.mesh(shell, glassMaterial);

      for (const m of [fluid, sleeve]) {
        m.position.set(sg.x, sg.y, sg.z);

        if (sg.axis === "z") m.rotation.x = Math.PI / 2;
      }

      fluid.renderOrder = 3;
      sleeve.renderOrder = 6;
      this.flowUniforms.push(uniforms);
    }

    // ---- The cap's lamp ring, still lit, inside the top of the tube.
    {
      this.ring = new THREE.MeshBasicMaterial({ color: 0x3fe070, toneMapped: false });
      this.materials.push(this.ring);

      const torus = new THREE.TorusGeometry(T.r - 0.12, 0.016, 6, 48);

      torus.rotateX(Math.PI / 2);

      const ring = this.mesh(torus, this.ring);

      ring.position.set(T.x, T.capY - 0.04, T.z);

      const housing = new THREE.TorusGeometry(T.r - 0.12, 0.03, 6, 48);

      housing.rotateX(Math.PI / 2);

      const steel = new THREE.MeshStandardMaterial({ color: 0x2c3130, roughness: 0.6, metalness: 0.5 });

      this.materials.push(steel);

      const h = this.mesh(housing, steel);

      h.position.set(T.x, T.capY - 0.01, T.z);
    }

    // ---- The screens.
    {
      const quads = new Quads();

      for (const m of LAB_MONITORS) {
        const s = screenOf(m);
        const rect = Screens.uv(m.screen);

        if (s.up) {
          // Lying on its back: the face looks up, its top toward its turn.
          const c = Math.cos(s.yaw);
          const sn = Math.sin(s.yaw);

          quads.add(
            [s.x, s.y, s.z],
            [c * (s.w / 2), 0, -sn * (s.w / 2)],
            [-sn * (s.h / 2), 0, -c * (s.h / 2)],
            rect,
          );
        } else {
          quads.wall(s.x, s.y, s.z, -Math.sin(s.yaw), -Math.cos(s.yaw), s.w, s.h, rect);
        }
      }

      const material = new THREE.MeshBasicMaterial({
        map: this.screens.texture,
        color: this.screens.texture ? 0xd8d8d8 : 0x0a2a12,
        toneMapped: false,
      });

      this.materials.push(material);
      this.mesh(quads.geometry(), material).name = "venom-breach-screens";
    }

    // ---- The status lamps.
    {
      const geometry = new THREE.BoxGeometry(0.016, 0.012, 0.016);
      const material = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });

      this.geometries.push(geometry);
      this.materials.push(material);
      this.lamps = new THREE.InstancedMesh(geometry, material, LAB_LAMPS.length);

      const m = new THREE.Matrix4();

      LAB_LAMPS.forEach((l, k) => {
        m.makeTranslation(l.x, l.y, l.z);
        this.lamps.setMatrixAt(k, m);
        this.lamps.setColorAt(k, this.lampColor.setRGB(0.02, 0.06, 0.03));
      });

      this.lamps.frustumCulled = false;
      this.group.add(this.lamps);
    }

    // ---- Paper: the board, loose sheets, labels, papers, tape.
    {
      const boardMap = boardTexture(random);

      if (boardMap) this.textures.push(boardMap);

      const boardMaterial = new THREE.MeshStandardMaterial({
        map: boardMap,
        color: boardMap ? 0xffffff : 0x5e4630,
        roughness: 0.9,
        metalness: 0,
      });

      this.materials.push(boardMaterial);

      const board = new Quads();
      const R = LAB_BOARD;

      board.wall(
        (R.x0 + R.x1) / 2,
        (R.y0 + R.y1) / 2,
        R.z - 0.02,
        0,
        -1,
        R.x1 - R.x0,
        R.y1 - R.y0,
        [0, 0, 1, 1],
      );
      this.mesh(board.geometry(), boardMaterial).name = "venom-breach-board";

      const atlas = paperAtlas(random);

      if (atlas) this.textures.push(atlas);

      const paperMaterial = new THREE.MeshStandardMaterial({
        map: atlas,
        color: atlas ? 0xffffff : 0x8a8470,
        roughness: 0.88,
        metalness: 0,
        side: THREE.DoubleSide,
        alphaTest: 0.3,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });

      this.materials.push(paperMaterial);

      const q = new Quads();

      // Loose sheets on the board: one hanging by a corner, one curling
      // off it; two fallen to the floor under it.
      q.wall(31.22, 1.62, R.z - 0.035, 0, -1, 0.2, 0.26, uvOf("intake"), 0.62, 0.08);
      q.wall(30.0, 1.4, R.z - 0.05, 0, -1, 0.2, 0.26, uvOf("blueprint"), -0.12, 0.45);
      q.floor(30.35, 0.008, 5.3, 0.21, 0.28, 0.5, uvOf("report"));
      q.floor(30.86, 0.009, 5.12, 0.21, 0.28, -0.9, uvOf("chart"));

      // Papers across the floor: round the desk (the drawer spilled), by the
      // tube, one in the spill, a photograph face up.
      const floorPapers: Array<[number, number, number, CellName]> = [
        [30.82, 3.0, 0.3, "report"],
        [31.05, 2.78, 1.4, "notes"],
        [30.4, 2.95, -0.6, "chart"],
        [29.85, 2.45, 2.2, "intake"],
        [30.65, 2.2, 0.9, "report"],
        [31.2, 3.22, -1.2, "notes"],
        [30.5, 1.55, 0.2, "photoTube"],
        [31.45, 0.25, -0.4, "chart"],
        [29.6, 1.35, 1.1, "report"],
        [32.2, 0.55, 2.6, "intake"],
        [29.2, 0.3, -0.3, "notes"],
        [30.1, 4.55, 0.7, "photoVials"],
      ];

      floorPapers.forEach(([x, z, yaw, name], k) => {
        q.floor(x, 0.007 + k * 0.0004, z, 0.21, 0.28, yaw, uvOf(name));
      });

      // On the desk: a clipboard's sheet and a photograph.
      q.floor(30.42, 0.785, 3.66, 0.18, 0.24, 0.25, uvOf("notes"));
      q.floor(31.25, 0.786, 3.63, 0.12, 0.12, -0.5, uvOf("photoVials"));

      // The tube's plate on the plinth, and its warning label.
      {
        const a = B + 1.05;

        q.wall(
          T.x + Math.cos(a) * (T.plinth.r + 0.012),
          0.25,
          T.z + Math.sin(a) * (T.plinth.r + 0.012),
          Math.cos(a),
          Math.sin(a),
          0.3,
          0.18,
          [uvOf("plate")[0], uvOf("plate")[1] + 0.05, uvOf("plate")[2], uvOf("plate")[3] - 0.05],
        );

        const b = B - 1.1;

        q.wall(
          T.x + Math.cos(b) * (T.plinth.r + 0.012),
          0.25,
          T.z + Math.sin(b) * (T.plinth.r + 0.012),
          Math.cos(b),
          Math.sin(b),
          0.18,
          0.18,
          uvOf("biohazard"),
        );
      }

      // Drum labels: biohazard and toxic, a waste sticker, on the side each
      // shows to the room.
      LAB_DRUMS.forEach((d, k) => {
        const face = k === 2 ? 2.5 : Math.PI + 0.3 - k * 0.6;

        for (const [da, y, name, size] of [
          [0, 0.55, k === 1 ? "toxic" : "biohazard", 0.24],
          [0.75, 0.32, "waste", 0.2],
        ] as const) {
          const a = face + da;

          q.wall(
            d.x + Math.cos(a) * 0.296,
            y,
            d.z + Math.sin(a) * 0.296,
            Math.cos(a),
            Math.sin(a),
            size,
            size,
            uvOf(name),
          );
        }
      });

      // Torn hazard tape: strung from the column to the tube's frame and
      // snapped, its ends hanging; a length caught on the bowed post.
      const tape = (points: V3[], width = 0.07): void => {
        const rect = uvOf("tape");

        for (let k = 1; k < points.length; k++) {
          const a = points[k - 1];
          const b = points[k];
          const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
          const len = dir.length();
          const along = dir.clone().normalize();
          // The tape's width runs across it, mostly up and down.
          const across = new THREE.Vector3(0, 1, 0)
            .sub(along.clone().multiplyScalar(along.y))
            .normalize();

          if (across.lengthSq() < 0.01) across.set(1, 0, 0);

          const c: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
          const span = Math.min(1, len / 0.9);

          q.add(
            c,
            [along.x * (len / 2), along.y * (len / 2), along.z * (len / 2)],
            [across.x * (width / 2), across.y * (width / 2), across.z * (width / 2)],
            [rect[0], rect[1], rect[0] + (rect[2] - rect[0]) * span, rect[1] + (rect[3] - rect[1]) * 0.3],
          );
        }
      };
      const post = (a: number, r: number, y: number): V3 => [
        T.x + Math.cos(a) * r,
        y,
        T.z + Math.sin(a) * r,
      ];

      // (The column's end hangs down its face and trails on the floor: it is
      // never strung across a way through.)
      tape([
        [32.08, 1.12, -1.83],
        [32.0, 0.82, -1.8],
        [31.97, 0.48, -1.76],
        [31.95, 0.14, -1.7],
        [31.9, 0.012, -1.5],
        [31.78, 0.01, -1.22],
      ]);
      tape([
        post(B + Math.PI / 6 + 0.05, T.r + 0.48, 1.36),
        post(B + 0.9, T.r + 0.9, 1.2),
        post(B + 1.05, T.r + 1.2, 0.85),
        post(B + 1.1, T.r + 1.3, 0.5),
      ]);
      tape([
        post(B - Math.PI / 6, T.r + 0.15, 2.3),
        post(B - Math.PI / 6 - 0.08, T.r + 0.22, 1.9),
        post(B - Math.PI / 6 - 0.12, T.r + 0.24, 1.62),
      ]);
      // A torn length lying on the floor in the glass.
      tape([
        [30.9, 0.01, 1.9],
        [30.4, 0.012, 2.15],
        [29.95, 0.01, 2.0],
      ], 0.07);

      this.mesh(q.geometry(), paperMaterial).name = "venom-breach-paper";
    }

    // ---- Drips.
    {
      const geometry = new THREE.SphereGeometry(0.014, 6, 6);

      geometry.scale(1, 2.2, 1);
      this.geometries.push(geometry);

      const material = new THREE.MeshBasicMaterial({ color: 0x3cbf5a, toneMapped: false });

      this.materials.push(material);

      for (let k = 0; k < LAB_DRIPS.length; k++) {
        const m = new THREE.Mesh(geometry, material);

        m.visible = false;
        m.frustumCulled = false;
        this.group.add(m);
        this.drops.push(m);
      }
    }

    // ---- The lights: low over the spill, at the screens.
    this.spillLight.name = "venom-breach-spill-light";
    this.spillLight.castShadow = false;
    this.spillLight.position.set(
      T.x + Math.cos(B) * (T.plinth.r + 0.6),
      0.45 + CHAMBER_FLOOR,
      T.z + Math.sin(B) * (T.plinth.r + 0.6),
    );
    this.deskLight.name = "venom-breach-desk-light";
    this.deskLight.castShadow = false;
    this.deskLight.position.set(31.05, 1.35 + CHAMBER_FLOOR, 3.45);

    this.update(0);
  }

  private mesh(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
  ): THREE.Mesh {
    this.geometries.push(geometry);

    if (!this.materials.includes(material)) this.materials.push(material);

    const mesh = new THREE.Mesh(geometry, material);

    mesh.frustumCulled = false;
    this.group.add(mesh);

    return mesh;
  }

  public update(dt: number): void {
    this.time += dt;

    const t = this.time;
    const pulse = 0.92 + 0.05 * Math.sin(t * 0.8) + 0.03 * Math.sin(t * 3.1);

    this.spillUniforms.uTime.value = t;
    this.spillUniforms.uPulse.value = pulse;

    for (const u of this.flowUniforms) u.uTime.value = t;

    // The screens a few times a second (and the camera's flicker with them).
    this.redraw -= dt;

    if (this.redraw <= 0) {
      this.redraw = 0.2;
      this.screens.draw(t);
    }

    // Status lamps.
    LAB_LAMPS.forEach((l, k) => {
      const lit =
        l.mode === "on"
          ? Math.sin(t * 11 + k) < 0.985
          : l.mode === "slow"
            ? (t + k * 0.37) % 1.8 < 1.1
            : l.mode === "fast"
              ? (t * 3 + k) % 1 < 0.5
              : false;

      this.lamps.setColorAt(
        k,
        lit ? this.lampColor.setRGB(0.18, 1.0, 0.32) : this.lampColor.setRGB(0.015, 0.05, 0.025),
      );
    });

    if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;

    // The cap's ring: steady but for a rare stutter.
    const stutter = Math.sin(t * 0.37) * Math.sin(t * 0.23 + 1) > 0.9;

    this.ring.color.setRGB(
      0.12 * (stutter && Math.sin(t * 37) > 0 ? 0.3 : 1),
      0.85 * (stutter && Math.sin(t * 37) > 0 ? 0.3 : 1),
      0.3 * (stutter && Math.sin(t * 37) > 0 ? 0.3 : 1),
    );

    // Drips.
    LAB_DRIPS.forEach((d, i) => {
      const fall = Math.sqrt((2 * (d.y - d.floor)) / 9.8);
      const phase = (t + i * 0.77) % d.period;
      const m = this.drops[i];

      if (phase < fall) {
        m.visible = true;
        m.position.set(d.x, d.y - 0.5 * 9.8 * phase * phase, d.z);
      } else {
        m.visible = false;
      }
    });

    // The lights, kept to the chamber's region.
    this.spillLight.intensity = 3.2 * pulse;
    this.deskLight.intensity =
      1.3 * (0.9 + 0.1 * Math.sin(t * 9.7) * Math.sin(t * 3.3));

    for (const l of [this.spillLight, this.deskLight]) {
      l.decay = dynamicDecayAt(l.position.x, l.position.y, l.position.z);
    }
  }

  public dispose(): void {
    this.screens.dispose();

    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const tex of this.textures) tex.dispose();

    this.lamps.dispose();
    this.spillLight.removeFromParent();
    this.deskLight.removeFromParent();
    this.group.removeFromParent();
  }
}
