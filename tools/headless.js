'use strict';
// Headless run of the prototype sim with no player input.
//   node tools/headless.js [seconds=60] [seed=1337]
// Reports body count, clump sizes, collections and step cost, then replays the run to check determinism.
require('../proto/sim.js');
require('../proto/level.js');

const seconds = +process.argv[2] || 60;
const seed = process.argv[3] !== undefined ? +process.argv[3] : 1337;
const stepsPerSecond = Math.round(1 / GS.DT);

function run(report) {
  const S = GS.createState(GS.LEVEL1, seed);
  const t0 = performance.now();
  for (let i = 1; i <= seconds * stepsPerSecond; i++) {
    GS.step(S);
    S.events.length = 0;
    if (report && i % (10 * stepsPerSecond) === 0) {
      const r = S.bodies.map(b => b.r);
      console.log([
        `t ${i / stepsPerSecond}s`,
        `bodies ${r.length}`,
        `grains ${r.filter(x => x === S.params.grain.r).length}`,
        `radius>=8 ${r.filter(x => x >= 8).length}`,
        `max radius ${Math.max(0, ...r).toFixed(1)}`,
        `merges ${S.stats.merges}`,
        `swallowed ${S.stats.swallowed}`,
        `hits ${S.stats.bites}`,
        `collected ${S.collected.reduce((a, c) => a + c.count, 0)}`,
      ].join(' | '));
    }
  }
  return { S, ms: (performance.now() - t0) / S.tick };
}
const snapshot = S => JSON.stringify([S.bodies.map(b => [b.id, b.x, b.y, b.vx, b.vy, b.m, b.r]), S.collected]);

const first = run(true);
console.log(`peak bodies ${first.S.stats.peak} | ${first.ms.toFixed(3)} ms per step`);
const same = snapshot(first.S) === snapshot(run(false).S);
console.log(`determinism: ${same ? 'OK' : 'FAILED'}`);
process.exitCode = same ? 0 : 1;
