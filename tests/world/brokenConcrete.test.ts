import { expect, it } from "vitest";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";
import { meshExtent } from "../../src/world/PileMeshes";
import {
  type BrokenColumnDefinition,
  columnCut,
} from "../../src/world/BrokenConcrete";

it("no rock by a broken column hangs in the air", () => {
  const cols = (ARENA_LAYOUT.brokenConcrete ?? []).filter(
    (d): d is BrokenColumnDefinition => d.kind === "column",
  );
  const report: string[] = [];
  let checked = 0;

  for (const pile of ARENA_LAYOUT.piles.filter((p) =>
    p.id.startsWith("fittings-ruins-chamber"),
  )) {
    for (const e of pile.elements) {
      if (e.shape !== "rock") continue;

      const x = pile.x + e.x;
      const z = pile.z + e.z;
      const ext = meshExtent(e);
      const low = pile.baseY + e.y + (ext ? ext.low : -e.sy / 2);

      if (low > 2.5) continue; // the ceiling's debris

      for (const c of cols) {
        const cx = (c.minX + c.maxX) / 2;
        const cz = (c.minZ + c.maxZ) / 2;

        if (Math.abs(x - cx) > 0.62 || Math.abs(z - cz) > 0.62) continue;

        checked++;

        const plinth = Math.abs(x - cx) < 0.55 && Math.abs(z - cz) < 0.55;
        let support = plinth ? 0.22 : 0;

        for (let h = low + 0.015; h > support; h -= 0.003) {
          if (columnCut(c, x, h, z) < 0) {
            support = h;
            break;
          }
        }

        const gap = low - support;

        if (gap > 0.015) {
          report.push(
            `${c.id} rock ${x.toFixed(2)},${z.toFixed(2)} low ${low.toFixed(3)} gap ${gap.toFixed(3)}`,
          );
        }
      }
    }
  }

  expect(checked).toBeGreaterThan(10);
  expect(report.join("\n")).toBe("");
});
