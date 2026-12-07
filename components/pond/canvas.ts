// Runs a Pond on a <canvas>: one canvas pixel per pond cell (CSS scales it up, pixelated),
// about 30 frames a second, and only while it is on screen. Respects reduced motion.
import type { Pond } from "./engine";

const FRAME = 1 / 30;

export class PondCanvas {
  readonly reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private ctx: CanvasRenderingContext2D | null;
  private img: ImageData | null = null;
  private buf: Uint32Array | null = null;
  private raf = 0;
  private last = 0;
  private running = false;
  private visible = false;

  constructor(
    private canvas: HTMLCanvasElement,
    readonly pond: Pond,
  ) {
    this.ctx = canvas.getContext("2d");
  }

  /** Set the grid size (in art pixels) */
  setSize(w: number, h: number) {
    if (!this.ctx || (w === this.canvas.width && h === this.canvas.height && this.img)) return;
    this.canvas.width = w;
    this.canvas.height = h;
    this.pond.resize(w, h);
    this.img = this.ctx.createImageData(w, h);
    this.buf = new Uint32Array(this.img.data.buffer);
    this.paint();
    this.start();
  }

  setVisible(v: boolean) {
    this.visible = v;
    if (v) this.start();
    else this.stop();
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private start() {
    if (this.running || this.reduced || !this.visible || !this.img) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private paint() {
    if (!this.ctx || !this.img || !this.buf) return;
    this.pond.draw(this.buf);
    this.ctx.putImageData(this.img, 0, 0);
  }

  private tick = (now: number) => {
    if (!this.running) return;
    const dt = (now - this.last) / 1000;
    if (dt >= FRAME) {
      this.last = now;
      this.pond.step(Math.min(dt, 0.1)); // after a pause, don't let koi teleport
      this.paint();
    }
    this.raf = requestAnimationFrame(this.tick);
  };
}
