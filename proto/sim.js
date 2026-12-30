'use strict';
// Gravity Sorter prototype: sim core. Pure (no DOM, no Math.random). Every parameter lives in the
// state / params / level objects, never in globals, so it maps onto SimulationWorld + level assets
// in the C# port and can be cloned for previews and replays.
(function (root) {
const DT = 1 / 120;
const TAU = Math.PI * 2;

// ── seeded RNG (mulberry32), state kept in S.rng so the state can be cloned ──
function rand(S) {
  let a = (S.rng = (S.rng + 0x6D2B79F5) | 0);
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function defaultParams() {
  return {
    soft: 12,            // well softening eps
    damp: 0,             // light linear damping (1/s)
    pairK: 500, pairR: 60,
    aggK: 4000, aggR: 90, aggSame: true,
    wallRest: 0.7,       // wall restitution; a bounce uses min(wall, material)
    // Black holes (every attracting level well). horizon = size * sqrt(GM / 1e6). Touching it costs a body the
    // full `bite` fraction of its mass. Outside it are `rings` proximity rings reaching to zone * horizon, each
    // costing an equal step less (3 rings: 3/4, 2/4, 1/4 of the bite). One bite per `interval` seconds; going
    // deeper in that time only tops up the difference. A body with fewer than `minMerges` merges behind it is
    // untouched by the rings and swallowed whole on contact.
    hole: { size: 10, bite: 0.25, minMerges: 4, interval: 1.0, zone: 4, rings: 3 },
    // Size comes from merge history, not mass: every spawned body is a grain, and a merge gives
    // min(max, bigger + grow * smaller). `stick` is extra contact reach between same-material bodies.
    grain: { r: 2, grow: 0.5, max: 16, stick: 2.5 },
    power: { duration: 1.0, cooldown: 3.0 },         // double-click: planets' gravity off for `duration`, then `cooldown` before it can fire again
    col: { K: 500, drag: 1.5, R: 110, core: 26 },   // collectors: pull at centre, drag, reach, core radius
    touch: {             // player's tool (spec 4.4)
      GM: 3e6, eps: 40, R: 260,
      drag: 2.0,         // pull-only drag relative to the pointer velocity (1/s)
      k: 0.5,            // inertia exponent: a /= m^k
      ramp: 0.1,         // s to ramp in on press
      smooth: 0.05,      // s time constant for pointer velocity smoothing
      vmax: 400,         // clamp on pointer velocity (units/s)
    },
    mats: [
      { name: 'Copper', color: '#ff9a3c', mass: 1.0, coup: 1.00, rest: 0.50, merge: true, touchCoup: 1 },
      { name: 'Ice',    color: '#5fd8ff', mass: 0.8, coup: 0.95, rest: 0.80, merge: true, touchCoup: 1 },
      { name: 'Slag',   color: '#c47bff', mass: 1.6, coup: 1.10, rest: 0.20, merge: true, touchCoup: 1 },
    ],
    rules: [[0, -1, 0], [-1, 0, 1], [0, 1, 0]],   // symmetric: 1 attract, -1 repel, 0 neutral
  };
}

function createState(level, seed, params) {
  const P = params || defaultParams();
  return {
    t: 0, tick: 0, seed, rng: seed | 0,
    level, params: P,
    bodies: [], nextId: 1,
    wells: level.wells,                          // fixed wells placed by the level (shared, so debug-panel edits survive restart)
    spawn: { next: level.spawner.interval },
    touch: { active: false, mode: 1, x: 0, y: 0, vx: 0, vy: 0, ramp: 0 },
    power: { until: 0, ready: 0 },               // planet-off window ends at `until`; can fire again from `ready`
    input: { mode: 0, x: 0, y: 0, power: false },            // set by the driver once per tick: mode 0 off, 1 pull, -1 push
    inputLog: [],                                // (tick, mode, x, y) on every change; with the seed this replays a run
    stats: { merges: 0, peak: 0, spawned: 0, swallowed: 0, bites: 0, lostMass: 0 },
    events: [],                                  // transient view events (collect bursts); the view drains it
    collected: P.mats.map(() => ({ mass: 0, count: 0, flash: 0 })),   // per material, filled by collectors
  };
}

function mkBody(S, x, y, vx, vy, mat, mass) {
  const m = mass != null ? mass : S.params.mats[mat].mass;
  return { id: S.nextId++, x, y, vx, vy, ax: 0, ay: 0, px: 0, py: 0, n: 1, taken: 0, m, mat, r: S.params.grain.r };
}

// ── forces: everything is an acceleration, summed in one pass ──
function accel(S) {
  const P = S.params, B = S.bodies, n = B.length, eps2 = P.soft * P.soft;
  const sp = S.level.spawner, T = S.touch, TP = P.touch;
  const planetsOff = S.t < S.power.until;
  const touchOn = T.active && T.ramp > 0, TR2 = TP.R * TP.R, teps2 = TP.eps * TP.eps;

  for (let i = 0; i < n; i++) {
    const b = B[i], mat = P.mats[b.mat];
    let ax = 0, ay = 0;
    const c = mat.coup;
    // level wells (+1 attract / -1 repel), mass-independent
    if (!planetsOff) for (const w of S.wells) {
      if (w.on === false || (w.aff && !w.aff[b.mat])) continue;
      const dx = w.x - b.x, dy = w.y - b.y, d2 = dx * dx + dy * dy + eps2;
      const s = (w.rep ? -1 : 1) * w.GM * c / (d2 * Math.sqrt(d2));
      ax += s * dx; ay += s * dy;
    }
    {   // the spawner is a repelling well
      const dx = sp.x - b.x, dy = sp.y - b.y, d2 = dx * dx + dy * dy + eps2;
      const s = -sp.GM * c / (d2 * Math.sqrt(d2));
      ax += s * dx; ay += s * dy;
    }
    // collectors: pull + drag their own material (only bodies at or above minMass), short range, linear falloff
    for (const col of S.level.collectors) {
      if (col.mat !== b.mat || b.m < (col.minMass || 0)) continue;
      const dx = col.x - b.x, dy = col.y - b.y, d2 = dx * dx + dy * dy, CR = P.col.R;
      if (d2 >= CR * CR || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), s = P.col.K * (1 - d / CR) / d;
      ax += s * dx; ay += s * dy;
      const k = P.col.drag * (1 - d / CR);       // pre-step velocity, as with touch drag
      ax -= k * b.vx; ay -= k * b.vy;
    }
    if (touchOn) {   // touch well: local reach, inertia m^k, pull-only drag relative to pointer
      const dx = T.x - b.x, dy = T.y - b.y, d2 = dx * dx + dy * dy;
      if (d2 < TR2) {
        const q = 1 - d2 / TR2, fade = q * q;
        const s = T.mode * TP.GM * mat.touchCoup * fade * T.ramp / (Math.pow(d2 + teps2, 1.5) * Math.pow(b.m, TP.k));
        ax += s * dx; ay += s * dy;
        if (T.mode > 0) {                  // uses the pre-step velocity (b.v is unchanged between the two accel passes)
          const k = TP.drag * (1 - Math.sqrt(d2) / TP.R) * T.ramp;
          ax -= k * (b.vx - T.vx); ay -= k * (b.vy - T.vy);
        }
      }
    }
    b.ax = ax; b.ay = ay;
  }

  if (P.aggK > 0) {                        // mass pull: bigger clumps pull harder (short range)
    const AR = P.aggR, AR2 = AR * AR, ae2 = 64;
    for (let i = 0; i < n; i++) { const a = B[i];
      for (let j = i + 1; j < n; j++) { const b = B[j];
        if (P.aggSame && a.mat !== b.mat) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
        if (d2 >= AR2 || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), f = 1 - d / AR, k = P.aggK * f * f / ((d2 + ae2) * d);
        a.ax += k * b.m * dx; a.ay += k * b.m * dy;
        b.ax -= k * a.m * dx; b.ay -= k * a.m * dy;
      }
    }
  }
  if (P.pairK > 0) {                       // pair rules, divided by mass so heavy bodies resist
    const R = P.pairR, R2 = R * R;
    for (let i = 0; i < n; i++) { const a = B[i];
      for (let j = i + 1; j < n; j++) { const b = B[j];
        const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
        if (d2 >= R2 || d2 < 1e-6) continue;
        const rule = P.rules[a.mat][b.mat]; if (!rule) continue;
        const d = Math.sqrt(d2), f = P.pairK * (1 - d / R) * rule / d;
        a.ax += f * dx / a.m; a.ay += f * dy / a.m;
        b.ax -= f * dx / b.m; b.ay -= f * dy / b.m;
      }
    }
  }
}

// ── touch point: ramp in on press, smoothed + clamped pointer velocity ──
function updateTouch(S) {
  const T = S.touch, I = S.input, TP = S.params.touch;
  if (I.mode !== 0) {
    if (!T.active) { T.ramp = 0; T.vx = T.vy = 0; }
    else {
      const a = 1 - Math.exp(-DT / TP.smooth);
      T.vx += ((I.x - T.x) / DT - T.vx) * a;
      T.vy += ((I.y - T.y) / DT - T.vy) * a;
      const sp = Math.hypot(T.vx, T.vy);
      if (sp > TP.vmax) { T.vx *= TP.vmax / sp; T.vy *= TP.vmax / sp; }
    }
    T.x = I.x; T.y = I.y; T.mode = I.mode;
    T.ramp = Math.min(1, T.ramp + DT / TP.ramp);
    T.active = true;
  } else { T.active = false; T.ramp = 0; T.vx = T.vy = 0; }
}

// ── spawner ──
function pickMat(S) {
  const mix = S.level.mix; let tot = 0; for (const w of mix) tot += w;
  let r = rand(S) * tot;
  for (let i = 0; i < mix.length; i++) { r -= mix[i]; if (r < 0) return i; }
  return mix.length - 1;
}
function emit(S, count) {
  const sp = S.level.spawner;
  for (let i = 0; i < count; i++) {                // fixed RNG call order: mat, angle, speed
    if (S.bodies.length >= sp.maxBodies) return;  // keeps the O(n^2) passes affordable
    const mat = pickMat(S);
    const ang = rand(S) * TAU;
    const spd = sp.eject + (2 * rand(S) - 1) * sp.jitter;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    S.bodies.push(mkBody(S, sp.x + sp.emitR * dx, sp.y + sp.emitR * dy, spd * dx, spd * dy, mat));
    S.stats.spawned++;
  }
}

// ── collisions: merge same material, bounce otherwise ──
function collide(S) {
  const P = S.params, B = S.bodies, dead = new Set();
  for (let i = 0; i < B.length; i++) { const a = B[i]; if (dead.has(a)) continue;
    for (let j = i + 1; j < B.length; j++) { const b = B[j]; if (dead.has(b)) continue;
      const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r, d2 = dx * dx + dy * dy;
      const joins = a.mat === b.mat && P.mats[a.mat].merge;
      const reach = joins ? rr + P.grain.stick : rr;
      if (d2 >= reach * reach) continue;
      if (joins) {
        const m = a.m + b.m;
        a.vx = (a.m * a.vx + b.m * b.vx) / m; a.vy = (a.m * a.vy + b.m * b.vy) / m;
        a.x = (a.m * a.x + b.m * b.x) / m;   a.y = (a.m * a.y + b.m * b.y) / m;
        a.m = m; a.n += b.n; a.r = Math.min(P.grain.max, Math.max(a.r, b.r) + P.grain.grow * Math.min(a.r, b.r));
        a.merged = 12;                              // ticks; the view uses this for a flash
        dead.add(b); S.stats.merges++;
      } else {
        const d = Math.sqrt(d2) || 1e-3, nx = dx / d, ny = dy / d;
        const e = Math.min(P.mats[a.mat].rest, P.mats[b.mat].rest);
        const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        const im = 1 / a.m + 1 / b.m;
        if (rv < 0) { const J = -(1 + e) * rv / im;
          a.vx -= J * nx / a.m; a.vy -= J * ny / a.m; b.vx += J * nx / b.m; b.vy += J * ny / b.m; }
        const push = (rr - d) / im * 0.8;
        a.x -= nx * push / a.m; a.y -= ny * push / a.m; b.x += nx * push / b.m; b.y += ny * push / b.m;
      }
    }
  }
  if (dead.size) S.bodies = B.filter(b => !dead.has(b));
}

// ── walls: world edge + level segments (capsules, so fast bodies can't tunnel) ──
function bounce(b, nx, ny, e) {
  const vn = b.vx * nx + b.vy * ny;
  if (vn < 0) { b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; }
}
function walls(S) {
  const P = S.params, { w: W, h: H } = S.level.world, segs = S.level.walls;
  for (const b of S.bodies) {
    const e = Math.min(P.wallRest, P.mats[b.mat].rest);     // lower of wall and material
    if (b.x < b.r)      { b.x = b.r;      bounce(b, 1, 0, e); }
    else if (b.x > W - b.r) { b.x = W - b.r; bounce(b, -1, 0, e); }
    if (b.y < b.r)      { b.y = b.r;      bounce(b, 0, 1, e); }
    else if (b.y > H - b.r) { b.y = H - b.r; bounce(b, 0, -1, e); }
    for (const s of segs) {
      const sx = s.x2 - s.x1, sy = s.y2 - s.y1, L2 = sx * sx + sy * sy;
      let u = L2 > 0 ? ((b.x - s.x1) * sx + (b.y - s.y1) * sy) / L2 : 0;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const cx = s.x1 + u * sx, cy = s.y1 + u * sy;
      const dx = b.x - cx, dy = b.y - cy, d2 = dx * dx + dy * dy, R = b.r + s.thick / 2;
      if (d2 >= R * R) continue;
      let nx, ny;
      if (d2 > 1e-9) { const d = Math.sqrt(d2); nx = dx / d; ny = dy / d; }
      else { const L = Math.sqrt(L2) || 1; nx = -sy / L; ny = sx / L; }
      b.x = cx + nx * R; b.y = cy + ny * R;
      bounce(b, nx, ny, e);
    }
  }
}

// ── black holes: attrition by proximity. Paused while the planet-off power has their gravity switched off ──
const horizonOf = (P, w) => P.hole.size * Math.sqrt(w.GM / 1e6);
// outer radius of ring i (1 = innermost, H.rings = outermost)
const ringOf = (P, w, i) => horizonOf(P, w) * (1 + (P.hole.zone - 1) * i / P.hole.rings);
function consume(S) {
  if (S.t < S.power.until) return;
  const P = S.params, H = P.hole;
  let any = false;
  for (const b of S.bodies) {
    let depth = 0;                                   // 0 clear, 1..rings outer to inner, rings + 1 contact
    for (const w of S.wells) {
      if (w.rep || w.on === false || (w.aff && !w.aff[b.mat])) continue;
      const dx = b.x - w.x, dy = b.y - w.y, gap = Math.sqrt(dx * dx + dy * dy) - b.r;   // to the body's near edge
      if (gap < horizonOf(P, w)) { depth = H.rings + 1; break; }
      for (let i = 1; i <= H.rings; i++) if (gap < ringOf(P, w, i)) { depth = Math.max(depth, H.rings + 1 - i); break; }
    }
    if (!depth) continue;
    const frac = H.bite * depth / (H.rings + 1), prev = b.bitten ? b.taken : 0;
    if (frac <= prev) continue;                      // already paid this much: time to get it clear
    if (b.n - 1 < H.minMerges) {                     // n grains = n - 1 merges
      if (depth > H.rings) { b.dead = true; any = true; S.stats.swallowed++; S.stats.lostMass += b.m; }
      continue;
    }
    const keep = (1 - frac) / (1 - prev), lost = b.m * (1 - keep);
    b.m -= lost; b.n *= keep; b.r = Math.max(P.grain.r, b.r * keep);
    b.taken = frac; b.bitten = Math.round(H.interval / DT);
    S.stats.bites++; S.stats.lostMass += lost;
  }
  if (any) S.bodies = S.bodies.filter(b => !b.dead);
}

// ── collectors: a body whose centre enters the core of its own material's collector is removed ──
function collect(S) {
  const core2 = S.params.col.core * S.params.col.core;
  let any = false;
  for (const b of S.bodies) {
    for (const col of S.level.collectors) {
      if (col.mat !== b.mat || b.m < (col.minMass || 0)) continue;
      const dx = b.x - col.x, dy = b.y - col.y;
      if (dx * dx + dy * dy < core2) {
        const c = S.collected[b.mat]; c.mass += b.m; c.count++; c.flash = 20;
        S.events.push({ kind: 'collect', x: col.x, y: col.y, mat: b.mat, m: b.m, t: S.t });
        b.dead = true; any = true; break;
      }
    }
  }
  if (any) S.bodies = S.bodies.filter(b => !b.dead);
}

// ── one fixed step: velocity Verlet ──
function step(S) {
  const P = S.params;
  if (S.input.power) {                          // double-click: planets' gravity off (the spawner is not a planet)
    S.input.power = false;
    if (S.t >= S.power.ready) { S.power.until = S.t + P.power.duration; S.power.ready = S.power.until + P.power.cooldown; S.events.push({ kind: 'power', t: S.t }); }
  }
  updateTouch(S);
  if (S.t >= S.spawn.next) { emit(S, S.level.spawner.batch); S.spawn.next += S.level.spawner.interval; }
  const B = S.bodies, h = DT;
  accel(S);
  for (const b of B) { b.x += b.vx * h + 0.5 * b.ax * h * h; b.y += b.vy * h + 0.5 * b.ay * h * h; b.px = b.ax; b.py = b.ay; }
  accel(S);
  const damp = 1 - P.damp * h;
  for (const b of B) { b.vx = (b.vx + 0.5 * (b.px + b.ax) * h) * damp; b.vy = (b.vy + 0.5 * (b.py + b.ay) * h) * damp; if (b.merged) b.merged--; if (b.bitten) b.bitten--; }
  collide(S);
  walls(S);
  consume(S);
  collect(S);
  for (const c of S.collected) if (c.flash) c.flash--;
  S.t += h; S.tick++;
  if (S.bodies.length > S.stats.peak) S.stats.peak = S.bodies.length;
}

// driver helper: sample the pointer once per tick and log changes
function setInput(S, mode, x, y, power) {
  if (power) { S.input.power = true; S.inputLog.push([S.tick, 'power']); }
  const I = S.input;
  if (I.mode !== mode || (mode !== 0 && (I.x !== x || I.y !== y))) {
    I.mode = mode; if (mode !== 0) { I.x = x; I.y = y; }
    S.inputLog.push([S.tick, mode, mode !== 0 ? x : 0, mode !== 0 ? y : 0]);
  }
}

root.GS = Object.assign(root.GS || {}, { DT, horizonOf, ringOf, rand, defaultParams, createState, mkBody, step, emit, setInput });
})(typeof globalThis !== 'undefined' ? globalThis : this);
