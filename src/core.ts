// A board is its log. This file says what the log holds and what it adds up to. It runs in the command, the server and the page.

export const KINDS = ["ask", "idea", "for", "against", "fact", "so", "do", "show", "note"] as const;
export type Kind = (typeof KINDS)[number];
export type State = "" | "settled" | "dropped";

/** What a thing rests on, outside the board. A file remembers what it said, so the board can tell when it has changed. */
export type Source =
  | { t: "file"; path: string; line?: number; mark: string }
  | { t: "url"; url: string; /** named from memory: nobody has opened it, so it holds nothing up yet */ unread?: true }
  | { t: "said"; text: string; unread?: true };
export const unread = (s: Source) => s.t !== "file" && !!s.unread;

export type Body =
  | { t: "table"; rows: string[][] }
  | { t: "bars"; rows: { label: string; n: number; unit: string }[] }
  | { t: "html"; html: string; w?: number; h?: number }
  | { t: "svg"; svg: string; w: number; h: number }
  | { t: "code"; text: string; lang: string }
  /** a question to try before the answer shows: what to choose from, and which it is. With one, there is only something to look at */
  | { t: "guess"; choices: { text: string; /** what it says to whoever chose it */ why?: string }[]; right: number }
  | {
      t: "image";
      file: string;
      w: number;
      h: number;
      /** how wide it stands on the map */ at?: number;
      /** drawn by hand, black on white */ ink?: true;
    }
  /** names this board knows, so that "@ada-lovelace" in any line means her */
  | { t: "names"; of: Who[] };

/** someone, or something, that has a name here */
export interface Who {
  /** what stands after the @ */ id: string;
  name: string;
  /** who or what that is, in a few words */ more?: string;
  /** what else they are called */ aka?: string[];
  pic?: string;
  url?: string;
}

/** and on which list it is; `faces`: the others there have a face, so it stands among them with its letters in place of one */
export type Known = Who & { in: string; faces?: boolean };

/** lines of a code, from the first to the last of them, counted from 1 */
export type Lines = [number, number];

/**
 * What was said about a thing, or stood on the map and has gone behind it. The map shows what stands now; this is how it came to that,
 * word for word, oldest first.
 */
export interface Said {
  id: string;
  text: string;
  more?: string;
  body?: Body;
  /** it is about these lines of the code it was said beside */ lines?: Lines;
  by: string;
  at: number;
  /** the entry it came with */ n: number;
  /** it stood on the map itself: all of it, so it can go back there */ it?: Thing;
  /** what rested on it or was tied to it; `too`: on what it went behind as well, already then */
  held?: { rests: { id: string; too: boolean }[]; links: { link: Link; too: boolean }[] };
  /** it was said about that one, which has gone behind too */ of?: string;
}

export interface Thing {
  id: string;
  kind: Kind;
  /** the few words you take in at a glance */ text: string;
  /** the rest, for whoever comes closer */ more?: string;
  parent: string | null;
  rests: string[];
  src: Source[];
  body?: Body;
  /** the lines it points at, of the code it hangs from */ lines?: Lines;
  /** what each person guessed here, the first first */ guesses?: Record<string, number[]>;
  state: State;
  why: string;
  /** how much its author wants it to stand out: -2 to 3 */
  lift: number;
  /** the person it is put to: it stands out for them until they answer */
  to?: string;
  /** where a person put it; otherwise the map finds the place */
  pin?: { x: number; y: number };
  by: string;
  at: number;
  /** the entry that made it, and the last one that changed it */
  born: number;
  n: number;
  /** who that was */ nBy: string;
  /** earlier wordings, oldest first */
  was: {
    text: string;
    /** the rest, when that was changed too */ more?: string;
    by: string;
    at: number;
    /** the name it had, when it was a thing of its own that was merged into this one */ from?: string;
  }[];
  stateBy?: string;
  stateAt?: number;
  /** who found the words it has now, when that isn't who made it */ worded?: { by: string; at: number };
  /** the entry that put it to someone */ putAt?: number;
  talk: Said[];
  /** it has a page of its own: a map with this in its middle, and one line left where it stood. The entry that gave it one */ page?: number;
  /** when it hangs from nothing: whose page it stands on. Without it, the first; null: a page that was begun as one, which leaves no line anywhere */
  on?: string | null;
  /** (only in what one page shows, see `view`: this is the line of another page, and so many things are on that) */ holds?: number;
  /** (only there too: what it is tied to that is on another page, and what that page is called) */ away?: {
    id: string;
    name: string;
    word: string;
  }[];
  /** who had a hand in it, and when last (by entry): what someone else said after that still waits for them */
  hand: Record<string, number>;
}
/** Two things that belong together. It has a direction only when someone gave it one. */
export interface Link {
  from: string;
  to: string;
  word: string;
  way: boolean;
  by: string;
  n: number;
}

export type Op =
  | {
      op: "add";
      id: string;
      kind: Kind;
      text: string;
      more?: string;
      parent: string | null;
      rests?: string[];
      src?: Source[];
      body?: Body;
      lines?: Lines;
      lift?: number;
      to?: string;
      pin?: { x: number; y: number };
      /** a new page, with this in its middle */ page?: true;
      on?: string | null;
    }
  | {
      op: "set";
      id: string;
      more?: string;
      lift?: number;
      to?: string;
      pin?: { x: number; y: number } | null;
      text?: string;
      kind?: Kind;
      /** null: it stands by itself */ parent?: string | null;
      rests?: string[];
      src?: Source[];
      body?: Body;
      lines?: Lines;
      state?: State;
      why?: string;
      /** a page of its own, or back on the map it came from */ page?: boolean;
    }
  | { op: "link"; from: string; to: string; word: string; way?: boolean }
  | { op: "unlink"; from: string; to: string }
  /** one thing turned out to be another: it goes from the map, its words stay in the other's history, and its name leads there */
  | { op: "merge"; id: string; into: string; why?: string }
  /** something said about a thing. It changes nothing on the map; it goes behind the thing, under a name of its own */
  | { op: "say"; id: string; name: string; text: string; more?: string; body?: Body; lines?: Lines }
  /** what someone thinks it is, before the answer shows. It changes nothing on the map */
  | { op: "guess"; id: string; n: number }
  /** a list of names has some more, or some changed, or fewer: without telling all of it again */
  | { op: "names"; id: string; add?: Who[]; drop?: string[] }
  /** it has had its time, with all that hangs from it: off the map, and behind the thing it led to */
  | { op: "fold"; id: string; into: string }
  /** what stood on the map before it went behind this thing goes back there: all of it, or one with what hung from it */
  | { op: "unfold"; id: string; name?: string }
  /** the branches are dealt out afresh around what they grow from (map.ts), on one page or on all; nothing on the board changes */
  | { op: "anew"; on?: string }
  | { op: "undo"; entry: string };

/** One write by one author. `s` is the session it came from, so a fresh session knows what it hasn't seen. */
export interface Entry {
  id: string;
  at: number;
  by: string;
  s?: string;
  ops: Op[];
}

export interface Board {
  things: Map<string, Thing>;
  links: Link[];
  /** names of what was merged, and where they lead now */
  aka: Map<string, string>;
  /** whom "@name" can mean, and the list that says so. A new map whenever it changes */
  whos: Map<string, Known>;
  /** entries applied so far, undone ones included */
  n: number;
  undone: Set<string>;
  /** what an entry said that no longer makes sense */
  lost: { entry: string; op: Op }[];
}

export const empty = (): Board => ({ things: new Map(), links: [], aka: new Map(), whos: new Map(), n: 0, undone: new Set(), lost: [] });

const joins = (l: Link, a: string, z: string) => (l.from === a && l.to === z) || (l.from === z && l.to === a);

/** Apply one op. False when it has nothing to act on. */
export function apply(b: Board, op: Op, e: Pick<Entry, "by" | "at">): boolean {
  if (op.op === "undo" || op.op === "anew") return true;
  const hand = (t: Thing) => ({ ...t.hand, [e.by]: b.n });
  if (op.op === "add") {
    if (b.things.has(op.id)) return false;
    if (op.parent !== null && !b.things.has(op.parent)) return false;
    if (op.on && !b.things.has(op.on) && !b.aka.has(op.on)) return false;
    b.aka.delete(op.id);
    b.things.set(op.id, {
      id: op.id,
      kind: op.kind,
      text: op.text,
      ...(op.more && { more: op.more }),
      parent: op.parent,
      rests: op.rests ?? [],
      src: op.src ?? [],
      body: op.body,
      ...(op.lines && { lines: op.lines }),
      state: "",
      why: "",
      lift: op.lift ?? 0,
      ...(op.to && { to: op.to, putAt: b.n }),
      ...(op.pin && { pin: op.pin }),
      ...(op.page && { page: b.n }),
      ...(op.on !== undefined && { on: op.on }),
      by: e.by,
      at: e.at,
      born: b.n,
      n: b.n,
      nBy: e.by,
      was: [],
      talk: [],
      hand: {},
    });
    const up = op.parent !== null && b.things.get(op.parent);
    if (up) b.things.set(up.id, { ...up, hand: hand(up) });
    enlist(b, op.id, op.body);
    return true;
  }
  if (op.op === "link") {
    if (!b.things.has(op.from) || !b.things.has(op.to) || op.from === op.to) return false;
    b.links = b.links.filter((l) => !joins(l, op.from, op.to));
    b.links.push({ from: op.from, to: op.to, word: op.word, way: !!op.way, by: e.by, n: b.n });
    return true;
  }
  if (op.op === "unlink") {
    const k = b.links.length;
    b.links = b.links.filter((l) => !joins(l, op.from, op.to));
    return b.links.length < k;
  }
  if (op.op === "merge") return merge(b, op, e.by);
  const t = b.things.get(op.id);
  if (!t) return op.op === "fold" && carry(b, op, e.by);
  if (op.op === "say") {
    if (b.things.has(op.name) || b.aka.has(op.name)) return false;
    const said: Said = {
      id: op.name,
      text: op.text,
      ...(op.more && { more: op.more }),
      ...(op.body && { body: op.body }),
      ...(op.lines && { lines: op.lines }),
      by: e.by,
      at: e.at,
      n: b.n,
    };
    b.things.set(t.id, { ...t, n: b.n, nBy: e.by, hand: hand(t), talk: [...t.talk, said] });
    b.aka.set(op.name, t.id);
    return true;
  }
  if (op.op === "guess") {
    if (t.body?.t !== "guess" || !t.body.choices[op.n]) return false;
    b.things.set(t.id, { ...t, guesses: { ...t.guesses, [e.by]: [...(t.guesses?.[e.by] ?? []), op.n] } });
    return true;
  }
  if (op.op === "names") {
    if (t.body?.t !== "names") return false;
    const now = new Map(t.body.of.map((w) => [w.id, w]));
    for (const w of op.add ?? []) now.set(w.id, w);
    for (const w of op.drop ?? []) now.delete(w);
    const body: Body = { t: "names", of: [...now.values()] };
    b.things.set(t.id, { ...t, body, n: b.n, nBy: e.by, hand: hand(t) });
    enlist(b, t.id, body);
    return true;
  }
  if (op.op === "fold") {
    if (!fold(b, t, op.into)) return false;
    const it = b.things.get(op.into)!;
    b.things.set(it.id, { ...it, nBy: e.by, hand: hand(it) });
    return true;
  }
  if (op.op === "unfold") return unfold(b, t, op.name, e.by);
  if (op.parent && (!b.things.has(op.parent) || path(b, op.parent).includes(op.id))) return false;
  const moved = op.pin !== undefined && Object.keys(op).length === 3,
    next: Thing = { ...t, ...(!moved && { n: b.n, nBy: e.by }) };
  if (op.text !== undefined && op.text !== t.text) {
    next.was = [
      ...t.was,
      {
        text: t.text,
        ...(t.more && op.more !== undefined && op.more !== t.more && { more: t.more }),
        by: t.worded?.by ?? t.by,
        at: t.worded?.at ?? t.at,
      },
    ];
    next.text = op.text;
    if (e.by !== t.by || t.worded) next.worded = { by: e.by, at: e.at };
  }
  if (op.more !== undefined) next.more = op.more;
  if (op.kind) next.kind = op.kind;
  if (op.parent !== undefined && op.parent !== t.parent) {
    next.parent = op.parent;
    delete next.lines;
  }
  if (op.rests) next.rests = op.rests;
  if (op.src) next.src = op.src;
  if (op.lines) next.lines = op.lines;
  if (op.body) {
    next.body = op.body;
    delete next.guesses;
    // (what points into a code goes along with its lines)
    if (t.body?.t === "code") {
      const was = t.body.text,
        now = op.body.t === "code" ? op.body.text : null,
        moved = <T extends { lines?: Lines }>(x: T): T => ({ ...x, lines: now === null ? undefined : follow(was, now, x.lines!) });
      for (const x of b.things.values()) if (x.parent === t.id && x.lines) b.things.set(x.id, moved(x));
      if (t.talk.some((s) => s.lines && !s.of)) next.talk = t.talk.map((s) => (s.lines && !s.of ? moved(s) : s));
    }
  }
  if (op.lift !== undefined) next.lift = Math.max(-2, Math.min(3, op.lift));
  if (op.to !== undefined) {
    next.to = op.to;
    next.putAt = b.n;
  }
  if ([op.text, op.more, op.kind, op.body, op.state].some((x) => x !== undefined)) next.hand = hand(t);
  if (op.pin !== undefined) {
    if (op.pin) next.pin = op.pin;
    else delete next.pin;
  }
  if (op.state !== undefined) {
    next.state = op.state;
    next.why = op.why ?? "";
    next.stateBy = e.by;
    next.stateAt = e.at;
  }
  if (op.page !== undefined && op.page !== (t.page !== undefined)) {
    // (where things were put by hand says nothing on another map)
    for (const x of onIt(b, op.id)) if (x.pin) b.things.set(x.id, { ...x, pin: undefined });
    if (op.page) next.page = b.n;
    else delete next.page;
  }
  b.things.set(op.id, next);
  if (op.body) enlist(b, op.id, op.body);
  return true;
}
/** the names a list holds are known on the whole board. They stay known when the list goes behind something, for the lines that use them stay */
function enlist(b: Board, id: string, y?: Body) {
  if (y?.t !== "names" && ![...b.whos.values()].some((w) => w.in === id)) return;
  b.whos = new Map([...b.whos].filter(([, w]) => w.in !== id));
  if (y?.t !== "names") return;
  const faces = y.of.filter((w) => w.pic).length > 2;
  for (const w of y.of) if (!b.whos.has(w.id)) b.whos.set(w.id, { ...w, in: id, ...(faces && { faces }) });
}
/** what goes along when a thing gets a page of its own, or gives it up: all that hangs from it, and what stands loose on its page */
function onIt(b: Board, id: string): Thing[] {
  const at = sheets(b, id);
  return [...b.things.values()].filter((t) => t.id !== id && (at.get(t.id) === id || (t.page !== undefined && lineOn(b, t, at) === id)));
}

/** A thing goes off the map, and all that pointed at it points at another from now on: what hangs from it, rests on it, names it or is tied to it. */
function leave(b: Board, id: string, into: string) {
  const name = new RegExp(`\\[${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]`, "gi"),
    to = (s: string) => s.replace(name, `[${into}]`);
  for (const t of b.things.values()) {
    if (t.id === id) continue;
    const said = (t.text + (t.more ?? "") + t.why).toLowerCase().includes(`[${id}]`);
    if (t.parent !== id && !t.rests.includes(id) && !said) continue;
    b.things.set(t.id, {
      ...t,
      ...(t.parent === id && { parent: into, lines: undefined }),
      ...(t.rests.includes(id) && { rests: [...new Set(t.rests.map((r) => (r === id ? into : r)))].filter((r) => r !== t.id) }),
      ...(said && { text: to(t.text), ...(t.more && { more: to(t.more) }), why: to(t.why) }),
    });
  }
  b.links = b.links
    .map((l) => ({ ...l, from: l.from === id ? into : l.from, to: l.to === id ? into : l.to }))
    .filter((l, i, all) => l.from !== l.to && all.findIndex((x) => joins(x, l.from, l.to)) === i);
  b.things.delete(id);
  for (const [k, v] of b.aka) if (v === id) b.aka.set(k, into);
  b.aka.set(id, into);
}
const inTime = (l: Said[]) => l.sort((x, y) => x.at - y.at || x.n - y.n);

function merge(b: Board, op: Extract<Op, { op: "merge" }>, by: string): boolean {
  const one = b.things.get(op.id),
    it = b.things.get(op.into);
  if (!one || !it || one === it || path(b, op.into).includes(op.id)) return false;
  leave(b, op.id, op.into);
  const t = b.things.get(op.into)!;
  b.things.set(op.into, {
    ...t,
    n: b.n,
    nBy: by,
    was: [...t.was, ...one.was, { text: one.text + (one.more ? " // " + one.more : ""), by: one.by, at: one.at, from: one.id }],
    ...(one.talk.length && { talk: inTime([...t.talk, ...one.talk]) }),
  });
  return true;
}

function fold(b: Board, one: Thing, into: string): boolean {
  if (!b.things.has(into) || path(b, into).includes(one.id)) return false;
  const kids = childrenOf(b),
    all = (t: Thing): Thing[] => [t, ...kids(t.id).flatMap(all)],
    gone = all(one),
    ids = new Set(gone.map((t) => t.id)),
    held = (id: string): Said["held"] => ({
      rests: [...b.things.values()]
        .filter((t) => !ids.has(t.id) && t.id !== into && t.rests.includes(id))
        .map((t) => ({ id: t.id, too: t.rests.includes(into) })),
      links: b.links.flatMap((link) => {
        const other = link.from === id ? link.to : link.to === id ? link.from : into;
        return other === into || ids.has(other) ? [] : [{ link, too: b.links.some((l) => joins(l, into, other)) }];
      }),
    }),
    said = gone.flatMap((t): Said[] => [
      {
        id: t.id,
        text: t.text,
        ...(t.more && { more: t.more }),
        ...(t.body && { body: t.body }),
        by: t.by,
        at: t.at,
        n: t.born,
        it: t,
        held: held(t.id),
      },
      ...t.talk.map((s) => ({ ...s, of: s.of ?? t.id })),
    ]);
  for (const t of gone.reverse()) leave(b, t.id, into);
  const it = b.things.get(into)!;
  b.things.set(into, { ...it, n: b.n, talk: inTime([...it.talk, ...said]) });
  return true;
}

/** words that were said beside one thing and are about another go behind that one; the first stays as it was */
function carry(b: Board, op: { id: string; into: string }, by: string): boolean {
  const from = b.things.get(b.aka.get(op.id) ?? ""),
    s = from?.talk.find((x) => x.id === op.id && !x.it),
    to = b.things.get(op.into);
  if (!from || !s || !to || from === to) return false;
  b.things.set(from.id, { ...from, talk: from.talk.filter((x) => x !== s) });
  b.things.set(to.id, { ...to, n: b.n, nBy: by, hand: { ...to.hand, [by]: b.n }, talk: inTime([...to.talk, { ...s, of: undefined }]) });
  b.aka.set(s.id, to.id);
  return true;
}

function unfold(b: Board, host: Thing, name: string | undefined, by: string): boolean {
  const all = host.talk.filter((s) => s.it),
    of = (s: Said) => s.it!.parent,
    back = new Set(name ? all.filter((s) => s.id === name).map((s) => s.id) : all.map((s) => s.id));
  if (!back.size) return false;
  for (let more = true; more;) {
    more = false;
    for (const s of all)
      if (!back.has(s.id) && back.has(of(s) ?? "")) {
        back.add(s.id);
        more = true;
      }
  }
  if ([...back].some((i) => b.things.has(i))) return false;
  for (const s of all.filter((s) => back.has(s.id))) {
    b.aka.delete(s.id);
    // (what it hung from may be gone for good)
    const p = of(s);
    b.things.set(s.id, { ...s.it!, n: b.n, nBy: by, parent: p !== null && (back.has(p) || b.things.has(p)) ? p : host.id });
    for (const x of s.it!.talk) b.aka.set(x.id, s.id);
  }
  for (const i of back) {
    const t = b.things.get(i)!;
    b.things.set(i, { ...t, rests: t.rests.filter((r) => b.things.has(r)) });
  }
  // (and what rested on them, or was tied to them, does so again)
  const theirs = all.filter((s) => back.has(s.id) && s.held),
    loose = new Set<string>();
  for (const s of theirs) {
    for (const { id, too } of s.held!.rests) {
      const t = b.things.get(id);
      if (!t || !(t.rests.includes(host.id) || loose.has(id))) continue;
      if (!too) loose.add(id);
      b.things.set(id, { ...t, rests: [...new Set([...t.rests.filter((r) => too || r !== host.id), s.id])] });
    }
    for (const { link, too } of s.held!.links) {
      const other = link.from === s.id ? link.to : link.from,
        k = `${host.id} ${other}`;
      if (!b.things.has(other) || !(loose.has(k) || b.links.some((l) => joins(l, host.id, other)))) continue;
      if (!too) {
        loose.add(k);
        b.links = b.links.filter((l) => !joins(l, host.id, other));
      }
      b.links = [...b.links, link];
    }
  }
  b.things.set(host.id, {
    ...b.things.get(host.id)!,
    n: b.n,
    nBy: by,
    talk: host.talk.filter((s) => !back.has(s.id) && !back.has(s.of ?? "")),
  });
  return true;
}

/** The whole log, or its first `upTo` entries, added up. */
export function replay(log: Entry[], upTo = log.length): Board {
  const b = empty(),
    seen = log.slice(0, upTo);
  for (const e of seen)
    for (const op of e.ops) if (op.op === "undo") b.undone.has(op.entry) ? b.undone.delete(op.entry) : b.undone.add(op.entry);
  for (const e of seen) {
    if (!b.undone.has(e.id)) for (const op of e.ops) if (!apply(b, op, e)) b.lost.push({ entry: e.id, op });
    b.n++;
  }
  return b;
}

// ---- "@name": someone or something this board knows
const CALLED = /(?<![A-Za-z0-9_.@/=])@([\p{L}\p{N}_-]+)/gu,
  /** (a name is over where no letter follows it; a 的 or an 's may) */
  over = (rest: string) => !/^(?:[\p{Script=Latin}\p{N}_]|-[\p{L}\p{N}])/u.test(rest),
  /** (what stands in `code` is no name) */
  apart = (s: string, f: (s: string) => string) =>
    s.includes("`")
      ? s
          .split(/(`[^`]*`)/)
          .map((x, i) => (i % 2 ? x : f(x)))
          .join("")
      : f(s);
/** the words, with `put` in the place of each "@name" that means someone here; `not`: of one that means nobody */
export function calling(b: Board, s: string, put: (w: Known) => string, not?: (run: string) => void): string {
  if (!b.whos.size || !s.includes("@")) return s;
  return apart(s, (s) =>
    s.replace(CALLED, (all, run: string) => {
      const r = run.toLowerCase();
      for (let n = r.length; n > 0; n--) {
        const w = b.whos.get(r.slice(0, n));
        if (w && over(r.slice(n))) return put(w) + run.slice(n);
      }
      not?.(run);
      return all;
    }),
  );
}
/** the words as they are read aloud: "@ada-lovelace" is Ada Lovelace */
export const plainly = (b: Board, s: string) => calling(b, s, (w) => w.name);
/** everyone these words name, each once */
export function whoIn(b: Board, s: string): Known[] {
  const out = new Map<string, Known>();
  calling(b, s, (w) => (out.set(w.id, w), ""));
  return [...out.values()];
}
/** the one a thing is about and nothing else: it stands on the map for them */
export function alone(b: Board, t: Pick<Thing, "text" | "body">): Known | undefined {
  const w = t.text[0] === "@" && !t.body ? whoIn(b, t.text)[0] : undefined;
  return w && t.text.trim().toLowerCase() === "@" + w.id ? w : undefined;
}
const byName = new WeakMap<Board["whos"], [string, string][]>();
/** "@Ada Lovelace", as it is typed, is kept as "@ada-lovelace": then it still means her when her name is written differently one day */
export function known(b: Board, s: string): string {
  if (!b.whos.size || !s.includes("@")) return s;
  let all = byName.get(b.whos);
  if (!all) {
    all = [...b.whos.values()].flatMap((w) => [w.name, ...(w.aka ?? [])].map((n): [string, string] => [n.toLowerCase(), w.id]));
    byName.set(
      b.whos,
      all.sort((x, y) => y[0].length - x[0].length),
    ); // (the longest first: "Ada" isn't Ada Lovelace)
  }
  return apart(s, (s) => {
    let out = "",
      from = 0;
    for (const m of s.matchAll(/(?<![A-Za-z0-9_.@/=])@(?=[\p{L}\p{N}])/gu)) {
      const at = m.index + 1,
        rest = s.slice(at),
        hit = all.find(([n]) => rest.slice(0, n.length).toLowerCase() === n && over(rest.slice(n.length)));
      if (!hit) continue;
      out += s.slice(from, at) + hit[1];
      from = at + hit[0].length;
    }
    return out + s.slice(from);
  });
}
/** what stands after the @ for a name. `had`: whether another has that already */
export function handle(name: string, had: (id: string) => boolean): string {
  const base =
    name
      .toLowerCase()
      .replace(/['’.]/g, "")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "name";
  let id = base;
  for (let k = 2; had(id); k++) id = `${base}-${k}`;
  return id;
}

/** where lines of a code are once it has been changed: with the same words, or else where those stood that took their place */
export function follow(was: string, now: string, [a, z]: Lines): Lines {
  const o = was.split("\n").map((l) => l.trimEnd()),
    n = now.split("\n").map((l) => l.trimEnd());
  let head = 0,
    tail = 0;
  while (head < o.length && head < n.length && o[head] === n[head]) head++;
  while (tail < o.length - head && tail < n.length - head && o.at(-1 - tail) === n.at(-1 - tail)) tail++;
  const at = (l: number) => {
      if (l <= head) return l;
      if (l > o.length - tail) return l + n.length - o.length;
      let best = 0;
      for (let i = head + 1; i <= n.length - tail; i++)
        if (n[i - 1].trim() === o[l - 1].trim() && (!best || Math.abs(i - l) < Math.abs(best - l))) best = i;
      return best || Math.max(1, Math.min(l, n.length - tail));
    },
    l = [at(a), at(z)];
  return [Math.min(...l), Math.max(...l)];
}
/** the lines a thing points at, when what it hangs from is a code that has them */
export function linesOf(b: Board, t: Thing): { of: Thing; lines: Lines; text: string } | null {
  const of = t.lines && t.parent !== null ? b.things.get(t.parent) : undefined;
  return of?.body?.t === "code" ? linesIn(of, t.lines!) : null;
}
export function linesIn(of: Thing, [a, z]: Lines): { of: Thing; lines: Lines; text: string } | null {
  if (of.body?.t !== "code") return null;
  const l = of.body.text.split("\n"),
    text = l
      .slice(a - 1, z)
      .map((x) => x.trim())
      .filter(Boolean)
      .join(" ");
  return a >= 1 && a <= z && a <= l.length ? { of, lines: [a, Math.min(z, l.length)], text } : null;
}
export const atLines = ([a, z]: Lines) => (a === z ? `line ${a}` : `lines ${a}-${z}`);

// ---- reading the shape

/** a thing and everything above it, nearest first */
export function path(b: Board, id: string | null): string[] {
  const p: string[] = [];
  while (id && !p.includes(id)) {
    p.push(id);
    id = b.things.get(id)?.parent ?? null;
  }
  return p;
}
export function childrenOf(b: Board): (id: string | null) => Thing[] {
  const m = new Map<string | null, Thing[]>();
  for (const t of b.things.values()) {
    const l = m.get(t.parent);
    l ? l.push(t) : m.set(t.parent, [t]);
  }
  return (id) => m.get(id) ?? [];
}
// ---- pages. The board stays one; a branch that has grown into a subject of its own can have a map to itself. "" is the first page

/** which page each thing is seen on: a page itself on its own. `as`: as if that one were a page already */
export function sheets(b: Board, as = ""): Map<string, string> {
  const out = new Map<string, string>();
  const of = (id: string): string => {
    const had = out.get(id);
    if (had !== undefined) return had;
    out.set(id, ""); // (against a circle)
    const t = b.things.get(id)!,
      up = t.parent ?? t.on,
      to = up && (b.things.has(up) ? up : b.aka.get(up)),
      at = t.page !== undefined || id === as ? id : to && b.things.has(to) ? of(to) : "";
    out.set(id, at);
    return at;
  };
  for (const id of b.things.keys()) of(id);
  return out;
}
/** the page where the line of a page stands. null: nowhere, it is only in the list */
export function lineOn(b: Board, t: Thing, at = sheets(b)): string | null {
  const up = t.parent ?? t.on;
  if (up === null && t.parent === null && t.on === null) return null;
  const to = up && (b.things.has(up) ? up : b.aka.get(up));
  return (to && at.get(to)) || "";
}
export interface Leaf {
  /** the thing in its middle; "" for the first page */ id: string;
  name: string;
  /** the page its line stands on */ in: string | null;
  /** what stands in its middle, if anything does */ middle?: string;
  /** all that is on it, its own middle too */ ids: string[];
}
/** the pages of a board, the first one first, the others in the order they came */
export function leaves(b: Board): Leaf[] {
  const at = sheets(b),
    ids = new Map<string, string[]>([["", []]]);
  for (const t of b.things.values()) if (t.page !== undefined) ids.set(t.id, []);
  for (const [id, leaf] of at) ids.get(leaf)!.push(id);
  // (the first is called after what stands in its middle, as the others are: the first that came of those that hold most)
  const kids = childrenOf(b),
    count = (t: Thing): number => 1 + (t.page !== undefined ? 0 : kids(t.id).reduce((n, k) => n + count(k), 0)),
    loose = ids
      .get("")!
      .map((i) => b.things.get(i)!)
      .filter((t) => !t.parent && !t.pin)
      .map((t) => ({ t, n: count(t) })),
    most = Math.max(0, ...loose.map((x) => x.n)),
    middle = loose.find((x) => x.n * 2 >= most)?.t;
  return [...ids]
    .map(([id, l]) => ({
      id,
      name: id ? plainly(b, glance(b.things.get(id)!).head) : middle ? plainly(b, glance(middle).head) : "First page",
      in: id ? lineOn(b, b.things.get(id)!, at) : null,
      middle: id || middle?.id,
      ids: l,
      n: id ? b.things.get(id)!.page! : -1,
    }))
    .sort((x, y) => x.n - y.n)
    .map(({ n, ...l }) => l);
}
/** What one page shows, as a board of its own: what is on it, and one line for each page that hangs there. */
export function view(b: Board, leaf: string): Board {
  if (!leaf && ![...b.things.values()].some((t) => t.page !== undefined)) return b;
  const at = sheets(b, leaf),
    many = new Map<string, number>(),
    things = new Map<string, Thing>(),
    // (looked back at from before it was one: what was put somewhere by hand was put on another map)
    then = !!leaf && b.things.get(leaf)?.page === undefined;
  for (const l of at.values()) many.set(l, (many.get(l) ?? 0) + 1);
  for (const t of b.things.values())
    if (t.id === leaf) things.set(t.id, { ...t, parent: null, pin: undefined });
    else if (t.page !== undefined) {
      if (lineOn(b, t, at) === leaf)
        things.set(t.id, { ...t, body: undefined, holds: many.get(t.id)! - 1, ...(then && { pin: undefined }) });
    } else if (at.get(t.id) === leaf) things.set(t.id, then && t.pin ? { ...t, pin: undefined } : t);
  // (a tie that leads off this page says where to)
  const off = b.links.filter((l) => things.has(l.from) !== things.has(l.to));
  if (off.length) {
    const name = new Map(leaves(b).map((l) => [l.id, l.name]));
    for (const l of off) {
      const [here, there] = things.has(l.from) ? [l.from, l.to] : [l.to, l.from],
        t = things.get(here)!;
      if (t.holds !== undefined || b.things.get(there)!.state === "dropped") continue;
      things.set(here, { ...t, away: [...(t.away ?? []), { id: there, name: name.get(at.get(there)!) ?? "", word: l.word }] });
    }
  }
  return { ...b, things, links: b.links.filter((l) => things.has(l.from) && things.has(l.to)) };
}
/** a thing and what is above it on the same page, nearest first. `leaf`: the page it is looked at on, for a page's own line */
export function trunk(b: Board, id: string, leaf?: string): string[] {
  const p = path(b, id),
    i = p.findIndex((x, n) => x === leaf || (b.things.get(x)!.page !== undefined && (n > 0 || leaf === undefined)));
  return i < 0 ? p : p.slice(0, i + 1);
}

/** the question a thing belongs to (itself, for a question) */
export const questionOf = (b: Board, id: string) => path(b, id).find((i) => b.things.get(i)!.kind === "ask") ?? id;

export type Sure = "said" | "backed" | "settled" | "dropped" | "shaken";
/**
 * How firm each thing is. Said: only words. Backed: something outside the board holds it up. Settled and dropped: decided.
 * Shaken: it was concluded or settled on something that has since been dropped, or that is shaken itself.
 */
export function firmness(b: Board): Map<string, { sure: Sure; because?: string }> {
  const kids = childrenOf(b),
    out = new Map<string, { sure: Sure; because?: string }>(),
    busy = new Set<string>();
  const of = (id: string): { sure: Sure; because?: string } => {
    const had = out.get(id);
    if (had) return had;
    const t = b.things.get(id)!;
    if (busy.has(id)) return { sure: "said" };
    busy.add(id);
    let r: { sure: Sure; because?: string };
    if (t.state === "dropped") r = { sure: "dropped" };
    else {
      const bad = t.rests.find((i) => b.things.has(i) && ["dropped", "shaken"].includes(of(i).sure));
      if (bad) r = { sure: "shaken", because: bad };
      else if (t.state === "settled") r = { sure: "settled" };
      // a question is closed by its settled answer, opens again by itself when that answer is shaken, and stays open if someone reopened it since
      else if (t.kind === "ask")
        r = {
          sure: kids(id).some(
            (k) => (k.kind === "idea" || k.kind === "so") && of(k.id).sure === "settled" && (k.stateAt ?? 0) >= (t.stateAt ?? 0),
          )
            ? "settled"
            : "said",
        };
      else if (t.src.some((s) => !unread(s)) || t.rests.some((i) => b.things.has(i) && of(i).sure !== "said")) r = { sure: "backed" };
      else if (kids(id).some((k) => (k.kind === "for" || k.kind === "fact") && ["backed", "settled"].includes(of(k.id).sure)))
        r = { sure: "backed" };
      else r = { sure: "said" };
    }
    busy.delete(id);
    out.set(id, r);
    return r;
  };
  for (const id of b.things.keys()) of(id);
  return out;
}

/** when an agent last changed a thing, or spoke of it */
const heard = (t: Thing, people: string[]) => Math.max(-1, ...Object.entries(t.hand).map(([by, n]) => (people.includes(by) ? -1 : n)));
/** what people said about a thing that no agent has taken up yet */
export const unheard = (t: Thing, people: string[]): Said[] => {
  const n = heard(t, people);
  return t.talk.filter((s) => !s.it && !s.of && people.includes(s.by) && s.n > n);
};
/** what was said, or stood on the map once, by its own name */
export const saidOf = (b: Board, id: string): { t: Thing; said: Said } | null => {
  const t = b.things.get(b.aka.get(id) ?? ""),
    said = t?.talk.find((s) => s.id === id);
  return t && said ? { t, said } : null;
};
/** something a person put down that no agent has taken up yet: a thing of its own, or what they said about one */
export interface Spark {
  id: string;
  t: Thing;
  said?: Said;
}
export function sparks(b: Board, people: string[]): Spark[] {
  const kids = childrenOf(b),
    last = (id: string): number => Math.max(-1, ...kids(id).map((k) => Math.max(people.includes(k.by) ? -1 : k.born, last(k.id))));
  return [...b.things.values()].flatMap((t) => [
    ...(people.includes(t.by) &&
    !t.state &&
    t.on !== null && // (a page they began is a place to put things, and asks for nothing; nor do names they put down)
    t.body?.t !== "names" &&
    heard(t, people) < t.born &&
    last(t.id) < t.born &&
    !kids(t.id).some((k) => people.includes(k.by) && !k.state)
      ? [{ id: t.id, t }]
      : []),
    ...unheard(t, people).map((said) => ({ id: said.id, t, said })),
  ]);
}
/** the things where a person waits for an agent */
export const waiting = (b: Board, people: string[]): Thing[] => [...new Set(sparks(b, people).map((s) => s.t))];

/** they have said something at it since it was put to them, and nobody has taken that up yet. Once an agent has, and left it open, it wasn't the answer */
function spoke(t: Thing): boolean {
  const last = Math.max(-1, ...t.talk.filter((s) => s.by === t.to && !s.it).map((s) => s.n));
  return last > (t.putAt ?? t.born) && !Object.entries(t.hand).some(([by, n]) => by !== t.to && n > last);
}
/** what is put to a person and still waits for them: nothing under it is theirs, and nobody has closed it */
export function asked(b: Board, sure = firmness(b)): Thing[] {
  const kids = childrenOf(b),
    said = (id: string, by: string): boolean => kids(id).some((k) => k.by === by || said(k.id, by));
  return [...b.things.values()].filter(
    (t) =>
      t.to &&
      !t.state &&
      !t.guesses?.[t.to] &&
      sure.get(t.id)!.sure !== "settled" &&
      !spoke(t) &&
      !trunk(b, t.id).some((i) => b.things.get(i)!.state === "dropped") &&
      !said(t.id, t.to),
  );
}
/** what is over: decided against, or an option of a question that has its answer. The answer itself still stands */
export function past(b: Board, sure = firmness(b), leaf?: string): Set<string> {
  const out = new Set<string>();
  for (const t of b.things.values())
    if (
      trunk(b, t.id, leaf).some((i, n) => {
        const x = b.things.get(i)!,
          s = sure.get(i)!.sure;
        return s === "dropped" || (n > 0 && x.kind === "ask" && s === "settled");
      }) &&
      !(sure.get(t.id)!.sure === "settled" && t.kind !== "ask")
    )
      out.add(t.id);
  return out;
}

/** where the board is thin, what matters most first: a picture shows it, a list has to say it. `up` is how high a thing stands */
export function thin(b: Board, up: (id: string) => number = () => 0): string[] {
  const kids = childrenOf(b),
    sure = firmness(b),
    out: { up: number; say: string }[] = [],
    old = past(b, sure),
    live = (t: Thing) => t.state !== "dropped",
    held = (t: Thing) => sure.get(t.id)!.sure !== "said";
  const bare: Thing[] = [],
    unopened: Thing[] = [],
    add = (t: Thing, what: string) => out.push({ up: up(t.id), say: `[${t.id}] ${what}` });
  for (const t of b.things.values()) {
    if (old.has(t.id)) continue;
    const all = kids(t.id),
      k = all.filter(live);
    if (t.kind === "ask" && !t.to && !held(t)) {
      if (!all.length) add(t, "is asked, with nothing under it");
      else if (!k.length) add(t, "is open, and all that was under it is dropped");
      else if (all.length === 1 && k[0].kind === "idea") add(t, "has one idea and no rival");
    }
    if (t.src.length && t.src.every(unread) && !t.state) unopened.push(t);
    else if (t.kind === "fact" && !held(t)) bare.push(t);
    if (t.kind === "so" && !held(t) && !k.length) add(t, "concludes, with nothing named that holds it up");
    if (t.state === "settled" && t.kind === "idea" && !k.some(held) && !t.src.length && !t.why && !t.rests.length)
      add(t, "is settled without a reason");
  }
  const l = out.sort((x, y) => y.up - x.up).map((x) => x.say);
  const names = (l: Thing[]) =>
    l
      .sort((x, y) => up(y.id) - up(x.id))
      .slice(0, 8)
      .map((t) => `[${t.id}]`)
      .join(" ") + (l.length > 8 ? " …" : "");
  if (unopened.length)
    l.push(
      `sources named from memory, opened by nobody yet: ${names(unopened)} (read them; then "edit name: | the source" makes them count)`,
    );
  if (bare.length) l.push(`${bare.length === 1 ? "a fact" : `${bare.length} facts`} with no source: ${names(bare)}`);
  return l;
}

/** width of a text in half-widths: 中 counts two */
export const wide = (s: string) => {
  let n = 0;
  for (const c of s) n += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/.test(c) ? 2 : 1;
  return n;
};
export const words = (s: string) => (s.match(/[\u3400-\u9fff]|[^\s\u3400-\u9fff]+/g) || []).length;
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
export function ago(at: number, now = Date.now()) {
  const s = Math.max(0, (now - at) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return plural(Math.floor(s / 86400), "day") + " ago";
}

/** What a thing says at a glance, and whether there is more. Words nobody shortened are cut at their first good place. */
export const GLANCE = 56;
export function glance(t: Pick<Thing, "text" | "more">): { head: string; cut: boolean } {
  const s = t.text.split("\n")[0];
  if (wide(s) <= GLANCE) return { head: s, cut: s !== t.text };
  let n = 0,
    i = 0;
  for (const c of s) {
    n += wide(c);
    if (n > GLANCE) break;
    i += c.length;
  }
  const part = s.slice(0, i),
    stop = Math.max(...[". ", "; ", ": ", ", ", " (", "。", "；", "：", "，", "？", "？ "].map((x) => part.lastIndexOf(x)));
  const at = stop > i * 0.4 ? stop : Math.max(part.lastIndexOf(" "), wide(part) > part.length * 1.4 ? i - 1 : 0) || i;
  return { head: s.slice(0, at).replace(/[\s,;:，；：(]+$/, "") + "…", cut: true };
}

/** changes when what a page or picture shows changes, and only then */
const stamps = new WeakMap<Body, string>();
export function stamp(y: Body): string {
  let v = stamps.get(y);
  if (!v) {
    let h = 5381;
    const s = JSON.stringify(y);
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    stamps.set(y, (v = h.toString(36)));
  }
  return v;
}
