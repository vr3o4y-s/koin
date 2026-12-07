// Generates the pixel art in public/ (and the app icon). Deterministic: re-running gives the same
// pictures. Every picture is a small grid of art pixels saved as an SVG of crisp squares; CSS
// shows them scaled up. Run: node scripts/pixel-art.mjs
//
//   pixel-water.svg / pixel-water-night.svg  seamless dithered water tiles for the page (shown 4×)
//   pixel-glints.svg                         sparkles that drift over the water (see-through, 4×)
//   pixel-pads.svg                           seamless tile of lily pads and lotus (4×)
//   pixel-nav.svg                            a faint dither for the sidebar and tab bar (4×)
//   pixel-pond.svg                           still pond shown before the live one starts
//   pixel-cursor.svg / pixel-hand.svg        mouse pointers (arrow, and a hand for things you can click)
//   ../app/icon.svg                          the koi logo (same art as components/koi-logo.tsx)
import { writeFileSync } from "node:fs";

function noise(x, y, seed = 0) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const TAU = Math.PI * 2;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** A grid of colours (null = see-through) as an SVG: one path per colour, made of horizontal runs */
function toSvg(grid, attrs = "", scale = 1) {
  const h = grid.length;
  const w = grid[0].length;
  const runs = new Map();
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; ) {
      const c = grid[y][x];
      let n = 1;
      while (x + n < w && grid[y][x + n] === c) n++;
      if (c) runs.set(c, (runs.get(c) ?? "") + `M${x} ${y}h${n}v1h-${n}z`);
      x += n;
    }
  }
  const body = [...runs].map(([c, d]) => {
    const m = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(c);
    const fill = m ? `#${[m[1], m[2], m[3]].map((v) => (+v).toString(16).padStart(2, "0")).join("")}" fill-opacity="${m[4]}` : c;
    return `<path fill="${fill}" d="${d}"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * scale}" height="${h * scale}" shape-rendering="crispEdges"${attrs}>${body.join("")}</svg>\n`;
}
const out = (name, s) => {
  writeFileSync(new URL(name, import.meta.url), s);
  console.log(name.replace("../", ""), `${(s.length / 1024).toFixed(1)} KB`);
};
const grid = (w, h, f) => Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => f(x, y)));

// ─── Page background water ──────────────────────────────────────────
// Every wave has a whole number of periods across the tile, so the edges meet with no seam.
function water(name, [deep, mid, shallow, light]) {
  const W = 120;
  const H = 80;
  const g = grid(W, H, (x, y) => {
    const depth =
      Math.sin((x / W) * TAU * 2 + 1) + Math.cos((y / H) * TAU * 2) + Math.sin(((x / W) * 1 + (y / H) * 2) * TAU) * 0.8;
    const checker = (x + y) % 2 === 0;
    // Ripple streaks: short light dashes along gentle waves
    const wave = Math.sin((x / W) * TAU * 6 + Math.sin((y / H) * TAU * 3) * 1.6) * Math.sin((y / H) * TAU * 10);
    if (wave > 0.93 && noise(x % W, y % H, 2) > 0.3) return light;
    if (depth < -1.1) return deep;
    if (depth < -0.8) return checker ? deep : mid; // dither between the bands
    if (depth > 1.4) return shallow;
    if (depth > 1.1) return checker ? shallow : mid;
    return mid;
  });
  out(`../public/${name}`, toSvg(g, ' preserveAspectRatio="none"'));
}
water("pixel-water.svg", ["#c3d8ea", "#d4e4f0", "#e3eef7", "#eef5fb"]);
water("pixel-water-night.svg", ["#0e2236", "#13293f", "#1a3550", "#24476a"]);

// Sparkles: a few plus-shaped glints and dashes, see-through elsewhere
{
  const W = 160;
  const H = 100;
  const g = grid(W, H, () => null);
  const put = (x, y, c) => (g[((y % H) + H) % H][((x % W) + W) % W] = c);
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(noise(i, 1, 51) * W);
    const y = Math.floor(noise(i, 2, 51) * H);
    if (noise(i, 3, 51) > 0.5) {
      put(x, y, "rgba(255,255,255,0.75)");
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) put(x + dx, y + dy, "rgba(255,255,255,0.35)");
    } else {
      const n = 2 + Math.floor(noise(i, 4, 51) * 3);
      for (let k = 0; k < n; k++) put(x + k, y, "rgba(255,255,255,0.45)");
    }
  }
  out("../public/pixel-glints.svg", toSvg(g));
}

// ─── Lily pads ──────────────────────────────────────────────────────
const PAD = { pad: "#3fbf4a", dark: "#2e9e3a", edge: "#1f7a2e", light: "#7ee06a" };
const LOTUS = { petal: "#f3f7fb", shade: "#ccd8e2", edge: "#9fb5c8", center: "#f0902a", centerDark: "#e8661c" };

function padColor(x, y, { x: cx, y: cy, r, notch }) {
  const dx = x - cx;
  const dy = y - cy;
  const d = Math.hypot(dx, dy);
  if (d >= r) return undefined;
  const a = wrap(Math.atan2(dy, dx) - notch);
  if (Math.abs(a) < 0.32 && d > 1) return undefined;
  if (d > r - 1) return PAD.edge;
  if (Math.abs(a) < 0.5 || (Math.abs(Math.abs(a) - 1.6) < 0.12 && d > 2)) return PAD.dark;
  if (dx + dy < -r * 0.6) return PAD.light;
  return noise(x, y, 3) > 0.85 ? PAD.dark : PAD.pad;
}
function lotusColor(x, y, { x: cx, y: cy, s }) {
  const dx = x - cx;
  const dy = y - cy;
  const d = Math.hypot(dx, dy);
  if (d < s * 0.32) return d < s * 0.18 ? LOTUS.centerDark : LOTUS.center;
  const petal = s * (0.72 + 0.28 * Math.abs(Math.cos(Math.atan2(dy, dx) * 3)));
  if (d < petal) {
    if (d > petal - 0.9) return LOTUS.edge;
    return dx + dy > s * 0.4 ? LOTUS.shade : LOTUS.petal;
  }
  return undefined;
}
/** Paint pads (with a shadow to the bottom right) and lotus onto a grid */
function paintPads(g, pads, shadow) {
  const H = g.length;
  const W = g[0].length;
  for (const p of pads) {
    const lotus = p.lotus ? { x: p.x + 1.5, y: p.y - 1, s: p.r * 0.62 } : null;
    for (let y = Math.floor(p.y - p.r - 1); y <= p.y + p.r + 3; y++) {
      for (let x = Math.floor(p.x - p.r - 1); x <= p.x + p.r + 3; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const c = (lotus && lotusColor(x, y, lotus)) ?? padColor(x, y, p);
        if (c) g[y][x] = c;
        else if (shadow && Math.hypot(x - p.x - 1, y - p.y - 1.5) < p.r) g[y][x] = shadow;
      }
    }
  }
}

{
  // A few big pads, some small ones, two in flower; all inside the tile so it wraps cleanly
  const PADS = [
    [38, 35, 11, 0.6, true],
    [130, 22, 6, 3.4, false],
    [232, 52, 8, 2.2, false],
    [283, 30, 4, 4.6, false],
    [83, 118, 5, 5.1, false],
    [190, 140, 12, 3.9, true],
    [272, 175, 7, 1.2, false],
    [52, 200, 8, 2.8, false],
    [140, 215, 4, 0.4, false],
    [245, 225, 3, 5.6, false],
  ].map(([x, y, r, notch, lotus]) => ({ x, y, r, notch, lotus }));
  const g = grid(320, 240, () => null);
  paintPads(g, PADS, "rgba(14,48,78,0.22)");
  out("../public/pixel-pads.svg", toSvg(g));
}

// ─── Sidebar / tab bar: a faint dither of light and dark pixels over --nav ──
{
  const g = grid(60, 60, (x, y) => {
    const n = noise(x, y, 43);
    if ((x + y) % 2) return null;
    const band = Math.sin((x / 60) * TAU + (y / 60) * TAU * 2);
    if (n > 0.9 && band > 0) return "rgba(255,255,255,0.07)";
    if (n < 0.1 && band < 0) return "rgba(6,20,36,0.18)";
    return null;
  });
  out("../public/pixel-nav.svg", toSvg(g));
}

// ─── Still pond (before the live canvas starts): the same look as components/pond/engine.ts ──
{
  const W = 120;
  const H = 70;
  const g = grid(W, H, (x, y) => {
    const depth = Math.sin(x / 17 + 1) + Math.cos(y / 11) + Math.sin((x + y) / 23);
    const checker = (x + y) % 2 === 0;
    const net = Math.abs(Math.sin((x + y * 0.55) / 3.1) * Math.sin((x * 0.55 - y) / 3.6));
    if (net < 0.06 && noise(x, y) > 0.35) return noise(x, y) > 0.93 ? "#c9e5f7" : "#6fb0d8";
    if (depth < -0.8) return "#2b6893";
    if (depth > 1.2) return "#4a8dbb";
    if (checker && Math.abs(depth + 0.8) < 0.15) return "#2b6893";
    if (checker && Math.abs(depth - 1.2) < 0.15) return "#4a8dbb";
    return "#3a7cab";
  });
  paintPads(
    g,
    [
      { x: 18, y: 16, r: 9, notch: 0.8, lotus: true },
      { x: 96, y: 48, r: 10, notch: 3.6, lotus: false },
      { x: 70, y: 12, r: 5, notch: 2.2, lotus: false },
      { x: 34, y: 56, r: 6, notch: 5.0, lotus: false },
    ],
    "#1d5880",
  );
  out("../public/pixel-pond.svg", toSvg(g, ' preserveAspectRatio="xMidYMid slice"'));
}

// ─── Koi logo ───────────────────────────────────────────────────────
export const KOI_ART = [
  "................",
  "........kkk.....",
  ".......kfffk....",
  "kk....kkkkkkkk..",
  "kfk..kwwoowwwrk.",
  ".kfkkwwooooowwek",
  "..kkwwwwoowwwwwk",
  ".kfkkwwwwwwrrwk.",
  "kfk..kwrrwwwwk..",
  "kk....kkkkkkk...",
  "........kfk.....",
  ".........k......",
];
export const KOI_COLORS = { k: "#0b2a24", w: "#fff6ec", o: "#f58a3a", r: "#c24e0c", f: "#ffb48a", e: "#0b2a24" };
out("../app/icon.svg", toSvg(KOI_ART.map((row) => [...row].map((ch) => KOI_COLORS[ch] ?? null))));

// ─── Mouse pointers (shown at 2 screen pixels per art pixel) ────────
const POINTER = { X: "#10283d", W: "#ffffff" };
const ARROW = [
  "X...........",
  "XX..........",
  "XWX.........",
  "XWWX........",
  "XWWWX.......",
  "XWWWWX......",
  "XWWWWWX.....",
  "XWWWWWWX....",
  "XWWWWWWWX...",
  "XWWWWWWWWX..",
  "XWWWWWXXXXX.",
  "XWWXWWX.....",
  "XWX.XWWX....",
  "XX..XWWX....",
  "X....XWWX...",
  ".....XWWX...",
  "......XX....",
];
const HAND = [
  "....XX..........",
  "...XWWX.........",
  "...XWWX.........",
  "...XWWX.........",
  "...XWWXXX.......",
  "...XWWXWWXXX....",
  ".XXXWWXWWXWWXX..",
  "XWWXWWWWWWWWXWX.",
  "XWWXWWWWWWWWWWX.",
  ".XWWWWWWWWWWWWX.",
  "..XWWWWWWWWWWWX.",
  "..XWWWWWWWWWWX..",
  "...XWWWWWWWWWX..",
  "....XWWWWWWWX...",
  "....XWWWWWWWX...",
  "....XXXXXXXXX...",
];
const pointer = (art) => toSvg(art.map((row) => [...row].map((ch) => POINTER[ch] ?? null)), "", 2);
out("../public/pixel-cursor.svg", pointer(ARROW));
out("../public/pixel-hand.svg", pointer(HAND));
