// What stands out. Weight is what a thing is worth on this board: it sets its size. Heat is how lately it was worked on: it
// moves the ground under it. Together they are the landscape an agent reads first, and the one a person sees.
import { asked, childrenOf, firmness, past, path, sheets, trunk, view, waiting, type Board } from "./core.ts";

export interface Ground {
  weight: number;
  heat: number;
  /** weight and heat together */ up: number;
  /** 0 to 4 */ tier: number;
  why: string[];
  /** put to a person and still open: "For you" stands over it */ put?: true;
  /** it has had its time. 1: decided, and what it shows is drawn small. 2: dropped, and only its words are on the map */ past?: 1 | 2;
}
const DEPTH = [1.5, 0.75, 0.35],
  KIND: Record<string, number> = { ask: 0.35, so: 0.35, for: -0.2, against: -0.2, note: -0.15, fact: -0.1 },
  STEP = [0.4, 0.95, 1.65, 2.45];

/** the names a thing mentions in its own words: "like [paper], but calmer" ties the two together */
export const mentions = (b: Board, id: string): string[] => [
  ...new Set(
    [...b.things.get(id)!.text.matchAll(/\[([^\]\s]{1,32})\]/g)].map((m) => m[1].toLowerCase()).filter((x) => x !== id && b.things.has(x)),
  ),
];
/** every tie on the board that isn't parent and child, once each */
export function ties(b: Board): { a: string; z: string; word: string; way: boolean; rests: boolean }[] {
  const out: { a: string; z: string; word: string; way: boolean; rests: boolean }[] = [],
    had = new Set<string>(),
    key = (a: string, z: string) => (a < z ? a + "\n" + z : z + "\n" + a);
  const add = (a: string, z: string, word: string, way: boolean, rests: boolean) => {
    const k = key(a, z);
    if (had.has(k) || !b.things.has(a) || !b.things.has(z) || a === z) return;
    had.add(k);
    if (b.things.get(a)!.parent === z || b.things.get(z)!.parent === a) {
      if (!word) return;
    }
    out.push({ a, z, word, way, rests });
  };
  for (const l of b.links) add(l.from, l.to, l.word, l.way, false);
  for (const t of b.things.values()) {
    for (const r of t.rests) add(t.id, r, "", false, true);
    for (const m of mentions(b, t.id)) add(t.id, m, "", false, false);
  }
  return out;
}

/** All of a board, each thing as it stands on its own page; or with `leaf` what that page shows, the lines of other pages among it. */
export function ground(b: Board, people: string[] = [], leaf?: string): Map<string, Ground> {
  const at = sheets(b, leaf),
    shown = leaf === undefined ? b : view(b, leaf),
    kids = childrenOf(b),
    wait = new Set(waiting(b, people).map((t) => t.id)),
    sure = firmness(b),
    yours = new Set(asked(b, sure).map((t) => t.id)),
    old = past(b, sure, leaf),
    /** the pages where something waits for a person */ calls = new Set([...yours].map((id) => at.get(id)!)),
    deg = new Map<string, number>(),
    out = new Map<string, Ground>();
  for (const t of ties(b)) {
    deg.set(t.a, (deg.get(t.a) ?? 0) + 1);
    deg.set(t.z, (deg.get(t.z) ?? 0) + 1);
  }
  const warm = new Map<string, number>(); // (work on a thing warms what it hangs from)
  for (const t of b.things.values()) {
    let h = Math.exp(-(b.n - 1 - t.n) / 3);
    for (const i of path(b, t.id)) {
      if ((warm.get(i) ?? 0) < h) warm.set(i, h);
      h *= 0.55;
    }
  }
  for (const { id, holds } of shown.things.values()) {
    const t = b.things.get(id)!,
      why: string[] = [],
      p = trunk(b, t.id, leaf),
      d = p.length - 1,
      k = kids(t.id).filter((x) => x.state !== "dropped").length,
      n = deg.get(t.id) ?? 0;
    let w = (DEPTH[d] ?? 0) + (KIND[t.kind] ?? 0) + t.lift * 0.8 + Math.min(0.9, k * 0.16) + Math.min(1, n * 0.2);
    if (t.lift > 0) why.push("raised");
    if (t.lift < 0) why.push("lowered");
    if (k > 3) why.push(`${k} under it`);
    if (n > 1) why.push(`${n} ties`);
    if (people.includes(t.by)) {
      w += 0.4;
      why.push(t.by + "'s");
    }
    if (wait.has(t.id)) {
      w += 0.6;
      why.push("waiting");
    }
    if (yours.has(t.id)) {
      w += 1;
      why.push("for " + t.to);
    } else if (holds !== undefined && calls.has(t.id)) {
      w += 0.6;
      why.push("something waits on its page");
    }
    // (what is decided steps back, so what is still open can stand out)
    if (old.has(t.id) || (t.kind === "ask" && sure.get(t.id)!.sure === "settled") || (t.kind === "do" && t.state === "settled")) {
      w -= 0.6;
      why.push("decided");
    }
    const gone = p.some((i) => b.things.get(i)!.state === "dropped");
    if (gone) w = Math.min(w * 0.2, 0.3);
    const heat = gone ? 0 : (warm.get(t.id) ?? 0);
    if (heat > 0.5) why.push("just now");
    out.set(t.id, {
      weight: w,
      heat,
      up: Math.max(0, w) + heat * 0.7,
      // (the line of a page is the door to it, so it can always be read)
      tier: Math.max(holds !== undefined && !gone ? 1 : 0, STEP.filter((s) => w >= s).length),
      why,
      ...(yours.has(t.id) && { put: true as const }),
      ...((gone || old.has(t.id)) && { past: gone ? 2 : 1 }),
    });
  }
  // (a few high points, most things low: when everything is large, nothing stands out)
  const pages = new Map<string, [string, Ground][]>();
  for (const x of [...out].sort((x, y) => y[1].weight - x[1].weight)) {
    const l = leaf ?? at.get(x[0])!;
    pages.get(l)?.push(x) ?? pages.set(l, [x]);
  }
  for (const high of pages.values())
    for (const [tier, most] of [
      [4, 2],
      [3, 3 + Math.floor(high.length / 25)],
    ] as const)
      for (const [, g] of high.filter(([, g]) => g.tier === tier).slice(most)) g.tier--;
  return out;
}
