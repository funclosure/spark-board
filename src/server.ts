// The page's server: 127.0.0.1 only. It reads the same files the command writes, so either works without the other.
import type { ServerWebSocket } from "bun";
import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { asked, empty, firmness, replay, stamp, type Body, type Entry } from "./core.ts";
import { ready } from "./answer.ts";
import { TIDYING } from "./brief.ts";
import { figure, STUCK } from "./figure.ts";
import { pageSize } from "./map.ts";
import { move, MOVES, No, one, type Move } from "./moves.ts";
import {
  boards,
  config,
  dirOf,
  exists,
  free,
  keepPicture,
  listeners,
  load,
  markSeen,
  NAME,
  pictureOf,
  poster,
  ran,
  readLog,
  root,
  seen,
  taken,
  undo,
  writeOps,
} from "./store.ts";

const WEB = resolve(import.meta.dir, "../web");
// The page may load only its own files, and frame only its own server: a figure can't send its frame elsewhere.
const PAGE_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const figureCsp = (live: boolean) =>
  `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; ${live ? "script-src 'unsafe-inline'; sandbox allow-scripts" : "sandbox allow-same-origin"}; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`;
interface Line {
  name: string;
  timer?: Timer;
}
const COMMON = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-cache" };

/** Which hosts this server answers for: this Mac, and the tailnet names whose `tailscale serve` leads here. */
function hostsFor(port: number, extra: string[]) {
  const local = ["localhost", "127.0.0.1", "[::1]"].map((h) => `${h}:${port}`);
  let served: string[] = [],
    at = 0,
    busy: Promise<void> | null = null;
  const ts = [Bun.which("tailscale"), "/opt/homebrew/bin/tailscale", "/usr/local/bin/tailscale"].find((p) => p && existsSync(p));
  const ask = async () => {
    try {
      const p = Bun.spawn([ts!, "serve", "status", "--json"], { stdout: "pipe", stderr: "ignore", stdin: "ignore" }),
        k = setTimeout(() => p.kill(), 4000),
        s = JSON.parse((await new Response(p.stdout).text()) || "{}");
      clearTimeout(k);
      served = Object.entries<any>(s.Web ?? {})
        .filter(([, w]) =>
          Object.values<any>(w.Handlers ?? {}).some((h) =>
            new RegExp(`^https?://(127\\.0\\.0\\.1|localhost):${port}/?$`).test(h.Proxy ?? ""),
          ),
        )
        .map(([h]) => h.toLowerCase());
    } catch {
      served = [];
    }
  };
  return async (host: string, origin: string | null) => {
    if (!local.includes(host) && ts && Date.now() - at > 30_000) {
      at = Date.now();
      busy = ask().finally(() => {
        busy = null;
      });
    }
    if (!local.includes(host) && busy) await busy;
    const names = served.flatMap((h) => [h, h.replace(/:443$/, "")]).concat(extra),
      ok = local.includes(host) || names.includes(host);
    if (!ok) return false;
    if (origin === null) return true;
    return (origin === `http://${host}` && local.includes(host)) || (origin === `https://${host}` && names.includes(host));
  };
}

/** the most one request may hold: a photo, made smaller on the phone before it's sent */
const PICTURE = 6_000_000;
let built: { at: number; js: string } | null = null;
const PARTS = ["app.ts", "code.ts", "draw.ts", "help.ts", "home.ts", "land.ts", "names.ts", "viewer.ts"]
    .map((f) => join(WEB, f))
    .concat(["core.ts", "map.ts", "salience.ts"].map((f) => join(import.meta.dir, f))),
  newest = (l: string[]) => Math.max(...l.map((f) => statSync(f).mtimeMs));
/** changes when the page itself does: one left open for days on a Home Screen hears of it when it connects again, and gets the new one */
/**
 * The page a thing shows: today's, or, while someone looks back, the one of then, though the thing has left the map since. `v` says which:
 * the entry it was last changed by (for the page itself), or the stamp of what it shows (for its picture).
 */
function pageThen(name: string, id: string, v: string | null): Extract<Body, { t: "html" }> | null {
  const { log, board } = load(name),
    t = board.things.get(id),
    html = (y?: Body) => (y?.t === "html" ? y : null),
    now = html(t?.body);
  if (!v || (now && (v === String(t!.n) || v === stamp(now)))) return now;
  const then = /^\d+$/.test(v) && +v < log.length ? html(replay(log.slice(0, +v + 1)).things.get(id)?.body) : null;
  if (then) return then;
  for (const e of log)
    for (const o of e.ops) if ("body" in o && "id" in o && o.id === id && o.body?.t === "html" && stamp(o.body) === v) return o.body;
  return now;
}
const version = () => process.env.BOARD_VERSION ?? String(newest([...PARTS, join(WEB, "app.css"), join(WEB, "index.html")]));
async function script() {
  const at = newest(PARTS);
  if (built?.at !== at) {
    const r = await Bun.build({ entrypoints: [join(WEB, "app.ts")], minify: true, target: "browser" });
    if (!r.success) throw new Error(r.logs.join("\n"));
    built = { at, js: await r.outputs[0].text() };
  }
  return built.js;
}

export function serve(o: {
  port: number;
  /** this server also answers sparks (answer.ts) */ answers?: boolean;
  /** what starts a Claude to tidy a board, when someone asks for it */ tidy?: (name: string, id?: string) => Promise<unknown>;
  /** pages run without a first try: for the first try itself */ bare?: boolean;
}) {
  const cfg = config(),
    me = cfg.people[0];
  let allow: ReturnType<typeof hostsFor>;
  const no = (why: string, status = 400) => Response.json({ error: why }, { status, headers: COMMON }),
    json = (v: unknown) => Response.json(v, { headers: COMMON });
  const server = Bun.serve<Line>({
    hostname: "127.0.0.1",
    port: o.port,
    idleTimeout: 0,
    maxRequestBodySize: PICTURE,
    websocket: {
      maxPayloadLength: 1024,
      open: live,
      message() {},
      close(ws) {
        clearInterval(ws.data.timer);
      },
    },
    error: (e) => {
      console.error(e);
      return no("something broke", 500);
    },
    async fetch(req, server) {
      const url = new URL(req.url),
        host = (req.headers.get("host") ?? "").toLowerCase(),
        origin = req.headers.get("origin");
      // (a figure's frame has no origin of its own, so what it asks for arrives as "null" and is refused here)
      if (!(await allow(host, origin))) return no(`this board doesn't answer for ${host.slice(0, 80)}`, 403);
      const site = req.headers.get("sec-fetch-site"),
        p = url.pathname
          .split("/")
          .filter(Boolean)
          .map((x) => {
            try {
              return decodeURIComponent(x);
            } catch {
              return "\0";
            }
          });
      if (
        (site === "cross-site" || site === "same-site") &&
        !(req.method === "GET" && req.headers.get("sec-fetch-mode") === "navigate" && req.headers.get("sec-fetch-dest") === "document")
      )
        return no("only its own page may ask", 403);
      if (req.method === "GET" || req.method === "HEAD") {
        if (!p.length) {
          const b = boards()[0];
          return b
            ? new Response(null, { status: 302, headers: { location: "/" + encodeURIComponent(b.name), ...COMMON } })
            : new Response("No boards yet.", { headers: COMMON });
        }
        if (p[0] === "healthz") return json({ board: true, home: root() });
        if (p[0] === "app.js") return new Response(await script(), { headers: { ...COMMON, "content-type": "text/javascript" } });
        if (["app.css", "icon.svg", "icon.png", "manifest.webmanifest"].includes(p[0]) && p.length === 1)
          return new Response(Bun.file(join(WEB, p[0])), {
            headers: { ...COMMON, ...(p[0].endsWith("webmanifest") && { "content-type": "application/manifest+json" }) },
          });
        if (p[0] === "api" && p[1] === "boards")
          return json(
            boards().map((b) => {
              const { log, board } = load(b.name),
                sure = firmness(board);
              return {
                ...b,
                things: board.things.size,
                yours: asked(board, sure).filter((t) => t.to === config().people[0]).length,
                open: [...sure].filter(([i, f]) => board.things.get(i)!.kind === "ask" && f.sure !== "settled" && f.sure !== "dropped")
                  .length,
                n: log.length,
              };
            }),
          );
        if (p[0] === "api" && p[2] === "live" && p.length === 3 && NAME.test(p[1]))
          return server.upgrade(req, { data: { name: p[1] } }) ? undefined : no("a live line is a WebSocket", 426);
        if (p[0] === "f" && p.length === 3 && exists(p[1]) && /^[a-z0-9]+\.(png|jpe?g|webp|gif)$/.test(p[2])) {
          const f = Bun.file(join(dirOf(p[1]), "files", p[2]));
          return (await f.exists())
            ? new Response(f, {
                headers: {
                  ...COMMON,
                  "cache-control": "max-age=31536000, immutable",
                  "content-security-policy": "default-src 'none'; sandbox",
                },
              })
            : no("no such picture", 404);
        }
        if (p[0] === "x" && p.length === 3 && exists(p[1])) {
          const y = pageThen(p[1], p[2], url.searchParams.get("v")),
            on = url.searchParams.has("live");
          if (!y) return no("no such figure", 404);
          const stuck =
            on &&
            !o.bare &&
            !url.searchParams.has("anyway") &&
            (ran(p[1], y.html) ?? (await (await import("./look.ts")).runs(p[1], p[2], y.html))) === "stuck";
          return new Response(stuck ? figure(STUCK) : figure(y.html, on), {
            headers: { ...COMMON, "content-type": "text/html; charset=utf-8", "content-security-policy": figureCsp(on) },
          });
        }
        if (p[0] === "p" && p.length === 3 && exists(p[1])) {
          const y = pageThen(p[1], p[2], url.searchParams.get("v")),
            z = y ? pageSize(y) : null,
            f = y ? Bun.file(poster(p[1], y.html, z!.w, z!.h, url.searchParams.has("dark"))) : null;
          return f && (await f.exists())
            ? new Response(f, { headers: { ...COMMON, "content-type": "image/png" } })
            : no("no picture of it yet", 404);
        }
        if (p.length === 1 && NAME.test(p[0]))
          return new Response(Bun.file(join(WEB, "index.html")), {
            status: exists(p[0]) ? 200 : 404,
            headers: { ...COMMON, "content-type": "text/html; charset=utf-8", "content-security-policy": PAGE_CSP },
          });
        return no("nothing here", 404);
      }
      if (
        req.method !== "POST" ||
        p[0] !== "api" ||
        p.length !== 3 ||
        !(p[2] === "spark" || p[2] === "picture" ? NAME.test(p[1]) : exists(p[1]))
      )
        return no("nothing here", 404); // (the first spark makes the board)
      if (origin === null) return no("changes come from the page, or from the command", 403);
      // (a picture comes by itself, and the thought it belongs to right after it, by its name)
      if (p[2] === "picture") {
        if (!/^image\/(png|jpeg|webp)$/.test(req.headers.get("content-type") ?? "")) return no("not a picture", 415);
        const kept = keepPicture(p[1], Buffer.from(await req.arrayBuffer()));
        return kept ? json(kept) : no("that picture can't be read");
      }
      if (!req.headers.get("content-type")?.startsWith("application/json")) return no("send JSON", 415);
      let b: any;
      try {
        const s = await req.text();
        if (s.length > 200_000) return no("too long", 413);
        b = JSON.parse(s);
      } catch {
        return no("not JSON");
      }
      const name = p[1],
        who = { by: me },
        str = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null);
      try {
        await free(name);
        if ((MOVES as readonly string[]).includes(p[2])) {
          const { ops, back } = move(exists(name) ? load(name).board : empty(), p[2] as Move, b, (f) => pictureOf(name, f));
          writeOps(name, ops, who);
          return json(back);
        }
        if (p[2] === "tidy") {
          const id = b?.id ? one(load(name).board, b.id) : undefined;
          if (id === null) return no("that is no longer on the board", 409);
          if (!o.tidy) return no("this page can't start Claude");
          if (taken(name)[TIDYING]) return no("It's being tidied already", 409);
          void o.tidy(name, id).catch((e) => console.error(e));
          return json({ ok: true });
        }
        if (p[2] === "untidy") {
          const s = str(b?.s, 40);
          if (!s?.startsWith("tidy-")) return no("which one?");
          return json({ entry: undo(name, who, { s }).entry.id });
        }
        if (p[2] === "undo") return json({ entry: undo(name, who).entry.id });
        if (p[2] === "seen") {
          if (!Number.isInteger(b?.n) || b.n < 0) return no("how far?");
          markSeen(name, who, Math.min(b.n, readLog(name).log.length));
          return json({ ok: true });
        }
      } catch (e: any) {
        return no(e.message, e instanceof No ? e.status : 409);
      }
      return no("nothing here", 404);
    },
  });
  allow = hostsFor(server.port!, cfg.hosts);

  // The log only grows, so what's new is what's past the last entry sent. A line that has gone quiet still beats, so the page can tell when it's dead.
  // (a WebSocket and not a stream of events: browsers allow six of those to one address, and the seventh tab would wait for ever)
  function live(ws: ServerWebSocket<Line>) {
    const { name } = ws.data,
      file = join(dirOf(name), "log.jsonl");
    let n = 0,
      size = -1,
      sent = 0,
      ears = "",
      on = "{}",
      tock = 0;
    const send = (v: unknown) => {
      ws.send(JSON.stringify(v));
      sent = Date.now();
    };
    // (what was written goes before who is on what: "Claude is done" must not come before what it did)
    const tick = () => {
      let news = false;
      if (tock++ % 5 === 0) {
        const l = listeners(name).join(",") || (o.answers && !ready() ? "Claude" : ""),
          k = JSON.stringify(taken(name));
        news = n > 0 && (l !== ears || k !== on);
        ears = l;
        on = k;
      }
      grown();
      if (news) send({ ears, on: JSON.parse(on) });
    };
    const grown = () => {
      let s = 0;
      try {
        s = statSync(file).size;
      } catch {}
      if (s === size) {
        if (Date.now() - sent > 7000) send({});
        return;
      }
      size = s;
      const { log } = readLog(name),
        more: Entry[] = log.slice(n),
        first = n === 0;
      if (!more.length && !first) return;
      n = log.length;
      send(first ? { all: more, people: cfg.people, seen: seen(name, { by: me }), ears, on: JSON.parse(on), v: version() } : { more });
    };
    tick();
    ws.data.timer = setInterval(tick, 200);
  }
  return server;
}
