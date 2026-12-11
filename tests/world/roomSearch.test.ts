import { describe, expect, it } from "vitest";

import { searchOf, type Held, type Search } from "../../src/world/LightRegions";

/** Overlapping boxes on a coarse grid, so faces are shared and points hit them. */
function boxes(count: number, random: () => number): Held[] {
  const edge = () => Math.round(random() * 20) - 10;

  return Array.from({ length: count }, (_, value) => {
    const min: Held["min"] = [edge(), edge(), edge()];

    return {
      min,
      max: [
        min[0] + 1 + Math.round(random() * 6),
        min[1] + 1 + Math.round(random() * 6),
        min[2] + 1 + Math.round(random() * 6),
      ],
      value,
    };
  });
}

const holds = (b: Held, p: number[]): boolean =>
  p.every((v, i) => v >= b.min[i] && v <= b.max[i]);

/** Walks the search as the shader text does. */
function ask(search: Search, p: number[]): number {
  if ("boxes" in search) {
    return search.boxes.find((b) => holds(b, p))?.value ?? -1;
  }

  return ask(p[search.axis] < search.at ? search.below : search.above, p);
}

describe("the room search", () => {
  it("answers as trying every box in order would, faces included", () => {
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

    for (let layout = 0; layout < 40; layout++) {
      const all = boxes(1 + (layout % 36), random);
      const search = searchOf(all);

      for (let i = 0; i < 600; i++) {
        // (Whole and half metres: many land exactly on a face.)
        const p = [0, 0, 0].map(() => Math.round(random() * 44 - 22) / 2);

        expect(ask(search, p), `${layout} at ${p.join(",")}`).toBe(
          all.find((b) => holds(b, p))?.value ?? -1,
        );
      }
    }
  });
});
