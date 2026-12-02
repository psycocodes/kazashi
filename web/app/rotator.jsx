"use client";
import { useEffect, useState } from "react";

// One word at a time: the old word lifts out with a blur while the next rises in.
// Screen readers get the whole list once; the moving words are hidden from them.
export default function Rotator({ words, every = 2200 }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI(n => (n + 1) % words.length), every);
    return () => clearInterval(t);
  }, [words.length, every]);
  const prev = (i + words.length - 1) % words.length;
  return (
    <span className="rot">
      <span className="sr">{words.join(", ")}</span>
      <span key={`o${prev}-${i}`} className="word out" aria-hidden="true">{words[prev]}</span>
      <span key={`i${i}`} className="word in" aria-hidden="true">{words[i]}</span>
    </span>
  );
}
