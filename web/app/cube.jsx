"use client";
import { useEffect, useRef } from "react";

// A lattice cube: a 4 x 4 x 4 point lattice inside a solid frame, turning slowly and tilting toward the pointer.
// Front faces carry a faint violet tint, back edges fade, and a violet signal walks a lattice path from one corner
// to the opposite one: the "short vector" that lattice cryptography is built on. One still frame for reduced motion.
const N = 4, H = (N - 1) / 2;
const PATH = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [1, 1, 1], [2, 1, 1], [2, 2, 1], [2, 2, 2], [3, 2, 2], [3, 3, 2], [3, 3, 3]];
const FACES = [[0, 1, 3, 2, [-1, 0, 0]], [4, 6, 7, 5, [1, 0, 0]], [0, 4, 5, 1, [0, -1, 0]], [2, 3, 7, 6, [0, 1, 0]], [0, 2, 6, 4, [0, 0, -1]], [1, 5, 7, 3, [0, 0, 1]]];
export default function Cube({ label }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current, ctx = c.getContext("2d"), host = c.parentElement;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let W = 0, Hh = 0, dpr = 1, on = false, raf = 0, ink = "#0b0c0f", accent = "#6d4aff", tx = 0, ty = 0, px = 0, py = 0;
    const lat = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) lat.push([i - H, j - H, k - H]);
    const at = (i, j, k) => (i * N + j) * N + k;
    const edges = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) {
      if (i < N - 1) edges.push([at(i, j, k), at(i + 1, j, k)]);
      if (j < N - 1) edges.push([at(i, j, k), at(i, j + 1, k)]);
      if (k < N - 1) edges.push([at(i, j, k), at(i, j, k + 1)]);
    }
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(n => [n & 4 ? H : -H, n & 2 ? H : -H, n & 1 ? H : -H]);
    const frame = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const size = () => {
      const r = c.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1);
      W = r.width; Hh = r.height; c.width = Math.round(W * dpr); c.height = Math.round(Hh * dpr);
      const cs = getComputedStyle(c); ink = cs.color; accent = cs.getPropertyValue("--accent").trim() || accent;
    };
    const draw = t => {
      px += (tx - px) * 0.05; py += (ty - py) * 0.05; // ease toward the pointer tilt
      const a = t * 0.00018 + px * 0.5, b = -0.52 + py * 0.35, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      const s = Math.min(W, Hh) / (N + 0.9);
      const rot = ([x, y, z]) => { const x1 = x * ca - z * sa, z1 = x * sa + z * ca; return [x1, y * cb - z1 * sb, y * sb + z1 * cb]; };
      const proj = ([x, y, z]) => { const p = 9 / (z + 11); return [W / 2 + x * s * p, Hh / 2 + y * s * p, z]; };
      const P = lat.map(v => proj(rot(v))), C = corners.map(v => proj(rot(v)));
      const near = z => Math.min(1, Math.max(0, 0.5 - z / (2 * H * 1.8)));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, Hh); ctx.lineCap = "round"; ctx.lineJoin = "round";
      // faces turned toward the viewer get a faint tint
      for (const [p0, p1, p2, p3, nrm] of FACES) {
        if (rot(nrm)[2] > -0.05) continue;
        ctx.globalAlpha = 0.05 + 0.05 * -rot(nrm)[2]; ctx.fillStyle = accent;
        ctx.beginPath(); [p0, p1, p2, p3].forEach((q, i) => (i ? ctx.lineTo(C[q][0], C[q][1]) : ctx.moveTo(C[q][0], C[q][1]))); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = ink; ctx.lineWidth = 0.8;
      for (const [u, v] of edges) {
        ctx.globalAlpha = 0.05 + 0.2 * near((P[u][2] + P[v][2]) / 2);
        ctx.beginPath(); ctx.moveTo(P[u][0], P[u][1]); ctx.lineTo(P[v][0], P[v][1]); ctx.stroke();
      }
      ctx.lineWidth = 1.5;
      for (const [u, v] of frame) {
        ctx.globalAlpha = 0.25 + 0.75 * near((C[u][2] + C[v][2]) / 2);
        ctx.beginPath(); ctx.moveTo(C[u][0], C[u][1]); ctx.lineTo(C[v][0], C[v][1]); ctx.stroke();
      }
      ctx.fillStyle = ink;
      for (const [x, y, z] of P) { const n = near(z); ctx.globalAlpha = 0.2 + 0.7 * n; ctx.beginPath(); ctx.arc(x, y, 1.3 + 1.5 * n, 0, Math.PI * 2); ctx.fill(); }
      // the signal: walks the lattice path, leaving a fading violet trail
      const steps = PATH.length - 1, f = ((t * 0.00045) % (steps + 2)), head = Math.min(f, steps);
      const pt = q => { const i = Math.min(steps, Math.floor(q)), j = Math.min(steps, i + 1), u = q - i, A = P[at(...PATH[i])], B = P[at(...PATH[j])]; return [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u]; };
      ctx.strokeStyle = accent; ctx.lineWidth = 2.4;
      for (let q = Math.max(0, head - 3); q < head; q += 0.1) {
        const [x0, y0] = pt(q), [x1, y1] = pt(Math.min(head, q + 0.1));
        ctx.globalAlpha = Math.max(0, 1 - (head - q) / 3) * (f > steps ? Math.max(0, 1 - (f - steps)) : 1);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
      const [hx, hy] = pt(head);
      ctx.globalAlpha = f > steps ? Math.max(0, 1 - (f - steps)) : 1; ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(hx, hy, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.18; ctx.beginPath(); ctx.arc(hx, hy, 11, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    };
    const loop = t => { raf = 0; if (!on) return; draw(t); raf = requestAnimationFrame(loop); };
    const move = e => { const r = host.getBoundingClientRect(); tx = (e.clientX - r.left) / r.width - 0.5; ty = (e.clientY - r.top) / r.height - 0.5; };
    const io = new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on && still) draw(9000); else if (on && !raf) raf = requestAnimationFrame(loop); });
    const ro = new ResizeObserver(() => { size(); draw(still ? 9000 : performance.now()); });
    size(); io.observe(c); ro.observe(c);
    if (!still) host.addEventListener("pointermove", move);
    return () => { io.disconnect(); ro.disconnect(); cancelAnimationFrame(raf); host.removeEventListener("pointermove", move); };
  }, []);
  return <canvas ref={ref} className="cube" role="img" aria-label={label} />;
}
