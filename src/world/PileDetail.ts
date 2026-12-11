/**
 * How far away a heap is drawn from a coarser cut of its pieces.
 *
 * The pieces of a still tile of heaps (PileMeshes.ts) are merged into one mesh
 * twice: whole, then again in a coarser cut (rocks at a quarter of their faces,
 * sacks about a third, slabs a fifth, boards a quarter; bricks are boxes
 * already). The mesh's draw range picks one of the two. Beyond FAR_FROM metres
 * from the eye to the nearest point of a tile, every piece in it is further
 * than that, and a piece that far is mostly smaller than a pixel across a
 * triangle of the whole cut (nine in ten of the triangles of heaps on screen
 * are further than 8 m): the coarse cut has the same outline in a quarter of
 * the triangles to set up, test and anti-alias.
 *
 * Only the camera draws the coarse cut. A shadow map always draws the whole
 * one (the hooks below), so no shadow changes with where the eye is and the
 * kept shadow depth (ShadowCache.ts) is as it was. The range is set once for
 * the frame before anything is drawn, so the depth-first copy of a tile
 * (DepthFirst.ts, which shares its geometry) and the tile itself always agree.
 */
import * as THREE from "three";

/** Where a merged tile mesh says what its two ranges are (`userData`). */
export const PILE_RANGES = "pileRanges";

/**
 * The index ranges of a tile's two cuts. The mesh holds [pieces with a coarser
 * cut, whole | pieces drawn the same in both | the coarse cuts]: near is the
 * first two, far the last two (so a brick is stored once).
 */
export interface PileRanges {
  near: { start: number; count: number };
  far: { start: number; count: number };
}

/** From this far (m) from the eye to the nearest point of a tile: coarse. */
export const FAR_FROM = 16;
/** Back to the whole cut when nearer than this (a gap, so no flicker at the line). */
export const NEAR_TO = 13;

/** On unless this visit asks for it off (`?piledetail=off`, to compare). */
export function pileDetailWanted(search: string = location.search): boolean {
  return new URLSearchParams(search).get("piledetail") !== "off";
}

interface Tile {
  mesh: THREE.Mesh;
  ranges: PileRanges;
  box: THREE.Box3;
  far: boolean;
}

export class PileDetail {
  private readonly tiles: Tile[] = [];

  /** Takes on every tile mesh under `root` that has two ranges. */
  constructor(root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    root.traverse((object) => {
      const ranges = object.userData[PILE_RANGES] as PileRanges | undefined;
      const mesh = object as THREE.Mesh;

      if (!ranges || !mesh.isMesh) {
        return;
      }

      mesh.geometry.computeBoundingBox();

      const tile: Tile = {
        mesh,
        ranges,
        box: (mesh.geometry.boundingBox as THREE.Box3)
          .clone()
          .applyMatrix4(mesh.matrixWorld),
        far: false,
      };

      // (A shadow map is drawn from the whole cut, whatever the camera has.)
      mesh.onBeforeShadow = () => this.set(tile, false);
      mesh.onAfterShadow = () => this.set(tile, tile.far);
      this.set(tile, false);
      this.tiles.push(tile);
    });
  }

  /** How many tiles have a coarse cut (for tests and debugging). */
  public get count(): number {
    return this.tiles.length;
  }

  /** How many are drawn coarse now. */
  public get farCount(): number {
    return this.tiles.filter((tile) => tile.far).length;
  }

  /** Before the frame is drawn: each tile's cut for an eye at `eye`. */
  public update(eye: THREE.Vector3): void {
    for (const tile of this.tiles) {
      const distance = tile.box.distanceToPoint(eye);
      const far = tile.far ? distance > NEAR_TO : distance > FAR_FROM;

      if (far !== tile.far) {
        tile.far = far;
        this.set(tile, far);
      }
    }
  }

  /** Everything back as built. */
  public dispose(): void {
    for (const tile of this.tiles) {
      this.set(tile, false);
      tile.mesh.onBeforeShadow = THREE.Object3D.prototype.onBeforeShadow;
      tile.mesh.onAfterShadow = THREE.Object3D.prototype.onAfterShadow;
    }

    this.tiles.length = 0;
  }

  private set(tile: Tile, far: boolean): void {
    const { start, count } = far ? tile.ranges.far : tile.ranges.near;

    tile.mesh.geometry.setDrawRange(start, count);
  }
}
