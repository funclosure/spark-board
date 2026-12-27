// A board on disk: one folder of plain files. The log is the truth; everything else can be made again from it.
//   log.jsonl    one entry per line, only ever added to
//   board.md     the whole board in words, for anyone without this tool
//   files/       pictures, named by what's in them
//   seen.json    how far each reader has read
//   calls.jsonl  how the command was used, so the tool can be made better
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
  writeSync,
  fsyncSync,
  ftruncateSync,
} from "node:fs";
import { dlopen } from "bun:ffi";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { replay, type Board, type Body, type Entry, type Op, type Source } from "./core.ts";
import { compile, SHUT, type Outcome, type Hooks } from "./lang.ts";
import { outline } from "./read.ts";
import { closer } from "./map.ts";
import { newId, takeBack } from "./moves.ts";

export const HOME = homedir();
export const root = () => process.env.BOARD_HOME || join(HOME, ".local/share/board");
export const NAME = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,60}$/u;
export const dirOf = (name: string) => {
  if (!NAME.test(name)) throw new Error(`a board's name is letters, digits, - and _: not "${name}"`);
  return join(root(), name);
};
export const exists = (name: string) => NAME.test(name) && existsSync(join(root(), name, "log.jsonl"));

export interface Config {
  people: string[];
  hosts: string[];
  port: number;
  /** start Claude for a spark when nobody listens */ answer: boolean;
  model: string;
  /** not when this much of the week is spent, in percent */ stopAt: number;
}
export function config(): Config {
  let c: Partial<Config> = {};
  try {
    c = JSON.parse(readFileSync(join(root(), "config.json"), "utf8"));
  } catch {}
  return {
    people: c.people?.length ? c.people : [(process.env.USER || "person").toLowerCase()],
    hosts: c.hosts ?? [],
    port: Number(process.env.BOARD_PORT) || c.port || 4500,
    answer: c.answer ?? true,
    model: c.model ?? "opus",
    stopAt: c.stopAt ?? 88,
  };
}

export function boards(): { name: string; at: number }[] {
  if (!existsSync(root())) return [];
  return readdirSync(root())
    .filter(exists)
    .map((name) => ({ name, at: statSync(join(root(), name, "log.jsonl")).mtimeMs }))
    .sort((a, b) => b.at - a.at);
}

/** Every whole line. A line cut short by a crash is passed over, not fatal. */
export function readLog(name: string): { log: Entry[]; damaged: number } {
  let text = "";
  try {
    text = readFileSync(join(dirOf(name), "log.jsonl"), "utf8");
  } catch {
    return { log: [], damaged: 0 };
  }
  const log: Entry[] = [];
  let damaged = 0;
  for (const l of text.split("\n")) {
    if (!l) continue;
    try {
      const e = JSON.parse(l);
      if (typeof e.id !== "string" || !Array.isArray(e.ops)) throw 0;
      log.push(e);
    } catch {
      damaged++;
    }
  }
  return { log, damaged };
}
export const load = (name: string): { log: Entry[]; board: Board; damaged: number } => {
  const r = readLog(name);
  return { ...r, board: replay(r.log) };
};

const nap = new Int32Array(new SharedArrayBuffer(4));
let flock: ((fd: number, how: number) => number) | null = null;
/** The system's own lock on a file: it goes away with whoever held it, however they ended. Null when someone else has it. */
function grab(name: string): number | null {
  flock ??= dlopen(process.platform === "darwin" ? "libSystem.B.dylib" : "libc.so.6", { flock: { args: ["i32", "i32"], returns: "i32" } })
    .symbols.flock;
  mkdirSync(dirOf(name), { recursive: true });
  const fd = openSync(join(dirOf(name), ".writing"), "a");
  if (flock(fd, 2 | 4) === 0) return fd;
  closeSync(fd);
  return null;
}
const stuck = (name: string) => new Error(`${name} is being written to by someone else, who won't let go`);
/** One writer at a time, across processes. */
export function locked<T>(name: string, fn: () => T, patience = 20_000): T {
  const until = Date.now() + patience;
  let fd = grab(name);
  while (fd === null) {
    if (Date.now() > until) throw stuck(name);
    Atomics.wait(nap, 0, 0, 2 + Math.random() * 12);
    fd = grab(name);
  }
  try {
    return fn();
  } finally {
    closeSync(fd);
  }
}
/** Wait for a board to be free without holding up everything else: for the server, which answers for all boards at once. */
export async function free(name: string, patience = 8000) {
  for (const until = Date.now() + patience; ;) {
    const fd = grab(name);
    if (fd !== null) return closeSync(fd);
    if (Date.now() > until) throw stuck(name);
    await Bun.sleep(15);
  }
}

function append(name: string, e: Entry) {
  const f = join(dirOf(name), "log.jsonl"),
    size = existsSync(f) ? statSync(f).size : 0;
  let lead = "";
  if (size) {
    const fd = openSync(f, "r"),
      b = Buffer.alloc(1);
    readSync(fd, b, 0, 1, size - 1);
    closeSync(fd);
    if (b[0] !== 10) lead = "\n";
  }
  // (all of it or nothing: a line the disk has no room for is taken back, so what is said to have failed isn't there)
  const fd = openSync(f, "a"),
    data = Buffer.from(lead + JSON.stringify(e) + "\n");
  try {
    for (let at = 0; at < data.length;) at += writeSync(fd, data, at);
    fsyncSync(fd);
  } catch (err) {
    try {
      ftruncateSync(fd, size);
    } catch {}
    throw err;
  } finally {
    closeSync(fd);
  }
}
/** The same in words. The log already has the entry, so failing here doesn't undo it: returns what went wrong. */
function snapshot(name: string, board: Board): string {
  const f = join(dirOf(name), "board.md"),
    tmp = `${f}.${process.pid}`;
  try {
    writeFileSync(
      tmp,
      `# ${name}\n\n${outline(board, { bodies: true, home: HOME, people: config().people, far: true, code: true }).text}\n`,
    );
    renameSync(tmp, f);
    return "";
  } catch (e: any) {
    try {
      unlinkSync(tmp);
    } catch {}
    return e.message;
  }
}

export interface Who {
  by: string;
  s?: string;
  /** what people said that it was started to answer */ on?: string[];
}
/** Read, understand and write in one go, so two authors can't both take the same name. */
export function write(
  name: string,
  text: string,
  who: Who,
  o: {
    under?: string;
    cwd?: string;
    strict?: boolean;
    /** every line is a remark, whatever it starts with */ plain?: boolean;
    /** for a writer that must not reach this Mac's files */ shut?: boolean;
  } = {},
): Outcome & { before: Board; board: Board; entry?: Entry; /** why board.md is behind, if it is */ behind?: string } {
  return locked(name, () => {
    const { log } = readLog(name),
      before = replay(log),
      at = Date.now();
    const out = compile(
      replay(log),
      text,
      { by: who.by, at },
      { ...(o.shut ? SHUT : hooks(name, o.cwd ?? process.cwd())), strict: o.strict, plain: o.plain, people: config().people, on: who.on },
      o.under,
    );
    if (!out.ops.length) return { ...out, before, board: before };
    const entry: Entry = { id: newId(), at, by: who.by, ...(who.s && { s: who.s }), ops: out.ops };
    append(name, entry);
    const board = replay([...log, entry]),
      behind = snapshot(name, board);
    return { ...out, before, board, entry, ...(behind && { behind }) };
  });
}
export function writeOps(name: string, ops: Op[], who: Who): { board: Board; entry: Entry } {
  return locked(name, () => {
    const { log } = readLog(name),
      entry: Entry = { id: newId(), at: Date.now(), by: who.by, ...(who.s && { s: who.s }), ops };
    const board = replay([...log, entry]);
    if (board.lost.some((l) => l.entry === entry.id)) throw new Error("that is no longer on the board");
    append(name, entry);
    snapshot(name, board);
    return { board, entry };
  });
}
/** Draw a map together, where that makes it smaller */
export function drawIn(name: string, who: Who): boolean {
  const ops = closer(load(name).log, config().people);
  if (ops.length) writeOps(name, ops, who);
  return ops.length > 0;
}
/** Take back one entry: yours, the latest that still stands, unless you name one, or all of one session. Refused when later work stands on it. */
export function undo(name: string, who: Who, id?: string | { s: string }): { entry: Entry; board: Board } {
  // (a board is made by its first line and by nothing else)
  if (!exists(name)) throw new Error(`nothing of ${who.by}'s to undo`);
  return locked(name, () => {
    const { entry, undo: u, board } = takeBack(readLog(name).log, who, id);
    append(name, u);
    snapshot(name, board);
    return { entry, board };
  });
}

// ---- what a thing rests on, outside the board

const hash = (s: string | Uint8Array) => Bun.hash(s).toString(36);
/** `path` or `path:12`. The line's own words are what's remembered, so it may move and still count as the same. */
export function sourceOf(s: string, cwd: string): Source {
  if (/^https?:\/\/\S+$/.test(s)) return { t: "url", url: s };
  const m = s.match(/^(\S.*?)(?::(\d+)(?:-\d+)?)?$/),
    p = m?.[1];
  if ((p && !/\s/.test(p)) || (p && /^[~/.]/.test(p))) {
    const abs = p.startsWith("~/") ? join(HOME, p.slice(2)) : isAbsolute(p) ? p : resolve(cwd, p);
    try {
      if (statSync(abs).isFile())
        return { t: "file", path: abs, ...(m![2] && { line: +m![2] }), mark: markOf(abs, m![2] ? +m![2] : undefined) };
    } catch {}
  }
  return { t: "said", text: s };
}
const markOf = (abs: string, line?: number) => {
  if (!line) return hash(readFileSync(abs));
  return hash((readFileSync(abs, "utf8").split("\n")[line - 1] ?? "").trim());
};
/** "" when the file still says what it said */
export function changed(s: Source): "" | "changed" | "gone" {
  if (s.t !== "file") return "";
  try {
    if (!s.line) return markOf(s.path) === s.mark ? "" : "changed";
    return readFileSync(s.path, "utf8")
      .split("\n")
      .some((l) => hash(l.trim()) === s.mark)
      ? ""
      : "changed";
  } catch {
    return "gone";
  }
}
/** what a source says, in its own words, so a claim can be checked from the board */
export function quote(s: Source): string {
  if (s.t !== "file") return "";
  const now = changed(s);
  if (now) return `(${now} since)`;
  if (!s.line) return "";
  try {
    const l = readFileSync(s.path, "utf8").split("\n"),
      at = hash((l[s.line - 1] ?? "").trim()) === s.mark ? l[s.line - 1] : (l.find((x) => hash(x.trim()) === s.mark) ?? ""),
      t = at.trim();
    return t.length > 240 ? t.slice(0, 239) + "…" : t;
  } catch {
    return "";
  }
}
/** for a Claude with no shell, no files and no web: whatever it names, it names from memory */
function hooks(name: string, cwd: string): Hooks {
  return {
    source: (s) => sourceOf(s, cwd),
    page: (p) => {
      try {
        return readFileSync(p.startsWith("~/") ? join(HOME, p.slice(2)) : resolve(cwd, p), "utf8");
      } catch {
        return null;
      }
    },
    image: (p) => {
      const abs = p.startsWith("~/") ? join(HOME, p.slice(2)) : resolve(cwd, p);
      let bytes: Buffer;
      try {
        bytes = readFileSync(abs);
      } catch {
        return null;
      }
      return keepPicture(name, bytes);
    },
  };
}
/** a picture's own first bytes say what it is; whatever isn't one is not kept */
const KINDS_OF = [
  ["png", /^\x89PNG/],
  ["gif", /^GIF8/],
  ["jpg", /^\xff\xd8/],
  ["webp", /^RIFF[\s\S]{4}WEBP/],
] as const;
export const kindOf = (bytes: Buffer) => KINDS_OF.find(([, r]) => r.test(bytes.toString("latin1", 0, 12)))?.[0];
export const pictureFile = (name: string, file: string) => join(dirOf(name), "files", file);
export function keepPicture(name: string, bytes: Buffer): Extract<Body, { t: "image" }> | null {
  const size = imageSize(bytes),
    ext = kindOf(bytes);
  if (!size || !ext || !size.w || !size.h) return null;
  const file = `${hash(bytes)}.${ext}`;
  mkdirSync(join(dirOf(name), "files"), { recursive: true });
  if (!existsSync(pictureFile(name, file))) writeFileSync(pictureFile(name, file), bytes);
  return { t: "image", file, ...size };
}
/** one that is kept already, by its name */
export function pictureOf(name: string, file: unknown): Extract<Body, { t: "image" }> | null {
  if (typeof file !== "string" || !/^[a-z0-9]+\.(png|jpg|webp|gif)$/.test(file)) return null;
  try {
    const size = imageSize(readFileSync(pictureFile(name, file)));
    return size && { t: "image", file, ...size };
  } catch {
    return null;
  }
}
export function imageSize(b: Buffer): { w: number; h: number } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length > 10 && b.toString("latin1", 0, 3) === "GIF") return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b[0] === 0xff && b[1] === 0xd8)
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  if (b.length > 30 && b.toString("latin1", 8, 12) === "WEBP") {
    const k = b.toString("latin1", 12, 16);
    if (k === "VP8X") return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (k === "VP8 ") return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (k === "VP8L") {
      const n = b.readUInt32LE(21);
      return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

/** the picture of a page as it looked when it ran, for whoever hasn't tapped it yet */
export const poster = (name: string, html: string, w: number, h: number, dark: boolean) =>
  join(dirOf(name), "files", `page-${hash(`${w}x${h} ${html}`)}-${dark ? "dark" : "light"}.png`);

/** what came of running a page for the first time, away from everyone */
export type Ran = "ok" | "stuck";
export const ranFile = (name: string, html: string) => join(dirOf(name), "files", `page-${hash(html)}.ran`);
export const ran = (name: string, html: string): Ran | null => {
  try {
    return readFileSync(ranFile(name, html), "utf8") as Ran;
  } catch {
    return null;
  }
};

// ---- how far each reader has read

type Seen = Record<string, { n: number; at: number }>;
const seenFile = (name: string) => join(dirOf(name), "seen.json");
export const readerOf = (w: Who) => (w.s ? `${w.by}/${w.s}` : w.by);
export function seen(name: string, who: Who): { n: number; at: number } | null {
  try {
    return (JSON.parse(readFileSync(seenFile(name), "utf8")) as Seen)[readerOf(who)] ?? null;
  } catch {
    return null;
  }
}
export function markSeen(name: string, who: Who, n: number) {
  if (!exists(name)) return;
  locked(name, () => {
    let all: Seen = {};
    try {
      all = JSON.parse(readFileSync(seenFile(name), "utf8"));
    } catch {}
    const k = readerOf(who);
    if ((all[k]?.n ?? -1) >= n && Date.now() - all[k].at < 60_000) return;
    all[k] = { n: Math.max(n, all[k]?.n ?? 0), at: Date.now() };
    const tmp = `${seenFile(name)}.${process.pid}`;
    writeFileSync(tmp, JSON.stringify(all, null, 1));
    renameSync(tmp, seenFile(name));
  });
}

/** how far a session has heard people out on this map. The first time that is up to where it last looked, or began to write */
const hears = (w: Who): Who => ({ by: w.by, s: `${w.s ?? ""} hears` });
export function heard(name: string, who: Who, log: Entry[]): number {
  const h = seen(name, hears(who))?.n,
    s = seen(name, who)?.n;
  if (h !== undefined || s !== undefined) return Math.min(log.length, Math.max(h ?? 0, s ?? 0));
  const i = who.s ? log.findIndex((e) => e.by === who.by && e.s === who.s) : -1;
  return i < 0 ? log.length : i;
}
export const markHeard = (name: string, who: Who, n: number) => markSeen(name, hears(who), n);

// ---- is anyone there? An agent that waits says so, and on which map, so a person knows whether a spark will be picked up now or later

const LISTEN = () => join(root(), ".listening");
/** `on`: the one map it waits at; without it, all of them */
export function listening(by: string, on = ""): () => void {
  const f = join(LISTEN(), String(process.pid)),
    beat = () => {
      try {
        mkdirSync(LISTEN(), { recursive: true });
        writeFileSync(f, `${by}\n${on}`);
      } catch {}
    };
  beat();
  const t = setInterval(beat, 3000);
  return () => {
    clearInterval(t);
    try {
      unlinkSync(f);
    } catch {}
  };
}
export function listeners(name: string): string[] {
  try {
    return readdirSync(LISTEN())
      .filter((f) => Date.now() - statSync(join(LISTEN(), f)).mtimeMs < 8000)
      .map((f) => readFileSync(join(LISTEN(), f), "utf8").split("\n"))
      .filter(([, on]) => !on || on === name)
      .map(([by]) => by);
  } catch {
    return [];
  }
}

// ---- who is on a spark right now, so two don't answer it at once. It lapses by itself if they never do

const LAPSE = 10 * 6e4,
  takenFile = (name: string) => join(dirOf(name), "taken.json");
type Taken = Record<string, { by: string; at: number }>;
const readTaken = (name: string): Taken => {
  try {
    return Object.assign(Object.create(null), JSON.parse(readFileSync(takenFile(name), "utf8")));
  } catch {
    return Object.create(null);
  }
};
export function taken(name: string): Record<string, string> {
  const now = Date.now();
  return Object.assign(
    Object.create(null),
    Object.fromEntries(
      Object.entries(readTaken(name))
        .filter(([, v]) => now - v.at < LAPSE)
        .map(([k, v]) => [k, v.by]),
    ),
  );
}
const setTaken = (name: string, f: (t: Taken) => void) => {
  try {
    locked(name, () => {
      const now = Date.now(),
        t = Object.fromEntries(Object.entries(readTaken(name)).filter(([, v]) => now - v.at < LAPSE));
      f(t);
      const tmp = `${takenFile(name)}.${process.pid}`;
      writeFileSync(tmp, JSON.stringify(t));
      renameSync(tmp, takenFile(name));
    });
  } catch {}
};
export const take = (name: string, ids: string[], by: string) =>
  setTaken(name, (t) => {
    for (const i of ids) t[i] = { by, at: Date.now() };
  });
export const untake = (name: string, id: string) =>
  setTaken(name, (t) => {
    delete t[id];
  });

// ---- how the tool itself is doing

export interface Call {
  at: number;
  by: string;
  s?: string;
  cmd: string;
  ms: number;
  out: number;
  made?: number;
  slips?: { text: string; slip: string }[];
  wish?: string;
  error?: string;
}
export function logCall(name: string, c: Call) {
  try {
    if (exists(name)) appendFileSync(join(dirOf(name), "calls.jsonl"), JSON.stringify(c) + "\n");
  } catch {}
}
/** up to when what went wrong in use has been dealt with */
export function dealtWith(now?: number): number {
  const f = join(root(), "friction-done");
  try {
    if (now) writeFileSync(f, String(now));
    return +readFileSync(f, "utf8") || 0;
  } catch {
    return 0;
  }
}
export function calls(name: string): Call[] {
  try {
    return readFileSync(join(dirOf(name), "calls.jsonl"), "utf8")
      .split("\n")
      .filter(Boolean)
      .flatMap((l) => {
        try {
          return [JSON.parse(l)];
        } catch {
          return [];
        }
      });
  } catch {
    return [];
  }
}

/** A second worktree has a file for its .git, which says where the project itself is. */
function projectOf(d: string): string {
  try {
    const main = /^gitdir: (.+)[\\/]\.git[\\/]worktrees[\\/]/.exec(readFileSync(join(d, ".git"), "utf8"))?.[1];
    return main ? resolve(d, main) : d;
  } catch {
    return d; // (a folder: this is the project)
  }
}
/** The board for where you are: BOARD, else the project's own (the same from each of its worktrees), else "scratch". */
export function boardHere(cwd = process.cwd()): string {
  if (process.env.BOARD) return process.env.BOARD;
  for (let d = cwd; d !== dirname(d); d = dirname(d))
    if (existsSync(join(d, ".git"))) {
      const n = basename(projectOf(d))
        .replace(/[^\p{L}\p{N}_-]+/gu, "-")
        .replace(/^[-_]+/, "");
      if (NAME.test(n)) return n;
    }
  return "scratch";
}
