import * as THREE from "three";
import { describe, expect, it } from "vitest";

import { VenomBreach } from "../../src/vfx/VenomBreach";
import { CONTAINER_SLOTS, slotBox } from "../../src/world/ContainerSlots";
import { nightLights } from "../../src/world/NightLights";
import { RUINS_CHAMBER } from "../../src/world/RuinsChamber";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";
import {
  LAB_DESK,
  LAB_DRUMS,
  LAB_MONITORS,
  LAB_PRINTS,
  LAB_TANK_BODY,
  LAB_TUBE,
} from "../../src/world/VenomLab";
import { distanceTo, walkField } from "./nav";

const lab = ARENA_LAYOUT.walls.filter((w) =>
  w.id.startsWith("fittings-ruins-venom-lab"),
);

const gap = (
  a: { minX: number; maxX: number; minZ: number; maxZ: number },
  b: { minX: number; maxX: number; minZ: number; maxZ: number },
): number =>
  Math.hypot(
    Math.max(b.minX - a.maxX, 0, a.minX - b.maxX),
    Math.max(b.minZ - a.maxZ, 0, a.minZ - b.maxZ),
  );

describe("The Ruins chamber's experimentation wing", () => {
  it("stands the burst tube, the desk and the drums off the ways through", () => {
    expect(lab.length).toBeGreaterThan(4);

    // The walk down the hall and the extension's two open halves (as the
    // facility keeps them clear).
    const open = [
      { minX: 22.4, maxX: 26.1, minZ: -7.2, maxZ: 5.7 },
      { minX: 27.6, maxX: 31.4, minZ: -5.0, maxZ: 3.4 },
      { minX: 33.9, maxX: 36.0, minZ: -4.6, maxZ: 3.4 },
    ];

    // (The whole tube stands in the west half on purpose, beside the burst
    // one: the ways past it are checked below and in the reachability test.)
    const isTank = (b: (typeof lab)[number]): boolean =>
      LAB_TANK_BODY.some(
        (t) =>
          Math.abs(b.minX - t.minX) < 1e-6 &&
          Math.abs(b.maxX - t.maxX) < 1e-6 &&
          Math.abs(b.minZ - t.minZ) < 1e-6 &&
          Math.abs(b.maxZ - t.maxZ) < 1e-6,
      );
    const tank = lab.filter(isTank);

    expect(tank.length).toBe(LAB_TANK_BODY.length);

    for (const b of lab.filter((b) => !isTank(b))) {
      for (const zone of open) {
        expect(gap(b, zone) > 0, b.id).toBe(true);
      }
    }

    // A body's width (and a little) past the whole tube on its east, between
    // it and the burst one, and the wing south of it (z 2.5 up) clear.
    const burst = {
      minX: LAB_TUBE.x - 0.9,
      maxX: LAB_TUBE.x + 0.9,
      minZ: LAB_TUBE.z - 0.9,
      maxZ: LAB_TUBE.z + 0.9,
    };

    for (const b of tank) {
      expect(gap(b, burst)).toBeGreaterThan(1.2);
      expect(b.maxZ).toBeLessThan(2.5);
    }

    // The tube stands between the halves, on the column line.
    expect(LAB_TUBE.x - LAB_TUBE.plinth.r).toBeGreaterThan(31.4);
    expect(LAB_TUBE.x + LAB_TUBE.plinth.r).toBeLessThan(33.9);
  });

  it("puts nothing where a mission container stands", () => {
    for (const slot of [...CONTAINER_SLOTS.ruins, ...CONTAINER_SLOTS.storage]) {
      const s = slotBox(slot);

      for (const b of lab) {
        expect(gap(b, s) > 0.02, `${b.id} on ${slot.id}`).toBe(true);
      }
    }
  });

  it("leaves the extension, the desk and the board reachable", () => {
    // (From the pit, through the doorway and down the steps into the chamber.)
    const field = walkField(23.7, -13.2, 0);

    for (const [name, x, z] of [
      ["north of the tube", 32.6, 0.6],
      ["at the desk", 30.7, 2.9],
      // (The board's west half, from the gap by the fallen column: behind
      // the desk itself the old rubble lies.)
      ["before the board", 29.75, 4.5],
      ["by the drums", 33.25, -5.3],
      ["extension middle", 33.0, 1.0],
      ...RUINS_CHAMBER.weakWalls.map((w): [string, number, number] => [
        w.id,
        w.inside.x,
        w.inside.z,
      ]),
    ] as const) {
      expect(distanceTo(field, x, z), name).toBeLessThan(60);
    }
  });

  it("has its monitors on the desk, the drums clear of each other", () => {
    for (const m of LAB_MONITORS.filter((m) => !m.lying)) {
      expect(m.x).toBeGreaterThan(LAB_DESK.x0);
      expect(m.x).toBeLessThan(LAB_DESK.x1);
      expect(m.z).toBeGreaterThan(LAB_DESK.z0);
      expect(m.z).toBeLessThan(LAB_DESK.z1);
      expect(m.bottom).toBeGreaterThanOrEqual(LAB_DESK.top);
    }

    for (let i = 0; i < LAB_DRUMS.length; i++) {
      for (let j = i + 1; j < LAB_DRUMS.length; j++) {
        const d = Math.hypot(
          LAB_DRUMS[i].x - LAB_DRUMS[j].x,
          LAB_DRUMS[i].z - LAB_DRUMS[j].z,
        );

        expect(d).toBeGreaterThan(0.6);
      }
    }
  });

  it("leaves an uneven trail of heavy prints out of the spill, wet only at first", () => {
    expect(LAB_PRINTS.length).toBeGreaterThan(7);

    const steps = LAB_PRINTS.slice(1).map((p, k) =>
      Math.hypot(p.x - LAB_PRINTS[k].x, p.z - LAB_PRINTS[k].z),
    );

    // An irregular stride: some steps short, some long.
    expect(Math.max(...steps) - Math.min(...steps)).toBeGreaterThan(0.4);
    // Feet alternate; a stumble and dragged claws among them.
    LAB_PRINTS.forEach((p, k) => expect(p.left).toBe(k % 2 === 0));
    expect(LAB_PRINTS.some((p) => p.shape === 2)).toBe(true);
    expect(LAB_PRINTS.some((p) => p.shape === 3)).toBe(true);
    // Venom in the first ones only: most are dry.
    expect(LAB_PRINTS[0].residue).toBe(true);
    expect(LAB_PRINTS.filter((p) => !p.residue).length).toBeGreaterThan(
      LAB_PRINTS.length / 2,
    );

    // The trail heads away from the tube.
    const first = LAB_PRINTS[0];
    const last = LAB_PRINTS[LAB_PRINTS.length - 1];

    expect(Math.hypot(last.x - LAB_TUBE.x, last.z - LAB_TUBE.z)).toBeGreaterThan(
      Math.hypot(first.x - LAB_TUBE.x, first.z - LAB_TUBE.z) + 5,
    );
  });

  it("lights the chamber green only: no red or amber lamp is left in it", () => {
    const { minX, maxX, minZ, maxZ } = RUINS_CHAMBER.bounds;
    const inChamber = nightLights(ARENA_LAYOUT).filter(
      (l) =>
        l.x > minX &&
        l.x < maxX &&
        l.z > minZ &&
        l.z < maxZ &&
        l.y < RUINS_CHAMBER.ceiling,
    );

    // (Two: none stands over the dead tubes by the blocked exit.)
    expect(inChamber.length).toBeGreaterThanOrEqual(2);

    for (const l of inChamber) {
      const r = (l.color >> 16) & 255;
      const g = (l.color >> 8) & 255;

      expect(g, l.id).toBeGreaterThan(r * 2);
    }
  });

  it("draws the breach, the spill and the screens, with two dim green lights", () => {
    const view = new VenomBreach();

    for (let k = 0; k < 90; k++) view.update(1 / 30);

    for (const name of [
      "venom-breach-glass",
      "venom-breach-spill",
      "venom-breach-screens",
      "venom-breach-board",
      "venom-breach-paper",
      "venom-breach-prints",
    ]) {
      const mesh = view.group.getObjectByName(name) as THREE.Mesh;

      expect(mesh, name).toBeTruthy();
      expect(mesh.geometry.getAttribute("position").count, name).toBeGreaterThan(0);
    }

    // The glass has a hole in it: far fewer faces than a whole shell.
    const glass = view.group.getObjectByName("venom-breach-glass") as THREE.Mesh;

    expect(glass.geometry.getAttribute("position").count).toBeLessThan(
      72 * 32 * 12,
    );

    for (const light of [view.spillLight, view.deskLight]) {
      expect(light.castShadow).toBe(false);
      expect(light.intensity).toBeLessThan(4);
      expect(light.color.g).toBeGreaterThan(light.color.r * 2);
    }

    view.dispose();
  });
});
