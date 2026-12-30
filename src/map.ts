// Where things are on the map. Nobody has to say: a new thing goes beside what it belongs to, pointing outward, and what is already there
// keeps its side and its order. It follows from the log alone, so everyone sees the same map.
import {
  alone,
  apply,
  calling,
  childrenOf,
  empty,
  glance,
  leaves,
  linesOf,
  plainly,
  replay,
  view,
  wide,
  type Board,
  type Body,
  type Entry,
  type Op,
  type Thing,
  type Known,
  type Who,
} from "./core.ts";
import { ground, type Ground } from "./salience.ts";

/** a thing's place: the middle of its box */
export interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
  tier: number;
  /** which way it grows: 1 to the right, -1 to the left, 0 for a centre */ dir: number;
  /** in a further column of a long branch: its limb comes over the top */ over?: boolean;
  /** what it hangs from on the map, when what it grew from is gathered */ of?: string;
  /** gathered: a dot in the row under this thing. It has no words from here, so it takes no room for them */ in?: string;
  /** how high the row of dots at its foot is */ row?: number;
  /** it points at lines of the code it hangs from: how far below the middle of that thing they are */ aim?: number;
}
/** the row of dots under a thing */
const DOT = 11;
export const SMALL = 0.45; // (how large a page or picture is drawn once its question is decided)
export const TYPE = [
    { size: 13, wide: 300 },
    { size: 14.5, wide: 300 },
    { size: 17, wide: 230 },
    { size: 22, wide: 290 },
    { size: 34, wide: 410 },
  ],
  LEAD = 1.3,
  PAD = { x: 10, y: 6 },
  /** how large a face is where a thing stands for someone, at each of those sizes, and the air beside it */ FACE = [28, 32, 38, 48, 66],
  FACED = 9;
const ROOM = { x: 14 };

/** the room a page gets on the map, whatever it asks for; opened large it has the whole window */
export const MOST = { w: 1000, h: 900 },
  pageSize = (b: { w?: number; h?: number }) => ({
    w: Math.max(80, Math.min(MOST.w, b.w ?? 340)),
    h: Math.max(40, Math.min(MOST.h, b.h ?? 260)),
  });
/** what of a long list the map shows; the panel has all of it. Of a code at least as many lines as something points at */
export function start(b: Body, least = 0): { body: Body; left: string } {
  const cut = (n: number, most: number, one: string) => (n > most + 3 ? { n: most, left: `${n - most} more ${one}` } : null);
  if (b.t === "code") {
    const l = b.text.split("\n"),
      c = cut(l.length, Math.min(80, Math.max(14, least)), "lines");
    if (c) return { body: { ...b, text: l.slice(0, c.n).join("\n") }, left: c.left };
    if (b.text.length > 1400 && !least)
      return { body: { ...b, text: b.text.slice(0, 1200) + " …" }, left: `${b.text.length - 1200} more letters` };
  }
  if (b.t === "table") {
    const c = cut(b.rows.length - 1, 9, "rows");
    if (c) return { body: { ...b, rows: b.rows.slice(0, c.n + 1) }, left: c.left };
  }
  if (b.t === "bars") {
    const c = cut(b.rows.length, 12, "bars");
    if (c) return { body: { ...b, rows: b.rows.slice(0, c.n) }, left: c.left };
  }
  return { body: b, left: "" };
}
/** the last line of a code that something points at */
export const reach = (b: Board, t: Thing): number => {
  let n = 0;
  if (t.body?.t === "code") for (const x of b.things.values()) if (x.parent === t.id && x.lines) n = Math.max(n, x.lines[1]);
  return n;
};
export function bodySize(whole: Body, b?: Board, least = 0): { w: number; h: number } {
  const { body, left } = start(whole, least),
    s = sizeOne(body, b);
  return left ? { w: s.w, h: s.h + 24 } : s;
}
function sizeOne(b: Body, on?: Board): { w: number; h: number } {
  if (b.t === "html") return pageSize(b);
  if (b.t === "svg") {
    const k = Math.min(1, 380 / b.w, 420 / b.h);
    return { w: Math.round(b.w * k), h: Math.round(b.h * k) };
  }
  if (b.t === "image") {
    const k = Math.min(1, Math.min(b.at ?? 380, 380) / b.w, 420 / b.h);
    return { w: Math.max(60, Math.round(b.w * k)), h: Math.round(b.h * k) };
  }
  if (b.t === "bars") {
    const label = b.rows.map((r) => wrap(r.label, 170 / (13.5 * 1.04))),
      n = b.rows.map((r) => ems(r.n.toLocaleString("en") + (r.unit ? " " + r.unit : "")));
    return {
      w: Math.ceil(Math.max(280, Math.max(...label.map((l) => l.w), ...n.map(() => 0)) * 14 + Math.max(0, ...n) * 14 + 64)),
      h: label.reduce((h, l) => h + l.n * 20.25 + 5, -1),
    };
  }
  if (b.t === "table") {
    const { w, h } = tableShape(b.rows, on);
    return { w, h };
  }
  if (b.t === "guess") {
    const { w, h } = guessShape(b, on);
    return { w, h };
  }
  if (b.t === "names") {
    const { w, h } = namesShape(b.of);
    return { w, h };
  }
  const { w, h } = codeShape(b.text);
  return { w, h };
}
/** a list of names, as the map shows it: a few of the faces, or the first of the names, and how many more there are */
export function namesShape(l: Who[]): { w: number; h: number; faces: Who[]; words: string } {
  const pics = l.filter((w) => w.pic),
    faces = pics.length > 2 ? pics.slice(0, 9) : [],
    left = l.length - faces.length,
    em = 12.5 * 1.04;
  if (faces.length) {
    const words = left ? `+${left}` : "";
    return { w: Math.ceil(faces.length * 20 + 8 + ems(words) * em + (left ? 8 : 0)), h: 28, faces, words };
  }
  let words = "",
    n = 0;
  for (const w of l) {
    const next = words + (n ? ", " : "") + w.name;
    if (n && ems(next) * em > 210) break;
    words = next;
    n++;
  }
  words = cut(words, 60) + (n < l.length ? `, +${l.length - n}` : "");
  return { w: Math.ceil(ems(words) * em) + 6, h: 20, faces, words };
}
/** a letter of code, and a line of it. The page draws it with these very sizes, so what points at a line meets it */
export const CODE = { em: 7.8, line: 19.5, x: 12, y: 10 };
/** how a code is laid out: the room for its numbers, and where each line begins, counted in lines (a long one goes on below). A browser
 *  would break those at places of its own, so it is said here where: `cuts`, and how far in what follows begins */
export function codeShape(text: string): { w: number; h: number; gut: number; at: number[]; lines: { cuts: number[]; hang: number }[] } {
  const l = text.replace(/\t/g, "  ").split("\n"),
    gut = l.length > 1 ? String(l.length).length * CODE.em + 12 : 0,
    long = Math.max(...l.map(wide)) * CODE.em,
    w = Math.min(460, Math.max(180, long + gut + CODE.x * 2 + 2)),
    at = [0];
  const lines = l.map((x) => broken(x, Math.floor((w - gut - CODE.x * 2) / CODE.em + 0.01)));
  for (const { cuts } of lines) at.push(at.at(-1)! + cuts.length + 1);
  return { w: Math.ceil(w), h: at.at(-1)! * CODE.line + CODE.y * 2, gut, at, lines };
}
/** a long line of code goes on after a space, or else after a sign, or wherever it must */
function broken(line: string, cols: number): { cuts: number[]; hang: number } {
  const hang = Math.min(line.search(/\S|$/) + 2, cols >> 1),
    cuts: number[] = [];
  let from = 0, // (where this row begins, and how full it is)
    n = 0,
    best = 0, // (the last good place in it, and how good that is)
    good = 0,
    i = 0;
  if (wide(line) <= cols) return { cuts, hang };
  for (const c of line) {
    const k = /[\p{M}\u200d]/u.test(c) || line[i - 1] === "\u200d" ? 0 : wide(c);
    if (k && c !== " " && n + k > cols && i > from) {
      const cut = best > from ? best : i;
      cuts.push(cut);
      n = hang + wide(line.slice(cut, i));
      from = cut;
      best = good = 0;
    }
    n += k;
    i += c.length;
    // (only in the second half of a row, or half of it would stay empty)
    const now = n < cols / 2 ? 0 : c === " " ? 2 : /[,;:)(\]}[{|&/.=+?-]/.test(c) ? 1 : 0;
    if (now && now >= good) [best, good] = [i, now];
  }
  return { cuts: cuts.filter((x) => x < line.trimEnd().length), hang };
}
/** how a guess is laid out: side by side where they are short, and below them room for the longest answer, so nothing moves when it shows */
export function guessShape(
  b: Extract<Body, { t: "guess" }>,
  on?: Board,
): { w: number; h: number; cols: number; rows: number[]; say: number } {
  const em = 14 * 1.04,
    w = 300,
    told = (s: string) => (on ? spoken(on, s) : s),
    long = Math.max(...b.choices.map((c) => ems(told(c.text)) * em)),
    n = b.choices.length,
    cols = n === 1 ? 1 : ([n, n === 4 ? 2 : 1].find((k) => k < 5 && long + 20 <= (w - 8 * (k - 1)) / k) ?? 1),
    rows = Array.from({ length: Math.ceil(n / cols) }, (_, i) =>
      cols > 1 || n === 1 ? 38 : 18 + 20 * wrap(told(b.choices[i].text), (w - 26) / em).n,
    ),
    say = Math.max(...b.choices.map((_, i) => wrap(told(answer(b, i)) + " Again", w / em).n));
  return { w, cols, rows, say, h: rows.reduce((a, x) => a + x + 8, 0) + say * 20 };
}
/** what someone hears who has chosen that one */
export function answer(b: Extract<Body, { t: "guess" }>, n: number): string {
  const right = b.choices[b.right],
    end = (s?: string) => (!s ? "" : /[.!?…。！？」)`]$/.test(s) ? s : s + "."),
    why = end(b.choices[n].why);
  // (why it isn't that one comes before what it is, or it reads as if it spoke of the right one)
  return (
    b.choices.length === 1
      ? [end(right.text), why]
      : n === b.right
        ? ["Yes.", why]
        : ems(right.text) < 12
          ? [why, `It's ${end(right.text)}`, end(right.why)]
          : ["Not quite.", why, end(right.why)]
  )
    .filter(Boolean)
    .join(" ");
}
/** how a table is laid out: its columns share the width by what they hold, and the page draws it with these very widths */
export function tableShape(raw: string[][], on?: Board): { w: number; h: number; cols: number[] } {
  if (!raw.length) return { w: 200, h: 4, cols: [] };
  const rows = on ? raw.map((r) => r.map((c) => spoken(on, c))) : raw,
    long = (s: string) => ems(s) * 13.5 * 1.04,
    want = rows[0].map((_, i) => Math.min(210, Math.max(26, ...rows.map((r) => long(r[i]))) + 20)),
    all = want.reduce((n, x) => n + x, 0),
    w = Math.round(Math.max(200, Math.min(470, all))),
    cols = want.map((x) => (x * w) / all);
  return {
    w,
    cols,
    h:
      rows.reduce((n, r) => n + 11 + 20.25 * Math.max(1, ...r.map((c, i) => wrap(c, Math.max(12, cols[i] - 20) / (13.5 * 1.04)).n)), 0) + 2,
  };
}
// Every device must come to the same map, so widths are reckoned from the letters and never measured on a screen.
const NARROW = /[iljI.,:;'’!|()[\] ]/,
  SLIM = /[frt\-"“”/]/,
  BROAD = /[mwMW@%—]/,
  SIGN = /[\u2190-\u21ff\u2300-\u27bf\u2b00-\u2bff]/,
  PICTURE = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u,
  JOINED = /[\u200d\ufe0e\ufe0f\u{1f3fb}-\u{1f3ff}]/u;
/** what stands in a line and is no letter, as far as its room goes: a letter of code, a space in code, the edge of code, the mark of what's settled */
const AS = { code: "\ue000", gap: "\ue001", edge: "\ue002", mark: "\ue003", talk: "\ue004", leaf: "\ue005", face: "\ue006", big: "\ue007" },
  OWN: Record<string, number> = {
    [AS.code]: 0.55,
    [AS.gap]: 0.27,
    [AS.edge]: 0.3,
    [AS.mark]: 0.85,
    [AS.talk]: 1.35,
    [AS.leaf]: 0.6,
    [AS.face]: 1.4,
    [AS.big]: 0,
  };
const letter = (c: string) =>
  OWN[c] ??
  (wide(c) === 2
    ? 1
    : JOINED.test(c)
      ? 0
      : SIGN.test(c)
        ? 1
        : PICTURE.test(c)
          ? 1.1
          : NARROW.test(c)
            ? 0.27
            : SLIM.test(c)
              ? 0.375
              : BROAD.test(c)
                ? 0.84
                : /[A-Z]/.test(c)
                  ? 0.67
                  : /\d/.test(c)
                    ? 0.62
                    : 0.555);
export const ems = (s: string) => {
  let k = 0;
  for (const c of s) k += letter(c);
  return k;
};
const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** cut between letters as a reader counts them: an emoji stays whole */
export const cut = (s: string, n: number) => {
  if (s.length <= n) return s;
  let out = "";
  for (const { segment } of letters.segment(s)) {
    if (out.length + segment.length > n - 1) break;
    out += segment;
  }
  return out.trimEnd() + "…";
};
/** how long a name is that stands in for a thing in the middle of a line, and how long a link */
export const NAMED = 26,
  LINKED = 40;
/** a line as it's drawn, for reckoning its room: names of things say what the thing says, code is wider, marks are gone */
export const spoken = (b: Board, s: string) =>
  !/[`*[:@]/.test(s)
    ? s
    : calling(b, s, (w) => (w.pic ? AS.face : "") + w.name)
        .replace(
          /`([^`]+)`/g,
          (_, c: string) => AS.edge + [...c].map((x) => (x === " " ? " " + AS.gap : wide(x) === 2 ? x : AS.code)).join("") + AS.edge,
        )
        .replace(/\*\*(.+?)\*\*/g, "$1")
        .replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1$2")
        .replace(/\[([^\]\s]{1,32})\]/g, (all, id: string) => {
          const t = b.things.get(id.toLowerCase());
          return t ? cut(plainly(b, glance(t).head), NAMED) : all;
        })
        .replace(/(^|[\s(])https:\/\/([^\s<)]+)/g, (_, a: string, u: string) => a + u.replace(/^www\./, "").slice(0, LINKED));
/** the text broken into lines as a page would, in ems: how many, and the longest */
function wrap(s: string, max: number, even = false): { n: number; w: number } {
  // (no word left alone on the last line: as narrow as the same number of lines allows)
  if (even) {
    let l = wrap(s, max);
    if (l.n > 1)
      for (let m = max * 0.96; m > max * 0.45; m *= 0.96) {
        const t = wrap(s, m);
        if (t.n > l.n) break;
        l = t;
      }
    return l;
  }
  let n = 1,
    x = 0,
    w = 0;
  for (const part of s.match(/[\u2e80-\u9fff\uff00-\uffef]|[^\s\u2e80-\u9fff\uff00-\uffef]+|\s+/g) ?? []) {
    const k = ems(part);
    if (/^\s/.test(part)) {
      x += k;
      continue;
    }
    if (x > 0 && x + k > max) {
      n++;
      x = 0;
    }
    x += k;
    while (x > max) {
      n++;
      w = max;
      x -= max;
    }
    w = Math.max(w, x);
  }
  return { n, w };
}
const HEFT = [1.05, 1.025, 1.025, 1.045, 1.05]; // (bolder letters are wider)
const sizes = new WeakMap<Thing, { as: string; l: { w: number; h: number }[] }>();
export function sizeOf(b: Board, t: Thing, tier: number, past: 0 | 1 | 2 = 0): { w: number; h: number } {
  const who = faceOf(b, t),
    said =
      (who ? AS.big + who.name : spoken(b, glance(t).head)) +
      (t.state === "settled" && !MARKED.has(t.kind) ? AS.mark : "") +
      // (on the line of a page stands how much is on it, and not how much was said)
      (t.holds !== undefined
        ? AS.leaf + AS.code.repeat(String(t.holds).length)
        : t.talk.length
          ? AS.talk + AS.gap.repeat(String(t.talk.length).length)
          : ""),
    // (a table may name other things, whose words may change)
    least = past === 2 ? 0 : reach(b, t),
    as =
      least +
      (t.body?.t === "table" && t.body.rows.some((r) => r.some((c) => c.includes("[")))
        ? said + JSON.stringify(t.body.rows.map((r) => r.map((c) => spoken(b, c))))
        : said);
  if (t.away && past !== 2) return withAway(sizeOf(b, { ...t, away: undefined }, tier, past), t.away);
  let l = sizes.get(t);
  if (l?.as !== as) sizes.set(t, (l = { as, l: [] }));
  return (l!.l[tier * 3 + past] ??= reckon(b, t, said, tier, past, least));
}
/** under the words of a thing stands the page that something it is tied to is on */
const withAway = (s: { w: number; h: number }, l: NonNullable<Thing["away"]>) => ({
  w: Math.max(s.w, Math.ceil(ems(awayName(l)) * 12 * 1.04) + 20 + PAD.x * 2),
  h: s.h + 19,
});
export const awayName = (l: NonNullable<Thing["away"]>) => cut(l[0].name, NAMED) + (l.length > 1 ? ` +${l.length - 1}` : "");
/** whose face stands at the head of a thing: it is about them and nothing else */
export const faceOf = (b: Board, t: Thing): Known | undefined => {
  const w = t.text[0] === "@" && t.holds === undefined && !GLYPHED.has(t.kind) ? alone(b, t) : undefined;
  return w?.pic || w?.faces ? w : undefined;
};
function reckon(b: Board, t: Thing, said: string, tier: number, past: 0 | 1 | 2, least: number): { w: number; h: number } {
  const k = TYPE[tier],
    face = said[0] === AS.big ? FACE[tier] : 0,
    glyph = GLYPHED.has(t.kind) ? 18 : face && face + FACED,
    em = k.size * HEFT[tier] * (t.kind === "so" ? 1.04 : 1),
    l = wrap(said, k.wide / em, true),
    full = past < 2 && t.body ? bodySize(t.body, b, least) : undefined,
    k0 = past && full && t.body && (t.body.t === "html" || t.body.t === "image" || t.body.t === "svg") ? SMALL : 1,
    body = full && { w: full.w * k0, h: full.h * k0 };
  return {
    w: Math.ceil(Math.max(l.w * em + 3 + glyph, body?.w ?? 0) + PAD.x * 2),
    h: Math.ceil(Math.max(l.n * k.size * LEAD, face) + (body ? body.h + 10 : 0) + PAD.y * 2),
  };
}
export const GLYPHED = new Set(["ask", "for", "against", "so", "do"]);
/** these show in their glyph that they're settled; the others get a mark after their words */
const MARKED = new Set(["ask", "do", "so"]);

type Box = Spot & { id: string };
const over = (a: Box, x: number, y: number, q: Box, mx: number, my: number) =>
  Math.abs(a.x + x - q.x) < (a.w + q.w) / 2 + mx && Math.abs(a.y + y - q.y) < (a.h + q.h) / 2 + my;
/** which boxes are near a place, without asking all of them */
class Near {
  private cells = new Map<number, Box[]>();
  private static C = 160;
  private each(b: Box, x: number, y: number, m: number, f: (k: number) => boolean | void) {
    const C = Near.C;
    for (let i = Math.floor((b.x + x - b.w / 2 - m) / C); i <= Math.floor((b.x + x + b.w / 2 + m) / C); i++)
      for (let j = Math.floor((b.y + y - b.h / 2 - m) / C); j <= Math.floor((b.y + y + b.h / 2 + m) / C); j++)
        if (f(i * 65536 + j)) return true;
    return false;
  }
  add(b: Box) {
    this.each(b, 0, 0, 0, (k) => {
      const l = this.cells.get(k);
      l ? l.push(b) : this.cells.set(k, [b]);
    });
  }
  /** how far `l` must go up or down (`way`) to be past everything in its way */
  past(l: Box[], x: number, y: number, way: number, m: number) {
    let d = 0;
    for (let more = true, i = 0; more && i < 500; i++) {
      more = false;
      for (const b of l)
        this.each(b, x, y + d * way, m, (k) => {
          for (const q of this.cells.get(k) ?? [])
            if (over(b, x, y + d * way, q, m, m)) {
              d += (b.h + q.h) / 2 + m + 0.5 - (b.y + y + d * way - q.y) * way;
              more = true;
            }
        });
    }
    return d;
  }
  hit(l: Box[], x: number, y: number, m: number) {
    return l.some((b) => this.each(b, x, y, m, (k) => !!this.cells.get(k)?.some((q) => over(b, x, y, q, m, m))));
  }
}

/** a branch's place around its centre: right or left, below or above, and which column, counted from the centre */
interface Slot {
  sx: 1 | -1;
  sy: 1 | -1;
  c: number;
}
interface Isle {
  t: Thing;
  n: number;
}
/** how much further out a branch must go, to be past what someone put there */
type Way = (l: Box[], x: number, y: number, sy: number) => number;
const SHAPE = 1.55,
  AIR = { first: 28, col: 44, row: 30, half: 17 };

/**
 * A map is made of islands: a centre, and its branches in the four quarters around it, those above growing upward and those below downward,
 * always outward. So a limb runs only through the gutters, never behind something it has nothing to do with; and what is new comes at the
 * outer end, so what was there hardly moves. Things keep their place and their order for good. A thing someone moved is an island of its
 * own, right where they put it; branches in its way go on beyond it.
 */
export class Atlas {
  board: Board = empty();
  /** what is on the page it draws: all of the board, as long as that has one page */ seen: Board = this.board;
  spots = new Map<string, Spot>();
  land = new Map<string, Ground>();
  private column = new Map<string, { of: string; c: number }>();
  private slot = new Map<string, Slot>();
  /** (for what someone put down also where that was: it may have had to step aside since) */
  private at = new Map<string, { x: number; y: number; pin: string }>();
  private tried = new Map<string, number>();
  private had = new Map<string, { is: string; boxes: Box[] }>();
  /** the thing in the middle */ centre = "";
  constructor(
    public people: string[] = [],
    /** the page it draws: the thing in its middle; "" for the first */ public leaf = "",
  ) {}

  /** Take in one entry; `undone` are the ones taken back. */
  step(e: Entry, undone: Set<string>) {
    if (!undone.has(e.id))
      for (const op of e.ops) {
        apply(this.board, op, e);
        // (dealt out afresh: every branch forgets which side and column it had. What was put somewhere by hand stays)
        if (op.op === "anew" && (op.on ?? this.leaf) === this.leaf) {
          for (const m of [this.slot, this.column, this.tried, this.had]) m.clear();
          for (const id of [...this.at.keys()]) if (id !== this.centre && !this.seen.things.get(id)?.pin) this.at.delete(id);
        }
      }
    this.board.n++;
    this.lay();
  }

  private lay() {
    const whole = this.board,
      b = (this.seen = view(whole, this.leaf)),
      kids = childrenOf(b),
      size = new Map<string, Box>();
    this.land = ground(whole, this.people, this.leaf);
    // What matters little shows no words from afar, so it takes no room for them: two and more of those under a thing are gathered into one
    // row of dots at its foot, and what grew from them hangs from that thing. (One alone may as well say what it says)
    // (what points at lines of a code that is shown stands beside it, at their height: `aim`, once the sizes are known)
    const points = new Map<string, NonNullable<ReturnType<typeof linesOf>>>(),
      aim = new Map<string, number>();
    for (const t of b.things.values()) {
      const l = t.lines && t.holds === undefined ? linesOf(b, t) : null;
      if (l && this.land.get(l.of.id)!.past !== 2) points.set(t.id, l);
    }
    const small = new Set<string>(),
      rows = new Map<string, string[]>(),
      holder = (id: string) => {
        let p = b.things.get(id)!.parent;
        while (p && small.has(p)) p = b.things.get(p)!.parent;
        return p;
      };
    for (const t of b.things.values()) {
      const g = this.land.get(t.id)!;
      if (t.parent && !t.pin && g.tier === 0 && !g.put && (!t.body || g.past === 2) && t.holds === undefined && !points.has(t.id))
        small.add(t.id);
    }
    for (const t of b.things.values())
      if (!small.has(t.id)) {
        const l: string[] = [],
          walk = (id: string) => {
            for (const k of kids(id))
              if (small.has(k.id)) {
                l.push(k.id);
                walk(k.id);
              }
          };
        walk(t.id);
        if (l.length) rows.set(t.id, l);
      }
    for (const [id, l] of rows)
      if (l.length === 1) {
        small.delete(l[0]);
        rows.delete(id);
      }
    for (const t of b.things.values()) {
      if (small.has(t.id)) continue;
      const g = this.land.get(t.id)!,
        { w, h } = sizeOf(whole, t, g.tier, g.past),
        n = rows.get(t.id)?.length ?? 0,
        per = Math.max(10, Math.floor((w - PAD.x * 2) / DOT)),
        row = n && Math.ceil(n / per) * DOT + 3;
      size.set(t.id, {
        id: t.id,
        x: 0,
        y: 0,
        w: Math.max(w, Math.min(n, per) * DOT + PAD.x * 2),
        h: h + row + (g.put ? 14 : 0), // (room for the "For you" above it)
        tier: g.tier,
        dir: 0,
        ...(row && { row }),
      });
    }
    for (const [id, { of, lines }] of points) {
      const g = this.land.get(of.id)!,
        { at } = codeShape((start(of.body!, reach(whole, of)).body as { text: string }).text),
        words = sizeOf(whole, of, g.tier, 2).h - PAD.y;
      aim.set(
        id,
        Math.round((g.put ? 14 : 0) + words + 8 + CODE.y + ((at[lines[0] - 1] + at[lines[1]]) / 2) * CODE.line - size.get(of.id)!.h / 2),
      );
    }
    const mine = new Map<string, Thing[]>(),
      own = (id: string): Thing[] => {
        let l = mine.get(id);
        if (!l) mine.set(id, (l = kids(id).flatMap((k) => (k.pin ? [] : small.has(k.id) ? own(k.id) : [k]))));
        return l;
      };
    // A thing with all that grows from it, its middle at 0,0. A branch lists what it holds beneath it (or above, where it grows upward), a step
    // further out; those have theirs beside them; and from there on it's beneath again. This shape fits a screen best
    const tree = (id: string, sx: number, sy: number, deep: number): Box[] => {
      const me = { ...size.get(id)!, dir: sx },
        beside = notes(id, sx, deep),
        k = own(id).filter((x) => !aim.has(x.id) || x.parent !== id),
        /** how far what is under it has to keep from its middle */ low = Math.max(me.h / 2, ...beside.map((q) => q.y * sy + q.h / 2));
      if (!k.length) return [me, ...beside];
      if (deep === 2 && !beside.length) {
        const l = stack(k, sx, 1, me.w / 2 + 34, deep + 1),
          h = l.filter((q) => k.some((x) => x.id === q.id)),
          mid = (h[0].y + h.at(-1)!.y) / 2;
        for (const q of l) q.y -= mid;
        return [me, ...l];
      }
      const out = [me],
        under = (k: Thing[], x0: number) => {
          const l = stack(k, sx, sy, x0, deep + 1),
            edge = Math.min(...l.map((q) => q.y * sy - q.h / 2));
          for (const q of l) q.y += sy * (low + 5 - edge);
          return l;
        };
      // (a long branch goes on in a second column, further out)
      let x0 = 24 - me.w / 2;
      for (const [c, col] of (deep === 1
        ? this.fold(id, k, (l) => {
            const s = under(l, x0);
            return { w: Math.max(...s.map((q) => q.x * sx + q.w / 2)) - x0, h: Math.max(...s.map((q) => q.y * sy + q.h / 2)) - low };
          })
        : [k]
      ).entries()) {
        const l = under(col, x0),
          ids = new Set(col.map((t) => t.id));
        if (c) for (const q of l) if (ids.has(q.id)) q.over = true;
        out.push(...l);
        x0 = Math.max(me.w / 2 + 4, ...out.map((q) => q.x * sx + q.w / 2)) + AIR.col;
      }
      return [...out, ...beside];
    };
    /** what points at lines of a code: in their order, each as near to its lines as the others allow */
    const notes = (id: string, sx: number, deep: number): Box[] => {
      const l = own(id)
        .filter((x) => aim.has(x.id) && x.parent === id)
        .sort((x, y) => x.lines![0] - y.lines![0] || x.lines![1] - y.lines![1] || x.born - y.born);
      if (!l.length) return [];
      const x0 = size.get(id)!.w / 2 + 46,
        // (where each would stand if they stood close together, with its lines at 0; those that would push each other share what is missing)
        block: { at: number; n: number }[] = [];
      let y = 0;
      const all = l.map((k) => {
        const t = tree(k.id, sx, 1, Math.max(2, deep + 1)),
          top = Math.min(...t.map((q) => q.y - q.h / 2));
        const at = y - top;
        y = at + Math.max(...t.map((q) => q.y + q.h / 2)) + 10;
        block.push({ at: aim.get(k.id)! - at, n: 1 });
        while (block.length > 1 && block.at(-2)!.at > block.at(-1)!.at) {
          const b = block.pop()!,
            a = block.pop()!;
          block.push({ at: (a.at * a.n + b.at * b.n) / (a.n + b.n), n: a.n + b.n });
        }
        return { t, at };
      });
      const by = block.flatMap((b) => Array<number>(b.n).fill(b.at));
      return all.flatMap(({ t, at }, i) => {
        const x = sx * (x0 + t[0].w / 2);
        for (const q of t) {
          q.x += x;
          q.y += at + by[i];
        }
        return t;
      });
    };
    /** one after another, outward, each as near to the last as what they hold allows */
    const stack = (l: Thing[], sx: number, sy: number, x0: number, deep: number): Box[] => {
      const out: Box[] = [];
      let big = false;
      for (const k of l) {
        const t = tree(k.id, sx, sy, deep),
          x = sx * (x0 + t[0].w / 2),
          much = t.length > 1,
          air = much || big ? 17 : 8;
        let y = out.length ? -Infinity : 0;
        for (const p of t) {
          p.x += x;
          for (const q of out)
            if (Math.abs(p.x - q.x) < (p.w + q.w) / 2 + ROOM.x) y = Math.max(y, q.y * sy + (q.h + p.h) / 2 + air - p.y * sy);
        }
        for (const p of t) {
          p.y += y * sy;
          out.push(p);
        }
        big = much;
      }
      return out;
    };

    const isles: Isle[] = [...b.things.values()].filter((t) => !t.parent || t.pin).map((t) => ({ t, n: 0 })),
      count = (id: string): number => own(id).reduce((n, k) => n + count(k.id), 1 + (rows.get(id)?.length ?? 0));
    for (const i of isles) i.n = count(i.t.id);
    const loose = isles.filter((i) => !i.t.pin).sort((x, y) => y.n - x.n),
      old = loose.find((i) => i.t.id === this.centre),
      main = old && old.n * 2 >= loose[0].n ? old : loose[0];
    this.centre = main?.t.id ?? ""; // (it stays the middle, unless another has twice as much)
    const is = (k: string): string => {
        const z = size.get(k)!;
        return `${k} ${z.w} ${z.h}${aim.has(k) ? "@" + aim.get(k) : ""}(${own(k)
          .map((x) => is(x.id))
          .join()})`;
      },
      sig = new Map(isles.map((i) => [i.t.id, is(i.t.id)])),
      same = (i: Isle) => !!this.had.get(i.t.id)?.is.endsWith("|" + sig.get(i.t.id)),
      pin = (i: Isle) => (i.t.pin ? `${i.t.pin.x},${i.t.pin.y}` : ""),
      fresh = (i: Isle) => this.at.get(i.t.id)?.pin !== pin(i),
      // (what grew steps aside, and not its neighbours; but what someone just put down stays right there)
      turns = (l: Isle[]) => [
        ...l.filter((i) => i.t.pin && fresh(i)),
        ...l.filter((i) => !(i.t.pin && fresh(i)) && same(i)),
        ...l.filter((i) => !(i.t.pin && fresh(i)) && !same(i)),
      ],
      near = new Near(),
      out = new Map<string, Box>(),
      c0 = (main && this.at.get(main.t.id)) ?? { x: 0, y: 0 },
      from = (i: Isle) => (i.t.parent ? (this.spots.get(holder(i.t.id) ?? i.t.parent) ?? c0) : undefined),
      was = (i: Isle) => (i.t.pin && fresh(i) ? i.t.pin : (this.at.get(i.t.id) ?? i.t.pin ?? c0)),
      keep = (i: Isle, p: { x: number; y: number }) => this.at.set(i.t.id, { x: p.x, y: p.y, pin: pin(i) }),
      put = (l: Box[], p: { x: number; y: number }) => {
        for (const q of l) {
          q.x = Math.round(q.x + p.x);
          q.y = Math.round(q.y + p.y);
          near.add(q);
          out.set(q.id, q);
        }
      },
      /** an island where nothing changed its size keeps its shape */
      shape = (i: Isle, how: string, grow: () => Box[]) => {
        const id = i.t.id,
          now = `${how}|${sig.get(id)}`,
          had = this.had.get(id);
        if (had?.is === now) return had.boxes.map((q) => ({ ...q, tier: size.get(q.id)!.tier }));
        const l = grow();
        this.had.set(id, { is: now, boxes: l.map((q) => ({ ...q })) });
        return l;
      },
      star = (i: Isle, p: { x: number; y: number }, way: Way | null) => {
        const me = size.get(i.t.id)!,
          beside = notes(i.t.id, 1, 1),
          on = beside.length ? (way?.(beside, 0, 0, 1) ?? 0) : 0;
        for (const q of beside) q.y += on;
        // (what grows from it keeps above and below what stands beside it)
        const [, ...rest] = this.around(
          { ...me, h: 2 * Math.max(me.h / 2, ...beside.map((q) => Math.abs(q.y) + q.h / 2)) },
          own(i.t.id)
            .filter((k) => !aim.has(k.id) || k.parent !== i.t.id)
            .map((k) => k.id),
          (k, sx, sy) => tree(k, sx, sy, 1),
          (q) => near.hit([q], p.x, p.y, 8),
          way,
        );
        return [{ ...me }, ...beside, ...rest];
      };
    // First the centres that stay: the middle one, and those someone put down. Then the branches someone put down. Then what grows around
    // those centres, each branch past whatever stands in its way. And the other islands where there's room for the whole of them
    const stay = [...(main ? [main] : []), ...turns(isles.filter((i) => i.t.pin && !i.t.parent))],
      place = new Map<Isle, { x: number; y: number }>();
    for (const i of stay) {
      const me = { ...size.get(i.t.id)! };
      let p = was(i);
      if (near.hit([me], p.x, p.y, 1)) p = seek(near, [me], p, 6);
      keep(i, p);
      place.set(i, p);
      put([me], p);
    }
    for (const i of turns(isles.filter((i) => i.t.pin && i.t.parent))) {
      let p = was(i);
      const o = from(i)!,
        sx = p.x >= o.x ? 1 : -1,
        sy = p.y >= o.y ? 1 : -1,
        l = shape(i, `${sx},${sy}`, () => tree(i.t.id, sx, sy, 1));
      if (near.hit(l, p.x, p.y, 1)) p = seek(near, l, p, 6);
      keep(i, p);
      put(l, p);
    }
    for (const i of [...stay.slice(main ? 1 : 0), ...(main ? [main] : [])]) {
      const p = place.get(i)!;
      const inTheWay = out.size > 1 ? [...out.values()].map((q) => `${q.x},${q.y},${q.w},${q.h}`).join(" ") : "";
      put(
        shape(i, inTheWay && `${p.x},${p.y} ${inTheWay}`, () => star(i, p, (l, x, y, sy) => near.past(l, p.x + x, p.y + y, sy, 8))).slice(
          1,
        ),
        p,
      );
    }
    for (const i of turns(isles.filter((i) => i !== main && !i.t.pin))) {
      let p = was(i);
      const l = shape(i, "", () => star(i, p, null)),
        old = this.at.has(i.t.id);
      if (!old || near.hit(l, p.x, p.y, 14)) p = seek(near, l, p, old ? 26 : 56);
      keep(i, p);
      put(l, p);
    }
    for (const id of [...this.at.keys()])
      if (!isles.some((i) => i.t.id === id)) {
        this.at.delete(id);
        this.had.delete(id);
      }
    const dots = new Map<string, Spot>();
    for (const [id, l] of rows) {
      const q = out.get(id);
      if (!q) continue;
      const per = Math.max(1, Math.floor((q.w - PAD.x * 2) / DOT));
      for (const [i, k] of l.entries())
        dots.set(k, {
          x: q.x - q.w / 2 + PAD.x + (i % per) * DOT + DOT / 2,
          y: q.y + q.h / 2 - q.row! + Math.floor(i / per) * DOT + DOT / 2,
          w: DOT,
          h: DOT,
          tier: 0,
          dir: q.dir,
          in: id,
        });
    }
    this.spots = new Map(
      [...b.things.values()].flatMap(({ id, parent }) => {
        const q = out.get(id),
          of = q && parent && holder(id);
        if (!q) return dots.has(id) ? [[id, dots.get(id)!] as const] : [];
        const { x, y, w, h, tier, dir, over, row } = q;
        return [
          [
            id,
            {
              x,
              y,
              w,
              h,
              tier,
              dir,
              ...(over && { over }),
              ...(row && { row }),
              ...(aim.has(id) && { aim: aim.get(id) }),
              ...(of && of !== parent && { of }),
            },
          ] as const,
        ];
      }),
    );
  }

  /** what grew from a branch, in as many columns as keep it from getting long and thin. A thing keeps its column; what is new goes where there's room */
  private fold(of: string, k: Thing[], box: (l: Thing[]) => { w: number; h: number }): Thing[][] {
    const one = box(k),
      n = one.h < 720 ? 1 : Math.max(1, Math.min(4, k.length, Math.round(Math.sqrt((1.7 * one.h) / one.w)))),
      tall = new Map(k.map((t) => [t.id, box([t]).h + 14])),
      all = [...tall.values()].reduce((a, x) => a + x, 0),
      col = (t: Thing) => {
        const l = this.column.get(t.id);
        return l?.of === of ? l.c : undefined; // (a column of the branch it was in before says nothing here)
      };
    const deal = () => {
      let c = 0,
        y = 0;
      for (const t of k) {
        const h = tall.get(t.id)!;
        if (c < n - 1 && y > 0 && y + h / 2 > all / n) {
          c++;
          y = 0;
        }
        this.column.set(t.id, { of, c });
        y += h;
      }
    };
    if (!k.some((t) => col(t) !== undefined)) deal();
    else {
      const high: number[] = Array(Math.max(n, ...k.map((t) => (col(t) ?? 0) + 1))).fill(0);
      for (const t of k) if (col(t) !== undefined) high[col(t)!] += tall.get(t.id)!;
      for (const t of k)
        if (col(t) === undefined) {
          const c = high.indexOf(Math.min(...high));
          this.column.set(t.id, { of, c });
          high[c] += tall.get(t.id)!;
        }
      if (Math.max(...high) > 900 && Math.max(...high) > (all / n) * 1.6) deal();
    }
    const cols: Thing[][] = [];
    for (const t of k) (cols[col(t)!] ??= []).push(t);
    return cols.filter(Boolean);
  }

  /** the branches of a centre, each in its place: where it was, or for a new one, where the whole keeps the shape of a screen */
  private around(
    me: Box,
    ids: string[],
    grow: (id: string, sx: number, sy: number) => Box[],
    taken: (q: Box) => boolean,
    way: Way | null,
  ): Box[] {
    if (!ids.length) return [{ ...me }];
    const box = (l: Box[], sx: number, sy: number) => ({
      w: Math.max(...l.map((q) => q.x * sx + q.w / 2)) - Math.min(...l.map((q) => q.x * sx - q.w / 2)),
      h: Math.max(...l.map((q) => q.y * sy + q.h / 2)) - Math.min(...l.map((q) => q.y * sy - q.h / 2)),
    });
    const real = new Map(ids.map((i) => [i, box(grow(i, 1, 1), 1, 1)]));
    type Cols = Map<string, { w: number; h: number }[]>;
    const key = (s: { sx: number; sy: number }) => s.sx + "," + s.sy,
      put = (m: Cols, s: Slot, z: { w: number; h: number }) => {
        const l = m.get(key(s)) ?? [];
        m.set(key(s), l);
        while (l.length <= s.c) l.push({ w: 0, h: 0 });
        l[s.c].w = Math.max(l[s.c].w, z.w);
        l[s.c].h += z.h + (l[s.c].h ? AIR.row : 0);
      };
    const spread = (m: Cols) => {
      const side = (sx: number) =>
          Math.max(me.w / 2, ...[1, -1].map((sy) => (m.get(sx + "," + sy) ?? []).reduce((n, c) => n + c.w + AIR.col, 0))),
        rise = (sy: number) => Math.max(0, ...[1, -1].flatMap((sx) => (m.get(sx + "," + sy) ?? []).map((c) => c.h + AIR.first)));
      return Math.max((side(1) + side(-1)) / SHAPE, rise(1) + rise(-1) + me.h);
    };
    // (A new branch is given room to grow, or six bare headings would end up in one pile; and it would rather start near the centre than far down)
    const choose = (l: string[], slots: Map<string, Slot>, z: (i: string) => { w: number; h: number }) => {
      const m: Cols = new Map();
      for (const [i, s] of slots) if (real.has(i)) put(m, s, z(i));
      for (const i of l) {
        if (slots.has(i)) continue;
        let best = { cost: Infinity, s: { sx: 1, sy: 1, c: 0 } as Slot };
        for (const [n, [sx, sy]] of (
          [
            [1, 1],
            [-1, 1],
            [1, -1],
            [-1, -1],
          ] as const
        ).entries())
          for (let c = 0; c <= (m.get(sx + "," + sy)?.length ?? 0); c++) {
            const s: Slot = { sx, sy, c },
              l = m.get(key(s)) ?? [],
              was = l[c] && { ...l[c] };
            put(m, s, z(i));
            const wide = spread(m);
            was ? (l[c] = was) : m.get(key(s))!.pop();
            const cost =
              wide +
              n * 4 +
              c * 12 +
              (was?.h ?? 0) * 0.6 +
              (taken({ ...me, x: sx * (AIR.half + 150), y: sy * (me.h / 2 + 70), w: 280, h: 90 }) ? 300 : 0);
            if (cost < best.cost) best = { cost, s };
          }
        slots.set(i, best.s);
        put(m, best.s, z(i));
      }
      return m;
    };
    const roomy = (i: string) => {
        const r = real.get(i)!;
        return { w: Math.max(420, r.w), h: Math.max(260, r.h) };
      },
      mine = new Map(ids.flatMap((i) => (this.slot.has(i) ? [[i, this.slot.get(i)!] as const] : [])));
    choose(ids, mine, roomy);
    // (when it has grown far out of shape, it is laid out anew, once)
    const now: Cols = new Map();
    for (const [i, s] of mine) put(now, s, real.get(i)!);
    let anew = mine,
      least = spread(now);
    // (and tried again only once it has grown some more)
    if (ids.length > 3 && least > Math.max(700, (this.tried.get(me.id) ?? 0) * 1.05)) {
      this.tried.set(me.id, least);
      for (const l of [
        ids,
        [...ids].sort((a, b) => real.get(b)!.h - real.get(a)!.h || (a < b ? -1 : 1)),
        [...ids].sort((a, b) => real.get(b)!.w - real.get(a)!.w || (a < b ? -1 : 1)),
      ]) {
        const m = new Map<string, Slot>(),
          z = spread(choose(l, m, (i) => real.get(i)!));
        if (z < least) {
          least = z;
          anew = m;
        }
      }
    }
    const use = spread(now) > least * 1.5 ? anew : mine;
    if (use !== mine) this.tried.set(me.id, least);
    for (const [i, s] of use) this.slot.set(i, s);
    const out: Box[] = [{ ...me }];
    for (const sx of [1, -1])
      for (const sy of [1, -1]) {
        const cols: string[][] = [];
        for (const i of ids) {
          const s = use.get(i)!;
          if (s.sx === sx && s.sy === sy) (cols[s.c] ??= []).push(i);
        }
        let x = AIR.half;
        for (const col of cols) {
          if (!col) continue;
          let y = me.h / 2 + AIR.first,
            w = 0;
          for (const i of col) {
            const l = grow(i, sx, sy),
              left = Math.min(...l.map((q) => q.x * sx - q.w / 2)),
              low = Math.min(...l.map((q) => q.y * sy - q.h / 2));
            for (const q of l) {
              q.x += sx * (x - left);
              q.y += sy * (y - low);
              out.push(q);
            }
            const z = box(l, sx, sy),
              on = way?.(l, 0, 0, sy) ?? 0;
            for (const q of l) q.y += sy * on;
            y += on + z.h + AIR.row;
            w = Math.max(w, z.w);
          }
          x += w + AIR.col;
        }
      }
    return out;
  }
}
/** the nearest free place for an island, looking outward from where it was, or from the middle; a new one gets room to grow */
function seek(near: Near, l: Box[], from: { x: number; y: number }, air: number) {
  let best = { d: Infinity, x: from.x, y: from.y };
  for (let ring = 0; ring < 400 && ring * 26 < best.d; ring++)
    for (let i = 0, n = ring ? Math.min(48, 8 + ring * 2) : 1; i < n; i++) {
      const a = ((i + (ring % 2) / 2) / n) * Math.PI * 2,
        dx = Math.cos(a) * ring * 40,
        dy = Math.sin(a) * ring * 26,
        d = Math.hypot(dx * 0.65, dy);
      if (d < best.d && !near.hit(l, from.x + dx, from.y + dy, air)) best = { d, x: Math.round(from.x + dx), y: Math.round(from.y + dy) };
    }
  return best;
}
/**
 * Where the islands would stand if each came as near to the middle as there is room, in the direction it stands now. What was put somewhere
 * by hand keeps its distance also when all that was in between has gone, and then the whole map is drawn small. An island that hangs from
 * another goes along with it. And the branches are dealt out afresh, if that helps. Nothing, when the map is as good as it was.
 */
export function closer(log: Entry[], people: string[]): Op[] {
  // (each page by itself)
  return leaves(replay(log)).flatMap((l) => closerOn(log, people, l.id));
}
function closerOn(log: Entry[], people: string[], leaf: string): Op[] {
  const at = new Map<string, { x: number; y: number }>(),
    wide = (a: Atlas) => {
      const l = [...a.spots.values()];
      return (
        Math.max(...l.map((q) => q.x + q.w / 2)) -
        Math.min(...l.map((q) => q.x - q.w / 2)) +
        1.6 * (Math.max(...l.map((q) => q.y + q.h / 2)) - Math.min(...l.map((q) => q.y - q.h / 2)))
      );
    },
    ops = (to: Map<string, { x: number; y: number }>): Op[] => [
      { op: "anew", on: leaf },
      ...[...to].map(([id, pin]) => ({ op: "set", id, pin }) as const),
    ],
    draw = (to: Map<string, { x: number; y: number }>) =>
      chart([...log, { id: "closer", at: 0, by: "", ops: ops(to) }], people, undefined, leaf);
  const was = chart(log, people, undefined, leaf);
  if (was.spots.size < 2) return [];
  let a = draw(at),
    least = wide(a);
  // (what grows from the middle makes room for what comes near, so it takes a few rounds to come to rest)
  for (let round = 0; round < 4; round++) {
    const { things } = a.seen,
      isle = (id: string): string => {
        const t = things.get(id)!;
        return t.pin || !t.parent ? id : isle(t.parent);
      },
      group = (id: string): string => {
        const i = isle(id),
          up = things.get(i)!.parent;
        return i === a.centre || !up || group(up) === a.centre ? i : group(up);
      },
      all = new Map<string, Box[]>(),
      near = new Near(),
      to = new Map(at);
    for (const [id, s] of a.spots) if (!s.in) (all.get(group(id)) ?? all.set(group(id), []).get(group(id))!).push({ id, ...s });
    for (const q of all.get(a.centre) ?? []) near.add(q);
    const c = a.spots.get(a.centre)!,
      l = [...all]
        .filter(([id]) => id !== a.centre)
        .map(([id, boxes]) => ({ id, boxes, x: a.spots.get(id)!.x - c.x, y: a.spots.get(id)!.y - c.y }));
    for (const { boxes, x, y } of l.sort((p, q) => Math.hypot(p.x, p.y) - Math.hypot(q.x, q.y))) {
      const far = Math.hypot(x, y),
        n = Math.max(1, Math.ceil(far / 16));
      let k = 0;
      while (k < n && near.hit(boxes, (x * k) / n - x, (y * k) / n - y, 34)) k++;
      const [dx, dy] = [Math.round((x * k) / n - x), Math.round((y * k) / n - y)];
      for (const q of boxes) {
        near.add({ ...q, x: q.x + dx, y: q.y + dy });
        const t = things.get(q.id)!;
        if ((t.pin || !t.parent) && Math.hypot(dx, dy) > 24) to.set(q.id, { x: q.x + dx, y: q.y + dy });
      }
    }
    const next = draw(to),
      z = wide(next);
    if (z >= least * 0.985) break;
    least = z;
    a = next;
    for (const [id, p] of to) at.set(id, p);
  }
  return least < wide(was) * 0.9 ? ops(at) : [];
}
export function chart(log: Entry[], people: string[], upTo = log.length, leaf = ""): Atlas {
  const undone = undoneIn(log.slice(0, upTo)),
    a = new Atlas(people, leaf);
  for (const e of log.slice(0, upTo)) a.step(e, undone);
  return a;
}
export function undoneIn(log: Entry[]): Set<string> {
  const u = new Set<string>();
  for (const e of log) for (const op of e.ops) if (op.op === "undo") u.has(op.entry) ? u.delete(op.entry) : u.add(op.entry);
  return u;
}
