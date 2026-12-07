// A living pixel koi pond: koi that wander, chase food and react to the pointer, water with a light
// net shimmering across it, lily pads the koi swim under, and pixel ripples where you tap.
// Plain TypeScript, no React. One grid cell is one pixel of the art; the canvas is scaled up
// without smoothing, so every pixel stays a crisp square.

/** Hex colour to a little-endian RGBA word for a Uint32Array over ImageData */
function rgba(hex: string, alpha = 255): number {
  const n = parseInt(hex.slice(1), 16);
  return ((alpha << 24) | ((n & 0xff) << 16) | (n & 0xff00) | (n >> 16)) >>> 0;
}

function noise(x: number, y: number, seed = 0) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// Same palette as scripts/pixel-art.mjs (public/pixel-pond.svg), so the still picture and the live one match
const C = {
  deep: rgba("#2b6893"),
  water: rgba("#3a7cab"),
  shallow: rgba("#4a8dbb"),
  ripple: rgba("#6fb0d8"),
  glint: rgba("#c9e5f7"),
  shadow: rgba("#1d5880"),
  pad: rgba("#3fbf4a"),
  padDark: rgba("#2e9e3a"),
  padEdge: rgba("#1f7a2e"),
  padLight: rgba("#7ee06a"),
  petal: rgba("#f3f7fb"),
  petalShade: rgba("#ccd8e2"),
  petalEdge: rgba("#9fb5c8"),
  center: rgba("#f0902a"),
  centerDark: rgba("#e8661c"),
  koiWhite: rgba("#f4f7f6"),
  koiOrange: rgba("#e8661c"),
  koiDeep: rgba("#c24e0c"),
  fin: rgba("#d7e8f4"),
  eye: rgba("#17211e"),
  food: rgba("#8a4f1d"),
  foodLight: rgba("#d9893f"),
  // On the see-through page layer, shadows are see-through too
  softShadow: rgba("#0e304e", 60),
};
const KOI_COLORS = new Set([C.koiWhite, C.koiOrange, C.koiDeep, C.fin, C.eye]);

type Pad = { x: number; y: number; r: number; notch: number };
type Lotus = { x: number; y: number; s: number };
type Pellet = { x: number; y: number; born: number; eaten: boolean };
type Ripple = { x: number; y: number; born: number; size: number };
type Koi = {
  x: number;
  y: number;
  /** Heading in radians */
  a: number;
  turn: number;
  speed: number;
  cruise: number;
  len: number;
  seed: number;
  phase: number;
  tx: number;
  ty: number;
  retarget: number;
  food: Pellet | null;
  /** Until when it keeps darting away after a scare */
  scared: number;
};

export type PondOptions = {
  /** Draw water, lily pads and lotus (false = koi only, on a transparent layer) */
  scenery: boolean;
  seed?: number;
  koi?: number;
  /** curious: koi come to look at the pointer. shy: they dart away from it. */
  mood: "curious" | "shy";
};

const MAX_PELLETS = 8;
const RIPPLE_LIFE = 1.6;

export class Pond {
  w = 0;
  h = 0;
  t = 0;
  pointer: { x: number; y: number } | null = null;
  private koi: Koi[] = [];
  private pellets: Pellet[] = [];
  private ripples: Ripple[] = [];
  private pads: Pad[] = [];
  private lotus: Lotus[] = [];
  /** Per cell: 0 water, 1 pad or flower (koi pass under it), 2 water in a pad's shadow */
  private kind = new Uint8Array(0);
  private base = new Uint32Array(0);
  private nz = new Float32Array(0);
  private rand: () => number;
  /** Seconds before an uneaten crumb sinks: longer on the big page background, where koi swim further */
  private get foodLife() {
    return this.opts.scenery ? 14 : 20;
  }

  constructor(private opts: PondOptions) {
    this.rand = rng(opts.seed ?? 1);
  }

  /** Set the grid size, in art pixels */
  resize(w: number, h: number) {
    const first = this.w === 0;
    this.w = w;
    this.h = h;
    if (this.opts.scenery) this.buildScenery();
    if (first) {
      const count = this.opts.koi ?? clamp(Math.round((w * h) / (this.opts.scenery ? 3000 : 30000)), 1, 4);
      for (let i = 0; i < count; i++) this.koi.push(this.newKoi(i));
    } else {
      for (const k of this.koi) {
        k.x = clamp(k.x, 0, w);
        k.y = clamp(k.y, 0, h);
        this.pickTarget(k);
      }
    }
  }

  /** Drop food: koi nearby swim over to eat it */
  feed(x: number, y: number) {
    if (this.opts.scenery) {
      x = clamp(x, 1, this.w - 2);
      y = clamp(y, 1, this.h - 2);
    }
    if (this.pellets.length >= MAX_PELLETS) this.pellets.shift();
    // A pinch of food: two or three crumbs around the tap
    const n = 2 + Math.floor(this.rand() * 2);
    for (let i = 0; i < n; i++) {
      this.pellets.push({ x: x + (this.rand() - 0.5) * 4, y: y + (this.rand() - 0.5) * 3, born: this.t, eaten: false });
    }
    this.ripples.push({ x, y, born: this.t, size: 1 });
  }

  /** Advance the pond by dt seconds */
  step(dt: number) {
    this.t += dt;
    const { t } = this;
    for (const k of this.koi) {
      if (k.food?.eaten) k.food = null;
      if (!k.food) k.food = this.closestFood(k);

      let want = k.cruise;
      let maxTurn = 1.6;
      let tx = k.tx;
      let ty = k.ty;
      const p = this.pointer;
      const dp = p ? Math.hypot(p.x - k.x, p.y - k.y) : Infinity;

      if (k.food) {
        tx = k.food.x;
        ty = k.food.y;
        // Hurry over, then ease in so the mouth lands on the crumb instead of circling it
        const dHead = Math.hypot(tx - (k.x + Math.cos(k.a) * k.len * 0.45), ty - (k.y + Math.sin(k.a) * k.len * 0.45));
        want = clamp(dHead * 1.2, k.cruise * 0.6, k.cruise * 2.2);
        maxTurn = 2.4;
      } else if (this.opts.mood === "shy" && p && dp < k.len * 0.9 && t > k.scared - 0.6) {
        // Startled: dart straight away from the pointer
        k.scared = t + 1.2;
        k.tx = k.x + ((k.x - p.x) / (dp || 1)) * 60;
        k.ty = k.y + ((k.y - p.y) / (dp || 1)) * 60;
      } else if (this.opts.mood === "curious" && p && dp < 45) {
        // Curious: come and look (koi think a hand means food), then hover around it
        tx = p.x;
        ty = p.y;
        want = dp < k.len * 0.7 ? k.cruise * 0.5 : k.cruise * 1.4;
      }
      if (k.scared > t) {
        tx = k.tx;
        ty = k.ty;
        want = k.cruise * 4;
        maxTurn = 4;
      } else if (!k.food && Math.hypot(k.tx - k.x, k.ty - k.y) < 6) {
        this.pickTarget(k);
      } else if (t > k.retarget) {
        this.pickTarget(k);
      }

      // Head for the target, but keep a body's width from the other koi so they never merge
      let vx = tx - k.x;
      let vy = ty - k.y;
      const vl = Math.hypot(vx, vy) || 1;
      vx /= vl;
      vy /= vl;
      for (const o of this.koi) {
        if (o === k) continue;
        const ox = k.x - o.x;
        const oy = k.y - o.y;
        const d = Math.hypot(ox, oy);
        const room = (k.len + o.len) * 0.45;
        if (d > 0 && d < room) {
          const push = ((room - d) / room) * 2.5;
          vx += (ox / d) * push;
          vy += (oy / d) * push;
        }
      }
      const diff = wrap(Math.atan2(vy, vx) - k.a);
      const goal = clamp(diff * 2.2, -maxTurn, maxTurn);
      k.turn += (goal - k.turn) * Math.min(1, dt * 5);
      k.a = wrap(k.a + k.turn * dt);
      // Slow down for tight turns, like a real fish. Near food, almost stop and pivot until the
      // crumb is in front, or it would circle it forever.
      const target = k.food
        ? want * Math.max(0.12, Math.cos(Math.min(Math.abs(diff), Math.PI / 2)))
        : want * (1 - Math.min(0.6, Math.abs(diff) / 4));
      k.speed += (target - k.speed) * Math.min(1, dt * 2.5);
      k.x += Math.cos(k.a) * k.speed * dt;
      k.y += Math.sin(k.a) * k.speed * dt;
      k.phase += dt * (3 + k.speed * 0.7);

      if (k.food) {
        // The crumb is eaten if it's anywhere along the front half of the body (a gulp, not a peck)
        const fx = k.food.x - k.x;
        const fy = k.food.y - k.y;
        const along = clamp(fx * Math.cos(k.a) + fy * Math.sin(k.a), 0, k.len * 0.5);
        if (Math.hypot(fx - Math.cos(k.a) * along, fy - Math.sin(k.a) * along) < 3) {
          k.food.eaten = true;
          this.ripples.push({ x: k.food.x, y: k.food.y, born: t, size: 0.5 });
          k.food = null;
        }
      }
    }
    // Koi never overlap: if two bodies get too close, ease them apart
    for (let i = 0; i < this.koi.length; i++) {
      for (let j = i + 1; j < this.koi.length; j++) {
        const a = this.koi[i];
        const b = this.koi[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy) || 0.01;
        const min = (a.len + b.len) * 0.32;
        if (d < min) {
          const shift = Math.min((min - d) / 2, 12 * dt); // gentle, never a jump
          a.x -= (dx / d) * shift;
          a.y -= (dy / d) * shift;
          b.x += (dx / d) * shift;
          b.y += (dy / d) * shift;
        }
      }
    }
    this.pellets = this.pellets.filter((p) => !p.eaten && t - p.born < this.foodLife);
    this.ripples = this.ripples.filter((r) => t - r.born < RIPPLE_LIFE);
  }

  /** Draw the current frame into a w×h RGBA buffer */
  draw(buf: Uint32Array) {
    const { w, h, t, kind } = this;
    if (this.opts.scenery) {
      for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i++) {
          if (kind[i] !== 0) {
            buf[i] = this.base[i];
            continue;
          }
          // The light net on the water drifts, and the odd glint twinkles
          const net = Math.abs(Math.sin((x + y * 0.55 + t * 1.4) / 3.1) * Math.sin((x * 0.55 - y - t * 0.9) / 3.6));
          const n = this.nz[i];
          if (net < 0.06 && n > 0.35) buf[i] = n > 0.93 ? C.glint : C.ripple;
          else if (n > 0.99 && Math.floor(n * 5000 + t * 3) % 3 !== 0) buf[i] = C.glint;
          else buf[i] = this.base[i];
        }
      }
    } else {
      buf.fill(0);
    }
    for (const k of this.koi) this.drawKoi(buf, k, true);
    for (const k of this.koi) this.drawKoi(buf, k, false);
    for (const p of this.pellets) {
      const age = t - p.born;
      if (age > this.foodLife - 3 && Math.floor(age * 6) % 2 === 0) continue; // sinking: flickers out
      this.plot(buf, Math.floor(p.x), Math.floor(p.y), C.food);
      this.plot(buf, Math.floor(p.x), Math.floor(p.y) - 1, C.foodLight);
    }
    for (const r of this.ripples) {
      const age = t - r.born;
      const fade = age / RIPPLE_LIFE;
      this.ring(buf, r, 1 + age * 9 * r.size, fade, 0);
      if (age > 0.3) this.ring(buf, r, 1 + (age - 0.3) * 9 * r.size, fade, 1);
    }
  }

  // ─── Internals ────────────────────────────────────────────────

  private newKoi(i: number): Koi {
    const r = this.rand;
    const small = Math.min(1, Math.min(this.w, this.h) / 64);
    const len = (18 + r() * 8) * (this.opts.scenery ? small : 1);
    const k: Koi = {
      x: r() * this.w,
      y: r() * this.h,
      a: r() * Math.PI * 2,
      turn: 0,
      speed: 0,
      cruise: (this.opts.scenery ? 4 : 6) + r() * 3,
      len,
      seed: i + Math.floor(r() * 5),
      phase: r() * 10,
      tx: 0,
      ty: 0,
      retarget: 0,
      food: null,
      scared: 0,
    };
    this.pickTarget(k);
    return k;
  }

  private pickTarget(k: Koi) {
    const m = Math.min(10, this.w * 0.15, this.h * 0.25);
    k.tx = m + this.rand() * (this.w - 2 * m);
    k.ty = m + this.rand() * (this.h - 2 * m);
    k.retarget = this.t + 6 + this.rand() * 9;
  }

  /** Nearest crumb no other koi is already after (one koi per crumb, so they spread out) */
  private closestFood(k: Koi): Pellet | null {
    let best: Pellet | null = null;
    let bestD = Infinity;
    for (const p of this.pellets) {
      if (p.eaten || this.koi.some((o) => o !== k && o.food === p)) continue;
      const d = Math.hypot(p.x - k.x, p.y - k.y);
      if (d < bestD) {
        best = p;
        bestD = d;
      }
    }
    return best;
  }

  private plot(buf: Uint32Array, x: number, y: number, c: number) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = y * this.w + x;
    if (this.opts.scenery && this.kind[i] === 1) return; // under a lily pad
    buf[i] = c;
  }

  /** A ripple ring, drawn pixel by pixel; it breaks up as it fades */
  private ring(buf: Uint32Array, r: Ripple, rad: number, fade: number, salt: number) {
    const steps = Math.max(10, Math.ceil(Math.PI * 2 * rad * 1.2));
    const color = this.opts.scenery ? C.glint : rgba("#ffffff", Math.round(170 * (1 - fade)));
    for (let s = 0; s < steps; s++) {
      if (noise(s, Math.floor(r.born * 1000) + salt, 5) < fade) continue;
      const ang = (s / steps) * Math.PI * 2;
      this.plot(buf, Math.round(r.x + Math.cos(ang) * rad), Math.round(r.y + Math.sin(ang) * rad * 0.85), color);
    }
  }

  private drawKoi(buf: Uint32Array, k: Koi, shadow: boolean) {
    const reach = k.len * 0.8 + 5;
    const x0 = Math.max(0, Math.floor(k.x - reach));
    const x1 = Math.min(this.w - 1, Math.ceil(k.x + reach));
    const y0 = Math.max(0, Math.floor(k.y - reach));
    const y1 = Math.min(this.h - 1, Math.ceil(k.y + reach));
    const ca = Math.cos(k.a);
    const sa = Math.sin(k.a);
    const ox = shadow ? 1 : 0;
    const oy = shadow ? 2 : 0;
    const shadowColor = this.opts.scenery ? C.shadow : C.softShadow;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * this.w + x;
        if (this.opts.scenery && this.kind[i] === 1) continue; // under a lily pad
        const dx = x + 0.5 - ox - k.x;
        const dy = y + 0.5 - oy - k.y;
        const c = koiPixel(k, dx * ca + dy * sa, -dx * sa + dy * ca);
        if (c === 0) continue;
        if (!shadow) buf[i] = c;
        else if (!KOI_COLORS.has(buf[i])) buf[i] = shadowColor; // no shadow on top of another koi
      }
    }
  }

  /** Same pond for the same size: lily pads (some in flower) on dithered water */
  private buildScenery() {
    const { w, h } = this;
    const r = rng((this.opts.seed ?? 1) * 7919);
    const rMax = clamp(Math.min(w, h) / 6, 3, 10);
    const rMin = Math.max(2.5, rMax * 0.45);
    const pads: Pad[] = [];
    const want = clamp(Math.round((w * h) / 650), 3, 16);
    for (let tries = 0; tries < 300 && pads.length < want; tries++) {
      const pad = { x: r() * w, y: r() * h, r: rMin + r() * (rMax - rMin), notch: r() * Math.PI * 2 };
      if (pads.some((o) => Math.hypot(o.x - pad.x, o.y - pad.y) < o.r + pad.r + 3)) continue;
      pads.push(pad);
    }
    this.pads = pads;
    this.lotus = pads.filter((p) => p.r >= 6.5 && r() < 0.6).map((p) => ({ x: p.x + 1.5, y: p.y - 1, s: p.r * 0.62 }));

    const n = w * h;
    this.kind = new Uint8Array(n);
    this.base = new Uint32Array(n);
    this.nz = new Float32Array(n);
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        this.nz[i] = noise(x, y);
        const solid = this.lotusColor(x, y) ?? this.padColor(x, y);
        if (solid !== undefined) {
          this.kind[i] = 1;
          this.base[i] = solid;
        } else if (this.pads.some((p) => Math.hypot(x - p.x - 1, y - p.y - 1.5) < p.r)) {
          this.kind[i] = 2;
          this.base[i] = C.shadow;
        } else {
          // Deeper and shallower patches, with a checkerboard dither where they meet
          const depth = Math.sin(x / 17 + 1) + Math.cos(y / 11) + Math.sin((x + y) / 23);
          this.base[i] =
            depth < -0.8
              ? C.deep
              : depth > 1.2
                ? C.shallow
                : (x + y) % 2 === 0 && Math.abs(depth + 0.8) < 0.15
                  ? C.deep
                  : (x + y) % 2 === 0 && Math.abs(depth - 1.2) < 0.15
                    ? C.shallow
                    : C.water;
        }
      }
    }
  }

  private padColor(x: number, y: number): number | undefined {
    for (const { x: cx, y: cy, r, notch } of this.pads) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);
      if (d >= r) continue;
      const a = wrap(Math.atan2(dy, dx) - notch);
      if (Math.abs(a) < 0.32 && d > 1) return undefined; // the notch shows water
      if (d > r - 1) return C.padEdge;
      if (Math.abs(a) < 0.5 || (Math.abs(Math.abs(a) - 1.6) < 0.12 && d > 2)) return C.padDark; // veins
      if (dx + dy < -r * 0.6) return C.padLight; // lit from the top left
      return noise(x, y, 3) > 0.85 ? C.padDark : C.pad;
    }
    return undefined;
  }

  private lotusColor(x: number, y: number): number | undefined {
    for (const { x: cx, y: cy, s } of this.lotus) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);
      if (d < s * 0.32) return d < s * 0.18 ? C.centerDark : C.center;
      const petal = s * (0.72 + 0.28 * Math.abs(Math.cos(Math.atan2(dy, dx) * 3)));
      if (d < petal) {
        if (d > petal - 0.9) return C.petalEdge;
        return dx + dy > s * 0.4 ? C.petalShade : C.petal;
      }
    }
    return undefined;
  }
}

/** Colour of one koi pixel at body coordinates (u forward, v sideways), or 0 for none */
function koiPixel(k: Koi, u: number, v: number): number {
  const len = k.len;
  const t = (u + len / 2) / len; // 0 at the tail end of the body, 1 at the nose
  if (t > 1.02 || t < -0.32) return 0;
  // Swimming wave grows toward the tail; turning curves the body (gently, so it never folds)
  const tail = Math.max(0, 1 - t);
  const sway = Math.pow(tail, 1.6) * 1.7 * Math.sin(k.phase - t * 4.5) - clamp(k.turn, -1.2, 1.2) * 1.4 * tail * tail;
  const dv = v - sway;
  const girth = Math.max(0.72, len / 26);
  if (t >= 0 && t <= 1) {
    const half = (3.6 * Math.sin(Math.PI * Math.pow(t, 0.7)) + 0.4) * girth;
    if (Math.abs(dv) < half) {
      if (t > 0.84 && t < 0.91 && Math.abs(Math.abs(dv) - (half - 0.9)) < 0.5) return C.eye;
      if (t > 0.78) return t > 0.95 ? C.koiWhite : C.koiOrange; // orange head cap
      const blob = Math.sin(u * 0.7 + k.seed * 2) + Math.cos(dv * 0.9 + t * 6 + k.seed);
      if (blob > 0.9) return C.koiDeep;
      if (blob > 0.3) return C.koiOrange;
      return C.koiWhite;
    }
    // Pectoral fins, paddling
    const flap = 1 + Math.sin(k.phase * 0.8) * 0.8;
    if (t > 0.55 && t < 0.72 && Math.abs(dv) < half + 2 + flap) return C.fin;
    return 0;
  }
  // Tail fin fans out behind the body
  if (Math.abs(dv) < -t * len * 0.55 + 0.5) {
    return noise(Math.round(u), Math.round(dv), 7) > 0.7 ? C.koiOrange : C.fin;
  }
  return 0;
}
