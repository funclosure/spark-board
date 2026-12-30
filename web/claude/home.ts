// Where a board is kept when the page lives in a Claude Artifact: in the artifact's own database, private to whoever owns it.
// Claude is in the page too: it takes up a spark with the board's tools (src/tools.ts), on the account of whoever left it.
//
//   boards/<name>              what the board is, and where it stands in words (for a Claude who only reads)
//   boards/<name>/log/<id>     one entry each, only ever added to. The truth; everything else can be made again from it
//   boards/<name>/in/<any>     lines in the board's language, from a Claude in a chat or a terminal. The page puts them on the map and says what came of it
//   boards/<name>/on/<spark>   who is on a spark right now. It lapses by itself
//   boards/<name>/pose/<make>  how a little page looks at rest
//   data/users/<you>/<name>    how far you have read
import { BRIEF, picturesOf, REST, TIDY, TIDYING, toAnswer, whatToTidy } from "../../src/brief.ts";
import { asked, firmness, replay, sparks, stamp, type Board, type Body, type Entry, type Spark } from "../../src/core.ts";
import { compile, SHUT } from "../../src/lang.ts";
import { closer, pageSize } from "../../src/map.ts";
import { move, MOVES, newId, No, sound, takeBack, type Move } from "../../src/moves.ts";
import { outline } from "../../src/read.ts";
import { ranSo, summed, tell, type Told } from "../../src/told.ts";
import { TOOLS, use, type Desk } from "../../src/tools.ts";
import type { Heard, Home } from "../home.ts";
import { posed, sealed, tryOut } from "./frames.ts";

const nap = (ms: number) => new Promise<null>((r) => setTimeout(r, ms, null)),
  /** (what isn't there answers late, or never) */
  within = <T>(p: Promise<T> | undefined, ms: number): Promise<T | null> => (p ? Promise.race([p.catch(() => null), nap(ms)]) : nap(0)),
  C = (window as any).claude,
  ask = (what: string, ms: number): Promise<any> => within(C?.use?.(what), ms),
  /** kept on this device only, for comfort: it may be missing, and nothing depends on it */
  own = {
    get: (k: string) => {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    },
    set: (k: string, v: string | null) => {
      try {
        v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
      } catch {}
    },
  };

const db = await ask("db", 20_000),
  samples = ask("sample", 70_000),
  stores = ask("assets", 70_000),
  users = ask("user", 70_000),
  rooms = ask("room", 70_000);

// ---- which board
const NAME = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,60}$/u,
  /** a name as the database takes it: plain letters, the others by their number */
  key = (s: string) => {
    const k = [...s].map((c) => (/[A-Za-z0-9_.@+-]/.test(c) ? c : `~${c.codePointAt(0)!.toString(36)}~`)).join("");
    return k.length < 180 ? k : k.slice(0, 150) + "-" + [...k].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
  };
interface About {
  name: string;
  at: number;
  n: number;
  yours: number;
}
let all: About[] = [];
const listed = (s: any) =>
  s.docs.flatMap((d: any) => {
    const a = d.data();
    return typeof a?.name === "string" && NAME.test(a.name) && key(a.name) === d.id
      ? [{ name: a.name, at: +a.at || 0, n: +a.n || 0, yours: +a.yours || 0 }]
      : [];
  }) as About[];
/** the address says which board, and after a stroke which page of it */
const part = (n: 0 | 1) => {
    const h = location.hash.slice(1),
      i = h.indexOf("/");
    try {
      return decodeURIComponent(n ? (i < 0 ? "" : h.slice(i + 1)) : i < 0 ? h : h.slice(0, i));
    } catch {
      return "";
    }
  },
  inHash = () => (NAME.test(part(0)) ? part(0) : "");
if (db) all = listed((await within(db.collection("boards").get(), 8000)) ?? { docs: [] });
const newest = [...all].sort((a, b) => b.at - a.at)[0]?.name,
  last = own.get("board:last"),
  name = inHash() || (last && (!all.length || all.some((b) => b.name === last)) ? last : "") || newest || "board",
  here = `boards/${key(name)}`;
own.set("board:last", name);
addEventListener("hashchange", () => {
  const h = inHash();
  if (h && h !== name) go(h);
});
function go(b: string) {
  own.set("board:last", b);
  if (inHash() !== b) history.replaceState(history.state, "", "#" + encodeURIComponent(b));
  location.reload();
}

// ---- the log
const people = ["you"],
  me = { by: "you" };
let hear: (d: Heard) => void = () => {},
  lost: (is: boolean) => void = () => {},
  log: Entry[] = [],
  now: Board | null = null,
  opened = false,
  seenAt = -1,
  ears = "",
  gone = false;
const got = new Map<string, Entry>(),
  board = () => (now ??= replay(log)),
  sorted = () => [...got.values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
/** what has come in since the page was last told */
function pass() {
  const next = sorted(),
    grew = next.length >= log.length && log.every((e, i) => e.id === next[i].id),
    more = next.slice(log.length);
  if (opened && grew && !more.length) return;
  log = next;
  now = null;
  if (opened && grew) hear({ more });
  else {
    hear({ all: log, people, seen: seenAt < 0 ? null : { n: log.filter((e) => e.at <= seenAt).length }, ears, on: taken() });
    opened = true;
  }
  later();
}
const WHY: Record<string, string> = {
  quota_exceeded: "This board's room is full, so that wasn't kept.",
  resource_exhausted: "That was a lot at once. Try again in a moment.",
  revoked: "This page can't write to the board any more. Open it again.",
  not_granted: "You can look at this board, but not write on it.",
  invalid_argument: "You can look at this board, but not write on it.",
};
const why = (e: any) => (e?.code ? (WHY[e.code] ?? "The board can't be reached. Your words are still here.") : (e?.message ?? String(e)));
/** One entry more. It's on the map at once, and taken off again when it can't be kept */
async function keep(e: Entry): Promise<Entry> {
  if (!db) throw new No("This page can't keep a board here. Open it on claude.ai, signed in.");
  e = { ...e, at: Math.max(Date.now(), (log.at(-1)?.at ?? 0) + 1) };
  const size = new Blob([JSON.stringify(e)]).size;
  if (size > 250_000) throw new No(`that is too large to keep: ${Math.round(size / 1000)} KB, and one change can hold 250`);
  got.set(e.id, e);
  pass();
  const kept = db.doc(`${here}/log/${key(e.id)}`).set(e);
  try {
    // (without a connection it stays on its way: it's said, and it goes when it can)
    if ((await Promise.race([kept.then(() => true), nap(8000)])) === null) {
      lost(true);
      kept.then(
        () => lost(false),
        () => drop(e),
      );
    }
  } catch (x) {
    drop(e);
    throw x;
  }
  return e;
}
function drop(e: Entry) {
  got.delete(e.id);
  pass();
}
let ready = () => {},
  line: Promise<unknown> = db ? new Promise<void>((r) => (ready = r)) : Promise.resolve();
/** one change after the other, each made on what the last one left, and none before the board is there */
const turn = <T>(f: () => Promise<T> | T): Promise<T> => {
  const p = line.then(f);
  line = p.catch(() => {});
  return p;
};
function fits(ops: Entry["ops"], e: Entry) {
  if (replay([...log, e]).lost.some((l) => l.entry === e.id)) throw new No("that is no longer on the board", 409);
  return ops;
}

// ---- the board in words, and what it is: for the list of boards, and for a Claude who reads it from outside
let telling = 0;
function later() {
  clearTimeout(telling);
  telling = window.setTimeout(() => void about(), 1500);
}
let said = "";
async function about() {
  if (!db || !log.length || gone) return;
  const b = board(),
    sure = firmness(b),
    a = {
      name,
      at: log.at(-1)!.at,
      n: log.length,
      things: b.things.size,
      yours: asked(b, sure).filter((t) => people.includes(t.to!)).length,
      words: outline(b, { max: 3000, people }).text,
    },
    s = JSON.stringify(a);
  // (another page that is open on it says the same, and one of them is enough)
  if (s === said || all.find((x) => x.name === name)?.n === log.length) return;
  said = s;
  await db
    .doc(here)
    .set(a)
    .catch(() => {});
}

// ---- who is on what
const TAB = newId(),
  HOLD = 70_000,
  ons = new Map<string, { id: string; by: string; until: number }>(),
  taken = () => Object.fromEntries([...ons.values()].filter((o) => o.until > Date.now()).map((o) => [o.id, o.by]));
let onWas = "{}";
function passOn() {
  const s = JSON.stringify(taken()) + ears;
  if (s === onWas || !opened) return;
  onWas = s;
  hear({ on: taken(), ears });
}
/** Take these up, so that no other page does. False when another has */
async function take(ids: string[]): Promise<boolean> {
  for (const id of ids) {
    const o = { id, by: "claude", until: Date.now() + HOLD },
      r = await db.doc(`${here}/on/${key(id)}`).acquire({ holder: TAB, ttlMs: HOLD - 10_000, data: o });
    if (!r.acquired) return false;
    ons.set(key(id), o);
  }
  passOn();
  return true;
}
const untake = (ids: string[]) => {
  for (const id of ids) {
    ons.delete(key(id));
    db.doc(`${here}/on/${key(id)}`)
      .delete()
      .catch(() => {});
  }
  passOn();
};

// ---- writing in the board's language
/** pictures that came with the lines, by the names the lines call them: each is one of the artifact's own files */
async function broughtAlong(l: unknown): Promise<Map<string, Body>> {
  const out = new Map<string, Body>();
  if (l && typeof l === "object")
    await Promise.all(
      Object.entries(l)
        .slice(0, 24)
        .map(async ([as, id]) => {
          if (typeof id !== "string" || !/^[\w-]{1,200}$/.test(id)) return;
          try {
            const { width: w, height: h } = await createImageBitmap(await (await fetch(home.file(id))).blob());
            out.set(as, { t: "image", file: id, w, h });
          } catch {}
        }),
    );
  return out;
}
async function put(
  lines: string,
  by: { by: string; s?: string; on?: string[] },
  under?: string,
  id = newId(),
  shown = new Map<string, Body>(),
): Promise<Told> {
  const { out, pages, r } = await turn(async () => {
    const before = replay(log),
      at = Date.now(),
      o = compile(replay(log), lines, { by: by.by, at }, { ...SHUT, people, on: by.on, image: (p) => shown.get(p) ?? null }, under);
    if (o.ops.length) await keep({ id, at, by: by.by, ...(by.s && { s: by.s }), ops: o.ops });
    const r = { ...o, before, board: o.ops.length ? board() : before };
    return { ...tell(name, r, by.by, { people, quote: () => "", on: taken() }), r };
  });
  for (const p of pages) {
    const y = r.board.things.get(p)?.body;
    if (y?.t === "html") out.push(ranSo({ id: p, ...(await pose(p, y)) }));
  }
  return summed(r, out);
}

// ---- Claude, in the page
const more = `

Here, in this page
- On this board the person goes by the name "you". That is them, never yourself: you are "claude". "@you" puts a question to them.
- You have only a few turns: put all your lines in one "write", with the drawing in it, and make at most one page with "try".
- A picture that belongs to the spark is attached. You can't be shown any other.`;
let sample: any = null,
  refused = "";
/** the sparks this page has to do with: those left here, and those that were waiting when it was opened */
const mine = new Set<string>(),
  tries = new Map<string, number>();
let busy = 0,
  soon = 0;
function wake(ms = 1500) {
  clearTimeout(soon);
  soon = window.setTimeout(() => void takeUp(), ms);
}
async function takeUp() {
  if (!sample || refused || gone || !opened) return;
  const at = new Map<string, Spark[]>();
  for (const s of sparks(board(), people)) at.set(s.t.id, [...(at.get(s.t.id) ?? []), s]);
  for (const l of at.values()) {
    const ids = l.map((s) => s.id),
      k = ids.at(-1)!;
    if (busy > 1) return;
    if (!ids.some((i) => mine.has(i)) || ids.some((i) => taken()[i]) || (tries.get(k) ?? 0) > 0) continue;
    tries.set(k, 1);
    void answer(l).catch(() => {});
  }
}
const SAID: Record<string, string> = {
  rate_limited: "Claude can't answer right now: a limit was reached. Your spark is kept, and waits.",
  session_expired: "Sign in to Claude again, and it answers what waits here.",
  refused: "Claude didn't want to take that one up.",
};
async function ofClaude(
  on: string[],
  system: string,
  question: string,
  who: { by: string; s?: string; on?: string[] },
  files: string[] = [],
) {
  if (!(await take(on))) return;
  busy++;
  const hold = setInterval(() => void take(on).catch(() => {}), 25_000);
  try {
    const can = await sample.limits().catch(() => null),
      desk: Desk = { board, people, by: who.by, quote: () => "", put: (lines, near) => put(lines, who, near) },
      images: Blob[] = [];
    for (const f of can?.images ? files.slice(0, can.images.maxCount) : [])
      try {
        images.push(await (await fetch(home.file(f))).blob());
      } catch {}
    const tools = TOOLS.filter((t) => t.name !== "look").map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      async execute(a: unknown) {
        const r = await use(desk, t.name, a);
        if (r.bad) throw new Error(r.text);
        return r.picture ? `${r.text}\n(it shows a picture)` : r.text;
      },
    }));
    const o = { ...(images.length && { images }), modelTier: can?.modelTiers?.includes("inherit") ? "inherit" : "default" };
    if (can?.tools)
      await sample(
        [
          { role: "user", content: system + more },
          { role: "user", content: question },
        ],
        { ...o, tools },
      );
    else {
      // (an app that can't lend it tools yet: then what it says is written as it stands)
      const { text } = await sample(
        `${system}\n\n${question}\n\nYou have no tools here. Reply with nothing but the lines you would give to "write", beginning with "under name".`,
        { ...o, cache: false },
      );
      await put(text.replace(/^```\w*\n|\n```\s*$/g, ""), who);
    }
    own.set("board:claude", "yes");
  } catch (e: any) {
    if (/not_granted|disabled|removed|not_declared/.test(e?.code)) {
      refused = e.code;
      ears = "";
      own.set("board:claude", null);
      hear({ say: "Claude isn't allowed to answer here, so what you write is only kept. Open the page again to allow it." });
    } else if (e?.code !== "empty_completion")
      hear({ say: SAID[e?.code] ?? "Claude was cut off. Your spark is kept, and it tries again when you come back." });
    throw e;
  } finally {
    clearInterval(hold);
    busy--;
    untake(on);
  }
}
async function answer(l: Spark[]) {
  const files = picturesOf(board(), l).map((p) => p.file);
  try {
    await ofClaude(
      l.map((s) => s.id),
      BRIEF,
      toAnswer(name, board(), people, l, true),
      { by: "claude", s: "page", on: l.map((s) => s.id) },
      files,
    );
  } finally {
    wake();
  }
}
async function tidy(id?: string) {
  const s = "tidy-" + Date.now().toString(36);
  await ofClaude([TIDYING], TIDY + REST, whatToTidy(name, board(), people, id), { by: "claude", s });
  if (id || !log.some((e) => e.s === s)) return;
  // (what was in between has gone behind something, and what stood around it comes nearer)
  await turn(async () => {
    const ops = closer(log, people);
    if (ops.length) await keep({ id: newId(), at: 0, by: "claude", s, ops });
  });
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  // (one that was cut off while the phone slept is tried once more, now that someone is here)
  for (const [k, n] of tries) if (n === 1 && sparks(board(), people).some((s) => s.id === k) && !taken()[k]) tries.delete(k);
  wake();
});

// ---- what a Claude outside of this page left to be written
const reading = new Set<string>();
async function takeIn(id: string, d: any) {
  if (reading.has(id) || typeof d?.lines !== "string" || d.done) return;
  reading.add(id);
  try {
    const doc = db.doc(`${here}/in/${id}`),
      e = "in-" + id;
    if (!(await doc.acquire({ holder: TAB, ttlMs: 30_000 })).acquired) {
      // (another page has it. If that one was closed over it, it is this one's turn once the hold has run out)
      setTimeout(async () => {
        const s = await doc.get().catch(() => null);
        if (s?.exists) void takeIn(id, s.data());
      }, 31_000);
      return;
    }
    // (it speaks for itself, and never as one of the people)
    const by = typeof d.by === "string" && /^[\p{L}\p{N}_-]{1,30}$/u.test(d.by) && !people.includes(d.by) ? d.by : "claude",
      told = got.has(e)
        ? "it is on the board already"
        : (await put(d.lines, { by, s: "in" }, typeof d.under === "string" ? d.under : undefined, e, await broughtAlong(d.pictures))).text;
    await doc.update({ done: Date.now(), told: told.slice(0, 20_000) });
  } catch (x: any) {
    await db
      .doc(`${here}/in/${id}`)
      .update({ done: Date.now(), told: "✗ " + why(x) })
      .catch(() => {});
  } finally {
    reading.delete(id);
  }
}

// ---- little pages
const dark = () => {
    const t = document.documentElement.dataset.theme;
    return t ? t === "dark" : matchMedia("(prefers-color-scheme:dark)").matches;
  },
  poses = new Map<string, string>(),
  drawn = new Map<string, string>(),
  seeking = new Map<string, Promise<unknown>>();
type Page = Extract<Body, { t: "html" }>;
/** Run a page once, out of sight: what went wrong, and how it looks at rest */
async function pose(id: string, y: Page) {
  const { w, h } = pageSize(y),
    k = stamp(y),
    r = await tryOut(y.html, w, h, dark());
  if (r.svg && r.svg.length < 200_000) {
    poses.set(k, r.svg);
    db.doc(`${here}/pose/${key(k)}`)
      .set({ svg: r.svg })
      .catch(() => {});
    hear({ posed: [id] });
  }
  return r;
}
function seek(id: string, y: Page) {
  const k = stamp(y);
  if (poses.has(k) || seeking.has(k) || !db) return;
  seeking.set(
    k,
    within<any>(db.doc(`${here}/pose/${key(k)}`).get(), 10_000).then((d) => {
      const svg = d?.exists && d.data().svg;
      if (typeof svg !== "string") return pose(id, y);
      poses.set(k, svg);
      hear({ posed: [id] });
    }),
  );
}
const pageOf = (id: string, n: number): Page | null => {
  const html = (t?: { body?: Body }) => (t?.body?.t === "html" ? t.body : null),
    t = board().things.get(id);
  return t?.n === n ? html(t) : (html(replay(log.slice(0, n + 1)).things.get(id)) ?? html(t));
};

/** (only what may travel: no signs that don't show, and not too long) */
const plain = (s: string) => s.replace(/[\p{C}]+/gu, " ").slice(0, 300);
const pictures = new Map<string, Extract<Body, { t: "image" }>>();
export const home: Home = {
  name,
  async ask(what, data: any) {
    try {
      if ((MOVES as readonly string[]).includes(what)) {
        const back = await turn(async () => {
          const { ops, back } = move(board(), what as Move, data, (f) => pictures.get(String(f)) ?? null),
            e: Entry = { id: newId(), at: Date.now(), ...me, ops };
          fits(ops, e);
          await keep(e);
          return back;
        });
        if (what === "spark") {
          mine.add((back.said ?? back.id)!);
          wake();
        }
        return back;
      }
      if (what === "undo" || what === "untidy") {
        await turn(() => keep(takeBack(log, me, what === "untidy" ? { s: String(data?.s) } : undefined).undo));
        return {};
      }
      if (what === "tidy") {
        if (!sample || refused) return { error: "Claude isn't here to tidy it." };
        if (taken()[TIDYING]) return { error: "It's being tidied already" };
        void tidy(data?.id).catch(() => {});
        return {};
      }
      if (what === "seen") {
        home.bye(+data?.n || 0);
        return {};
      }
      return { error: "nothing here" };
    } catch (e) {
      return { error: why(e) };
    }
  },
  async picture(b) {
    const s = await stores;
    if (!s) return { error: "Pictures can't be kept here." };
    try {
      const size = await createImageBitmap(b),
        { id } = await s.upload(b);
      pictures.set(id, { t: "image", file: id, w: size.width, h: size.height });
      return { file: id };
    } catch (e) {
      return { error: why(e) };
    }
  },
  bye(n) {
    const at = log[n - 1]?.at;
    if (!at || at <= seenAt) return;
    seenAt = at;
    own.set("board:seen:" + name, String(at));
    void users
      .then(async (u) => {
        const id = await u?.id();
        if (id)
          await db
            ?.collection("data/users/" + id)
            .doc(key(name))
            .set({ at });
      })
      .catch(() => {});
  },
  // (in words that say what it is, since a Claude in a chat beside the page may be told of it with the next message)
  eyes(id, leaf) {
    const say = (id: string | null) => {
      const t = id ? board().things.get(id) : null;
      return t ? { name: t.id, says: plain(t.text) } : null;
    };
    void rooms.then((r) => r?.presence({ board: name, page: say(leaf), selected: say(id) })).catch(() => {});
  },
  boards: async () => all,
  go,
  leaf: () => (inHash() === name ? part(1) : ""),
  at: (leaf) => "#" + encodeURIComponent(name) + (leaf ? "/" + encodeURIComponent(leaf) : ""),
  live(h, l) {
    hear = h;
    lost = l;
    void open();
  },
  hush: () => void (gone = true),
  sure: () => opened,
  file: (f) => "/_blob/" + encodeURIComponent(f),
  dark,
  poster(id, k) {
    const svg = poses.get(k),
      d = dark(),
      as = k + d;
    if (!svg) {
      const y = board().things.get(id)?.body;
      if (y?.t === "html" && stamp(y) === k) seek(id, y);
      return "";
    }
    if (!drawn.has(as)) drawn.set(as, posed(svg, d));
    return drawn.get(as)!;
  },
  posed: async () => false,
  fill(f, id, n, on) {
    const y = pageOf(id, n);
    sealed(f, y?.html ?? "", on, dark());
  },
};

async function open() {
  if (!db) {
    hear({ all: [], people, seen: null, ears: "", on: {} });
    hear({ say: "Boards are kept with your Claude account. Open this page on claude.ai, signed in, to begin one." });
    return;
  }
  // (how far they had read, on any of their devices)
  seenAt = +(own.get("board:seen:" + name) ?? -1);
  const u = await within<any>(users, 2500),
    id = await within<any>(u?.id(), 1500),
    s = id
      ? await within<any>(
          db
            .collection("data/users/" + id)
            .doc(key(name))
            .get(),
          2500,
        )
      : null;
  if (s?.exists) seenAt = Math.max(seenAt, +s.data().at || -1);

  const slow = setTimeout(() => lost(true), 10_000),
    dead = (e: any) => {
      clearTimeout(slow);
      hear({ say: why(e) });
    };
  db.collection(`${here}/log`).onSnapshot((s: any) => {
    for (const c of s.docChanges()) {
      const e = c.type === "removed" ? null : structuredClone(c.doc.data());
      if (!e) got.delete(c.doc.id);
      else if (sound(e) && key(e.id) === c.doc.id) got.set(e.id, e);
    }
    // (an empty one that nobody has confirmed may only be late)
    if (!opened && s.metadata.fromCache && !got.size) return;
    if (!s.metadata.fromCache) {
      clearTimeout(slow);
      lost(false);
    }
    const first = !opened;
    pass();
    if (first) {
      ready();
      begin();
    }
  }, dead);
  db.collection("boards").onSnapshot(
    (s: any) => (all = listed(s)),
    () => {},
  );
}
/** once the board is there: who is on what, what waits to be written, and Claude */
function begin() {
  home.eyes?.(null, home.leaf());
  db.collection(`${here}/on`).onSnapshot(
    (s: any) => {
      ons.clear();
      for (const d of s.docs) {
        const o = d.data();
        if (typeof o?.id === "string" && typeof o.by === "string" && +o.until > Date.now())
          ons.set(d.id, { id: o.id, by: o.by, until: +o.until });
      }
      passOn();
    },
    () => {},
  );
  setInterval(passOn, 5000);
  db.collection(`${here}/in`).onSnapshot(
    (s: any) => {
      for (const c of s.docChanges()) {
        if (c.type === "removed") continue;
        const d = c.doc.data();
        if (d.done && Date.now() - d.done > 864e5)
          db.doc(`${here}/in/${c.doc.id}`)
            .delete()
            .catch(() => {});
        else void takeIn(c.doc.id, d);
      }
    },
    () => {},
  );
  void samples.then((s) => {
    if (!s) return;
    sample = s;
    ears = "Claude";
    passOn();
    // (what was left here without an answer: only when they have let Claude answer before, so a page never opens with a question)
    if (own.get("board:claude")) for (const w of sparks(board(), people)) mine.add(w.id);
    wake(400);
  });
  const turned = () =>
    hear({ tone: true, posed: [...board().things.values()].flatMap((t) => (t.body?.t === "html" || t.body?.t === "svg" ? [t.id] : [])) });
  new MutationObserver(turned).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme:dark)").addEventListener("change", turned);
}
