// The `board` command: an agent's hands and eyes on the board.
import { existsSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import type { Run } from "./answer.ts";
import { nudge as passOn, put as act } from "./act.ts";
import { ago, asked, firmness, KINDS, plural, replay, saidOf, sparks, type Board, type Entry, type Spark, type Thing } from "./core.ts";
import { find, meant, search, srcText, VERBS } from "./lang.ts";
import { closeUp, news, outline, spark, standing } from "./read.ts";
import {
  boardHere,
  boards,
  calls,
  dealtWith,
  pictureFile,
  changed,
  config,
  dirOf,
  exists,
  HOME,
  listening,
  load,
  logCall,
  heard,
  markHeard,
  markSeen,
  quote,
  readLog,
  root,
  seen,
  take as takeUp,
  undo,
  write,
  type Call,
  type Who,
  drawIn,
} from "./store.ts";
import { whoHas } from "./tools.ts";

const HELP = `board: a map of what matters in a piece of work, that you and people build together and that stays

It shows what stands now. What was said on the way goes behind the thing it was about, word for word: board read name shows it.

LOOK   board                    where things stand, highest ground first. Start here
       board read [name]        all of it in words, or one thing, all that bears on it, and what its sources say
         --words 200            as much as fits, what stands out first     --new   what others changed
         --page                 with the code of its page, to make a new version from
       board look [name]        a picture, with names to use (prints the file)   --clean  --dark  --phone  --out x.png
         --open                 as a person sees it who tapped that thing, with all it has to say
       board find some words    board log [20]    board boards
WRITE  board write <<'E'        one thought per line, indented under what it grew from. The map finds the room
         A board that feels like paper
           calm, one living detail
           ! what matters most gets a ! (up to !!!)
           What would make it feel alive?
             like [paper], but it moves          ← naming a thing ties the two together
       E
       To add to something that is already there, begin with a line: under name
       board "a thought" --near name             one line works too
       Few words first, the rest after " // ": Calm wins // every heavy look was turned down so far
       People see the few words; the rest opens when they come closer. Up to about eight words reads at a glance.
SHAPES a first word gives a line a shape, when that helps: ask (or end it with ?)  so (a conclusion)  for / against
       fact  do (a next step)  try (something to use or look at)  note. A line without one is a thought.
NAMES  each thing gets one from its own words, or say it first: [short] The thought …
       To refer to a thing, use its name or any words only it has.
CHANGE raise name   lower name   settle name: why   drop name: why   reopen name   done name   edit name: new words
       link one -- other: a word   unlink one -- other   move name under other   merge name into other   turn name into ask   under name
       Any number of these, and new thoughts, go in one board write. (There, link one -> other gives it a direction;
       on a line of its own the shell takes > for itself, so put quotes around it.)
KEEP IT TRUE   a question that has its answer says it: edit name: One map per project   settle name: why
       say name: words             a word about a thing. It goes behind it, beside what others said; nothing new on the map
       fold name: what stands now  a thread that has come to something: all that hangs from it goes behind it. What is still
                                   open stays by itself.   fold one, two into name: what stands now   unfold name
       board tidy [name]           when a board, or a branch, has gathered more talk than it needs: how to bring it back
                                   to what stands now, and all of it to work from. People have a button for it.
       board closer                draws what stands far apart together, once what was in between has gone
PAGES  A board can have pages, each a map of its own, for a branch that has grown into a subject by itself. Everything stays one board:
       names, ties and searches go across. (Not the small working pages of "try".)
       page name                   gives that branch a page; one line stays where it was, and opens it
       page [short] Some words     begins a new one. Indented under a thing, its line hangs there       unpage name   back on the map
       board look name             a page as it looks; its things are added with "under name", as always
RESTS  " | " says what holds a line up: a file (path or path:line), a link, words, or [name] for a thing on the board.
       If that thing is dropped, or the file changes, the board tells you what is shaken.
       So a thing is: only said, backed (something holds it up), settled, dropped, or shaken.
SHOW   A picture is taken in at a glance, a list of words hardly ever: whatever looks, is built, moves, compares or changes gets one.
       A drawing, under its line:  \`\`\`svg 240x150   one <svg>, colours by name: var(--ink) var(--soft) var(--line) var(--accent) var(--good)
       A picture of the real thing, on any line:  Keith Haring, for the dance | haring.jpg 200 | https://…  (200 wide, whole when tapped)
TRY    board try "What it is" page.html --near name [--size 360x480]     a small page to use, right on the map
       the same with its name instead of words puts a new version in its place: board try name page.html
       In write: try What it is, and under it a fence: \`\`\`html 360x480  \`\`\`table (a | b)  \`\`\`bars (name: 12 ms), or code;
       or  try What it is | shot.png
CODE   Its lines are numbered. Indented under it,  3: words  is a note that points at line 3, and  7-8: words  at two of them;
       edit note: 4:  points it at another. Change the code (edit name: and a new fence) and its notes go along with their lines.
       People tap a line to ask about that one.
GUESS  A question to try before the answer shows:  \`\`\`guess  one choice to a line, = before the right one, why after //
       board read name  says what someone chose.
       Options told apart by the same few points read best as a table under their question.
       A page is one file, has no network, and gets --ink --soft --line --paper --accent
NAMES TO USE WITH @   A board can know people, places, terms by name. A list of them is a thing like any other, with a fence:
       \`\`\`names   one to a line:  Ada Lovelace // wrote the first program | ada.jpg | https://…     (picture, link and other names are optional)
       Then @ada-lovelace in any line shows her name and face, and whoever answers knows who is meant. People get the names as they type @.
       A line with nothing but @ada-lovelace stands for her: one such line each, and links with a word between them, make a map of people.
       edit people: and a fence with  + Grace Hopper // …  or  - Ada Lovelace  changes the list and leaves the rest. A long list goes in from a
       file: board write < people.txt     board find words  looks among the names too
WITH PEOPLE   Which look? @robin          puts it to that person: it stands out for them until they answer. Only for what is really theirs to say
              board reply name "words"    (the same as say)     board wait [--for 10m] [--all]   until someone leaves a spark (--all: on any board)
              A spark may be a photo: the answer to board wait, and board read name, say where it is kept.
              When nobody waits, the page starts a Claude for it, with the board's tools only: board answers  how that went.
              board wait --watch --for 8h   to run in the background while you work: it ends when someone says or decides
                                  something, also if that was just before, and leaves the answer to that Claude
              board undo                  takes back your last write
              --as scout                  sign as someone else, for a helper with its own name
              --on recap                  another board; without it, the board of this project
              export BOARD=recap BOARD_AS=scout    saves saying either every time
TOOL   board wish "what was missing"      board friction   what went wrong in use on every board, to fix next
                                          (--done once that is dealt with; --before shows it all again)
       board open                         the page to watch it on`;

process.on("uncaughtException", (e) => {
  console.error("✗ " + e.message);
  process.exit(1);
});
const argv = process.argv.slice(2),
  take = (k: string) => {
    const i = argv.indexOf("--" + k);
    if (i < 0) return undefined;
    const v = argv[i + 1];
    if (v === undefined) die(`--${k} needs a value`);
    argv.splice(i, 2);
    return v;
  },
  flag = (k: string) => {
    const i = argv.indexOf("--" + k);
    if (i < 0) return false;
    argv.splice(i, 1);
    return true;
  };
function die(s: string): never {
  throw new Error(s);
}
const named = take("on"),
  on = named ?? boardHere(),
  under = take("near") ?? take("under");
const who: Who = { by: (take("as") ?? process.env.BOARD_AS ?? "claude").toLowerCase(), s: process.env.CLAUDE_CODE_SESSION_ID?.slice(0, 8) };
const cfg = config(),
  t0 = performance.now(),
  call: Call = { at: Date.now(), by: who.by, s: who.s, cmd: "", ms: 0, out: 0 };
const mine = (e: Entry) => e.by === who.by && (!who.s || e.s === who.s);
const answered = (since: Entry[], s: Spark) =>
  since.some(
    (e) =>
      who.s &&
      mine(e) &&
      e.ops.some(
        (o) => ("id" in o && (o.id === s.id || o.id === s.t.id)) || (o.op === "add" && (o.parent === s.id || o.parent === s.t.id)),
      ),
  );
const say = (s: string) => {
  call.out += s.length;
  console.log(s);
};
const need = () => {
  if (!exists(on))
    die(
      `no board called ${on} yet. The first write makes it: board write <<'E' …${
        boards().length
          ? ` (there are: ${boards()
              .map((b) => b.name)
              .join(", ")})`
          : ""
      }`,
    );
  return load(on);
};
const get = (b: Board, ref: string) => {
  const f = find(b, ref);
  if ("slip" in f) die(f.slip);
  return f.id;
};
/** where a picture is kept, for whoever can open a file */
const shownIn = (name: string, s: Pick<Spark, "t" | "said">) => {
  const y = s.said ? s.said.body : s.t.body;
  return y?.t === "image" ? `\n  its picture: ${pictureFile(name, y.file)}` : "";
};
/** and where those are that came with what was said */
const pictured = (name: string, t: Thing) =>
  t.talk
    .flatMap((s) => (s.body?.t === "image" ? [`\n  the picture with "${s.text.slice(0, 40)}": ${pictureFile(name, s.body.file)}`] : []))
    .join("");
const span = (s: string) => {
  const m = s.match(/^(\d+(?:\.\d+)?)(ms|s|m|h)?$/);
  if (!m) die(`--for takes 30s, 10m or 1h`);
  return +m[1] * { ms: 1, s: 1e3, m: 6e4, h: 36e5 }[(m[2] ?? "s") as "s"];
};

function nudge(b: Board) {
  const w = passOn(on, b);
  if (w) say(w);
}
async function put(text: string, strict = false) {
  const r = await act(on, text, who, { under, strict });
  say(r.text);
  call.made = r.ops;
  if (r.slips.length) {
    call.slips = r.slips;
    process.exitCode = 1;
  }
  if (r.to && who.s)
    say(
      `${r.to} sees it on the board. To hear the answer while you work on, run this in the background, unless it runs already: board wait --watch --for 8h`,
    );
  nudge(r.board);
}

const cmd = argv.shift() ?? "stand";
call.cmd = cmd;
const LINE = [...KINDS, ...VERBS.filter((v) => v !== "under")] as string[];
try {
  if (cmd === "help" || cmd === "--help" || cmd === "-h" || argv.includes("--help")) say(HELP);
  // (board move a -> b: the shell has made a file called b of this and left us "a -")
  else if (["move", "link", "unlink", "merge"].includes(cmd) && argv.at(-1) === "-")
    die(
      `the shell took ">" for itself and sent this to a file: ${cmd === "move" ? "board move one under other" : cmd === "merge" ? "board merge one into other" : `put quotes around it, board ${cmd} "one -> other"`}`,
    );
  else if (LINE.includes(cmd)) await put(`${cmd} ${argv.join(" ")}`, true);
  else if (cmd === "write") {
    const f = argv[0];
    if (!f && process.stdin.isTTY) die("lines come in on stdin: board write <<'E'");
    await put(f ? readFileSync(f, "utf8") : await Bun.stdin.text());
  } else if (cmd === "stand") {
    const { log, board, damaged } = need(),
      stale = [...board.things.values()]
        .filter((t) => t.state !== "dropped")
        .flatMap((t) =>
          t.src
            .map((s) => ({ s, c: changed(s) }))
            .filter((x) => x.c)
            .map((x) => ({ id: t.id, what: `${srcText(x.s, HOME)} (${x.c})` })),
        );
    say(standing(on, board, log, { people: cfg.people, since: seen(on, who), mine, home: HOME, stale }));
    if (damaged) say(`\n${plural(damaged, "damaged line")} in the log passed over`);
    markSeen(on, who, log.length);
  } else if (cmd === "read") {
    const max = take("words"),
      fresh = flag("new"),
      code = flag("page"),
      { log, board } = need();
    if (fresh) {
      const s = seen(on, who),
        x = news(board, log, s?.n ?? 0, mine);
      say(x.ids.size ? outline(board, { only: x.ids, bodies: true, home: HOME, people: cfg.people }).text : "nothing new");
    } else if (argv.length) {
      const id = get(board, argv.join(" "));
      say(
        max
          ? outline(board, { at: id, max: +max, home: HOME, people: cfg.people }).text
          : closeUp(board, id, HOME, cfg.people, quote, code) +
              shownIn(on, { t: board.things.get(id)! }) +
              pictured(on, board.things.get(id)!),
      );
    } else
      say(outline(board, { max: max ? +max : undefined, bodies: !max, code, home: HOME, people: cfg.people }).text || "an empty board");
    if (!argv.length) markSeen(on, who, log.length);
    nudge(board);
  } else if (cmd === "look") {
    const dark = flag("dark"),
      phone = flag("phone"),
      clean = flag("clean"),
      open = flag("open"),
      out = take("out"),
      { log, board } = need(),
      { look } = await import("./look.ts");
    say(
      await look(on, {
        at: argv.length ? get(board, argv.join(" ")) : undefined,
        open,
        dark,
        phone,
        clean,
        out: out && resolve(out),
      }),
    );
    markSeen(on, who, log.length);
    nudge(board);
  } else if (cmd === "find") {
    const { board } = need(),
      sure = firmness(board),
      hit = search(board, argv.join(" ")),
      names = whoHas(board, argv.join(" ")),
      top = hit.slice(0, 12);
    say(
      hit.length
        ? top
            .map((t) => {
              const f = sure.get(t.id)!.sure;
              return `${t.kind === "idea" ? "" : t.kind + " "}[${t.id}] ${t.text}${t.more ? " // " + t.more : ""} (${t.kind === "ask" && f === "said" ? "open" : f}${t.parent ? `, in [${t.parent}]` : ""})`;
            })
            .join("\n") + (hit.length > 12 ? `\n… ${hit.length - 12} more; another word narrows it` : "")
        : names.length
          ? "nothing on the map with those words"
          : "nothing with those words",
    );
    if (names.length)
      say(
        `names: ${names
          .slice(0, 20)
          .map((w) => meant([w]))
          .join("\n       ")}${names.length > 20 ? `\n       … ${names.length - 20} more` : ""}`,
      );
  } else if (cmd === "reply") {
    const { board } = need(),
      id = get(board, argv.shift() ?? "");
    const text = argv.join(" ").trim();
    if (!text) die("an answer needs words");
    // (one answer, whatever is in it)
    await put(`say ${id}: ${text.replace(/\s*\n\s*/g, " ")}`, true);
  } else if (cmd === "try") {
    const size = take("size"),
      file = argv.pop() ?? "",
      what = argv.join(" ");
    if (!what || !existsSync(file))
      die(what && file ? `no file ${file}: board try "What it is" page.html --near name` : 'board try "What it is" page.html --near name');
    if (size && !/^\d+x\d+$/.test(size)) die("--size is width x height, like 360x480");
    const old = exists(on) ? load(on).board.things.get(what.toLowerCase()) : undefined,
      at = `${resolve(file)}${/\.html?$/i.test(file) && size ? " " + size : ""}`;
    await put(old ? `edit ${old.id}: | ${at}` : `try ${what} | ${at}`, true);
  } else if (cmd === "wait") {
    const until = Date.now() + span(take("for") ?? "9m"),
      every = flag("all"),
      watch = flag("watch"),
      had = new Map<string, number>();
    let found = false;
    if (!every) need();
    // (--watch only wants to hear of it: someone else may answer. It goes on from where this session last heard them out)
    const stop = watch
      ? () => {
          for (const [name, n] of had) markHeard(name, who, n);
        }
      : listening(who.by, every ? "" : on);
    if (watch)
      for (const x of every ? boards() : [{ name: on }]) {
        const { log } = readLog(x.name);
        had.set(x.name, heard(x.name, who, log));
      }
    process.on("SIGTERM", () => {
      stop();
      process.exit(0);
    });
    process.on("SIGINT", () => {
      stop();
      process.exit(0);
    });
    for (;;) {
      for (const name of every ? boards().map((b) => b.name) : [on]) {
        const { log } = readLog(name);
        const from = had.get(name) ?? 0;
        if (from === log.length) continue;
        had.set(name, log.length);
        const b = replay(log),
          w = watch
            ? log
                .slice(from)
                .flatMap((e, i) => (cfg.people.includes(e.by) ? [{ e, i: from + i }] : []))
                .flatMap(({ e, i }) =>
                  e.ops
                    .flatMap((o): Spark[] => {
                      // (it may have gone behind something already)
                      const id = o.op === "say" ? o.name : o.op === "add" ? o.id : "",
                        t = b.things.get(id),
                        gone = t ? null : saidOf(b, id);
                      if (t) return [{ id, t }];
                      if (gone) return [{ id, ...gone }];
                      const it = o.op === "set" && (o.state !== undefined || o.lift !== undefined) && b.things.get(o.id);
                      return it ? [{ id: it.id, t: { ...it, by: `${e.by} ${(o.op === "set" && o.state) || "changed"}` } }] : [];
                    })
                    // (what this session has itself answered since, it knows)
                    .filter((s) => !answered(log.slice(i + 1), s)),
                )
            : sparks(b, cfg.people);
        if (w.length) {
          say(w.map((t) => (every ? `on the board ${name}, ` : "") + spark(b, t) + shownIn(name, t)).join("\n"));
          if (!watch)
            takeUp(
              name,
              w.map((s) => s.id),
              who.by,
            );
          found = true;
        }
      }
      if (found) {
        if (watch && cfg.answer)
          say(
            "The page's Claude answers there within a minute or so, from the board alone: it has no files and no web. Look at what it made of it (board read --new), do what it couldn't, and what it means for your work is yours. Then wait again.",
          );
        break;
      }
      if (Date.now() > until) {
        say("nothing yet");
        process.exitCode = 2;
        break;
      }
      await Bun.sleep(400);
    }
    stop();
  } else if (cmd === "tidy") {
    // (a session does it itself: it knows more than a Claude started for it would)
    const { board } = need(),
      { TIDY, toTidy } = await import("./answer.ts");
    say(`${TIDY}\n\n${toTidy(on, argv.length ? get(board, argv.join(" ")) : undefined)}`);
    markSeen(on, who, load(on).log.length);
  } else if (cmd === "closer") {
    need();
    say(drawIn(on, who) ? "Drawn together. board undo puts everything back where it stood" : "It is as close together as it gets");
  } else if (cmd === "undo") {
    const r = undo(on, who, argv[0]);
    const ids = [...new Set(r.entry.ops.map((o) => ("id" in o ? o.id : "")).filter(Boolean))],
      // (only where a decision was taken back: undoing a raise says nothing about the decision before it)
      still = ids.filter(
        (i) => r.board.things.get(i)?.state && r.entry.ops.some((o) => o.op === "set" && o.id === i && o.state !== undefined),
      );
    say(
      `took back ${r.entry.id}: ${
        ids
          .slice(0, 12)
          .map((i) => `[${i}]`)
          .join(" ") || r.entry.ops[0].op
      }` +
        (still.length
          ? `\nstill, from an earlier write: ${still.map((i) => `[${i}] ${r.board.things.get(i)!.state}`).join(", ")}. Undo again, or reopen it`
          : ""),
    );
  } else if (cmd === "log") {
    const { log, board } = need();
    say(
      log
        .slice(-(+argv[0] || 20))
        .map(
          (e) =>
            `${e.id}  ${ago(e.at).padEnd(11)} ${e.by.padEnd(8)} ${board.undone.has(e.id) ? "(undone) " : ""}${e.ops
              .map((o) =>
                o.op === "add"
                  ? `+${o.page ? "page" : o.kind} [${o.id}]`
                  : o.op === "set"
                    ? `${o.page !== undefined ? (o.page ? "page" : "unpage") : o.state === undefined ? "changed" : o.state || "reopened"} [${o.id}]`
                    : o.op === "anew"
                      ? "laid out afresh"
                      : o.op === "undo"
                        ? `undo ${o.entry}`
                        : o.op === "merge"
                          ? `merge [${o.id}] into [${o.into}]`
                          : o.op === "fold"
                            ? `fold [${o.id}] behind [${o.into}]`
                            : o.op === "say"
                              ? `said of [${o.id}]`
                              : o.op === "unfold"
                                ? `unfold [${o.name ?? o.id}]`
                                : o.op === "guess"
                                  ? `a guess at [${o.id}]`
                                  : o.op === "names"
                                    ? `names of [${o.id}]: ${[...(o.add ?? []).map((w) => "+" + w.id), ...(o.drop ?? []).map((w) => "-" + w)].join(" ")}`
                                    : `${o.op} ${o.from} -> ${o.to}`,
              )
              .join(", ")
              .slice(0, 160)}`,
        )
        .join("\n"),
    );
  } else if (cmd === "boards")
    say(
      boards()
        .map((b) => {
          const to = asked(load(b.name).board).map((t) => t.to!);
          return `${b.name === on ? "*" : " "} ${b.name}  ${ago(b.at)}${[...new Set(to)].map((p) => `  ${to.filter((x) => x === p).length} for ${p}`).join("")}`;
        })
        .join("\n") || "no boards yet",
    );
  else if (cmd === "wish") {
    need();
    call.wish = argv.join(" ");
    say("noted");
  } else if (cmd === "friction" && flag("done")) {
    dealtWith(Date.now());
    say("friction starts anew from here");
  } else if (cmd === "friction") {
    // (of every board, or of the one that was named; and only what came since the last time it was dealt with)
    const from = flag("before") ? 0 : dealtWith(),
      all = (named ? [named] : boards().map((b) => b.name)).flatMap((b) =>
        calls(b)
          .filter((c) => c.at > from)
          .map((c) => ({ ...c, b })),
      ),
      by = new Map<string, number>(),
      bad = all.filter((c) => c.slips || c.error),
      n = new Map<string, string[]>();
    for (const c of all) by.set(c.cmd, (by.get(c.cmd) ?? 0) + 1);
    for (const c of bad)
      for (const s of c.slips ?? [{ text: c.cmd, slip: c.error! }]) {
        const k = s.slip.replace(/"[^"]*"|\[[^\]]*\]/g, "…");
        n.set(k, [...(n.get(k) ?? []), `${s.text.slice(0, 100)}   (${c.by} on ${c.b}, ${ago(c.at)})`]);
      }
    const slow = [...all]
      .filter((c) => c.cmd !== "wait")
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 3);
    say(
      [
        `${plural(all.length, "call")}${from ? ` since ${ago(from)}` : ""}, ${bad.length} with something not read: ${[...by]
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => `${k} ${v}`)
          .join(", ")}`,
        ...[...n].sort((a, b) => b[1].length - a[1].length).map(([k, v]) => `  ${v.length}× ${k}\n     e.g. ${v.at(-1)!}`),
        ...(slow.length ? ["slowest: " + slow.map((c) => `${c.cmd} ${Math.round(c.ms)} ms`).join(", ")] : []),
        ...all.filter((c) => c.wish).map((c) => `wish (${c.by} on ${c.b}): ${c.wish}`),
      ].join("\n"),
    );
  } else if (cmd === "serve") {
    const { serve } = await import("./server.ts");
    const { answering, tidy } = await import("./answer.ts"),
      s = serve({ port: cfg.port, answers: true, tidy });
    answering();
    console.log(`board: http://localhost:${s.port}`);
    await new Promise(() => {});
  } else if (cmd === "mcp") {
    const { mcp } = await import("./mcp.ts");
    await mcp(on, { by: who.by, s: process.env.BOARD_S ?? "page", on: process.env.BOARD_ON?.split(" ") });
  } else if (cmd === "answers") {
    const f = resolve(root(), "answers.jsonl"),
      l: Run[] = existsSync(f)
        ? readFileSync(f, "utf8")
            .trim()
            .split("\n")
            .slice(-(+argv[0] || 10))
            .map((x) => JSON.parse(x))
        : [];
    say(
      l
        .map(
          (r) =>
            `${ago(r.at).padEnd(11)} ${r.board} [${r.spark}] ${r.ok ? "answered" : "not answered: " + r.why} in ${Math.round(r.ms / 1000)} s${r.model ? ` (${r.model}, ${r.turns ?? "?"} turns)` : ""}`,
        )
        .join("\n") || "none yet",
    );
  } else if (cmd === "open") {
    const url = `http://localhost:${cfg.port}/${encodeURIComponent(on)}`,
      up = async () => {
        try {
          return (await (await fetch(`http://localhost:${cfg.port}/healthz`)).json()).board === true;
        } catch {
          return false;
        }
      };
    if (!(await up())) {
      const p = Bun.spawn([process.execPath, resolve(import.meta.dir, "cli.ts"), "serve"], {
        stdio: ["ignore", "ignore", "ignore"],
        cwd: HOME,
        env: { ...process.env },
      });
      p.unref();
      for (let i = 0; i < 40 && !(await up()); i++) await Bun.sleep(100);
      if (!(await up())) die(`the page didn't start on port ${cfg.port}`);
      say(`started, pid ${p.pid}`);
    }
    say(url);
  } else if (/\s|[^\x00-\x7f]/.test(cmd)) {
    call.cmd = "thought";
    await put([cmd, ...argv].join(" "));
  } else
    die(
      `no "${cmd}" here. board help shows what there is${existsSync(cmd) ? `; to write a file's lines: board write ${basename(cmd)}` : ""}`,
    );
} catch (e: any) {
  call.error = e.message;
  console.error("✗ " + e.message);
  process.exitCode = 1;
}
call.ms = Math.round(performance.now() - t0);
if (cmd !== "serve" && cmd !== "open" && cmd !== "mcp") logCall(on, call);
export { dirOf };
