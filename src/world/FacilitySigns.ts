import * as THREE from "three";

import { rng } from "./FittingPieces";

/**
 * The old facility's printed signs and its containment beacons, in the Ruins
 * chamber. A sign is a plate printed on a small canvas (one texture per
 * design, shared by every sign of it) and aged there: faded, grimy, scratched,
 * rust bleeding in from its frame, a patch peeled off, now and then a corner
 * torn away. Its rusted frame and bolts are drawn as fittings (VenomFacility),
 * so only the printed face is here. A floor marking is the same, lying flat.
 *
 * The beacons are the facility's old containment warning lamps: a green lens
 * that pulses slowly (it glows, it lights nothing), in a housing drawn as
 * fittings.
 */

export type SignDesign =
  | "biohazard"
  | "contamination"
  | "venom"
  | "restricted"
  | "decon"
  | "chemstore"
  | "floor"
  /** The old plant's own wing sign, older than everything else here. */
  | "gotham"
  /** The containment unit's notice. */
  | "containment"
  /** The high-voltage warning by switchgear. */
  | "electrical";

export interface SignDefinition {
  id: string;
  design: SignDesign;
  /** Centre, and the facing (x, z) out of its wall; a floor marking ignores it. */
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  w: number;
  h: number;
  /** A sign hung crooked (radians about its own facing). */
  tilt?: number;
  /** Turn of a floor marking about the vertical. */
  yaw?: number;
}

export interface BeaconDefinition {
  id: string;
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  /** Where in its slow pulse it starts (0 to 1); a dead lamp never lights. */
  phase: number;
  dead?: boolean;
}

/** Canvas size of each design (pixels). */
const SIZE: Record<SignDesign, [number, number]> = {
  biohazard: [256, 320],
  contamination: [512, 256],
  venom: [512, 256],
  restricted: [512, 256],
  decon: [512, 256],
  chemstore: [256, 256],
  floor: [512, 256],
  gotham: [512, 256],
  containment: [512, 256],
  electrical: [256, 256],
};

const YELLOW = "#b89a2e";
const BLACK = "#16171a";
const WHITE = "#c9c6b6";
const FONT = "'Bebas Neue', 'Arial Narrow', sans-serif";

/** The biohazard trefoil, centred at (cx, cy), `r` its outer radius. */
function trefoil(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  ink: string,
  paper: string,
): void {
  const lobe = r * 0.56;
  const out = r * 0.44;

  g.fillStyle = ink;

  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + (k * Math.PI * 2) / 3;

    g.beginPath();
    g.arc(cx + Math.cos(a) * out, cy + Math.sin(a) * out, lobe, 0, Math.PI * 2);
    g.fill();
  }

  // Each lobe hollowed by a smaller circle pushed out from it.
  g.fillStyle = paper;

  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + (k * Math.PI * 2) / 3;

    g.beginPath();
    g.arc(
      cx + Math.cos(a) * r * 0.6,
      cy + Math.sin(a) * r * 0.6,
      lobe * 0.72,
      0,
      Math.PI * 2,
    );
    g.fill();
  }

  // The hole in the middle, the broken ring through the lobes.
  g.beginPath();
  g.arc(cx, cy, r * 0.14, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = ink;
  g.lineWidth = r * 0.1;

  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + Math.PI / 3 + (k * Math.PI * 2) / 3;

    g.beginPath();
    g.arc(cx, cy, r * 0.5, a - 0.62, a + 0.62);
    g.stroke();
  }

  // Thin gaps where the lobes meet the middle.
  g.strokeStyle = paper;
  g.lineWidth = r * 0.06;

  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + (k * Math.PI * 2) / 3;

    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a) * r * 0.32, cy + Math.sin(a) * r * 0.32);
    g.stroke();
  }
}

function text(
  g: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  size: number,
  color: string,
  maxW: number,
): void {
  g.fillStyle = color;
  g.font = `${size}px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(s, x, y, maxW);
}

/** A hazard diamond with a symbol inside: the trefoil or a toxic skull-less X. */
function diamond(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
): void {
  g.save();
  g.translate(cx, cy);
  g.rotate(Math.PI / 4);
  g.fillStyle = BLACK;
  g.fillRect(-r * 0.72, -r * 0.72, r * 1.44, r * 1.44);
  g.fillStyle = YELLOW;
  g.fillRect(-r * 0.64, -r * 0.64, r * 1.28, r * 1.28);
  g.restore();
  trefoil(g, cx, cy - r * 0.05, r * 0.42, BLACK, YELLOW);
}

/** Prints a design on a fresh canvas (before it is aged). */
function print(
  g: CanvasRenderingContext2D,
  design: SignDesign,
  w: number,
  h: number,
): void {
  switch (design) {
    case "biohazard": {
      g.fillStyle = YELLOW;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = BLACK;
      g.lineWidth = 10;
      g.strokeRect(10, 10, w - 20, h - 20);
      trefoil(g, w / 2, h * 0.4, w * 0.34, BLACK, YELLOW);
      g.fillStyle = BLACK;
      g.fillRect(10, h * 0.78, w - 20, h * 0.22 - 10);
      text(g, "BIOHAZARD", w / 2, h * 0.885, 52, YELLOW, w - 40);
      break;
    }

    case "contamination": {
      g.fillStyle = WHITE;
      g.fillRect(0, 0, w, h);
      g.fillStyle = BLACK;
      g.fillRect(0, 0, w, h * 0.32);
      g.fillStyle = YELLOW;
      g.fillRect(14, 12, w - 28, h * 0.32 - 24);
      text(g, "WARNING", w / 2, h * 0.165, 58, BLACK, w - 60);
      diamond(g, w * 0.15, h * 0.66, 70);
      text(g, "CHEMICAL CONTAMINATION", w * 0.6, h * 0.55, 40, BLACK, w * 0.68);
      text(
        g,
        "PROTECTIVE EQUIPMENT REQUIRED",
        w * 0.6,
        h * 0.76,
        26,
        BLACK,
        w * 0.68,
      );
      break;
    }

    case "venom": {
      g.fillStyle = "#33403a";
      g.fillRect(0, 0, w, h);
      g.fillStyle = YELLOW;

      for (let x = -h; x < w; x += 44) {
        g.beginPath();
        g.moveTo(x, h);
        g.lineTo(x + 22, h);
        g.lineTo(x + 22 + h * 0.18, h * 0.82);
        g.lineTo(x + h * 0.18, h * 0.82);
        g.fill();
      }

      diamond(g, w * 0.14, h * 0.4, 62);
      text(g, "VENOM CONTAINMENT", w * 0.6, h * 0.3, 54, "#c8c9b0", w * 0.7);
      text(
        g,
        "V-6 COMPOUND  ·  PRESSURE VESSELS",
        w * 0.6,
        h * 0.55,
        26,
        "#a8b49a",
        w * 0.7,
      );
      text(
        g,
        "DO NOT VENT  ·  DO NOT HEAT",
        w * 0.6,
        h * 0.7,
        24,
        "#a8b49a",
        w * 0.7,
      );
      break;
    }

    case "restricted": {
      g.fillStyle = WHITE;
      g.fillRect(0, 0, w, h);
      g.fillStyle = BLACK;
      g.fillRect(0, 0, w, h * 0.34);
      text(g, "RESTRICTED AREA", w / 2, h * 0.17, 56, WHITE, w - 40);
      text(g, "AUTHORIZED PERSONNEL ONLY", w / 2, h * 0.5, 38, BLACK, w - 40);
      g.fillStyle = "#2c3a4c";
      g.fillRect(30, h * 0.66, w - 60, 4);
      text(
        g,
        "WAYNETECH  CHEMICAL RESEARCH DIV.",
        w / 2,
        h * 0.8,
        28,
        "#2c3a4c",
        w - 60,
      );
      break;
    }

    case "decon": {
      g.fillStyle = "#d0d2c4";
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#2b5236";
      g.fillRect(0, 0, w, h * 0.42);
      text(g, "DECONTAMINATION", w / 2, h * 0.22, 60, "#d0d2c4", w - 40);
      text(g, "STATION 2", w / 2, h * 0.56, 40, BLACK, w - 40);
      text(
        g,
        "SHOWER AND SEAL SUIT BEFORE EXIT",
        w / 2,
        h * 0.78,
        26,
        BLACK,
        w - 40,
      );
      break;
    }

    case "chemstore": {
      g.fillStyle = WHITE;
      g.fillRect(0, 0, w, h);
      diamond(g, w / 2, h * 0.4, 88);
      text(g, "CHEMICAL STORAGE", w / 2, h * 0.86, 34, BLACK, w - 20);
      break;
    }

    case "floor": {
      // Paint on concrete: hatched border and stencilled words, no plate.
      g.clearRect(0, 0, w, h);
      g.fillStyle = YELLOW;

      for (let x = -h; x < w + h; x += 40) {
        for (const [y0, y1] of [
          [0, 34],
          [h - 34, h],
        ]) {
          g.beginPath();
          g.moveTo(x, y1);
          g.lineTo(x + 20, y1);
          g.lineTo(x + 20 + (y1 - y0), y0);
          g.lineTo(x + (y1 - y0), y0);
          g.fill();
        }
      }

      text(g, "CONTAMINATED AREA", w / 2, h * 0.5, 62, YELLOW, w - 40);
      break;
    }

    case "gotham": {
      // Enamel on steel, decades old: deep blue, a cream border and letters.
      const CREAM = "#cfc6a4";

      g.fillStyle = "#1f2e45";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = CREAM;
      g.lineWidth = 6;
      g.strokeRect(14, 14, w - 28, h - 28);
      text(g, "GOTHAM CHEMICAL WORKS", w / 2, h * 0.3, 50, CREAM, w - 60);
      g.fillStyle = CREAM;
      g.fillRect(60, h * 0.45, w - 120, 3);
      text(g, "SUB-LEVEL B2  ·  EXPERIMENTAL WING", w / 2, h * 0.6, 32, CREAM, w - 60);
      text(g, "NO ADMITTANCE  ·  EST. 1962", w / 2, h * 0.8, 24, "#a8a080", w - 60);
      break;
    }

    case "containment": {
      g.fillStyle = WHITE;
      g.fillRect(0, 0, w, h);
      g.fillStyle = "#2b5236";
      g.fillRect(0, 0, w, h * 0.36);
      text(g, "CONTAINMENT UNIT C-1", w / 2, h * 0.19, 50, WHITE, w - 40);
      diamond(g, w * 0.13, h * 0.66, 56);
      text(g, "SUBJECT ISOLATION  ·  LEVEL 4", w * 0.6, h * 0.53, 30, BLACK, w * 0.7);
      text(g, "TWO STAFF MINIMUM AT ALL TIMES", w * 0.6, h * 0.71, 24, BLACK, w * 0.7);
      text(g, "DO NOT OPEN WHILE OCCUPIED", w * 0.6, h * 0.86, 24, BLACK, w * 0.7);
      break;
    }

    case "electrical": {
      // A warning triangle with a bolt through it, the words under it.
      g.fillStyle = YELLOW;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = BLACK;
      g.lineWidth = 14;
      g.beginPath();
      g.moveTo(w / 2, h * 0.09);
      g.lineTo(w * 0.82, h * 0.64);
      g.lineTo(w * 0.18, h * 0.64);
      g.closePath();
      g.stroke();
      g.fillStyle = BLACK;
      g.beginPath();
      g.moveTo(w * 0.54, h * 0.23);
      g.lineTo(w * 0.42, h * 0.45);
      g.lineTo(w * 0.5, h * 0.45);
      g.lineTo(w * 0.45, h * 0.6);
      g.lineTo(w * 0.59, h * 0.38);
      g.lineTo(w * 0.51, h * 0.38);
      g.closePath();
      g.fill();
      text(g, "DANGER", w / 2, h * 0.76, 46, BLACK, w - 30);
      text(g, "HIGH VOLTAGE", w / 2, h * 0.9, 32, BLACK, w - 30);
      break;
    }
  }
}

/** Years on a wall: fading, grime, rust from the edges, scratches, a peeled patch. */
function age(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  random: () => number,
  floor: boolean,
): void {
  // Faded: a pale wash over everything.
  g.fillStyle = "rgba(150, 146, 128, 0.22)";
  g.fillRect(0, 0, w, h);

  // Grime: soft dark smudges, heavier low down.
  for (let k = 0; k < 14; k++) {
    const x = random() * w;
    const y = h * (0.3 + random() * 0.7);
    const r = (0.08 + random() * 0.2) * w;
    const blot = g.createRadialGradient(x, y, 0, x, y, r);

    blot.addColorStop(0, `rgba(30, 26, 18, ${0.2 + random() * 0.25})`);
    blot.addColorStop(1, "rgba(30, 26, 18, 0)");
    g.fillStyle = blot;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  if (!floor) {
    // Rust weeping in from the frame and down from the bolt holes.
    const edge = g.createLinearGradient(0, 0, 0, h);

    edge.addColorStop(0, "rgba(96, 52, 26, 0.35)");
    edge.addColorStop(0.08, "rgba(96, 52, 26, 0)");
    edge.addColorStop(0.9, "rgba(96, 52, 26, 0)");
    edge.addColorStop(1, "rgba(96, 52, 26, 0.45)");
    g.fillStyle = edge;
    g.fillRect(0, 0, w, h);

    for (const x of [16, w - 16]) {
      for (const y of [16, h - 16]) {
        g.fillStyle = "rgba(70, 38, 20, 0.85)";
        g.beginPath();
        g.arc(x, y, 6, 0, Math.PI * 2);
        g.fill();

        if (y < h / 2) {
          const run = g.createLinearGradient(0, y, 0, y + h * 0.4);

          run.addColorStop(0, "rgba(100, 54, 26, 0.55)");
          run.addColorStop(1, "rgba(100, 54, 26, 0)");
          g.fillStyle = run;
          g.fillRect(x - 3, y, 6 + random() * 4, h * 0.4);
        }
      }
    }
  }

  // Scratches through the paint.
  g.strokeStyle = floor ? "rgba(0, 0, 0, 0.45)" : "rgba(220, 216, 200, 0.45)";
  g.lineWidth = 1.2;

  for (let k = 0; k < 26; k++) {
    const x = random() * w;
    const y = random() * h;
    const a = random() * Math.PI;
    const l = 10 + random() * 50;

    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }

  // Paint lost: flaking specks, and one patch peeled away (bare grey metal,
  // or bare concrete on a floor), its lifted edge a darker curl.
  g.globalCompositeOperation = floor ? "destination-out" : "source-over";

  for (let k = 0; k < (floor ? 500 : 160); k++) {
    g.fillStyle = floor
      ? `rgba(0, 0, 0, ${0.4 + random() * 0.6})`
      : `rgba(110, 112, 108, ${0.5 + random() * 0.5})`;
    g.fillRect(random() * w, random() * h, 1 + random() * 4, 1 + random() * 3);
  }

  const px = w * (0.55 + random() * 0.3);
  const py = h * (0.08 + random() * 0.25);
  const pw = w * (0.14 + random() * 0.12);
  const ph = h * (0.12 + random() * 0.14);

  g.fillStyle = floor ? "rgba(0, 0, 0, 0.9)" : "#6c6e6a";
  g.beginPath();
  g.ellipse(px, py, pw / 2, ph / 2, random() * 2, 0, Math.PI * 2);
  g.fill();
  g.globalCompositeOperation = "source-over";

  if (!floor) {
    g.strokeStyle = "rgba(20, 18, 14, 0.6)";
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(px, py, pw / 2, ph / 2, 0, 0.2, 1.6);
    g.stroke();
  }
}

/** A design printed and aged on a canvas; null without a canvas (tests). */
function signTexture(design: SignDesign, seed: number): THREE.Texture | null {
  if (typeof document === "undefined") return null;

  const [w, h] = SIZE[design];
  const canvas = document.createElement("canvas");

  canvas.width = w;
  canvas.height = h;

  let g: CanvasRenderingContext2D | null;

  try {
    g = canvas.getContext("2d");
  } catch {
    g = null;
  }

  if (!g) return null;

  const random = rng(seed);

  print(g, design, w, h);
  age(g, w, h, random, design === "floor");

  // A corner torn away on some plates (the frame shows behind it).
  if (design === "contamination" || design === "biohazard") {
    g.globalCompositeOperation = "destination-out";
    g.beginPath();
    g.moveTo(w, h);
    g.lineTo(w - w * 0.2, h);
    g.lineTo(w - w * 0.08, h - h * 0.07);
    g.lineTo(w, h - h * 0.22);
    g.fill();
    g.globalCompositeOperation = "source-over";
  }

  const texture = new THREE.CanvasTexture(canvas);

  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  return texture;
}

/** The signs and beacons of the chamber, drawn; `update` pulses the beacons. */
export class FacilityMarkings {
  public readonly group = new THREE.Group();

  private readonly materials = new Map<SignDesign, THREE.Material | null>();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly lenses: Array<{
    material: THREE.MeshBasicMaterial;
    phase: number;
    dead: boolean;
  }> = [];

  constructor(
    signs: readonly SignDefinition[],
    beacons: readonly BeaconDefinition[],
  ) {
    this.group.name = "facility-markings";

    signs.forEach((s, i) => {
      const material = this.materialFor(s.design, 600 + i * 7);

      if (!material) return;

      const geometry = new THREE.PlaneGeometry(s.w, s.h);

      this.geometries.push(geometry);

      const mesh = new THREE.Mesh(geometry, material);

      mesh.name = `sign:${s.id}`;
      mesh.receiveShadow = true;

      if (s.design === "floor") {
        mesh.rotation.set(-Math.PI / 2, 0, s.yaw ?? 0);
        mesh.position.set(s.x, s.y + 0.006, s.z);
        mesh.renderOrder = 1;
      } else {
        mesh.rotation.set(0, Math.atan2(s.nx, s.nz), s.tilt ?? 0);
        mesh.position.set(s.x + s.nx * 0.012, s.y, s.z + s.nz * 0.012);
      }

      this.group.add(mesh);
    });

    const lens = new THREE.SphereGeometry(
      0.035,
      10,
      6,
      0,
      Math.PI * 2,
      0,
      Math.PI / 2,
    );

    lens.rotateX(Math.PI / 2);
    this.geometries.push(lens);

    for (const b of beacons) {
      const material = new THREE.MeshBasicMaterial({
        color: b.dead ? 0x0c1a10 : 0x1f7a34,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(lens, material);

      mesh.position.set(b.x + b.nx * 0.05, b.y, b.z + b.nz * 0.05);
      mesh.rotation.y = Math.atan2(b.nx, b.nz);
      this.group.add(mesh);
      this.lenses.push({ material, phase: b.phase, dead: b.dead ?? false });
    }
  }

  private materialFor(design: SignDesign, seed: number): THREE.Material | null {
    if (!this.materials.has(design)) {
      const map = signTexture(design, seed);

      this.materials.set(
        design,
        map
          ? new THREE.MeshStandardMaterial({
              map,
              roughness: design === "floor" ? 0.95 : 0.8,
              metalness: design === "floor" ? 0 : 0.15,
              alphaTest: design === "floor" ? 0 : 0.5,
              transparent: design === "floor",
              depthWrite: design !== "floor",
              polygonOffset: true,
              polygonOffsetFactor: -2,
              polygonOffsetUnits: -2,
            })
          : null,
      );
    }

    return this.materials.get(design) ?? null;
  }

  /** Pulses the beacons (a slow swell, each out of step with the others). */
  public update(time: number): void {
    for (const l of this.lenses) {
      if (l.dead) continue;

      const k = 0.5 + 0.5 * Math.sin((time / 2.6 + l.phase) * Math.PI * 2);

      l.material.color.setRGB(0.02 + 0.1 * k, 0.12 + 0.5 * k, 0.04 + 0.16 * k);
    }
  }

  public dispose(): void {
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials.values()) {
      (m as THREE.MeshStandardMaterial | null)?.map?.dispose();
      m?.dispose();
    }
    for (const l of this.lenses) l.material.dispose();
    this.group.removeFromParent();
  }
}
