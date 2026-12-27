// The ground: a field of dots that grow where things stand out, as in a halftone.
export interface Hill {
  x: number;
  y: number;
  w: number;
  h: number;
  up: number;
}
/** words, or a picture, and how far around them the ground stays low */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  rx: number;
  ry: number;
}
export interface Cam {
  x: number;
  y: number;
  z: number;
}
type Lift = { x: number; y: number; k: number } | null;
const FINE = 6.2; // (dots stand this far apart on screen, up to twice that, whatever the zoom)

const WAY = 2.1; // (and this many dots beside a line stay low)
const smooth = (a: number, b: number, x: number) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
/**
 * How high a dot may be, so far (sideways, up or down) from the words: nothing around them, then over a short edge as high as it likes.
 * A ceiling, not a mask: a dot near the words is smaller and fainter, but always whole.
 */
export const ceiling = (dx: number, dy: number, rx: number, ry: number) => {
  const out = smooth(0.3, 1, Math.hypot(dx / rx, dy / ry));
  return out >= 1 ? 9 : 0.9 * out * out;
};
/** points along a line drawn with M, L, Q and C, about `by` apart */
export function trace(d: string, by = 4): number[] {
  const out: number[] = [];
  let x = 0,
    y = 0;
  for (const [, c, rest] of d.matchAll(/([MLQC])([^MLQC]*)/g)) {
    const p = (rest.match(/-?[\d.]+/g) ?? []).map(Number);
    if (c === "M") {
      [x, y] = p;
      continue;
    }
    const q = [x, y, ...p],
      n = q.length / 2 - 1;
    let long = 0;
    for (let i = 0; i < n; i++) long += Math.hypot(q[i * 2 + 2] - q[i * 2], q[i * 2 + 3] - q[i * 2 + 1]);
    const steps = Math.max(1, Math.ceil(long / by));
    for (let s = 0; s <= steps; s++) {
      // (between its points, and between those, until one is left)
      const r = [...q],
        k = s / steps;
      for (let m = n; m > 0; m--) for (let i = 0; i < m * 2; i++) r[i] += (r[i + 2] - r[i]) * k;
      out.push(r[0], r[1]);
    }
    [x, y] = p.slice(-2);
  }
  return out;
}

export class Ground {
  /** points along the lines between things, on the map: the ground keeps a narrow way free for them */
  ways: number[] = [];
  private f = new Float32Array(0);
  private nx = 0;
  private ny = 0;
  private x0 = 0;
  private y0 = 0;
  private cell = 20;
  private c: CanvasRenderingContext2D;
  private ink = "0,0,0";
  constructor(private el: HTMLCanvasElement) {
    this.c = el.getContext("2d")!;
    this.tone();
    matchMedia("(prefers-color-scheme:dark)").addEventListener("change", () => this.tone());
  }
  tone() {
    this.ink = (getComputedStyle(this.el).color.match(/[\d.]+/g) ?? ["0", "0", "0"]).slice(0, 3).join(",");
  }

  /** how high the ground is, reckoned once on a coarse grid and read from there */
  raise(hills: Hill[]) {
    const high = hills.filter((h) => h.up > 0.2);
    if (!high.length) {
      this.nx = 0;
      return;
    }
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const h of high) {
      x0 = Math.min(x0, h.x - h.w / 2 - 320);
      x1 = Math.max(x1, h.x + h.w / 2 + 320);
      y0 = Math.min(y0, h.y - h.h / 2 - 320);
      y1 = Math.max(y1, h.y + h.h / 2 + 320);
    }
    const cell = Math.max(20, Math.sqrt(((x1 - x0) * (y1 - y0)) / 24000)),
      nx = Math.ceil((x1 - x0) / cell) + 1,
      ny = Math.ceil((y1 - y0) / cell) + 1,
      f = new Float32Array(nx * ny);
    for (const h of high) {
      const s = 62 + h.up * 17,
        a = h.w * 0.3,
        c = h.h * 0.3,
        r = s * 2.6,
        i0 = Math.max(0, Math.floor((h.x - a - r - x0) / cell)),
        i1 = Math.min(nx - 1, Math.ceil((h.x + a + r - x0) / cell)),
        j0 = Math.max(0, Math.floor((h.y - c - r - y0) / cell)),
        j1 = Math.min(ny - 1, Math.ceil((h.y + c + r - y0) / cell));
      for (let j = j0; j <= j1; j++) {
        const dy = Math.max(0, Math.abs(y0 + j * cell - h.y) - c) / s;
        for (let i = i0; i <= i1; i++) {
          const dx = Math.max(0, Math.abs(x0 + i * cell - h.x) - a) / s;
          f[j * nx + i] += h.up * Math.exp(-(dx * dx + dy * dy));
        }
      }
    }
    Object.assign(this, { f, nx, ny, x0, y0, cell });
  }
  private at(x: number, y: number) {
    const u = (x - this.x0) / this.cell,
      v = (y - this.y0) / this.cell,
      i = Math.floor(u),
      j = Math.floor(v);
    if (i < 0 || j < 0 || i >= this.nx - 1 || j >= this.ny - 1) return 0;
    const a = u - i,
      b = v - j,
      k = j * this.nx + i,
      f = this.f;
    return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + this.nx] * (1 - a) + f[k + this.nx + 1] * a) * b;
  }

  /** how high it is there now: `t` lets the ground breathe, `lift` raises it under a pointer */
  private high(wx: number, wy: number, x: number, y: number, t: number, lift: Lift) {
    let h = this.at(wx, wy);
    if (t) h *= 1 + 0.07 * Math.sin(wx * 0.006 + t) * Math.cos(wy * 0.007 - t * 0.7);
    if (lift) {
      const dx = (x - lift.x) / 85,
        dy = (y - lift.y) / 85,
        d = dx * dx + dy * dy;
      if (d < 5) h += 1.25 * lift.k * Math.exp(-d);
    }
    return h;
  }

  /** how high each dot on the screen may be, for the words and the lines near it */
  private room(clear: Rect[], cam: Cam, gap: number, i0: number, j0: number, nx: number, ny: number) {
    const room = new Float32Array(nx * ny).fill(9);
    for (const r of clear) {
      const a = Math.max(0, Math.floor((r.x - r.rx - cam.x) / gap) - i0),
        b = Math.min(nx - 1, Math.ceil((r.x + r.w + r.rx - cam.x) / gap) - i0),
        d = Math.max(0, Math.floor((r.y - r.ry - cam.y) / gap) - j0),
        e = Math.min(ny - 1, Math.ceil((r.y + r.h + r.ry - cam.y) / gap) - j0);
      for (let j = d; j <= e; j++) {
        const y = cam.y + (j + j0) * gap,
          dy = Math.max(r.y - y, y - r.y - r.h, 0);
        for (let i = a; i <= b; i++) {
          const x = cam.x + (i + i0) * gap,
            m = ceiling(Math.max(r.x - x, x - r.x - r.w, 0), dy, r.rx, r.ry),
            k = j * nx + i;
          if (m < room[k]) room[k] = m;
        }
      }
    }
    const { ways } = this;
    let px = Infinity,
      py = 0;
    for (let n = 0; n < ways.length; n += 2) {
      // (in dots: which are next to this point)
      const u = (ways[n] * cam.z) / gap - i0,
        v = (ways[n + 1] * cam.z) / gap - j0;
      if (u < -1 || v < -1 || u > nx || v > ny || Math.abs(u - px) + Math.abs(v - py) < 0.3) continue;
      px = u;
      py = v;
      for (let j = Math.max(0, Math.ceil(v - WAY)); j <= Math.min(ny - 1, v + WAY); j++)
        for (let i = Math.max(0, Math.ceil(u - WAY)); i <= Math.min(nx - 1, u + WAY); i++) {
          const m = ceiling(i - u, j - v, WAY, WAY),
            k = j * nx + i;
          if (m < room[k]) room[k] = m;
        }
    }
    return room;
  }

  /** `clear` are the words on screen: the ground makes room for them. */
  draw(cam: Cam, clear: Rect[], t = 0, lift: Lift = null) {
    const { el, c } = this,
      dpr = Math.min(2, devicePixelRatio || 1),
      W = innerWidth,
      H = innerHeight;
    if (el.width !== Math.round(W * dpr) || el.height !== Math.round(H * dpr)) {
      el.width = Math.round(W * dpr);
      el.height = Math.round(H * dpr);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    if (!this.nx) return;
    // dots belong to the map, not the screen. Going out, every other one shrinks away, so the grain stays even
    const lv = Math.ceil(Math.log2(FINE / cam.z)),
      step = 2 ** lv,
      gap = step * cam.z,
      thin = Math.min(1, Math.max(0, (gap / FINE - 1) * 6)),
      i0 = Math.ceil(-cam.x / gap),
      j0 = Math.ceil(-cam.y / gap),
      nx = Math.floor((W - cam.x) / gap) - i0 + 1,
      ny = Math.floor((H - cam.y) / gap) - j0 + 1;
    if (nx <= 0 || ny <= 0) return;
    const room = this.room(clear, cam, gap, i0, j0, nx, ny),
      paths = Array.from({ length: 8 }, () => [] as number[]),
      grow = Math.min(1.35, Math.max(1, gap / FINE));
    for (let j = 0; j < ny; j++) {
      const y = cam.y + (j + j0) * gap,
        wy = (j + j0) * step,
        oddY = (j + j0) & 1;
      for (let i = 0; i < nx; i++) {
        const m = room[j * nx + i];
        if (m < 0.035) continue;
        const x = cam.x + (i + i0) * gap;
        let v = 1 - Math.exp(-this.high((i + i0) * step, wy, x, y, t, lift) / 2.6);
        if (v < 0.035) continue;
        v = Math.min(v, m);
        const s = oddY || (i + i0) & 1 ? thin : 1,
          r = (0.32 + v * 1.6) * grow * s;
        if (r < 0.2) continue;
        paths[Math.min(7, Math.floor(v * 8))].push(x, y, r);
      }
    }
    paths.forEach((p, q) => {
      if (!p.length) return;
      c.fillStyle = `rgba(${this.ink},${(0.1 + q * 0.045).toFixed(3)})`;
      c.beginPath();
      for (let n = 0; n < p.length; n += 3) {
        c.moveTo(p[n] + p[n + 2], p[n + 1]);
        c.arc(p[n], p[n + 1], p[n + 2], 0, 6.2832);
      }
      c.fill();
    });
  }
}
