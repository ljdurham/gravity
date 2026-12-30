'use strict';
// View layer: canvas drawing only. Reads sim state, never writes it. Trails live here, keyed by body id.
(function (root) {
const TAU = Math.PI * 2;
const hexA = (h, a) => { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${n >> 8 & 255},${n & 255},${a})`; };

function glow(ctx, x, y, r, col, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, hexA(col, a)); g.addColorStop(1, hexA(col, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
}

const stars = Array.from({ length: 160 }, (_, i) => {
  let a = i * 7919 + 13; const q = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; };
  return { x: q(), y: q(), s: q() * 1.4 + .3, a: q() * .6 + .2 };
});

function createView() { return { trails: new Map(), floaters: [], scale: 1, ox: 0, oy: 0, cssW: 0, cssH: 0, dpr: 1 }; }

function fit(view, cv) {
  const dpr = window.devicePixelRatio || 1;
  view.dpr = dpr; view.cssW = window.innerWidth; view.cssH = window.innerHeight;
  cv.width = Math.round(view.cssW * dpr); cv.height = Math.round(view.cssH * dpr);
}
function layout(view, world) {           // letterbox the fixed world into the window (minus the debug panel)
  const availW = view.cssW - (view.padR || 0);
  view.scale = Math.min(availW / world.w, view.cssH / world.h);
  view.ox = (availW - world.w * view.scale) / 2;
  view.oy = (view.cssH - world.h * view.scale) / 2;
}
const toWorld = (view, px, py) => [(px - view.ox) / view.scale, (py - view.oy) / view.scale];

function pushTrails(view, S) {
  const live = new Set();
  for (const b of S.bodies) {
    live.add(b.id);
    let t = view.trails.get(b.id); if (!t) { t = []; view.trails.set(b.id, t); }
    t.push(b.x, b.y); if (t.length > 24) t.splice(0, 2);
  }
  if (view.trails.size > live.size + 40) for (const id of view.trails.keys()) if (!live.has(id)) view.trails.delete(id);
}

function draw(ctx, cv, view, S, ui) {
  const { w: W, h: H } = S.level.world, P = S.params, dpr = view.dpr;
  layout(view, S.level.world);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#020309'; ctx.fillRect(0, 0, view.cssW, view.cssH);
  ctx.save();
  ctx.translate(view.ox, view.oy); ctx.scale(view.scale, view.scale);
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  ctx.fillStyle = '#05060d'; ctx.fillRect(0, 0, W, H);
  for (const s of stars) { ctx.fillStyle = `rgba(190,200,255,${s.a})`; ctx.fillRect(s.x * W, s.y * H, s.s, s.s); }

  // collectors: core, reach, glow on collect, running total underneath
  for (const c of S.level.collectors) {
    const col = P.mats[c.mat].color, st = S.collected[c.mat], fl = st.flash / 20;
    ctx.strokeStyle = hexA(col, .12); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(c.x, c.y, P.col.R, 0, 7); ctx.stroke();
    ctx.globalCompositeOperation = 'lighter'; glow(ctx, c.x, c.y, P.col.core * 1.8 + 14 * fl, col, .2 + .5 * fl); ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = hexA(col, .6 + .4 * fl); ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.arc(c.x, c.y, P.col.core, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    ctx.textAlign = 'center'; ctx.fillStyle = col; ctx.font = 'bold 22px system-ui';
    ctx.fillText(st.mass.toFixed(1), c.x, c.y + P.col.core + 26);
    ctx.fillStyle = hexA(col, .6); ctx.font = '13px system-ui';
    ctx.fillText(st.count + ' collected', c.x, c.y + P.col.core + 44);
  }
  for (const f of view.floaters) {          // floating "+mass" at collection
    const age = (S.t - f.t); if (age > 1) continue;
    ctx.fillStyle = hexA(P.mats[f.mat].color, 1 - age); ctx.font = 'bold 16px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('+' + f.m.toFixed(1), f.x, f.y - P.col.core - 6 - 30 * age);
  }
  ctx.textAlign = 'start';

  // spawner: repelling well, glows before each emission
  const sp = S.level.spawner, untilEmit = S.spawn.next - S.t;
  const warn = Math.max(0, 1 - untilEmit / sp.warn);
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, sp.x, sp.y, 46, '#ff5a6a', .35 + (untilEmit < sp.warn ? .5 * warn : 0));
  ctx.fillStyle = hexA('#ff8a96', .9); ctx.beginPath(); ctx.arc(sp.x, sp.y, 5 + 3 * warn, 0, 7); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = 'rgba(255,90,106,.12)'; ctx.lineWidth = 1;
  for (let k = 1; k <= 4; k++) { ctx.beginPath(); ctx.arc(sp.x, sp.y, k * 55, 0, 7); ctx.stroke(); }

  // black holes (attracting wells): spinning disc, dark horizon. Faded while switched off.
  // Repelling wells keep a plain red orb.
  const offLeft = Math.max(0, S.power.until - S.t), off = offLeft > 0, fade = off ? .25 : 1;
  for (const w of S.wells) {
    const col = w.rep ? '#ff5a6a' : '#7fb0ff', size = w.rep ? 9 + 7 * Math.sqrt(w.GM / 1e6) : GS.horizonOf(P, w);
    ctx.strokeStyle = hexA(col, .10); ctx.lineWidth = 1;
    for (let k = 1; k <= 5; k++) { ctx.beginPath(); ctx.arc(w.x, w.y, k * 55, 0, 7); ctx.stroke(); }
    ctx.globalAlpha = fade;
    ctx.globalCompositeOperation = 'lighter';
    if (w.rep) glow(ctx, w.x, w.y, size * 3.2, col, .45);
    else {
      glow(ctx, w.x, w.y, size * P.hole.zone, '#ff8a3c', .16);
      for (let i = 1; i <= P.hole.rings; i++) {        // proximity rings: brighter = bigger bite
        ctx.strokeStyle = hexA('#ff8a3c', .5 * (P.hole.rings + 1 - i) / P.hole.rings); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(w.x, w.y, GS.ringOf(P, w, i), 0, 7); ctx.stroke();
      }
      for (let k = 0; k < 3; k++) {                    // disc streaks
        const rr = size * (1.25 + .35 * k), a0 = S.t * (3 - .8 * k) + k * 2.1;
        ctx.strokeStyle = hexA('#ffb060', .7 - .18 * k); ctx.lineWidth = 3 - .7 * k;
        ctx.beginPath(); ctx.arc(w.x, w.y, rr, a0, a0 + 4.2); ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = w.rep ? col : '#000'; ctx.beginPath(); ctx.arc(w.x, w.y, size, 0, 7); ctx.fill();
    if (!w.rep) {
      ctx.strokeStyle = '#ffd9a0'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (off) { ctx.strokeStyle = '#ffd25a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(w.x, w.y, size + 8, -Math.PI / 2, -Math.PI / 2 + TAU * offLeft / P.power.duration); ctx.stroke(); }
    if (w.name) { ctx.fillStyle = hexA(col, .6); ctx.font = '12px system-ui'; ctx.textAlign = 'center';
      ctx.fillText((w.GM / 1e6).toFixed(1) + 'M', w.x, w.y + size * 2.2 + 16); ctx.textAlign = 'start'; }
  }

  // touch reach ring (hover for mouse, active while held)
  const T = S.touch;
  const tx = T.active ? T.x : ui.hover && ui.hover[0], ty = T.active ? T.y : ui.hover && ui.hover[1];
  if (tx != null && ui.hover) {
    const push = T.active ? T.mode < 0 : ui.mode < 0, col = push ? '#ff5a6a' : '#6ea8ff';
    ctx.strokeStyle = hexA(col, T.active ? .55 : .2); ctx.lineWidth = 1.5; ctx.setLineDash(T.active ? [] : [6, 6]);
    ctx.beginPath(); ctx.arc(tx, ty, P.touch.R, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    if (T.active) { glow(ctx, tx, ty, 60 * T.ramp + 10, col, .35); }
  }

  // bodies + trails
  ctx.globalCompositeOperation = 'lighter';
  for (const b of S.bodies) {
    const col = P.mats[b.mat].color, tr = view.trails.get(b.id);
    if (ui.trails && tr && tr.length > 3) {
      ctx.strokeStyle = hexA(col, .35); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(tr[0], tr[1]);
      for (let i = 2; i < tr.length; i += 2) ctx.lineTo(tr[i], tr[i + 1]);
      ctx.stroke();
    }
    if (b.r > 4 || b.merged) glow(ctx, b.x, b.y, b.r * 3, col, .35 + (b.merged ? .4 * b.merged / 12 : 0));
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
    if (b.bitten) { ctx.strokeStyle = hexA('#ffbe78', b.bitten * GS.DT / P.hole.interval * b.taken / P.hole.bite); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 1.5, 0, 7); ctx.stroke(); }
  }
  ctx.globalCompositeOperation = 'source-over';

  // mass readout on clumps with room for it (at least 8 px text on screen); ticks down as a black hole bites
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#05060d';
  for (const b of S.bodies) {
    const label = String(Math.round(b.m));
    const size = Math.min(b.r * 1.2, b.r * 2.8 / label.length);     // fits inside the body
    if (size * view.scale < 8) continue;
    ctx.font = `bold ${size}px system-ui`;
    ctx.fillText(label, b.x, b.y);
  }
  ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';

  // walls
  ctx.lineCap = 'round';
  for (const s of S.level.walls) {
    ctx.strokeStyle = '#8f9ac8'; ctx.lineWidth = s.thick;
    ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
  }
  ctx.lineCap = 'butt';

  // debug launch line
  if (ui.launch) {
    const l = ui.launch, col = P.mats[ui.launchMat].color;
    ctx.strokeStyle = '#ffffff88'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(l.sx, l.sy); ctx.lineTo(l.cx, l.cy); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(l.sx, l.sy, 5, 0, 7); ctx.fill();
  }
  // world border
  ctx.strokeStyle = '#2b3262'; ctx.lineWidth = 3; ctx.strokeRect(0, 0, W, H);
  ctx.restore();
}

root.GS = Object.assign(root.GS || {}, { createView, fit, toWorld, pushTrails, draw });
})(typeof globalThis !== 'undefined' ? globalThis : this);
