"use client";
import { useEffect, useRef } from "react";

// 4x4 ordered (Bayer) dither matrix. A pixel is inked when its field value beats its threshold,
// and on first view pixels appear in matrix order, which gives the dithered reveal.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// Soft round splat into a float buffer.
function splat(buf, w, h, x, y, r, a) {
  const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(w - 1, Math.ceil(x + r));
  const y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(h - 1, Math.ceil(y + r));
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    const d = ((i - x) ** 2 + (j - y) ** 2) / (r * r);
    if (d < 1) buf[j * w + i] += a * (1 - d) * (1 - d);
  }
}
function line(buf, w, h, ax, ay, bx, by, r, a) {
  const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, by - ay) / (r * 0.8)));
  for (let s = 0; s <= n; s++) splat(buf, w, h, ax + (bx - ax) * s / n, ay + (by - ay) * s / n, r, a);
}

// Each field fills buf (w*h, values ~0..1) for time t in seconds.
const FIELDS = {
  // A skewed 3D lattice, the structure under ML-DSA and ML-KEM, turning slowly.
  lattice(buf, w, h, t) {
    const N = 3, a = t * 0.12, b = 0.5 + Math.sin(t * 0.07) * 0.2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    const s = Math.min(w, h) / 6.2, P = [];
    for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) for (let k = -N; k <= N; k++) {
      const x = i + 0.35 * j, y = j + 0.2 * k, z = k + 0.15 * i;
      const x1 = x * ca - z * sa, z1 = x * sa + z * ca, y1 = y * cb - z1 * sb, z2 = y * sb + z1 * cb, p = 11 / (z2 + 13);
      P.push([w / 2 + x1 * s * p, h / 2 + y1 * s * p * 0.92, Math.max(0.15, Math.min(1, (5 - z2) / 9))]);
    }
    const id = (i, j, k) => ((i + N) * 7 + (j + N)) * 7 + (k + N);
    for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) for (let k = -N; k <= N; k++) {
      const A = P[id(i, j, k)];
      if (i < N) { const B = P[id(i + 1, j, k)]; line(buf, w, h, A[0], A[1], B[0], B[1], 1.3, 0.42 * (A[2] + B[2])); }
      if (j < N) { const B = P[id(i, j + 1, k)]; line(buf, w, h, A[0], A[1], B[0], B[1], 1.3, 0.42 * (A[2] + B[2])); }
    }
    P.forEach(([x, y, d], n) => splat(buf, w, h, x, y, s * (0.1 + 0.12 * d) + 0.6, n === id(0, 0, 0) ? 2 : 0.85 * d));
  },
  // A Merkle tree: leaves at the bottom, one root, a pulse climbing to the root (Sigpack).
  tree(buf, w, h, t) {
    const L = 8, lv = [], ph = (t * 0.5) % 1.4;
    for (let d = 0; d <= 3; d++) { const n = L >> d, row = []; for (let i = 0; i < n; i++) row.push([w * (i + 0.5) / n, h * (0.84 - d * 0.23)]); lv.push(row); }
    for (let d = 0; d < 3; d++) lv[d].forEach(([x, y], i) => { const [px, py] = lv[d + 1][i >> 1]; line(buf, w, h, x, y, px, py, 1.1, 0.5); });
    lv.forEach((row, d) => row.forEach(([x, y]) => { const hot = Math.max(0, 1 - Math.abs(ph - d / 3) * 3); splat(buf, w, h, x, y, Math.min(w, h) * (0.028 + 0.012 * d) * (1 + hot * 0.5), 0.6 + hot); }));
  },
  // Blocks moving along a chain; position is the timestamp.
  chain(buf, w, h, t) {
    const bw = h * 0.28, gap = bw * 0.6, off = (t * 14) % (bw + gap), y = h / 2;
    line(buf, w, h, 0, y, w, y, 1, 0.5);
    for (let x = -bw - off + w % (bw + gap); x < w + bw; x += bw + gap)
      for (let j = -bw / 2; j <= bw / 2; j += 1) line(buf, w, h, x, y + j, x + bw, y + j, 0.9, 0.18 + 0.5 * (x / w));
  },
  // Three overlapping ripples: three witnesses, two of three must agree.
  waves(buf, w, h, t) {
    const S = [[0.28, 0.4], [0.72, 0.4], [0.5, 0.78]];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      let v = 0;
      for (const [sx, sy] of S) { const d = Math.hypot(i - sx * w, j - sy * h) / Math.min(w, h); v += Math.max(0, Math.cos(d * 38 - t * 2.4)) * Math.exp(-d * 3.2); }
      buf[j * w + i] = v * 0.55;
    }
  },
  // A file being read line by line, then sealed.
  scan(buf, w, h, t) {
    const fw = h * 0.5, fh = h * 0.66, x0 = (w - fw) / 2, y0 = (h - fh) / 2, sy = y0 + ((t * 0.35) % 1) * fh;
    for (let j = Math.floor(y0); j < y0 + fh; j++) for (let i = Math.floor(x0); i < x0 + fw; i++) {
      const edge = i < x0 + 1.5 || i > x0 + fw - 2.5 || j < y0 + 1.5 || j > y0 + fh - 2.5;
      const txt = (j - y0) % 6 < 2 && i > x0 + 5 && i < x0 + fw - 6 - ((j * 7) % 13);
      buf[j * w + i] = edge ? 1 : txt ? (j < sy ? 0.7 : 0.18) : 0.04;
    }
    line(buf, w, h, x0 - 6, sy, x0 + fw + 6, sy, 1.4, 1.2);
  },
  // A sun setting on a horizon, the Q-Day sunset.
  sunset(buf, w, h, t) {
    const hz = h * 0.62, r = Math.min(w, h) * 0.3, cy = hz - r * (0.35 + 0.25 * Math.sin(t * 0.25)), cx = w / 2;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      let v;
      if (j < hz) { const d = Math.hypot(i - cx, j - cy) / r; v = d < 1 ? 0.95 - 0.55 * (j - (cy - r)) / (2 * r) : Math.max(0, 0.22 - (d - 1) * 0.25); }
      else { const k = (j - hz) / (h - hz), d = Math.abs(i - cx) / r; v = (Math.sin(k * 60 - t * 1.6) > 0.2 ? 0.55 : 0.04) * Math.max(0, 1 - d * (0.9 + k)) * (1 - k * 0.6); }
      buf[j * w + i] = v;
    }
  },
  // Slow flowing grain for page headers.
  flow(buf, w, h, t) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const x = i / w, y = j / h;
      const v = Math.sin(x * 6 + t * 0.3 + Math.sin(y * 5 - t * 0.2) * 1.4) + Math.sin(y * 7 - t * 0.25 + Math.cos(x * 4 + t * 0.15));
      buf[j * w + i] = (0.5 + 0.25 * v) * x;
    }
  },
};

export default function Dither({ kind, px = 3, label, className = "" }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current, ctx = c.getContext("2d"), field = FIELDS[kind];
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, W = 0, H = 0, dpr = 1, buf, on = false, seen = 0, raf = 0, last = 0, color = "#000";
    const size = () => {
      const r = c.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1);
      W = r.width; H = r.height; w = Math.max(8, Math.round(W / px)); h = Math.max(8, Math.round(H / px));
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); buf = new Float32Array(w * h);
      color = getComputedStyle(c).color;
    };
    // Each inked cell is drawn as a round dot (halftone-style) instead of a square pixel.
    const draw = now => {
      buf.fill(0); field(buf, w, h, still ? 6 : now / 1000);
      const reveal = still ? 1 : Math.min(1, (now - seen) / 1200), cw = W / w, ch = H / h, r = Math.min(cw, ch) * 0.36;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); ctx.fillStyle = color; ctx.beginPath();
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const b = BAYER[(y & 3) * 4 + (x & 3)], th = (b + 0.5) / 16;
        // contrast curve: mid-tones snap toward solid or empty, so shapes read clearly at any size
        const v = Math.min(1, Math.max(0, (buf[y * w + x] - 0.5) * 1.7 + 0.5));
        if (v > th && b < reveal * 16) { const cx = (x + 0.5) * cw, cy = (y + 0.5) * ch; ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, Math.PI * 2); }
      }
      ctx.fill();
    };
    const loop = now => {
      raf = 0;
      if (!on) return;
      if (now - last > 40) { draw(now); last = now; } // ~25 fps is plenty for dither
      raf = requestAnimationFrame(loop);
    };
    const io = new IntersectionObserver(([e]) => {
      on = e.isIntersecting;
      if (on && !seen) seen = performance.now();
      if (on && still) draw(performance.now());
      else if (on && !raf) raf = requestAnimationFrame(loop);
    });
    const ro = new ResizeObserver(() => { size(); if (still || !on) draw(performance.now()); });
    size(); io.observe(c); ro.observe(c);
    return () => { io.disconnect(); ro.disconnect(); cancelAnimationFrame(raf); };
  }, [kind, px]);
  return (
    <canvas ref={ref} className={`dither ${className}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
  );
}
