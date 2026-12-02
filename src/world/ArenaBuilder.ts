import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import {
  ARENA_MAX_X,
  ARENA_MIN_X,
  OUTER_WALL_THICKNESS,
  PERIMETER_WALL_HEIGHT,
  ROOF_HIGH,
  ROOF_MID,
  SLIDE_COVER_THICKNESS,
  stairsToSteps,
  type ArenaLayout,
  type VentNetwork,
  type BoxSolid,
  type CylinderSolid,
  type LadderDefinition,
  type Overhead,
  type PartRole,
  type RampSolid,
  type StairsDefinition,
} from "./ArenaLayout";
import { createBrokenConcrete } from "./BrokenConcrete";
import { createBrokenSlabs } from "./BrokenSlab";
import { CEILING_SLAB_ID } from "./CeilingSlab";
import { createCeilingSlabMesh } from "./CeilingSlabMesh";
import { createCurvedTops } from "./CurvedTops";
import { createDecals, createPiles } from "./PileMeshes";
import { createSteelStructure } from "./SteelStructure";
import { createTankMesh } from "./TankMesh";
import { VENT_GRATING_PREFIX, grilleBars, isVentHatchId } from "./ArmoryVent";
import { isSlideHatch, slideDistance } from "./SlideHatch";
import { VENT_CELL, ventBlocks, ventCeilingY, ventFloorY } from "./Vents";
import {
  brickGroup,
  isBrickOuterWall,
  isBrickWall,
  rawSurfaceFor,
} from "./materials/WallSurfaces";
import { industrialMaterials } from "./materials/IndustrialMaterialLibrary";
import { METAL_TILE_METRES } from "./materials/MetalTexture";
import { useWorldSpaceUv } from "./materials/WorldSpaceUv";
import { weather } from "./materials/SurfaceWear";

/**
 * Graybox mesh builders. Each one turns a piece of the layout into meshes using
 * the shared geometries and materials below, so the whole arena is a handful of
 * materials and two geometries plus the ramp wedges.
 */

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const unitCylinder = new THREE.CylinderGeometry(1, 1, 1, 20);

/** Metal parts wear the same restrained scratches and rust as the steel. */
function worn(
  material: THREE.MeshStandardMaterial,
  exposure = 0.8,
  deck = false,
  kind: "metal" | "steel" | "cast" | "enamel" = "metal",
): THREE.MeshStandardMaterial {
  material.map = industrialMaterials.metalWearMap();
  useWorldSpaceUv(material, {
    tileMetres: METAL_TILE_METRES,
    macro: { frequency: 0.2, strength: 0.1 },
  });

  return weather(material, kind, { exposure, deck });
}

const materials = {
  ramp: weather(
    new THREE.MeshStandardMaterial({
      color: 0x7d8699,
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
    "concrete",
    { exposure: 1 },
  ),
  // Worn dark steel treads: scuffed and a little paler where they are used.
  stairs: worn(
    new THREE.MeshStandardMaterial({
      color: 0x5b6472,
      roughness: 0.78,
      metalness: 0.3,
    }),
    1,
    false,
    "steel",
  ),
  railing: worn(
    new THREE.MeshStandardMaterial({ color: 0x9aa7bd, roughness: 0.8 }),
    1,
    false,
    "steel",
  ),
  // Climbable ledges stand out so they are easy to find.
  ledge: new THREE.MeshStandardMaterial({ color: 0xb0865a, roughness: 0.9 }),
  roofTop: weather(
    new THREE.MeshStandardMaterial({
      color: 0x3c4658,
      roughness: 0.95,
    }),
    "concrete",
    { exposure: 1 },
  ),
  steel: worn(
    new THREE.MeshStandardMaterial({
      color: 0x5a6272,
      roughness: 0.55,
      metalness: 0.5,
    }),
    0.8,
    // Catwalks and bridges: tread plate underfoot.
    true,
  ),
  prop: weather(
    new THREE.MeshStandardMaterial({ color: 0x8c7c66, roughness: 0.9 }),
    "wood",
    { exposure: 0.8 },
  ),
  machinery: worn(
    new THREE.MeshStandardMaterial({
      color: 0x62707f,
      roughness: 0.6,
      metalness: 0.2,
    }),
    0.8,
    false,
    "cast",
  ),
  pipe: weather(
    new THREE.MeshStandardMaterial({
      color: 0x7c6a55,
      roughness: 0.5,
      metalness: 0.45,
    }),
    "pipe",
    { exposure: 0.9 },
  ),
  // A roof hatch: the ladders' dull yellow, so what can be used reads as such.
  hatch: weather(
    new THREE.MeshStandardMaterial({
      color: 0x93874a,
      roughness: 0.6,
      metalness: 0.4,
      emissive: 0x0e0c04,
    }),
    "hazard",
    { exposure: 0.6 },
  ),
  // The landing pad at a ladder's opening: the ladder's own dull yellow.
  hazard: weather(
    new THREE.MeshStandardMaterial({
      color: 0x93874a,
      roughness: 0.7,
      emissive: 0x0e0c04,
    }),
    "hazard",
    { exposure: 0.7 },
  ),
  duct: weather(
    new THREE.MeshStandardMaterial({ color: 0x4f5c6b, roughness: 0.7 }),
    "enamel",
    { exposure: 0.8 },
  ),
  glass: new THREE.MeshStandardMaterial({
    color: 0x6fa8c7,
    roughness: 0.2,
    transparent: true,
    opacity: 0.35,
    emissive: 0x16303f,
  }),
  roof: weather(
    new THREE.MeshStandardMaterial({
      color: 0x3e4756,
      roughness: 0.97,
      emissive: 0x07090d,
    }),
    "concrete",
    { exposure: 1 },
  ),
  ladder: weather(
    new THREE.MeshStandardMaterial({
      color: 0x93874a,
      roughness: 0.7,
      metalness: 0.1,
      // A trace of glow so a ladder is still found in the dark.
      emissive: 0x0e0c04,
    }),
    "hazard",
    { exposure: 0.7 },
  ),
  pillar: weather(
    new THREE.MeshStandardMaterial({ color: 0x9aa2af, roughness: 0.85 }),
    "steel",
    { exposure: 0.9 },
  ),
};

/** The ladders' worn yellow metal, shared by anything else made to match it (the armory's chain). */
export const ladderMaterial = materials.ladder;

/** Floors and walls are not here: their concrete and brick come from the material library. */
const roleMaterials: Record<
  Exclude<PartRole, "floor" | "wall">,
  THREE.Material
> = {
  railing: materials.railing,
  ledge: materials.ledge,
  // Roofs and ceilings: dark concrete with engraved stripes.
  roof: industrialMaterials.ceiling(),
  catwalk: materials.steel,
  prop: materials.prop,
  machinery: materials.machinery,
  hatch: materials.hatch,
};

function blockMesh(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  height: number,
  material: THREE.Material,
  base = 0,
  grow = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(unitBox, material);

  // `grow` pushes the sides and the underside out by that much (never the top,
  // so nothing stands higher): drawn walls, roofs and floors then overlap where
  // they meet, and no hairline crack opens at a seam to show a lit surface behind.
  mesh.scale.set(
    maxX - minX + grow * 2,
    height - base + grow,
    maxZ - minZ + grow * 2,
  );
  mesh.position.set(
    (minX + maxX) / 2,
    (height + base - grow) / 2,
    (minZ + maxZ) / 2,
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return mesh;
}

/** Merges boxes (centre x, y, z and size x, y, z) into one mesh. */
function mergedBoxes(
  boxes: Array<[number, number, number, number, number, number]>,
  material: THREE.Material,
  shadows = true,
  // False for the vent's own surfaces: the sky light's one shadow map covers
  // the whole map, so its edges across a tunnel 1.2 m wide are coarse and flicker.
  receive = true,
): THREE.Mesh | null {
  if (boxes.length === 0) {
    return null;
  }

  const parts = boxes.map(([x, y, z, sx, sy, sz]) => {
    const geometry = new THREE.BoxGeometry(sx, sy, sz);

    geometry.translate(x, y, z);

    return geometry;
  });
  const merged = mergeGeometries(parts, false);

  for (const part of parts) {
    part.dispose();
  }

  const mesh = new THREE.Mesh(merged, material);

  mesh.castShadow = shadows;
  mesh.receiveShadow = receive;

  return mesh;
}

/** The Armory vent's grille: the floor grating's steel, a little lighter so it reads overhead. */
const ventGrille = weather(
  new THREE.MeshStandardMaterial({
    name: "VentGrille",
    color: 0x050506,
    roughness: 0.7,
    metalness: 0.3,
    emissive: 0x000000,
  }),
  "metal",
  { exposure: 0.6 },
);

const ventInterior = new THREE.MeshStandardMaterial({
  name: "VentInterior",
  color: 0x1c1d20,
  roughness: 0.85,
  metalness: 0.2,
  emissive: 0x000000,
});

/** The upper tunnels' lining: dark, a little lighter than the floor. */
const ventWall = new THREE.MeshStandardMaterial({
  name: "VentWall",
  color: 0x0c0c0f,
  roughness: 0.9,
  metalness: 0.1,
});

/** The tunnel floor: darker than the walls, so nothing flickers on it. */
const ventFloor = new THREE.MeshStandardMaterial({
  name: "VentFloor",
  color: 0x050507,
  roughness: 0.9,
  metalness: 0.1,
});

const ventBars = weather(
  new THREE.MeshStandardMaterial({
    name: "VentGrate",
    color: 0x34363a,
    roughness: 0.6,
    metalness: 0.5,
    emissive: 0x000000,
  }),
  "metal",
  { exposure: 0.6 },
);

/**
 * The arena floor, in pieces round the grates: a real hole under each grate
 * (so you see the vent and the dark tunnel through the bars), the rest slab.
 */
export function createArenaFloor(layout: ArenaLayout): THREE.Group {
  const group = new THREE.Group();
  const halfZ = layout.depth / 2;
  const sunken = layout.sunkenFloors ?? [];
  // Sunk parts of the floor are cut out like the grates, and drawn lower.
  const holes = [...ventBlocks(layout.vents), ...sunken];
  const xs = new Set<number>([ARENA_MIN_X, ARENA_MAX_X]);
  const zs = new Set<number>([-halfZ, halfZ]);

  for (const g of holes) {
    xs.add(g.minX);
    xs.add(g.maxX);
    zs.add(g.minZ);
    zs.add(g.maxZ);
  }

  // Lines a rounding error apart are one line: otherwise a sliver of slab, no
  // thicker than the error, is left between them, and at the edge of a sunk
  // floor its face stands up out of the pit as a band nothing stops (the
  // vents' 1.2 m blocks end at z 6.000000000000001, the Ruins hall at 6).
  const merged = (values: Set<number>): number[] =>
    [...values]
      .sort((a, b) => a - b)
      .filter((v, i, list) => i === 0 || v - list[i - 1] > 1e-6);
  const xList = merged(xs);
  const zList = merged(zs);
  const cells: Array<[number, number, number, number, number, number]> = [];

  for (let i = 0; i + 1 < xList.length; i++) {
    for (let j = 0; j + 1 < zList.length; j++) {
      const cx = (xList[i] + xList[i + 1]) / 2;
      const cz = (zList[j] + zList[j + 1]) / 2;

      if (
        holes.some(
          (b) => cx > b.minX && cx < b.maxX && cz > b.minZ && cz < b.maxZ,
        )
      ) {
        continue;
      }

      cells.push([
        cx,
        -0.2,
        cz,
        xList[i + 1] - xList[i],
        0.4,
        zList[j + 1] - zList[j],
      ]);
    }
  }

  // The sunk floors: the same slab, its top at their level.
  for (const s of sunken) {
    cells.push([
      (s.minX + s.maxX) / 2,
      s.y - 0.2,
      (s.minZ + s.maxZ) / 2,
      s.maxX - s.minX,
      0.4,
      s.maxZ - s.minZ,
    ]);
  }

  const floor = mergedBoxes(cells, industrialMaterials.floor("worn"), false);

  if (floor) {
    group.add(floor);
  }

  return group;
}

/**
 * The ventilation system: the dark tunnel floor and walls under the arena floor
 * (built on the 0.6 m grid, closed on every side but where tunnels join, with
 * the underside of the floor slab as the ceiling) and, in the floor, a thin
 * metal grating over the whole path: a frame, narrow bars along its length
 * with small gaps between. The grating is cut into 1.2 m blocks, each its own
 * panel object `ventblock:<id>`, hinged on one edge (so only the block being
 * climbed through swings open).
 */
function createVentNetwork(group: THREE.Group, network: VentNetwork): void {
  const { tunnels } = network;
  const floorY = ventFloorY(network);
  const ceilingY = ventCeilingY(network);

  if (tunnels.length === 0) {
    return;
  }

  const cell = VENT_CELL;
  const open = new Set<string>();
  const key = (i: number, j: number): string => `${i},${j}`;

  for (const t of tunnels) {
    const i0 = Math.round(t.minX / cell);
    const i1 = Math.round(t.maxX / cell);
    const j0 = Math.round(t.minZ / cell);
    const j1 = Math.round(t.maxZ / cell);

    for (let i = i0; i < i1; i++) {
      for (let j = j0; j < j1; j++) {
        open.add(key(i, j));
      }
    }
  }

  const floors: Array<[number, number, number, number, number, number]> = [];
  const walls: Array<[number, number, number, number, number, number]> = [];
  const height = ceilingY - floorY;
  const wallY = floorY + height / 2;
  const thick = 0.15;

  for (const cellKey of open) {
    const [i, j] = cellKey.split(",").map(Number);
    const cx = (i + 0.5) * cell;
    const cz = (j + 0.5) * cell;

    // (4 mm proud of the cut concrete floor under it: at the same height the
    // two fought and the tunnel floor flickered in stripes.)
    floors.push([cx, floorY - 0.046, cz, cell, 0.1, cell]);

    if (!open.has(key(i - 1, j))) {
      walls.push([cx - cell / 2 + thick / 2, wallY, cz, thick, height, cell]);
    }

    if (!open.has(key(i + 1, j))) {
      walls.push([cx + cell / 2 - thick / 2, wallY, cz, thick, height, cell]);
    }

    if (!open.has(key(i, j - 1))) {
      walls.push([cx, wallY, cz - cell / 2 + thick / 2, cell, height, thick]);
    }

    if (!open.has(key(i, j + 1))) {
      walls.push([cx, wallY, cz + cell / 2 - thick / 2, cell, height, thick]);
    }
  }

  for (const part of [
    mergedBoxes(floors, ventFloor, false, false),
    // The upper network's tunnel is cut into the solid upper floor, whose cut
    // faces are its walls: no separate wall panels there.
    network.surfaceY > 0
      ? null
      : mergedBoxes(walls, ventInterior, false, false),
  ]) {
    if (part) {
      group.add(part);
    }
  }

  for (const block of ventBlocks(network)) {
    const bars: Array<[number, number, number, number, number, number]> = [];
    const cx = (block.minX + block.maxX) / 2;
    const cz = (block.minZ + block.maxZ) / 2;
    const w = block.maxX - block.minX;
    const d = block.maxZ - block.minZ;
    const rim = 0.05;
    const barH = 0.06;

    // The block's own frame: it reads as a panel set into the floor.
    bars.push([cx, 0, block.minZ + rim / 2, w, barH, rim]);
    bars.push([cx, 0, block.maxZ - rim / 2, w, barH, rim]);
    bars.push([block.minX + rim / 2, 0, cz, rim, barH, d - rim * 2]);
    bars.push([block.maxX - rim / 2, 0, cz, rim, barH, d - rim * 2]);

    // Narrow bars (3 cm) along the way the tunnel runs, 9 cm gaps between.
    const pitch = 0.12;

    if (block.alongX) {
      for (
        let z = block.minZ + rim + pitch / 2;
        z < block.maxZ - rim;
        z += pitch
      ) {
        bars.push([cx, 0, z, w - rim * 2, barH, 0.03]);
      }

      bars.push([cx, -0.04, cz, 0.04, 0.04, d - rim * 2]);
    } else {
      for (
        let x = block.minX + rim + pitch / 2;
        x < block.maxX - rim;
        x += pitch
      ) {
        bars.push([x, 0, cz, 0.03, barH, d - rim * 2]);
      }

      bars.push([cx, -0.04, cz, w - rim * 2, 0.04, 0.04]);
    }

    const mesh = mergedBoxes(bars, ventBars, false);

    if (mesh) {
      const holder = new THREE.Group();

      // The block hinges on its minX edge: the holder sits on the hinge and the
      // bars (built in world coordinates) are offset back, so rotating the
      // holder about z swings the panel up and open.
      const hingeX = block.minX;
      const hingeZ = (block.minZ + block.maxZ) / 2;

      holder.name = `ventblock:${block.id}`;
      holder.userData.block = block;
      // (6 mm under the floor line: the landing pad beside it tops out at
      // 0.03 m, the same height as these bars, and the two flickered.)
      holder.position.set(hingeX, block.y - 0.006, hingeZ);
      mesh.position.set(-hingeX, 0, -hingeZ);
      holder.add(mesh);
      group.add(holder);
    }
  }
}

/** The ventilation systems: the arena floor's and the upper floor's. */
export function createVents(layout: ArenaLayout): THREE.Group {
  const group = new THREE.Group();

  group.name = "Vents";
  createVentNetwork(group, layout.vents);
  createVentNetwork(group, layout.upperVents);

  return group;
}

/** A wall all round the edge of the map, up to the first floor's roofs (the frame above it is open). */
export function createOuterWalls(layout: ArenaLayout): THREE.Group {
  const group = new THREE.Group();
  const halfZ = layout.depth / 2;
  const t = OUTER_WALL_THICKNESS;
  const midX = (ARENA_MIN_X + ARENA_MAX_X) / 2;

  const walls: Array<[string, number, number, number, number]> = [
    ["north", midX, -halfZ - t / 2, layout.width + t * 2, t],
    ["south", midX, halfZ + t / 2, layout.width + t * 2, t],
    ["west", ARENA_MIN_X - t / 2, 0, t, layout.depth],
    ["east", ARENA_MAX_X + t / 2, 0, t, layout.depth],
  ];

  for (const [side, x, z, width, depth] of walls) {
    group.add(
      blockMesh(
        x - width / 2,
        x + width / 2,
        z - depth / 2,
        z + depth / 2,
        PERIMETER_WALL_HEIGHT,
        isBrickOuterWall(side)
          ? industrialMaterials.brick("worn")
          : industrialMaterials.paintedConcrete(
              industrialMaterials.paintedVariantFor(`outer-${side}`),
            ),
      ),
    );
  }

  return group;
}

/** How far a drawn wall, roof or floor reaches into its neighbours (m). */
const SEAM_OVERLAP = 0.012;

/** What a wall (or an unfinished surface) with this id is drawn in. */
export function wallMaterialFor(id: string): THREE.Material {
  const raw = rawSurfaceFor(id);

  return raw
    ? industrialMaterials.raw(raw)
    : isBrickWall(id)
      ? industrialMaterials.brick(
          industrialMaterials.brickVariantFor(brickGroup(id)),
        )
      : industrialMaterials.paintedConcrete(
          industrialMaterials.paintedVariantFor(id),
        );
}

/** A floor slab, wall, railing or ledge: coloured by its role. */
export function createPlatform(
  solid: BoxSolid,
  holes: ReadonlyArray<{
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    bottom?: number;
  }> = [],
  voids: ReadonlyArray<{
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    bottom: number;
    top: number;
  }> = [],
): THREE.Object3D {
  const mesh = blockMesh(
    solid.minX,
    solid.maxX,
    solid.minZ,
    solid.maxZ,
    solid.height,
    solid.glass
      ? industrialMaterials.glass()
      : solid.role === "wall" || rawSurfaceFor(solid.id)
        ? wallMaterialFor(solid.id)
        : solid.role === "railing"
          ? // Concrete barriers: three looks, spread by id (the slices of
            // one barrier share its look).
            industrialMaterials.barrier(
              industrialMaterials.barrierVariantFor(solid.id.split("~")[0]),
            )
          : solid.role && solid.role !== "floor"
            ? roleMaterials[solid.role]
            : industrialMaterials.floor(
                // (The slices of one floor share its look: a seam of two textures runs
                // between neighbours otherwise.)
                industrialMaterials.floorVariantFor(solid.id.split("~")[0]),
              ),
    solid.base ?? solid.bottom ?? 0,
    !solid.glass &&
      (solid.role === "wall" || solid.role === "roof" || solid.role === "floor")
      ? SEAM_OVERLAP
      : 0,
  );

  // Glass is seen through: it casts no shadow and is drawn after what is behind it.
  if (solid.glass) {
    mesh.castShadow = false;
    mesh.renderOrder = 2;
  }

  // The Armory vent's fixed gratings: open bars, solid to stand on.
  if (solid.id.startsWith(VENT_GRATING_PREFIX)) {
    return createVentGrating(solid);
  }

  // A hatch is a panel a touch smaller than its hole, so it never fights the roof.
  if (solid.role === "hatch") {
    return createHatchPanel(solid, mesh);
  }

  // Low roofs (over rooms) let the light through so a room is readable inside.
  if (solid.role === "roof" && solid.height < ROOF_MID - 0.01) {
    mesh.castShadow = false;
  }

  // A floor with vent openings in it is cut into pieces (one merged mesh, the
  // same material): the grating blocks are open right through, and the whole
  // tunnel (`voids`) is hollow between its floor and its ceiling, so the tunnel
  // shows its cut faces even under the plain floor left at a ladder or a wall.
  if (holes.length > 0 || voids.length > 0) {
    const base = solid.base ?? solid.bottom ?? 0;
    const xs = [
      solid.minX,
      solid.maxX,
      ...holes.flatMap((h) => [h.minX, h.maxX]),
      ...voids.flatMap((h) => [h.minX, h.maxX]),
    ]
      .filter((v) => v >= solid.minX && v <= solid.maxX)
      .sort((a, c) => a - c);
    const zs = [
      solid.minZ,
      solid.maxZ,
      ...holes.flatMap((h) => [h.minZ, h.maxZ]),
      ...voids.flatMap((h) => [h.minZ, h.maxZ]),
    ]
      .filter((v) => v >= solid.minZ && v <= solid.maxZ)
      .sort((a, c) => a - c);
    const cells: Array<[number, number, number, number, number, number]> = [];
    const inside = (
      r: { minX: number; maxX: number; minZ: number; maxZ: number },
      x: number,
      z: number,
    ): boolean => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ;
    const add = (
      cx: number,
      cz: number,
      w: number,
      d: number,
      y0: number,
      y1: number,
    ): void => {
      if (y1 - y0 > 1e-6) {
        cells.push([cx, (y0 + y1) / 2, cz, w, y1 - y0, d]);
      }
    };

    for (let i = 0; i + 1 < xs.length; i++) {
      for (let j = 0; j + 1 < zs.length; j++) {
        const w = xs[i + 1] - xs[i];
        const d = zs[j + 1] - zs[j];

        if (w < 1e-6 || d < 1e-6) continue;

        const cx = (xs[i] + xs[i + 1]) / 2;
        const cz = (zs[j] + zs[j + 1]) / 2;
        const hole = holes.find((h) => inside(h, cx, cz));
        const hollow = voids.find((v) => inside(v, cx, cz));

        if (hole) {
          // Open right through, down to the tunnel's floor.
          add(cx, cz, w, d, base, hole.bottom ?? base);
        } else if (hollow) {
          // Solid below the tunnel's floor and above its ceiling only.
          add(cx, cz, w, d, base, hollow.bottom);
          add(cx, cz, w, d, hollow.top, solid.height);
        } else {
          add(cx, cz, w, d, base, solid.height);
        }
      }
    }

    const cut = mergedBoxes(cells, mesh.material as THREE.Material, true);

    if (cut) {
      // The cut faces of the tunnel are the same blotchy concrete as the
      // floor, lit by lamps and shadowed in hard patches. A dark lining just
      // inside them (walls and a floor strip, no shadows received) calms it.
      const lining: Array<[number, number, number, number, number, number]> =
        [];
      const t = 0.02;

      for (const v of voids) {
        const x0 = Math.max(v.minX, solid.minX);
        const x1 = Math.min(v.maxX, solid.maxX);
        const z0 = Math.max(v.minZ, solid.minZ);
        const z1 = Math.min(v.maxZ, solid.maxZ);
        const h = v.top - v.bottom;
        const cy = (v.top + v.bottom) / 2;

        if (x1 <= x0 || z1 <= z0 || h <= 0) continue;

        lining.push(
          [x0 + t / 2, cy, (z0 + z1) / 2, t, h, z1 - z0],
          [x1 - t / 2, cy, (z0 + z1) / 2, t, h, z1 - z0],
          [(x0 + x1) / 2, cy, z0 + t / 2, x1 - x0, h, t],
          [(x0 + x1) / 2, cy, z1 - t / 2, x1 - x0, h, t],
          [
            (x0 + x1) / 2,
            v.bottom + 0.001,
            (z0 + z1) / 2,
            x1 - x0,
            0.004,
            z1 - z0,
          ],
        );
      }

      const dark = mergedBoxes(lining, ventWall, false, false);

      if (dark) {
        const both = new THREE.Group();

        both.add(cut, dark);

        return both;
      }

      return cut;
    }
  }

  return mesh;
}

/** A fixed vent grating: the hatch grille's bars and frame, not on a hinge. */
function createVentGrating(solid: BoxSolid): THREE.Group {
  const group = new THREE.Group();

  group.name = `grating:${solid.id}`;
  group.position.set(
    solid.minX + 0.02,
    solid.height + 0.01,
    (solid.minZ + solid.maxZ) / 2,
  );

  const grille = mergedBoxes(grilleBars(solid), ventGrille, false);

  if (grille) {
    group.add(grille);
  }

  return group;
}

/**
 * The hatch panel on a hinge along its west edge. Shut it lies in the roof; open
 * (rotation.z about +1.75 rad, set by the game) it stands up at the hinge,
 * leaning back over the roof beyond the hole and still in view. It is solid
 * while open (see hatchLid). Named `hatch:<id>`.
 */
function createHatchPanel(solid: BoxSolid, mesh: THREE.Mesh): THREE.Group {
  const pivot = new THREE.Group();

  if (isVentHatchId(solid.id)) {
    // The Armory vent: a netted grille with real gaps, on a hinge on its west edge.
    pivot.name = `hatch:${solid.id}`;
    pivot.position.set(
      solid.minX + 0.02,
      solid.height + 0.01,
      (solid.minZ + solid.maxZ) / 2,
    );

    const grille = mergedBoxes(grilleBars(solid), ventGrille, false);

    if (grille) {
      pivot.add(grille);
    }

    // A sliding cover: it rises from the opening, slides toward -z over the
    // roof and settles on it (the game moves it; see Game.updateHatches).
    if (isSlideHatch(solid.id)) {
      pivot.userData.slide = {
        baseY: pivot.position.y,
        baseZ: pivot.position.z,
        distance: slideDistance(solid.maxZ - solid.minZ),
        // The bars hang 0.1 m under the pivot: they come to rest on the roof.
        restY: ROOF_HIGH + SLIDE_COVER_THICKNESS + 0.1,
        // It clears the curb round the opening on its way.
        hump: 0.15,
        progress: 0,
      };
    }

    return pivot;
  }

  const width = (solid.maxX - solid.minX) * 0.96;

  pivot.name = `hatch:${solid.id}`;
  pivot.position.set(
    solid.minX + 0.02,
    solid.height + 0.01,
    (solid.minZ + solid.maxZ) / 2,
  );

  // The panel hangs off the hinge: it extends east, its top at the pivot.
  mesh.scale.x = width;
  mesh.scale.z = (solid.maxZ - solid.minZ) * 0.96;
  mesh.position.set(width / 2, -mesh.scale.y / 2, 0);
  pivot.add(mesh);

  return pivot;
}

/** A roof or a beam: drawn, never solid. */
export function createOverhead(overhead: Overhead): THREE.Mesh {
  const mesh = blockMesh(
    overhead.minX,
    overhead.maxX,
    overhead.minZ,
    overhead.maxZ,
    overhead.top,
    materials[overhead.material ?? "roof"],
    overhead.bottom,
  );

  // Room roofs let the light through so a room is readable inside (graybox).
  // Steel beams, pipes and ducts cast shadows; glass does not.
  const solid =
    overhead.material !== undefined && overhead.material !== "glass";

  mesh.castShadow = solid;
  mesh.receiveShadow = true;

  return mesh;
}

/** Two rails and a rung every 30 cm, from the foot to a metre above the top. */
export function createLadder(ladder: LadderDefinition): THREE.Group {
  const group = new THREE.Group();
  const height = ladder.topY - ladder.bottomY + 1;
  const half = ladder.width / 2;

  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(unitBox, materials.ladder);

    rail.scale.set(0.07, height, 0.07);
    rail.position.set(side * half, ladder.bottomY + height / 2, 0);
    group.add(rail);
  }

  // The rungs are one instanced mesh, however tall the ladder is.
  const rungs: number[] = [];

  for (let y = ladder.bottomY + 0.3; y < ladder.bottomY + height; y += 0.3) {
    rungs.push(y);
  }

  const rungMesh = new THREE.InstancedMesh(
    unitBox,
    materials.ladder,
    rungs.length,
  );
  const matrix = new THREE.Matrix4();

  rungs.forEach((y, index) => {
    matrix.compose(
      new THREE.Vector3(0, y, 0),
      new THREE.Quaternion(),
      new THREE.Vector3(ladder.width, 0.05, 0.05),
    );
    rungMesh.setMatrixAt(index, matrix);
  });
  rungMesh.frustumCulled = false;
  group.add(rungMesh);

  // The ladder's local x runs across the face.
  const alongX = ladder.normal.endsWith("z");

  group.position.set(ladder.x, 0, ladder.z);
  group.rotation.y = alongX ? 0 : Math.PI / 2;

  return group;
}

/** A wedge: the low edge sits on the floor, the high edge is `height` up. */
export function createRamp(solid: RampSolid): THREE.Mesh {
  const alongX = solid.direction.endsWith("x");
  const rising = solid.direction.startsWith("+");
  const { minX, maxX, minZ, maxZ, height } = solid;

  // Four footprint corners as [x, z, y].
  const heightAt = (x: number, z: number): number => {
    const along = alongX ? x : z;
    const low = alongX ? (rising ? minX : maxX) : rising ? minZ : maxZ;
    const length = alongX ? maxX - minX : maxZ - minZ;

    return (Math.abs(along - low) / length) * height;
  };

  const corner = (x: number, z: number): [number, number, number] => [
    x,
    heightAt(x, z),
    z,
  ];
  const floorCorner = (x: number, z: number): [number, number, number] => [
    x,
    0,
    z,
  ];

  const a = corner(minX, minZ);
  const b = corner(maxX, minZ);
  const c = corner(maxX, maxZ);
  const d = corner(minX, maxZ);
  const fa = floorCorner(minX, minZ);
  const fb = floorCorner(maxX, minZ);
  const fc = floorCorner(maxX, maxZ);
  const fd = floorCorner(minX, maxZ);

  const triangles = [
    // sloped top
    a,
    d,
    c,
    a,
    c,
    b,
    // sides
    a,
    fa,
    fb,
    a,
    fb,
    b,
    d,
    fd,
    fc,
    d,
    fc,
    c,
    a,
    fa,
    fd,
    a,
    fd,
    d,
    b,
    fb,
    fc,
    b,
    fc,
    c,
  ];

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(triangles.flat(), 3),
  );
  geometry.computeVertexNormals();

  const mesh = new THREE.Mesh(geometry, materials.ramp);

  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return mesh;
}

export function createStairs(stairs: StairsDefinition): THREE.Group {
  const group = new THREE.Group();

  for (const step of stairsToSteps(stairs)) {
    group.add(
      blockMesh(
        step.minX,
        step.maxX,
        step.minZ,
        step.maxZ,
        step.height,
        materials.stairs,
      ),
    );
  }

  return group;
}

export function createPillar(solid: CylinderSolid): THREE.Mesh {
  // The tanks on the roofs are a proper tank on a steel stand.
  if (solid.id.startsWith("tank")) {
    return createTankMesh(solid);
  }

  const mesh = new THREE.Mesh(unitCylinder, materials.pillar);

  const base = solid.bottom ?? 0;

  mesh.scale.set(solid.radius, solid.height - base, solid.radius);
  mesh.position.set(solid.x, (solid.height + base) / 2, solid.z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return mesh;
}

/** Tilted tinted-glass panes, as one mesh with a darker, bluer tint than the flat glass. */
const tintedGlass = new THREE.MeshStandardMaterial({
  name: "TintedGlass",
  color: 0x3d5566,
  roughness: 0.18,
  metalness: 0,
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
  side: THREE.DoubleSide,
});

export function createGlassPanes(layout: ArenaLayout): THREE.Group {
  const group = new THREE.Group();

  group.name = "GlassPanes";

  if (layout.panes.length === 0) {
    return group;
  }

  const positions: number[] = [];

  for (const pane of layout.panes) {
    const [a, b, c, d] = pane.corners;

    for (const point of [a, b, c, a, c, d]) {
      positions.push(point[0], point[1], point[2]);
    }
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.computeVertexNormals();

  const mesh = new THREE.Mesh(geometry, tintedGlass);

  mesh.renderOrder = 2;
  group.add(mesh);

  return group;
}

/** The side of the squares the map's plain boxes are merged in (m). */
const BOX_TILE = 16;

/** Each material's twin for merged boxes (see bakeBoxes). */
const bakedVariants = new Map<THREE.Material, THREE.Material>();

/**
 * The material a merged box mesh is drawn in: the material itself, or, for one
 * whose wear reads its box's size and foot from the mesh (weathered, not
 * `local` and not `mixed`), a twin that reads them from the vertices (the
 * `aWxBox` attribute). Null for a material that cannot be merged unchanged.
 */
function bakedMaterial(material: THREE.Material): THREE.Material | null {
  if (!material.userData.weathered) {
    return material;
  }

  const key = material.customProgramCacheKey();
  const wear = /\|wear:([a-z]+):(\d):/.exec(key);

  if (!wear || wear[1] === "mixed" || wear[2] === "1") {
    return null;
  }

  let twin = bakedVariants.get(material);

  if (!twin) {
    twin = material.clone();
    twin.onBeforeCompile = material.onBeforeCompile;
    twin.customProgramCacheKey = () => `${key}|bakedBox`;
    twin.userData = material.userData;
    (twin as THREE.MeshStandardMaterial).defines = {
      ...((material as THREE.MeshStandardMaterial).defines ?? {}),
      WX_BAKED_BOX: "",
    };
    bakedVariants.set(material, twin);
  }

  return twin;
}

/**
 * Merges the map's plain boxes (walls, floors, ledges, props: every scaled
 * unit box `blockMesh` made, among `arena`'s own children) into one mesh per
 * material for each square of the map they stand in: some three hundred
 * separate meshes, each a draw in every pass (the camera's and each shadow
 * map's), become a few dozen. Drawn exactly as before: the world texture's
 * choice of face and the wear at a box's edges and foot read each box's size
 * from its mesh, so each vertex carries its own box's (its normal scaled by
 * the box, as the shaders saw it, and the wear's two numbers in `aWxBox`).
 * Run on what `buildArena` made, before it is drawn.
 */
export function bakeBoxes(arena: THREE.Group): void {
  const groups = new Map<string, { material: THREE.Material; meshes: THREE.Mesh[] }>();
  const ids = new Map<THREE.Material, number>();

  for (const child of arena.children) {
    const mesh = child as THREE.Mesh;

    if (
      !mesh.isMesh ||
      mesh.geometry !== unitBox ||
      mesh.name !== "" ||
      mesh.children.length > 0 ||
      mesh.renderOrder !== 0 ||
      Array.isArray(mesh.material) ||
      mesh.material.transparent ||
      // (Turned: never, from blockMesh; left alone if it ever is.)
      mesh.rotation.x !== 0 ||
      mesh.rotation.y !== 0 ||
      mesh.rotation.z !== 0
    ) {
      continue;
    }

    const material = bakedMaterial(mesh.material);

    if (!material) {
      continue;
    }

    if (!ids.has(material)) {
      ids.set(material, ids.size);
    }

    const key = [
      ids.get(material),
      mesh.castShadow ? 1 : 0,
      mesh.receiveShadow ? 1 : 0,
      Math.floor(mesh.position.x / BOX_TILE),
      Math.floor(mesh.position.z / BOX_TILE),
    ].join(",");
    const group = groups.get(key) ?? { material, meshes: [] };

    group.meshes.push(mesh);
    groups.set(key, group);
  }

  const source = unitBox.getAttribute("position");
  const sourceNormal = unitBox.getAttribute("normal");
  const sourceUv = unitBox.getAttribute("uv");

  for (const { material, meshes } of groups.values()) {
    if (meshes.length < 2) {
      continue;
    }

    const parts = meshes.map((mesh) => {
      const { x: sx, y: sy, z: sz } = mesh.scale;
      const { x: px, y: py, z: pz } = mesh.position;
      const count = source.count;
      const position = new Float32Array(count * 3);
      const normal = new Float32Array(count * 3);
      const box = new Float32Array(count * 2);

      for (let i = 0; i < count; i++) {
        const x = source.getX(i);
        const y = source.getY(i);
        const z = source.getZ(i);
        const nx = sourceNormal.getX(i);
        const ny = sourceNormal.getY(i);
        const nz = sourceNormal.getZ(i);

        position[i * 3] = px + x * sx;
        position[i * 3 + 1] = py + y * sy;
        position[i * 3 + 2] = pz + z * sz;
        normal[i * 3] = nx * sx;
        normal[i * 3 + 1] = ny * sy;
        normal[i * 3 + 2] = nz * sz;

        // The wear shader's own sums for this vertex of a scaled unit box.
        const ax = Math.abs(x);
        const ay = Math.abs(y);
        const az = Math.abs(z);
        const mx = Math.abs(nx);
        const my = Math.abs(ny);
        const mz = Math.abs(nz);
        const qx = (0.5 - ax) * sx;
        const qy = (0.5 - ay) * sy;
        const qz = (0.5 - az) * sz;
        const e =
          my > Math.max(mx, mz)
            ? Math.min(qx, qz)
            : mx > mz
              ? Math.min(qy, qz)
              : Math.min(qx, qy);
        const inBox = Math.max(ax, ay, az) < 0.5001;

        box[i * 2] = inBox ? Math.max(e, 0) : 9;
        box[i * 2 + 1] = inBox ? (y + 0.5) * sy : 9;
      }

      const geometry = new THREE.BufferGeometry();

      geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
      geometry.setAttribute("uv", sourceUv.clone());
      geometry.setAttribute("aWxBox", new THREE.BufferAttribute(box, 2));
      geometry.setIndex(unitBox.index);

      return geometry;
    });

    const merged = mergeGeometries(parts, false);

    for (const part of parts) {
      part.dispose();
    }

    const out = new THREE.Mesh(merged, material);

    out.castShadow = meshes[0].castShadow;
    out.receiveShadow = meshes[0].receiveShadow;

    for (const mesh of meshes) {
      arena.remove(mesh);
    }

    arena.add(out);
  }
}

/** The whole map as one group. */
export function buildArena(layout: ArenaLayout): THREE.Group {
  const arena = new THREE.Group();

  arena.name = "ArenaGeometry";
  arena.add(createArenaFloor(layout));
  arena.add(createVents(layout));
  arena.add(createOuterWalls(layout));

  const upperBlocks = ventBlocks(layout.upperVents).map((v) => ({
    ...v,
    bottom: ventFloorY(layout.upperVents),
  }));

  for (const platform of layout.platforms) {
    // Collision only: drawn as a broken slab (see BrokenSlab).
    if (platform.hidden) continue;

    // The vent openings set into this floor (same height, inside its bounds).
    const holes =
      platform.role === "floor"
        ? upperBlocks.filter(
            (v) =>
              Math.abs(v.y - platform.height) < 0.05 &&
              v.minX >= platform.minX - 1e-6 &&
              v.maxX <= platform.maxX + 1e-6 &&
              v.minZ >= platform.minZ - 1e-6 &&
              v.maxZ <= platform.maxZ + 1e-6,
          )
        : [];

    // The tunnel itself, hollow under the floor (also under any plain floor).
    const voids =
      platform.role === "floor" &&
      Math.abs(layout.upperVents.surfaceY - platform.height) < 0.05
        ? layout.upperVents.tunnels
            .filter(
              (t) =>
                t.minX >= platform.minX - 1e-6 &&
                t.maxX <= platform.maxX + 1e-6 &&
                t.minZ >= platform.minZ - 1e-6 &&
                t.maxZ <= platform.maxZ + 1e-6,
            )
            .map((t) => ({
              ...t,
              bottom: ventFloorY(layout.upperVents),
              top: ventCeilingY(layout.upperVents),
            }))
        : [];

    // The wooden slab in the Generator Room's roof is drawn as boards.
    arena.add(
      platform.id === CEILING_SLAB_ID
        ? createCeilingSlabMesh()
        : createPlatform(platform, holes, voids),
    );
  }

  for (const ramp of layout.ramps) {
    arena.add(createRamp(ramp));
  }

  for (const stairs of layout.stairs) {
    arena.add(createStairs(stairs));
  }

  for (const wall of layout.walls) {
    // A pile's hidden boxes are collision only: its pieces are drawn below.
    if (!wall.hidden) {
      arena.add(createPlatform(wall));
    }
  }

  arena.add(createBrokenConcrete(layout.brokenConcrete ?? [], wallMaterialFor));
  arena.add(
    createBrokenSlabs(layout.brokenSlabs ?? [], (id) =>
      industrialMaterials.floor(industrialMaterials.floorVariantFor(id)),
    ),
  );
  arena.add(createPiles(layout));
  arena.add(createGlassPanes(layout));
  arena.add(createCurvedTops(layout));
  arena.add(createDecals(layout));

  for (const overhead of layout.overheads) {
    arena.add(createOverhead(overhead));
  }

  for (const ladder of layout.ladders) {
    arena.add(createLadder(ladder));
  }

  const steel = createSteelStructure(layout.steel);

  if (steel) {
    arena.add(steel);
  }

  for (const pillar of layout.pillars) {
    arena.add(createPillar(pillar));
  }

  return arena;
}
