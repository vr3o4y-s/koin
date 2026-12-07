"use client";

import { useEffect, useRef } from "react";
import { PondCanvas } from "./pond/canvas";
import { Pond } from "./pond/engine";

/** One art pixel = 4 screen pixels, matching the wave and lily pad layers */
const SCALE = 4;

/** Anything you'd click for a reason: a tap there shouldn't feed the koi */
const SOLID =
  "a,button,input,select,textarea,label,summary,details,dialog,[role],[contenteditable],section,header,aside,nav,form,table,img,svg,canvas,p,h1,h2,h3,h4,li,dt,dd,.pixel-box,.pixel-dialog,.pixel-tile,.pixel-btn,.pixel-scene,.pond-nav";

/**
 * Koi swimming in the page background, under the cards and lily pads. They dart away from
 * the mouse; tap open water to drop food and they come to eat it.
 */
export function PondLife() {
  const cv = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = cv.current;
    if (!canvas) return;
    const pond = new Pond({ scenery: false, seed: 7, mood: "shy" });
    const view = new PondCanvas(canvas, pond);

    const fit = () => {
      const gw = Math.ceil(window.innerWidth / SCALE);
      const gh = Math.ceil(window.innerHeight / SCALE);
      canvas.style.width = `${gw * SCALE}px`;
      canvas.style.height = `${gh * SCALE}px`;
      view.setSize(gw, gh);
    };
    fit();
    view.setVisible(true);
    if (view.reduced) return () => view.stop();

    const move = (e: PointerEvent) => {
      if (e.pointerType === "mouse") pond.pointer = { x: e.clientX / SCALE, y: e.clientY / SCALE };
    };
    const out = () => {
      pond.pointer = null;
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !(e.target instanceof Element) || e.target.closest(SOLID)) return;
      if (window.getSelection()?.toString()) return;
      pond.feed(e.clientX / SCALE, e.clientY / SCALE);
    };
    window.addEventListener("resize", fit);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", out);
    window.addEventListener("pointerdown", down);
    return () => {
      view.stop();
      window.removeEventListener("resize", fit);
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", out);
      window.removeEventListener("pointerdown", down);
    };
  }, []);

  return <canvas ref={cv} aria-hidden className="pond-life" />;
}
