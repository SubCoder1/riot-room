import * as THREE from "three";
import { afterAll, describe, expect, it } from "vitest";

import { BREACH_TIMING, BreachBarrels } from "../../src/combat/BreachBarrels";
import { CombatSystem } from "../../src/combat/CombatSystem";
import { ExplosionSystem } from "../../src/combat/Explosions";
import { FireSystem } from "../../src/combat/FireZones";
import { ProjectileSystem } from "../../src/combat/Projectiles";
import {
  MOLOTOV_PROFILE,
  createThrowPath,
  traceThrowPath,
  type ThrowWorld,
} from "../../src/combat/ThrowableFlight";
import { DRUMS_MARK_ID, RuinsExitView } from "../../src/vfx/RuinsExitView";
import { PLAYER_RADIUS } from "../../src/world/ArenaCollision";
import {
  AccessMarks,
  accessPaint,
} from "../../src/world/materials/AccessPaint";
import { WALL_LAMPS, nightLights } from "../../src/world/NightLights";
import { circuitOfLamp } from "../../src/world/PowerCircuits";
import { MAX_LIGHTS, RESERVED_LIGHTS } from "../../src/world/Rain";
import {
  CHAMBER_FLOOR,
  CHAMBER_TUBES,
  RUINS_CHAMBER,
} from "../../src/world/RuinsChamber";
import {
  COURSE,
  EXIT_APPROACH,
  EXIT_BARRELS,
  EXIT_GAPS,
  EXIT_MARK,
  EXIT_PILES,
  EXIT_STEPS,
  EXIT_WORKS,
  EXIT_YARD,
  PLUG_IDS,
  RUINS_EXIT,
  buildPlug,
  exitFloor,
  exitPaint,
  exitSight,
  inGap,
  layWorks,
  layYard,
  looseBricks,
  pieceExtent,
  plugCoverage,
} from "../../src/world/RuinsExit";
import { allSolids, type BoxSolid } from "../../src/world/ArenaLayout";
import { ARENA_LAYOUT } from "../../src/world/UpperFloorMap";
import { EAST, WEST, spawnPlayer, world } from "./playerHarness";

const throwWorld: ThrowWorld = {
  clearFraction: (a, b) =>
    world.segmentClearFraction(a.x, a.y, a.z, b.x, b.y, b.z),
  surfaceY: (x, z, fromY) => world.groundHeight(x, z, fromY),
  groundY: (x, z) => world.groundBase(x, z),
};

/** Opens (or restores) the exit in the shared collision, as the game does. */
function setExit(open: boolean): void {
  for (const id of [...PLUG_IDS, ...EXIT_BARRELS.map((b) => b.id)]) {
    expect(world.setOpen(id, open), id).toBe(true);
  }
}

afterAll(() => setExit(false));

/** The breach over the real map, with the real fire and explosion systems. */
function setup() {
  const combat = new CombatSystem();
  const fires = new FireSystem(combat, throwWorld);
  const explosions = new ExplosionSystem(combat, throwWorld);
  const log = {
    blasts: [] as Array<{ index: number; at: number }>,
    cleared: 0,
  };
  let clock = 0;
  const breach = new BreachBarrels(EXIT_BARRELS, combat, fires, throwWorld, {
    detonate: (owner, at, index) => {
      log.blasts.push({ index, at: clock });
      explosions.detonate(owner, at);
    },
    cleared: () => log.cleared++,
  });
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      clock += 1 / 60;
      fires.update(1 / 60);
      breach.update(1 / 60);
    }
  };
  return { combat, fires, explosions, breach, log, run };
}

/** Beside a barrel, on its floor. */
const by = (index: number, dx = 0, dz = 0): THREE.Vector3 => {
  const b = EXIT_BARRELS[index];

  return new THREE.Vector3(b.x + dx, b.y + 0.05, b.z + dz);
};
const onTop = (index: number): THREE.Vector3 =>
  by(index).setY(EXIT_BARRELS[index].y + EXIT_BARRELS[index].height);

describe("the Ruins' blocked exit: the structure", () => {
  const plug = buildPlug();

  it("is a small opening in the first weakened section, on the chamber's floor", () => {
    const section = RUINS_CHAMBER.weakWalls[0];

    expect(RUINS_EXIT.low).toBe(CHAMBER_FLOOR);
    expect(RUINS_EXIT.z - RUINS_EXIT.half).toBeGreaterThan(section.minZ);
    expect(RUINS_EXIT.z + RUINS_EXIT.half).toBeLessThan(section.maxZ);
    expect(RUINS_EXIT.half * 2).toBeLessThan(2);
    expect(RUINS_EXIT.half * 2).toBeGreaterThan(PLAYER_RADIUS * 2 + 0.4);
  });

  it("is mostly shut by brickwork, with gaps left to see and throw through", () => {
    const share = plugCoverage(plug);

    expect(share).toBeGreaterThan(0.75);
    expect(share).toBeLessThan(0.95);

    for (const p of plug) {
      expect(inGap(pieceExtent(p.mortar))).toBe(false);
    }

    for (const g of EXIT_GAPS) {
      expect(world.segmentClearFraction(20.4, g.y, g.z, 16.7, g.y, g.z)).toBe(
        1,
      );
    }

    // Not one invisible wall, and not an open hole either.
    let through = 0;
    let all = 0;

    for (let z = -4.65; z < -2.9; z += 0.05) {
      for (let y = 0.1; y < 2.2; y += 0.05) {
        all++;

        if (world.segmentClearFraction(20.4, y, z, 16.7, y, z) >= 1) {
          through++;
        }
      }
    }

    expect(through / all).toBeGreaterThan(0.05);
    expect(through / all).toBeLessThan(0.3);
  });

  it("is bare red brick laid in courses, not rubble or a coating", () => {
    expect(plug.length).toBeGreaterThan(100);

    for (const { element, course } of plug) {
      const colour = new THREE.Color(element.color);

      expect(element.shape).toBe("brick");
      expect(colour.r).toBeGreaterThan(colour.g * 1.4);
      expect(element.sz).toBeLessThan(0.25);
      expect(element.y - element.sy / 2).toBeCloseTo(course * COURSE, 5);
    }
  });

  it("is two bricks thick, each side broken its own way", () => {
    const outer = plug.filter((p) => p.element.x < 18.15);
    const inner = plug.filter((p) => p.element.x > 18.15);

    expect(outer.length).toBeGreaterThan(100);
    expect(inner.length).toBeGreaterThan(100);

    const front = Math.max(...inner.map((p) => pieceExtent(p.element).maxX));
    const rear = Math.min(...outer.map((p) => pieceExtent(p.element).minX));

    expect(front - rear).toBeGreaterThan(0.26);

    // Where one leaf has fallen further, the other shows behind it.
    const laid = (side: typeof plug, z: number, course: number): boolean =>
      side.some(
        (p) =>
          p.course === course && Math.abs(p.element.z - z) < p.element.sz / 2,
      );
    let alone = 0;

    for (let course = 0; course < 25; course++) {
      for (let z = -4.65; z < -2.95; z += 0.05) {
        if (laid(outer, z, course) !== laid(inner, z, course)) {
          alone++;
        }
      }
    }

    expect(alone).toBeGreaterThan(60);
  });

  it("has snapped bricks at the break, and no chink between its courses", () => {
    expect(plug.filter((p) => p.element.broken).length).toBeGreaterThan(20);

    for (const { mortar } of plug) {
      expect(mortar.sy).toBeGreaterThan(COURSE);
    }
  });

  it("was left unfinished: lower on one side, toothed at the top", () => {
    const top = (from: number, to: number): number =>
      Math.max(
        ...plug
          .filter((p) => p.element.z > from && p.element.z < to)
          .filter((p) => p.element.z < -3.02)
          .map((p) => p.element.y),
      );

    expect(top(-4.7, -4.2)).toBeGreaterThan(2.1);
    expect(top(-3.2, -3.02)).toBeLessThan(1.95);
  });

  it("has every brick bedded on the one below or built into a jamb", () => {
    for (const p of plug.filter((q) => q.course > 0)) {
      const b = pieceExtent(p.element);
      const jamb =
        b.minZ < RUINS_EXIT.z - RUINS_EXIT.half + 0.005 ||
        b.maxZ > RUINS_EXIT.z + RUINS_EXIT.half - 0.005;
      const bed = plug.some((q) => {
        const c = pieceExtent(q.element);

        return (
          q.course === p.course - 1 &&
          Math.min(b.maxZ, c.maxZ) - Math.max(b.minZ, c.minZ) > 0.03
        );
      });

      expect(jamb || bed, `course ${p.course} at ${p.element.z}`).toBe(true);
    }
  });

  it("has loose bricks lying on something on both sides, none in the air", () => {
    const loose = looseBricks();

    expect(loose.filter((e) => e.x < 18).length).toBeGreaterThan(8);
    expect(loose.filter((e) => e.x > 18).length).toBeGreaterThan(8);

    for (const e of loose) {
      const b = pieceExtent(e);
      const floor = exitFloor(e.x, e.z);
      const onFloor = Math.abs(b.minY - floor) < 0.002;
      const onBrick = loose.some((o) => {
        const c = pieceExtent(o);

        return (
          Math.abs(c.maxY - b.minY) < 0.002 &&
          Math.hypot(o.x - e.x, o.z - e.z) < 0.01
        );
      });

      expect(onFloor || onBrick, `at ${e.x}, ${e.z}`).toBe(true);

      // A flat one does not hang over a step's edge.
      if (e.rz === 0 && onFloor) {
        for (const x of [b.minX, b.maxX]) {
          for (const z of [b.minZ, b.maxZ]) {
            expect(exitFloor(x, z), `corner ${x}, ${z}`).toBe(floor);
          }
        }
      }
    }
  });

  it("comes down onto the floor, or onto brick that has, clear of the way", () => {
    for (const p of plug) {
      if (p.duration > 0 && !p.kept) {
        const b = pieceExtent(p.end);
        const onFloor = Math.abs(b.minY - exitFloor(p.end.x, p.end.z)) < 0.002;
        const onBrick = plug.some((q) => {
          const c = pieceExtent(q.end);

          return (
            Math.abs(c.maxY - b.minY) < 0.002 &&
            Math.hypot(q.end.x - p.end.x, q.end.z - p.end.z) < 0.03
          );
        });

        expect(onFloor || onBrick).toBe(true);
        expect(
          b.minZ > RUINS_EXIT.z + 0.55 || b.maxZ < RUINS_EXIT.z - 0.55,
        ).toBe(true);
      }

      // And all of it still well before the way is declared clear.
      expect(p.delay + p.duration).toBeLessThan(
        BREACH_TIMING.CHAIN[0] +
          BREACH_TIMING.CHAIN[1] +
          BREACH_TIMING.CHAIN[2] +
          BREACH_TIMING.CLEAR,
      );
    }
  });

  it("leaves brick toothed into both sides and hanging in the upper corners, none of it in the way", () => {
    const left = plug.filter((p) => p.kept);
    const sides = [-1, 1].map((side) =>
      left.filter((p) => Math.sign(p.element.z - RUINS_EXIT.z) === side),
    );

    for (const side of sides) {
      // Low down, half way up and under the beam.
      expect(side.some((p) => p.course < 3)).toBe(true);
      expect(side.some((p) => p.course > 5 && p.course < 18)).toBe(true);
      expect(side.some((p) => p.course > 21)).toBe(true);
    }

    for (const p of left) {
      const b = pieceExtent(p.element);

      // A body's middle keeps 0.5 m inside each jamb: none comes that near.
      expect(
        Math.min(Math.abs(b.minZ - RUINS_EXIT.z), Math.abs(b.maxZ - RUINS_EXIT.z)),
      ).toBeGreaterThan(0.4);

      // And nothing hangs in the air: each is built into a jamb, or bedded on
      // or under another that stays, or is the course on the floor or under
      // the beam.
      const bonded =
        p.course === 0 ||
        p.course === 24 ||
        b.minZ < RUINS_EXIT.z - RUINS_EXIT.half + 0.01 ||
        b.maxZ > RUINS_EXIT.z + RUINS_EXIT.half - 0.01 ||
        left.some((q) => {
          const c = pieceExtent(q.element);

          return (
            Math.abs(q.course - p.course) === 1 &&
            Math.min(b.maxZ, c.maxZ) - Math.max(b.minZ, c.minZ) > 0.02
          );
        });

      expect(bonded, `course ${p.course} at ${p.element.z}`).toBe(true);
    }
  });

  it("blackens what is left and round it at the first blast, and clears it for a new round", () => {
    const view = new RuinsExitView(new AccessMarks());
    const scorch = view.group.getObjectByName(
      "ruins-exit-scorch",
    ) as THREE.Mesh;
    const rubble = view.group.getObjectByName(
      "ruins-exit-rubble",
    ) as THREE.Mesh;
    const shade = (): number =>
      (rubble.geometry.getAttribute("color").array as Float32Array).reduce(
        (sum, c) => sum + c,
        0,
      );
    const clean = shade();
    const breach = {
      lit: 0,
      elapsed: 3,
      phase: "blasting",
      blastTime: () => 1.2,
    } as unknown as BreachBarrels;

    expect(scorch.visible).toBe(false);
    view.update(1 / 60, breach, 0);
    expect(scorch.visible).toBe(true);
    expect(shade()).toBeLessThan(clean * 0.99);

    // Over the steps, the piers and the floors on both sides.
    const box = new THREE.Box3().setFromBufferAttribute(
      scorch.geometry.getAttribute("position") as THREE.BufferAttribute,
    );

    expect(box.min.x).toBeLessThan(17.5);
    expect(box.max.x).toBeGreaterThan(20);
    expect(box.max.y).toBeGreaterThan(2);

    view.reset();
    expect(scorch.visible).toBe(false);
    expect(shade()).toBeCloseTo(clean, 1);
    view.dispose();
  });
});

describe("the Ruins' blocked exit: what marks it out", () => {
  const plug = buildPlug();

  it("has its yellow mark brushed on the faces of the bricks, on both sides, so it goes with them", () => {
    const paint = exitPaint(plug);
    let toChamber = 0;
    let toGround = 0;

    expect(paint.length).toBeGreaterThan(20);

    for (const brick of paint) {
      const box = pieceExtent(plug[brick.piece].element);

      expect(brick.positions.length % 9).toBe(0);
      expect(brick.normals.length).toBe(brick.positions.length);
      expect(brick.shades.length * 3).toBe(brick.positions.length);

      for (let i = 0; i < brick.positions.length; i += 3) {
        const [x, y, z] = brick.positions.slice(i, i + 3);

        // On the brick, a hair proud of it at most: nothing hangs in the air.
        expect(x).toBeGreaterThan(box.minX - 0.01);
        expect(x).toBeLessThan(box.maxX + 0.01);
        expect(y).toBeGreaterThan(box.minY - 0.005);
        expect(y).toBeLessThan(box.maxY + 0.005);
        expect(z).toBeGreaterThan(box.minZ - 0.005);
        expect(z).toBeLessThan(box.maxZ + 0.005);

        if (brick.normals[i] > 0) {
          toChamber++;
        } else {
          toGround++;
        }
      }
    }

    expect(toChamber).toBeGreaterThan(200);
    expect(toGround).toBeGreaterThan(200);
  });

  it("has the builders' sacks, shovels and bricks beside the way, stopping nothing", () => {
    const pile = ARENA_LAYOUT.piles.find(
      (p) => p.id === "debris-ruins-exit-works",
    )!;
    const sacks = pile.elements.filter((e) => e.finish === "sack");

    expect(sacks).toHaveLength(3);
    expect(sacks.filter((e) => e.broken)).toHaveLength(1);
    expect(pile.elements.length).toBe(layWorks().length);

    for (const e of pile.elements) {
      expect(e.x).toBeGreaterThan(EXIT_WORKS.minX);
      expect(e.x).toBeLessThan(EXIT_WORKS.maxX);
      expect(e.z).toBeGreaterThan(EXIT_WORKS.minZ);
      expect(e.z).toBeLessThan(EXIT_WORKS.maxZ);
    }

    // Wholly to one side of the opening.
    expect(EXIT_WORKS.minZ).toBeGreaterThan(RUINS_EXIT.z + RUINS_EXIT.half);
    expect(
      [...allSolids(ARENA_LAYOUT), ...(ARENA_LAYOUT.shotSolids ?? [])].filter(
        (s) => s.id.includes("ruins-exit-works"),
      ),
    ).toHaveLength(0);
  });

  it("sheds a field of debris on the ground floor, all of it lying on something", () => {
    const { props, scatter, boxes } = layYard();
    const boxed = [...props, ...scatter].map((e) => ({
      e,
      b: pieceExtent(e),
    }));
    /** What is down on the floor, and what rests on or against that. */
    const held = new Set([
      ...boxed.filter(({ b }) => b.minY < 0.025),
      // (The loose bricks that lay there before are something to lie on too.)
      ...looseBricks()
        .filter((e) => e.x < RUINS_EXIT.face)
        .map((e) => ({ e, b: pieceExtent(e) })),
    ]);

    for (let grew = true; grew;) {
      grew = false;

      for (const one of boxed) {
        const rests = [...held].some(
          ({ b }) =>
            one.b.minX < b.maxX + 0.01 &&
            one.b.maxX > b.minX - 0.01 &&
            // (A pail's handle stands a few centimetres off its rim.)
            one.b.minY < b.maxY + 0.04 &&
            one.b.maxY > b.minY - 0.04 &&
            one.b.minZ < b.maxZ + 0.01 &&
            one.b.maxZ > b.minZ - 0.01,
        );

        if (!held.has(one) && rests) {
          held.add(one);
          grew = true;
        }
      }
    }

    for (const one of boxed) {
      const at = `${one.e.finish ?? one.e.shape} at ${one.e.x}, ${one.e.z}`;

      expect(held.has(one), at).toBe(true);
      expect(one.b.minY, at).toBeGreaterThan(-0.07);
      expect(one.e.x, at).toBeGreaterThan(EXIT_YARD.minX - 0.1);
      expect(one.b.maxX, at).toBeLessThan(RUINS_EXIT.face + 0.01);
      expect(one.e.z, at).toBeGreaterThan(EXIT_YARD.minZ);
      expect(one.e.z, at).toBeLessThan(EXIT_YARD.maxZ);

      // Only small stuff in the way up to the opening.
      if (
        one.b.maxZ > EXIT_APPROACH.minZ + 0.1 &&
        one.b.minZ < EXIT_APPROACH.maxZ - 0.1 &&
        one.b.maxX > 16
      ) {
        expect(one.b.maxY, at).toBeLessThan(0.17);
      }
    }

    const count = (finish: string): number =>
      props.filter((e) => e.finish === finish).length;

    expect(count("fragment")).toBeGreaterThan(10);
    expect(count("sack")).toBe(3);
    expect(count("heap")).toBeGreaterThan(0);
    expect(scatter.filter((e) => e.finish === "clay").length).toBeGreaterThan(
      30,
    );

    // Nothing that stops a body is in the way, or leaves a slot behind it.
    for (const box of boxes) {
      expect(
        box.maxZ < EXIT_APPROACH.minZ || box.minZ > EXIT_APPROACH.maxZ,
      ).toBe(true);
      expect(
        box.maxX === RUINS_EXIT.face ||
          RUINS_EXIT.face - box.maxX > PLAYER_RADIUS * 2 + 0.1,
      ).toBe(true);
    }
  });

  it("is lit on the ground floor by one of the map's own bracketed halogens, clear of the vent's grille", () => {
    const lamps = nightLights(ARENA_LAYOUT);
    const lamp = lamps.find((l) => l.id === "halogen-wall-ruins-exit")!;
    const feed = ARENA_LAYOUT.piles.find(
      (p) => p.id === "fittings-ruins-exit-lamp-feed",
    )!.elements;
    const { hallSide, arenaSide } = RUINS_CHAMBER.vent;
    /** The near edge of the grille (1.5 m wide about its middle). */
    const grille = arenaSide.z - 0.75;

    expect(lamp.castShadow ?? false).toBe(false);
    expect(circuitOfLamp(lamp.id)).toBe("exterior");
    expect(lamp.target!.y).toBeLessThan(lamp.y);
    // Its bracket's plate lies on the wall behind it.
    expect(WALL_LAMPS[lamp.id]).toEqual([1, 0]);
    expect(lamp.x + 0.36).toBeCloseTo(RUINS_EXIT.face, 1);
    expect(lamp.z + 0.3).toBeLessThan(grille);
    expect(arenaSide.x).toBeLessThan(hallSide.x);
    expect(feed.length).toBeGreaterThan(1);

    // The line runs up to it without crossing the grille.
    for (const e of feed) {
      const b = pieceExtent(e);

      expect(b.maxZ < grille || b.maxY < 1.5, `${e.shape} ${e.y}`).toBe(true);
    }

    // The rain and the puddles have a place for every lamp of the night.
    expect(lamps.length).toBeLessThanOrEqual(MAX_LIGHTS - RESERVED_LIGHTS);
  });

  it("piles brick high against the wall on both sides of the way", () => {
    const { props, scatter, boxes } = layYard();

    for (const [name, pile] of Object.entries(EXIT_PILES)) {
      const within = [...props, ...scatter]
        .filter((e) => e.finish === "clay")
        .map((e) => pieceExtent(e))
        .filter(
          (b) =>
            (b.minX + b.maxX) / 2 > pile.minX &&
            (b.minZ + b.maxZ) / 2 > pile.minZ &&
            (b.minZ + b.maxZ) / 2 < pile.maxZ,
        );

      expect(within.length, name).toBeGreaterThan(35);
      expect(Math.max(...within.map((b) => b.maxY)), name).toBeGreaterThan(0.3);
      // (A body is stopped by it.)
      expect(
        boxes.some((b) => b.minZ < pile.maxZ - 0.2 && b.maxZ > pile.minZ + 0.2),
        name,
      ).toBe(true);
      expect(
        pile.maxZ < EXIT_APPROACH.minZ || pile.minZ > EXIT_APPROACH.maxZ,
        name,
      ).toBe(true);
    }

    // Nothing the explosion throws lands inside one.
    for (const p of buildPlug()) {
      if (p.duration > 0 && p.end.x < RUINS_EXIT.face && p.end.y < 0.1) {
        const b = pieceExtent(p.end);

        for (const pile of Object.values(EXIT_PILES)) {
          expect(
            b.maxX < pile.minX || b.maxZ < pile.minZ || b.minZ > pile.maxZ,
          ).toBe(true);
        }
      }
    }
  });

  it("has a drum stood on the top step against the brickwork, beside the mark, with room to pass", () => {
    const up = EXIT_BARRELS.filter(
      (b) => b.x > RUINS_EXIT.face && b.y === RUINS_EXIT.floor,
    );

    expect(EXIT_BARRELS).toHaveLength(4);
    expect(up).toHaveLength(1);

    for (const b of EXIT_BARRELS) {
      expect(b.y, b.id).toBeCloseTo(exitFloor(b.x, b.z), 5);
    }

    const [drum] = up;
    const stepEdge = RUINS_EXIT.z + 0.95;

    // Up against the brickwork, not in it.
    expect(drum.x - drum.radius).toBeGreaterThan(18.29);
    expect(drum.x - drum.radius).toBeLessThan(18.45);
    expect(drum.x + drum.radius).toBeLessThan(EXIT_STEPS[0][1] + 0.05);
    // Clear of the demolition mark, and of half the step.
    expect(drum.z + drum.radius).toBeLessThan(
      Math.min(...EXIT_MARK.flatMap((m) => [m.from[0], m.to[0]])),
    );
    expect(stepEdge - (drum.z + drum.radius)).toBeGreaterThan(
      PLAYER_RADIUS * 2 + 0.2,
    );
  });

  it("leaves the end of the hall by the exit without green tubes or their lamp", () => {
    const away = (at: { x: number; z: number }): number =>
      Math.hypot(at.x - RUINS_EXIT.face, at.z - RUINS_EXIT.z);
    const byDistance = [...CHAMBER_TUBES].sort((a, b) => away(a) - away(b));

    expect(byDistance.slice(0, 2).map((t) => t.glow)).toEqual([0, 0]);
    expect(
      byDistance.slice(2).filter((t) => (t.glow ?? 1) > 0).length,
    ).toBeGreaterThan(3);

    for (const lamp of nightLights(ARENA_LAYOUT)) {
      if (lamp.id.startsWith("indicator-ruins-chamber")) {
        expect(away(lamp), lamp.id).toBeGreaterThan(9);
      }
    }
  });

  it("is named on screen only when looked at from close by, on one's own side of it", () => {
    const sight = (
      eye: [number, number, number],
      at: [number, number, number],
      feet: number,
    ) => {
      const from = new THREE.Vector3(...eye);

      return exitSight(
        from,
        new THREE.Vector3(...at).sub(from).normalize(),
        feet,
      );
    };
    const [, , third, fourth] = EXIT_BARRELS;
    const middle = (b: (typeof EXIT_BARRELS)[number]) =>
      [b.x, b.y + b.height / 2, b.z] as [number, number, number];
    const wall: [number, number, number] = [18.2, 0.8, RUINS_EXIT.z];

    expect(sight([20.9, 0.4, -3.8], wall, CHAMBER_FLOOR)).toBe("wall");
    expect(sight([16.0, 1.6, -3.8], wall, 0)).toBe("wall");
    expect(sight([21.7, 0.4, third.z], middle(third), CHAMBER_FLOOR)).toBe(
      "barrel",
    );
    expect(sight([15.3, 1.6, fourth.z], middle(fourth), 0)).toBe("barrel");
    // Looking away, too far off, or from the floor above.
    expect(sight([20.9, 0.4, -3.8], [25, 0.4, -3.8], CHAMBER_FLOOR)).toBeNull();
    expect(sight([13.5, 1.6, -3.8], wall, 0)).toBeNull();
    expect(sight([16.0, 5.6, -3.8], wall, 4)).toBeNull();
  });
});

describe("the Ruins' blocked exit: the drums' mark", () => {
  it("rings every drum in the access paint, which brightens in focus", () => {
    const marks = new AccessMarks();
    const view = new RuinsExitView(marks);
    const rings = EXIT_BARRELS.map(
      (b) => view.group.getObjectByName(`${b.id}-ring`) as THREE.Mesh,
    );

    for (const [i, ring] of rings.entries()) {
      // (On the drum, so it is shown, turned and gone with it.)
      expect(ring.parent?.name).toBe(EXIT_BARRELS[i].id);
      expect(ring.material).toBe(accessPaint("idle"));
    }

    marks.focus(DRUMS_MARK_ID);

    for (const ring of rings) {
      expect(ring.material).toBe(accessPaint("focus"));
    }

    view.dispose();
  });
});

describe("the Ruins' blocked exit: walking", () => {
  const walk = (
    x: number,
    floor: number,
    z: number,
    yaw: number,
    { jump = false, seconds = 3 } = {},
  ) => {
    const p = spawnPlayer(x, floor, z, yaw);

    p.input.keys.add("KeyW");
    p.step(seconds, () => {
      if (jump) {
        p.input.jumpQueued = true;
      }
    });

    return { x: p.player.position.x, feet: p.feet() };
  };

  it("lets nobody through, from either side, jumping or not, until it is blown", () => {
    setExit(false);

    for (const z of [-4.2, -3.8, -3.4]) {
      for (const jump of [false, true]) {
        // (Up the steps from the chamber as far as the brickwork.)
        expect(walk(22.4, CHAMBER_FLOOR, z, WEST, { jump }).x).toBeGreaterThan(
          RUINS_EXIT.face + RUINS_EXIT.panel + PLAYER_RADIUS - 0.05,
        );
        expect(walk(14.8, 0, z, EAST, { jump }).x).toBeLessThan(
          RUINS_EXIT.face - PLAYER_RADIUS + 0.05,
        );
      }
    }
  });

  it("keeps the piers beside it solid, before and after", () => {
    for (const open of [false, true]) {
      setExit(open);

      for (const side of [-1, 1]) {
        const z = RUINS_EXIT.z + side * (RUINS_EXIT.half + 0.2);

        expect(
          world.segmentClearFraction(20.4, 1.0, z, 17.0, 1.0, z),
        ).toBeLessThan(1);
      }
    }

    setExit(false);
  });

  it("joins the chamber to the ground floor once it is clear, both ways", () => {
    setExit(true);

    for (const z of [-4.1, -3.8, -3.5]) {
      const up = walk(22.4, CHAMBER_FLOOR, z, WEST);

      expect(up.x, `up at ${z}`).toBeLessThan(16);
      expect(up.feet).toBeCloseTo(0, 1);

      // (Only as far as the open floor: the hall has its own things further on.)
      const down = walk(15.2, 0, z, EAST, { seconds: 1.7 });

      expect(down.x, `down at ${z}`).toBeGreaterThan(21);
      expect(down.feet).toBeCloseTo(CHAMBER_FLOOR, 1);
    }

    setExit(false);
  });
});

describe("the Ruins' blocked exit: throwing through the brickwork", () => {
  const fly = (from: THREE.Vector3, to: THREE.Vector3) => {
    const projectiles = new ProjectileSystem(new CombatSystem(), throwWorld);
    const item = projectiles.throwProjectile(
      "grenade",
      "thrower",
      from,
      to.clone().sub(from),
    );
    const seen: Array<{ x: number; bounces: number }> = [];

    for (let i = 0; i < 90; i++) {
      projectiles.update(1 / 120);
      seen.push({ x: item.position.x, bounces: item.bounces });
    }

    return seen;
  };
  const gap = EXIT_GAPS[0];
  const middle = new THREE.Vector3(18.08, gap.y, gap.z);

  it("goes out of the chamber through the main gap", () => {
    const seen = fly(new THREE.Vector3(21.4, 0.55, gap.z), middle);

    expect(seen.some((s) => s.x < 16.8 && s.bounces === 0)).toBe(true);
  });

  it("goes in from the ground floor through it", () => {
    const seen = fly(new THREE.Vector3(15.2, 1.55, gap.z), middle);

    expect(seen.some((s) => s.x > 20.3 && s.bounces === 0)).toBe(true);
  });

  it("is stopped by the bricks themselves", () => {
    const seen = fly(
      new THREE.Vector3(15.2, 1.0, -3.9),
      new THREE.Vector3(18.08, 0.4, -3.9),
    );

    expect(seen.every((s) => s.x < 18.3)).toBe(true);
    expect(seen.at(-1)!.bounces).toBeGreaterThan(0);
  });

  it("lets no bottle cut the corner of a brick, a pier or a jamb on its way through", () => {
    const edges = allSolids(ARENA_LAYOUT).flatMap((s) =>
      s.kind === "box" && s.sharp
        ? (s.frame ?? [{ ...s, minY: s.bottom ?? 0, maxY: s.height - 0.02 }])
        : [],
    );
    /** How much of the line from A to B lies inside a part. */
    const within = (
      a: THREE.Vector3,
      b: THREE.Vector3,
      part: (typeof edges)[number],
    ): number => {
      const box = new THREE.Box3(
        new THREE.Vector3(part.minX, part.minY, part.minZ),
        new THREE.Vector3(part.maxX, part.maxY, part.maxZ),
      );
      const length = a.distanceTo(b);
      const along = b.clone().sub(a).divideScalar(length);
      const from = box.containsPoint(a)
        ? a.clone()
        : new THREE.Ray(a, along).intersectBox(box, new THREE.Vector3());

      if (!from || from.distanceTo(a) >= length) {
        return 0;
      }

      const to = box.containsPoint(b)
        ? b.clone()
        : new THREE.Ray(b, along.clone().negate()).intersectBox(
            box,
            new THREE.Vector3(),
          );

      return to ? from.distanceTo(to) : 0;
    };
    const path = createThrowPath(600);
    const clipped: string[] = [];
    let through = 0;

    expect(edges.length).toBeGreaterThan(20);

    for (const [x, z] of [
      [13.2, -6],
      [14.4, -1.2],
      [15.6, -3.8],
      [16.8, -2.6],
    ]) {
      for (let tz = -4.5; tz <= -2.9; tz += 0.08) {
        for (let ty = 1; ty <= 2.25; ty += 0.08) {
          const eye = new THREE.Vector3(x, 1.62, z);
          const aim = new THREE.Vector3(18, ty, tz).sub(eye).normalize();

          traceThrowPath(eye, aim, throwWorld, path, 1, MOLOTOV_PROFILE);

          if (path.points[path.count - 1].x <= 18.4) {
            continue;
          }

          through++;

          for (let i = 1; i < path.count; i++) {
            const deep = Math.max(
              ...edges.map((p) =>
                within(path.points[i - 1], path.points[i], p),
              ),
            );

            if (deep > 0.003) {
              clipped.push(`${x},${z} at ${tz.toFixed(2)},${ty.toFixed(2)}`);
              break;
            }
          }
        }
      }
    }

    // (Plenty still goes through the holes.)
    expect(through).toBeGreaterThan(80);
    expect(clipped).toEqual([]);
  });

  it("never shoves a grenade inside the brickwork as it glances off its edges", () => {
    const parts = allSolids(ARENA_LAYOUT).flatMap((s) =>
      s.kind === "box" && s.sharp
        ? (s.frame ?? [{ ...s, minY: s.bottom ?? 0, maxY: s.height - 0.02 }])
        : [],
    );
    const inside = (q: THREE.Vector3): boolean =>
      parts.some(
        (p) =>
          q.x > p.minX + 0.002 &&
          q.x < p.maxX - 0.002 &&
          q.y > p.minY + 0.002 &&
          q.y < p.maxY - 0.002 &&
          q.z > p.minZ + 0.002 &&
          q.z < p.maxZ - 0.002,
      );
    const buried: string[] = [];

    // (Throws that each ended up rattling inside the wall.)
    for (const [x, z, tz, ty] of [
      [13.2, -6, -3.965, 2.23],
      [14.4, -1.2, -2.91, 1.7],
      [14.4, -1.2, -3.33, 0.94],
      [15, -2.7, -2.91, 1.7],
      [15.6, -3.8, -3.965, 2.195],
    ]) {
      for (let nudge = -0.035; nudge <= 0.036; nudge += 0.007) {
        const projectiles = new ProjectileSystem(
          new CombatSystem(),
          throwWorld,
        );
        const from = new THREE.Vector3(x, 1.4, z);
        const item = projectiles.throwProjectile(
          "grenade",
          "thrower",
          from,
          new THREE.Vector3(18, ty + nudge, tz).sub(from),
        );

        for (let i = 0; i < 90; i++) {
          projectiles.update(1 / 60);

          if (inside(item.position)) {
            buried.push(`${x},${z} at ${tz},${(ty + nudge).toFixed(3)}`);
            break;
          }
        }
      }
    }

    expect(buried).toEqual([]);
  });

  it("shuts the opening out to the edge of every brick drawn in it", () => {
    const frame = (
      allSolids(ARENA_LAYOUT).find((s) => s.id === PLUG_IDS[0]) as BoxSolid
    ).frame!;

    for (const p of buildPlug()) {
      const b = pieceExtent(p.element);

      expect(
        frame.some(
          (f) =>
            f.minZ <= b.minZ + 1e-6 &&
            f.maxZ >= b.maxZ - 1e-6 &&
            f.minY <= b.minY + 1e-6 &&
            f.maxY >= b.maxY - 1e-6,
        ),
        `${b.minZ.toFixed(3)} at ${b.minY.toFixed(3)}`,
      ).toBe(true);
    }
  });
});

describe("the Ruins' blocked exit: the explosion", () => {
  it("a bottle on a barrel lights it; they go one by one; the way clears once", () => {
    const s = setup();

    s.fires.ignite("thrower", onTop(1));

    expect(s.breach.phase).toBe("fuse");
    expect(s.breach.lit).toBe(1);

    s.run(BREACH_TIMING.FUSE - 0.1);
    expect(s.log.blasts).toHaveLength(0);
    s.run(0.15);
    expect(s.log.blasts.map((b) => b.index)).toEqual([1]);
    expect(s.breach.phase).toBe("blasting");
    expect(s.log.cleared).toBe(0);

    s.run(3);
    expect(s.log.blasts).toHaveLength(EXIT_BARRELS.length);
    expect(new Set(s.log.blasts.map((b) => b.index)).size).toBe(4);

    for (let i = 1; i < s.log.blasts.length; i++) {
      expect(s.log.blasts[i].at - s.log.blasts[i - 1].at).toBeGreaterThan(0.15);
    }

    expect(s.breach.phase).toBe("open");
    expect(s.log.cleared).toBe(1);

    // Once a round.
    s.fires.ignite("thrower", onTop(1));
    s.explosions.detonate("thrower", by(0));
    s.run(4);
    expect(s.log.blasts).toHaveLength(4);
    expect(s.log.cleared).toBe(1);

    s.breach.reset();
    expect(s.breach.phase).toBe("sealed");
  });

  it("a fire spreading to a barrel lights it", () => {
    const s = setup();

    s.fires.ignite("thrower", by(2, 1.5, 0));
    expect(s.breach.phase).toBe("sealed");
    s.run(3);
    expect(s.breach.phase).not.toBe("sealed");
  });

  it("a grenade near them lights them, one far off does not", () => {
    const s = setup();

    s.explosions.detonate("thrower", new THREE.Vector3(25, -1.2, -4));
    expect(s.breach.phase).toBe("sealed");
    s.explosions.detonate("thrower", by(2, 1.2, 0.3));
    expect(s.breach.phase).toBe("fuse");
  });

  it("works from outside too, on the barrel on the ground floor", () => {
    const s = setup();

    s.fires.ignite("thrower", onTop(3));
    expect(s.breach.lit).toBe(3);
  });
});
