// A pad to draw on, in the box where a spark is written. It floats over the map: near an edge it makes room, up to the edge of the window, and
// what is already drawn stays where it is under the hand. Put away, it closes in around the ink and goes along with the words as a picture.
export type Point = [x: number, y: number];
export type Stroke = Point[];
interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}
/** black on white, whatever the light: Claude is shown it so, and the page turns it when it is dark */
const INK = "#111",
  WIDE = 2.6,
  /** how near the edge a line may come before the pad makes room, and what is left around the ink in the end */ NEAR = 26,
  AROUND = 14,
  LEAST = { w: 72, h: 40 };

/** a line as it was drawn, without the corners a hand doesn't make */
export function smooth(s: Stroke): string {
  const at = (p: Point) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  if (s.length < 2) return `M${at(s[0])}h.01`;
  let d = `M${at(s[0])}`;
  for (let i = 1; i < s.length - 1; i++) d += `Q${at(s[i])} ${at([(s[i][0] + s[i + 1][0]) / 2, (s[i][1] + s[i + 1][1]) / 2])}`;
  return d + `L${at(s.at(-1)!)}`;
}
/** the ink and a little around it */
export function trimmed(l: Stroke[]): Box {
  const x = l.flatMap((s) => s.map((p) => p[0])),
    y = l.flatMap((s) => s.map((p) => p[1])),
    span = (v: number[], least: number): [number, number] => {
      let a = v.reduce((m, n) => Math.min(m, n), Infinity) - AROUND,
        b = v.reduce((m, n) => Math.max(m, n), -Infinity) + AROUND;
      const more = Math.max(0, least - (b - a)) / 2;
      return [Math.floor(a - more), Math.ceil(b + more)];
    },
    [l0, r] = span(x, LEAST.w),
    [t, b] = span(y, LEAST.h);
  return { l: l0, t, r, b };
}
/** what was drawn, as a picture: large enough to stay sharp when it is opened, and small, to be seen beside the words */
export function inked(l: Stroke[]) {
  const box = trimmed(l),
    w = box.r - box.l,
    h = box.b - box.t,
    draw = (k: number) => {
      const c = document.createElement("canvas");
      c.width = Math.round(w * k);
      c.height = Math.round(h * k);
      const g = c.getContext("2d")!;
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      g.setTransform(k, 0, 0, k, -box.l * k, -box.t * k);
      g.strokeStyle = INK;
      g.lineWidth = WIDE;
      g.lineCap = g.lineJoin = "round";
      for (const s of l) g.stroke(new Path2D(smooth(s)));
      return c;
    },
    blob = new Promise<Blob>((ok, no) =>
      draw(Math.min(3, 1600 / Math.max(w, h))).toBlob((b) => (b ? ok(b) : no(new Error("no picture"))), "image/png"),
    );
  blob.catch(() => {}); // (whoever sends it hears of it)
  return { blob, small: draw(Math.min(2, 320 / Math.max(w, h))), wide: w };
}

export interface Pad {
  readonly on: boolean;
  readonly strokes: Stroke[];
  open(with_?: Stroke[]): void;
  /** put away; what was drawn */ close(): Stroke[];
  undo(): void;
  clear(): void;
}
/** `form` holds the pad and stands anywhere in the window; `changed` hears of each line */
export function pad(form: HTMLElement, el: HTMLElement, changed: () => void): Pad {
  const svg = el.querySelector("svg")!,
    path = svg.querySelector("path")!;
  let box: Box = { l: 0, t: 0, r: 0, b: 0 },
    strokes: Stroke[] = [],
    before: Stroke[][] = [],
    k = 1,
    hand: number | null = null;
  const EDGE = 12;
  /** the pad as large as its box, and the form where the ink stays in its place. `dx`, `dy`: how far the box has grown to the left and up */
  function show(dx = 0, dy = 0) {
    const r = form.getBoundingClientRect();
    el.style.width = (box.r - box.l) * k + "px";
    el.style.height = (box.b - box.t) * k + "px";
    svg.setAttribute("viewBox", `${box.l} ${box.t} ${box.r - box.l} ${box.b - box.t}`);
    path.setAttribute("d", strokes.map(smooth).join(""));
    if (dx || dy) put(r.x - dx * k, r.y - dy * k);
  }
  const put = (x: number, y: number) => {
    form.style.left = x + "px";
    form.style.top = y + "px";
  };
  /** all of it in the window: seen smaller if it must be, and moved as little as it takes */
  function fit() {
    const w = box.r - box.l,
      h = box.b - box.t;
    k = 1;
    show();
    const r = form.getBoundingClientRect(),
      over = { w: r.width - w, h: r.height - h };
    k = Math.min(1, (innerWidth - 2 * EDGE - over.w) / w, (innerHeight - 2 * EDGE - over.h) / h);
    if (k < 1) show();
    const n = form.getBoundingClientRect();
    put(Math.max(EDGE, Math.min(innerWidth - EDGE - n.width, n.x)), Math.max(EDGE, Math.min(innerHeight - EDGE - n.height, n.y)));
  }
  const at = (e: PointerEvent): Point => {
    const r = el.getBoundingClientRect();
    return [box.l + (e.clientX - r.x) / k, box.t + (e.clientY - r.y) / k];
  };
  /** one point more; the pad makes room for it, as far as the window goes */
  function add([x, y]: Point) {
    const r = form.getBoundingClientRect(),
      room = {
        l: Math.max(0, r.left - EDGE) / k,
        t: Math.max(0, r.top - EDGE) / k,
        r: Math.max(0, innerWidth - EDGE - r.right) / k,
        b: Math.max(0, innerHeight - EDGE - r.bottom) / k,
      },
      more = {
        l: Math.min(room.l, Math.max(0, box.l + NEAR - x)),
        t: Math.min(room.t, Math.max(0, box.t + NEAR - y)),
        r: Math.min(room.r, Math.max(0, x - box.r + NEAR)),
        b: Math.min(room.b, Math.max(0, y - box.b + NEAR)),
      };
    box = { l: box.l - more.l, t: box.t - more.t, r: box.r + more.r, b: box.b + more.b };
    const in_ = 3,
      p: Point = [Math.max(box.l + in_, Math.min(box.r - in_, x)), Math.max(box.t + in_, Math.min(box.b - in_, y))],
      s = strokes.at(-1)!,
      was = s.at(-1);
    if (!was || Math.hypot(p[0] - was[0], p[1] - was[1]) >= 1.2) s.push(p);
    show(more.l, more.t);
  }
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault(); // (no text is chosen, and the words don't take the keyboard)
    el.focus({ preventScroll: true });
    if (e.button || hand !== null) return;
    hand = e.pointerId;
    el.setPointerCapture(hand);
    before.push(strokes);
    strokes = [...strokes, []];
    add(at(e));
    changed();
  });
  el.addEventListener("pointermove", (e) => {
    if (e.pointerId !== hand) return;
    // (all the points since the last picture, or a quick curve gets corners. Where they are is reckoned before the pad grows)
    const l = e.getCoalescedEvents?.() ?? [];
    for (const p of (l.length ? l : [e]).map(at)) add(p);
  });
  for (const n of ["pointerup", "pointercancel"] as const)
    el.addEventListener(n, (e) => {
      if (e.pointerId === hand) hand = null;
    });
  addEventListener("resize", () => {
    if (!el.hidden) fit();
  });
  const set = (l: Stroke[]) => {
    strokes = l;
    show();
    changed();
  };
  return {
    get on() {
      return !el.hidden;
    },
    get strokes() {
      return strokes;
    },
    open(l = []) {
      strokes = l;
      before = [];
      hand = null;
      el.hidden = false;
      // (as wide as the box it stands in; what was drawn before has room around it again)
      const phone = innerWidth <= 640,
        w = (phone ? innerWidth - 2 * EDGE : 330) - 18,
        h = Math.max(200, Math.min(280, innerHeight * 0.32)),
        ink = l.length ? trimmed(l) : null,
        [x, y] = ink ? [(ink.l + ink.r) / 2, (ink.t + ink.b) / 2] : [0, 0],
        [a, c] = [Math.max(w, ink ? ink.r - ink.l + 24 : 0) / 2, Math.max(h, ink ? ink.b - ink.t + 24 : 0) / 2];
      box = { l: x - a, t: y - c, r: x + a, b: y + c };
      fit();
      // (on a phone it stands where a hand has room on both sides of it)
      if (phone) {
        const r = form.getBoundingClientRect();
        put(r.x, Math.max(EDGE, (innerHeight - r.height) * 0.6));
      }
      el.focus({ preventScroll: true });
      changed();
    },
    close() {
      el.hidden = true;
      hand = null;
      return strokes;
    },
    undo() {
      if (hand === null && before.length) set(before.pop()!);
    },
    clear() {
      if (hand !== null || !strokes.length) return;
      before.push(strokes);
      set([]);
    },
  };
}
