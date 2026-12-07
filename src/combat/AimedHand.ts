import * as THREE from "three";

/**
 * Where the throwing hand was while the aim line was drawn, kept relative to
 * the eye and the look, so the throw can leave from there and fly down the line
 * shown. By the release the arm has swung 15 to 25 cm on: a bottle lined up
 * past the edge of a hole broke on it, or one lined up on the edge went by.
 */
export class AimedHand {
  private kept = false;
  private readonly offset = new THREE.Vector3();
  private readonly look = new THREE.Quaternion();
  private readonly angles = new THREE.Euler(0, 0, 0, "YXZ");

  /** The hand as the aim line is being drawn from it. */
  public remember(
    hand: THREE.Vector3,
    eye: THREE.Vector3,
    yaw: number,
    pitch: number,
  ): void {
    this.offset
      .subVectors(hand, eye)
      .applyQuaternion(this.turn(yaw, pitch).invert());
    this.kept = true;
  }

  /**
   * Puts `hand` back where it was aimed from, as the eye and the look are now.
   * Leaves it alone (a quick throw, never aimed) if there is nothing kept.
   */
  public recall(
    hand: THREE.Vector3,
    eye: THREE.Vector3,
    yaw: number,
    pitch: number,
  ): boolean {
    if (!this.kept) {
      return false;
    }

    hand.copy(this.offset).applyQuaternion(this.turn(yaw, pitch)).add(eye);

    return true;
  }

  public forget(): void {
    this.kept = false;
  }

  private turn(yaw: number, pitch: number): THREE.Quaternion {
    return this.look.setFromEuler(this.angles.set(pitch, yaw, 0));
  }
}
