// The board's tools for a Claude that has nothing else: no shell, no files, no web. mcp.ts hands them to one started on this Mac, and the
// page itself to the one it asks when it lives in a Claude Artifact.
import { firmness, saidOf, type Board, type Source, type Who } from "./core.ts";
import { find, meant, search } from "./lang.ts";
import { closeUp, outline } from "./read.ts";
import type { Told } from "./told.ts";

const S = (description: string) => ({ type: "string", description }),
  N = (description: string) => ({ type: "integer", description });
export const TOOLS = [
  {
    name: "read",
    description:
      "One thing and all that bears on it, with its picture if it has one; or without a name the whole board in words, what stands out first.",
    inputSchema: {
      type: "object",
      properties: {
        name: S("a thing's name, or words only it has"),
        words: N("about how many words to spend; 400 when left out"),
        page: { type: "boolean", description: "with the code of its page, to make a new version from" },
      },
    },
  },
  {
    name: "find",
    description: "Things on the board with these words, and who or what is known here by them.",
    inputSchema: { type: "object", properties: { words: S("words to look for") }, required: ["words"] },
  },
  {
    name: "look",
    description: "A picture of the board, or of one thing with what grew from it; of a page, by its name.",
    inputSchema: { type: "object", properties: { name: S("a thing's name; leave out for the whole board") } },
  },
  {
    name: "write",
    description:
      "Change the board, or put lines on it: one thought per line, indented under what it grew from; or edit, settle, say, fold, done, raise, lower, move, link, page, one to a line.",
    inputSchema: { type: "object", properties: { lines: S("the lines"), near: S("the thing they grow from") }, required: ["lines"] },
  },
  {
    name: "try",
    description:
      "Put a small working page on the board, or a new version in the place of one of your own. It is run once and you're told what broke.",
    inputSchema: {
      type: "object",
      properties: {
        what: S("a few words that say what it is, or the name of a page that's already there"),
        near: S("the thing it grows from"),
        html: S("the page: one HTML fragment with its style and script inside"),
        width: N("240 to 900"),
        height: N("160 to 900"),
      },
      required: ["what", "html", "width", "height"],
    },
  },
];

/** a board, for whoever is to use the tools on it */
export interface Desk {
  board(): Board;
  people: string[];
  by: string;
  quote: (s: Source) => string;
  put(lines: string, near?: string): Promise<Told>;
}
/** Use one of them (all but `look`, which needs a screen). `picture` is the file of the picture it asked to read. */
export async function use(d: Desk, tool: string, a: any): Promise<{ text: string; picture?: string; bad?: boolean }> {
  const str = (k: string) => {
    if (typeof a?.[k] !== "string" || !a[k].trim()) throw new Error(`${tool} needs ${k}`);
    return a[k] as string;
  };
  if (tool === "read") {
    const board = d.board();
    if (!a?.name) return { text: outline(board, { max: Math.min(3000, a?.words || 400), people: d.people }).text || "an empty board" };
    const id = named(board, str("name")),
      said = saidOf(
        board,
        str("name")
          .trim()
          .replace(/^\[|\]$/g, "")
          .toLowerCase(),
      )?.said,
      y = said ? said.body : board.things.get(id)!.body;
    return {
      text: said
        ? `${said.by}: ${said.text}${said.more ? " // " + said.more : ""}   [${said.id}], behind [${id}]`
        : closeUp(board, id, undefined, d.people, d.quote, a.page === true),
      ...(y?.t === "image" && { picture: y.file }),
    };
  }
  if (tool === "find") {
    const board = d.board(),
      sure = firmness(board);
    return {
      text:
        [
          ...search(board, str("words"))
            .slice(0, 12)
            .map(
              (t) => `[${t.id}] ${t.text}${t.more ? " // " + t.more : ""} (${sure.get(t.id)!.sure}${t.parent ? `, in [${t.parent}]` : ""})`,
            ),
          ...whoHas(board, str("words"))
            .slice(0, 20)
            .map((w) => meant([w])),
        ].join("\n") || "nothing with those words",
    };
  }
  if (tool === "write") {
    const r = await d.put(str("lines"), a.near || undefined);
    return { text: r.text, ...(!r.ok && !r.ops && { bad: true }) };
  }
  if (tool === "try") {
    const html = str("html"),
      w = Math.min(900, Math.max(240, a.width | 0)),
      h = Math.min(900, Math.max(160, a.height | 0)),
      what = str("what").replace(/\s+/g, " ").trim(),
      old = d.board().things.get(what.replace(/^\[|\]$/g, "").toLowerCase());
    if (old && (old.by !== d.by || old.body?.t !== "html"))
      throw new Error(`[${old.id}] isn't a page of yours; give this one words of its own`);
    if (html.length > 150_000) throw new Error("too long: keep a page under 150,000 characters");
    let ticks = "```";
    while (html.includes(ticks)) ticks += "`";
    const r = await d.put(`${old ? `edit ${old.id}:` : `try ${what}`}\n${ticks}html ${w}x${h}\n${html}\n${ticks}`, a.near || undefined);
    return { text: r.text.replace(/^(\[[^\]]+\] runs(?: \([^)]*\))?): .*$/gm, "$1"), ...(!r.ops && { bad: true }) };
  }
  throw new Error(`no tool called ${tool}`);
}
/** the names with all of these words in them, or in what is said about them */
export const whoHas = (board: Board, words: string): Who[] => {
  const l = words.toLowerCase().split(/\s+/).filter(Boolean);
  return [...board.whos.values()].filter((w) => {
    const s = [w.id, w.name, w.more, ...(w.aka ?? [])].join(" ").toLowerCase();
    return l.every((x) => s.includes(x));
  });
};
export function named(board: Board, ref: string): string {
  const f = find(board, ref);
  if ("slip" in f) throw new Error(f.slip);
  return f.id;
}
