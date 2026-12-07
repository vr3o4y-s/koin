"use client";

import { useEffect, useRef } from "react";
import { PondCanvas } from "./pond/canvas";
import { Pond } from "./pond/engine";

/**
 * The pond picture, alive: koi swim (under the lily pads), the water shimmers, koi come over to
 * look at your pointer, and a tap drops food they race to eat.
 * Put it inside a `.pixel-scene` box; the still public/pixel-pond.svg shows until it starts.
 */
export function LivePond({ seed = 1 }: { seed?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = host.current;
    const canvas = cv.current;
    if (!el || !canvas) return;
    const pond = new Pond({ scenery: true, seed, mood: "curious" });
    const view = new PondCanvas(canvas, pond);
    let scale = 2;

    const fit = () => {
      const { width: w, height: h } = el.getBoundingClientRect();
      if (!w || !h) return;
      // Chunky pixels on big panels, fine ones in the sidebar; about 60 art pixels on the short side
      scale = Math.min(8, Math.max(2, Math.round(Math.min(w, h) / 60)));
      const gw = Math.ceil(w / scale);
      const gh = Math.ceil(h / scale);
      Object.assign(canvas.style, {
        width: `${gw * scale}px`,
        height: `${gh * scale}px`,
        left: `${(w - gw * scale) / 2}px`,
        top: `${(h - gh * scale) / 2}px`,
      });
      view.setSize(gw, gh);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const io = new IntersectionObserver(([e]) => view.setVisible(e.isIntersecting));
    io.observe(el);
    fit();

    const toGrid = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
    };
    const move = (e: PointerEvent) => {
      pond.pointer = toGrid(e);
    };
    const leave = () => {
      pond.pointer = null;
    };
    const down = (e: PointerEvent) => {
      const p = toGrid(e);
      pond.feed(p.x, p.y);
    };
    if (!view.reduced) {
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerleave", leave);
      el.addEventListener("pointerdown", down);
    }
    return () => {
      ro.disconnect();
      io.disconnect();
      view.stop();
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointerdown", down);
    };
  }, [seed]);

  return (
    <div ref={host} aria-hidden title="Tap the water to feed the koi" className="live-pond">
      <canvas ref={cv} className="absolute" />
    </div>
  );
}
