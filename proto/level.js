'use strict';
// Level data (spec section 6). Milestone 1 uses the world, the spawner, the Ice-pocket wall and the mix.
// Three fixed planets (attractors) sit in the field; repellor and consumer arrive in milestone 3. The collectors below are
// live: they pull and collect their own material.
(function (root) {
const LEVEL1 = {
  name: 'Level 1',
  world: { w: 1600, h: 900 },
  mix: [0.50, 0.35, 0.15],                       // Copper, Ice, Slag spawn share
  spawner: { x: 800, y: 400, GM: 6e5, interval: 0.5, batch: 8, maxBodies: 400, emitR: 24, eject: 60, jitter: 20, warn: 0.3 },
  wells: [                                       // fixed planets (attractors): GM sets the mass; repellor / consumer: milestone 3
    { name: 'Big',    x: 420,  y: 470, GM: 3.0e6 },   // spec's attractor: gathering basin
    { name: 'Medium', x: 1060, y: 600, GM: 1.5e6 },   // guards the mouth of the Ice pocket
    { name: 'Small',  x: 900,  y: 150, GM: 0.6e6 },   // on the upper route towards Slag
  ],
  walls: [
    { x1: 1290, y1: 600, x2: 1290, y2: 900, thick: 8 },   // Ice pocket
  ],
  collectors: [
    { x: 140,  y: 140, mat: 0, minMass: 0 },     // minMass 0 = takes any size; spec sets 6 / 6 / 5 in milestone 2's size rule
    { x: 1470, y: 130, mat: 2, minMass: 0 },
    { x: 1460, y: 790, mat: 1, minMass: 0 },
  ],
};
root.GS = Object.assign(root.GS || {}, { LEVEL1 });
})(typeof globalThis !== 'undefined' ? globalThis : this);
