"use client";
import { useEffect, useRef } from "react";

// Interactive dot grid in the spirit of React Bits' DotGrid, without its GSAP dependency:
// dots near the pointer swell and take the accent colour, a fast pointer pushes them aside, a click sends a ripple.
// Each dot springs back to its place. Static for reduced motion; paused off screen.
export default function DotGrid({ gap = 26, dot = 1.6, radius = 140, base = "#d9d4f5", active = "#6d4aff" }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current, ctx = c.getContext("2d"), host = c.parentElement;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), B = hex(base), A = hex(active);
    let W = 0, H = 0, dpr = 1, dots = [], on = false, raf = 0;
    const m = { x: -1e4, y: -1e4, vx: 0, vy: 0, t: 0 }, waves = [];
    const size = () => {
      const r = host.getBoundingClientRect(); dpr = Math.min(2, devicePixelRatio || 1);
      W = r.width; H = r.height; c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      dots = [];
      const ox = (W % gap) / 2 + gap / 2, oy = (H % gap) / 2 + gap / 2;
      for (let y = oy; y < H; y += gap) for (let x = ox; x < W; x += gap) dots.push({ x, y, dx: 0, dy: 0, vx: 0, vy: 0 });
    };
    const draw = now => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      for (let i = waves.length - 1; i >= 0; i--) if (now - waves[i].t > 1400) waves.splice(i, 1);
      for (const d of dots) {
        const ex = d.x - m.x, ey = d.y - m.y, dist = Math.hypot(ex, ey);
        let k = Math.max(0, 1 - dist / radius);
        // a fast pointer shoves nearby dots outward
        const speed = Math.hypot(m.vx, m.vy);
        if (k > 0 && speed > 0.6) { const f = k * Math.min(speed, 6) * 0.9; d.vx += (ex / (dist || 1)) * f; d.vy += (ey / (dist || 1)) * f; }
        for (const w of waves) {
          const r = (now - w.t) * 0.45, wd = Math.hypot(d.x - w.x, d.y - w.y), band = Math.max(0, 1 - Math.abs(wd - r) / 40) * (1 - (now - w.t) / 1400);
          if (band > 0) { d.vx += ((d.x - w.x) / (wd || 1)) * band * 2.2; d.vy += ((d.y - w.y) / (wd || 1)) * band * 2.2; k = Math.max(k, band); }
        }
        d.vx += -d.dx * 0.08; d.vy += -d.dy * 0.08; d.vx *= 0.82; d.vy *= 0.82; d.dx += d.vx; d.dy += d.vy; // spring home
        const col = B.map((b, j) => Math.round(b + (A[j] - b) * k));
        ctx.fillStyle = `rgb(${col})`;
        ctx.beginPath(); ctx.arc(d.x + d.dx, d.y + d.dy, dot * (1 + k * 1.2), 0, Math.PI * 2); ctx.fill();
      }
      m.vx *= 0.85; m.vy *= 0.85;
    };
    const loop = now => { raf = 0; if (!on) return; draw(now); raf = requestAnimationFrame(loop); };
    const move = e => {
      const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, dt = Math.max(16, e.timeStamp - m.t);
      if (m.t) { m.vx = ((x - m.x) / dt) * 16; m.vy = ((y - m.y) / dt) * 16; }
      m.x = x; m.y = y; m.t = e.timeStamp;
    };
    const leave = () => { m.x = m.y = -1e4; m.t = 0; };
    const click = e => { const r = c.getBoundingClientRect(); waves.push({ x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() }); };
    const io = new IntersectionObserver(([e]) => { on = e.isIntersecting; if (on && still) draw(0); else if (on && !raf) raf = requestAnimationFrame(loop); });
    const ro = new ResizeObserver(() => { size(); draw(performance.now()); });
    size(); io.observe(c); ro.observe(host);
    if (!still) { host.addEventListener("pointermove", move); host.addEventListener("pointerleave", leave); host.addEventListener("pointerdown", click); }
    return () => { io.disconnect(); ro.disconnect(); cancelAnimationFrame(raf); host.removeEventListener("pointermove", move); host.removeEventListener("pointerleave", leave); host.removeEventListener("pointerdown", click); };
  }, [gap, dot, radius, base, active]);
  return <canvas ref={ref} className="dotgrid" aria-hidden="true" />;
}
