/* The bloom: a neuron with one petal per article. Drawing only, no page code, so it can be tested on its own.
   Every petal is a ribbon of fibres that opens, folds over itself and closes on three tips.
   At rest it is faint and almost still, so the words around it lead. A petal comes forward when a reader points at it. */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2, SWIRL = 0.62, STEPS = 26, REST = 0.5; /* REST: how strong a petal is when nobody points at it, 0 to 1 */
  const smooth = (t, a, b) => { const q = Math.min(1, Math.max(0, (t - a) / (b - a))); return q * q * (3 - 2 * q); };
  const S = Array.from({ length: STEPS }, (_, i) => i / (STEPS - 1));

  /* n petals share the circle evenly: the first half climbs down the left side, the rest the right */
  function spread(n) {
    const left = Math.floor(n / 2), right = n - left, out = [];
    for (let i = 0; i < left; i++) out.push(270 - (i + 0.5) * 180 / left);
    for (let i = 0; i < right; i++) out.push(-90 + (i + 0.5) * 180 / right);
    return out;
  }

  /* tips: angle in degrees where each petal ends */
  function create(tips) {
    const n = tips.length;
    return {
      width: 0.225 * Math.min(1.35, Math.pow(8 / n, 0.85)), gap: 0.10 * Math.min(1.1, 8 / n), per: Math.round(Math.max(9, Math.min(17, 112 / n))),
      time: 0, grown: 0, pointer: null,
      petals: tips.map((deg, i) => ({ base: deg * Math.PI / 180 - SWIRL, i, glow: 0, dim: 0, lean: 0, tip: { x: 0, y: 0 } })),
      active: null, linked: new Set(), threads: [],
    };
  }

  /* active: petal index or null; linked: indexes to light with it; fromCore: a concept is lit, not an article */
  function select(b, active, linked, fromCore) {
    b.active = active; b.linked = new Set(linked);
    const key = active + ':' + [...b.linked].join();
    if (key === b.key) return;
    b.key = key;
    b.threads.forEach(t => { t.leaving = true; });
    [...b.linked].forEach(j => b.threads.push({ from: fromCore ? null : active, to: j, on: 0, leaving: false, at: j * 0.17 }));
  }

  function step(b, dt, still) {
    const k = still ? 1 : 1 - Math.exp(-dt * 6);
    b.time += still ? 0 : dt;
    b.grown = still ? 1 : Math.min(1, b.grown + dt / 1.5);
    const any = b.active !== null || b.linked.size > 0;
    b.petals.forEach(p => {
      const lit = p.i === b.active ? 1 : b.linked.has(p.i) ? 0.55 : 0;
      p.glow += (lit - p.glow) * k;
      p.dim += ((any && !lit ? 1 : 0) - p.dim) * k;
      let want = 0;
      if (b.pointer && !still) {
        const end = p.base + SWIRL * 0.6, d = Math.atan2(Math.sin(b.pointer.angle - end), Math.cos(b.pointer.angle - end));
        want = Math.max(-1, Math.min(1, d / 0.5)) * Math.exp(-(d * d) / 0.5) * 0.09 * b.pointer.near;
      }
      p.lean += (want - p.lean) * k * 0.6;
    });
    b.threads.forEach(t => { t.on += ((t.leaving ? 0 : 1) - t.on) * k; });
    b.threads = b.threads.filter(t => !(t.leaving && t.on < 0.02));
  }

  function curve(ctx, pts) {
    ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length - 2; i += 2) ctx.quadraticCurveTo(pts[i], pts[i + 1], (pts[i] + pts[i + 2]) / 2, (pts[i + 1] + pts[i + 3]) / 2);
    ctx.lineTo(pts[pts.length - 2], pts[pts.length - 1]); ctx.stroke();
  }

  /* points of one fibre; u runs from -1 to 1 across the petal, g is its tip */
  function fibre(b, p, cx, cy, R, u, g) {
    const ease = 1 - Math.pow(1 - Math.min(1, Math.max(0, b.grown * 1.5 - p.i * 0.48 / b.petals.length)), 3);
    const L = R * (0.35 + 0.65 * ease) * (1 + 0.045 * p.glow);
    const breath = Math.sin(b.time * 0.4 + p.i * 0.9), wide = b.width * (0.25 + 0.75 * ease) * (1 + 0.035 * breath + 0.24 * p.glow - 0.12 * p.dim);
    const twist = 1.65 + 0.09 * Math.sin(b.time * 0.26 + p.i * 1.3), sway = 0.009 * Math.sin(b.time * 0.32 + p.i * 0.78) + p.lean;
    const out = new Array(STEPS * 2), tg = (g - 1) * b.gap, tl = 1 - 0.10 * Math.abs(g - 1);
    for (let j = 0; j < STEPS; j++) {
      const s = S[j], q = smooth(s, 0.42, 1);
      const lat = L * ((1 - q) * wide * Math.sin(Math.PI * Math.pow(s, 0.82)) * Math.sin(Math.PI / 2 * u + twist * (s - 0.15)) + q * tg);
      const rad = L * (0.04 + 0.96 * s * (1 - q + q * tl)), a = p.base + SWIRL * Math.pow(s, 1.5) + sway * s;
      out[j * 2] = cx + rad * Math.cos(a) - lat * Math.sin(a); out[j * 2 + 1] = cy + rad * Math.sin(a) + lat * Math.cos(a);
    }
    return out;
  }

  /* c: {st:[4 colours], dot, core, accent}; anchors: where each label's line should end, or null */
  function draw(ctx, b, W, H, cx, cy, R, c, anchors) {
    ctx.clearRect(0, 0, W, H); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.03);
    [0, 0.35, 0.7, 1].forEach((o, i) => g.addColorStop(o, c.st[i]));
    const scale = Math.min(1, R / 260), dots = [];
    b.petals.slice().sort((p, q) => p.glow - q.glow).forEach(p => {
      const shade = (REST + (1 - REST) * p.glow) * (1 - 0.55 * p.dim);
      ctx.strokeStyle = g;
      for (let i = 0; i < b.per * 3; i++) {
        const u = -1 + 2 * i / (b.per * 3 - 1), k = Math.abs(u), t = Math.floor(i / b.per);
        const pts = fibre(b, p, cx, cy, R, u, t);
        ctx.globalAlpha = Math.min(1, (0.36 + 0.58 * Math.pow(k, 1.3) + 0.22 * p.glow) * shade);
        ctx.lineWidth = (0.55 + 0.6 * k + 0.35 * p.glow) * (0.75 + 0.25 * scale);
        curve(ctx, pts);
        if (i % b.per === b.per >> 1) {
          const x = pts[STEPS * 2 - 2], y = pts[STEPS * 2 - 1];
          if (t === 1) p.tip = { x, y };
          dots.push([x, y, t === 1 ? 0 : 2.6 * scale, shade]);
          /* a signal running from the core to the tip, only in petals that are pointed at */
          const phase = (b.time / 6.5 + p.i * 0.37 + t * 0.21) % 1;
          if (p.glow > 0.3 && phase < 0.72) {
            const j = Math.floor(phase / 0.72 * (STEPS - 7)), a = Math.sin(phase / 0.72 * Math.PI) * shade;
            ctx.save(); ctx.strokeStyle = c.accent;
            for (let n = 0; n < 5; n++) { ctx.globalAlpha = a * (n + 1) / 5; ctx.lineWidth = (0.8 + n * 0.35) * scale; curve(ctx, pts.slice((j + n) * 2, (j + n + 2) * 2)); }
            ctx.restore();
          }
        }
      }
    });
    dots.forEach(([x, y, r, a]) => { if (r) { ctx.globalAlpha = a; ctx.fillStyle = c.dot; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); } });

    /* threads between related articles, passing near the core */
    b.threads.forEach(t => {
      const z = b.petals[t.to].tip, a = t.from === null ? { x: cx, y: cy } : b.petals[t.from].tip;
      const pull = t.from === null ? 0.5 : 0.30, B = u => {
        const c1 = { x: cx + (a.x - cx) * pull, y: cy + (a.y - cy) * pull }, c2 = { x: cx + (z.x - cx) * (t.from === null ? 0.7 : pull), y: cy + (z.y - cy) * (t.from === null ? 0.7 : pull) }, v = 1 - u;
        return { x: v * v * v * a.x + 3 * v * v * u * c1.x + 3 * v * u * u * c2.x + u * u * u * z.x, y: v * v * v * a.y + 3 * v * v * u * c1.y + 3 * v * u * u * c2.y + u * u * u * z.y };
      };
      ctx.strokeStyle = c.accent;
      for (let n = -2; n <= 2; n++) {
        const pts = [];
        for (let j = 0; j <= 30; j++) { const u = j / 30 * t.on, q = B(u), w = Math.sin(Math.PI * u) * n * 3.2 * scale, r = B(Math.min(1, u + 0.02)), l = Math.hypot(r.x - q.x, r.y - q.y) || 1; pts.push(q.x - (r.y - q.y) / l * w, q.y + (r.x - q.x) / l * w); }
        ctx.globalAlpha = (n ? 0.45 : 0.95) * t.on; ctx.lineWidth = n ? 0.8 : 1.5; curve(ctx, pts);
      }
      if (t.on > 0.9) { const q = B((b.time / 2.6 + t.at) % 1); ctx.globalAlpha = 1; ctx.fillStyle = c.accent; ctx.beginPath(); ctx.arc(q.x, q.y, 3.4 * scale, 0, TAU); ctx.fill(); }
    });

    /* tips and the soft lines to the labels */
    b.petals.forEach((p, i) => {
      const a = anchors && anchors[i], shade = (REST + (1 - REST) * p.glow) * (1 - 0.5 * p.dim);
      if (a && b.grown > 0.85) {
        const m = (p.tip.x + a.x) / 2;
        ctx.strokeStyle = c.accent; ctx.lineWidth = 1 + 0.7 * p.glow; ctx.globalAlpha = (0.45 + 0.5 * p.glow) * shade * smooth(b.grown, 0.85, 1);
        ctx.beginPath(); ctx.moveTo(p.tip.x, p.tip.y); ctx.bezierCurveTo(m, p.tip.y, m, a.y, a.x, a.y); ctx.stroke();
      }
      ctx.globalAlpha = shade; ctx.fillStyle = c.accent; ctx.beginPath(); ctx.arc(p.tip.x, p.tip.y, (4 + 2.4 * p.glow) * scale, 0, TAU); ctx.fill();
      ctx.globalAlpha = 0.45 * p.glow; ctx.strokeStyle = c.accent; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(p.tip.x, p.tip.y, (8 + 5 * p.glow + (p.glow > 0.8 ? 1.6 * Math.sin(b.time * 3) : 0)) * scale, 0, TAU); ctx.stroke();
    });
    ctx.globalAlpha = 1; ctx.fillStyle = c.core; ctx.beginPath(); ctx.arc(cx, cy, R * 0.046, 0, TAU); ctx.fill();
  }

  /* which petal is under a point, or null */
  function hit(b, x, y, cx, cy, R) {
    const r = Math.hypot(x - cx, y - cy) / R; if (r > 1.08 || r < 0.09) return null;
    const a = Math.atan2(y - cy, x - cx) - SWIRL * Math.pow(Math.min(1, r), 1.5);
    let best = 0, d = 9; b.petals.forEach(p => { const e = Math.abs(Math.atan2(Math.sin(a - p.base), Math.cos(a - p.base))); if (e < d) { d = e; best = p.i; } });
    return best;
  }
  const api = { create, spread, select, step, draw, hit };
  if (typeof module !== 'undefined') module.exports = api; else root.Bloom = api;
}(typeof window === 'undefined' ? globalThis : window));
