// The safety, correctness and gameplay checks on a production build:
// npm run visibility:validate
import { withGame } from "./harness.mjs";

const suite = (name, poses, options = "{}") => `__v5e.suite(${JSON.stringify(name)}, ${poses}, ${options})`;

await withGame("validate.log", async ({ step, load }) => {
  await step("install", "__v5e.install()");
  await step("safety", "__v5e.safety()");
  await step("shadow work in game", "__v5e.shadowWork()");
  await step("random 1", suite("random seed 1201", "__v5e.gen.random(1201, 220)"));
  await step("random 2", suite("random seed 9137", "__v5e.gen.random(9137, 220)"));
  await step("random dark", suite("random seed 88, lightning off", "__v5e.gen.random(88, 150)", "{ level: 0 }"));
  await step("doorways", suite("doorways (grid 0.2)", "__v5e.gen.doors(0.2)", "{ litEvery: 4 }"));
  await step("doorways offset", suite("doorways (grid 0.17)", "__v5e.gen.doors(0.17)", "{ litEvery: 8 }"));
  await step("room edges", suite("room edges", "__v5e.gen.edges()", "{ litEvery: 4 }"));
  await step("yard sweep", suite("NW yard sweep (0.5 m)", "__v5e.gen.sweep('room-spawn-nw', 0.5)", "{ litEvery: 5 }"));
  await step("ruins sweep", suite("Ruins sweep (0.9 m)", "__v5e.gen.sweep('room-ruins-chamber', 0.9)", "{ litEvery: 5 }"));
  await step("walks 1", suite("walks seed 21", "__v5e.gen.walk(21, 10, 260)", "{ litEvery: 6 }"));
  await step("walks 2", suite("walks seed 7777", "__v5e.gen.walk(7777, 10, 260)", "{ litEvery: 6 }"));
  await step("elevated", suite("Ruins upper level and decks", "__v5e.gen.elevated(3, 500)", "{ litEvery: 2 }"));
  await step("vents", "__v5e.vents()");
  await step("containers", "__v5e.containers(30, 8)");
  await step("spawned", "__v5e.spawned(80, 17)");
  await step("other rooms", "__v5e.otherRooms(5, 25)");
  await step("misses closed", "__v5e.misses()");
  // A fresh page for the events of play, then with every dynamic opening open.
  await load();
  await step("install", "__v5e.install()");
  await step("gameplay", "__v5e.gameplay()");
  await load();
  await step("install", "__v5e.install()");
  await step("open all", "__v5e.openAll()");
  await step("open random", suite("open: random seed 600", "__v5e.gen.random(600, 220)"));
  await step("open doorways", suite("open: doorways", "__v5e.gen.doors(0.2)", "{ litEvery: 5 }"));
  await step("open walks", suite("open: walks seed 63", "__v5e.gen.walk(63, 8, 260)", "{ litEvery: 6 }"));
  await step("open sweeps", suite("open: Ruins sweep", "__v5e.gen.sweep('room-ruins-chamber', 1.1)", "{ litEvery: 6 }"));
  await step("misses open", "__v5e.misses()");
  await step("status", "__v5e.status() + ' warnings: ' + JSON.stringify(__v5e.warnings())");
});
