// When a spark lands and no session is listening, the page's server starts the installed Claude to answer it, right where it was dropped.
// That Claude has the board's tools (mcp.ts) and nothing else, and it runs on the person's own subscription login, never on an API key.
import { appendFileSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { sparks } from "./core.ts";
import { BRIEF, REST, TIDY, TIDYING, toAnswer, waitingAt, whatToTidy } from "./brief.ts";
import { boards, config, drawIn, listeners, load, root, take, taken, untake } from "./store.ts";

/** How much of the week's usage is spent, as far as this Mac knows: the highest of the newest readings. Null when nothing says. */
export function spent(dir = join(homedir(), ".claude/rate-limits"), now = Date.now()): number | null {
  try {
    const used = readdirSync(dir)
      .map((f) => join(dir, f))
      .filter((f) => now - statSync(f).mtimeMs < 3 * 36e5)
      .flatMap((f) => {
        try {
          const w = JSON.parse(readFileSync(f, "utf8"))?.rate_limits?.seven_day;
          return typeof w?.used_percentage === "number" && w.resets_at * 1000 > now ? [w.used_percentage as number] : [];
        } catch {
          return [];
        }
      });
    return used.length ? Math.max(...used) : null;
  } catch {
    return null;
  }
}

export interface Run {
  at: number;
  board: string;
  spark: string;
  ms: number;
  ok: boolean;
  why?: string;
  cost?: number;
  turns?: number;
  model?: string;
}
const note = (r: Run) => {
  try {
    appendFileSync(join(root(), "answers.jsonl"), JSON.stringify(r) + "\n");
  } catch {}
};
const isWaiting = (name: string, id: string) => sparks(load(name).board, config().people).some((s) => s.id === id);

export { TIDY, TIDYING };
interface Ask {
  ask: string;
  system: string;
  /** what it is busy with, for whoever watches */ on: string[];
  env?: Record<string, string>;
}
type Opts = { model?: string; effort?: string; claude?: string; limit?: number };
/** Start the installed Claude on one board, with the board's tools and nothing else, and wait until it is done. */
async function start(
  name: string,
  a: Ask,
  o: Opts,
): Promise<{ late: boolean; said: string; cost?: number; turns?: number; model: string }> {
  const model = o.model ?? config().model,
    bin = o.claude ?? Bun.which("claude") ?? join(homedir(), ".local/bin/claude"),
    room = join(root(), ".answers");
  mkdirSync(room, { recursive: true });
  // (no key, and nothing of the session that happened to start the server)
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC_|CLAUDE)/.test(k) || k === "CLAUDE_CODE_OAUTH_TOKEN"),
  ) as Record<string, string>;
  const tools = JSON.stringify({
    mcpServers: {
      board: {
        command: process.execPath,
        args: [resolve(import.meta.dir, "cli.ts"), "mcp"],
        env: { BOARD: name, BOARD_HOME: root(), BOARD_AS: "claude", ...a.env },
      },
    },
  });
  const p = Bun.spawn(
    [
      bin,
      "-p",
      "--restricted",
      "--tools",
      "",
      "--strict-mcp-config",
      "--mcp-config",
      tools,
      "--allowedTools",
      "mcp__board",
      "--permission-mode",
      "dontAsk",
      "--setting-sources",
      "",
      "--disable-slash-commands",
      "--no-session-persistence",
      "--model",
      model,
      ...(o.effort ? ["--effort", o.effort] : []),
      "--output-format",
      "json",
      "--system-prompt",
      a.system,
    ],
    { cwd: room, env, stdin: new Blob([a.ask]), stdout: "pipe", stderr: "pipe" },
  );
  let late = false;
  const kill = setTimeout(
      () => {
        late = true;
        p.kill();
      },
      o.limit ?? 6 * 6e4,
    ),
    hold = setInterval(() => take(name, a.on, "claude"), 20_000);
  const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
  await p.exited;
  clearTimeout(kill);
  clearInterval(hold);
  let j: any = {};
  try {
    j = JSON.parse(out);
  } catch {}
  return {
    late,
    said:
      String(j.result ?? err ?? "")
        .trim()
        .slice(-300) || `it ended with ${p.exitCode}`,
    cost: j.total_cost_usd,
    turns: j.num_turns,
    model,
  };
}

/** Start one Claude for one spark, and say how it went. */
export async function answer(name: string, id: string, o: Opts = {}): Promise<Run> {
  const t0 = Date.now(),
    { board } = load(name),
    cfg = config(),
    // (all that is said there and still waits, in one go)
    t = sparks(board, cfg.people).find((s) => s.id === id)!.t,
    all = waitingAt(board, cfg.people, t.id),
    ask = toAnswer(name, board, cfg.people, all);
  const { late, said, ...did } = await start(
      name,
      { ask, system: BRIEF, on: all.map((s) => s.id), env: { BOARD_ON: all.map((s) => s.id).join(" ") } },
      o,
    ),
    ok = !isWaiting(name, id),
    r: Run = {
      at: t0,
      board: name,
      spark: id,
      ms: Date.now() - t0,
      ok,
      ...(!ok && { why: late ? "it took too long" : said }),
      ...did,
    };
  note(r);
  return r;
}

/** a board in full, or one branch of it, for whoever is to tidy it */
export const toTidy = (name: string, id?: string): string => whatToTidy(name, load(name).board, config().people, id);
export async function tidy(name: string, id?: string, o: Opts = {}): Promise<Run> {
  const t0 = Date.now(),
    before = load(name).log.length,
    // (all it writes carries one mark, so it can be taken back in one go)
    s = "tidy-" + t0.toString(36);
  take(name, [TIDYING], "claude");
  try {
    const { late, said, ...did } = await start(
        name,
        { ask: toTidy(name, id), system: TIDY + REST, on: [TIDYING], env: { BOARD_S: s } },
        { limit: 8 * 6e4, ...o },
      ),
      ok = load(name)
        .log.slice(before)
        .some((e) => e.s === s);
    // (what was in between has gone behind something, and what stood around it comes nearer)
    if (ok && !id) drawIn(name, { by: "claude", s });
    const r: Run = {
      at: t0,
      board: name,
      spark: id ? `${TIDYING} ${id}` : TIDYING,
      ms: Date.now() - t0,
      ok,
      ...(!ok && { why: late ? "it took too long" : said }),
      ...did,
    };
    note(r);
    return r;
  } finally {
    // (one that fails at once must still have been seen by the pages, which look twice a second)
    await Bun.sleep(Math.max(0, t0 + 1500 - Date.now()));
    untake(name, TIDYING);
  }
}

/** Watch every board. A few answers side by side, only on maps where nobody listens, and never into the last of the week's usage. */
export function answering(
  o: { every?: number; claude?: string; patience?: number; atOnce?: number; spent?: () => number | null } = {},
): () => void {
  const tries = new Map<string, number>(),
    sizes = new Map<string, { at: number; of: Map<string, { ids: string[]; at: number }> }>();
  let busy = 0;
  const run = async (b: string, ids: string[]) => {
    const id = ids[0];
    busy++;
    try {
      await answer(b, id, { claude: o.claude });
    } catch (e: any) {
      note({ at: Date.now(), board: b, spark: id, ms: 0, ok: false, why: e.message });
    } finally {
      busy--;
      for (const i of ids) untake(b, i);
      sizes.delete(b);
    }
  };
  const tick = () => {
    const most = o.atOnce ?? 3;
    if (busy >= most) return;
    const cfg = config();
    if (!cfg.answer) return;
    let used: number | null | undefined;
    for (const b of boards()) {
      if (sizes.get(b.name)?.at !== b.at) {
        // (what waits at one thing is taken up together)
        const of = new Map<string, { ids: string[]; at: number }>();
        for (const s of sparks(load(b.name).board, cfg.people)) {
          const x = of.get(s.t.id) ?? { ids: [], at: 0 };
          of.set(s.t.id, { ids: [...x.ids, s.id], at: Math.max(x.at, (s.said ?? s.t).at) });
        }
        sizes.set(b.name, { at: b.at, of });
      }
      const { of } = sizes.get(b.name)!;
      if (!of.size || listeners(b.name).length) continue;
      const on = taken(b.name);
      for (const { ids, at } of of.values()) {
        const k = b.name + "/" + ids.at(-1);
        if (busy >= most) return;
        if (ids.some((i) => on[i]) || (tries.get(k) ?? 0) >= 2) continue;
        // (a breath, for whoever is about to listen, and for a second thought that follows the first)
        if (Date.now() - at < (o.patience ?? 2500)) continue;
        used ??= (o.spent ?? spent)();
        if (used !== null && used >= cfg.stopAt) return;
        tries.set(k, (tries.get(k) ?? 0) + 1);
        take(b.name, ids, "claude");
        void run(b.name, ids);
      }
    }
  };
  const t = setInterval(() => {
    try {
      tick();
    } catch (e) {
      console.error(e);
    }
  }, o.every ?? 1000);
  return () => clearInterval(t);
}
/** whether a spark left now would be answered here, and if not, why */
export function ready(): "" | "off" | "spent" {
  const c = config();
  if (!c.answer) return "off";
  const u = spent();
  return u !== null && u >= c.stopAt ? "spent" : "";
}
