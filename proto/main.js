'use strict';
// Driver: fixed-step loop, input sampling (once per tick), HUD and debug panel.
(function () {
const { DT, createState, step, setInput, mkBody } = GS;
const LEVEL = GS.LEVEL1;
const SEED = 1337;

const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
const view = GS.createView();
const params = GS.defaultParams();               // survives restarts so tuning isn't lost
let S = createState(LEVEL, SEED, params);
let running = true, acc = 0, speed = 1;
const ui = { hover: null, mode: 1, trails: true, launch: null, launchMat: 0 };
let live = { mode: 0, x: 0, y: 0, id: null };    // raw pointer, sampled into the sim once per tick
let pendingPower = false, lastDown = null;          // double-click detection (view side); the sim only sees the resulting flag
let frameMs = 0, stepMs = 0, fpsEma = 60;

function syncPanel() { view.padR = document.getElementById('panel').classList.contains('hide') ? 0 : 300; }
function restart() { S = createState(LEVEL, SEED, params); view.trails.clear(); view.floaters = []; pendingPower = false; lastDown = null; acc = 0; live.mode = 0; }
function togglePlay() { running = !running; document.getElementById('bPause').textContent = running ? 'Pause' : 'Play'; }

// ── loop ──
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  fpsEma += (1 / Math.max(dt, 1e-3) - fpsEma) * 0.05;
  const t0 = performance.now();
  if (running) {
    acc += dt * speed;
    let guard = 0;
    while (acc >= DT && guard++ < 400) {
      setInput(S, live.mode, live.x, live.y, pendingPower);    // one sample per tick, logged on change
      pendingPower = false;
      step(S); acc -= DT;
      if (S.tick % 3 === 0) GS.pushTrails(view, S);
    }
  }
  for (const ev of S.events) if (ev.kind === 'collect') view.floaters.push(ev);
  S.events.length = 0;
  view.floaters = view.floaters.filter(f => S.t - f.t < 1);
  stepMs += ((performance.now() - t0) - stepMs) * 0.1;
  GS.draw(ctx, cv, view, S, ui);
  frameMs += ((performance.now() - t0) - frameMs) * 0.1;
  updateHud();
  requestAnimationFrame(frame);
}

// ── input ──
const worldPos = e => GS.toWorld(view, e.clientX, e.clientY);
function modeFor(e) { return e.pointerType === 'mouse' ? (e.button === 2 ? -1 : 1) : ui.mode; }
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  if (live.id !== null) return;                  // one touch point at a time
  cv.setPointerCapture(e.pointerId);
  const [x, y] = worldPos(e);
  if (e.shiftKey && e.pointerType === 'mouse') { live.id = e.pointerId; ui.launch = { sx: x, sy: y, cx: x, cy: y }; return; }
  const now = performance.now();               // double click / double tap = planet-gravity power
  if (running && lastDown && now - lastDown.t < 350 && lastDown.type === e.pointerType && Math.hypot(x - lastDown.x, y - lastDown.y) < 60) { pendingPower = true; lastDown = null; }
  else lastDown = { t: now, x, y, type: e.pointerType };
  live = { mode: modeFor(e), x, y, id: e.pointerId };
});
cv.addEventListener('pointermove', e => {
  const [x, y] = worldPos(e);
  if (e.pointerType === 'mouse') ui.hover = [x, y];
  if (e.pointerId !== live.id) return;
  if (ui.launch) { ui.launch.cx = x; ui.launch.cy = y; } else { live.x = x; live.y = y; }
});
function release(e) {
  if (e.pointerId !== live.id) return;
  if (ui.launch) {                               // debug slingshot: not input-logged, so a run that uses it can't be replayed
    const l = ui.launch;
    if (Math.hypot(l.cx - l.sx, l.cy - l.sy) > 6) S.bodies.push(mkBody(S, l.sx, l.sy, (l.cx - l.sx) * 1.6, (l.cy - l.sy) * 1.6, ui.launchMat));
    ui.launch = null;
  }
  live = { mode: 0, x: live.x, y: live.y, id: null };
}
cv.addEventListener('pointerup', release);
cv.addEventListener('pointercancel', release);
cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') ui.hover = null; });

addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k === 'p' || k === 'escape') togglePlay();
  else if (k === 'r') restart();
  else if (k === 'd') { document.getElementById('panel').classList.toggle('hide'); syncPanel(); }
  else if (k >= '1' && k <= '3') { ui.launchMat = +k - 1; }
});
addEventListener('resize', () => GS.fit(view, cv));

// ── HUD ──
const hud = document.getElementById('hud');
function updateHud() {
  const n = S.bodies.length, counts = params.mats.map((_, i) => S.bodies.filter(b => b.mat === i).length);
  const full = n >= LEVEL.spawner.maxBodies ? ' style="color:#ff6a7a"' : '';
  hud.innerHTML =
    params.mats.map((m, i) => `<div><span class="sw" style="background:${m.color}"></span>${m.name}: ${counts[i]} loose · <b>${S.collected[i].mass.toFixed(1)}</b> collected (${S.collected[i].count})</div>`).join('') +
    `<div${full}>bodies <b>${n}</b> <span class="dim">(peak ${S.stats.peak}, spawner pauses at ${LEVEL.spawner.maxBodies})</span></div>` +
    `<div style="color:${S.t < S.power.until ? '#ffd25a' : S.t < S.power.ready ? '#7b84ad' : '#8fe0a0'}">double-click: ${S.t < S.power.until ? 'black holes OFF ' + (S.power.until - S.t).toFixed(1) + 's' : S.t < S.power.ready ? 'recharging ' + (S.power.ready - S.t).toFixed(1) + 's' : 'ready'}</div>` +
    `<div class="dim">t ${S.t.toFixed(1)}s · merges ${S.stats.merges} · swallowed ${S.stats.swallowed} · hits ${S.stats.bites} · ${fpsEma.toFixed(0)} fps · sim ${stepMs.toFixed(2)} ms/frame</div>`;
}

// ── debug panel ──
function slider(parent, label, min, max, st, get, set, fmt) {
  fmt = fmt || (v => (+v).toFixed(2));
  const row = document.createElement('div'); row.className = 'row';
  row.innerHTML = `<label>${label}</label><input type="range" min="${min}" max="${max}" step="${st}"><span class="val"></span>`;
  const inp = row.querySelector('input'), val = row.querySelector('.val');
  inp.value = get(); val.textContent = fmt(get());
  inp.oninput = () => { set(+inp.value); val.textContent = fmt(+inp.value); };
  parent.appendChild(row);
}
function section(title) {
  const h = document.createElement('h2'); h.textContent = title;
  const d = document.createElement('div');
  document.getElementById('sliders').append(h, d); return d;
}
function buildPanel() {
  const T = params.touch, sp = LEVEL.spawner;
  let d = section('Touch tool');
  slider(d, 'strength', 0, 8e6, 1e5, () => T.GM, v => T.GM = v, v => (v / 1e6).toFixed(1) + 'M');
  slider(d, 'reach', 80, 500, 10, () => T.R, v => T.R = v, v => v);
  slider(d, 'softening', 10, 100, 2, () => T.eps, v => T.eps = v, v => v);
  slider(d, 'drag (pull)', 0, 8, 0.1, () => T.drag, v => T.drag = v, v => v.toFixed(1));
  slider(d, 'inertia k', 0, 1, 0.05, () => T.k, v => T.k = v);
  slider(d, 'ramp-in', 0.01, 0.5, 0.01, () => T.ramp, v => T.ramp = v, v => v.toFixed(2) + 's');
  slider(d, 'max pointer v', 100, 1000, 50, () => T.vmax, v => T.vmax = v, v => v);
  d = section('Spawner');
  slider(d, 'repel GM', 0, 2e6, 5e4, () => sp.GM, v => sp.GM = v, v => (v / 1e6).toFixed(2) + 'M');
  slider(d, 'interval', 0.2, 4, 0.1, () => sp.interval, v => sp.interval = v, v => v.toFixed(1) + 's');
  slider(d, 'batch', 1, 30, 1, () => sp.batch, v => sp.batch = v, v => v);
  slider(d, 'eject speed', 0, 200, 5, () => sp.eject, v => sp.eject = v, v => v);
  slider(d, 'jitter', 0, 100, 5, () => sp.jitter, v => sp.jitter = v, v => v);
  slider(d, 'max bodies', 50, 800, 50, () => sp.maxBodies, v => sp.maxBodies = v, v => v);
  d = section('Grains (size from merges)');
  const G = params.grain;
  slider(d, 'grain radius', 1, 6, 0.5, () => G.r, v => G.r = v, v => v.toFixed(1));
  slider(d, 'growth per merge', 0.1, 1, 0.05, () => G.grow, v => G.grow = v);
  slider(d, 'max radius', 6, 40, 1, () => G.max, v => G.max = v, v => v);
  slider(d, 'stickiness', 0, 8, 0.5, () => G.stick, v => G.stick = v, v => v.toFixed(1));
  d = section('Black holes');
  const H = params.hole;
  slider(d, 'horizon size', 4, 30, 1, () => H.size, v => H.size = v, v => v);
  slider(d, 'mass per hit', 0.05, 0.9, 0.05, () => H.bite, v => H.bite = v, v => Math.round(v * 100) + '%');
  slider(d, 'ring reach', 1.5, 8, 0.5, () => H.zone, v => H.zone = v, v => '×' + v.toFixed(1));
  slider(d, 'rings', 1, 6, 1, () => H.rings, v => H.rings = v, v => v);
  slider(d, 'safe from merges', 0, 20, 1, () => H.minMerges, v => H.minMerges = v, v => v);
  slider(d, 'time between hits', 0.1, 4, 0.1, () => H.interval, v => H.interval = v, v => v.toFixed(1) + 's');
  LEVEL.wells.forEach(w => slider(d, w.name || 'well', 0, 8e6, 1e5, () => w.GM, v => w.GM = v, v => (v / 1e6).toFixed(1) + 'M'));
  d = section('Double-click power');
  slider(d, 'holes off', 0.2, 4, 0.1, () => params.power.duration, v => params.power.duration = v, v => v.toFixed(1) + 's');
  slider(d, 'cooldown', 0, 10, 0.5, () => params.power.cooldown, v => params.power.cooldown = v, v => v.toFixed(1) + 's');
  d = section('Collectors');
  const C = params.col;
  slider(d, 'pull', 0, 2000, 50, () => C.K, v => C.K = v, v => v);
  slider(d, 'drag', 0, 5, 0.1, () => C.drag, v => C.drag = v, v => v.toFixed(1));
  slider(d, 'reach', 30, 300, 5, () => C.R, v => C.R = v, v => v);
  slider(d, 'core radius', 10, 60, 1, () => C.core, v => C.core = v, v => v);
  d = section('Physics');
  slider(d, 'speed', 0.1, 4, 0.1, () => speed, v => speed = v);
  slider(d, 'wall bounce', 0, 1, 0.05, () => params.wallRest, v => params.wallRest = v);
  slider(d, 'damping', 0, 0.5, 0.01, () => params.damp, v => params.damp = v);
  slider(d, 'mass pull', 0, 20000, 250, () => params.aggK, v => params.aggK = v, v => v);
  slider(d, 'mass pull range', 20, 200, 5, () => params.aggR, v => params.aggR = v, v => v);
  slider(d, 'pair strength', 0, 2000, 50, () => params.pairK, v => params.pairK = v, v => v);
  d = section('Materials (mass applies to new bodies)');
  params.mats.forEach((m, i) => {
    const box = document.createElement('div'); box.className = 'mat';
    box.innerHTML = `<b><span class="sw" style="background:${m.color}"></span>${m.name}</b>`;
    slider(box, 'touch coupling', 0.3, 2, 0.05, () => m.touchCoup, v => m.touchCoup = v);
    slider(box, 'well coupling', 0.5, 1.5, 0.01, () => m.coup, v => m.coup = v);
    slider(box, 'mass', 0.2, 4, 0.1, () => m.mass, v => m.mass = v, v => v.toFixed(1));
    slider(box, 'restitution', 0, 1, 0.05, () => m.rest, v => m.rest = v);
    d.appendChild(box);
  });
}

document.getElementById('bPause').onclick = togglePlay;
document.getElementById('bRestart').onclick = restart;
document.getElementById('bMode').onclick = e => {
  ui.mode = -ui.mode; e.target.textContent = ui.mode > 0 ? 'Touch: Pull' : 'Touch: Push';
  e.target.classList.toggle('push', ui.mode < 0);
};
document.getElementById('bTrails').onchange = e => ui.trails = e.target.checked;
document.getElementById('bCopy').onclick = e => {
  const txt = JSON.stringify({ params, spawner: LEVEL.spawner, speed }, null, 1);
  (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(
    () => e.target.textContent = 'Copied!', () => { console.log(txt); e.target.textContent = 'See console'; });
  setTimeout(() => e.target.textContent = 'Copy settings JSON', 1500);
};
document.getElementById('bPanel').onclick = () => { document.getElementById('panel').classList.toggle('hide'); syncPanel(); };

GS.fit(view, cv);
buildPanel();
if (innerWidth < 900) document.getElementById('panel').classList.add('hide');
syncPanel();
requestAnimationFrame(frame);

window.GSDebug = { get S() { return S; }, get pendingPower() { return pendingPower; }, params, restart };   // console access for tuning
})();
