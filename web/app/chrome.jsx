"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { boot } from "./boot";

export const REPO = "https://github.com/psycocodes/kazashi";

// The mark: a 4x4 ordered-dither ramp, darkening toward one corner.
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const CELLS = B4.flatMap((b, i) => { const x = i % 4, y = i >> 2; return b < (x + y + 1) * 2.6 ? [[x, y]] : []; });

export function Mark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      {CELLS.map(([x, y]) => <rect key={`${x}${y}`} x={x * 4} y={y * 4} width="4" height="4" fill="currentColor" />)}
    </svg>
  );
}

const LINKS = [["/", "Overview"], ["/explorer", "Explorer"], ["/docs", "Docs"]];

export function Bar() {
  const path = usePathname();
  return (
    <header className="nav">
      <div className="wrap">
        <a className="logo" href="/" aria-label="Kazashi home"><Mark /><span>Kazashi</span></a>
        <nav aria-label="Main">
          {LINKS.map(([href, text]) => <a key={href} href={href} aria-current={path === href ? "page" : undefined}>{text}</a>)}
          <a className="gh" href={REPO}>GitHub<span aria-hidden="true">↗</span></a>
        </nav>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer>
      <div className="wrap">
        <span>Kazashi remembers what software was real before Q-Day. MIT licence.</span>
        <span id="gen"></span>
      </div>
    </footer>
  );
}

/** Runs the page's live behaviour (data rendering, terminal, reveals) after hydration. */
export function Boot() {
  useEffect(() => { boot(); }, []);
  return null;
}
