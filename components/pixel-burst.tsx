"use client";

import { useEffect } from "react";

/**
 * Pressing any button pops a little burst of square pixels in its colour, like a coin hit in a
 * retro game: they jump out in a few hard steps and blink away. One listener for the whole app;
 * nothing renders.
 */
export function PixelBurst() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !(e.target instanceof Element)) return;
      const btn = e.target.closest<HTMLElement>(".pixel-btn");
      if (!btn || btn.matches(":disabled, [aria-disabled='true']")) return;
      const color = getComputedStyle(btn).backgroundColor;
      // Eight pixels: straight out along the four sides and the four diagonals, snapped to a 4px grid
      for (let i = 0; i < 8; i++) {
        const px = document.createElement("span");
        const angle = (i / 8) * Math.PI * 2;
        const dist = 20 + (i % 2) * 6 + Math.random() * 8;
        const snap = (v: number) => Math.round(v / 4) * 4;
        px.className = "pixel-spark";
        px.style.left = `${snap(e.clientX)}px`;
        px.style.top = `${snap(e.clientY)}px`;
        px.style.setProperty("--dx", `${snap(Math.cos(angle) * dist)}px`);
        px.style.setProperty("--dy", `${snap(Math.sin(angle) * dist)}px`);
        // Every other pixel catches the light
        px.style.setProperty("--spark", i % 2 ? color : `color-mix(in srgb, ${color} 40%, white)`);
        px.addEventListener("animationend", () => px.remove(), { once: true });
        document.body.appendChild(px);
      }
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, []);
  return null;
}
