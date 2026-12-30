/* The moving drawing on each article card. Every one shows what its article is about.

   How it works
     Each function in "drawings" sets up one drawing and returns a function that paints one frame.
     A frame gets { ctx, W, t, dt, live, c }:
       ctx   the canvas, H (116) units high and W wide
       t     the drawing's own clock in seconds. It runs slowly at rest and faster when a reader points at the card
       dt    the time since the last frame
       live  how awake the card is, from 0 (at rest) to 1 (pointed at)
       c     the page's colors: st (four line colors), dot, accent, soft

   To add one, write a function here and use its name as "icon" in content/articles.json,
   with a still version in assets/icons. Without this file the cards show those still versions. */
(function (root) {
  'use strict';
  const H = 116, TAU = Math.PI * 2, REST_SPEED = 0.5, LIVE_SPEED = 1.35;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
  const ease = t => { const q = clamp(t, 0, 1); return q * q * (3 - 2 * q); };
  const range = n => Array.from({ length: n }, (_, i) => i);

  /* The same seed always gives the same layout */
  function random(seed) {
    return () => {
      seed = seed + 0x6D2B79F5 | 0;
      let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* ---------- pens ---------- */

  /* A soft line through points [x, y] */
  function line(ctx, points, width, alpha) {
    ctx.globalAlpha = clamp(alpha, 0, 1); ctx.lineWidth = width;
    ctx.beginPath(); ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length - 1; i++) {
      const [x, y] = points[i], [nx, ny] = points[i + 1];
      ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    }
    ctx.lineTo(...points[points.length - 1]); ctx.stroke();
  }
  function dot(ctx, x, y, r, color, alpha) {
    ctx.globalAlpha = clamp(alpha, 0, 1); ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, TAU); ctx.fill();
  }
  function ring(ctx, x, y, r, width, alpha) {
    ctx.globalAlpha = clamp(alpha, 0, 1); ctx.lineWidth = width;
    ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, TAU); ctx.stroke();
  }
  /* A dot with a ring around it, like the tips of the bloom */
  function tip(ctx, x, y, c, alpha, size = 1) {
    dot(ctx, x, y, 3.2 * size, c.accent, alpha);
    ctx.strokeStyle = c.accent; ring(ctx, x, y, 6.4 * size, 0.9, 0.45 * alpha);
  }
  /* A bundle of fibres from a to b that opens in the middle */
  function bundle(ctx, a, b, open, count, alpha, twist = 0) {
    for (let i = 0; i < count; i++) {
      const u = count > 1 ? -1 + 2 * i / (count - 1) : 0;
      line(ctx, range(9).map(j => {
        const s = j / 8, q = ease(s);
        return [mix(a[0], b[0], s), mix(a[1], b[1], q) + open * Math.sin(Math.PI * s) * Math.sin(Math.PI / 2 * u + twist * (s - 0.5))];
      }), 0.6 + 0.4 * Math.abs(u), alpha * (0.45 + 0.55 * Math.abs(u)));
    }
  }

  /* ---------- drawings ---------- */

  const drawings = {
    /* ReLU, Sigmoid and Tanh turn into one another while a signal runs along the curve */
    activation() {
      const shapes = [
        ['ReLU', v => Math.max(0, v) / 5],
        ['Sigmoid', v => 1 / (1 + Math.exp(-v * 1.3))],
        ['Tanh', v => Math.tanh(v)],
      ];
      return ({ ctx, W, t, live, c }) => {
        const cycle = t / 3.4, i = Math.floor(cycle) % 3, m = ease((cycle % 1 - 0.64) / 0.36);
        const from = shapes[i], to = shapes[(i + 1) % 3];
        const base = H * 0.55, y = s => base - mix(from[1](s * 10 - 5), to[1](s * 10 - 5), m) * H * 0.35;
        const x = s => 12 + s * (W - 24);
        ctx.setLineDash([1, 5]); line(ctx, [[12, base], [W - 12, base]], 1, 0.4); line(ctx, [[W / 2, 14], [W / 2, H - 10]], 1, 0.4); ctx.setLineDash([]);
        for (let k = 0; k < 11; k++) {
          const u = -1 + k / 5;
          line(ctx, range(33).map(j => {
            const s = j / 32;
            return [x(s), y(s) + (9 + 3 * live) * Math.sin(Math.PI * s) * Math.sin(Math.PI / 2 * u + 2.2 * (s - 0.5) + 0.5 * Math.sin(t * 0.8))];
          }), 0.6 + 0.4 * Math.abs(u), 0.28 + 0.4 * Math.abs(u));
        }
        line(ctx, range(41).map(j => [x(j / 40), y(j / 40)]), 1.7 + 0.5 * live, 0.95);
        const s = t * 0.22 % 1, fade = Math.min(1, Math.sin(Math.PI * s) * 4);
        for (let n = 9; n > 0; n--) { const q = s - n * 0.011; if (q > 0) dot(ctx, x(q), y(q), 2.6 - n * 0.2, c.accent, fade * (1 - n / 10) * 0.5); }
        tip(ctx, x(s), y(s), c, fade);
        ctx.globalAlpha = 0.9 * Math.abs(1 - 2 * m); ctx.fillStyle = c.soft; ctx.font = '10px "IBM Plex Mono", monospace';
        ctx.fillText((m < 0.5 ? from : to)[0], 12, 18);
      };
    },

    /* Points roll down a loss surface with momentum. The gradient is the real one of the surface drawn */
    optimization() {
      const next = random(27), wells = [[1.45, 1.3, 0.45, 0.9], [0.95, -1.5, -0.55, 1]], XR = 3.1, YR = 1.85;
      const loss = (x, y) => wells.reduce((v, [a, cx, cy, s]) => v - a * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / s), 0.1 * (x * x + y * y));
      const slope = (x, y) => wells.reduce((g, [a, cx, cy, s]) => {
        const e = 2 * a * Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / s) / s;
        return [g[0] + e * (x - cx), g[1] + e * (y - cy)];
      }, [0.2 * x, 0.2 * y]);
      const start = () => { const a = next() * TAU; return { x: Math.cos(a) * XR * 0.88, y: Math.sin(a) * YR * 0.86, vx: 0, vy: 0, age: 0, path: [] }; };
      const points = range(4).map(i => ({ ...start(), wait: i * 1.1 }));
      /* The surface as rings of equal loss, traced once cell by cell */
      const rings = [-1.2, -0.95, -0.7, -0.45, -0.2, 0.05, 0.3, 0.55, 0.8].map(level => {
        const cuts = [], n = 46, m = 30, X = i => -XR + 2 * XR * i / n, Y = j => -YR + 2 * YR * j / m;
        for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
          const at = [[X(i), Y(j)], [X(i + 1), Y(j)], [X(i + 1), Y(j + 1)], [X(i), Y(j + 1)]], v = at.map(p => loss(...p) - level), hit = [];
          for (let k = 0; k < 4; k++) { const l = (k + 1) % 4; if (v[k] * v[l] < 0) { const q = v[k] / (v[k] - v[l]); hit.push([mix(at[k][0], at[l][0], q), mix(at[k][1], at[l][1], q)]); } }
          if (hit.length === 2) cuts.push(hit);
        }
        /* join the short pieces end to end, so that each ring is one smooth line */
        const near = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1e-9, whole = [];
        while (cuts.length) {
          const path = cuts.pop();
          for (let found = true; found;) {
            found = false;
            for (let i = cuts.length - 1; i >= 0; i--) {
              const [a, b] = cuts[i], end = path[path.length - 1];
              if (near(a, end)) path.push(b); else if (near(b, end)) path.push(a);
              else if (near(a, path[0])) path.unshift(b); else if (near(b, path[0])) path.unshift(a);
              else continue;
              cuts.splice(i, 1); found = true;
            }
          }
          whole.push(path);
        }
        return whole;
      });
      return ({ ctx, W, t, dt, live, c }) => {
        const k = Math.min(W / (2 * XR), H / (2 * YR)), X = x => W / 2 + x * k, Y = y => H / 2 - y * k;
        rings.forEach((paths, i) => {
          /* a slow ripple runs from the outer rings into the basins */
          const lit = Math.max(0, Math.cos((t * 0.35 + i / rings.length) * TAU)) ** 6;
          ctx.globalAlpha = 0.42 + 0.4 * lit; ctx.lineWidth = 0.8 + 0.5 * lit; ctx.beginPath();
          paths.forEach(path => path.forEach(([x, y], n) => { n ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)); })); ctx.stroke();
        });
        points.forEach((p, i) => {
          if ((p.wait -= dt) > 0) return;
          const g = slope(p.x, p.y), step = dt * 60;
          p.vx = p.vx * 0.9 ** step - g[0] * 0.0075 * step; p.vy = p.vy * 0.9 ** step - g[1] * 0.0075 * step;
          p.x += p.vx * step; p.y += p.vy * step; p.age += dt;
          p.path.push([X(p.x), Y(p.y)]); if (p.path.length > 90) p.path.shift();
          const settled = Math.hypot(p.vx, p.vy) < 0.002 && p.age > 1; p.rest = settled ? (p.rest || 0) + dt : 0;
          const fade = Math.min(1, p.age * 2) * (1 - ease(p.rest / 0.9));
          ctx.strokeStyle = c.accent;
          for (let q = 6; q < p.path.length; q += 6) line(ctx, p.path.slice(q - 6, q + 1), 1.3 + 0.4 * live, fade * (q / p.path.length) ** 1.5 * 0.8);
          tip(ctx, X(p.x), Y(p.y), c, fade, 0.85);
          ctx.strokeStyle = c.pen;
          if (p.rest > 0.9) points[i] = { ...start(), wait: 0.3 };
        });
      };
    },

    /* A network trains with dropout: on every beat some units switch off and the rest settle into a new shape */
    regularization() {
      const next = random(42), N = 15, units = range(N).map(() => ({ x: next(), y: next(), vx: 0, vy: 0, on: 1, want: 1 })), links = [];
      units.forEach((_, a) => { for (let b = a + 1; b < N; b++) if (next() < 0.17) links.push([a, b]); });
      units.forEach((_, i) => { if (!links.some(l => l.includes(i))) links.push([i, (i + 1) % N]); });
      const drop = rate => units.forEach(u => { u.want = next() < rate ? 0 : 1; });
      function settle(dt) {
        units.forEach((p, i) => {
          p.vx += (0.5 - p.x) * 1.5 * dt; p.vy += (0.5 - p.y) * 1.5 * dt;
          for (let j = i + 1; j < N; j++) {
            const q = units[j], dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) + 0.01, f = 0.00042 / (d * d) * dt * 60;
            p.vx += dx / d * f; p.vy += dy / d * f; q.vx -= dx / d * f; q.vy -= dy / d * f;
          }
        });
        /* only units that are on hold on to each other */
        links.forEach(([a, b]) => {
          const A = units[a], B = units[b], dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) + 0.0001, f = (d - 0.26) * 2.4 * Math.min(A.on, B.on) * dt;
          A.vx += dx / d * f; A.vy += dy / d * f; B.vx -= dx / d * f; B.vy -= dy / d * f;
        });
        units.forEach(u => {
          const damp = 0.86 ** (dt * 60); u.vx *= damp; u.vy *= damp;
          u.x = clamp(u.x + u.vx * dt * 6, 0.04, 0.96); u.y = clamp(u.y + u.vy * dt * 6, 0.07, 0.93);
          u.on += (u.want - u.on) * Math.min(1, dt * 5);
        });
      }
      drop(0.28); range(260).forEach(() => settle(1 / 60));
      let beat = 0;
      return ({ ctx, W, dt, live, c }) => {
        if ((beat += dt) > 1.7) { beat = 0; drop(0.22 + 0.2 * next()); }
        settle(Math.min(dt, 0.04));
        const wide = Math.min(W - 12, 210), X = u => (W - wide) / 2 + u.x * wide, Y = u => 4 + u.y * (H - 8);
        links.forEach(([a, b]) => {
          const A = units[a], B = units[b], on = Math.min(A.on, B.on), bend = 7 * Math.sin(a * 2 + b);
          for (const side of [-1, 1]) line(ctx, [[X(A), Y(A)], [(X(A) + X(B)) / 2 + bend, (Y(A) + Y(B)) / 2 + side * 2.6 * on + bend], [X(B), Y(B)]], 0.6 + 0.5 * on, 0.14 + 0.62 * on);
        });
        units.forEach(u => {
          dot(ctx, X(u), Y(u), 1.4 + (2 + 0.6 * live) * u.on, c.accent, 0.95 * u.on);
          ring(ctx, X(u), Y(u), 3.6, 1, 0.75 * (1 - u.on));
        });
      };
    },

    /* The gradient runs back from the output and stops where the frozen backbone begins */
    transfer() {
      const BLOCKS = 6, FROZEN = 4;
      return ({ ctx, W, t, live, c }) => {
        const wide = Math.min(W - 26, 240), left = (W - wide) / 2, gap = wide / (BLOCKS - 1), X = i => left + gap * i, y = H / 2;
        const edge = (X(FROZEN - 1) + X(FROZEN)) / 2, cycle = t * 0.42 % 1, run = ease(cycle / 0.62), spread = ease((cycle - 0.55) / 0.35);
        const px = mix(X(BLOCKS - 1) + 8, edge, run);
        for (let i = 0; i < BLOCKS - 1; i++) bundle(ctx, [X(i) + 7, y], [X(i + 1) - 7, y], 5 + (i >= FROZEN - 1 ? 2 * Math.sin(t * 2 + i) : 0), 5, 0.6);
        range(BLOCKS).forEach(i => {
          const frozen = i < FROZEN, tall = (frozen ? 74 - i * 9 : 50) / 2, near = frozen ? 0 : Math.max(0, 1 - Math.abs(X(i) - px) / gap) * (1 - spread);
          ctx.strokeStyle = frozen ? c.pen : c.accent;
          range(5).forEach(k => {
            const u = -1 + k / 2, sway = frozen ? 0 : 1.4 * Math.sin(t * 2.2 + k + i) * (0.5 + near);
            line(ctx, [[X(i), y - tall], [X(i) + u * 9 + sway, y - tall * 0.45], [X(i) + u * 9 + sway, y + tall * 0.45], [X(i), y + tall]], 0.9 + 0.35 * near, (frozen ? 0.55 : 0.62) + 0.35 * near);
          });
        });
        ctx.strokeStyle = c.soft; ctx.setLineDash([1, 5]); line(ctx, [[edge, 8], [edge, H - 8]], 1.1, 0.75); ctx.setLineDash([]);
        const fade = Math.min(1, cycle * 12) * (1 - spread);
        for (let n = 1; n < 8; n++) dot(ctx, Math.min(px + n * 2.6 * (1 - run * 0.6), X(BLOCKS - 1) + 10), y, 2.4 - n * 0.25, c.accent, fade * (1 - n / 8) * 0.6);
        tip(ctx, px, y, c, fade);
        ctx.strokeStyle = c.accent; ring(ctx, edge, y, 4 + 13 * spread, 1, 0.6 * (1 - spread) * (spread > 0));
        ctx.strokeStyle = c.pen;
      };
    },

    /* One picture becomes many: turned, flipped, resized and cropped copies drift away from it */
    augmentation() {
      const next = random(63), K = 10;
      const copies = range(K).map(i => ({ phase: (i * 0.618) % 1, angle: i / K * TAU + 0.25 * next(), spin: (next() * 2 - 1) * 1.1, size: 0.6 + 0.55 * next(), flip: next() < 0.5 ? -1 : 1, far: 0.8 + 0.25 * next() }));
      /* a small framed leaf, so that a flip or a turn can be seen */
      function picture(ctx, c, s, alpha) {
        ctx.beginPath(); ctx.roundRect(-s, -s * 0.8, s * 2, s * 1.6, s * 0.28);
        ctx.globalAlpha = alpha; ctx.globalCompositeOperation = 'destination-out'; ctx.fill(); ctx.globalCompositeOperation = 'source-over'; /* hide what lies under it */
        ctx.lineWidth = 1.1; ctx.stroke();
        for (let k = -2; k <= 2; k++) line(ctx, [[-s * 0.6, s * 0.5], [-s * 0.35 + k * s * 0.13, -s * 0.12 + k * s * 0.13], [s * 0.18 + k * s * 0.13, -s * 0.2 + k * s * 0.13], [s * 0.55, -s * 0.45]], 0.8, alpha * 0.9);
        dot(ctx, s * 0.55, -s * 0.45, s * 0.11, c.accent, alpha);
      }
      return ({ ctx, W, t, live, c }) => {
        const RX = Math.min(W / 2 - 12, 118), RY = H / 2 - 9;
        copies.forEach(v => {
          const u = (t * 0.13 + v.phase) % 1, out = 1 - (1 - u) ** 1.6, a = Math.min(1, u * 6) * (1 - u) ** 0.8;
          ctx.save();
          ctx.translate(W / 2 + Math.cos(v.angle) * RX * v.far * out, H / 2 + Math.sin(v.angle) * RY * v.far * out);
          ctx.rotate(v.spin * u * 1.6); ctx.scale(v.size * mix(1, v.flip, ease(u * 2.5)), v.size);
          picture(ctx, c, 13, a * (0.62 + 0.3 * live)); ctx.restore();
        });
        ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(1 + 0.03 * Math.sin(t * 2), 1 + 0.03 * Math.sin(t * 2));
        picture(ctx, c, 18, 1); ctx.restore();
      };
    },

    /* An image passes through the layers: each is smaller than the last, until one answer is left */
    alexnet() {
      const LAYERS = 8;
      return ({ ctx, W, t, live, c }) => {
        const wide = Math.min(W - 34, 230), left = (W - wide) / 2, X = i => left + wide * i / LAYERS, tall = i => 47 * (1 - i / (LAYERS + 0.6)) ** 1.15;
        const front = (t * 0.3 % 1) * (LAYERS + 2.4) - 1;
        for (const side of [-1, -0.5, 0, 0.5, 1]) line(ctx, range(LAYERS + 1).map(i => [X(i), H / 2 + side * tall(i)]), 0.7, 0.34);
        range(LAYERS).forEach(i => {
          const near = Math.exp(-((i - front) ** 2) * 1.3), r = tall(i) * (1 + 0.05 * near);
          range(3).forEach(k => {
            const q = 1 - k * 0.27;
            ctx.strokeStyle = near > 0.5 && k === 0 ? c.accent : c.pen;
            ctx.globalAlpha = 0.55 - k * 0.1 + 0.45 * near; ctx.lineWidth = 0.9 + (0.9 + 0.4 * live) * near;
            ctx.beginPath(); ctx.ellipse(X(i), H / 2, (4 + tall(i) * 0.2) * q, r * q, 0, 0, TAU); ctx.stroke();
          });
        });
        ctx.strokeStyle = c.pen;
        const said = Math.exp(-((LAYERS - front) ** 2) * 1.3);
        tip(ctx, X(LAYERS), H / 2, c, 0.55 + 0.45 * said, 0.9 + 0.35 * said);
      };
    },

    /* The signal goes forward, the loss lights up, and the gradient comes back along every path */
    backpropagation() {
      const layers = [2, 3, 3, 1], next = random(31), links = [];
      layers.slice(1).forEach((n, l) => range(layers[l]).forEach(a => range(n).forEach(b => links.push({ l, a, b, w: 0.35 + 0.65 * next() }))));
      return ({ ctx, W, t, live, c }) => {
        const wide = Math.min(W - 34, 220), left = (W - wide) / 2, X = l => left + wide * l / 3, Y = (l, i) => H / 2 + (i - (layers[l] - 1) / 2) * (layers[l] === 2 ? 46 : 38);
        const cycle = t * 0.24 % 1, ahead = cycle / 0.36 * 3, back = 3 - (cycle - 0.46) / 0.42 * 3, returning = cycle > 0.46;
        links.forEach(({ l, a, b, w }) => {
          const A = [X(l), Y(l, a)], B = [X(l + 1), Y(l + 1, b)], at = s => [mix(A[0], B[0], s), mix(A[1], B[1], ease(s))];
          bundle(ctx, A, B, 3.5, 3, 0.55);
          const s = (returning ? back : ahead) - l;
          /* a comet along the path: short pieces that fade toward its tail. Stronger weights carry more gradient */
          ctx.strokeStyle = returning ? c.accent : c.st[0];
          for (let n = 0; n < 9; n++) {
            const p = s + (returning ? 1 : -1) * n * 0.09, q = p + (returning ? 0.09 : -0.09);
            if (Math.min(p, q) >= 0 && Math.max(p, q) <= 1) line(ctx, [at(p), at((p + q) / 2), at(q)], returning ? 0.8 + 1.5 * w : 1.1, (1 - n / 9) * (returning ? 0.95 : 0.6));
          }
          ctx.strokeStyle = c.pen;
        });
        layers.forEach((n, l) => range(n).forEach(i => {
          const near = Math.exp(-(((returning ? back : ahead) - l) ** 2) * 7);
          dot(ctx, X(l), Y(l, i), 3.4 + (1.3 + 0.5 * live) * near, returning && near > 0.3 ? c.accent : c.dot, 0.75 + 0.25 * near);
        }));
        const loss = Math.exp(-((cycle - 0.43) ** 2) * 500);
        ctx.strokeStyle = c.accent; ring(ctx, X(3), H / 2, 7 + 9 * loss, 1, 0.35 + 0.5 * loss); ctx.strokeStyle = c.pen;
      };
    },

    /* Said against true: an overconfident curve is calibrated until it lies on the diagonal, and the gaps close */
    calibration() {
      const BINS = 8;
      return ({ ctx, W, t, live, c }) => {
        const wide = Math.min(W - 24, 190), left = (W - wide) / 2, X = p => left + p * wide, Y = p => H - 12 - p * (H - 24);
        const off = 0.5 + 0.5 * Math.cos(t * 0.75), bend = 1.35 * ease(off * 1.15 - 0.05);
        const curve = p => p - bend * 0.34 * Math.sin(TAU * p) * (p < 0.5 ? -0.75 : -1);
        const truth = p => clamp(curve(p), 0, 1);
        ctx.setLineDash([1, 5]); line(ctx, [[X(0), Y(0)], [X(1), Y(1)]], 1.1, 0.8); ctx.setLineDash([]);
        for (let k = 0; k < 9; k++) {
          const u = -1 + k / 4;
          line(ctx, range(25).map(j => { const p = j / 24; return [X(p), Y(mix(p, truth(p), 0.5 + 0.5 * u)) + 3 * u * Math.sin(Math.PI * p)]; }), 0.7, 0.3 + 0.3 * Math.abs(u));
        }
        range(BINS).forEach(i => {
          const p = (i + 0.5) / BINS, gap = Math.abs(truth(p) - p);
          ctx.strokeStyle = c.accent; line(ctx, [[X(p), Y(p)], [X(p), Y(truth(p))]], 1.2, Math.min(0.75, gap * 9));
          dot(ctx, X(p), Y(truth(p)), 2.9 + 0.5 * live, c.accent, 0.95);
        });
        ctx.strokeStyle = c.pen;
      };
    },

    /* For an article without a drawing of its own: a small bloom whose petals light up in turn */
    petal() {
      const Bloom = root.Bloom, small = Bloom.create(Bloom.spread(6)); small.grown = 1; small.per = 7;
      return ({ ctx, W, t, dt, c }) => {
        Bloom.select(small, Math.floor(t / 1.6) % 6, [], false); Bloom.step(small, dt);
        Bloom.draw(ctx, small, W, H, W / 2, H / 2, H / 2 - 8, c, null);
      };
    },
  };

  /* ---------- on the page ---------- */

  /* Put the moving drawing in place of the still one. box is the element that holds the still <svg> */
  function mount(box, colors) {
    const make = drawings[box.dataset.drawing];
    if (!make) return null;                       /* a drawing that only exists as a still picture stays as it is */
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d'), frame = make();
    canvas.setAttribute('aria-hidden', 'true');
    const card = { box, canvas, W: 0, t: 0, live: 0, awake: false, visible: false };
    card.measure = () => {
      const { width, height } = box.getBoundingClientRect(); if (!width) return;
      const density = Math.min(2, root.devicePixelRatio || 1);
      canvas.width = Math.round(width * density); canvas.height = Math.round(height * density);
      card.scale = canvas.height / H; card.W = canvas.width / card.scale;
    };
    card.paint = dt => {
      card.live += ((card.awake ? 1 : 0) - card.live) * (1 - Math.exp(-dt * 5));
      const passed = dt * mix(REST_SPEED, LIVE_SPEED, card.live);
      card.t += passed;
      if (!card.W) return;
      const c = colors();
      ctx.setTransform(card.scale, 0, 0, card.scale, 0, 0); ctx.clearRect(0, 0, card.W, H);
      const pen = ctx.createLinearGradient(0, H, card.W, 0); [0, 0.35, 0.72, 1].forEach((at, i) => pen.addColorStop(at, c.st[i]));
      ctx.strokeStyle = pen; ctx.lineCap = ctx.lineJoin = 'round';
      frame({ ctx, W: card.W, t: card.t, dt: passed, live: card.live, c: { ...c, pen } });
    };
    box.replaceChildren(canvas); card.measure();
    return card;
  }

  function start() {
    const style = getComputedStyle(document.documentElement); let c = null;
    const colors = () => c || (c = (value => ({ st: range(4).map(i => value('--line-' + i)), dot: value('--dot'), core: value('--core'), accent: value('--accent'), soft: value('--soft') }))(name => style.getPropertyValue(name).trim()));
    const cards = [...document.querySelectorAll('[data-drawing]')].map(box => mount(box, colors)).filter(Boolean);
    if (!cards.length) return;
    const still = root.matchMedia('(prefers-reduced-motion: reduce)'), touch = root.matchMedia('(hover: none)');

    /* Each drawing starts a little further along, so the page doesn't move in step */
    cards.forEach((card, i) => { card.t = 1 + i * 2.3; range(still.matches ? 40 : 1).forEach(() => card.paint(1 / 20)); });

    let request = 0, previous = 0;
    function loop(now) {
      const dt = Math.min(0.05, (now - previous) / 1000); previous = now;
      const shown = cards.filter(card => card.visible); shown.forEach(card => card.paint(dt));
      request = shown.length ? requestAnimationFrame(loop) : 0;
    }
    /* Motion rests off screen, in a hidden tab, and for readers who prefer less of it */
    function run() {
      if (still.matches || document.hidden) { cancelAnimationFrame(request); request = 0; if (still.matches) cards.forEach(card => card.paint(0)); }
      else if (!request) { previous = performance.now(); request = requestAnimationFrame(loop); }
    }

    const seen = new IntersectionObserver(entries => {
      entries.forEach(e => { cards.find(card => card.box === e.target).visible = e.isIntersecting; }); run();
    });
    /* Without a pointer, the card in the middle of the screen is the one that wakes up */
    const middle = new IntersectionObserver(entries => {
      if (touch.matches) entries.forEach(e => { cards.find(card => card.link === e.target).awake = e.isIntersecting; });
    }, { rootMargin: '-42% 0px -42% 0px' });
    const sizes = new ResizeObserver(() => { cards.forEach(card => { card.measure(); card.paint(0); }); });
    cards.forEach(card => {
      const link = card.link = card.box.closest('a') || card.box;
      seen.observe(card.box); middle.observe(link); sizes.observe(card.box);
      link.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') card.awake = true; });
      link.addEventListener('pointerleave', () => { if (!touch.matches) card.awake = false; });
      link.addEventListener('focus', () => { card.awake = true; });
      link.addEventListener('blur', () => { card.awake = false; });
    });
    document.addEventListener('visibilitychange', run);
    still.addEventListener('change', run);
    root.addEventListener('themechange', () => { c = null; if (still.matches) run(); });
  }

  const api = { drawings, mount, H };
  if (typeof module !== 'undefined') { root.Bloom = root.Bloom || require('./bloom.js'); module.exports = api; }
  else { root.Drawings = api; start(); }
}(typeof window !== 'undefined' ? window : globalThis));
