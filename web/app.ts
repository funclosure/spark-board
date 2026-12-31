// The page: watch the board grow, look closer, say something about any part of it.
import {
  ago,
  alone,
  asked as putTo,
  atLines,
  glance,
  leaves,
  lineOn,
  linesIn,
  linesOf,
  plainly,
  replay,
  sheets,
  stamp,
  unread,
  type Board,
  type Body,
  type Entry,
  type Leaf,
  type Lines,
  type Thing,
} from "../src/core.ts";
import { Atlas, chart, cut, LEAD, PAD, reach, sizeOf, start, TYPE, undoneIn, type Spot } from "../src/map.ts";
import { ties } from "../src/salience.ts";
import { brief, cards, esc, full, guessed, named, nodes, places, rich, shows, sketch, thread } from "./draw.ts";
import { help } from "./help.ts";
import { picker, roll, type Desk } from "./names.ts";
import { inked, pad as drawingPad, type Stroke } from "./pad.ts";
import { home, type Heard } from "./home.ts";
import { Ground, trace, type Hill } from "./land.ts";
import { viewer } from "./viewer.ts";

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T,
  W = window as any;
const stage = $("#stage"),
  world = $("#world"),
  things = $("#things"),
  hand = $("#hand"),
  panel = $("#panel"),
  menu = $("#menu"),
  time = $("#time"),
  hint = $("#hint"),
  body = document.body;
const query = new URLSearchParams(location.search),
  still = query.has("still"),
  watching = query.has("watch"),
  name = home.name;
places.home = home;
if (still) body.classList.add("still");
document.title = name + " · Board";
$("#name").textContent = name;

let log: Entry[] = [],
  people: string[] = [],
  /** the page they are on; "" is the first */ leaf = home.leaf(),
  /** the map of that page. `board` is all of it, whichever page they look at */ atlas = new Atlas([], leaf),
  board: Board = atlas.board,
  newFrom = Infinity,
  sel: string | null = null,
  upTo: number | null = null,
  follow = true,
  first = true,
  ears = "",
  on = new Map<string, string>(); // (by name, and a thing may well be called "constructor")
/** a thing as this page shows it: the line of another page has nothing hanging from it, and no drawing */
const here = (id: string) => atlas.seen.things.get(id);
const els = new Map<
  string,
  { el: HTMLElement; html: string; cls: string; off: boolean; dot: boolean; from: string; fit: number; snug?: Snug }
>();
/** where its words are in the box that map.ts reckoned for them: left, top, right and bottom, as this screen draws the letters */
type Snug = [number, number, number, number];
const narrow = () => innerWidth <= 640;

/** a thing someone has in their hand, with all that hangs from it. The map itself isn't touched: it follows from the log alone, and must stay everyone's */
interface Held {
  id: string;
  ids: Set<string>;
  /** where they have it */ x: number;
  y: number;
  dx: number;
  dy: number;
  /** where the hand took it */ from: { x: number; y: number };
  /** (taken off a card, it keeps the size it had there) */ w?: number;
  h?: number;
}
let held: Held | null = null,
  /** let go, and on its way to the log */ landing: Held | null = null;

// ---- what is gathered under a thing, opened: its words on a card over the map, which itself stays as it is
const fan = { of: "", at: new Map<string, Spot>(), box: { x: 0, y: 0, w: 0, h: 0 } };
/** the row of dots under the pointer */
let peek = "";
/** what is under a thing, one below the other, in columns when there is much of it; the words as large as `g` makes them */
function layFan(of: string, g: number) {
  const a = atlas.spots.get(of),
    at = new Map<string, Spot>(),
    box = { x: 0, y: 0, w: 0, h: 0 };
  if (!a?.row) return { at, box };
  const ids = [...atlas.spots].filter(([, s]) => s.in === of).sort(([, p], [, q]) => p.y - q.y || p.x - q.x),
    all = ids.map(([id]) => {
      let deep = 0;
      for (let p = board.things.get(id)!.parent; p && p !== of; p = board.things.get(p)!.parent) deep++;
      return { id, in: Math.min(deep, 4) * 14, ...sizeOf(board, board.things.get(id)!, 0, 2) };
    }),
    tall = Math.max((free().h * 0.6) / cam.z, Math.sqrt(all.reduce((n, q) => n + q.h * (q.w + q.in), 0)) * g * 0.9),
    pad = 6 * g;
  box.x = a.x - a.w / 2 - pad;
  box.y = a.y + a.h / 2 - a.row + 4;
  let x = box.x + pad,
    y = box.y + pad,
    wide = 0;
  for (const q of all) {
    if (wide && y + q.h * g > box.y + tall) {
      x += wide + pad * 2;
      y = box.y + pad;
      wide = 0;
    }
    at.set(q.id, { x: x + q.in * g + q.w / 2, y: y + q.h / 2, w: q.w, h: q.h, tier: 0, dir: 1, in: of });
    y += q.h * g;
    wide = Math.max(wide, (q.w + q.in) * g);
    box.w = Math.max(box.w, x + wide + pad - box.x);
    box.h = Math.max(box.h, y + pad - box.y);
  }
  return { at, box };
}
/** taken, and moved */
const inHand = (h: Held) => Math.hypot(h.x - h.from.x, h.y - h.from.y) >= 0.5;
/** opens the one that is looked at, closes the one before */
function fanOut() {
  const s = sel ? atlas.spots.get(sel) : undefined,
    a =
      still || (held && inHand(held) && atlas.spots.get(held.id)?.in)
        ? ""
        : (peek && atlas.spots.get(peek)?.row ? peek : "") || (s?.in ?? (s?.row ? sel! : ""));
  const was = [...fan.at.keys()];
  fan.of = a;
  Object.assign(fan, layFan(a, grow(0)));
  for (const id of was) if (!fan.at.has(id)) seat(id);
  for (const id of fan.at.keys()) seat(id);
  const card = $("#fan");
  card.hidden = !a;
  if (!a) return;
  card.style.transform = `translate(${fan.box.x}px,${fan.box.y}px)`;
  card.style.width = fan.box.w + "px";
  card.style.height = fan.box.h + "px";
}

// ---- the camera. Far off, what stands out keeps a size you can read, and the rest steps back, as on a map
const cam = { x: 0, y: 0, z: 1 },
  LEAST = [10.5, 11, 12, 14, 20];
let flying = 0,
  seenZ = 0,
  order: { id: string; s: Spot; w: number; h: number }[] = [];
// (`cam` is where the camera is going, `view` where it is)
const view = { x: 0, y: 0, z: 1 };
function place(fly = false, now = false) {
  cancelAnimationFrame(flying);
  const was = { ...view },
    t0 = performance.now();
  if (fly && !still && !matchMedia("(prefers-reduced-motion:reduce)").matches) {
    const go = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / 520)),
        e = 1 - (1 - k) ** 3.4,
        z = was.z * (cam.z / was.z) ** e,
        m = Math.abs(cam.z - was.z) < 1e-4 ? e : (z - was.z) / (cam.z - was.z);
      view.z = z;
      view.x = was.x + (cam.x - was.x) * m;
      view.y = was.y + (cam.y - was.y) * m;
      carry();
      if (k < 1) flying = requestAnimationFrame(go);
      else flying = 0;
    };
    flying = requestAnimationFrame(go);
  } else {
    Object.assign(view, cam);
    flying = 0;
    carry();
  }
  if (cam.z === seenZ) return;
  seenZ = cam.z;
  if (fly || still || now) return thin();
  // (while zooming, the GPU carries the map; which names show is worked out a few times a second and once more at rest)
  world.classList.add("moving");
  clearTimeout(resting);
  resting = window.setTimeout(() => {
    world.classList.remove("moving");
    thin();
  }, 130);
  if (performance.now() - sorted > 110) thin();
}
const carry = () => {
  world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`;
  dots();
};
let resting = 0,
  sorted = 0;
const said = new Map<string, string>(),
  put = (k: string, v: string) => {
    if (said.get(k) !== v) {
      said.set(k, v);
      world.style.setProperty(k, v);
    }
  };
const grow = (tier: number) => Math.min(5, Math.max(1, LEAST[tier] / (TYPE[tier].size * cam.z)));
const SIDES = [
    [1, 0],
    [1, 1],
    [1, -1],
  ],
  ASIDE = [...SIDES, [1, 2], [1, -2], [1, 3], [1, -3], [1, 4], [1, -4]],
  INWARD = [
    [0, 0],
    [0, 1],
    [0, -1],
  ],
  FIT = [1, 0.84, 0.7];
/** a dot sits where the limb ends, so those of one parent stand in a row */
const dotX = (s: Spot) => s.x - s.dir * (s.w / 2 - 6);
const CENTRE = [
  [0, 0],
  [0, -1],
  [0, 1],
  [1, 0],
  [-1, 0],
];
function thin() {
  sorted = performance.now();
  const far = cam.z < 0.5,
    k = [0, 1, 2, 3, 4].map(grow);
  if (body.classList.contains("far") !== far) {
    body.classList.toggle("far", far);
    if (sel || over) setTimeout(stir);
  }
  body.classList.toggle("small", k[0] > 1.001);
  k.forEach((v, i) => put("--s" + i, v.toFixed(2)));
  put("--inv", String(Math.round(20 / cam.z) / 20));
  fanOut();
  const kept: number[][] = [],
    // (`over`: how far it may reach over the edge of a picture; those come first in the list)
    hit = (x: number, y: number, W: number, H: number, over = 0) =>
      kept.some((q, i) => {
        const o = i < figs ? over : 0;
        return Math.abs(q[0] - x) < q[2] + W - o && Math.abs(q[1] - y) < q[3] + H - o;
      });
  let figs = 0;
  words0 = [];
  // (what a thing shows keeps its place whatever the zoom, so it goes first; its title grows upwards from it, where there is room)
  const has = (id: string) => !!here(id)!.body && atlas.land.get(id)?.past !== 2;
  for (const { id, s, h } of order) if (has(id) && els.has(id)) kept.push([s.x, s.y + h / 2, s.w / 2, (s.h - h) / 2]);
  words0.push(...kept);
  figs = kept.length;
  for (const { id, s, h } of order) {
    const e = els.get(id),
      t = here(id)!;
    if (!e) continue;
    if (s.in) {
      // (gathered: a dot in its row, or on the card with its words)
      const at = fan.at.has(id) || (held ?? landing)?.id === id,
        under = !at && fan.of !== s.in && hit(s.x, s.y, 2, 2);
      e.fit = 1;
      e.dot = !at;
      e.off = under;
      e.from = at ? "0 0" : "";
      (e.el.firstElementChild as HTMLElement).style.transformOrigin = e.from;
      e.el.style.removeProperty("--k");
      e.el.classList.remove("over");
      e.el.classList.add("row");
      e.el.classList.toggle("dot", !at);
      e.el.classList.toggle("off", under);
      if (!at && !under) words0.push([s.x, s.y, 3, 3, -1]);
      continue;
    }
    if (e.el.classList.contains("row")) e.el.classList.remove("row");
    if (has(id)) {
      // (from afar its words are one line; over a small picture two, where there is room for them)
      const grown = k[s.tier] > 1.001,
        line = TYPE[s.tier].size * LEAD * k[s.tier],
        small = (t.body!.t === "image" && !!t.body!.at) || (t.body!.t === "svg" && t.body!.w <= 260),
        two = small && h > TYPE[s.tier].size * LEAD * 1.5 + PAD.y * 2;
      let H = grown ? (line * (two ? 2 : 1)) / 2 + 3 : h / 2,
        y = s.y - s.h / 2 + h - H,
        off = grown && hit(s.x, y, s.w / 2, H - 3);
      const one = off && two;
      if (one) {
        H = line / 2 + 3;
        y = s.y - s.h / 2 + h - H;
        off = hit(s.x, y, s.w / 2, H - 3);
      }
      e.el.classList.toggle("one", one);
      if (e.off || e.dot || e.fit !== 1) {
        // (it was a line of words until now)
        e.off = e.dot = false;
        e.fit = 1;
        e.el.classList.remove("off", "dot", "over");
        e.el.style.removeProperty("--k");
      }
      e.el.classList.toggle("mute", off);
      if (!off) {
        kept.push([s.x, y, s.w / 2, H]);
        words0.push([s.x, y, s.w / 2, H]);
      }
      continue;
    }
    const g = k[s.tier];
    // (what matters little, and stands alone, is a dot from afar)
    const dot =
      s.tier === 0 &&
      cam.z < 0.62 &&
      !still &&
      id !== sel &&
      t.parent !== sel &&
      !(sel && board.things.get(sel)?.parent === id) &&
      !e.cls.includes(" new") &&
      !e.cls.includes(" waiting") &&
      !e.cls.includes(" busy");
    const asDot = () => {
      if (!e.dot) e.el.classList.add("dot");
      e.dot = true;
      e.el.classList.remove("over");
      e.el.style.setProperty("--at", s.dir > 0 ? "6px" : s.dir < 0 ? "calc(100% - 6px)" : "50%");
      const r = 4 / cam.z,
        under = hit(dotX(s), s.y, r, r);
      if (e.off !== under) {
        e.off = under;
        e.el.classList.toggle("off", under);
      }
      if (!under) words0.push([dotX(s), s.y, 3, 3, -1]);
    };
    if (dot) {
      asDot();
      continue;
    }
    // from afar the words grow: from the middle, or from whichever side has room. Those that find none wait until you come closer
    let x = s.x,
      y = s.y,
      off = false,
      from = "",
      fit = 1,
      W = (s.w * g) / 2,
      H = (s.h * g) / 2;
    const d = s.dir || 1,
      p = t.parent ? els.get(t.parent) : null;
    if (g > 1.001) {
      off = true;
      const must = s.tier > 2 || /waiting|yours|sel/.test(e.cls),
        fresh = !must && e.cls.includes(" new");
      // (what stands high may, if there is no other way, lie over a picture: a sliver of its edge first, and as small as can be read before more than that)
      const fits = FIT.filter((k) => k === 1 || LEAST[s.tier] * k >= 9.8),
        small = [...fits].reverse(),
        edge = 7 / cam.z;
      if (must || fresh || !p || !(p.off || p.dot))
        for (const [k, over, ways] of (must
          ? [
              ...fits.map((k) => [k, 0, ASIDE]),
              ...fits.map((k) => [k, edge, [...ASIDE, ...INWARD]]),
              ...[2, 4, 1e9].flatMap((n) => small.map((k) => [k, edge * n, [...INWARD, ...ASIDE]])),
            ]
          : fresh
            ? // (what is new looks for room all around, but it doesn't write over a picture: then it is a blue dot where it stands)
              [...fits.map((k) => [k, 0, ASIDE]), ...(s.tier > 1 ? fits.map((k) => [k, edge, [...ASIDE, ...INWARD]]) : [])]
            : s.tier > 1
              ? fits.map((k) => [k, 0, SIDES])
              : [[1, 0, SIDES]]) as [number, number, number[][]][]) {
          fit = Math.max(1 / g, k);
          W = (s.w * g * fit) / 2;
          H = (s.h * g * fit) / 2;
          for (const [i, j] of s.dir ? ways : CENTRE) {
            x = s.x + i * d * (W - s.w / 2);
            y = s.y + j * (H - s.h / 2);
            if (!hit(x, y, W - 4, H - 3, over)) {
              off = false;
              from = `${50 - i * d * 50}% ${50 - j * 50}%`;
              break;
            }
          }
          if (!off) break;
        }
      // (words too small to read say less than a dot: something stands here, come closer)
      if (off && (fresh || !s.dir)) {
        asDot();
        continue;
      }
    }
    if (e.dot) {
      e.dot = false;
      e.el.classList.remove("dot");
    }
    if (e.fit !== fit) {
      e.fit = fit;
      e.el.style.setProperty("--k", fit.toFixed(3));
    }
    // (over a picture only the letters cover it, not the box they stand in)
    e.el.classList.toggle(
      "over",
      !off && g > 1.001 && kept.slice(0, figs).some((q) => Math.abs(q[0] - x) < q[2] + W && Math.abs(q[1] - y) < q[3] + H),
    );
    if (!off) {
      kept.push([x, y, W, H]);
      const q = e.snug,
        by = (W * 2) / s.w,
        up = e.cls.includes(" yours") ? 13 : 0;
      words0.push(
        q
          ? [
              x - W + ((q[0] + q[2]) / 2) * by,
              y - H + ((q[1] - up + q[3]) / 2) * by,
              ((q[2] - q[0]) / 2) * by,
              ((q[3] - q[1] + up) / 2) * by,
              TYPE[s.tier].size * by,
            ]
          : [x, y, W - 8, H - 4, TYPE[s.tier].size * by],
      );
    }
    if (e.from !== from) {
      e.from = from;
      (e.el.firstElementChild as HTMLElement).style.transformOrigin = from;
    }
    if (e.off !== off) {
      e.off = off;
      e.el.classList.toggle("off", off);
    }
  }
  dots();
}
const clampZ = (z: number) => Math.min(3, Math.max(0.06, z));
function zoomAt(x: number, y: number, k: number) {
  const z = clampZ(cam.z * k);
  cam.x = x - ((x - cam.x) * z) / cam.z;
  cam.y = y - ((y - cam.y) * z) / cam.z;
  cam.z = z;
  place();
}
/** all of it; seen from `z`, where the words have grown outward */
const bounds = (z = 1) => {
  let x = Infinity,
    y = Infinity,
    X = -Infinity,
    Y = -Infinity;
  for (const [id, s] of atlas.spots) {
    const k = here(id)?.body || (s.tier === 0 && !still) ? 0 : Math.min(5, Math.max(1, LEAST[s.tier] / (TYPE[s.tier].size * z))) - 1,
      g = s.w * k,
      v = ((s.h - (s.row ?? 0)) * k) / 2;
    x = Math.min(x, s.x - s.w / 2 - (s.dir < 0 ? g : 0));
    y = Math.min(y, s.y - s.h / 2 - v);
    X = Math.max(X, s.x + s.w / 2 + (s.dir > 0 ? g : 0));
    Y = Math.max(Y, s.y + s.h / 2 + v);
  }
  return X < x ? { x: 0, y: 0, w: 1, h: 1 } : { x, y, w: X - x, h: Y - y };
};
/** the part of the window that nothing covers */
const free = () => {
  const side = !panel.hidden && !narrow() ? 340 : 0,
    low = still ? 0 : !panel.hidden && narrow() ? panel.offsetHeight + 8 : 66;
  return { w: innerWidth - side, h: innerHeight - low };
};
function show(b: { x: number; y: number; w: number; h: number }, o: { max?: number; min?: number; fly?: boolean; pad?: number } = {}) {
  const pad = o.pad ?? (narrow() ? 18 : 48),
    f = free();
  cam.z = Math.max(o.min ?? 0.06, Math.min(o.max ?? 1, (f.w - pad * 2) / b.w, (f.h - pad * 2) / b.h));
  cam.x = f.w / 2 - (b.x + b.w / 2) * cam.z;
  cam.y = f.h / 2 - (b.y + b.h / 2) * cam.z;
  place(o.fly ?? true, true);
}
const allOf = (pad: number) => {
    const f = free();
    let b = bounds();
    for (let i = 0; i < 4; i++) b = bounds(Math.min(1, (f.w - pad * 2) / b.w, (f.h - pad * 2) / b.h));
    return b;
  },
  seeAll = (fly = true) => show(allOf(narrow() ? 18 : 48), { fly });
const boxOf = (id: string) => {
  const s = fan.at.get(id) ?? atlas.spots.get(id);
  return s ? { x: s.x - s.w / 2, y: s.y - s.h / 2, w: s.w, h: s.h } : null;
};
/** a thing with what grew from it, for looking at it in its place */
function around(of: string) {
  // (with the card that opens under it, as large as it is close up)
  const id = atlas.spots.get(of)?.in ?? of,
    { box } = layFan(id, 1);
  let [x, y, X, Y] = box.w ? [box.x, box.y, box.x + box.w, box.y + box.h] : [Infinity, Infinity, -Infinity, -Infinity];
  for (const [i, s] of atlas.spots) {
    const t = board.things.get(i)!;
    if (i !== id && t.parent !== id && s.of !== id) continue;
    x = Math.min(x, s.x - s.w / 2);
    y = Math.min(y, s.y - s.h / 2);
    X = Math.max(X, s.x + s.w / 2);
    Y = Math.max(Y, s.y + s.h / 2);
  }
  return { x, y, w: X - x, h: Y - y };
}

// ---- drawing
function render(changed = new Set<string>()) {
  guessed.who = people[0] ?? "";
  const list = nodes({ atlas, name, people, newFrom, names: query.has("names"), on: upTo === null ? on : undefined }),
    keep = new Set(list.map((n) => n.id)),
    focus = document.activeElement;
  for (const [id, e] of els)
    if (!keep.has(id)) {
      e.el.remove();
      els.delete(id);
    }
  for (const n of list) {
    let e = els.get(n.id);
    if (!e) {
      const el = document.createElement("div");
      el.dataset.id = n.id;
      things.append(el);
      e = { el, html: "", cls: "", off: false, dot: false, from: "", fit: 1 };
      els.set(n.id, e);
    }
    if (e.cls !== n.cls) {
      e.cls = n.cls;
      e.snug = undefined;
      e.el.className = n.cls + (e.off ? " off" : "") + (e.dot ? " dot" : "") + (atlas.spots.get(n.id)?.in ? " row" : "");
    }
    if (e.html !== n.html) {
      e.html = n.html;
      e.from = "";
      e.snug = undefined;
      swap(e.el, n.html);
    }
  }
  const all = [...atlas.spots]
    .map(([id, s]) => {
      const t = here(id)!,
        // (the row of dots at its foot is no part of its words)
        q = s.row ? { ...s, y: s.y - s.row / 2, h: s.h - s.row } : s,
        z = t.body ? sizeOf(board, t, s.tier, 2) : q;
      return { id, s: q, w: z.w, h: z.h };
    })
    .sort((a, b) => atlas.land.get(b.id)!.up - atlas.land.get(a.id)!.up);
  // (the highest first; but what hangs from something hidden is hidden too, so that something gets its turn before it)
  const by = new Map(all.map((o) => [o.id, o])),
    set = new Set<string>();
  order = [];
  const next = (o: (typeof all)[number]) => {
    if (set.has(o.id)) return;
    set.add(o.id);
    const up = o.s.tier < 3 && by.get(board.things.get(o.id)!.parent ?? "");
    if (up) next(up);
    order.push(o);
  };
  all.forEach(next);
  position();
  thin();
  raiseLand();
  if (sel && !board.things.has(sel))
    upTo === null ? orphan() : pick(null); // (looking back to before it: the words wait for it)
  else mark();
  stir();
  grip();
  if (!still && upTo === null)
    for (const id of changed) {
      const el = els.get(id)?.el;
      if (el) {
        el.classList.remove("came");
        void el.offsetWidth;
        el.classList.add("came");
      }
    }
  if (focus instanceof HTMLElement && !focus.isConnected) stage.focus({ preventScroll: true });
  const none = $("#none");
  none.hidden = list.length > 0;
  none.textContent = log.length
    ? "Nothing here yet at this moment."
    : "Nothing on this board yet. Double-click anywhere, or press Spark, to begin.";
}
/** new words in a thing; a page that is running in it keeps running */
function swap(el: HTMLElement, html: string) {
  const live = el.querySelector<HTMLElement>(".page.live"),
    t = document.createElement("template");
  t.innerHTML = html;
  const next = t.content.querySelector<HTMLElement>("[data-fig]");
  if (!live || !next || next.dataset.v !== live.dataset.v) {
    el.replaceChildren(t.content);
    for (const f of el.querySelectorAll<HTMLElement>("[data-fig]")) rest(f);
    return;
  }
  const now = el.firstElementChild!,
    to = t.content.firstElementChild!,
    x = now.querySelector(":scope>.x")!,
    tx = to.querySelector(":scope>.x")!;
  x.querySelector(".w")!.replaceWith(tx.querySelector(".w")!);
  live.style.cssText = next.style.cssText;
  live.classList.toggle("past", next.classList.contains("past"));
  for (const c of [...now.children]) if (c !== x) c.remove();
  let before = true;
  for (const c of [...to.children])
    if (c === tx) before = false;
    else if (before) x.before(c);
    else now.append(c);
}
/** where a thing is drawn: its place on the map, and while someone moves it, where they have it */
const spotOf = (id: string): Spot | undefined => {
  const s = atlas.spots.get(id),
    h = held?.ids.has(id) ? held : landing?.ids.has(id) ? landing : null;
  if (!s) return;
  if (h && (h.id === id || !fan.at.has(id))) return { ...s, ...(h.id === id && h.w && { w: h.w, h: h.h }), x: s.x + h.dx, y: s.y + h.dy };
  return fan.at.get(id) ?? s;
};
/**
 * Where the letters are. A box is reckoned, so that the map is the same everywhere, and is often wider than its words; what is drawn around
 * the words (the ground, a ring, the end of a line) goes by the words. All are read first and then written, so the page is laid out once.
 */
function measure() {
  const got: [HTMLElement, Snug, number, number][] = [];
  for (const [id, e] of els) {
    if (e.snug || here(id)?.body) continue;
    const el = e.el.firstElementChild as HTMLElement,
      w = el?.offsetWidth,
      o = w && el.getBoundingClientRect();
    if (!o) continue;
    const k = o.width / w || 1,
      q: Snug = [Infinity, Infinity, -Infinity, -Infinity],
      add = (r: DOMRect) => {
        if (!r.width) return;
        q[0] = Math.min(q[0], (r.left - o.left) / k);
        q[1] = Math.min(q[1], (r.top - o.top) / k);
        q[2] = Math.max(q[2], (r.right - o.left) / k);
        q[3] = Math.max(q[3], (r.bottom - o.top) / k);
      },
      words = el.querySelector(".w"),
      range = document.createRange();
    if (words) {
      const walk = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        range.selectNodeContents(walk.currentNode);
        for (const r of range.getClientRects()) add(r);
      }
    }
    for (const g of el.querySelectorAll(":scope>.g,:scope>.face")) add(g.getBoundingClientRect());
    if (q[2] < q[0]) continue;
    const top = el.offsetTop;
    got.push([el, q, w, el.offsetHeight]);
    e.snug = [q[0], q[1] + top, q[2], q[3] + top];
  }
  for (const [el, q, w, h] of got)
    el.style.setProperty("--snug", [q[1] - 4, w - q[2] - 9, h - q[3] - 4, q[0] - 9].map((v) => v.toFixed(1) + "px").join(" "));
}
/** a thing as large as its words, with a little air: where a line to it ends */
const close = (id: string, s: Spot): Spot => {
  const q = els.get(id)?.snug;
  if (!q || s.in) return s;
  const x = s.x - s.w / 2,
    y = s.y - s.h / 2;
  return { ...s, x: x + (q[0] + q[2]) / 2, y: y + (q[1] + q[3]) / 2, w: q[2] - q[0] + 18, h: q[3] - q[1] + 10 };
};
/** puts one thing where it is drawn */
function seat(id: string) {
  const e = els.get(id),
    s = e && spotOf(id);
  if (!s) return;
  const was = e.el.style.transform,
    to = `translate(${s.x - s.w / 2}px,${s.y - s.h / 2}px)`;
  e.el.style.width = s.w + "px";
  if (was === to) return;
  if (!was) {
    e.el.style.transition = "none";
    requestAnimationFrame(() => (e.el.style.transition = ""));
  }
  e.el.style.transform = to;
}
function position() {
  for (const id of els.keys()) seat(id);
  wire();
}
const elOf = (id: string) => els.get(id)?.el ?? null,
  LINE = [1.1, 1.4, 2, 2.8, 3.6];
/** a limb leaves by the side that faces the other thing; or another way, when that one is taken: along, up or down, or bent first to one side */
function curve(a: Spot, b: Spot, way?: 0 | 1 | 2 | 3): { d: string; at: (k: number) => [number, number]; tip: string } {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    gx = Math.abs(dx) - (a.w + b.w) / 2,
    gy = Math.abs(dy) - (a.h + b.h) / 2,
    flat = way === undefined ? gx >= gy : way % 2 === 0,
    s = Math.sign(flat ? dx : dy) || 1,
    f = (n: number) => n.toFixed(1);
  const x1 = flat ? a.x + (s * a.w) / 2 : a.x + Math.max(-a.w * 0.3, Math.min(a.w * 0.3, dx * 0.3)),
    y1 = flat ? a.y : a.y + (s * a.h) / 2,
    x2 = flat ? b.x - (s * b.w) / 2 : b.x,
    y2 = flat ? b.y : b.y - (s * b.h) / 2,
    c = Math.max(10, Math.abs(flat ? x2 - x1 : y2 - y1) * (way === undefined || way < 2 ? 0.5 : 0.92));
  return {
    d: flat
      ? `M${f(x1)},${f(y1)}C${f(x1 + s * c)},${f(y1)} ${f(x2 - s * c)},${f(y2)} ${f(x2)},${f(y2)}`
      : `M${f(x1)},${f(y1)}C${f(x1)},${f(y1 + s * c)} ${f(x2)},${f(y2 - s * c)} ${f(x2)},${f(y2)}`,
    at: (k) => {
      const m = 1 - k,
        q = (p0: number, p1: number, p2: number, p3: number) => m * m * m * p0 + 3 * m * m * k * p1 + 3 * m * k * k * p2 + k * k * k * p3;
      return flat ? [q(x1, x1 + s * c, x2 - s * c, x2), q(y1, y1, y2, y2)] : [q(x1, x1, x2, x2), q(y1, y1 + s * c, y2 - s * c, y2)];
    },
    tip: flat
      ? `M${f(x2 - s * 7)},${f(y2 - 5)}L${f(x2)},${f(y2)}L${f(x2 - s * 7)},${f(y2 + 5)}`
      : `M${f(x2 - 5)},${f(y2 - s * 7)}L${f(x2)},${f(y2)}L${f(x2 + 5)},${f(y2 - s * 7)}`,
  };
}
/** from one thing of a column to another, around the outside of those between them: `out` is how far */
function arc(a: Spot, b: Spot, d: number, out: number): ReturnType<typeof curve> {
  const x1 = a.x + (d * a.w) / 2,
    x2 = b.x + (d * b.w) / 2,
    X = (out - (x1 + x2) / 8) / 0.75,
    f = (n: number) => n.toFixed(1);
  return {
    d: `M${f(x1)},${f(a.y)}C${f(X)},${f(a.y)} ${f(X)},${f(b.y)} ${f(x2)},${f(b.y)}`,
    at: (k) => {
      const m = 1 - k,
        [p, q] = [m * m * (m + 3 * k), k * k * (k + 3 * m)];
      return [m * m * m * x1 + 3 * m * k * X + k * k * k * x2, p * a.y + q * b.y];
    },
    tip: `M${f(x2 + d * 7)},${f(b.y - 5)}L${f(x2)},${f(b.y)}L${f(x2 + d * 7)},${f(b.y + 5)}`,
  };
}
/**
 * how a limb goes: through the gutters, as map.ts leaves them, and into the side or the end of a thing that faces its parent. It begins and
 * ends at the words themselves (`P` and `K`)
 */
function limb(p: Spot, k: Spot, P: Spot, K: Spot): string {
  const f = (n: number) => n.toFixed(1),
    d = k.dir,
    sy = Math.sign(k.y - p.y) || 1,
    inner = k.x - (d * k.w) / 2,
    outer = p.x + (d * p.w) / 2,
    gap = Math.abs(k.y - p.y) - (p.h + k.h) / 2,
    foot = p.y + (sy * p.h) / 2,
    head = k.y - (sy * k.h) / 2;
  if (!d) return curve(P, K).d;
  if (p.dir && !k.over && d * (inner - outer) > 8) return curve(P, K).d; // (beside it)
  const from = P.x + (d * P.w) / 2,
    to = K.x - (d * K.w) / 2;
  const hook = (x: number, y0: number) => {
    const r = Math.min(16, Math.abs(inner - x), Math.abs(k.y - y0));
    return `L${f(x)},${f(k.y - sy * r)}Q${f(x)},${f(k.y)} ${f(x + d * r)},${f(k.y)}L${f(to)},${f(k.y)}`;
  };
  if (k.over) {
    const x = inner - d * 15,
      r = Math.min(40, Math.abs(k.y - p.y) / 2, Math.abs(x - outer));
    return `M${f(from)},${f(p.y)}L${f(x - d * r)},${f(p.y)}Q${f(x)},${f(p.y)} ${f(x)},${f(p.y + sy * r)}${hook(x, p.y + sy * r)}`;
  } // (in a further column)
  if (p.dir) {
    const x = inner - d * 13;
    return `M${f(x)},${f(foot)}${hook(x, foot)}`;
  } // (beneath it)
  const over = d * (inner - p.x) < p.w / 2 - 24,
    first = gap < 60,
    x = first ? inner + d * Math.min(26, k.w / 2) : inner - d * 15, // (a branch of a centre)
    // (one that stands above has its row of dots between its words and the centre)
    dots = sy < 0 && K.h < k.h ? (k.row ?? 0) : 0;
  if (over)
    return first ? `M${f(x)},${f(P.y + (sy * P.h) / 2)}L${f(x)},${f(K.y - (sy * K.h) / 2 + dots)}` : `M${f(x)},${f(foot)}${hook(x, foot)}`;
  const r = Math.min(70, Math.abs(x - outer), Math.abs((first ? head : k.y) - p.y));
  return (
    `M${f(from)},${f(p.y)}L${f(x - d * r)},${f(p.y)}Q${f(x)},${f(p.y)} ${f(x)},${f(p.y + sy * r)}` +
    (first ? `L${f(x)},${f(head)}` : hook(x, p.y + sy * r))
  );
}
/** the line of a code someone tapped, to say something about it; and the thing a mouse rests on, if that points at some */
let line: { of: string; lines: Lines } | null = null,
  onto: string | null = null;
/** the lines that what is chosen points at, or the one that was tapped, stand out in their code; and so does what points at them */
function light() {
  const of = (id: string | null) => {
      const t = id ? board.things.get(id) : undefined;
      return (t && linesOf(board, t)) || null;
    },
    l = of(onto) ?? (line && sel === line.of ? { of: { id: line.of }, lines: line.lines } : of(sel)),
    lit = (code: Element, id: string) => {
      const at = l?.of.id === id ? l.lines : null;
      code.classList.toggle("lit", !!at);
      for (const x of code.children) {
        const n = +(x as HTMLElement).dataset.l!;
        x.classList.toggle("at", !!at && n >= at[0] && n <= at[1]);
      }
    };
  for (const c of things.querySelectorAll(".code")) lit(c, c.closest<HTMLElement>(".n")!.dataset.id!);
  for (const c of panel.querySelectorAll(".code")) lit(c, panel.dataset.of!);
  for (const p of $("#limbs").querySelectorAll<SVGElement>("[data-to]")) {
    const t = board.things.get(p.dataset.to!);
    if (!t?.lines || atlas.spots.get(t.id)?.aim === undefined) continue;
    const on = !!l && t.parent === l.of.id && t.lines[0] <= l.lines[1] && t.lines[1] >= l.lines[0];
    p.classList.toggle("hot", on);
  }
}
let only: Set<string> | null = null; // (in a close-up: the things it is about)
function wire() {
  measure();
  const boxes = [...atlas.spots].filter(([, q]) => !q.in),
    /** the way from one to the other that runs through the least of the others */
    clear = (a: Spot, z: Spot, i: string, j: string) => {
      let best = { c: curve(a, z), n: 0, round: 0 };
      const x0 = Math.min(a.x - a.w / 2, z.x - z.w / 2),
        x1 = Math.max(a.x + a.w / 2, z.x + z.w / 2),
        y0 = Math.min(a.y - a.h / 2, z.y - z.h / 2),
        y1 = Math.max(a.y + a.h / 2, z.y + z.h / 2),
        near = boxes.filter(
          ([id, q]) => id !== i && id !== j && q.x + q.w / 2 > x0 && q.x - q.w / 2 < x1 && q.y + q.h / 2 > y0 && q.y - q.h / 2 < y1,
        ),
        through = (c: ReturnType<typeof curve>, l = near) =>
          l.filter(([, q]) => {
            for (let k = 1; k < 24; k++) {
              const [x, y] = c.at(k / 24);
              if (Math.abs(x - q.x) < q.w / 2 - 3 && Math.abs(y - q.y) < q.h / 2 - 3) return true;
            }
            return false;
          }).length;
      best.n = through(best.c);
      for (const way of [0, 1, 2, 3] as const) {
        if (!best.n) break;
        const c = curve(a, z, way),
          n = through(c);
        if (n < best.n) best = { c, n, round: 0 };
      }
      // (two that hang in one column: around the outside, as far as it takes)
      const d = a.dir;
      if (best.n && d && z.dir === d && Math.abs(d * (a.x - z.x) - (a.w - z.w) / 2) < 30) {
        const l = boxes.filter(([id, q]) => id !== i && id !== j && q.y + q.h / 2 > y0 && q.y - q.h / 2 < y1),
          edge = Math.max(...[a, z, ...near.map(([, q]) => q)].map((q) => d * q.x + q.w / 2));
        for (const far of [14, 34, 60, 90]) {
          const c = arc(a, z, d, d * (edge + far));
          if (!through(c, l)) return { c, n: 0, round: d };
        }
      }
      return best;
    };
  const label = (word: string, on: (k: number) => [number, number], hot: boolean, round: number) => {
    if (!word) return "";
    const w = word.length * 6.6 + 8,
      // (around a column the words stand beside the line, on its free side)
      at = (k: number): [number, number] => [on(k)[0] + round * (w / 2 + 2), on(k)[1]],
      k = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8].find((q) => !over(at(q)[0], at(q)[1], w));
    if (k === undefined && !hot) return "";
    const [x, y] = at(k ?? 0.5);
    // (between two that stand close there may still be room for it; behind their words it says nothing, and the panel has it)
    if (k === undefined && over(x, y, w, PAD.x - 6, PAD.y)) return "";
    words.push({ x, y, w });
    return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}">${esc(word)}</text>`;
  };
  let limbs = "",
    tied = "";
  const ways: string[] = [];
  for (const t of board.things.values()) {
    const s = spotOf(t.id),
      from = s?.of ?? t.parent,
      p = from && spotOf(from);
    if (!s || !p || s.in || (only && !(only.has(t.id) && only.has(from)))) continue;
    const P = close(from, p),
      K = close(t.id, s),
      // (to what points at lines of a code it goes straight from those)
      d =
        s.aim !== undefined
          ? curve({ ...p, y: p.y + s.aim, w: p.w - PAD.x * 2 + 8, h: 0 }, K, 0).d
          : t.pin
            ? clear(P, K, from, t.id).c.d
            : limb(p, s, P, K);
    const sure = els.get(t.id)?.cls.match(/s-\w+/)?.[0] ?? "";
    limbs += `<path data-to="${esc(t.id)}" class="${sure}${sel === t.id || (sel === from && s.aim === undefined) ? " hot" : ""}" stroke-width="${LINE[s.tier]}" d="${d}"/>`;
    ways.push(d);
  }
  // (nor does one word lie on another)
  const words: { x: number; y: number; w: number }[] = [],
    over = (x: number, y: number, w: number, dx = 0, dy = 0) =>
      words.some((q) => Math.abs(q.x - x) < (q.w + w) / 2 && Math.abs(q.y - y) < 16) ||
      boxes.some(([, q]) => Math.abs(q.x - x) < q.w / 2 + w / 2 - 6 - dx && Math.abs(q.y - y) < q.h / 2 + 7 - dy);
  // (those of what is chosen find a place for their words first)
  const looked = (l: { a: string; z: string }) => +(sel === l.a || sel === l.z),
    all = [...ties(board)].sort((x, y) => looked(y) - looked(x)),
    // (with something chosen that is tied, only its own ties say what they are; and those around a column, close together, only then)
    one = !!all.length && !!looked(all[0]);
  for (const l of all) {
    // (one that is gathered is tied by its dot's thing, unless it's open)
    const end = (id: string) => (fan.at.has(id) ? id : (atlas.spots.get(id)?.in ?? id)),
      [i, j] = [end(l.a), end(l.z)],
      a = spotOf(i),
      z = spotOf(j);
    if (!a || !z || i === j || (only && !(only.has(l.a) && only.has(l.z)))) continue;
    const hot = sel === l.a || sel === l.z,
      { c, n, round } = clear(close(i, a), close(j, z), i, j);
    // (one that would run through something else shows when either end is looked at, and without its word: that would stand between two others)
    if (n && !hot && !still) continue;
    tied += `<g class="${l.rests ? "rests" : ""}${hot ? " hot" : ""}"><path d="${c.d}"/>${l.way ? `<path class="tip" d="${c.tip}"/>` : ""}${n || (!hot && (one || round)) ? "" : label(l.word, c.at, hot, round)}</g>`;
  }
  ground.ways = ways.flatMap((d) => trace(d));
  $("#limbs").innerHTML = limbs;
  light();
  $("#ties").innerHTML = tied;
  $("#ties").style.setProperty("--many", String(Math.min(1, Math.max(0.16, 14 / ($("#ties").querySelectorAll(".rests").length || 1)))));
}
// the ground: it rises slowly to where the work is, breathes while someone is looking, and lifts a little under the pointer
const ground = new Ground($<HTMLCanvasElement>("#land")),
  calm = matchMedia("(prefers-reduced-motion:reduce)");
let words0: number[][] = [],
  hills = new Map<string, Hill>(),
  rising = 0,
  asked = false,
  finger: { x: number; y: number; k: number } | null = null,
  awake = 0;
function dots() {
  if (asked) return;
  asked = true;
  if (still) {
    asked = false;
    return paint();
  }
  requestAnimationFrame(() => {
    asked = false;
    paint();
  });
}
function paint() {
  const z = view.z,
    clear = [];
  for (const [x, y, w, h, size = 0] of words0) {
    // (large words stand in more room than small ones; a picture has an edge of its own, and a dot needs next to none)
    const X = x * z + view.x,
      Y = y * z + view.y,
      a = w * z,
      b = h * z,
      rx = size < 0 ? 10 : size ? 12 + size * z * 1.1 : 24,
      ry = size < 0 ? 10 : size ? 10 + size * z * 0.8 : 24;
    if (X + a > -60 && X - a < innerWidth + 60 && Y + b > -60 && Y - b < innerHeight + 60)
      clear.push({ x: X - a, y: Y - b, w: a * 2, h: b * 2, rx, ry });
  }
  const t0 = performance.now();
  ground.draw(view, clear, still || calm.matches ? 0 : t0 / 2600, finger);
  drawn1 = performance.now();
  cost += (drawn1 - t0 - cost) * 0.2;
}
/** how long drawing the ground takes here, and when it was last done */
let cost = 0,
  drawn1 = 0;
function raiseLand() {
  const to = new Map(
      [...atlas.spots].map(([id, s]) => [id, { x: s.x, y: s.y, w: s.w, h: Math.min(s.h, 160), up: atlas.land.get(id)!.up }]),
    ),
    from = hills;
  cancelAnimationFrame(rising);
  const set = (k: number) => {
    hills = new Map(
      [...to].map(([id, t]) => {
        const f = from.get(id) ?? { ...t, up: 0 },
          m = (a: number, b: number) => a + (b - a) * k;
        return [id, { x: m(f.x, t.x), y: m(f.y, t.y), w: m(f.w, t.w), h: m(f.h, t.h), up: m(f.up, t.up) }];
      }),
    );
    ground.raise([...hills.values()]);
    dots();
  };
  if (still || first || to.size > 400 || body.classList.contains("scrub") || calm.matches) return set(1);
  const t0 = performance.now(),
    go = (t: number) => {
      const k = Math.min(1, (t - t0) / 1100);
      set(1 - (1 - k) ** 3);
      if (k < 1) rising = requestAnimationFrame(go);
    };
  rising = requestAnimationFrame(go);
}
// (it stops breathing when nobody has moved for a while, so an open page costs nothing)
let idle = false;
const wake = () => {
  awake = performance.now();
  if (idle) {
    idle = false;
    stir();
  }
};
if (!still) {
  for (const e of ["pointerdown", "pointermove", "wheel", "keydown"]) addEventListener(e, wake, { passive: true });
  setInterval(() => {
    const now = performance.now();
    // (a page that runs only to be looked at rests too, when nobody has moved for a while)
    if (!idle && now - awake > 30_000) {
      idle = true;
      stir();
    }
    // (on a slow machine it breathes less often, so it never takes more than a tenth of the time)
    if (!document.hidden && !calm.matches && now - awake < 45_000 && !flying && !shown.on && big.hidden && now - drawn1 > cost * 10) {
      if (finger) {
        finger.k += (1 - finger.k) * 0.25;
      }
      dots();
    }
  }, 50);
  addEventListener("resize", dots);
  matchMedia("(prefers-color-scheme:dark)").addEventListener("change", () => setTimeout(dots, 30));
}
stage.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse") finger = { x: e.clientX, y: e.clientY, k: finger?.k ?? 0 };
});
stage.addEventListener("pointerleave", () => (finger = null));

// ---- pages on the map: first a picture of it running. Pointed at or chosen, it runs there, and a drag still moves the map; a tap hands
// it over to them, until they tap beside it. Always shut in a box of its own
/** (no picture yet: the page itself, without its scripts) */
function rest(at: HTMLElement) {
  const im = at.querySelector("img");
  if (!im) return;
  // (none so far: this one is told of when it comes)
  if (!im.getAttribute("src")) return figure(at);
  im.onerror = () => {
    const src = im.currentSrc || im.src;
    figure(at);
    again(at, src, 0);
  };
}
/** (it is being taken right now, more often than not) */
function again(at: HTMLElement, src: string, n: number) {
  if (n < 6 && !still)
    setTimeout(
      async () => {
        if (!at.isConnected || at.classList.contains("live")) return;
        if (await home.posed(src)) {
          if (at.isConnected && !at.classList.contains("live")) asleep(at);
        } else again(at, src, n + 1);
      },
      1200 + n * 1500,
    );
}
const asleep = (at: HTMLElement) => {
  const id = at.dataset.fig!,
    e = els.get(id);
  at.classList.remove("live", "peek");
  if (e) {
    const t = document.createElement("template");
    t.innerHTML = e.html;
    at.replaceChildren(...t.content.querySelector("[data-fig]")!.childNodes);
    rest(at);
  }
};
function figure(at: HTMLElement, live = false) {
  // (the picture stays until the page itself is there)
  const id = at.dataset.fig!,
    f = frame(id, live),
    pic = at.querySelector("picture");
  at.classList.toggle("live", live);
  if (!live || !pic) return at.replaceChildren(f);
  f.style.cssText = "position:absolute;inset:0;opacity:0";
  f.onload = () => {
    f.style.cssText = "";
    pic.remove();
    at.dispatchEvent(new Event("runs"));
  };
  at.append(f);
}
/** the page someone has in use, and the one a mouse rests on */
let using: string | null = null,
  over: string | null = null,
  overT = 0;
/** each page as it should be now: in use, running to be looked at, or at rest */
function stir() {
  const looks = !still && !watching && !idle && upTo === null && !calm.matches && !body.classList.contains("far");
  for (const at of things.querySelectorAll<HTMLElement>("[data-fig]")) {
    const id = at.dataset.fig!,
      used = using === id,
      live = at.classList.contains("live");
    if (!used && !(looks && (sel === id || over === id))) {
      if (live) asleep(at);
      continue;
    }
    at.classList.toggle("peek", !used);
    if (!live) figure(at, true);
    const f = at.querySelector<HTMLIFrameElement>("iframe")!;
    f.inert = !used || typing();
  }
}
/** Bring the page where all of it can be used, moving the map no more than that takes. No: it's too large for this screen */
function comeTo(at: HTMLElement): "here" | "came" | "no" {
  const r = at.getBoundingClientRect(),
    w = parseFloat(at.style.getPropertyValue("--w")),
    h = parseFloat(at.style.getPropertyValue("--h")),
    f = free(),
    // (room beside it, to tap when done)
    [px, py] = narrow() ? [16, 64] : [48, 48],
    z = Math.min(1, (f.w - px * 2) / w, (f.h - py * 2) / h);
  if (z < 0.6) return "no";
  if (view.z >= Math.min(0.8, z) - 0.01 && r.x >= 0 && r.y >= 0 && r.x + w * view.z <= f.w && r.y + h * view.z <= f.h) return "here";
  const x = (r.x - view.x) / view.z,
    y = (r.y - view.y) / view.z,
    to = Math.min(z, Math.max(view.z, 0.8)),
    keep = (at: number, long: number, room: number, pad: number) => Math.min(Math.max(at, pad), Math.max(pad, room - pad - long));
  cam.x = keep(r.x, w * to, f.w, px) - x * to;
  cam.y = keep(r.y, h * to, f.h, py) - y * to;
  cam.z = to;
  place(true, true);
  return "came";
}
/** A tap on a page: from now on it's theirs. If it stood there as it does now, the tap itself goes along */
function use(at: HTMLElement, x: number, y: number) {
  const id = at.dataset.fig!,
    r = at.getBoundingClientRect(),
    [u, v] = [(x - r.x) / r.width, (y - r.y) / r.height],
    small = at.classList.contains("past") && using !== id,
    ran = !!at.querySelector("iframe") && !at.querySelector("picture"),
    again = using === id;
  using = id;
  pick(id);
  const how = comeTo(at);
  if (how === "no") {
    using = null;
    pick(id);
    return openBig(id);
  }
  const f = at.querySelector<HTMLIFrameElement>("iframe")!,
    pass = () => f.contentWindow?.postMessage({ tap: [u, v] }, "*");
  if (again) return f.focus();
  if (small || how !== "here") return;
  if (ran) pass();
  else at.addEventListener("runs", pass, { once: true });
}
function frame(id: string, live: boolean) {
  const f = document.createElement("iframe");
  f.setAttribute("sandbox", live ? "allow-scripts" : "allow-same-origin");
  f.title = plainly(board, board.things.get(id)?.text ?? "Page");
  f.tabIndex = live ? 0 : -1;
  home.fill(f, id, board.things.get(id)?.n ?? 0, live);
  if (live) f.inert = typing();
  if (!live) {
    pending.add(f);
    f.onload = () => pending.delete(f);
  }
  return f;
}
const pending = new Set<HTMLIFrameElement>(),
  big = $("#big");
// (it has a place in the history, so Back, and a swipe on the phone, closes it and not the board)
function openBig(id: string, back = false, from?: Element | null) {
  if (!back) history.pushState({ leaf, big: id }, "");
  if (imageOf(id)) return look(id, 0, from);
  big.querySelector("b")!.textContent = plainly(board, board.things.get(id)?.text ?? "");
  big.querySelector("div")!.replaceChildren(frame(id, true));
  big.hidden = false;
}
function shutBig() {
  shown.shut();
  big.hidden = true;
  big.querySelector("div")!.replaceChildren();
  stage.focus();
}
function closeBig() {
  if (history.state?.big) history.back();
  else shutBig();
}
history.replaceState({ leaf }, "");
addEventListener("popstate", () => {
  const id = history.state?.big;
  if (!first) turnTo(history.state?.leaf ?? home.leaf(), { quiet: true });
  if (id && board.things.has(id.split("#")[0])) openBig(id, true);
  else if (!big.hidden || shown.on) shutBig();
});

/** what is drawn by hand is black on white, and is turned when it is dark */
const DARK = matchMedia("(prefers-color-scheme:dark)"),
  night = () => document.documentElement.classList.toggle("night", home.dark?.() ?? DARK.matches);
night();
DARK.addEventListener("change", night);

// ---- a picture, by itself on the whole screen
const shown = viewer($("#shown"), {
    leave: closeBig,
    step(by) {
      const l = pictured(),
        id = l[l.indexOf(history.state?.big) + by];
      if (!id) return;
      history.replaceState({ leaf, big: id }, "");
      // (the map goes along behind it, so it's there to go back into)
      goTo(id, { select: !narrow() });
      look(id, by);
    },
    calm: () => calm.matches,
  }),
  /** the picture a thing shows, or one that came with what was said about it: name#name */
  imageOf = (ref: string) => {
    const [id, said] = ref.split("#"),
      t = board.things.get(id),
      s = said ? t?.talk.find((x) => x.id === said) : t;
    if (s?.body?.t === "svg") {
      const y = s.body;
      return {
        w: y.w * 3,
        h: y.h * 3,
        src: sketch(y, home.dark?.() ?? matchMedia("(prefers-color-scheme:dark)").matches),
        words: plainly(board, s.text),
      };
    }
    return s?.body?.t === "image"
      ? { w: s.body.w, h: s.body.h, src: home.file(s.body.file), words: plainly(board, s.text), ink: s.body.ink }
      : null;
  },
  pictured = () =>
    [...board.things.values()].filter((t) => (t.body?.t === "image" || t.body?.t === "svg") && atlas.spots.has(t.id)).map((t) => t.id);
function look(id: string, by = 0, from?: Element | null) {
  const { src, w, h, words, ink } = imageOf(id)! as { src: string; w: number; h: number; words: string; ink?: true },
    l = pictured(),
    i = l.indexOf(id);
  $("#shown").classList.toggle("ink", !!ink);
  shown.open(
    {
      src,
      w,
      h,
      words,
      from() {
        for (const e of id.includes("#") ? [from] : [from, elOf(id)?.querySelector(".pic img"), panel.querySelector(".pic img")]) {
          const r = e?.isConnected && e.getBoundingClientRect();
          if (r && r.width > 2 && r.right > 0 && r.bottom > 0 && r.x < innerWidth && r.y < innerHeight) return r;
        }
        return null;
      },
    },
    { before: i > 0, after: i >= 0 && i < l.length - 1 },
    by,
  );
}
/** While someone writes, no page may take the keyboard: it can't be focused until they tap it */
const typing = () => document.activeElement instanceof HTMLTextAreaElement,
  hush = () => {
    for (const f of things.querySelectorAll("iframe")) f.inert = typing() || !!f.closest(".peek");
  };
document.addEventListener("focusin", hush);
document.addEventListener("focusout", (e) => {
  const was = e.target;
  if (was instanceof HTMLTextAreaElement)
    setTimeout(() => {
      if (document.activeElement instanceof HTMLIFrameElement && was.checkVisibility()) was.focus({ preventScroll: true });
      setTimeout(hush, 350);
    });
});
big.querySelector("button")!.onclick = closeBig;

// ---- the pages of a board. Each is a map of its own, reckoned from the same log; its line on another map opens it, and so does the list at
// the top. Where someone stood on a page is where they come back to
const maps = new Map<string, { a: Atlas; n: number }>(),
  cams = new Map<string, { x: number; y: number; z: number; of: string }>(),
  /** (a map that has changed is looked at afresh) */ shape = () => JSON.stringify(bounds());
let pages: Leaf[] = [];
/** the map of one page, as things are now */
function mapOf(id: string): Atlas {
  const had = maps.get(id);
  if (!had) {
    const a = chart(log, people, undefined, id);
    maps.set(id, { a, n: log.length });
    return a;
  }
  if (had.n < log.length) {
    const none = undoneIn(log);
    for (const e of log.slice(had.n)) had.a.step(e, none);
    had.n = log.length;
  }
  return had.a;
}
/** the page where something is: a page itself on its own, and what went behind another where that is */
const pageWith = (id: string) => sheets(board).get(board.things.has(id) ? id : (board.aka.get(id) ?? "")) ?? "";
const pageName = (id: string) => (pages.length ? pages : leaves(board)).find((p) => p.id === id)?.name ?? "";
/** `quiet`: the address says it already */
function turnTo(id: string, o: { quiet?: boolean } = {}) {
  if (id && board.things.get(id)?.page === undefined) id = pageWith(id);
  if (id === leaf) return;
  cams.set(leaf, { ...cam, of: shape() });
  pick(null);
  say("", 0);
  letGo(false);
  leaf = id;
  if (!o.quiet) history.pushState({ leaf }, "", home.at(leaf));
  atlas = upTo === null ? mapOf(leaf) : chart(log, people, upTo, leaf);
  board = atlas.board;
  // (the same thing may stand on both, and is no less another map)
  for (const e of els.values()) e.el.remove();
  els.clear();
  hills = new Map();
  hand.hidden = true;
  own = null;
  follow = true;
  render();
  count();
  const was = cams.get(leaf);
  if (was?.of === shape()) {
    follow = false;
    Object.assign(cam, { x: was.x, y: was.y, z: was.z });
    place(false, true);
  } else open();
  if (!still && !calm.matches) things.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" });
  home.eyes?.(null, leaf);
}
/** the page they are on may have been given up, or put away with what it was about: then they are where its things are now */
function settleOn() {
  const now = leaf && board.things.get(leaf)?.page === undefined ? pageWith(leaf) : leaf;
  if (now === leaf && atlas.leaf === leaf) return;
  leaf = now;
  history.replaceState({ ...history.state, leaf }, "", home.at(leaf));
  atlas = mapOf(leaf);
  board = atlas.board;
  if (first) return;
  for (const e of els.values()) e.el.remove();
  els.clear();
  cams.clear();
  requestAnimationFrame(() => open());
}
/** a page they have just begun, or given to a branch: they go there when it has come */
let arriving = "";
function arrive() {
  if (!arriving || board.things.get(arriving)?.page === undefined || upTo !== null) return;
  const to = arriving,
    from = leaf;
  arriving = "";
  turnTo(to);
  cams.delete(from); // (its map has just become another)
}

const pageBar = $("#pages"),
  leafButton = $("#leaf"),
  backButton = $("#back"),
  leafList = $("#leaves"),
  leafNew = leafList.querySelector("input")!;
/** the name at the top: quiet as long as there is one page, and with a dot when another has something new, or for them */
function tellPages() {
  pages = leaves(board);
  const p = pages.find((x) => x.id === leaf),
    l = calling();
  pageBar.hidden = !board.things.size || still;
  leafButton.firstElementChild!.textContent = p?.name ?? "";
  pageBar.classList.toggle("one", pages.length < 2);
  leafButton.classList.toggle(
    "else",
    [...l].some(([id, c]) => id !== leaf && (c.yours > 0 || c.fresh > 0)),
  );
  backButton.hidden = !leaf;
  if (leaf) backButton.title = `Back to “${pageName(p?.in ?? "")}”`;
  backButton.setAttribute("aria-label", backButton.title);
  if (!leafList.hidden) fillPages();
}
/** what waits on each page: how much is for them, and how much is new */
function calling() {
  const out = new Map(pages.map((p) => [p.id, { yours: 0, fresh: 0 }]));
  if (pages.length < 2 || upTo !== null) return out;
  const at = sheets(board);
  for (const t of forMe()) out.get(at.get(t.id)!)!.yours++;
  for (const t of fresh()) out.get(at.get(t.id)!)!.fresh++;
  return out;
}
/** the pages, each under the one its line stands on */
function fillPages() {
  const l = calling(),
    rows: { p: Leaf; deep: number }[] = [],
    add = (p: Leaf, deep: number) => {
      if (rows.some((r) => r.p === p)) return;
      rows.push({ p, deep });
      for (const k of pages) if (k.id && k.in === p.id && p.id) add(k, deep + 1);
    };
  for (const p of pages) if (!p.id || !p.in) add(p, 0);
  for (const p of pages) add(p, 0);
  leafList.firstElementChild!.innerHTML = rows
    .map(({ p, deep }) => {
      const c = l.get(p.id)!,
        side = c.yours
          ? `<span class="mine">${c.yours} for you</span>`
          : c.fresh
            ? `<span class="mine">${c.fresh} new</span>`
            : `<span>${p.ids.length - 1}</span>`;
      return `<button role="option" aria-selected="${p.id === leaf}" data-leaf="${esc(p.id)}" style="--deep:${Math.min(deep, 3)}"${p.id && board.things.get(p.id)!.state === "dropped" ? ` class="past"` : ""}><span dir="auto">${esc(p.name)}</span>${side}</button>`;
    })
    .join("");
  leafList.querySelector("form")!.hidden = upTo !== null;
}
function listPages(show: boolean, keys = true) {
  if (show && pageBar.hidden) return;
  leafList.hidden = !show;
  leafButton.setAttribute("aria-expanded", String(show));
  if (!show) return stage.focus({ preventScroll: true });
  leafNew.value = "";
  fillPages();
  if (keys) leafList.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
}
leafButton.onclick = () => listPages(!!leafList.hidden, !matchMedia("(pointer:coarse)").matches);
backButton.onclick = () => turnTo(pages.find((p) => p.id === leaf)?.in ?? "");
leafList.addEventListener("click", (e) => {
  const to = (e.target as HTMLElement).closest<HTMLElement>("[data-leaf]");
  if (!to) return;
  listPages(false);
  turnTo(to.dataset.leaf!);
});
leafList.addEventListener("keydown", (e) => {
  e.stopPropagation();
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === "Escape") return listPages(false);
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
  e.preventDefault();
  const l = [...leafList.querySelectorAll<HTMLElement>("[data-leaf], input")];
  l[(l.indexOf(document.activeElement as HTMLElement) + (e.key === "ArrowDown" ? 1 : -1) + l.length) % l.length]?.focus();
});
leafList.querySelector("form")!.onsubmit = async (e) => {
  e.preventDefault();
  const text = leafNew.value.trim();
  if (!text) return leafNew.focus();
  const err = await post("page", { text });
  if (err) return say(err);
  listPages(false);
  arriving = answered.id ?? "";
  arrive();
};
addEventListener(
  "pointerdown",
  (e) => {
    if (!leafList.hidden && !leafList.contains(e.target as Node) && !leafButton.contains(e.target as Node)) listPages(false);
  },
  true,
);

// ---- looking closer
function mark() {
  for (const e of things.querySelectorAll(".sel")) e.classList.remove("sel");
  if (sel) elOf(sel)?.classList.add("sel");
  thin();
  wire();
}
function goTo(id: string, o: { select?: boolean } = {}) {
  // (what is on another page is shown there; a page itself is all of it)
  const to = pageWith(id);
  if (to !== leaf) {
    turnTo(to);
    if (to === id) return;
  }
  if (o.select !== false) pick(id);
  if (boxOf(id)) show(around(id), { max: 1, min: narrow() ? 0.72 : 0.8 });
  if (cam.z >= 0.72) {
    const b = boxOf(id)!,
      f = free(),
      x = b.x * cam.z + cam.x,
      y = b.y * cam.z + cam.y;
    if (x < 10 || y < 10 || x + b.w * cam.z > f.w - 10 || y + b.h * cam.z > f.h - 10) {
      cam.x = f.w / 2 - (b.x + b.w / 2) * cam.z;
      cam.y = f.h / 2 - (b.y + b.h / 2) * cam.z;
      place(true);
    }
  }
}
/** what was tapped, and the card that opened under it, come out from behind the panel and the edges: no further than that takes */
function bring(id: string) {
  const b = boxOf(id);
  if (!b) return;
  const f = free(),
    q = fan.of ? fan.box : b,
    a = fan.of ? atlas.spots.get(fan.of)! : null,
    x0 = Math.min(b.x, q.x, a ? a.x - a.w / 2 : Infinity),
    y0 = Math.min(b.y, q.y, a ? a.y - a.h / 2 : Infinity),
    w = (Math.max(b.x + b.w, q.x + q.w) - x0) * cam.z,
    h = (Math.max(b.y + b.h, q.y + q.h) - y0) * cam.z,
    keep = (at: number, long: number, room: number) => Math.min(Math.max(at, 10), Math.max(10, room - 10 - long)),
    x = keep(x0 * cam.z + cam.x, w, f.w) - x0 * cam.z,
    y = keep(y0 * cam.z + cam.y, h, f.h) - y0 * cam.z;
  if (Math.abs(x - cam.x) < 1 && Math.abs(y - cam.y) < 1) return;
  cam.x = x;
  cam.y = y;
  place(true);
}
function pick(id: string | null) {
  peek = "";
  body.classList.toggle("picked", !!id); // (pictures come to full strength)
  sel = id && board.things.has(id) ? id : null;
  if (line?.of !== sel) line = null;
  if (onto !== sel) onto = null; // (chosen with the keys, while the mouse rests on another)
  if (using !== sel) using = null;
  home.eyes?.(sel, leaf);
  mark();
  stir();
  detail();
}
// What someone writes is kept on the device from the first letter: a phone drops a page from memory whenever it likes.
const DRAFTS = "draft:" + name,
  stored = () => {
    try {
      return new Map<string, string>(JSON.parse(localStorage.getItem(DRAFTS) ?? "[]"));
    } catch {
      return new Map<string, string>();
    }
  };
let drafts = stored();
function keep(id: string, v: string) {
  drafts = new Map([...drafts, ...stored()]);
  if (v.trim()) drafts.set(id, v);
  else drafts.delete(id);
  try {
    if (drafts.size) localStorage.setItem(DRAFTS, JSON.stringify([...drafts]));
    else localStorage.removeItem(DRAFTS);
  } catch {}
}
// The field stays the same one while someone writes, whatever changes around it; and nothing changes under a finger that is pressing.
const field = panel.querySelector("textarea")!,
  about = panel.querySelector<HTMLElement>(".about")!,
  wrong = panel.querySelector<HTMLElement>(".err")!,
  foot = panel.querySelector("footer")!;
let pressing = false,
  late = false;
panel.addEventListener("pointerdown", () => (pressing = true), true);
for (const k of ["pointerup", "pointercancel"])
  addEventListener(
    k,
    () => {
      if (pressing)
        setTimeout(() => {
          pressing = false;
          if (late) {
            late = false;
            detail();
          }
        }, 250);
    },
    true,
  );
/** the thing whose whole thread is open, and the last thing said in the panel */
let earlier = "",
  lastSaid = "",
  lastBusy = false;
const drawn = new Map<HTMLElement, string>(),
  same = (el: HTMLElement, html: string) => {
    if (drawn.get(el) !== html) {
      drawn.set(el, html);
      el.innerHTML = html;
    }
  };
/** what can be done with a thing, behind the three dots: the panel itself is for reading and adding */
function acts(show: boolean) {
  foot.hidden = !show;
  panel.querySelector(".acts")!.setAttribute("aria-expanded", String(show));
}
document.addEventListener("pointerdown", (e) => {
  if (!foot.hidden && !(e.target as HTMLElement).closest?.("#panel footer, #panel .acts")) acts(false);
});
/** how much hangs from a thing */
const below = (id: string): number => [...board.things.values()].reduce((n, t) => n + (t.parent === id ? 1 + below(t.id) : 0), 0);
function detail(err = "") {
  const t = sel ? board.things.get(sel) : null;
  // (on a phone the page in use has the screen to itself; its words above it open the rest)
  if (!t || still || (using && narrow())) {
    panel.hidden = true;
    panel.dataset.of = "";
    return;
  }
  const other = panel.dataset.of !== t.id;
  if (pressing && !other && !err) {
    late = true;
    return;
  }
  const holds = [...board.things.values()].filter((x) => x.rests.includes(t.id)),
    at = sheets(board),
    go = (x: Thing) => {
      const on = at.get(x.id)!;
      return `<dd><a data-go="${esc(x.id)}">${brief(plainly(board, glance(x).head), 60)}</a>${on === leaf || on === x.id ? "" : ` <span class="mem">on ${brief(pageName(on), 32)}</span>`}</dd>`;
    },
    page = t.body?.t === "html",
    // (which lines it is about: those it points at, or the one that was tapped in it)
    lines = line?.of === t.id ? linesIn(t, line.lines) : linesOf(board, t),
    tied = ties(board)
      .filter((l) => !l.rests && (l.a === t.id || l.z === t.id))
      .map((l) => ({ x: board.things.get(l.a === t.id ? l.z : l.a)!, word: l.word }));
  const large = page || ((t.body?.t === "image" || t.body?.t === "svg") && atlas.land.get(t.id)?.past !== 2),
    act = (does: string, name: string, what: string) => `<button role="menuitem" ${does}><b>${name}</b>${what}</button>`;
  const busy = on.get(t.id) ?? t.talk.map((s) => on.get(s.id)).find(Boolean),
    mineToSay = putTo(board).some((x) => x.id === t.id && x.to === people[0]),
    kind = {
      ask: "Question",
      idea: "",
      for: "For",
      against: "Against",
      fact: "Fact",
      so: "Conclusion",
      do: "To do",
      show: page ? "To try" : "Figure",
      note: "Note",
    }[t.kind];
  const one = alone(board, t),
    low = about.scrollHeight - about.scrollTop - about.clientHeight < 30;
  same(
    about,
    `${lines ? `<p class="said1">${atLines(lines.lines).replace(/^l/, "L")}<code>${esc(lines.text)}</code></p>` : ""}<p class="big" dir="auto">${one ? esc(one.name) : rich(board, t.text)}</p>${cards(board, t)}${t.more ? `<p dir="auto">${rich(board, t.more)}</p>` : ""}${large ? "" : t.body && (atlas.land.get(t.id)?.past === 2 || t.body.t === "names" || start(t.body, reach(board, t)).left) ? shows(board, name, t, 1, true) : ""}<dl><dt>${[kind, t.state && (t.kind === "do" && t.state === "settled" ? "done" : t.state), esc(t.by), ago(t.at)].filter(Boolean).join(", ")}</dt>${t.why ? `<dd>${rich(board, t.why)}</dd>` : ""}` +
      (t.src.length
        ? `<dt>${t.src.every(unread) ? "Names as its source" : "Held up by"}</dt>${t.src.map((s) => `<dd>${s.t === "url" ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.url)}</a>` : esc(full(s))}${unread(s) ? ` <span class="mem">from memory, nobody has opened it yet</span>` : ""}</dd>`).join("")}`
        : "") +
      (t.rests.length
        ? `<dt>Rests on</dt>${t.rests
            .map((r) => board.things.get(r))
            .filter(Boolean)
            .map((x) => go(x!))
            .join("")}`
        : "") +
      (holds.length ? `<dt>Holds up</dt>${holds.map(go).join("")}` : "") +
      (tied.length ? `<dt>Tied to</dt>${tied.map((l) => go(l.x) + (l.word ? `<dd>${esc(l.word)}</dd>` : "")).join("")}` : "") +
      `</dl>${thread(board, name, t, earlier === t.id, upTo === null ? busy : undefined)}`,
  );
  const names = about.querySelector<HTMLElement>(".roll");
  if (names) roll(names, t, desk);
  // (what was just said is in sight, and that someone is on it, unless they are reading further up)
  const said = t.talk.at(-1)?.id ?? "";
  if (!other && (said !== lastSaid || (low && !!busy !== lastBusy))) about.scrollTop = about.scrollHeight;
  lastSaid = said;
  lastBusy = !!busy;
  same(
    foot,
    act(`data-act="up"`, "Raise", "stands out more") +
      act(`data-act="down"`, "Lower", "stands out less") +
      act(`data-act="link"`, "Link", "tie it to something else") +
      (below(t.id) > 4 && !on.has("~tidy") ? act(`data-act="tidy"`, "Tidy", "to what stands now") : "") +
      (t.page !== undefined
        ? act(`data-act="unpage"`, "Rejoin", "back on the map it left")
        : t.id === pages[0]?.middle
          ? ""
          : act(`data-act="page"`, "Page", "a map of its own")) +
      "<hr>" +
      (t.state
        ? act(`data-do=""`, "Reopen", "it isn't decided after all")
        : (t.kind === "do" ? act(`data-do="settled"`, "Done", "it has been done") : act(`data-do="settled"`, "Settle", "this is decided")) +
          act(`data-do="dropped"`, "Drop", "this isn't it")),
  );
  if (other || upTo !== null) acts(false);
  panel.querySelector<HTMLElement>(".acts")!.hidden = field.parentElement!.hidden = upTo !== null;
  const icon = panel.querySelector<HTMLElement>('.top [data-act="big"]')!;
  icon.hidden = !large;
  panel.style.setProperty("--icons", `${(upTo === null ? 58 : 26) + (large ? 32 : 0)}px`);
  field.placeholder = line?.of === t.id ? `About ${atLines(line.lines)}` : mineToSay ? "Your answer" : "Add to this";
  light();
  wrong.textContent = err;
  wrong.hidden = !err;
  if (other) {
    panel.dataset.of = t.id;
    field.value = drafts.get(t.id) ?? "";
    along(field, t.id);
  }
  panel.hidden = false;
  if (other) about.scrollTop = 0;
}
// ---- a picture that goes along: chosen, taken, pasted or dropped. It's drawn anew before it leaves the device, no larger than it needs to be;
// that also takes out where and when it was taken
interface Picture {
  blob: Blob | Promise<Blob>;
  small: HTMLCanvasElement;
  file?: string;
  /** drawn by hand: its lines, to go on with, and how wide they are */ drawn?: { strokes: Stroke[]; wide: number };
}
/** those not sent yet, by the thing they're for, as the drafts are ("" is the box for a new spark). More than one only when one came back */
const pictures = new Map<string, Picture[]>();
/** how many are being drawn or sent: a page doesn't renew itself while something is under way */
let underWay = 0;
async function redrawn(f: Blob): Promise<Picture | null> {
  try {
    const im = await createImageBitmap(f, { imageOrientation: "from-image" }),
      draw = (most: number) => {
        const k = Math.min(1, most / Math.max(im.width, im.height)),
          c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(im.width * k));
        c.height = Math.max(1, Math.round(im.height * k));
        c.getContext("2d")!.drawImage(im, 0, 0, c.width, c.height);
        return c;
      },
      as = (c: HTMLCanvasElement, t: string, q?: number) => new Promise<Blob | null>((r) => c.toBlob(r, t, q)),
      c = draw(1600);
    // (a drawing or a screen stays sharp as a PNG; a photo would be far too large as one)
    let blob = f.type === "image/png" ? await as(c, "image/png") : null;
    if (!blob || blob.size > 1_500_000) {
      const g = c.getContext("2d")!;
      g.globalCompositeOperation = "destination-over";
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      blob = await as(c, "image/jpeg", 0.86);
    }
    return blob && { blob, small: draw(320) };
  } catch {
    return null;
  }
}
/** what goes along, beside the words, until both are sent */
function along(where: HTMLTextAreaElement, key: string) {
  const box = where.parentElement!,
    all = pictures.get(key) ?? [];
  for (const e of box.querySelectorAll(".along")) e.remove();
  box.classList.toggle("with", all.length > 0);
  for (const p of all) {
    const d = document.createElement("div");
    d.className = "along";
    d.innerHTML = `<button type="button" aria-label="Without the picture">×</button>`;
    d.prepend(p.small);
    p.small.classList.toggle("ink", !!p.drawn);
    // (a tap on their own drawing goes on with it)
    p.small.onclick =
      p.drawn && key === ""
        ? () => (
            attach(
              "",
              all.filter((x) => x !== p),
            ),
            startPad(p.drawn!.strokes)
          )
        : null;
    p.small.title = p.small.onclick ? "Go on drawing" : "";
    d.querySelector("button")!.onclick = () =>
      attach(
        key,
        all.filter((x) => x !== p),
      );
    where.before(d);
  }
}
function attach(key: string, all: Picture[]) {
  if (all.length) pictures.set(key, all);
  else pictures.delete(key);
  if (key === "") along(words, "");
  else if (sel === key && panel.dataset.of === key) along(field, key);
}
/** where something for this thing goes now: it may have been merged into another, or taken back */
const nowAt = (id: string) => {
  const to = atlas.board.aka.get(id) ?? id;
  return atlas.board.things.has(to) ? to : "";
};
async function give(key: string, f: Blob | null | undefined) {
  if (!f) return;
  if (!key && pad.on && pad.strokes.length) return say("One at a time: add the drawing first, then the picture");
  underWay++;
  const p = await redrawn(f);
  underWay--;
  if (!p) return say("That picture can't be read");
  const to = key && nowAt(key);
  const all = pictures.get(to) ?? [];
  attach(to, [...(all.at(-1)?.drawn ? all : all.slice(0, -1)), p]); // (it takes the place of another picture, never of a drawing)
  if (to === "") {
    if (key && spark.hidden) openSpark(null);
    if (!spark.hidden) words.focus();
  } else if (sel === to) field.focus();
  else say(`The picture is kept with “${plainly(board, atlas.board.things.get(to)!.text).slice(0, 40)}”`);
}
/** what didn't get through goes back to where it was written, before what was written there since; if that thing is gone, to a spark of its own */
function giveBack(id: string, text: string, pic: Picture | undefined, err: string) {
  const to = id && nowAt(id),
    here = to === "" ? words.value : sel === to && panel.dataset.of === to ? field.value : (drafts.get(to) ?? ""),
    back = [text, here].filter((x) => x.trim()).join("\n");
  keep(to, back);
  if (pic) attach(to, [pic, ...(pictures.get(to) ?? [])]);
  if (to === "") {
    words.value = back;
    if (spark.hidden) openSpark(null);
    spark.querySelector("span")!.textContent = err;
  } else if (sel === to) {
    field.value = back;
    detail(err);
  } else say(err);
}
/** words and pictures waiting on what was merged go along to what it became part of */
function movedAlong() {
  if (upTo !== null || composing) return;
  for (const [was, to] of atlas.board.aka) {
    const v = drafts.get(was),
      p = pictures.get(was);
    if (v?.trim()) {
      const all = [drafts.get(to), v].filter((x) => x?.trim()).join("\n");
      keep(was, "");
      keep(to, all);
      if (sel === to && panel.dataset.of === to) field.value = all;
    }
    if (p) {
      pictures.delete(was);
      attach(to, [...(pictures.get(to) ?? []), ...p]);
    }
  }
}
async function sendWith(p: Picture | undefined, data: object): Promise<string> {
  underWay++;
  try {
    return await sent(p, data);
  } finally {
    underWay--;
  }
}
async function sent(p: Picture | undefined, data: object): Promise<string> {
  if (p && !p.file) {
    try {
      const v = await home.picture(await p.blob);
      if (!v.file) return v.error ?? "The picture didn't go through.";
      p.file = v.file;
    } catch {
      return "The board can't be reached. Your words and the picture are still here.";
    }
  }
  return post("spark", { ...data, ...(p && { picture: p.file }), ...(p?.drawn && { ink: p.drawn.wide }) });
}
const chooser = $<HTMLInputElement>("#file");
let choosingFor: string | null = null;
document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest(".pic1");
  if (!b) return;
  choosingFor = b.closest("#spark") ? "" : sel;
  chooser.value = "";
  chooser.click();
});
chooser.onchange = () => choosingFor !== null && give(choosingFor, chooser.files?.[0]);
const pictureIn = (d: DataTransfer | null) => [...(d?.files ?? [])].find((f) => f.type.startsWith("image/"));
document.addEventListener("paste", (e) => {
  const f = pictureIn(e.clipboardData);
  if (!f || upTo !== null || still) return;
  // (cells and slides bring a picture of themselves with their words: into a field go the words)
  if ((e.target as HTMLElement).closest?.("input, textarea") && e.clipboardData!.types.includes("text/plain")) return;
  e.preventDefault();
  if (document.activeElement === field && sel) return void give(sel, f);
  if (spark.hidden) openSpark(null);
  give("", f);
});
stage.addEventListener("dragover", (e) => {
  if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
});
stage.addEventListener("drop", (e) => {
  const f = pictureIn(e.dataTransfer);
  e.preventDefault();
  if (!f || upTo !== null) return;
  const id = thingAt(e);
  if (id) {
    pick(id);
    return void give(id, f);
  }
  openSpark({ x: e.clientX, y: e.clientY });
  give("", f);
});
let answered: { id?: string } = {}; // (what the server said last)
async function post(what: string, data: unknown): Promise<string> {
  try {
    const v = await home.ask(what, data);
    if (!v.error) answered = v;
    return v.error ?? "";
  } catch {
    return "The board can't be reached. Your words are still here.";
  }
}
// ---- "@" and a few letters: someone the board knows by name, in both places where they write
const desk: Desk = {
  board: () => board,
  post,
  leaf: () => leaf,
  people: () => [...people, "you", "claude"],
  say,
  still: () => upTo !== null,
};
{
  const at = picker(desk);
  at(field);
  at(document.querySelector<HTMLTextAreaElement>("#spark textarea")!);
}
async function send() {
  const id = sel,
    text = field.value,
    [pic, ...rest] = pictures.get(id ?? "") ?? [];
  if (!id || (!text.trim() && !pic)) return;
  field.value = "";
  keep(id, "");
  attach(id, rest);
  const err = await sendWith(pic, { on: id, text, ...(line?.of === id && { lines: line.lines }) });
  if (err) return giveBack(id, text, pic, err);
  stay(answered.id, true);
  // (what comes back lands there, beside their own words)
  if (sel === id && !field.value.trim() && !pictures.has(id)) field.blur();
  if (sel === id) detail();
}
let composing = false;
panel.addEventListener("compositionstart", () => (composing = true));
panel.addEventListener("compositionend", () =>
  setTimeout(() => {
    composing = false;
    movedAlong();
  }),
);
field.addEventListener("input", () => {
  if (sel) keep(sel, field.value);
});
panel.addEventListener("keydown", (e) => {
  e.stopPropagation();
  if (e.isComposing || composing || e.keyCode === 229) return;
  if (e.key === "Enter" && !e.shiftKey && !matchMedia("(pointer:coarse)").matches && e.target === field) {
    e.preventDefault();
    send();
  }
  if (e.key === "Escape") {
    if (!foot.hidden) return acts(false);
    pick(null);
    stage.focus();
  }
});
panel.addEventListener("click", async (e) => {
  const el = e.target as HTMLElement,
    go = el.closest<HTMLElement>("[data-go]"),
    act = el.closest<HTMLElement>("[data-do]"),
    more = el.closest<HTMLElement>("[data-act]")?.dataset.act;
  if (el.closest(".acts")) return acts(!!foot.hidden);
  if (guess(el, sel)) return;
  if (!go && toLine(el, sel)) return;
  // (raised or lowered, it may well be once more)
  if (el.closest("footer") && more !== "up" && more !== "down") acts(false);
  if (el instanceof HTMLImageElement && el.dataset.big) openBig(el.dataset.big, false, el);
  else if (sel && el.matches(".pic img")) openBig(sel, false, el);
  else if (el.closest(".x0")) {
    pick(null);
    stage.focus();
  } else if (go) goTo(go.dataset.go!);
  else if (el.closest(".go")) send();
  else if (act && sel) {
    const err = await post("state", { id: sel, state: act.dataset.do });
    if (err) detail(err);
  } else if (more && sel) {
    if (more === "big") openBig(sel);
    else if (more === "tidy") tidy(sel);
    else if (more === "earlier") {
      earlier = sel;
      detail();
      about.scrollTop = about.scrollHeight;
    } else if (more === "unfold") {
      const err = await post("unfold", { id: sel });
      if (err) detail(err);
    } else if (more === "page") {
      const id = sel,
        name = plainly(board, glance(board.things.get(id)!).head);
      arriving = id;
      const err = await post("page", { id, page: true });
      if (err) {
        arriving = "";
        return detail(err);
      }
      arrive();
      say(`“${cut(name, 34)}” has a page of its own. Its line stays where it was`);
    } else if (more === "unpage") {
      const err = await post("page", { id: sel, page: false });
      if (err) detail(err);
    } else if (more === "link") {
      linking = sel;
      body.classList.add("linking");
      say("Now tap what it belongs with");
      if (narrow()) panel.hidden = true;
    } else {
      const err = await post("lift", { id: sel, by: more === "up" ? 1 : -1 });
      if (err) detail(err);
    }
  }
});
let linking: string | null = null,
  hintT = 0;
function say(t: string, ms = 6000) {
  hint.textContent = t;
  hint.hidden = !t;
  clearTimeout(hintT);
  hintT = window.setTimeout(() => (hint.hidden = true), ms);
}
const endLink = () => {
  linking = null;
  body.classList.remove("linking");
  hint.hidden = true;
};

// ---- hands on the board: drag the ground to move, a thing to place it (on touch: hold it first), pinch, wheel, tap
const down = new Map<number, { x: number; y: number }>();
let moved = 0,
  vel = { x: 0, y: 0, t: 0 },
  glide = 0,
  holdT = 0;
const mine = () => {
  follow = false;
  staying = false;
  cancelAnimationFrame(glide);
  if (flying) {
    cancelAnimationFrame(flying);
    flying = 0;
    Object.assign(cam, view);
    seenZ = 0;
  }
};
const thingAt = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>(".n")?.dataset.id ?? null;
function hold(id: string) {
  const under = (i: string): boolean =>
    i === id || (!!board.things.get(i)!.parent && !board.things.get(i)!.pin && under(board.things.get(i)!.parent!));
  const s = spotOf(id);
  if (!s) return;
  if (landing?.id === id) landing = null;
  held = {
    id,
    ids: new Set([...atlas.spots.keys()].filter(under)),
    x: s.x,
    y: s.y,
    dx: 0,
    dy: 0,
    from: { x: s.x, y: s.y },
    ...(s.in && { w: s.w, h: s.h }),
  };
  grip();
}
/** the map may have moved under the hand: what is held stays where the hand is */
function grip() {
  for (const h of [held, landing]) {
    const s = h && atlas.spots.get(h.id);
    if (!h) continue;
    if (!s) {
      if (h === held) held = null;
      else landing = null;
      continue;
    }
    const dx = h.x - s.x,
      dy = h.y - s.y;
    if (dx === h.dx && dy === h.dy && h !== held) continue;
    h.dx = dx;
    h.dy = dy;
    for (const i of h.ids) {
      const p = spotOf(i),
        e = elOf(i);
      if (p && e) {
        e.style.transform = `translate(${p.x - p.w / 2}px,${p.y - p.h / 2}px)`;
        if (h === held) e.classList.add("held");
      }
    }
  }
  if (held) wire();
}
async function letGo(keep: boolean) {
  const h = held;
  if (!h) return;
  held = null;
  for (const i of h.ids) elOf(i)?.classList.remove("held");
  if (!keep || !inHand(h)) return (thin(), position());
  landing = h;
  const err = await post("move", { id: h.id, at: { x: h.x, y: h.y } });
  if (err) {
    if (landing === h) landing = null;
    position();
    say(err);
  }
}
/** the board has heard where they put it (and maybe more since: it may have been taken back at once) */
const landed = (news: Entry[]) => {
  const l = landing;
  if (!l) return;
  const there = (p?: { x: number; y: number } | null) => !!p && Math.abs(p.x - l.x) <= 1 && Math.abs(p.y - l.y) <= 1;
  if (
    !board.things.has(l.id) ||
    there(board.things.get(l.id)!.pin) ||
    news.some((e) => e.ops.some((o) => o.op === "set" && o.id === l.id && there(o.pin)))
  )
    landing = null;
};
stage.addEventListener("pointerdown", (e) => {
  if (e.button) return;
  mine();
  if (!down.size) moved = 0;
  down.set(e.pointerId, { x: e.clientX, y: e.clientY });
  vel = { x: 0, y: 0, t: e.timeStamp };
  clearTimeout(holdT);
  if (down.size > 1) {
    letGo(false);
    return;
  }
  const id = thingAt(e);
  if (upTo !== null || linking || (e.target as HTMLElement).closest("a,.page.live:not(.peek)")) return;
  const touch = e.pointerType === "touch",
    at = { x: e.clientX, y: e.clientY };
  // (what a page is about stays in its middle)
  if (id && id !== leaf && !body.classList.contains("far")) {
    if (touch)
      holdT = window.setTimeout(() => {
        if (moved < 6 && down.size === 1) {
          hold(id);
          navigator.vibrate?.(8);
        }
      }, 380);
    else hold(id);
  } else if (!id && touch)
    holdT = window.setTimeout(() => {
      if (moved < 6 && down.size === 1) {
        moved = 99;
        openSpark(at);
      }
    }, 520);
});
stage.addEventListener("pointermove", (e) => {
  const p = down.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x,
    dy = e.clientY - p.y;
  if (down.size === 1) {
    moved += Math.hypot(dx, dy);
    if (moved < 5) return;
    if (!held) clearTimeout(holdT);
    if (!stage.classList.contains("drag")) {
      stage.classList.add("drag");
      stage.setPointerCapture(e.pointerId);
    }
    if (held) {
      const was = inHand(held);
      held.x += dx / cam.z;
      held.y += dy / cam.z;
      // (off its card, which closes)
      if (!was && atlas.spots.get(held.id)?.in) thin();
      grip();
    } else {
      cam.x += dx;
      cam.y += dy;
      const dt = Math.max(1, e.timeStamp - vel.t);
      vel = { x: vel.x * 0.6 + (dx / dt) * 0.4, y: vel.y * 0.6 + (dy / dt) * 0.4, t: e.timeStamp };
      place();
    }
  } else {
    moved = 99;
    const o = [...down].find(([i]) => i !== e.pointerId)![1],
      was = Math.hypot(p.x - o.x, p.y - o.y),
      now = Math.hypot(e.clientX - o.x, e.clientY - o.y);
    cam.x += dx / 2;
    cam.y += dy / 2;
    if (was > 0) zoomAt((e.clientX + o.x) / 2, (e.clientY + o.y) / 2, now / was);
  }
  p.x = e.clientX;
  p.y = e.clientY;
});
const up = (e: PointerEvent) => {
  clearTimeout(holdT);
  if (!down.delete(e.pointerId)) return;
  const drag = stage.classList.contains("drag"),
    had = !!held;
  if (down.size) return;
  stage.classList.remove("drag");
  letGo(e.type === "pointerup");
  if (drag && !had && e.pointerType === "touch" && e.timeStamp - vel.t < 60 && Math.hypot(vel.x, vel.y) > 0.15) {
    let last = performance.now();
    const go = (t: number) => {
      const dt = Math.min(40, t - last);
      last = t;
      cam.x += vel.x * dt;
      cam.y += vel.y * dt;
      const k = Math.exp(-dt / 320);
      vel.x *= k;
      vel.y *= k;
      place();
      if (Math.hypot(vel.x, vel.y) > 0.02) glide = requestAnimationFrame(go);
    };
    glide = requestAnimationFrame(go);
  }
};
stage.addEventListener("pointerup", up);
stage.addEventListener("pointercancel", up);
stage.addEventListener("click", async (e) => {
  if (moved >= 5) {
    e.preventDefault();
    return;
  }
  const el = e.target as HTMLElement,
    id = thingAt(e);
  if (linking) {
    const from = linking;
    endLink();
    if (id && id !== from) {
      const err = await post("link", { from, to: id });
      if (err) say(err);
    }
    return pick(from);
  }
  const go = el.closest<HTMLElement>("[data-go]");
  if (go) return goTo(go.dataset.go!);
  if (el.closest("a[href]")) return;
  if (id && here(id)?.holds !== undefined) return turnTo(id);
  if (body.classList.contains("far") && id) return goTo(id);
  const fig = el.closest<HTMLElement>("[data-fig]");
  if (fig) return use(fig, e.clientX, e.clientY);
  using = null;
  if (guess(el, id)) return;
  // (a picture opens by itself; its words choose it. On a phone the map is left as it was, for when it closes)
  const pic = id && el.closest(".pic img");
  if (!toLine(el, id)) pick(pic && narrow() ? null : id);
  if (sel && !pic) bring(sel);
  if (el.closest("small")) about.scrollTop = about.scrollHeight;
  if (pic) openBig(id, false, pic);
});
/** a line of a code was tapped: what is said next is about that one. Tapped again, it is about all of it */
function toLine(el: HTMLElement, id: string | null): boolean {
  const n = +(el.closest<HTMLElement>("[data-l]")?.dataset.l ?? 0);
  if (!n || !id || upTo !== null || board.things.get(id)?.body?.t !== "code") return false;
  const same = line?.of === id && line.lines[0] === n;
  if (sel !== id) pick(id);
  line = same ? null : { of: id, lines: [n, n] };
  light();
  detail();
  return true;
}
/** someone has chosen an answer, or wants to try once more */
function guess(el: HTMLElement, id: string | null): boolean {
  const b = el.closest<HTMLButtonElement>("[data-g]");
  if (!b || b.disabled || !id || upTo !== null) return false;
  const n = +b.dataset.g!,
    at = `${id} ${stamp(board.things.get(id)!.body!)}`;
  guessed.now.set(at, n < 0 ? null : n);
  render();
  detail();
  if (n >= 0)
    post("guess", { id, n }).then((err) => {
      if (!err) return;
      guessed.now.delete(at);
      render();
      say(err);
    });
  return true;
}
let peekT = 0;
stage.addEventListener("pointerover", (e) => {
  if (e.pointerType !== "mouse") return;
  const to = thingAt(e);
  if (to !== onto) {
    onto = to;
    light();
  }
  // (pointed at, a row of dots says what it holds)
  const at = thingAt(e);
  pointedAt(
    (at && atlas.spots.get(at)?.in) || ((e.target as HTMLElement).id === "fan" ? fan.of : ""),
    (e.target as HTMLElement).closest<HTMLElement>("[data-fig]")?.dataset.fig ?? null,
  );
});
// (on the bar, the panel or the name of the page they point at nothing on the map)
stage.addEventListener("pointerleave", (e) => {
  if (e.pointerType !== "mouse") return;
  pointedAt("", null);
  onto = null;
  light();
});
function pointedAt(row: string, id: string | null) {
  clearTimeout(peekT);
  if (row !== peek)
    peekT = window.setTimeout(
      () => {
        if (down.size || held) return;
        peek = row;
        thin();
        wire();
      },
      row ? 120 : 320,
    );
  clearTimeout(overT);
  if (id !== over)
    overT = window.setTimeout(
      () => {
        if (down.size || linking) return;
        over = id;
        stir();
      },
      id ? 140 : 260,
    );
}
stage.addEventListener("dblclick", (e) => {
  if (!thingAt(e) && upTo === null) openSpark({ x: e.clientX, y: e.clientY });
});

// ---- a spark: a thought put down anywhere
const spark = $<HTMLFormElement>("#spark"),
  words = spark.querySelector("textarea")!;
let sparkAt: { x: number; y: number } | null = null,
  choosing = false;
function openSpark(at: { x: number; y: number } | null) {
  pick(null);
  sparkAt = at && { x: (at.x - cam.x) / cam.z, y: (at.y - cam.y) / cam.z };
  const x = at?.x ?? innerWidth / 2,
    y = at?.y ?? innerHeight * 0.6;
  spark.style.left = Math.max(12, Math.min(innerWidth - 342, x - 24)) + "px";
  spark.style.top = Math.max(12, Math.min(innerHeight - 170, y - 24)) + "px";
  spark.hidden = false;
  spark.querySelector("span")!.textContent = ears ? `${ears.split(",")[0]} is listening` : "Kept for the next agent";
  words.focus();
}
// ---- drawn by hand, in the same box
const pad = drawingPad(spark, spark.querySelector(".pad")!, () => {
    spark.querySelector<HTMLButtonElement>(".wipe")!.disabled = !pad.strokes.length;
  }),
  pen = spark.querySelector<HTMLElement>(".pen")!,
  SAYS = words.placeholder;
function startPad(strokes: Stroke[] = []) {
  words.blur(); // (on a phone the keyboard goes, and there is room)
  spark.classList.add("drawing");
  pen.setAttribute("aria-pressed", "true");
  words.placeholder = "Words, if it needs any";
  pad.open(strokes);
}
/** put away: it closes in around the ink and goes along with the words */
function endPad() {
  if (!pad.on) return;
  const strokes = pad.close();
  spark.classList.remove("drawing");
  pen.setAttribute("aria-pressed", "false");
  words.placeholder = SAYS;
  if (!strokes.length) return;
  const { blob, small, wide } = inked(strokes);
  attach("", [...(pictures.get("") ?? []), { blob, small, drawn: { strokes, wide } }]);
}
pen.onclick = () => {
  if (!pad.on) return startPad();
  words.focus();
};
words.addEventListener("focus", endPad);
spark.querySelector<HTMLElement>(".back")!.onclick = () => pad.undo();
spark.querySelector<HTMLElement>(".wipe")!.onclick = () => pad.clear();
function closeSpark() {
  endPad();
  spark.hidden = true;
  stage.focus();
}
// (the box is empty the moment they send, so what they type next is a thought of its own; if it didn't get through, their words come back)
async function putSpark() {
  if (pad.on && !pad.strokes.length && !words.value.trim() && !pictures.has("")) return; // (nothing yet: the pad stays)
  endPad();
  const text = words.value.trim(),
    at = sparkAt,
    [pic, ...rest] = pictures.get("") ?? [];
  if (!text && !pic) return;
  words.value = "";
  keep("", "");
  attach("", rest);
  const err = await sendWith(pic, { text, ...(at && { at }), ...(leaf && { leaf }) });
  if (err) {
    giveBack("", text, pic, err);
    sparkAt = at;
    return;
  }
  if (!words.value.trim() && !pictures.has("")) closeSpark();
  else sparkAt = null;
  stay(answered.id);
}
words.value = drafts.get("") ?? "";
words.addEventListener("input", () => keep("", words.value));
/** what they were writing on is gone: their words and their picture move along with it, or to a thought of their own */
function orphan() {
  const v = field.value,
    was = sel!,
    now = board.aka.get(was),
    p = pictures.get(was);
  if (now) {
    // (it was merged: they are with the thing it became part of. What waited there has moved already)
    if (v.trim() && drafts.has(was)) keep(now, [drafts.get(now), v].filter((x) => x?.trim()).join("\n"));
    keep(was, "");
    return pick(now);
  }
  keep(was, "");
  pictures.delete(was);
  field.value = "";
  pick(null);
  if (!v.trim() && !p) return;
  openSpark(null);
  words.value = [words.value, v].filter((x) => x.trim()).join("\n");
  keep("", words.value);
  if (p) attach("", [...(pictures.get("") ?? []), ...p]);
  spark.querySelector("span")!.textContent = p
    ? "That was taken back. What you had for it is here"
    : "That was taken back. Your words are here";
}
spark.onsubmit = (e) => {
  e.preventDefault();
  putSpark();
};
spark.querySelector<HTMLElement>(".no")!.onclick = closeSpark;
words.addEventListener("compositionstart", () => (choosing = true));
words.addEventListener("compositionend", () => setTimeout(() => (choosing = false)));
spark.addEventListener("keydown", (e) => {
  e.stopPropagation();
  if (e.isComposing || choosing || e.keyCode === 229) return;
  if (e.key === "Escape") closeSpark();
  if (pad.on && (e.metaKey || e.ctrlKey) && e.key === "z") {
    e.preventDefault();
    pad.undo();
  }
  if (pad.on && e.key === "Enter" && !(e.target as Element).closest("button")) {
    e.preventDefault();
    return void putSpark();
  }
  if (e.key === "Enter" && !e.shiftKey && e.target === words && !matchMedia("(pointer:coarse)").matches) {
    e.preventDefault();
    putSpark();
  }
});
$("#plus").onclick = () => openSpark(null);
stage.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    mine();
    if (e.ctrlKey) pinched = performance.now();
    if (e.ctrlKey || e.metaKey) zoomAt(e.clientX, e.clientY, Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.011));
    else {
      const k = e.deltaMode ? 18 : 1;
      cam.x -= (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k;
      cam.y -= (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * k;
      place();
    }
  },
  { passive: false },
);
/** Safari tells of a pinch on a trackpad this way too. It counts where no wheel with ctrl came along with it, and no finger is on the glass */
let pinched = -1e9,
  spread = 1;
for (const g of ["gesturestart", "gesturechange"])
  document.addEventListener(g, (e: any) => {
    e.preventDefault();
    const by = g === "gesturestart" ? 1 : e.scale / spread;
    spread = g === "gesturestart" ? 1 : e.scale;
    if (by === 1 || !(by > 0) || down.size || shown.held || performance.now() - pinched < 300) return;
    if (shown.on) shown.pinch(e.clientX, e.clientY, by);
    else if (big.hidden && (e.target as Element).closest?.("#stage")) {
      mine();
      zoomAt(e.clientX, e.clientY, by);
    }
  });

function step(dx: number, dy: number) {
  const all = [...els].filter(([, e]) => !e.off && !e.dot).map(([id, e]) => ({ id, r: e.el.getBoundingClientRect() })),
    at = all.find((t) => t.id === sel);
  mine();
  if (!at) {
    const c = all.sort((a, b) => Math.hypot(a.r.x - 80, a.r.y - 80) - Math.hypot(b.r.x - 80, b.r.y - 80))[0];
    if (c) goTo(c.id);
    return;
  }
  let best: { id: string; d: number } | null = null;
  for (const t of all) {
    if (t === at) continue;
    const ax = t.r.x - at.r.x,
      ay = t.r.y - at.r.y,
      along = ax * dx + ay * dy,
      off = Math.abs(ax * dy) + Math.abs(ay * dx);
    if (along <= 2) continue;
    const d = along + off * 2.2;
    if (!best || d < best.d) best = { id: t.id, d };
  }
  if (best) {
    pick(best.id);
    const r = elOf(best.id)!.getBoundingClientRect();
    if (r.top < 40 || r.bottom > innerHeight - 90 || r.left < 20 || r.right > innerWidth - 350) goTo(best.id);
  }
}
window.addEventListener("keydown", (e: KeyboardEvent) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    return menu.hidden ? openMenu() : closeMenu();
  }
  if ((e.metaKey || e.ctrlKey) && e.key === "z" && !/INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName ?? "")) {
    e.preventDefault();
    if (upTo !== null) return say("You're looking back. Press Now first, then take it back");
    post("undo", {}).then((err) => err && say(err));
    return;
  }
  if (
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    e.isComposing ||
    !menu.hidden ||
    /INPUT|TEXTAREA/.test((e.target as HTMLElement).tagName ?? "")
  ) {
    if (e.target === slider && e.key === " ") {
      e.preventDefault();
      play();
    }
    if (e.key === "Escape") {
      closeMenu();
      endReplay();
    }
    return;
  }
  if (!big.hidden) {
    if (e.key === "Escape") closeBig();
    return;
  }
  if (shown.on) return shown.key(e);
  const asks = e.key === "?" || e.key === "？";
  if (asks || !keys.hidden) {
    e.preventDefault();
    if (asks || e.key === "Escape") showKeys(keys.hidden && asks);
    return;
  }
  if (upTo !== null && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    e.preventDefault();
    stop();
    return at(upTo + (e.key === "ArrowLeft" ? -1 : 1));
  }
  // (a key counts by where it is when Caps Lock is on, or another script is being typed)
  const k = /^[A-Z]$|^[^\x00-\x7f]$/.test(e.key)
      ? e.code === "Slash"
        ? "/"
        : (e.code.match(/^Key(.)$/)?.[1].toLowerCase() ?? e.key)
      : e.key,
    arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k as "ArrowUp"];
  if (arrow) {
    e.preventDefault();
    step(arrow[0], arrow[1]);
  } else if (k === "Escape") {
    linking ? endLink() : upTo !== null ? endReplay() : pick(null);
  } else if (k === "Enter" && sel && here(sel)?.holds !== undefined && (e.target === stage || e.target === body)) {
    e.preventDefault();
    turnTo(sel);
  } else if (k === "Enter" && sel && (e.target === stage || e.target === body)) {
    e.preventDefault();
    panel.querySelector("textarea")?.focus();
  } else if (k === " " && sel && (e.target === stage || e.target === body) && /^(image|html)$/.test(board.things.get(sel)!.body?.t ?? "")) {
    // (as a file is looked at on the Mac)
    e.preventDefault();
    openBig(sel);
  } else if (k === " " && upTo !== null && (e.target === stage || e.target === body)) {
    e.preventDefault();
    play();
  } else if (k === "0") {
    mine();
    seeAll();
  } else if (k === "1") {
    mine();
    zoomAt(innerWidth / 2, innerHeight / 2, 1 / cam.z);
  } else if (k === "+" || k === "=") {
    mine();
    zoomAt(innerWidth / 2, innerHeight / 2, 1.25);
  } else if (k === "-") {
    mine();
    zoomAt(innerWidth / 2, innerHeight / 2, 0.8);
  } else if (k === "c") {
    e.preventDefault();
    openSpark(null);
  } else if (k === "p") {
    e.preventDefault();
    listPages(true);
  } else if (k === "n") nextNew();
  else if (k === "r") upTo === null ? startReplay() : endReplay();
  else if (k === "/") {
    e.preventDefault();
    openMenu();
  }
});

// ---- the keys and the marks
const keys = $("#keys");
function showKeys(on: boolean) {
  if (on && !keys.firstChild) keys.innerHTML = help();
  keys.hidden = !on;
  (on ? keys : stage).focus({ preventScroll: true });
}
document.addEventListener("pointerdown", (e) => {
  if (!keys.hidden && !keys.contains(e.target as Element)) showKeys(false);
});

// ---- tidied on request: a Claude folds the talk behind what stands now
async function tidy(id?: string) {
  say("Claude is tidying the map…", 9 * 6e4);
  const err = await post("tidy", { id });
  if (err) say(err);
}
async function untidy(s: string) {
  const err = await post("untidy", { s });
  say(err || "Everything is back where it was");
  if (!err) seeAll();
}
/** the last time that still stands: its mark, and how many things there were before it */
function lastTidy(): { s: string; from: number } | null {
  const none = undoneIn(log),
    e = log.findLast((e) => e.s?.startsWith("tidy-") && !none.has(e.id));
  return e
    ? {
        s: e.s!,
        from: replay(
          log,
          log.findIndex((x) => x.s === e.s),
        ).things.size,
      }
    : null;
}
let tidying = false;
/** says that it is going on, and then what came of it */
function tidied() {
  const now = on.has("~tidy");
  if (now === tidying) return;
  tidying = now;
  body.classList.toggle("tidying", now);
  if (now) return say("Claude is tidying the map…", 9 * 6e4);
  say("", 0);
  const t = lastTidy();
  if (!t || log.findLast((e) => e.s === t.s)!.at < Date.now() - 60_000) return say("The map couldn't be tidied this time");
  offer("Undo", () => untidy(t.s));
  hint.prepend(`${t.from} things, now ${board.things.size}. All the talk is behind them. `);
  // (they have just had all of it put before them: none of it is news)
  newFrom = Infinity;
  if (!query.has("watch")) post("seen", { n: log.length });
  pick(null);
  render();
  count();
  seeAll();
}

// ---- what's new since you were last here
let newAt = 0,
  yourAt = 0;
/** first what is on this page, then the others in their order */
const byPage = (l: Thing[]) => {
  if (pages.length < 2) return l;
  const at = sheets(board),
    n = (t: Thing) => (at.get(t.id) === leaf ? -1 : pages.findIndex((p) => p.id === at.get(t.id)));
  return [...l].sort((a, b) => n(a) - n(b));
};
const forMe = () => byPage(putTo(board).filter((t) => t.to === people[0])); // (what an agent put to this person)
function nextYours() {
  const f = forMe();
  if (!f.length) return;
  mine();
  goTo(f[yourAt++ % f.length].id);
}
const fresh = () => byPage([...board.things.values()].filter((t) => t.n >= newFrom && !people.includes(t.nBy)));
function nextNew() {
  const f = fresh();
  if (!f.length) return;
  mine();
  goTo(f[newAt % f.length].id);
  newAt++;
  if (newAt >= f.length) {
    newFrom = log.length;
    newAt = 0;
    if (!query.has("watch")) post("seen", { n: log.length });
    setTimeout(() => {
      render();
      count();
    }, 2500);
  }
}
function count() {
  tellPages();
  const n = fresh().length,
    b = $("#fresh");
  b.hidden = !n || upTo !== null;
  b.textContent = `${n} new`;
  const y = forMe().length,
    u = $("#yours");
  u.hidden = !y || upTo !== null;
  u.textContent = `${y} for you`;
  body.classList.toggle("both", y > 0 && n > 0);
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !still && !query.has("watch") && log.length) home.bye(log.length);
});

// ---- how it came about
let player = 0;
const slider = time.querySelector("input")!,
  clock = time.querySelector("output")!;
function at(n: number) {
  upTo = Math.max(1, Math.min(log.length, n));
  slider.value = String(upTo);
  const e = log[upTo - 1];
  clock.textContent = `${e.by}, ${new Date(e.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`;
  atlas = chart(log, people, upTo, leaf);
  board = atlas.board;
  body.classList.add("scrub");
  render();
  tellPages();
  const last = [...board.things.values()].filter((t) => t.n === upTo! - 1).at(-1);
  if (last) handAt(last.id, e.by);
}
function startReplay() {
  if (!log.length) return;
  pick(null);
  $("#bar").hidden = true;
  time.hidden = false;
  slider.max = String(log.length);
  at(log.length);
}
function endReplay() {
  if (upTo === null) return;
  stop();
  upTo = null;
  $("#bar").hidden = false;
  time.hidden = true;
  hand.hidden = true;
  body.classList.remove("scrub");
  atlas = mapOf(leaf);
  board = atlas.board;
  settleOn();
  render();
  count();
  detail();
}
function stop() {
  clearInterval(player);
  player = 0;
  $("#play").classList.remove("on");
}
$("#play").onclick = play;
function play() {
  if (player) return stop();
  if (upTo === log.length) at(1);
  $("#play").classList.add("on");
  player = window.setInterval(
    () => {
      if (upTo! >= log.length) return stop();
      at(upTo! + 1);
    },
    Math.max(140, Math.min(900, 16000 / log.length)),
  );
}
slider.oninput = () => {
  stop();
  at(+slider.value);
};
$("#now").onclick = endReplay;
$("#replay").onclick = startReplay;
$("#all").onclick = () => {
  mine();
  seeAll();
};
$("#fresh").onclick = nextNew;
$("#yours").onclick = nextYours;
$("#name").onclick = () => openMenu();

// ---- finding
let hits: { text: string; side: string; yours?: number; go: () => void }[] = [],
  hit = 0;
const ask = menu.querySelector("input")!,
  list = menu.querySelector("div")!;
let others: { name: string; at: number; yours: number }[] = [];
/** The other boards, one for each project: a dot at this one's name when an agent asks for them somewhere else. */
async function hearOthers() {
  const was = JSON.stringify(others);
  try {
    others = (await home.boards()).filter((b) => b.name !== name).sort((a, b) => +!!b.yours - +!!a.yours);
  } catch {
    return;
  }
  const y = others.filter((b) => b.yours),
    b = $("#name");
  b.classList.toggle("else", y.length > 0);
  b.title = y.length ? `Something for you on ${y.map((x) => x.name).join(", ")}` : "Find a thing, or go to another board (/ or ⌘K)";
  if (!menu.hidden && JSON.stringify(others) !== was) searchAgain();
}
/** the list is new while someone looks at it: not under a finger that is pressing, and what they had chosen stays chosen */
function searchAgain() {
  if (menu.hidden) return;
  if (list.matches(":active")) return void addEventListener("pointerup", () => setTimeout(searchAgain), { once: true });
  const at = hits[hit]?.text;
  search();
  const i = hits.findIndex((h) => h.text === at);
  if (i < 1) return;
  list.children[hit]?.classList.remove("at");
  list.children[(hit = i)]?.classList.add("at");
}
if (!still) {
  // (first what they came for)
  setTimeout(hearOthers, 1200);
  setInterval(() => document.hidden || hearOthers(), 60_000);
  document.addEventListener("visibilitychange", () => document.hidden || hearOthers());
}
function openMenu() {
  menu.hidden = false;
  ask.value = "";
  ask.focus();
  search();
  hearOthers();
}
function closeMenu() {
  if (menu.hidden) return;
  menu.hidden = true;
  stage.focus();
}
function search() {
  const w = ask.value.toLowerCase().split(/\s+/).filter(Boolean),
    ok = (s: string) => w.every((x) => s.toLowerCase().includes(x)),
    side = (t: Thing) =>
      ({
        ask: "question",
        idea: "",
        for: "for",
        against: "against",
        fact: "fact",
        so: "conclusion",
        do: "to do",
        show: "to try",
        note: "note",
      })[t.kind];
  const at = sheets(board);
  const things = [...board.things.values()]
    .filter((t) => !w.length || ok(t.id + " " + plainly(board, t.text)))
    .sort((a, b) => (atlas.land.get(b.id)?.up ?? 0) - (atlas.land.get(a.id)?.up ?? 0))
    .slice(0, 30)
    .map((t) => ({
      text: plainly(board, t.text),
      side: [
        t.page !== undefined ? "page" : side(t),
        at.get(t.id) !== leaf && at.get(t.id) !== t.id && `on ${cut(pageName(at.get(t.id)!), 24)}`,
      ]
        .filter(Boolean)
        .join(", "),
      go: () => {
        mine();
        goTo(t.id);
      },
    }));
  const bs = others
    .filter((b) => ok(b.name))
    .map((b) => ({
      text: b.name,
      yours: b.yours,
      side: b.yours ? `${b.yours} for you` : `board, ${ago(b.at)}`,
      go: () => {
        home.go(b.name);
      },
    }));
  // (to what stands now, with all the talk behind it; and the last time can be taken back, as long as nothing was built on it)
  const last = lastTidy(),
    tidies = [
      ...(ok("tidy this map") && board.things.size > 7 && !on.has("~tidy")
        ? [{ text: leaf ? "Tidy this page" : "Tidy this map", side: "to what stands now", go: () => tidy(leaf || undefined) }]
        : []),
      ...(last && ok("undo the tidying")
        ? [{ text: "Undo the last tidying", side: `${last.from} things before`, go: () => untidy(last.s) }]
        : []),
    ];
  const marks = ok("keys hotkeys marks help ?")
    ? [{ text: matchMedia("(pointer:coarse)").matches ? "What the marks mean" : "Keys and marks", side: "?", go: () => showKeys(true) }]
    : [];
  const fresh = ask.value
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60),
    made =
      fresh && fresh !== name && !others.some((b) => b.name === fresh)
        ? [
            {
              text: fresh,
              side: "new board",
              go: () => {
                home.go(fresh);
              },
            },
          ]
        : [];
  hits = w.length
    ? [...things, ...bs, ...tidies, ...marks, ...made]
    : [...bs.filter((b) => b.yours), ...tidies, ...marks, ...bs.filter((b) => !b.yours), ...things];
  hit = 0;
  list.innerHTML =
    hits
      .map(
        (h, i) =>
          `<button role="option" class="${i ? "" : "at"}"><span>${esc(h.text)}</span><span${h.yours ? ` class="mine"` : ""}>${esc(h.side)}</span></button>`,
      )
      .join("") || `<button disabled><span>Nothing with those words</span></button>`;
}
ask.oninput = search;
ask.addEventListener("keydown", (e) => {
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    list.children[hit]?.classList.remove("at");
    hit = (hit + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % Math.max(1, hits.length);
    list.children[hit]?.classList.add("at");
    list.children[hit]?.scrollIntoView({ block: "nearest" });
  }
  if (e.key === "Enter") {
    e.preventDefault();
    const h = hits[hit];
    if (h) {
      closeMenu();
      h.go();
    }
  }
});
list.onclick = (e) => {
  const i = [...list.children].indexOf((e.target as HTMLElement).closest("button")!);
  if (hits[i]) {
    closeMenu();
    hits[i].go();
  }
};
addEventListener(
  "pointerdown",
  (e) => {
    if (!menu.hidden && !menu.contains(e.target as Node)) closeMenu();
  },
  true,
);

// ---- their own spark: the view goes to it and stays while the answer grows, until they move the map themselves. Then a word at the top leads back
/** what they said something about, and what came of it: the view goes with that, and not with all that ever hung there */
let about1: Set<string> | null = null;
let own: string | null = null,
  staying = false;
const within = (id: string, top: string): boolean => {
  for (let t = board.things.get(id); t; t = t.parent ? board.things.get(t.parent) : undefined) if (t.id === top) return true;
  return false;
};
function boxAll(ids: string[]) {
  const b = ids.map(boxOf).filter((x) => x !== null);
  const x = Math.min(...b.map((r) => r.x)),
    y = Math.min(...b.map((r) => r.y));
  return { x, y, w: Math.max(...b.map((r) => r.x + r.w)) - x, h: Math.max(...b.map((r) => r.y + r.h)) - y };
}
function stay(id?: string, said = false) {
  if (!id) return;
  own = id;
  staying = true;
  about1 = said ? new Set([id]) : null;
  if (!said && board.things.has(id)) lead([id]);
}
/** to what just came: a page alone, large enough to use; words with the spark they answer */
const inSight = (id: string) => {
  const b = boxOf(id),
    f = free();
  if (!b) return true;
  const x = b.x * cam.z + cam.x,
    y = b.y * cam.z + cam.y;
  return cam.z > 0.5 && x > 0 && y > 0 && x + b.w * cam.z < f.w && y + b.h * cam.z < f.h;
};
function lead(ids: string[]) {
  const page = ids.find((i) => board.things.get(i)?.body?.t === "html");
  if (about1) for (const i of ids) about1.add(i);
  if (page) show(boxOf(page)!, { max: 1, min: 0.5, pad: narrow() ? 14 : 90 });
  else if (about1) {
    // (as near as they are, unless what is new is out of sight)
    const l = [...about1].filter((i) => atlas.spots.has(i));
    if (l.length && !ids.every(inSight)) show(boxAll(l), { max: Math.max(cam.z, 0.7), min: narrow() ? 0.62 : 0.7 });
  } else
    show(boxAll([...board.things.keys()].filter((i) => atlas.spots.has(i) && within(i, own!))), { max: 1, min: narrow() ? 0.62 : 0.7 });
}
function grew(news: Entry[]) {
  if (own && !board.things.has(own)) own = board.aka.get(own) ?? null;
  // (something said back to them: it's in the panel, if that is open there)
  const e = news.filter((x) => !people.includes(x.by)).at(-1),
    back = e?.ops.flatMap((o) => (o.op === "say" && board.things.get(o.id)?.talk.some((s) => people.includes(s.by)) ? [o] : [])).at(-1);
  if (e && back && sel !== back.id)
    offer(`${named(e.by)}: ${cut(plainly(board, back.text), 90)}`, () => {
      goTo(back.id);
      about.scrollTop = about.scrollHeight;
    });
  if (!own || !board.things.has(own)) return false;
  const ids = [
    ...new Set(
      news.flatMap((e) =>
        e.ops.flatMap((o) =>
          (o.op === "add" || o.op === "set") && !("pin" in o && o.op === "set") && atlas.spots.has(o.id) && within(o.id, own!)
            ? [o.id]
            : [],
        ),
      ),
    ),
  ];
  if (!ids.length) {
    // (what came of it may be on another page)
    const there = back
      ? undefined
      : news
          .filter((e) => !people.includes(e.by))
          .flatMap((e) => e.ops.flatMap((o) => (o.op === "add" && board.things.has(o.id) && within(o.id, own!) ? [o.id] : [])))
          .at(-1);
    if (there) offer(`${named(news.at(-1)!.by)} answered on “${cut(pageName(pageWith(there)), 30)}”`, () => goTo(there));
    return !!there;
  }
  if (staying) {
    lead(ids);
    return true;
  }
  const by = news.at(-1)!.by,
    b = boxAll(ids),
    f = free(),
    x = b.x * cam.z + cam.x,
    y = b.y * cam.z + cam.y;
  if (back || people.includes(by) || (x > 0 && y > 0 && x + b.w * cam.z < f.w && y + b.h * cam.z < f.h && cam.z > 0.5)) return true;
  offer(ids.some((i) => board.things.get(i)!.body?.t === "html") ? `${named(by)} made something to try` : `${named(by)} answered`, () => {
    staying = true;
    pick(null);
    lead(ids);
  });
  return true;
}
function offer(t: string, go: () => void) {
  say("", 0);
  const b = document.createElement("button");
  b.textContent = t;
  b.onclick = () => {
    hint.hidden = true;
    go();
  };
  hint.replaceChildren(b);
  hint.hidden = false;
  clearTimeout(hintT);
  hintT = window.setTimeout(() => (hint.hidden = true), 30_000);
}

// ---- live
let handT = 0;
function handAt(id: string, by: string) {
  const b = boxOf(id);
  if (!b) return;
  hand.hidden = false;
  hand.firstElementChild!.textContent = by;
  hand.style.transform = `translate(${b.x}px,${b.y}px)`;
  clearTimeout(handT);
  if (upTo === null) handT = window.setTimeout(() => (hand.hidden = true), 9000);
}
function hear(e: string) {
  ears = e;
  $("#bar").classList.toggle("heard", !!e);
  $("#plus").title = e ? `Spark a thought (C): ${e.split(",")[0]} is listening` : "Spark a thought (C, or double-click anywhere)";
}
const LOST = "Not connected. What you write is kept here";
// A page can stay open for days, on a Home Screen most of all. When there's a newer one it takes its place, but never under someone's hands.
let mine0 = "",
  newer = false;
const AGAIN = "again:" + name;
function renew() {
  if (
    !newer ||
    still ||
    upTo !== null ||
    held ||
    down.size ||
    !panel.hidden ||
    !spark.hidden ||
    !menu.hidden ||
    !keys.hidden ||
    !leafList.hidden ||
    !$("#big").hidden
  )
    return;
  if (pictures.size || underWay || linking || things.querySelector(".page.live:not(.peek)") || !home.sure()) return;
  newer = false;
  sessionStorage.setItem(AGAIN, JSON.stringify({ cam, follow }));
  location.reload();
}
setInterval(renew, 4000);
document.addEventListener("visibilitychange", renew);
function hearAll(d: Heard) {
  if (d.ears !== undefined) hear(d.ears);
  if (d.say) say(d.say, 9000);
  if (d.tone) {
    night();
    ground.tone();
    raiseLand();
    thin();
  }
  // (its picture has come: what stood in for it goes)
  if (d.posed && !first) render();
  if (d.v) {
    if (mine0 && d.v !== mine0) newer = true;
    mine0 ||= d.v;
  }
  const was = JSON.stringify([...on]);
  if (d.on) on = new Map(Object.entries(d.on));
  if (!d.all && !d.more) {
    if (JSON.stringify([...on]) !== was && !first) {
      render();
      if (sel) detail();
      tidied();
    }
    return;
  }
  const before = log.length,
    add = (d.all ?? d.more)!;
  if (d.all) {
    if (!first && d.all.length === log.length && JSON.stringify([...on]) === was) return;
    log = d.all;
    people = d.people!;
    if (first) newFrom = d.seen && d.seen.n < log.length ? d.seen.n : Infinity;
  } else log = log.concat(add);
  if (d.all || add.some((e) => e.ops.some((o) => o.op === "undo"))) maps.clear();
  if (upTo !== null) {
    slider.max = String(log.length);
    if (newFrom === Infinity && log.slice(before).some((e) => !people.includes(e.by))) newFrom = before;
    return;
  }
  atlas = mapOf(leaf);
  board = atlas.board;
  if (first && still && wanted && board.things.has(wanted)) leaf = pageWith(wanted);
  settleOn();
  movedAlong();
  const news = first ? [] : d.all ? log.slice(before) : add,
    ids = new Set(
      news.flatMap((e) => e.ops.flatMap((o) => ("id" in o && !("pin" in o && o.op === "set") && board.things.has(o.id) ? [o.id] : []))),
    );
  landed(news);
  if (!first && newFrom === Infinity && news.some((e) => !people.includes(e.by))) newFrom = before;
  render(ids);
  count();
  if (sel) detail();
  if (first) {
    first = false;
    if (still) return settleDown();
    open();
    // (it was open already, and only took on its newer self: they are where they were)
    const was = sessionStorage.getItem(AGAIN);
    if (was) {
      sessionStorage.removeItem(AGAIN);
      const w = JSON.parse(was);
      Object.assign(cam, w.cam);
      follow = w.follow;
      place(false, true);
    }
    // (unless they are writing already: a slow line is no reason to wait)
    if (document.activeElement === document.body) stage.focus({ preventScroll: true });
  } else {
    const e = news.filter((x) => !people.includes(x.by) && !x.s?.startsWith("tidy-")).at(-1),
      id = e?.ops.flatMap((o) => ("id" in o && board.things.has(o.id) ? [o.id] : [])).at(-1);
    if (e && id) handAt(id, e.by);
    if (e && !grew(news) && id && follow) keepUp(id);
    // (what they have open grows when they say something there, and a phone's edge is near)
    if (sel && news.some((x) => people.includes(x.by) && x.ops.some((o) => o.op === "say" && o.id === sel))) bring(sel);
  }
  tidied();
  arrive();
}
/** the first look at a board. On a phone not all of it fits: then as much of what stands high as can be seen whole, and as few words as possible cut by the edge */
function open() {
  seeAll(false);
  if (!narrow() || cam.z >= 0.34 || !order.length) return;
  const z = 0.46,
    w = innerWidth / z,
    h = (innerHeight - 66) / z,
    top = atlas.spots.get(order[0].id)!,
    all = [...atlas.spots]
      .filter(([, s]) => s.tier > 0)
      .map(([id, s]) => {
        const g = here(id)?.body ? 1 : Math.min(5, Math.max(1, LEAST[s.tier] / (TYPE[s.tier].size * z))),
          W = s.w * g,
          H = s.h * g,
          x = s.dir > 0 ? s.x - s.w / 2 : s.dir < 0 ? s.x + s.w / 2 - W : s.x - W / 2;
        return { x, y: s.y - H / 2, X: x + W, Y: s.y + H / 2, v: s.tier * s.tier };
      });
  let best = { v: -Infinity, x: top.x - w / 2, y: top.y - h / 2 };
  for (let i = 0; i <= 30; i++)
    for (let j = 0; j <= 20; j++) {
      const x = top.x - top.w / 2 - 14 / z - ((w - top.w - 28 / z) * i) / 30,
        y = top.y - top.h / 2 - 10 - ((h - top.h - 20) * j) / 20;
      let v = -Math.abs(i - 15) * 0.02 - Math.abs(j - 9) * 0.05;
      for (const q of all) {
        if (q.X < x || q.x > x + w || q.Y < y || q.y > y + h) continue;
        v += q.x >= x + 8 && q.X <= x + w - 8 && q.y >= y && q.Y <= y + h ? q.v : -q.v * 0.7;
      }
      if (v > best.v) best = { v, x, y };
    }
  // (in the middle, when all that's in sight fits)
  const seen = all.filter((q) => q.X > best.x && q.x < best.x + w),
    low = Math.min(...seen.map((q) => q.y)),
    deep = Math.max(...seen.map((q) => q.Y));
  show({ x: best.x, y: deep - low < h - 20 ? (low + deep - h) / 2 : best.y, w, h }, { max: z, min: z, fly: false, pad: 0 });
}
/** while nobody has touched the camera, it stays with the work */
function keepUp(id: string) {
  // (something on another page: a dot at the top says so, and nobody is taken there)
  if (!atlas.spots.has(id)) return;
  const b = bounds();
  if (!narrow() && Math.min(innerWidth / b.w, innerHeight / b.h) > 0.5) seeAll();
  else show(around(id), { max: 1, min: 0.62 });
}
let resized = 0;
addEventListener("resize", () => {
  clearTimeout(resized);
  resized = window.setTimeout(() => {
    if (!still && follow) open();
  }, 160);
});

// ---- for a picture: say when everything has settled, and where the thing asked for stands
const wanted = query.get("at");
W.reframe = () => {
  const pad = 44;
  let b = bounds();
  if (wanted && wanted !== leaf && atlas.spots.has(wanted)) {
    // (the thing, all that grew from it, and what it's tied to; the rest steps out of the picture)
    const near = new Set(
      ties(board)
        .flatMap((l) => (l.a === wanted ? [l.z] : l.z === wanted ? [l.a] : []))
        .filter((i) => atlas.spots.has(i)),
    );
    let x = Infinity,
      y = Infinity,
      X = -Infinity,
      Y = -Infinity;
    // (what it's tied to comes along when it's close by; what stands far off would only make the picture empty)
    const add = (s: Spot) => {
        x = Math.min(x, s.x - s.w / 2);
        y = Math.min(y, s.y - s.h / 2);
        X = Math.max(X, s.x + s.w / 2);
        Y = Math.max(Y, s.y + s.h / 2);
      },
      on = new Set<string>(),
      up = here(wanted)!.parent,
      off = (s: Spot, d: number) => s.x + s.w / 2 < x - d || s.x - s.w / 2 > X + d || s.y + s.h / 2 < y - d || s.y - s.h / 2 > Y + d;
    // (what someone put far away from it would only make the picture empty: it's named instead)
    const apart: string[] = [],
      inside = (id: string) => {
        on.add(id);
        add(atlas.spots.get(id)!);
        for (const t of atlas.seen.things.values()) if (t.parent === id) waiting.add(t.id);
      },
      waiting = new Set<string>();
    inside(wanted);
    // (each that is near enough may bring the next one near: so until none is)
    for (let more = true; more;) {
      more = false;
      for (const id of [...waiting])
        if (!off(atlas.spots.get(id)!, 900)) {
          waiting.delete(id);
          inside(id);
          more = true;
        }
    }
    apart.push(...waiting);
    if (up) {
      const s = atlas.spots.get(up)!;
      if (off(s, 900)) apart.push(up);
      else {
        on.add(up);
        add(s);
      }
    }
    W.apart = apart;
    const far = { x: x - 260, y: y - 260, X: X + 260, Y: Y + 260 };
    for (const i of near) {
      const s = atlas.spots.get(i)!;
      if (!on.has(i) && s.x - s.w / 2 > far.x && s.x + s.w / 2 < far.X && s.y - s.h / 2 > far.y && s.y + s.h / 2 < far.Y) {
        on.add(i);
        add(s);
      }
    }
    // (and what happens to stand in between is there, but steps back)
    for (const [i, s] of atlas.spots) {
      const e = els.get(i)!.el,
        out = s.x + s.w / 2 < x || s.x - s.w / 2 > X || s.y + s.h / 2 < y || s.y - s.h / 2 > Y;
      e.style.visibility = on.has(i) || !out ? "" : "hidden";
      e.classList.toggle("aside", !on.has(i));
      if (!out)
        for (let p: string | null = i; p; p = board.things.get(p)!.parent)
          if ((p === up && on.has(p)) || p === wanted) {
            on.add(i);
            break;
          }
    }
    only = on;
    wire();
    b = { x, y, w: X - x, h: Y - y };
  }
  cam.z = 1;
  cam.x = pad - b.x;
  cam.y = pad - b.y;
  place();
  W.frame = { x: 0, y: 0, w: b.w + pad * 2, h: b.h + pad * 2 };
};
W.refit = () => {
  show(allOf(40), { fly: false, pad: 40 });
};
async function settleDown() {
  await document.fonts.ready;
  await Promise.all([...things.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
  for (let i = 0; i < 60 && pending.size; i++) await new Promise((r) => setTimeout(r, 50));
  if (wanted && wanted !== leaf) W.reframe();
  else if (narrow()) {
    open();
    W.frame = null;
  } else {
    W.refit();
    W.frame = null;
  }
  requestAnimationFrame(() => requestAnimationFrame(() => (W.ready = true)));
}
wake();
home.live(
  (d) => {
    hearAll(d);
    if (still && !first) home.hush();
  },
  (is) => {
    if (is && !still && !first) say(LOST, 1e8);
    if (!is && hint.textContent === LOST) hint.hidden = true;
  },
);
W.board = {
  cam,
  sure: () => home.sure(),
  open: (id: string) => goTo(id),
  turn: (id: string) => turnTo(id),
  get leaf() {
    return leaf;
  },
  place,
  get board() {
    return board;
  },
  get atlas() {
    return atlas;
  },
  /** what can't be read from here, highest first */ get hidden() {
    return order
      .filter((o) => {
        const e = els.get(o.id);
        return e && !o.s.in && (e.off || e.dot);
      })
      .map((o) => o.id);
  },
};
