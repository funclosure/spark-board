// What an author is told after writing on a board: the same words for the command, for a Claude the page started, and for the page itself
// when it lives in a Claude Artifact.
import { atLines, firmness, leaves, linesOf, plural, sparks, type Board, type Op, type Source } from "./core.ts";
import { flaws } from "./drawing.ts";
import { srcShort, type Outcome } from "./lang.ts";
import { spark } from "./read.ts";
import { ground } from "./salience.ts";

export interface Told {
  text: string;
  ok: boolean;
  made: string[];
  ops: number;
  slips: { text: string; slip: string }[];
  /** whom it was put to just now */
  to?: string;
  board: Board;
}
export type Written = Outcome & { before: Board; board: Board; behind?: string };

/** what became of a thing, so nobody has to look it up again */
function became(id: string, ops: Op[], before: Board, after: Board, rank: (b: Board) => Map<string, number>): string {
  const t = after.things.get(id)!,
    was = before.things.get(id),
    o = Object.assign({}, ...ops.filter((x) => x.op === "set" && x.id === id)) as Extract<Op, { op: "set" }>,
    say: string[] = [];
  if (o.state !== undefined) say.push(o.state === "settled" && t.kind === "do" ? "done" : o.state || "open again");
  if (o.kind) say.push(`now ${t.kind}`);
  if (o.page !== undefined)
    say.push(
      o.page
        ? `a page of its own now, with ${plural(leaves(after).find((l) => l.id === id)!.ids.length - 1, "thing")} on it`
        : "no page of its own any more",
    );
  if (o.parent !== undefined) say.push(`under [${t.parent}]`);
  if (o.lift !== undefined) {
    const a = rank(before).get(id),
      z = rank(after).get(id),
      n = after.things.size;
    say.push(
      was && was.lift === t.lift
        ? `as ${t.lift > 0 ? "high" : "low"} as it goes`
        : `stands ${z} of ${n}${a && a !== z ? `, was ${a}` : ""}`,
    );
  }
  if (o.text !== undefined || o.more !== undefined) say.push("new words");
  if (o.body) say.push("shows something new");
  if (o.to) say.push(`for ${o.to}`);
  for (const x of ops)
    if (x.op === "names" && x.id === id && t.body?.t === "names")
      say.push(
        [
          x.add?.length && `${plural(x.add.length, "name")} put on it`,
          x.drop?.length && `${x.drop.length} taken off`,
          `${t.body.of.length} in all`,
        ]
          .filter(Boolean)
          .join(", "),
      );
  for (const x of ops) if (x.op === "merge" && x.into === id) say.push(`took in [${x.id}]${x.why ? ": " + x.why : ""}`);
  const gone = ops.flatMap((x) => (x.op === "fold" && x.into === id ? [`[${x.id}]`] : []));
  if (gone.length) say.push(`${gone.slice(0, 8).join(" ")}${gone.length > 8 ? " …" : ""} went behind it`);
  if (ops.some((x) => x.op === "say" && x.id === id)) say.push("your words are with it");
  if (ops.some((x) => x.op === "unfold" && x.id === id)) say.push("what was behind it is on the map again");
  const on = [
    ...t.rests.map((r) => `[${r}]`),
    ...t.src.map((s) =>
      srcShort(s)
        .replace(/^https?:\/\/(www\.)?/, "")
        .slice(0, 48),
    ),
  ];
  if (o.src || o.rests) say.push(on.length ? `rests on ${on.join(", ").slice(0, 120)}` : "rests on nothing now");
  else if (o.text !== undefined && on.length) say.push(`still rests on ${on.join(", ").slice(0, 120)}`);
  return `[${id}]${say.length ? ` (${say.join("; ")})` : ""}`;
}
/** Line by line, and the little pages that should now be run once. */
export function tell(
  name: string,
  r: Written,
  by: string,
  { people, quote, on }: { people: string[]; quote: (s: Source) => string; /** who is on which spark */ on: Record<string, string> },
): { out: string[]; pages: string[] } {
  const was = firmness(r.before),
    now = firmness(r.board),
    parts: string[] = [],
    out: string[] = [];
  const made = r.made.filter((i) => r.board.things.has(i)), // (what was merged in the same breath is gone already)
    touched = r.touched.filter((i) => r.board.things.has(i));
  if (made.length)
    parts.push(
      `+${made.length}` +
        ": " +
        made
          .slice(0, 16)
          .map((i) => r.board.things.get(i)!)
          .map((t) => `${t.page !== undefined ? "page " : t.kind === "idea" ? "" : t.kind + " "}[${t.id}]`)
          .join(", ") +
        (made.length > 16 ? ` … ${made.length - 16} more` : ""),
    );
  if (touched.length) {
    const memo = new Map<Board, Map<string, number>>(),
      rank = (b: Board) => {
        let m = memo.get(b);
        if (!m) memo.set(b, (m = new Map([...ground(b, people)].sort((a, z) => z[1].weight - a[1].weight).map(([i], k) => [i, k + 1]))));
        return m;
      };
    parts.push(
      "changed " +
        (touched.length > 12
          ? touched.map((i) => `[${i}]`).join(", ")
          : touched.map((i) => became(i, r.ops, r.before, r.board, rank)).join(", ")),
    );
  }
  out.push(`${name}: ${parts.join("; ") || "nothing changed"}`);
  if (r.kept.length) out.push(`still open, so still on the map: ${[...new Set(r.kept)].map((i) => `[${i}]`).join(" ")}`);
  const fell = [...now].filter(([i, f]) => f.sure === "shaken" && was.get(i)?.sure !== "shaken");
  if (fell.length)
    out.push("now shaken: " + fell.map(([i, f]) => `[${i}] ${r.board.things.get(i)!.text} (rested on [${f.because}])`).join("; "));
  if (r.long.length)
    out.push(
      `long at a glance: ${r.long.map((i) => `[${i}]`).join(" ")}. People see the first few words: edit name: few words // the rest`,
    );
  for (const s of r.slips) out.push(`✗ ${s.line ? `line ${s.line}, ` : ""}"${s.text.slice(0, 60)}": ${s.slip}`);
  if (r.behind) out.push(`(${name}/board.md, the copy in words, couldn't be written: ${r.behind}. The board itself has everything.)`);
  // (something may have been said about a thing just before it changed: then it counts as heard, so it has to be heard)
  const w = sparks(r.board, people),
    missed = by && !people.includes(by) ? sparks(r.before, people).filter((s) => !on[s.id] && !w.some((x) => x.id === s.id)) : [];
  if (missed.length)
    out.push(
      "said there before you wrote, in case you haven't seen it (answer it if this doesn't):",
      ...missed.map((s) => "  " + spark(r.before, s)),
    );
  const ties = r.ops.flatMap((x) =>
    (x.op === "link" && r.board.links.some((l) => l.from === x.from && l.to === x.to)) || x.op === "unlink"
      ? [
          x.op === "unlink"
            ? `[${x.from}] and [${x.to}] no longer tied`
            : `[${x.from}] ${x.way ? "→" : "–"} [${x.to}]${x.word ? ": " + x.word : ""}`,
        ]
      : [],
  );
  if (ties.length) out.push("tied: " + ties.slice(0, 10).join("; ") + (ties.length > 10 ? " …" : ""));
  // (a line cited by its number is easily the wrong one: this is what it says)
  const cited = r.ops.flatMap((x) =>
    (x.op === "add" || x.op === "set") && x.src && r.board.things.has(x.id)
      ? x.src.flatMap((s) =>
          s.t === "file" && s.line ? [`[${x.id}] ${srcShort(s)} says: ${quote(s).slice(0, 100) || "nothing, it's an empty line"}`] : [],
        )
      : [],
  );
  if (cited.length) out.push(...cited.slice(0, 12), ...(cited.length > 12 ? [`… and ${cited.length - 12} more: board read name`] : []));
  // (so is a line of a code: also where what points into one ends up, once that has changed)
  const aims = [...r.board.things.values()].flatMap((t) => {
    const at = linesOf(r.board, t);
    if (
      !at ||
      !r.ops.some(
        (x) => (x.op === "add" || x.op === "set") && ((x.id === t.id && x.lines) || (x.op === "set" && x.id === at.of.id && x.body)),
      )
    )
      return [];
    return [`[${t.id}] points at ${atLines(at.lines)}: ${at.text.slice(0, 80) || "an empty line"}`];
  });
  if (aims.length) out.push(...aims.slice(0, 12), ...(aims.length > 12 ? [`… and ${aims.length - 12} more`] : []));
  // (whoever drew it may have no eyes for it)
  const shown = [...made, ...touched].filter((i) => r.ops.some((x) => "id" in x && x.id === i && "body" in x && x.body));
  for (const i of shown) {
    const y = r.board.things.get(i)!.body;
    if (y?.t === "svg") out.push(...flaws(y).map((f) => `[${i}] ${f}`));
  }
  // (people take in a picture at a glance, and a list of words hardly ever)
  const live = [...r.board.things.values()].filter((t) => t.state !== "dropped");
  if (made.length > 3 && !shown.length && live.filter((t) => t.body).length * 8 < live.length)
    out.push("all of it in words: would a drawing say one of these at a glance? An svg fence under it does it, or a picture.");
  const pages = [...made, ...touched].filter(
    (i) => r.board.things.get(i)!.body?.t === "html" && r.ops.some((x) => "id" in x && x.id === i && "body" in x && x.body),
  );
  return { out, pages };
}
/** what came of running a page once */
export const ranSo = (p: { id: string; path?: string; wrong: string[]; note?: string; pressed: number }) =>
  `[${p.id}] runs${p.pressed ? ` (${plural(p.pressed, "button")} pressed)` : ""}${p.path ? ": " + p.path : ""}` +
  p.wrong.map((w) => `\n  ✗ ${w}`).join("") +
  (p.note ? `\n  ${p.note}` : "");
export const summed = (r: Written, out: string[]): Told => ({
  text: out.join("\n"),
  ok: !r.slips.length,
  made: r.made,
  ops: r.ops.length,
  slips: r.slips.map(({ text, slip }) => ({ text, slip })),
  to: r.ops.flatMap((x) => ((x.op === "add" || x.op === "set") && x.to ? [x.to] : []))[0],
  board: r.board,
});
