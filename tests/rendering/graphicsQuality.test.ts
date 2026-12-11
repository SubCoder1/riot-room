import { afterEach, describe, expect, it, vi } from "vitest";

/** The modules as a fresh page would load them, with this in the address. */
async function visit(search: string) {
  vi.resetModules();
  window.history.replaceState(null, "", `/${search}`);

  return {
    quality: await import("../../src/rendering/GraphicsQuality"),
    wear: await import("../../src/world/materials/SurfaceWear"),
    uv: await import("../../src/world/materials/WorldSpaceUv"),
    toggle: await import("../../src/ui/GraphicsToggle"),
    THREE: await import("three"),
  };
}

type Page = Awaited<ReturnType<typeof visit>>;

/** A material's shader as three would be given it, and its program key. */
function compile(material: import("three").MeshStandardMaterial) {
  const shader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader:
      "#include <common>\n#include <uv_vertex>\n#include <project_vertex>",
    fragmentShader:
      "#include <common>\n#include <map_fragment>\n#include <color_fragment>\n#include <normal_fragment_maps>\n#include <metalnessmap_fragment>",
  };

  material.onBeforeCompile(shader as never, {} as never);

  return {
    text: shader.fragmentShader,
    key: material.customProgramCacheKey(),
  };
}

function wall(page: Page) {
  const material = new page.THREE.MeshStandardMaterial();

  page.uv.useWorldSpaceUv(material, {
    tileMetres: 3,
    macro: { frequency: 0.2, strength: 0.1, baseDirt: 0.3 },
    bricks: { across: 4, courses: 12 },
  });

  return compile(material);
}

function worn(page: Page, deck = false) {
  const material = new page.THREE.MeshStandardMaterial();

  page.wear.weather(material, "concrete", { deck });

  return compile(material);
}

afterEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("the graphics choice", () => {
  it("is high unless low was saved or asked for", async () => {
    const { graphicsFrom } = (await visit("")).quality;

    expect(graphicsFrom("", null)).toBe("high");
    expect(graphicsFrom("", "low")).toBe("low");
    expect(graphicsFrom("?graphics=low", null)).toBe("low");
    expect(graphicsFrom("?graphics=high", "low")).toBe("high");
    expect(graphicsFrom("?graphics=best", "junk")).toBe("high");
  });

  it("is read from what was saved", async () => {
    expect((await visit("")).quality.lowGraphics()).toBe(false);
    localStorage.setItem("riot-room.graphics", "low");
    expect((await visit("")).quality.lowGraphics()).toBe(true);
  });

  it("is saved, and the address's own is dropped", async () => {
    const { chooseGraphics } = (await visit("")).quality;

    expect(chooseGraphics("low", "http://x/?graphics=high&a=1")).toBe(
      "http://x/?a=1",
    );
    expect(localStorage.getItem("riot-room.graphics")).toBe("low");
  });

  it("goes in the address where nothing can be saved", async () => {
    const { chooseGraphics } = (await visit("")).quality;

    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    expect(chooseGraphics("low", "http://x/")).toBe("http://x/?graphics=low");
  });
});

describe("low graphics in the shaders", () => {
  it("leaves out wall noise and cracks, and keeps the foot of the wall", async () => {
    const high = wall(await visit(""));
    const low = wall(await visit("?graphics=low"));

    expect(high.text).toContain("wallDamage");
    expect(high.text).toContain("blotch");

    for (const gone of ["macroNoise", "wallDamage", "entranceFractures"]) {
      expect(low.text).not.toContain(gone);
    }

    expect(low.text).toContain("float seam");
    expect(low.text).toContain("float bh = macroHash");
    expect(low.key).toBe(high.key);
  });

  it("puts a flat shade in place of the wear, under the same program key", async () => {
    const high = worn(await visit(""));
    const low = worn(await visit("?graphics=low"));

    expect(high.text).toContain("wxNoise");
    expect(low.text).not.toContain("wxNoise");
    expect(low.text).toContain("diffuseColor.rgb *= 0.86;");
    // (Merging boxes reads the kind of wear from the key.)
    expect(low.key).toBe(high.key);
  });

  it("keeps a deck's tread plate", async () => {
    expect(worn(await visit("?graphics=low"), true).text).toContain("wxTread");
  });
});

describe("the low graphics switch", () => {
  const button = () =>
    document.querySelector<HTMLButtonElement>(".graphics-toggle")!;

  it("reads off by default, and one click turns it on", async () => {
    const page = await visit("");
    const load = vi.fn();

    new page.toggle.GraphicsToggle(document.body, load);

    expect(button().textContent).toContain("LOW GRAPHICS: OFF");
    expect(button().getAttribute("aria-pressed")).toBe("false");
    button().click();
    expect(localStorage.getItem("riot-room.graphics")).toBe("low");
    expect(load).toHaveBeenCalledOnce();
  });

  it("cannot be pressed from the keyboard", async () => {
    const page = await visit("");

    new page.toggle.GraphicsToggle(document.body, vi.fn());

    const press = new MouseEvent("mousedown", { cancelable: true });

    button().dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    expect(button().tabIndex).toBe(-1);
  });

  it("hides while the mouse is captured", async () => {
    const page = await visit("");
    const toggle = new page.toggle.GraphicsToggle(document.body, vi.fn());
    const lock = (element: Element | null) => {
      Object.defineProperty(document, "pointerLockElement", {
        configurable: true,
        get: () => element,
      });
      document.dispatchEvent(new Event("pointerlockchange"));
    };

    lock(document.body);
    expect(button().hidden).toBe(true);
    lock(null);
    expect(button().hidden).toBe(false);
    toggle.dispose();
    expect(button()).toBeNull();
  });
});
