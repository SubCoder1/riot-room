/**
 * Which meshes room visibility may ever hide, how each is recognised again
 * (a signature), and the rooms' boxes. Shared by the bake and the runtime so
 * both always agree.
 */
import * as THREE from "three";

import type { ArenaLayout } from "../../world/ArenaLayout";

/** A room's box: its footprint, and the heights it spans. */
export interface RoomBox {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  bottom: number;
  top: number;
  /** Floors it is stood on (the server room has a lower one). */
  floors: number[];
}

const LOWER_FLOOR: Record<string, number> = { "room-server": 0 };

export function roomBoxes(layout: ArenaLayout): RoomBox[] {
  return layout.rooms.map((room) => {
    let top = room.floorY + 3.8;

    for (const wall of layout.walls) {
      if (wall.id.startsWith(`${room.id}-wall`)) {
        top = Math.max(top, wall.height);
      }
    }

    const floors = [room.floorY];

    if (LOWER_FLOOR[room.id] !== undefined) {
      floors.push(LOWER_FLOOR[room.id]);
    }

    return {
      id: room.id,
      minX: room.minX,
      maxX: room.maxX,
      minZ: room.minZ,
      maxZ: room.maxZ,
      bottom: Math.min(...floors) - 0.6,
      top: top + 0.6,
      floors,
    };
  });
}

/**
 * Never hidden and never used to hide others in a bake: things that move, open,
 * appear, disappear or blink in play (by the name of the object or one above it).
 */
export const NEVER_STATIC =
  /^(hatch:|slab:|anim:|container:|glow-)|^(mission-containers|armory-mechanisms|CrimeTape|CrimeTapeTorn|HeldItem|character|AuxScene|venom-breach|ElectricPuddle|extraction-marker|generator-smoke|BrokenSlabs|ArenaDebug|CombatDebug)$|^armory-(grenade|smoke|molotov)-/;

/**
 * Set on an object (`userData`) the game hides, moves or changes in play, such
 * as a pickup: it and what hangs from it is never hidden by room culling.
 */
export const NO_ROOM_CULLING = "noRoomCulling";

/** The access paint changes its material when something is aimed at or used. */
const CHANGING_MATERIAL = /^access-paint/;

export function materialsOf(mesh: THREE.Mesh): THREE.Material[] {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

/** Whether a mesh is plain, opaque, still scenery: the only kind ever hidden. */
export function isCandidate(object: THREE.Object3D): object is THREE.Mesh {
  const mesh = object as THREE.Mesh;

  if (
    !mesh.isMesh ||
    (mesh as THREE.SkinnedMesh).isSkinnedMesh ||
    (mesh as THREE.InstancedMesh).isInstancedMesh ||
    (mesh as unknown as THREE.BatchedMesh).isBatchedMesh ||
    !mesh.frustumCulled ||
    mesh.layers.mask !== 1 ||
    (mesh.morphTargetInfluences?.length ?? 0) > 0 ||
    !mesh.geometry?.getAttribute("position")
  ) {
    return false;
  }

  if (
    materialsOf(mesh).some(
      (m) => !m.visible || m.transparent || !m.depthWrite || !m.colorWrite || CHANGING_MATERIAL.test(m.name),
    )
  ) {
    return false;
  }

  for (let p: THREE.Object3D | null = mesh; p; p = p.parent) {
    if ((p.name && NEVER_STATIC.test(p.name)) || p.userData[NO_ROOM_CULLING]) {
      return false;
    }
  }

  return true;
}

export function isShown(object: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = object; p; p = p.parent) {
    if (!p.visible) {
      return false;
    }
  }

  return true;
}

/** FNV-1a over the geometry's positions (to the millimetre) and indices. */
function geometryHash(geometry: THREE.BufferGeometry): string {
  let h = 0x811c9dc5;
  const mix = (v: number): void => {
    h = Math.imul(h ^ (v & 0xffff), 0x01000193);
    h = Math.imul(h ^ (v >>> 16), 0x01000193);
  };
  const position = geometry.getAttribute("position");

  for (let i = 0; i < position.count; i++) {
    mix(Math.round(position.getX(i) * 1000) | 0);
    mix(Math.round(position.getY(i) * 1000) | 0);
    mix(Math.round(position.getZ(i) * 1000) | 0);
  }

  const index = geometry.index;

  if (index) {
    for (let i = 0; i < index.count; i++) {
      mix(index.getX(i));
    }
  }

  return (h >>> 0).toString(16);
}

/**
 * How a mesh is recognised in baked data: its materials, its geometry's actual
 * vertices and where it stands. Any edit to what it draws or where changes it.
 */
export function signatureOf(mesh: THREE.Mesh): string {
  const geometry = mesh.geometry;
  const materials = materialsOf(mesh)
    .map((m) => `${m.name || m.type}:${m.side}:${m.alphaTest}`)
    .join(",");
  const place = mesh.matrixWorld.elements.map((v) => Math.round(v * 1000)).join(",");

  return [
    materials,
    geometry.getAttribute("position").count,
    geometry.index?.count ?? 0,
    geometryHash(geometry),
    place,
  ].join("|");
}

/** Every candidate mesh in the scene, with its signature. */
export function candidatesIn(scene: THREE.Object3D): Array<{ mesh: THREE.Mesh; signature: string }> {
  scene.updateMatrixWorld(true);

  const out: Array<{ mesh: THREE.Mesh; signature: string }> = [];

  scene.traverse((object) => {
    if (isCandidate(object)) {
      out.push({ mesh: object, signature: signatureOf(object) });
    }
  });

  return out;
}

/** The three.js behaviour the runtime relies on was checked with this revision. */
export const TESTED_THREE_REVISION = "186";

export function currentThreeRevision(): string {
  return THREE.REVISION;
}
