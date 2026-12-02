"use client";
import { useEffect, useState } from "react";

// One word at a time: the old word's letters lift out, the new word's letters rise in through a blur, staggered.
// Screen readers get the whole list once; the moving letters are hidden from them.
const letters = w => [...w].map((ch, i) => <span key={i} className="ch" style={{ "--i": i }}>{ch === " " ? " " : ch}</span>);
export default function Rotator({ words, every = 2600 }) {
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
      <span key={`o${i}`} className="word out" aria-hidden="true">{letters(words[prev])}</span>
      <span key={`i${i}`} className="word in" aria-hidden="true">{letters(words[i])}</span>
    </span>
  );
}
