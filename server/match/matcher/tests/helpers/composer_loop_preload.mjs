import { installComposerLoopFixture } from "./composer_loop_fixture.mjs";
const print = console.log;
const h = installComposerLoopFixture();
if (process.env.COMPOSER_LOOP_FIXTURE_FAIL) h.state.failAt = process.env.COMPOSER_LOOP_FIXTURE_FAIL;
process.on("beforeExit", () => {
  print(JSON.stringify({ timers: h.timers.size, events: h.trace.map(row => row[0]), exits: h.trace.filter(row => row[0] === "exit").map(row => row[1]), networkAttempts: h.networkAttempts, realBoundaryImports: h.realBoundaryImports }));
});
