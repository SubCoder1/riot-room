/**
 * An experimental way to smooth edges, next to the one the game uses.
 *
 * Today the browser smooths them: the canvas is made with `antialias: true` and
 * the browser keeps a multisampled buffer of its own (four samples on this
 * hardware). This is the same smoothing from a multisampled target the game owns,
 * with a sample count it chooses, so two samples can be set against four in the
 * same page and the same picture. It is only for comparing: nothing uses it
 * unless the address asks, and the canvas's own smoothing stays the default.
 *
 *   ?msaa=2       a 2-sample target, resolved straight into the canvas
 *   ?msaa=2copy   the same, resolved to a texture and copied to the canvas
 *   ?msaa=direct4 4 samples, resolved straight into the canvas  } what the
 *   ?msaa=own4    4 samples, resolved to a texture and copied   } target and the
 *                 copy cost, as against the sample count
 *
 * THE COLOURS. The game's colours are written in the materials' own shaders: three
 * encodes sRGB in each fragment shader (`colorspace_fragment`), and the grade
 * (ColorGrade.ts) runs right after it on that display value; blending then goes
 * on in the 8-bit buffer, on display values. A target does the same when it is
 * flagged as an XR target with an sRGB texture: three then builds every program for
 * it exactly as for the canvas (encode, grade, tone mapping if there were any),
 * clears with the background in sRGB, and (given storage made as `allocate`
 * below says) stores 8 bits with no hardware encode. So the target holds the same
 * bytes the canvas would, the multisample resolve averages the same display
 * values the browser's does, and nothing is encoded or graded a second time.
 * (A plain target would hold linear values, and the grade would run on the wrong
 * ones: the colours of the 2-sample probe in the audit.)
 *
 * THE RESOLVE. At the end of every `render` into a multisampled target, three
 * blits the multisampled buffer into the target's plain framebuffer (colour
 * only here: the depth is not wanted after the frame). Direct: the plain
 * framebuffer, its texture and its depth buffer are let go and three's own
 * record of the framebuffer is set to null, the canvas, so that very blit
 * resolves into the canvas and nothing is copied: no resolve texture, no
 * second pass, no second depth buffer. (The canvas is made without smoothing, so
 * it is a plain target for the blit, and both are 8-bit RGBA.) Copy: the resolved
 * texture is drawn on the canvas by one full-screen triangle that reads texel
 * for texel (`texelFetch` at the fragment's own position) and writes opaque
 * alpha, as the canvas has none.
 *
 * The target stays the renderer's current target between frames, so the
 * start-up warm-up (which compiles and draws straight on the renderer) builds the
 * programs the frames use.
 *
 * THREE.JS INTERNALS RELIED ON (look again at every three.js upgrade): a target
 * flagged `isXRRenderTarget` with an sRGB texture is built for as the canvas is;
 * `renderer.initRenderTarget` makes its storage; a texture's storage follows its
 * colour space and a multisampled buffer's the flag; the resolve blit goes to
 * `renderer.properties.get(target).__webglFramebuffer`, which a multisampled
 * target is not drawn into (`__webglMultisampledFramebuffer` is); the plain
 * framebuffer's depth is `__webglDepthbuffer`, its colour the texture's
 * `__webglTexture`.
 */
import * as THREE from "three";

/** What the address asks for: samples, and whether the resolve goes into the canvas. */
export interface MsaaChoice {
  samples: 2 | 4;
  direct: boolean;
}

/** The choice for a visit, or null: the canvas's own smoothing, as it has been. */
export function msaaChoice(
  search: string = typeof location === "undefined" ? "" : location.search,
): MsaaChoice | null {
  switch (new URLSearchParams(search).get("msaa")) {
    case "2":
      return { samples: 2, direct: true };
    case "2copy":
      return { samples: 2, direct: false };
    case "direct4":
      return { samples: 4, direct: true };
    case "own4":
      return { samples: 4, direct: false };
    default:
      return null;
  }
}

const VERTEX = /* glsl */ `
  void main() {
    gl_Position = vec4( position.xy, 0.0, 1.0 );
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D tex;

  void main() {
    gl_FragColor = vec4( texelFetch( tex, ivec2( gl_FragCoord.xy ), 0 ).rgb, 1.0 );
  }
`;

/** What three keeps of a render target (see the head of this file). */
interface TargetProperties {
  __webglFramebuffer?: WebGLFramebuffer | null;
  __webglDepthbuffer?: WebGLRenderbuffer | null;
}

export class MultisampledOutput {
  public readonly target: THREE.WebGLRenderTarget;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly direct: boolean;
  private readonly size = new THREE.Vector2();
  /** The copy to the canvas: only where the resolve is not direct. */
  private readonly copy: {
    scene: THREE.Scene;
    camera: THREE.Camera;
    geometry: THREE.BufferGeometry;
    material: THREE.ShaderMaterial;
  } | null;

  /**
   * Makes the target's storage, then lets its texture say it holds sRGB. Three
   * makes a texture's storage from the texture's colour space (sRGB: an
   * SRGB8_ALPHA8 texture, whose writes are encoded again and whose blends are in
   * linear light) but a multisampled buffer's from the XR flag (plain RGBA8): the
   * resolve between the two is invalid, and the frame comes out black. So the
   * storage is made while the texture still says nothing of colour (plain
   * RGBA8 for both), and the colour space is set after: it is read afterwards
   * only to build programs and to clear, which is what it is for. Made again
   * whenever the storage is lost (a new size, a restored context).
   */
  private readonly allocate = (): void => {
    const texture = this.target.texture;

    texture.colorSpace = THREE.NoColorSpace;
    this.renderer.initRenderTarget(this.target);
    texture.colorSpace = THREE.SRGBColorSpace;

    if (this.direct) {
      this.letGo();
    }
  };

  constructor(renderer: THREE.WebGLRenderer, samples: number, direct = false) {
    this.renderer = renderer;
    this.direct = direct;

    const size = renderer.getDrawingBufferSize(this.size);

    this.target = new THREE.WebGLRenderTarget(size.x, size.y, {
      samples,
      depthBuffer: true,
      stencilBuffer: false,
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      // (Each frame clears the depth: the resolve of it is not wanted. Nor is
      // the multisampled copy of it, where there is a plain framebuffer to
      // invalidate it on: into the canvas three could only name an attachment
      // the canvas does not have.)
      resolveDepthBuffer: false,
      storeMultisampledDepthBuffer: direct,
    });
    // (See the head of this file.)
    (this.target as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget =
      true;
    this.allocate();
    renderer.domElement.addEventListener("webglcontextrestored", this.allocate);

    if (direct) {
      this.copy = null;
    } else {
      const material = new THREE.ShaderMaterial({
        uniforms: { tex: { value: this.target.texture } },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
        toneMapped: false,
      });
      const geometry = new THREE.BufferGeometry();
      const scene = new THREE.Scene();

      geometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3),
      );

      const triangle = new THREE.Mesh(geometry, material);

      triangle.frustumCulled = false;
      scene.add(triangle);
      this.copy = { scene, camera: new THREE.Camera(), geometry, material };

      // The copy's program, built for the canvas (as it is drawn), before the
      // target becomes the current one.
      renderer.compile(scene, this.copy.camera);
    }

    this.begin();
  }

  /** Makes the target the one the scene is drawn into. */
  public begin(): void {
    this.renderer.setRenderTarget(this.target);
  }

  /** Puts the frame drawn into the target on the canvas (if three has not). */
  public present(): void {
    const copy = this.copy;

    if (!copy) {
      return;
    }

    const renderer = this.renderer;
    const info = renderer.info;
    const reset = info.autoReset;
    const clear = renderer.autoClear;

    // (The copy adds to the frame's counts, it does not start them again; and
    // every pixel of the canvas is written, so it is not cleared first.)
    info.autoReset = false;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);

    try {
      renderer.render(copy.scene, copy.camera);
    } finally {
      renderer.autoClear = clear;
      info.autoReset = reset;
      this.begin();
    }
  }

  /** The canvas has another size: so has the target. */
  public resize(): void {
    const size = this.renderer.getDrawingBufferSize(this.size);

    // (Setting the size lets go of the target's storage: made again here, as
    // at first, and not by the first frame.)
    this.target.setSize(size.x, size.y);
    this.allocate();
  }

  public dispose(): void {
    this.renderer.domElement.removeEventListener(
      "webglcontextrestored",
      this.allocate,
    );
    this.renderer.setRenderTarget(null);
    this.target.dispose();
    this.copy?.material.dispose();
    this.copy?.geometry.dispose();
  }

  /**
   * Direct resolve: lets go of the plain framebuffer, its texture and its depth
   * buffer, and has three's record of the framebuffer say the canvas. The
   * resolve blit at the end of each frame then lands in the canvas.
   */
  private letGo(): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const properties = this.renderer.properties;
    const plain = properties.get(this.target) as TargetProperties;
    const colour = properties.get(this.target.texture) as {
      __webglTexture?: WebGLTexture | null;
    };

    if (plain.__webglFramebuffer) {
      gl.deleteFramebuffer(plain.__webglFramebuffer);
    }

    if (plain.__webglDepthbuffer) {
      gl.deleteRenderbuffer(plain.__webglDepthbuffer);
    }

    if (colour.__webglTexture) {
      gl.deleteTexture(colour.__webglTexture);
    }

    plain.__webglFramebuffer = null;
    plain.__webglDepthbuffer = null;
    colour.__webglTexture = null;
  }
}
