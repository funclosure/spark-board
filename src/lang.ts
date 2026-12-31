// The language: one thought per line, indented under what it grew from. A line needs no first word; some give it a shape. Lines in, ops out.
import {
  alone,
  apply,
  atLines,
  calling,
  childrenOf,
  firmness,
  GLANCE,
  handle,
  known as knownHere,
  linesIn,
  plainly,
  saidOf,
  sparks,
  unheard,
  wide,
  KINDS,
  path,
  type Board,
  type Body,
  type Entry,
  type Kind,
  type Lines,
  type Op,
  type Source,
  unread,
  type Thing,
  type Who,
} from "./core.ts";
import { drawing } from "./drawing.ts";

export const VERBS = [
  "settle",
  "done",
  "drop",
  "reopen",
  "edit",
  "turn",
  "move",
  "merge",
  "link",
  "unlink",
  "under",
  "raise",
  "lower",
  "say",
  "fold",
  "unfold",
  "page",
  "unpage",
] as const;
const isKind = (v: string): v is Kind => (KINDS as readonly string[]).includes(v);
const STOP = new Set(
  "about after again also because been before being both cannot could does doing done down each else even every first from have here into just know like made make many more most much must need never only other over same should some something still such than that their them then there these they thing things this those through under until what when where which while will with without would your yours board question idea really very between instead".split(
    " ",
  ),
);
const seg = new Intl.Segmenter("zh", { granularity: "word" });
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7a3]/;

export interface Hooks {
  source: (s: string) => Source;
  image: (path: string) => Body | null;
  page: (path: string) => string | null;
  /** a changing word is always a change, never a thought that starts with it */ strict?: boolean;
  /** every line is a remark, whatever it starts with */ plain?: boolean;
  /** who "@name" can mean */ people?: string[];
  /** what people said that this writer is here to answer */ on?: string[];
}
/** for a writer that must not reach anyone's files: what it names as a source is remembered as named, and as not yet read */
export const SHUT: Hooks = {
  source: (s) => (/^https?:\/\/\S+$/.test(s) ? { t: "url", url: s, unread: true } : { t: "said", text: s, unread: true }),
  page: () => null,
  image: () => null,
};
export interface Slip {
  line: number;
  text: string;
  slip: string;
}
export interface Outcome {
  ops: Op[];
  made: string[];
  touched: string[];
  slips: Slip[];
  /** too long to take in at a glance */ long: string[];
  /** what a fold left on the map, since it is still open */ kept: string[];
}

/** A thing is called by a word of its own: the one fewest others use. */
function nameFor(b: Board, text: string): string {
  // (what stands for someone is called as they are)
  const who = alone(b, { text });
  if (who && who.id.length <= 32 && !b.things.has(who.id) && !b.aka.has(who.id)) return who.id;
  const bare = text.replace(/`[^`]*`|https?:\S+|\[[^\]]*\]/g, " "),
    all = new Map<string, number>();
  for (const t of b.things.values()) for (const w of wordsOf(t)) all.set(w, (all.get(w) ?? 0) + 1);
  const c = [...new Set(split(bare))].filter(
    (w) => (CJK.test(w) ? w.length > 1 : w.length > 3) && w.length <= 32 && !STOP.has(w) && !/^\d/.test(w),
  );
  const at = new Map(c.map((w, i) => [w, i]));
  c.sort((x, y) => (all.get(x) ?? 0) - (all.get(y) ?? 0) || Math.min(y.length, 8) - Math.min(x.length, 8) || at.get(x)! - at.get(y)!);
  const free = c.find((w) => !b.things.has(w));
  if (free) return free;
  const all3 = split(bare).filter((w) => !/^\d/.test(w)),
    base = c[0] ?? (all3.slice(-2).join("-").slice(0, 24) || "thing");
  if (!b.things.has(base)) return base;
  let k = 2;
  while (b.things.has(base + k)) k++;
  return base + k;
}
const split = (s: string) =>
  [...seg.segment(s.toLowerCase())]
    .filter((x) => x.isWordLike)
    .map((x) => x.segment.replace(/['’].*$/, "").replace(/[^\p{L}\p{N}_-]/gu, ""))
    .filter(Boolean);

/** By name, or by any words that only it has. */
const known = new WeakMap<Thing, Set<string>>(),
  wordsOf = (t: Thing) => {
    let w = known.get(t);
    if (!w) known.set(t, (w = new Set(split(t.text))));
    return w;
  };
export function find(b: Board, ref: string): { id: string } | { slip: string } {
  const r = ref
    .trim()
    .replace(/^[[“"]+|[\]”".]+$/g, "")
    .replace(/^@/, "")
    .toLowerCase();
  if (r && b.things.has(r)) return { id: r };
  if (b.aka.has(r)) return { id: b.aka.get(r)! };
  const w = r.split(/\s+/).filter(Boolean),
    hit = w.length
      ? [...b.things.values()].filter((t) => {
          const x = `${t.id} ${t.text}`.toLowerCase();
          return w.every((y) => x.includes(y));
        })
      : [];
  if (hit.length === 1) return { id: hit[0].id };
  if (hit.length)
    return {
      slip: `"${ref.trim()}" could be ${hit
        .slice(0, 5)
        .map((t) => `[${t.id}]`)
        .join(" ")}${hit.length > 5 ? " …" : ""}`,
    };
  const near = [...b.things.keys()].filter((k) => close(k, r)).slice(0, 3);
  return {
    slip: `nothing here is called "${ref.trim().slice(0, 50)}"${near.length ? `; did you mean ${near.map((k) => `[${k}]`).join(" ")}?` : ""}`,
  };
}
function close(a: string, b: string) {
  // one or two letters apart, or one starts the other
  if (!b) return false;
  if (a.startsWith(b) || b.startsWith(a)) return true;
  if (Math.abs(a.length - b.length) > 2) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] <= 2;
}

export function compile(b: Board, text: string, who: Pick<Entry, "by" | "at">, hooks: Hooks, under?: string): Outcome {
  const out: Outcome = { ops: [], made: [], touched: [], slips: [], long: [], kept: [] },
    lines = text.replace(/\r/g, "").split("\n");
  // where a line hangs from: what stands above it with less indent. A line that wasn't read keeps its place, so its children don't land elsewhere.
  let stack: { indent: number; id: string | null }[] = [],
    ctx: string | null = null,
    last: string | null = null;
  const slip = (i: number, s: string) => {
    out.slips.push({ line: i + 1, text: lines[i].trim(), slip: s });
  };
  // (a new version of a page keeps the place it had, unless it asks for another)
  const sized = (id: string, y: Body): Body => {
    const old = b.things.get(id)?.body;
    return y.t === "html" && !y.w && old?.t === "html" && old.w ? { ...y, w: old.w, h: old.h } : y;
  };
  const act = (op: Op, id: string) => {
    if (op.op === "set" && op.body) op = { ...op, body: sized(id, op.body) };
    if (!apply(b, op, who)) return false;
    out.ops.push(op);
    if (op.op === "add") out.made.push(id);
    else if (!out.made.includes(id) && !out.touched.includes(id)) out.touched.push(id);
    last = id;
    return true;
  };
  const carry = (i: number, id: string, into: string) => {
    if (!act({ op: "fold", id, into }, into)) slip(i, `[${id}] is behind [${into}] already`);
  };
  // " | [name]" may name a thing that comes further down: conclusions are often written first
  const later: { i: number; id: string; ref: string }[] = [];
  /** "@name" that meant nobody when it was read: the list of names may come further down */
  const strangers: { i: number; run: string }[] = [];
  if (under) {
    const f = find(b, under);
    if ("slip" in f) {
      out.slips.push({ line: 0, text: `--under ${under}`, slip: f.slip });
      return out;
    }
    ctx = f.id;
  }

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].replace(/\t/g, "  ");
    if (!raw.trim()) continue;
    const indent = raw.match(/^ */)![0].length;

    const fence = raw.match(/^\s*(`{3,})\s*(\S*)(?:\s+(\d+)x(\d+))?/);
    if (fence) {
      // what a thing shows: from here to the closing fence
      const from = i;
      let j = i + 1;
      while (j < lines.length && lines[j].trim() !== fence[1]) j++;
      // (it may start further left than its fence: then only what all its lines share comes off, or code would lose its shape)
      const own = lines.slice(i + 1, j),
        lead = own.reduce((least, l) => {
          let n = 0;
          while (n < least.length && l[n] === least[n]) n++;
          return l.trim() ? least.slice(0, n) : least;
        }, lines[i].match(/^\s*/)![0]),
        inner = own.map((l) => (l.startsWith(lead) ? l.slice(lead.length) : l.trimStart())).join("\n");
      i = j;
      if (j === lines.length) slip(from, `this figure is never closed with ${fence[1]}, so all that follows went into it`);
      if (!last) {
        slip(from, "a figure needs a line above it to belong to: show What it is");
        continue;
      }
      if (fence[2].toLowerCase() === "names") {
        const l = namesOf(b, last, inner, hooks);
        for (const s of l.slips) slip(from, s);
        if (l.change ? l.of.length + l.drop.length : l.of.length)
          act(
            l.change
              ? { op: "names", id: last, ...(l.of.length && { add: l.of }), ...(l.drop.length && { drop: l.drop }) }
              : { op: "set", id: last, body: { t: "names", of: l.of } },
            last,
          );
        continue;
      }
      const body = bodyOf(fence[2].toLowerCase(), inner, fence[3] ? { w: +fence[3], h: +fence[4] } : undefined);
      if ("slip" in body) slip(from, body.slip);
      // (what someone is to guess is no question the board is waiting on)
      else
        act(
          {
            op: "set",
            id: last,
            body: body.body,
            ...(body.body.t === "guess" && b.things.get(last)!.kind === "ask" && { kind: "show" as const }),
          },
          last,
        );
      continue;
    }

    // "ask …", "for: …", "idea! …" (each ! lifts it), "- …"; anything else is a plain thought, a question when it ends like one
    let to: string | undefined, // "Which look? @robin" puts it to that person
      lines0: Lines | undefined; // "3: it still uses n", under a code: about its third line
    const over = stack.findLast((s) => s.indent < indent),
      code = hooks.plain ? undefined : codeOf(b, over ? over.id : ctx),
      line = knownHere(
        b,
        (code ? raw.trim().replace(LINED, (_, a, z, rest) => ((lines0 = [+a, +(z ?? a)]), rest)) : raw.trim())
          .replace(/^(?:[-•]|#{1,6})\s+/, "")
          .replace(/(^|\s)@([\p{L}\p{N}_-]+)(?=[\s,:]|$)/gu, (all, a, n) => {
            if (!hooks.people?.includes(n.toLowerCase())) return all;
            to = n.toLowerCase();
            return a;
          }),
      )
        .replace(/ {2,}/g, " ")
        .trim()
        // (the ! and the [name] may stand before the shape, in any order: "! fact: …", "[s] so …", "[d] ! do …")
        .replace(
          /^((?:!{1,3}\s+|!{0,3}\[[^\]\s]{1,32}\]\s+){1,3})([a-z]+)(!{0,3})(:?\s+\S[\s\S]*)$/,
          (all, before: string, word, lift, rest) => {
            const l = word + rest,
              ids = before.match(/\[[^\]\s]+\]/g) ?? [],
              up = before.replace(/\[[^\]\s]+\]/g, "").match(/!+/)?.[0] ?? "";
            return (word === "try" || isKind(word)) &&
              ids.length < 2 &&
              !(ids[0] && b.things.has(ids[0].slice(1, -1).toLowerCase())) &&
              !sentence(b, l, l.match(SHAPED)!, !ids.length && !!hooks.strict)
              ? `${word}${up || lift}${ids[0] ? " " + ids[0] : ""}${rest.replace(/^:/, "")}`
              : all;
          },
        ),
      m = line.match(SHAPED),
      first = m?.[1].toLowerCase() ?? "",
      known =
        ((first === "try" || isKind(first)) && !!m![3]?.trim() && !sentence(b, line, m!, !!hooks.strict)) ||
        (!lines0 &&
          (VERBS as readonly string[]).includes(first) &&
          (hooks.strict || reads(b, first, m![3] ?? "", /^[A-Z]/.test(m![1]), indent > 0 && !!stack.length)));
    if (!hooks.plain && line.includes("@"))
      calling({ ...b, whos: ANYONE }, line, String, (run) => !hooks.people?.includes(run.toLowerCase()) && strangers.push({ i, run }));
    const bang = line.match(/^(!{1,3})\s*/);
    let verb: string = hooks.plain
      ? "note"
      : known
        ? first === "try"
          ? "show"
          : first
        : /[?？]$/.test(halves(line.split(/\s\|\s/)[0])[0])
          ? "ask"
          : "idea";
    let lift = hooks.plain ? 0 : known ? m![2].length : (bang?.[1].length ?? 0);
    let rest = (hooks.plain ? line : known ? (m![3] ?? "") : line.slice(bang?.[0].length ?? 0)).trim();
    while (stack.length && stack.at(-1)!.indent >= indent) stack.pop();

    if (isKind(verb)) {
      const above = stack.at(-1);
      if (above && above.id === null) {
        stack.push({ indent, id: null });
        slip(i, "the line it belongs to wasn't read");
        continue;
      }
      const fail = (s: string) => {
        stack.push({ indent, id: null });
        last = null;
        slip(i, s);
      };
      let id: string | undefined;
      // (the ! and the [name] may come in any order: "do ! [x] …", "[x] ! …")
      for (let k = 0; k < 3 && !hooks.plain; k++) {
        const h = !id && rest.match(/^\[([^\]\s]{1,32})\]\s*/);
        if (h) {
          id = h[1].toLowerCase();
          rest = rest.slice(h[0].length);
        }
        const up = !lift && rest.match(LIFT);
        if (up) {
          lift = up[1].length;
          rest = rest.slice(up[0].length);
        }
      }
      if (code && !lines0) rest = rest.replace(LINED, (_, a, z, rest) => ((lines0 = [+a, +(z ?? a)]), rest));
      const parts = rest.split(/\s\|\s/);
      rest = parts[0].trim();
      const on = sources(b, parts.slice(1), hooks);
      const [head, more] = halves(rest);
      rest = head;
      if (!rest) {
        fail(`"${verb}" needs words`);
        continue;
      }
      if ("slip" in on) {
        fail(on.slip);
        continue;
      }
      if (id && b.things.has(id)) {
        fail(`[${id}] is already on the board; edit ${id}: … changes it`);
        continue;
      }
      const parent = above?.id ?? ctx;
      if ((verb === "for" || verb === "against") && !parent) {
        fail(`"${verb}" what? Indent it under the thing it speaks to`);
        continue;
      }
      const at = lines0 && linesIn(code!, lines0);
      if (lines0 && !at) slip(i, noLine(code!, lines0));
      id ??= nameFor(b, rest);
      for (const ref of on.later) later.push({ i, id, ref });
      if (wide(rest) > GLANCE + 8) out.long.push(id);
      const there = act(
        {
          op: "add",
          id,
          kind: verb,
          text: rest,
          ...(more && { more }),
          parent,
          ...(on.rests.length && { rests: on.rests }),
          ...(on.src.length && { src: on.src }),
          ...(on.body && { body: on.body }),
          ...(at && { lines: at.lines }),
          ...(lift && { lift }),
          ...(to && { to }),
        },
        id,
      );
      if (!there) {
        fail(`this couldn't be put${parent ? ` under [${parent}]` : " on the board"}`);
        continue;
      }
      stack.push({ indent, id });
      continue;
    }

    // (what stands under a change belongs to the thing it named; under one that wasn't understood, nowhere)
    const row = { indent, id: null as string | null };
    stack.push(row);
    if (verb === "link" || verb === "unlink" || verb === "move" || verb === "merge") {
      const l = rest.match(PAIR);
      if (!l) {
        slip(
          i,
          verb === "link"
            ? "link one -- other: a word (or -> when it has a direction)"
            : verb === "unlink"
              ? "unlink one -- other"
              : verb === "move"
                ? "move one under other"
                : "merge one into other",
        );
        continue;
      }
      const f = find(b, l[1]),
        t = find(b, l[3]);
      if ((verb === "move" || verb === "merge") && remark(b, l[1]) && "id" in t) {
        row.id = t.id;
        carry(i, remark(b, l[1])!, t.id);
        continue;
      }
      if ("slip" in f) {
        slip(i, f.slip);
        continue;
      }
      if ("slip" in t) {
        slip(i, t.slip);
        continue;
      }
      row.id = verb === "merge" ? t.id : f.id;
      if (verb === "merge") {
        // two things that turned out to be one: what grew from the first, and what rests on it, goes to the other
        if (f.id === t.id || path(b, t.id).includes(f.id)) {
          row.id = null;
          slip(i, f.id === t.id ? "that is one thing already" : `[${t.id}] is inside [${f.id}]: merge ${t.id} into ${f.id}`);
          continue;
        }
        const open = b.things.get(t.id)!.kind === "ask" ? [] : stillAsked(b, [f.id], hooks.people),
          said = notRead(b, [f.id], hooks);
        if (open.length || said) {
          slip(i, said || stays(open));
          continue;
        }
        const one = b.things.get(f.id)!,
          all = [...b.things.values()];
        for (const k of all.filter((x) => x.parent === f.id)) act({ op: "set", id: k.id, parent: t.id }, k.id);
        for (const k of all.filter((x) => x.rests.includes(f.id) && x.id !== t.id))
          act({ op: "set", id: k.id, rests: [...new Set(k.rests.map((r) => (r === f.id ? t.id : r)))] }, k.id);
        const it = b.things.get(t.id)!,
          src = [...it.src, ...one.src.filter((s) => !it.src.some((x) => srcText(x) === srcText(s)))],
          rests = [...new Set([...it.rests, ...one.rests])].filter((r) => r !== t.id && r !== f.id);
        for (const l of b.links.filter((l) => (l.from === f.id || l.to === f.id) && l.from !== t.id && l.to !== t.id)) {
          const from = l.from === f.id ? t.id : l.from,
            to = l.to === f.id ? t.id : l.to,
            has = b.links.find((x) => (x.from === from && x.to === to) || (x.from === to && x.to === from));
          if (has?.word && (!l.word || l.word === has.word)) continue; // (what is said stays said)
          act(
            {
              op: "link",
              from,
              to,
              word: [has?.word, l.word].filter(Boolean).join(" / "),
              ...((l.way || (has?.way && has.from === from)) && { way: true }),
            },
            t.id,
          );
        }
        // (a person's own words go behind it whole, picture and all, and nothing of them is made part of its own)
        const theirs = !!hooks.people?.includes(one.by) && !hooks.people.includes(who.by),
          more = !theirs && one.more && !it.more?.includes(one.more) ? [it.more, one.more].filter(Boolean).join(" / ") : undefined,
          lift = Math.max(it.lift, one.lift),
          also = {
            ...(more && { more }),
            ...(lift > it.lift && { lift }),
            ...(one.to && !it.to && { to: one.to }),
            ...(one.body && !theirs && !it.body && { body: one.body }),
            ...(one.state === "settled" && !it.state && { state: "settled" as const, why: one.why }),
          };
        if (src.length > it.src.length || rests.join() !== it.rests.join() || Object.keys(also).length)
          act({ op: "set", id: t.id, src, rests, ...also }, t.id);
        const why = (l[4] ?? "").trim();
        if (act(theirs ? { op: "fold", id: f.id, into: t.id } : { op: "merge", id: f.id, into: t.id, ...(why && { why }) }, t.id)) {
          // (what comes below it, or was to hang from it, goes to the one it became part of)
          if (ctx === f.id) ctx = t.id;
          for (const s of stack) if (s.id === f.id) s.id = t.id;
        }
        continue;
      }
      const op: Op =
        verb === "link"
          ? { op: "link", from: f.id, to: t.id, word: (l[4] ?? "").trim(), ...(/>|→/.test(l[2]) && { way: true }) }
          : verb === "unlink"
            ? { op: "unlink", from: f.id, to: t.id }
            : // (it goes and stands there, wherever someone had put it before)
              { op: "set", id: f.id, parent: t.id, ...(b.things.get(f.id)!.pin && b.things.get(f.id)!.parent !== t.id && { pin: null }) };
      if (!act(op, f.id))
        slip(
          i,
          verb === "move"
            ? `[${t.id}] is inside [${f.id}]`
            : verb === "link"
              ? "a thing can't link to itself"
              : `no link from [${f.id}] to [${t.id}]`,
        );
      continue;
    }
    if (verb === "turn") {
      const l = rest.match(/^(.+?)\s+into\s+(?:an?\s+)?(\w+)$/),
        k = l?.[2].toLowerCase() ?? "";
      if (!l || !isKind(k)) {
        slip(i, `turn name into ${KINDS.join(", ")}`);
        continue;
      }
      const f = find(b, l[1]);
      if ("slip" in f) {
        slip(i, f.slip);
        continue;
      }
      row.id = f.id;
      act({ op: "set", id: f.id, kind: k }, f.id);
      continue;
    }

    if (verb === "say") {
      const [, ref, said] = rest.match(/^(.+?):\s+([\s\S]+)$/) ?? [],
        f = ref ? find(b, ref) : { slip: "say name: the words. They go behind that thing, and change nothing on the map" };
      last = null;
      if ("slip" in f) {
        slip(i, f.slip);
        continue;
      }
      row.id = f.id;
      const [text, more] = halves(said.trim());
      let k = 1;
      while (b.things.has(`said-${k}`) || b.aka.has(`said-${k}`)) k++;
      act({ op: "say", id: f.id, name: `said-${k}`, text, ...(more && { more }) }, f.id);
      last = null;
      continue;
    }
    if (verb === "page" || verb === "unpage") {
      // "page name" gives a branch a map of its own, "unpage name" puts it back; "page Some words" begins a new one, with its line where it is indented
      const bare = rest.replace(/^\[([^\]\s]+)\]$/, "$1").toLowerCase(),
        lines = [...b.things.values()],
        by = b.things.has(bare) ? bare : lines.find((t) => t.text.toLowerCase() === rest.toLowerCase())?.id,
        f = by ? { id: by } : verb === "unpage" || /^[a-z]/.test(rest) ? find(b, rest) : { slip: "" };
      last = null;
      if ("id" in f) {
        row.id = last = f.id;
        if ((b.things.get(f.id)!.page !== undefined) !== (verb === "page")) act({ op: "set", id: f.id, page: verb === "page" }, f.id);
        else if (verb === "unpage") slip(i, `[${f.id}] has no page of its own`);
        continue;
      }
      if (verb === "unpage") {
        slip(i, f.slip);
        continue;
      }
      const name = rest.match(/^\[([^\]\s]{1,32})\]\s+/),
        [text, more] = halves(rest.slice(name?.[0].length ?? 0).trim()),
        id = name?.[1].toLowerCase() ?? nameFor(b, text),
        parent = stack.at(-2)?.id ?? ctx;
      if (!text) slip(i, "page name, for a branch that is to have a map of its own; or page and a few words, for a new one");
      else if (b.things.has(id)) slip(i, `[${id}] is already on the board; page ${id} gives it a map of its own`);
      else {
        row.id = id;
        if (wide(text) > GLANCE + 8) out.long.push(id);
        act(
          {
            op: "add",
            id,
            kind: "idea",
            text,
            ...(more && { more }),
            parent,
            page: true,
            ...(!parent && { on: null }),
            ...(m![2] && { lift: m![2].length }),
          },
          id,
        );
      }
      continue;
    }
    if (verb === "unfold") {
      const ref = rest.replace(/^\[|\]$/g, "").toLowerCase(),
        f = find(b, rest);
      if ("slip" in f) {
        slip(i, f.slip);
        continue;
      }
      row.id = f.id;
      // (one that went behind another leads there by its name)
      const one = ref !== f.id && b.things.get(f.id)!.talk.some((s) => s.id === ref && s.it) ? ref : undefined;
      if (!act({ op: "unfold", id: f.id, ...(one && { name: one }) }, f.id)) slip(i, `nothing that stood on the map is behind [${f.id}]`);
      continue;
    }
    if (verb === "fold") {
      // "fold a, b into c: what stands now", or "fold c: what stands now" for all that hangs from it
      const cut = rest.search(/:(\s|$)/),
        head = (cut < 0 ? rest : rest.slice(0, cut)).trim(),
        now = cut < 0 ? "" : rest.slice(cut + 1).trim(),
        pair = head.match(/^(.+?)\s+into\s+(.+)$/),
        to1 = find(b, pair?.[2] ?? head),
        refs = pair ? ("id" in find(b, pair[1]) ? [pair[1]] : pair[1].split(/\s*,\s*|\s+and\s+/).filter(Boolean)) : [],
        // (what was only said beside a thing goes by itself: the thing it was said about has nothing to do with it)
        words = refs.flatMap((r) => remark(b, r) ?? []),
        from = refs.filter((r) => !remark(b, r)).map((r) => find(b, r)),
        bad = [to1, ...from].find((f) => "slip" in f);
      if (bad && "slip" in bad) {
        slip(i, bad.slip);
        continue;
      }
      const into = (to1 as { id: string }).id,
        kids = () => childrenOf(b),
        all = [...new Set(pair ? from.map((f) => (f as { id: string }).id) : kids()(into).map((k) => k.id))].filter((x) => x !== into);
      row.id = into;
      for (const w of words) carry(i, w, into);
      if (words.length && !all.length && !now) {
        last = into;
        continue;
      }
      // (nor does a question an agent has put go away because someone says something else beside it: it is settled first, or it stays)
      if (pair) {
        const paged = all.find((x) => b.things.get(x)!.page !== undefined);
        if (paged) {
          slip(i, `[${paged}] has a page of its own, so it stays. unpage ${paged} first, if it is to go`);
          continue;
        }
        const open = stillAsked(b, all, hooks.people),
          said = notRead(b, all, hooks);
        if (open.length || said) {
          slip(i, said || stays(open));
          continue;
        }
      }
      // (what came of it takes the place of what it came from)
      for (const x of all)
        if (path(b, into).includes(x)) {
          const { parent, pin } = b.things.get(x)!;
          act({ op: "set", id: into, parent }, into);
          if (pin && !b.things.get(into)!.pin) act({ op: "set", id: into, pin }, into);
        }
      // (what is still open stays on the map: a question, a step to take, something a person waits on)
      const sure = firmness(b),
        wait = new Set(sparks(b, hooks.people ?? []).map((s) => s.t.id)),
        live = (t: Thing) =>
          t.page !== undefined ||
          wait.has(t.id) ||
          (!t.state && (t.kind === "do" || (t.kind === "ask" && sure.get(t.id)!.sure !== "settled"))),
        sift = (id: string, top: boolean) => {
          const t = b.things.get(id)!;
          if (t.state === "dropped") return;
          if (live(t) && !(top && pair)) {
            if (t.parent !== into) act({ op: "set", id, parent: into }, id);
            out.kept.push(id);
          } else for (const k of kids()(id)) sift(k.id, false);
        };
      let went = 0;
      for (const x of all) {
        if (!b.things.has(x) || b.aka.has(x)) continue; // (it went with one of the others)
        sift(x, true);
        if (out.kept.includes(x)) continue;
        const it = b.things.get(into)!,
          holds = it.rests.includes(x) || b.things.get(x)!.parent === into ? b.things.get(x)!.src : [],
          src = holds.filter((s) => !it.src.some((y) => srcText(y) === srcText(s)));
        // (what held it up goes on holding it up)
        if (src.length && /^(for|fact)$/.test(b.things.get(x)!.kind)) act({ op: "set", id: into, src: [...it.src, ...src] }, into);
        if (act({ op: "fold", id: x, into }, into)) went++;
        if (ctx && b.aka.has(ctx)) ctx = b.aka.get(ctx)!;
        for (const s of stack) if (s.id && b.aka.has(s.id)) s.id = b.aka.get(s.id)!;
      }
      if (!went && !now) slip(i, all.length ? `all of it is still open, so it stays on the map` : `nothing hangs from [${into}]`);
      last = into;
      if (!now) continue;
      if (b.things.get(into)!.more && !/(^|\s)\/\/\s/.test(now)) act({ op: "set", id: into, more: "" }, into);
      verb = "edit";
      rest = `${into}: ${now}`;
    }

    // the rest name one thing, and may say why: "settle paper: it reads best", "drop glass because it's heavy"
    // (a name said outright goes before any guess: new words often hold the old ones)
    const said = rest.match(/^\[?([^\s:\]]+)\]?(?::\s+|\s+because\s+|:$)([\s\S]*)$/);
    let f = said && b.things.has(said[1].toLowerCase()) ? { id: said[1].toLowerCase() } : find(b, rest),
      why = said && b.things.has(said[1].toLowerCase()) ? said[2].trim() : "";
    if ("slip" in f) {
      const c = rest.match(/^(.+?)(?::\s+|\s+because\s+|:$)([\s\S]*)$/);
      if (c) {
        f = find(b, c[1]);
        why = c[2].trim();
      }
    }
    if ("slip" in f) {
      slip(i, f.slip);
      last = null;
      if (verb === "under") {
        ctx = null;
        stack = [{ indent: -1, id: null }];
      }
      continue;
    }
    const id = (row.id = f.id);
    if (verb === "under") {
      ctx = id;
      stack = [];
      last = id;
      continue;
    }
    if (verb === "edit") {
      last = id;
      if (!why && to) {
        act({ op: "set", id, to }, id);
        continue;
      }
      if (!why) {
        if (!/^\s*`{3}/.test(lines[i + 1] ?? "")) slip(i, `edit ${id}: the new words`);
        continue;
      }
      const up = why.match(LIFT)?.[1].length ?? 0;
      if (up) why = why.slice(up).trim();
      // ("edit keeps: 4: new words", or only "edit keeps: 4:", points it at another line)
      const from = codeOf(b, b.things.get(id)!.parent),
        pointed = from && (why.match(LINED) ?? why.match(/^(?:lines?\s+)?(\d{1,4})(?:\s*[-–]\s*(\d{1,4}))?:()$/i)),
        aims: Lines | null = pointed ? [+pointed[1], +(pointed[2] ?? pointed[1])] : null,
        at = aims && linesIn(from!, aims);
      if (aims) why = pointed![3];
      if (aims && !at) {
        slip(i, noLine(from!, aims));
        continue;
      }
      const parts = (" " + why).split(/\s\|\s/),
        on = sources(b, parts.slice(1), hooks);
      if ("slip" in on) {
        slip(i, on.slip);
        continue;
      }
      if (on.rests.includes(id)) {
        slip(i, "a thing can't rest on itself");
        continue;
      }
      for (const ref of on.later) later.push({ i, id, ref });
      act(
        {
          op: "set",
          id,
          ...(parts[0].trim() && ((h) => ({ ...(h[0] && { text: h[0] }), ...(h[1] && { more: h[1] }) }))(halves(parts[0].trim()))),
          ...(on.src.length + on.rests.length + on.later.length > 0 && { src: on.src, rests: on.rests }),
          ...(on.body && { body: on.body }),
          ...(at && { lines: at.lines }),
          ...(to && { to }),
          ...(up > b.things.get(id)!.lift && { lift: up }),
        },
        id,
      );
      continue;
    }
    if (verb === "raise" || verb === "lower") {
      act({ op: "set", id, lift: b.things.get(id)!.lift + (verb === "raise" ? 1 : -1) }, id);
      continue;
    }
    act({ op: "set", id, state: verb === "drop" ? "dropped" : verb === "reopen" ? "" : "settled", why }, id);
  }
  if (b.whos.size)
    for (const { i, run } of strangers)
      calling(b, "@" + run, String, () => {
        const near = [...b.whos.keys()].filter((k) => close(k, run.toLowerCase())).slice(0, 3),
          list = [...b.whos.values()].map((w) => b.aka.get(w.in) ?? w.in)[0];
        slip(
          i,
          `this board knows no @${run}${near.length ? `; did you mean ${near.map((k) => "@" + k).join(" or ")}?` : `. To add a name: edit ${list}: and under it a fence \`\`\`names with + ${run.replaceAll("-", " ")}`}`,
        );
      });
  for (const { i, id: first, ref } of later) {
    // (it may have been merged since, further down in the same write)
    const id = b.aka.get(first) ?? first,
      f = find(b, ref),
      was = b.things.get(id)?.rests;
    if (!was) continue;
    if ("slip" in f) slip(i, `[${id}] is on the board, but ${f.slip}`);
    else if (f.id === id) slip(i, "a thing can't rest on itself");
    else if (!was.includes(f.id)) {
      const last = out.ops.at(-1)!;
      if (last.op === "set" && last.id === id && last.rests && !last.text) {
        last.rests.push(f.id);
        b.things.get(id)!.rests = last.rests;
      } else act({ op: "set", id, rests: [...was, f.id] }, id);
    }
  }
  return out;
}

/** (somebody, so that every "@name" is looked at) */
const ANYONE = new Map([["", { id: "", name: "", in: "" }]]);
/** One name: "[ada-lovelace] Ada Lovelace // wrote the first program | ada.jpg | https://…". Any other words after a stroke are what else she is called */
export function nameLine(l: string, hooks: Pick<Hooks, "image">): { id?: string; who: Omit<Who, "id">; slip?: string } | null {
  const own = l.match(/^\[([\p{L}\p{N}_-]{1,60})\]\s*/u),
    parts = l.slice(own?.[0].length ?? 0).split(/\s+\|\s+/),
    [name, more] = halves(parts[0].trim().replace(/^@/, "")),
    who: Omit<Who, "id"> = { name: name.replace(/\s+/g, " ").slice(0, 80), ...(more && { more }) };
  let slip: string | undefined;
  if (!name) return null;
  for (const p of parts
    .slice(1)
    .map((x) => x.trim())
    .filter(Boolean)) {
    if (/^https?:\/\/\S+$/.test(p)) who.url = p;
    else if (/\.(?:png|jpe?g|webp|gif)$/i.test(p)) {
      const y = hooks.image(p);
      if (y?.t === "image") who.pic = y.file;
      else slip = `no picture at ${p}, so ${who.name} has none`;
    } else (who.aka ??= []).push(p.slice(0, 80));
  }
  return { ...(own && { id: own[1].toLowerCase() }), who, slip };
}
/** A list of names. Under one that is there already, + adds and - takes off, and the others stay; what isn't said again of someone stays too */
function namesOf(b: Board, id: string, inner: string, hooks: Hooks): { change: boolean; of: Who[]; drop: string[]; slips: string[] } {
  const y = b.things.get(id)!.body,
    old = y?.t === "names" ? y.of : [],
    lines = inner
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean),
    bare = (l: string) => l.replace(/^[-+−•]\s+/, ""),
    is = (s: string) => {
      const n = s
        .trim()
        .replace(/^[@[]|\]$/g, "")
        .toLowerCase();
      return old.find((w) => w.id === n) ?? old.find((w) => [w.name, ...(w.aka ?? [])].some((x) => x.toLowerCase() === n));
    },
    change = old.length > 0 && (lines.some((l) => /^\+\s/.test(l)) || lines.every((l) => /^[-−]\s/.test(l) && !!is(bare(l)))),
    of = new Map<string, Who>(),
    drop: string[] = [],
    slips: string[] = [];
  for (const l of lines) {
    if (change && /^[-−]\s/.test(l)) {
      const w = is(bare(l));
      if (w) drop.push(w.id);
      else slips.push(`nobody on this list is called "${bare(l).slice(0, 40)}"`);
      continue;
    }
    const n = nameLine(bare(l), hooks);
    if (!n) continue;
    if (n.slip) slips.push(n.slip);
    const had = (n.id && is(n.id)) || is(n.who.name),
      at =
        had?.id ??
        handle(
          n.id ?? n.who.name,
          (x) => of.has(x) || old.some((w) => w.id === x) || !!hooks.people?.includes(x) || (b.whos.get(x)?.in ?? id) !== id,
        );
    of.set(at, { ...had, ...of.get(at), ...n.who, id: at });
  }
  if (!of.size && !drop.length) slips.push("one name to a line: Ada Lovelace // who that is | ada.jpg | https://…");
  return { change, of: [...of.values()], drop, slips };
}

/** a first word that may give the line its shape, with how far it's lifted */
/** the name of something that was said beside a thing, and never stood on the map itself */
function remark(b: Board, ref: string): string | undefined {
  const id = ref
    .trim()
    .replace(/^\[|\]$/g, "")
    .toLowerCase();
  return !b.things.has(id) && saidOf(b, id) && !saidOf(b, id)!.said.it ? id : undefined;
}
/** questions an agent has put that nothing has settled yet */
function stillAsked(b: Board, ids: string[], people: string[] = []): string[] {
  const firm = firmness(b);
  return ids.filter((x) => {
    const t = b.things.get(x)!;
    return t.kind === "ask" && !t.state && firm.get(x)!.sure !== "settled" && !people.includes(t.by);
  });
}
const stays = (open: string[]) =>
  `${open.map((x) => `[${x}]`).join(" ")} still waits for an answer, so it stays. If this is the answer: settle ${open[0]}: why, then fold it. If this is about something else, leave it where it is`;

/** A person may say something beside a thing while someone else is putting it away: what has not been taken up keeps it where it is. */
function notRead(b: Board, ids: string[], { people = [], on = [] }: Hooks): string {
  for (const id of ids)
    for (const s of unheard(b.things.get(id)!, people))
      if (!on.includes(s.id))
        return `${s.by} has just said beside [${id}]: “${s.text}”. Nobody has taken that up, so it stays on the map. Leave it there, or take it up first`;
  return "";
}

/** "3: what is to be said about it", under a code: about that line of it; "7-8: …" about several */
const LINED = /^(?:lines?\s+)?(\d{1,4})(?:\s*[-–]\s*(\d{1,4}))?:\s+(?=\S)([\s\S]*)$/i;
const codeOf = (b: Board, id: string | null): Thing | undefined => {
    const t = id ? b.things.get(id) : undefined;
    return t?.body?.t === "code" ? t : undefined;
  },
  noLine = (t: Thing, l: Lines) => {
    const n = (t.body as { text: string }).text.split("\n").length;
    return l[0] > l[1] ? `${l[0]} comes after ${l[1]}` : `[${t.id}] has ${n === 1 ? "one line" : `${n} lines`}, and no ${atLines(l)}`;
  };

const SHAPED = /^([A-Za-z]+)(!{0,3}):?(?:\s+([\s\S]*))?$/;
/** Is this a change, or a thought that happens to start with the same word ("drop shadows look heavy")? A change names something on the board. */
function reads(b: Board, verb: string, rest: string, capital: boolean, inside: boolean): boolean {
  const is = (s: string) => "id" in find(b, s),
    few = (s: string) => s.trim().split(/\s+/).length < 3;
  // (an option may well begin like an order: "Raise prices", under a question about prices)
  if (capital && inside && !/^\[[^\]\s]+\]/.test(rest)) return false;
  if (verb === "link" || verb === "unlink" || verb === "move" || verb === "merge") {
    const l = rest.match(PAIR);
    if (!l) return false;
    return (is(l[1]) && is(l[3])) || (!capital && !!l[2] && (is(l[1]) || is(l[3]) || (few(l[1]) && few(l[3]))));
  }
  // ("page Herbs and pots" begins one, "page numbers look wrong" is a thought about numbers)
  if (verb === "page")
    return !capital && (/^\[[^\]\s]+\]/.test(rest) || b.things.has(rest.toLowerCase()) || (!inside && /^[^\sa-z]/.test(rest)));
  if (verb === "unpage") return true;
  if (verb === "say") return !capital && is(rest.split(/:\s/)[0]) && /:\s+\S/.test(rest);
  if (verb === "fold" && !capital && /\sinto\s/.test(rest.split(/:\s/)[0])) return true;
  if (verb === "turn") {
    const l = rest.match(/^(.+?)\s+into\s+(?:an?\s+)?(\w+)$/);
    return !!l && (isKind(l[2].toLowerCase()) ? !capital || is(l[1]) : !capital && is(l[1]));
  }
  const words = rest.trim().split(/\s+/).length,
    head = rest.split(/:\s|:$|\s+because\s+/)[0];
  if (!rest.trim()) return false;
  return "id" in find(b, head) || (!capital && (words <= 3 || head !== rest)) || "id" in find(b, rest);
}

const PAIR = /^(.+?)(?:\s*(->|→|--|~)\s*|\s+(?:under|into|with)\s+)([^:]+?)(?::\s*(.*))?$/;
/** Is the first word part of what is said ("Do we need a server?", "So far it holds"), or does it give the line its shape? No word of a thought may get lost. */
function sentence(b: Board, line: string, m: RegExpMatchArray, strict: boolean): boolean {
  const word = m[1],
    rest = m[3].trim(),
    id = rest.match(/^\[([^\]\s]{1,32})\]/)?.[1].toLowerCase();
  if (
    strict ||
    m[2] ||
    line[word.length] === ":" ||
    /^!{1,3}\s/.test(rest) ||
    (id && !b.things.has(id)) ||
    (/^(try|show)$/i.test(word) && /\s\|\s/.test(line))
  )
    return false;
  return (
    /^[A-Z]/.test(word) ||
    (/^(do|so)$/.test(word) && /[?？]$/.test(halves(line.split(/\s\|\s/)[0])[0])) ||
    /^(so (far|that|many|much|long)|do not|for (now|example|instance|each|every|all))\b/.test(line)
  );
}

/** a ! before the words lifts them, also when it stands right against them */
const LIFT = /^(!{1,3})(?:\s+|(?!important\b)(?=[\p{L}\p{N}"“'‘「『(]))/u;

/** "a few words // and the rest" */
const halves = (s: string): [string, string] => {
  const i = s.search(/(^|\s)\/\/\s/);
  return i < 0
    ? [s, ""]
    : [
        s.slice(0, i).trim(),
        s
          .slice(i)
          .replace(/^\s*\/\/\s+/, "")
          .trim(),
      ];
};

/** things with these words, the most of them first */
export function search(b: Board, q: string): Thing[] {
  // (all of the words, best when they stand together; only when nothing has them all, whatever has the telling ones)
  const p = q.toLowerCase().trim(),
    w = p.split(/\s+/).filter(Boolean),
    hay = [...b.things.values()].map((t) => ({
      t,
      s: `${t.id} ${t.text} ${plainly(b, t.text)} ${t.more ?? ""} ${t.src.map((s) => srcText(s)).join(" ")} ${t.why}`.toLowerCase(),
    }));
  const all = hay.filter((x) => w.every((y) => x.s.includes(y)));
  if (all.length) return all.sort((a, b) => +b.s.includes(p) - +a.s.includes(p)).map((x) => x.t);
  const telling = w.filter((y) => CJK.test(y) || (y.length > 2 && !STOP.has(y)));
  return hay
    .map((x) => ({ t: x.t, k: telling.filter((y) => x.s.includes(y)).length }))
    .filter((x) => x.k)
    .sort((a, b) => b.k - a.k)
    .map((x) => x.t);
}

/** What stands after " | ": [a thing on the board], a file, a link, or just words. */
function sources(
  b: Board,
  parts: string[],
  hooks: Hooks,
): { rests: string[]; src: Source[]; later: string[]; body?: Body } | { slip: string } {
  const rests: string[] = [],
    later: string[] = [],
    src: Source[] = [];
  let body: Body | undefined;
  for (const p of parts.map((x) => x.trim()).filter(Boolean)) {
    // ("[a]; [b] and [c]" are all things on the board; in "[a], as I read it" the words are kept too)
    const names = p.match(/\[[^\]\s]{1,32}\]/g) ?? [],
      only = names.length > 0 && !p.replace(/\[[^\]\s]{1,32}\]/g, "").replace(/\band\b|[\s,;&+]/g, "");
    for (const r of names) {
      const id = r.slice(1, -1).toLowerCase();
      if (b.things.has(id)) {
        if (!rests.includes(id)) rests.push(id);
      } else if (only) later.push(r);
    }
    if (only) continue;
    // (how wide it is to stand on the map may come after it; it is kept whole, and opens at its full size)
    const pic = p.match(/^(.+\.(?:png|jpe?g|webp|gif))(?:\s+(\d{2,3}))?$/i);
    if (pic && !/^https?:/.test(p)) {
      const im = hooks.image(pic[1]);
      if (!im) return { slip: `no picture at ${pic[1]}` };
      body = im.t === "image" && pic[2] ? { ...im, at: +pic[2] } : im;
      continue;
    }
    const pg = p.match(/^(.+?\.html?)(?:\s+(\d+)x(\d+))?$/i),
      html = pg && !/^https?:/.test(p) ? hooks.page(pg[1]) : null;
    if (pg && !/^https?:/.test(p) && (html !== null || !/\s/.test(pg[1]) || /^[~/.]/.test(p))) {
      if (html === null) return { slip: `no page at ${pg[1]}` };
      body = { t: "html", html, ...(pg[2] && { w: +pg[2], h: +pg[3] }) };
      continue;
    }
    // (a source that already holds something up here has been opened)
    const known = p.endsWith(MEMORY),
      s = hooks.source(known ? p.slice(0, -MEMORY.length).trim() : p),
      read = [...b.things.values()].some((t) =>
        t.src.some((x) => !unread(x) && srcText(x) === srcText({ ...s, unread: undefined } as Source)),
      );
    src.push(s.t === "file" ? s : read ? ({ ...s, unread: undefined } as Source) : known ? { ...s, unread: true } : s);
  }
  return { rests, src, later, body };
}

function bodyOf(kind: string, inner: string, size?: { w: number; h: number }): { body: Body } | { slip: string } {
  if (!inner.trim()) return { slip: "the figure is empty" };
  if (kind === "html") return { body: { t: "html", html: inner, ...size } };
  if (kind === "svg") {
    const y = drawing(inner, size);
    return typeof y === "string" ? { slip: y } : { body: y };
  }
  if (kind === "table") {
    const rows = inner
      .split("\n")
      .filter((l) => l.trim() && !/^[\s|:-]+$/.test(l))
      .map((l) =>
        l
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim()),
      );
    if (!rows.length) return { slip: "a table needs a first row with the names of its columns: a | b" };
    const w = Math.max(...rows.map((r) => r.length));
    return { body: { t: "table", rows: rows.map((r) => [...r, ...Array(w - r.length).fill("")]) } };
  }
  if (kind === "bars") {
    const rows: { label: string; n: number; unit: string }[] = [];
    for (const l of inner.split("\n").filter((x) => x.trim())) {
      const m = l.match(/^\s*(.+?)\s*[:|]\s*(-?[\d,.]+)\s*(.*?)\s*$/);
      if (!m || !Number.isFinite(+m[2].replace(/,/g, ""))) return { slip: `a bar is "name: 12 ms", not "${l.trim().slice(0, 40)}"` };
      rows.push({ label: m[1], n: +m[2].replace(/,/g, ""), unit: m[3] });
    }
    return { body: { t: "bars", rows } };
  }
  if (kind === "guess") {
    const l = inner
        .split("\n")
        .map((x) => x.trim().replace(/^[-•]\s+/, ""))
        .filter(Boolean)
        .map((x) => ({ is: /^[=✓]\s/.test(x), of: halves(x.replace(/^[=✓]\s+/, "")) })),
      right = l.length === 1 ? [0] : l.flatMap((x, i) => (x.is ? [i] : []));
    if (l.some((x) => !x.of[0])) return { slip: "each line of a guess is something to choose: 1 // why it is that, or why not" };
    if (right.length !== 1) return { slip: `which one is right? Put = before ${right.length ? "only that one" : "it"}: = 1 // why` };
    if (l.length > 6) return { slip: "that is a lot to choose from: six at most" };
    return { body: { t: "guess", choices: l.map(({ of: [text, why] }) => ({ text, ...(why && { why }) })), right: right[0] } };
  }
  return { body: { t: "code", text: inner.replace(/\s+$/, ""), lang: kind } };
}

// ---- and back to words

const MEMORY = " (from memory)";
export const srcText = (s: Source, home = "") =>
  s.t === "file"
    ? (home && s.path.startsWith(home + "/") ? "~" + s.path.slice(home.length) : s.path) + (s.line ? ":" + s.line : "")
    : (s.t === "url" ? s.url : s.text) + (s.unread ? MEMORY : "");
const bodyText = (t: Thing) => {
  const y = t.body;
  if (!y) return "";
  return y.t === "table"
    ? ` {table, ${y.rows.length - 1} rows}`
    : y.t === "bars"
      ? ` {${y.rows.length} bars}`
      : y.t === "image"
        ? ` {${y.ink ? "drawn by hand" : "picture"} ${y.w}×${y.h}}`
        : y.t === "svg"
          ? " {drawing}"
          : y.t === "html"
            ? " {page}"
            : y.t === "guess"
              ? ` {guess${Object.entries(t.guesses ?? {})
                  .map(
                    ([by, l]) => `; ${by} said ${l.map((n) => `“${y.choices[n]?.text}”${n === y.right ? ", right" : ""}`).join(", then ")}`,
                  )
                  .join("")}}`
              : y.t === "names"
                ? ` {${y.of.length} ${y.of.length === 1 ? "name" : "names"}}`
                : ` {${y.lang || "text"}, ${y.text.split("\n").length} lines}`;
};
/** a file by its name alone: its folder is told once, when someone comes closer */
export const srcShort = (s: Source) => (s.t === "file" ? s.path.split("/").at(-1)! + (s.line ? ":" + s.line : "") : srcText(s));
export function lineOf(
  t: Thing,
  o: {
    home?: string;
    sure?: string;
    because?: string;
    /** full paths */ far?: boolean;
    /** the few words only */ brief?: boolean;
    /** what is on the page it has, when that isn't told here */ leaf?: string;
  } = {},
) {
  const mark =
      o.sure === "shaken"
        ? ` (SHAKEN: [${o.because}] no longer holds)`
        : t.state
          ? ` (${t.kind === "do" && t.state === "settled" ? "done" : t.state}${t.why ? ": " + t.why : ""})`
          : "",
    leaf = t.page === undefined ? "" : o.leaf !== undefined ? ` (has a page of its own: ${o.leaf})` : "";
  const on = [
    ...(t.rests.length ? [t.rests.map((r) => `[${r}]`).join(" ")] : []),
    ...t.src.map((s) => (o.far ? srcText(s, o.home) : srcShort(s))),
  ]
    .filter(() => !o.brief)
    .map((x) => " | " + x)
    .join("");
  return `${t.lines ? atLines(t.lines) + ": " : ""}${t.kind === "idea" ? "" : t.kind + " "}[${t.id}] ${t.text}${t.to ? " @" + t.to : ""}${t.more ? (o.brief ? " //…" : " // " + t.more) : ""}${bodyText(t)}${on}${mark}${leaf}`;
}
/** a name as it is written in a list; `all`: with its picture and where it leads */
export const nameText = (w: Who, all = true) =>
  `[${w.id}] ${w.name}${w.more ? " // " + w.more : ""}${[...(w.aka ?? []), ...(all ? [w.pic, w.url] : [])]
    .filter(Boolean)
    .map((x) => " | " + x)
    .join("")}`;
/** whom these words mean, for who can't see a face: "@ada-lovelace is Ada Lovelace // wrote the first program" */
export const meant = (l: Who[]) =>
  l.map((w) => `@${w.id} is ${w.name}${w.more ? ", " + w.more : ""}${w.url ? ` (${w.url})` : ""}`).join("; ");
/** What a thing shows, in lines. A page's code is told only when asked for: it is long, and says little about the thought. */
/** `whole`: a long list of names too */
export function bodyLines(y: Body, code = true, whole = true): string[] {
  if (y.t === "table") return ["```table", ...y.rows.map((r) => r.join(" | ")), "```"];
  if (y.t === "bars") return ["```bars", ...y.rows.map((r) => `${r.label}: ${r.n}${r.unit ? " " + r.unit : ""}`), "```"];
  if (y.t === "html") return !code ? [] : ["```html" + (y.w ? ` ${y.w}x${y.h}` : ""), ...y.html.split("\n"), "```"];
  if (y.t === "svg") return !code ? [] : [`\`\`\`svg ${y.w}x${y.h}`, ...y.svg.split("\n"), "```"];
  if (y.t === "guess")
    return ["```guess", ...y.choices.map((c, i) => `${i === y.right ? "= " : ""}${c.text}${c.why ? " // " + c.why : ""}`), "```"];
  if (y.t === "code") return ["```" + y.lang, ...y.text.split("\n"), "```"];
  if (y.t === "names") {
    const some = whole || y.of.length <= 40 ? y.of : y.of.slice(0, 12);
    return [
      "```names",
      ...some.map((w) => nameText(w, code)),
      ...(some === y.of ? [] : [`… and ${y.of.length - some.length} more`]),
      "```",
    ];
  }
  return [];
}
export { path };
