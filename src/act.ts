// Writing on a board of this Mac, and telling the author what came of it.
import { sparks, type Board } from "./core.ts";
import { spark } from "./read.ts";
import { config, quote, taken, untake, write, type Who } from "./store.ts";
import { ranSo, summed, tell, type Told } from "./told.ts";

export type { Told };
export async function put(
  name: string,
  text: string,
  who: Who,
  o: { under?: string; strict?: boolean; plain?: boolean; shut?: boolean } = {},
): Promise<Told> {
  const r = write(name, text, who, o),
    on = taken(name),
    people = config().people,
    { out, pages } = tell(name, r, who.by, { people, quote, on }),
    w = sparks(r.board, people);
  // (a session that has answered a spark is done with it; the Claude started for one is done when it ends)
  if (who.s !== "page" && !who.s?.startsWith("tidy-")) {
    for (const [i, by] of Object.entries(on)) if (by === who.by && !w.some((s) => s.id === i)) untake(name, i);
  }
  if (pages.length) {
    const { shoot } = await import("./look.ts");
    out.push(...(await shoot(name, pages)).map(ranSo));
  }
  return summed(r, out);
}
/** What a person puts down reaches a busy agent with whatever it does next, unless someone is already on it. */
export function nudge(name: string, b: Board): string {
  const on = taken(name),
    w = sparks(b, config().people).filter((s) => !on[s.id]);
  return w.length ? "\nWaiting for you:\n" + w.map((s) => "  " + spark(b, s)).join("\n") : "";
}
