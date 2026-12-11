import * as THREE from "three";

import { installColorGrade } from "./ColorGrade";
import { lowGraphics } from "./GraphicsQuality";
import { msaaChoice, MultisampledOutput } from "./MsaaPath";

export class Renderer {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;

  private readonly container: HTMLElement;
  /** Only for the experimental `?msaa=` paths (MsaaPath.ts): else null. */
  private readonly output: MultisampledOutput | null;

  constructor(container: HTMLElement) {
    this.container = container;

    // The one colour grade, before any material is first drawn.
    installColorGrade();

    // ----------------------------------------
    // SCENE
    // ----------------------------------------

    this.scene = new THREE.Scene();

    this.scene.background = new THREE.Color(0x02040a);

    this.scene.fog = new THREE.Fog(0x02040a, 45, 130);

    // ----------------------------------------
    // SIZE
    // ----------------------------------------

    const width = Math.max(this.container.clientWidth, 1);

    const height = Math.max(this.container.clientHeight, 1);

    const aspect = width / height;

    // ----------------------------------------
    // CAMERA
    // ----------------------------------------

    this.camera = new THREE.PerspectiveCamera(65, aspect, 0.01, 220);

    this.camera.position.set(0, 1.7, 0);

    this.camera.rotation.set(0, 0, 0);

    this.camera.layers.enableAll();

    /*
     * IMPORTANT:
     *
     * Add the camera to the scene.
     *
     * This allows objects attached to the
     * camera, such as the first-person arms,
     * to be traversed and rendered.
     */
    this.scene.add(this.camera);

    // ----------------------------------------
    // WEBGL RENDERER
    // ----------------------------------------

    // (Low graphics has no edge smoothing at all, so it never takes the
    // experimental path. On it the canvas has no smoothing and no depth of its
    // own: the target has both.)
    const choice = lowGraphics() ? null : msaaChoice();

    this.renderer = new THREE.WebGLRenderer(
      choice === null
        ? { antialias: !lowGraphics() }
        : { antialias: false, depth: false, stencil: false },
    );

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.renderer.setSize(width, height, false);

    // (Local clipping: the electric puddle is cut by planes round a vent grate.)
    this.renderer.localClippingEnabled = true;

    this.renderer.shadowMap.enabled = true;

    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.renderer.autoClear = true;

    this.output =
      choice === null
        ? null
        : new MultisampledOutput(this.renderer, choice.samples, choice.direct);

    // ----------------------------------------
    // CANVAS
    // ----------------------------------------

    this.renderer.domElement.style.display = "block";

    this.renderer.domElement.style.width = "100%";

    this.renderer.domElement.style.height = "100%";

    this.renderer.domElement.style.position = "absolute";

    this.renderer.domElement.style.left = "0";

    this.renderer.domElement.style.top = "0";

    this.renderer.domElement.style.zIndex = "0";

    this.container.appendChild(this.renderer.domElement);

    // ----------------------------------------
    // RESIZE
    // ----------------------------------------

    this.handleResize = this.handleResize.bind(this);

    window.addEventListener("resize", this.handleResize);
  }

  public render(): void {
    this.camera.updateMatrixWorld(true);

    if (!this.output) {
      this.renderer.render(this.scene, this.camera);

      return;
    }

    this.output.begin();
    this.renderer.render(this.scene, this.camera);
    this.output.present();
  }

  public dispose(): void {
    window.removeEventListener("resize", this.handleResize);

    this.output?.dispose();
    this.renderer.dispose();
  }

  private handleResize(): void {
    const width = Math.max(this.container.clientWidth, 1);

    const height = Math.max(this.container.clientHeight, 1);

    this.camera.aspect = width / height;

    this.camera.updateProjectionMatrix();

    this.renderer.setSize(width, height, false);
    this.output?.resize();
  }
}
