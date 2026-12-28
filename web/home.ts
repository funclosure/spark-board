// Where a board is kept, as the page sees it. This is the one on a Mac: its server (src/server.ts) reads and writes the files.
// The other is web/claude/home.ts, for a page that lives in a Claude Artifact and keeps its boards there. A build takes one or the other.
import type { Entry } from "../src/core.ts";

/** what is heard while a board is open: all of it at first, then what is added */
export interface Heard {
  /** which make of the page this is */ v?: string;
  all?: Entry[];
  more?: Entry[];
  people?: string[];
  /** how far this reader had read */ seen?: { n: number } | null;
  /** who would take up a spark, by name */ ears?: string;
  /** who is on which spark now */ on?: Record<string, string>;
  /** something to tell the person, once */ say?: string;
  /** light has turned to dark, or the other way */ tone?: boolean;
  /** little pages that have a picture of themselves now */ posed?: string[];
}
export interface Home {
  /** the board this page shows */ name: string;
  /** one thing the person did (src/moves.ts), or `tidy`, `untidy`, `undo`, `seen`. `error` says why it can't be */
  ask(what: string, data: unknown): Promise<{ error?: string; id?: string; said?: string }>;
  picture(b: Blob): Promise<{ file?: string; error?: string }>;
  /** how far they have read, said while the page is going away */ bye(n: number): void;
  /** what they have open now, and on which page, for a Claude who sits beside the page */ eyes?(id: string | null, leaf: string): void;
  boards(): Promise<{ name: string; at: number; yours: number }[]>;
  go(board: string): void;
  /** the page of it that its address asks for; "" for the first */ leaf(): string;
  /** the address of one of its pages */ at(leaf: string): string;
  live(hear: (d: Heard) => void, lost: (is: boolean) => void): void;
  /** nothing more is wanted */ hush(): void;
  /** whether what the page shows is what there is */ sure(): boolean;
  /** where a picture is */ file(f: string): string;
  /** whether it is dark, where something else than the computer says so */ dark?(): boolean;
  /** a picture of a little page at rest. "" when there is none yet */ poster(id: string, stamp: string, dark: boolean): string;
  /** whether that picture is there by now */ posed(src: string): Promise<boolean>;
  /** give a frame its page: running, or without its scripts */ fill(f: HTMLIFrameElement, id: string, n: number, live: boolean): void;
}

const name = decodeURIComponent(location.pathname.slice(1)),
  at = (board: string) => encodeURIComponent(board),
  api = `/api/${at(name)}`;
/** (an address may hold anything) */
const plain = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return "";
  }
};
let line: WebSocket | null = null,
  heard = 0,
  again = 0,
  pause = 300,
  away = 0,
  quietly = false,
  hear: (d: Heard) => void = () => {},
  lost: (is: boolean) => void = () => {};
/** The line to the server. It beats every few seconds, so a dead one is noticed even when nobody hung up (a phone changing networks), and it comes back by itself. */
function live() {
  clearTimeout(again);
  if (line) {
    line.onclose = line.onmessage = null;
    line.close();
  }
  heard = Date.now();
  const ws = (line = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${api}/live`));
  ws.onmessage = (m) => {
    heard = Date.now();
    pause = 300;
    if (away) {
      clearTimeout(away);
      away = 0;
      lost(false);
    }
    hear(JSON.parse(m.data));
  };
  ws.onclose = () => {
    if (!away) away = window.setTimeout(() => lost(true), 4000);
    again = window.setTimeout(live, pause);
    pause = Math.min(4000, pause * 1.6);
  };
}
const quiet = (ms: number) => {
  if (line && !quietly && Date.now() - heard > ms) live();
};
setInterval(() => quiet(20_000), 3000);
addEventListener("online", () => quiet(0));
addEventListener("pageshow", () => quiet(9000));
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) quiet(9000);
});

export const home: Home = {
  name,
  async ask(what, data) {
    const r = await fetch(`${api}/${what}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(data),
      }),
      v = await r.json();
    return r.ok ? v : { error: v.error ?? "That didn't go through." };
  },
  async picture(b) {
    const r = await fetch(`${api}/picture`, { method: "POST", headers: { "content-type": b.type }, body: b }),
      v = await r.json();
    return r.ok ? v : { error: v.error ?? "The picture didn't go through." };
  },
  bye: (n) => void navigator.sendBeacon?.(`${api}/seen`, new Blob([JSON.stringify({ n })], { type: "application/json" })),
  boards: async () => (await fetch("/api/boards")).json(),
  go: (b) => void (location.href = "/" + at(b)),
  leaf: () => plain(location.hash.slice(1)),
  at: (leaf) => location.pathname + location.search + (leaf ? "#" + encodeURIComponent(leaf) : ""),
  live(h, l) {
    hear = h;
    lost = l;
    live();
  },
  hush() {
    quietly = true;
    clearTimeout(again);
    clearTimeout(away);
    if (!line) return;
    line.onclose = line.onmessage = null;
    line.close();
  },
  sure: () => !away && Date.now() - heard <= 9000,
  file: (f) => `/f/${at(name)}/${encodeURIComponent(f)}`,
  poster: (id, stamp, dark) => `/p/${at(name)}/${encodeURIComponent(id)}?${dark ? "dark&" : ""}v=${stamp}`,
  posed: async (src) => !!(await fetch(src, { method: "HEAD" }).catch(() => null))?.ok,
  fill: (f, id, n, on) => void (f.src = `/x/${at(name)}/${encodeURIComponent(id)}?${on ? "live&" : ""}v=${n}`),
};
