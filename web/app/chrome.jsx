"use client";
import { useEffect } from "react";
import { boot } from "./boot";

export const REPO = "https://github.com/psycocodes/kazashi";

export function Logo() {
  return (
    <a className="logo" href="/" aria-label="Kazashi home">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <g fill="currentColor">
          <circle cx="6" cy="6" r="1.6" /><circle cx="12" cy="6" r="1.6" /><circle cx="6" cy="12" r="1.6" />
          <circle cx="18" cy="12" r="1.6" /><circle cx="6" cy="18" r="1.6" /><circle cx="12" cy="18" r="1.6" />
        </g>
        <path d="M12 12L18 6M12 12L18 18" stroke="var(--violet)" strokeWidth="2" strokeLinecap="round" />
        <circle cx="12" cy="12" r="2.2" fill="var(--violet)" />
      </svg>
      Kazashi
    </a>
  );
}

export function Bar() {
  return (
    <header className="bar">
      <div className="wrap">
        <Logo />
        <nav aria-label="Pages">
          <a href="/#how">How it works</a>
          <a href="/docs">Docs</a>
          <a href="/explorer">Explorer</a>
          <a href={REPO}>GitHub</a>
        </nav>
        <div className="right">
          <a className="btn ghost" href="/explorer#check">Check a file</a>
          <a className="btn primary" href="/docs#start">Get started</a>
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer>
      <div className="wrap">
        <span>Kazashi is open source under the MIT licence. Built for QoreChain “Build Before Q-Day”.</span>
        <span>
          <a href="/docs">Docs</a> &nbsp; <a href="/explorer#proof">On-chain proof</a> &nbsp; <a href={REPO}>Source</a> &nbsp; <span id="gen"></span>
        </span>
      </div>
    </footer>
  );
}

/** Runs the page's live behaviour (lattice, decrypt, data rendering) after hydration. */
export function Boot() {
  useEffect(() => { boot(); }, []);
  return null;
}
