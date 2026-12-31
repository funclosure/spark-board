// What a person does on the page, turned into entries of the log, and how an entry is taken back. Nothing here knows where a board is kept:
// the server on this Mac and the page that lives in a Claude Artifact both use it.
import {
  handle,
  KINDS,
  known,
  leaves,
  linesIn,
  replay,
  type Board,
  type Body,
  type Entry,
  type Lines,
  type Op,
  type State,
  type Who,
} from "./core.ts";
import { nameLine, SHUT } from "./lang.ts";

/** why something can't be done, in words for the person who asked */
export class No extends Error {
  constructor(
    why: string,
    public status = 400,
  ) {
    super(why);
  }
}
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null),
  span = (v: any): v is Lines => Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n > 0) && v[0] <= v[1],
  spot = (v: any) =>
    v && [v.x, v.y].every((n: unknown) => typeof n === "number" && Math.abs(n) < 1e6) ? { x: Math.round(v.x), y: Math.round(v.y) } : null;
/** a thing by its name, also when it was merged into another while they were writing */
export const one = (board: Board, v: unknown) => {
  const i = str(v, 80);
  return !i ? null : board.things.has(i) ? i : (board.aka.get(i) ?? null);
};

export const MOVES = ["spark", "state", "lift", "link", "move", "unfold", "page", "guess", "name"] as const;
export type Move = (typeof MOVES)[number];
/** One thing a person did, as changes to the log, and what the page hears back. Throws `No` when it can't be. */
export function move(
  board: Board,
  what: Move,
  b: any,
  picture: (file: unknown) => Extract<Body, { t: "image" }> | null,
): { ops: Op[]; back: { id?: string; said?: string; ok?: true } } {
  if (what === "spark") {
    const pic = b?.picture ? picture(b.picture) : null,
      // (`ink`: they drew it by hand, this wide)
      ink = typeof b?.ink === "number" && b.ink > 0 && b.ink < 1e4 ? Math.round(b.ink) : 0,
      body = pic && ink ? { ...pic, at: ink, ink: true as const } : pic,
      text =
        known(board, str(b?.text, 8000) ?? "") ||
        (body && !(typeof b?.text === "string" && b.text.trim()) ? (ink ? "A sketch" : "A picture") : null),
      on = b?.on ? one(board, b.on) : null,
      pin = spot(b?.at),
      leaf = b?.leaf ? one(board, b.leaf) : null;
    if (!text)
      throw new No(
        typeof b?.text === "string" && b.text.trim()
          ? `That's too long: ${b.text.length.toLocaleString("en")} letters, and a thought can hold 8,000.`
          : "a spark needs words",
      );
    if (b?.picture && !body) throw new No("the picture didn't get through");
    if (b?.on && !on) throw new No("that is no longer on the board", 409);
    // (one thought, whatever they typed: a person's words are never read as commands)
    const id = "spark-" + Math.random().toString(36).slice(2, 6);
    // (what they say about a thing goes behind it, and the map changes by what comes of it; only a thought of its own is a new thing)
    if (on) {
      const at = b?.lines && span(b.lines) && linesIn(board.things.get(on)!, b.lines);
      return {
        ops: [{ op: "say", id: on, name: id, text, ...(body && { body }), ...(at && { lines: at.lines }) }],
        back: { id: on, said: id },
      };
    }
    return {
      ops: [
        {
          op: "add",
          id,
          kind: /[?？]$/.test(text) ? "ask" : "idea",
          text,
          parent: null,
          ...(body && { body }),
          ...(pin && { pin }),
          ...(leaf && { on: leaf }),
        },
      ],
      back: { id },
    };
  }
  const ok = (...ops: Op[]) => ({ ops, back: { ok: true as const } });
  if (what === "link") {
    const from = one(board, b?.from),
      to = one(board, b?.to);
    if (!from || !to || from === to) throw new No("which two things?");
    return ok({ op: "link", from, to, word: str(b?.word, 80) ?? "" });
  }
  if (what === "page" && b?.text !== undefined) {
    // (a new one, called as they say; its name is made of the first words, for whoever writes to it)
    const text = str(b.text, 200),
      base = (text?.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 3).join("-").slice(0, 28) || "page";
    if (!text) throw new No("a page needs a name");
    let id = base;
    for (let k = 2; board.things.has(id) || board.aka.has(id); k++) id = `${base}-${k}`;
    return { ops: [{ op: "add", id, kind: "idea", text, parent: null, page: true, on: null }], back: { id } };
  }
  const id = one(board, b?.id);
  if (what === "name") {
    // (on the list they have open, or the one written to last; the first name on a board begins one)
    const lists = [...board.things.values()].filter((t) => t.body?.t === "names" && t.state !== "dropped"),
      list = id ? lists.find((t) => t.id === id) : lists.sort((x, y) => x.n - y.n).at(-1);
    if (typeof b?.drop === "string") {
      if (list?.body?.t !== "names" || !list.body.of.some((w) => w.id === b.drop)) throw new No("that name is no longer on the list", 409);
      return ok({ op: "names", id: list.id, drop: [b.drop] });
    }
    const n = str(b?.add, 300) && nameLine(b.add.trim().replace(/\s*\n\s*/g, " "), SHUT);
    if (!n) throw new No("which name?");
    const same = (w: Who) => [w.name, ...(w.aka ?? [])].some((x) => x.toLowerCase() === n.who.name.toLowerCase());
    if ([...board.whos.values()].some(same)) throw new No(`“${n.who.name}” is on the list already`, 409);
    const who: Who = { ...n.who, id: handle(n.id ?? n.who.name, (x) => board.whos.has(x)) };
    if (list) return ok({ op: "names", id: list.id, add: [who] });
    let as = "names";
    for (let k = 2; board.things.has(as) || board.aka.has(as); k++) as = `names-${k}`;
    const leaf = b?.leaf ? one(board, b.leaf) : null;
    return ok({ op: "add", id: as, kind: "idea", text: "Names", parent: null, body: { t: "names", of: [who] }, ...(leaf && { on: leaf }) });
  }
  if (what === "page") {
    if (!id || typeof b?.page !== "boolean") throw new No("which one?");
    // (the first page without its middle would be nothing but a line)
    if (b.page && leaves(board)[0].middle === id)
      throw new No("That is the middle of the first page. Begin a new page for what else there is");
    return ok({ op: "set", id, page: b.page });
  }
  if (what === "state") {
    if (!id || !["", "settled", "dropped"].includes(b?.state)) throw new No("which thing, and what about it?");
    return ok({ op: "set", id, state: b.state as State, why: str(b?.why, 500) ?? "" });
  }
  if (what === "guess") {
    const y = id ? board.things.get(id)!.body : undefined;
    if (y?.t !== "guess" || !Number.isInteger(b?.n) || !y.choices[b.n]) throw new No("there is nothing to guess here any more", 409);
    return ok({ op: "guess", id: id!, n: b.n });
  }
  if (what === "lift") {
    if (!id || ![1, -1].includes(b?.by)) throw new No("which thing, up or down?");
    return ok({ op: "set", id, lift: board.things.get(id)!.lift + b.by });
  }
  if (what === "move") {
    const pin = spot(b?.at);
    if (!id || !pin) throw new No("what, and where to?");
    return ok({ op: "set", id, pin });
  }
  const it = str(b?.name, 80);
  if (!id) throw new No("which thing?");
  return ok({ op: "unfold", id, ...(it && { name: it }) });
}

/** Take back one entry: yours, the latest that still stands, unless you name one, or all of one session. Refused when later work stands on it. */
export function takeBack(
  log: Entry[],
  who: { by: string; s?: string },
  id?: string | { s: string },
): { /** what was taken back */ entry: Entry; /** what does it */ undo: Entry; board: Board } {
  const now = replay(log),
    real = (e: Entry) => !e.ops.every((o) => o.op === "undo"),
    all = typeof id === "object" ? log.filter((x) => x.s === id.s && real(x) && !now.undone.has(x.id)) : [],
    e =
      typeof id === "object"
        ? all.at(-1)
        : id
          ? log.find((x) => x.id === id)
          : log.filter((x) => x.by === who.by && (!who.s || !x.s || x.s === who.s) && real(x) && !now.undone.has(x.id)).at(-1);
  if (!e)
    throw new Error(typeof id === "object" ? "that has been taken back already" : id ? `no entry ${id}` : `nothing of ${who.by}'s to undo`);
  const u: Entry = {
      id: newId(),
      at: Date.now(),
      by: who.by,
      ...(who.s && { s: who.s }),
      ops: (all.length ? all : [e]).map((x) => ({ op: "undo", entry: x.id })),
    },
    board = replay([...log, u]);
  const hurt = board.lost.filter((l) => !now.lost.some((m) => m.entry === l.entry && JSON.stringify(m.op) === JSON.stringify(l.op)));
  // (a conclusion that rested on it would be left standing on nothing, without a word)
  const bare = [...board.things.values()]
      .filter((t) => t.rests.some((r) => now.things.has(r) && !board.things.has(r)))
      .map((t) => `[${t.id}]`),
    on = [...new Set([...hurt.map((l) => ("id" in l.op ? `[${l.op.id}]` : "a link")), ...bare])];
  if (on.length)
    throw new Error(`later work stands on that: ${on.slice(0, 6).join(" ")}${on.length > 6 ? " …" : ""}. Drop or edit it instead`);
  return { entry: e, undo: u, board };
}

// ---- an entry from somewhere others can write too: only one that is made as ours are gets on the map, for the page draws what it holds
const text = (v: unknown) => typeof v === "string",
  num = (v: unknown) => typeof v === "number" && Number.isFinite(v),
  list = (v: unknown, of: (x: any) => boolean) => Array.isArray(v) && v.every(of),
  may = (v: unknown, f: (x: any) => boolean) => v === undefined || f(v),
  pin = (v: any) => !!v && num(v.x) && num(v.y),
  source = (s: any) =>
    s?.t === "url"
      ? text(s.url) && /^https?:\/\//.test(s.url)
      : s?.t === "said"
        ? text(s.text)
        : s?.t === "file" && text(s.path) && text(s.mark) && may(s.line, num),
  who = (w: any) =>
    text(w?.id) &&
    /^[\p{L}\p{N}_-]+$/u.test(w.id) &&
    text(w.name) &&
    may(w.more, text) &&
    may(w.aka, (v) => list(v, text)) &&
    may(w.pic, text) &&
    may(w.url, (v) => text(v) && /^https?:\/\//.test(v)),
  body = (y: any) =>
    y?.t === "table"
      ? list(y.rows, (r) => list(r, text)) && y.rows.length > 0
      : y?.t === "bars"
        ? list(y.rows, (r) => text(r?.label) && num(r.n) && text(r.unit))
        : y?.t === "html"
          ? text(y.html) && may(y.w, num) && may(y.h, num)
          : y?.t === "svg"
            ? text(y.svg) && num(y.w) && num(y.h) && y.w > 0 && y.h > 0
            : y?.t === "code"
              ? text(y.text) && text(y.lang)
              : y?.t === "guess"
                ? list(y.choices, (c) => text(c?.text) && may(c.why, text)) && Number.isInteger(y.right) && !!y.choices[y.right]
                : y?.t === "names"
                  ? list(y.of, who)
                  : y?.t === "image" && text(y.file) && num(y.w) && num(y.h) && may(y.at, num) && may(y.ink, (v) => v === true),
  words = (o: any) =>
    may(o.more, text) &&
    may(o.body, body) &&
    may(o.rests, (v) => list(v, text)) &&
    may(o.src, (v) => list(v, source)) &&
    may(o.lines, span) &&
    may(o.lift, num) &&
    may(o.to, text) &&
    may(o.why, text) &&
    may(o.page, (v) => typeof v === "boolean") &&
    may(o.on, (v) => v === null || text(v)),
  kind = (v: any) => (KINDS as readonly string[]).includes(v),
  SOUND: Record<Op["op"], (o: any) => boolean> = {
    add: (o) => text(o.id) && kind(o.kind) && text(o.text) && (o.parent === null || text(o.parent)) && may(o.pin, pin) && words(o),
    set: (o) =>
      text(o.id) &&
      may(o.text, text) &&
      may(o.kind, kind) &&
      may(o.parent, (v) => v === null || text(v)) &&
      may(o.pin, (v) => v === null || pin(v)) &&
      may(o.state, (v) => ["", "settled", "dropped"].includes(v)) &&
      words(o),
    link: (o) => text(o.from) && text(o.to) && text(o.word),
    unlink: (o) => text(o.from) && text(o.to),
    merge: (o) => text(o.id) && text(o.into) && may(o.why, text),
    guess: (o) => text(o.id) && Number.isInteger(o.n),
    names: (o) => text(o.id) && may(o.add, (v) => list(v, who)) && may(o.drop, (v) => list(v, text)),
    say: (o) => text(o.id) && text(o.name) && text(o.text) && words(o),
    fold: (o) => text(o.id) && text(o.into),
    unfold: (o) => text(o.id) && may(o.name, text),
    anew: (o) => may(o.on, text),
    undo: (o) => text(o.entry),
  };
export const sound = (e: any): e is Entry =>
  !!e &&
  text(e.id) &&
  num(e.at) &&
  text(e.by) &&
  may(e.s, text) &&
  list(e.ops, (o) => !!o && Object.hasOwn(SOUND, o.op) && SOUND[o.op as Op["op"]](o));
