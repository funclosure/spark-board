// The board in words, highest ground first, in as many as you can spare.
import {
  ago,
  asked,
  atLines,
  childrenOf,
  firmness,
  leaves,
  linesIn,
  linesOf,
  path,
  plural,
  sheets,
  sparks,
  thin,
  trunk,
  words,
  type Board,
  type Entry,
  type Said,
  type Source,
  type Spark,
  type Thing,
  whoIn,
} from "./core.ts";
import { bodyLines, lineOf, meant, srcText } from "./lang.ts";
import { ground, ties } from "./salience.ts";

const tieLine = (l: { a: string; z: string; word: string; way: boolean }) =>
  `link ${l.a} ${l.way ? "->" : "--"} ${l.z}${l.word ? ": " + l.word : ""}`;

/** The things as an indented list, in the language you write them in. With `max` words: what stands out first, whole branches of detail last. */
export function outline(
  b: Board,
  o: {
    max?: number;
    at?: string;
    bodies?: boolean;
    home?: string;
    only?: Set<string>;
    people?: string[];
    far?: boolean;
    /** a page's code too */ code?: boolean;
  } = {},
): { text: string; hidden: number } {
  const kids = childrenOf(b),
    sure = firmness(b),
    max = o.max ?? Infinity,
    cache = new Map<string, string>(),
    land = ground(b, o.people ?? []);
  const at = sheets(b),
    pages = leaves(b);
  // (a page has a part of its own further down; where it hangs, only its line stands)
  const line = (t: Thing, door = false) => {
    let s = cache.get(t.id + (door ? " door" : ""));
    if (s === undefined) {
      const f = sure.get(t.id)!,
        n = door ? pages.find((l) => l.id === t.id)!.ids.length - 1 : 0;
      s = lineOf(t, {
        home: o.home,
        sure: f.sure,
        because: f.because,
        far: o.far,
        brief: max !== Infinity,
        ...(door && { leaf: plural(n, "thing") }),
      });
      cache.set(t.id + (door ? " door" : ""), s);
    }
    return s;
  };
  const under = (id: string | null): Thing[] => kids(id).flatMap((t) => [t, ...under(t.id)]);
  const all = o.at ? [b.things.get(o.at)!, ...under(o.at)] : under(null),
    top = o.at ? b.things.get(o.at)!.parent : null;
  const up = (id: string) => {
    const p = trunk(b, id),
      i = top ? p.indexOf(top) : -1;
    return i < 0 ? p : p.slice(0, i);
  };
  let keep = new Set(all.map((t) => t.id));
  if (o.only) keep = new Set([...o.only].filter((i) => b.things.has(i)).flatMap(up));
  else if (max !== Infinity) {
    keep = new Set();
    let left = max;
    const worth = (t: Thing) =>
      land.get(t.id)!.up +
      (sure.get(t.id)!.sure === "shaken" ? 1.5 : 0) +
      (t.kind === "so" ? 0.6 : t.kind === "do" ? (t.state ? -0.8 : 0.5) : 0) +
      (t.state === "settled" && t.kind !== "do" ? 0.4 : 0);
    for (const t of [...all].sort((x, y) => worth(y) - worth(x) || x.born - y.born)) {
      const need = up(t.id).filter((i) => !keep.has(i)),
        cost = need.reduce((n, i) => n + words(line(b.things.get(i)!)), 0);
      if (cost <= left) {
        left -= cost;
        for (const i of need) keep.add(i);
      }
    }
  }
  const out: string[] = [];
  let hidden = 0;
  const rest = (l: Thing[]) => {
    const n = [...l]
      .sort((x, y) => land.get(y.id)!.up - land.get(x.id)!.up)
      .slice(0, 5)
      .map((t) => `[${t.id}]`)
      .join(" ");
    return `… ${l.length} more: ${n}${l.length > 5 ? " …" : ""}`;
  };
  const show = (t: Thing, d: number) => {
    const pad = "  ".repeat(d);
    if (d && t.page !== undefined) return void out.push(pad + line(t, true));
    out.push(pad + line(t));
    if (o.bodies && t.body) out.push(...bodyLines(t.body, o.code, o.code || o.at === t.id).map((l) => pad + "  " + l));
    const left: Thing[] = [];
    // (a page is told of wherever its line stands, also when there are no words to spare for what is on it)
    for (const k of kids(t.id))
      keep.has(k.id) || (k.page !== undefined && !o.only)
        ? show(k, d + 1)
        : left.push(k, ...under(k.id).filter((x) => at.get(x.id) === at.get(k.id)));
    if (left.length && !o.only) {
      out.push(pad + "  " + rest(left));
      hidden += left.length;
    }
  };
  const high = (l: Thing[]) => (max === Infinity ? l : [...l].sort((x, y) => land.get(y.id)!.up - land.get(x.id)!.up)),
    inside = new Set(all.map((t) => t.id)),
    loose = kids(null).filter((t) => t.page === undefined);
  // (the first page, or the branch that was asked for; then every page there is, or that hangs in that branch, each with what stands loose on it)
  for (const { id } of o.at ? [{ id: "" }, ...pages.filter((l) => l.id !== o.at && inside.has(l.id))] : pages) {
    const roots =
        o.at && !id
          ? [b.things.get(o.at)!, ...(b.things.get(o.at)!.page === undefined ? [] : loose.filter((t) => at.get(t.id) === o.at))]
          : [...(id ? [b.things.get(id)!] : []), ...high(loose.filter((t) => at.get(t.id) === id))],
      left: Thing[] = [];
    if (id) {
      if (![...keep].some((i) => at.get(i) === id)) {
        // (nothing of it fits: it is named all the same)
        if (o.only) continue;
        out.push("", `PAGE ${line(b.things.get(id)!, true)}`);
        hidden += pages.find((l) => l.id === id)!.ids.length;
        continue;
      }
      out.push("", "PAGE");
    }
    for (const t of roots) keep.has(t.id) || t.id === id ? show(t, 0) : left.push(t, ...under(t.id).filter((x) => at.get(x.id) === id));
    if (left.length && !o.only) {
      out.push(rest(left));
      hidden += left.length;
    }
  }
  const said = ties(b).filter(
    (l) =>
      !l.rests &&
      keep.has(l.a) &&
      keep.has(l.z) &&
      b.links.some((x) => (x.from === l.a && x.to === l.z) || (x.from === l.z && x.to === l.a)),
  );
  out.push(...said.map(tieLine));
  return { text: out.join("\n"), hidden };
}

/** One thing and all that bears on it: where it grew from, what grew from it, what it's tied to, how it changed. */
export function closeUp(
  b: Board,
  id: string,
  home?: string,
  people: string[] = [],
  quote: (s: Source) => string = () => "",
  code = false,
): string {
  const t = b.things.get(id)!,
    sure = firmness(b),
    out: string[] = [],
    g = ground(b, people).get(id)!;
  const above = path(b, id).slice(1).reverse(),
    leaf = sheets(b).get(id)!;
  if (leaf && leaf !== id) out.push(`on the page [${leaf}] ${b.things.get(leaf)!.text}`);
  if (above.length) out.push("in " + above.map((i) => `[${i}] ${b.things.get(i)!.text}`).join(" › "));
  const at = linesOf(b, t);
  if (at) out.push(`points at ${atLines(at.lines)} of it: ${at.text}`);
  out.push(outline(b, { at: id, bodies: true, home, people, code }).text);
  if (t.body?.t === "html" && !code)
    out.push(
      `a page, ${t.body.w ?? 340}x${t.body.h ?? 260}, ${(t.body.html.length / 1000).toFixed(1)} kB of code (left out here; ask for it with --page)`,
    );
  if (t.body?.t === "svg" && !code) out.push(`a drawing, ${t.body.w}x${t.body.h} (its code is left out here; ask for it with --page)`);
  if (t.src.length)
    out.push(
      "held up by:",
      ...t.src.map((s) => {
        const q = quote(s);
        return `  ${srcText(s, home)}${q ? `\n    "${q}"` : ""}`;
      }),
    );
  const holds = [...b.things.values()].filter((x) => x.rests.includes(id));
  if (holds.length) out.push("holds up: " + holds.map((x) => `[${x.id}] ${x.text}`).join("; "));
  if (t.rests.length)
    out.push(
      "rests on: " +
        t.rests
          .map((r) => {
            const x = b.things.get(r);
            return x ? `[${r}] ${x.text} (${sure.get(r)!.sure})` : `[${r}]`;
          })
          .join("; "),
    );
  const near = ties(b).filter((l) => !l.rests && (l.a === id || l.z === id));
  if (near.length)
    out.push(
      "tied to: " +
        near
          .map((l) => {
            const o = l.a === id ? l.z : l.a;
            return `[${o}] ${b.things.get(o)!.text}${l.word ? ` (${l.word})` : ""}`;
          })
          .join("; "),
    );
  out.push(...thread(t));
  out.push(
    `${t.by}, ${ago(t.at)}; ${["low ground", "a rise", "a hill", "high ground", "a peak"][g.tier]}${g.why.length ? ` (${g.why.join(", ")})` : ""}` +
      (t.was.length
        ? `. Before: ${t.was.map((w) => `"${w.text}"${w.from ? ` (from [${w.from}], merged into this)` : ""}`).join(", then ")}`
        : ""),
  );
  return out.join("\n");
}

/** how a thing came to what it is: what was said, and what stood on the map before, oldest first */
export function thread(t: Thing, o: { last?: number; people?: string[] } = {}): string[] {
  const l = t.talk.slice(-(o.last ?? 12)),
    line = (s: Said) =>
      `  ${s.by}${s.it ? " put" : ""}${s.lines && !s.it ? `, about ${atLines(s.lines)}` : ""}: ${s.text}${s.more ? " // " + s.more : ""}${s.body ? ` {${s.body.t === "image" ? (s.body.ink ? "drawn by hand" : "picture") : s.body.t === "html" ? "page" : s.body.t === "svg" ? "drawing" : s.body.t}}` : ""}   [${s.id}]`;
  return l.length
    ? [`behind it, oldest first${l.length < t.talk.length ? ` (the last ${l.length} of ${t.talk.length})` : ""}:`, ...l.map(line)]
    : [];
}

/** What others changed since entry `n`: the things, and each told once. */
export function news(b: Board, log: Entry[], n: number, mine: (e: Entry) => boolean): { ids: Set<string>; by: string[] } {
  const ids = new Set<string>(),
    by = new Set<string>();
  for (const e of log.slice(n)) {
    if (mine(e) || b.undone.has(e.id)) continue;
    for (const op of e.ops) {
      if (op.op === "set" && op.pin !== undefined && Object.keys(op).length === 3) continue;
      const i = op.op === "merge" || op.op === "fold" ? [op.into] : "id" in op ? [op.id] : op.op === "link" ? [op.from, op.to] : [];
      for (const x of i)
        if (b.things.has(x)) {
          ids.add(x);
          by.add(e.by);
        }
    }
  }
  return { ids, by: [...by] };
}

/** Where things stand: enough to carry on from, for someone who has nothing else. */
export function standing(
  name: string,
  b: Board,
  log: Entry[],
  o: {
    people: string[];
    since: { n: number; at: number } | null;
    mine: (e: Entry) => boolean;
    home?: string;
    stale?: { id: string; what: string }[];
  },
): string {
  const kids = childrenOf(b),
    sure = firmness(b),
    land = ground(b, o.people),
    all = [...b.things.values()],
    out: string[] = [],
    gone = (t: Thing) => trunk(b, t.id).some((i) => b.things.get(i)!.state === "dropped"),
    told = new Set<string>();
  const say = (t: Thing) => {
      const f = sure.get(t.id)!;
      told.add(t.id);
      return lineOf(t, { home: o.home, sure: f.sure, because: f.because });
    },
    sorted = (l: Thing[]) => [...l].sort((x, y) => land.get(y.id)!.up - land.get(x.id)!.up);
  const sofar = (t: Thing) =>
    kids(t.id)
      .filter((x) => x.kind === "so" && !gone(x) && !told.has(x.id))
      .slice(0, 2)
      .map((x) => "    " + say(x)); // (a question comes with what is concluded so far)
  const isOpen = (t: Thing) => t.kind === "ask" && !gone(t) && sure.get(t.id)!.sure !== "settled",
    open = all.filter(isOpen),
    last = log.at(-1);
  out.push(
    `${name}: ${plural(all.length, "thing")}, ${plural(open.length, "open question")}${last ? `. Last change ${ago(last.at)} by ${last.by}` : ""}`,
  );
  const pages = leaves(b);
  if (pages.length > 1)
    out.push(
      "",
      "PAGES, each a map of its own",
      ...pages.map((l) => {
        const n = open.filter((t) => l.ids.includes(t.id)).length;
        return `  ${l.id ? `[${l.id}] ` : "the first: "}${l.name}, ${plural(l.ids.length, "thing")}${n ? `, ${n} open` : ""}`;
      }),
    );
  const w = sparks(b, o.people);
  if (w.length) out.push("", "WAITING FOR YOU", ...w.map((s) => "  " + spark(b, s)));
  const yours = asked(b, sure);
  if (yours.length)
    out.push(
      "",
      `WAITING FOR ${[...new Set(yours.map((t) => t.to!.toUpperCase()))].join(", ")}`,
      ...yours.flatMap((t) => ["  " + say(t), ...sofar(t)]),
    );
  if (o.since && o.since.n < log.length) {
    const x = news(b, log, o.since.n, o.mine),
      ids = [...x.ids].filter((i) => !w.some((s) => s.t.id === i));
    if (ids.length)
      out.push(
        "",
        `NEW since you last looked, ${ago(o.since.at)} (${x.by.join(", ")})`,
        ...ids.slice(0, 12).map((i) => "  " + say(b.things.get(i)!)),
        ...(ids.length > 12 ? [`  … ${ids.length - 12} more: board read --new`] : []),
      );
  }
  const shaken = all.filter((t) => sure.get(t.id)!.sure === "shaken" && !gone(t));
  if (shaken.length) out.push("", "SHAKEN: what these rest on no longer holds", ...shaken.map((t) => "  " + say(t)));
  if (o.stale?.length)
    out.push(
      "",
      "CHANGED SINCE: look at these sources again",
      ...o.stale.map((s) => `  [${s.id}] ${b.things.get(s.id)!.text} | ${s.what}`),
    );
  // the high ground: each peak with what stands highest around it, so a conclusion never comes without what it's about
  const peaks = sorted(
    all.filter((t) => !gone(t) && (land.get(t.id)!.tier >= 3 || (t.parent === null && land.get(t.id)!.tier >= 2))),
  ).slice(0, 8);
  if (peaks.length)
    out.push(
      "",
      "STANDS OUT, highest first",
      ...peaks.flatMap((t) => {
        const k = sorted(kids(t.id).filter((x) => x.state !== "dropped" && !peaks.includes(x))),
          so = k.filter((x) => x.kind === "so" || x.state === "settled"),
          rest = k.filter((x) => !so.includes(x)),
          n = Math.max(0, 4 - so.length);
        return [
          "  " + say(t),
          ...so.concat(rest.slice(0, n)).map((x) => "    " + say(x)),
          ...(rest.length > n ? [`    … ${rest.length - n} more`] : []),
        ];
      }),
    );
  // (a map that has to be read in parts, and a branch in it that is a subject by itself)
  const full = pages.filter((l) => l.ids.length > 90).sort((x, y) => y.ids.length - x.ids.length)[0],
    size = (t: Thing): number => 1 + (t.page !== undefined ? 0 : kids(t.id).reduce((n, k) => n + size(k), 0)),
    part =
      full &&
      full.ids
        .map((i) => b.things.get(i)!)
        .filter((t) => t.id !== full.middle && t.page === undefined && !gone(t))
        .map((t) => ({ t, n: size(t) }))
        .sort((x, y) => y.n - x.n)[0];
  if (part && part.n > 14)
    out.push(
      "",
      `CROWDED: ${full.ids.length} things on ${full.id ? `the page [${full.id}]` : "the first page"}. [${part.t.id}] holds ${part.n} of them: "page ${part.t.id}" gives it a map of its own and leaves its line there. Ask first, if people look at this board`,
    );
  const weak = thin(b, (id) => land.get(id)!.up);
  if (weak.length)
    out.push("", "THIN", ...weak.slice(0, 6).map((x) => "  " + x), ...(weak.length > 6 ? [`  … ${weak.length - 6} more`] : []));
  const more = sorted(open.filter((t) => !told.has(t.id)));
  if (more.length)
    out.push(
      "",
      "ALSO OPEN",
      ...more.slice(0, 10).flatMap((t) => ["  " + say(t), ...sofar(t)]),
      ...(more.length > 10 ? [`  … ${more.length - 10} more`] : []),
    );
  const dos = sorted(all.filter((t) => t.kind === "do" && !t.state && !gone(t) && !told.has(t.id)));
  if (dos.length) out.push("", "TO DO", ...dos.slice(0, 12).map((t) => "  " + say(t)));
  const done = all.filter((t) => t.kind !== "do" && t.state === "settled" && !gone(t) && !told.has(t.id));
  if (done.length) out.push("", "SETTLED", ...done.map((t) => "  " + say(t)));
  return out.join("\n");
}
/**
 * Something a person put down, and where: what an agent needs to take it up. Their words stand in quotes and after what they are about:
 * "my neighbour, Noor" under a question is its answer, and was once read as the name of someone who had said something.
 */
export const spark = (b: Board, { id, t, said }: Spark) => {
  const who = whoIn(b, `${t.text} ${said?.text ?? ""}`);
  return sparkLine(b, { id, t, said }) + (who.length ? `\n  (${meant(who)})` : "");
};
const sparkLine = (b: Board, { id, t, said }: Spark) =>
  said
    ? `${said.by}, ${t.kind === "ask" ? "asked" : "about"} ${onLines(t, said)}[${t.id}] “${t.text}”, says: “${said.text}”   [${id}]`
    : `${t.by}: “${t.text}”   [${id}]${t.parent ? `, on [${t.parent}] ${b.things.get(t.parent)!.text}` : ", on its own"}${onPage(b, t)}`;
/** they tapped a line of a code before they said it */
const onLines = (t: Thing, said: Said) => {
  const at = said.lines && linesIn(t, said.lines);
  return at ? `${atLines(at.lines)} (${at.text.length > 90 ? at.text.slice(0, 90) + "…" : at.text}) of ` : "";
};
const onPage = (b: Board, t: Thing) => {
  const leaf = sheets(b).get(t.id)!;
  return leaf && leaf !== t.id && leaf !== t.parent ? `, on the page [${leaf}] ${b.things.get(leaf)!.text}` : "";
};
