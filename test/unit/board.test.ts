import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asked, firmness, glance, leaves, replay, sheets, sparks, thin, view, waiting } from "../../src/core.ts";
import { find } from "../../src/lang.ts";
import { bodySize, chart } from "../../src/map.ts";
import { put } from "../../src/act.ts";
import { move, sound } from "../../src/moves.ts";
import { ground, ties } from "../../src/salience.ts";
import { closeUp, outline, standing } from "../../src/read.ts";
import { boardHere, changed, config, drawIn, load, markSeen, quote, readLog, seen, undo, write, writeOps } from "../../src/store.ts";

process.env.USER = "robin"; // (whoever runs this)
const home = mkdtempSync(join(tmpdir(), "board-test-"));
process.env.BOARD_HOME = home;
afterAll(() => rmSync(home, { recursive: true }));
let n = 0,
  b = "";
beforeEach(() => {
  b = "t" + ++n;
});
const me = { by: "claude", s: "one" },
  w = (t: string, o = {}) => write(b, t, me, o);
const SEED = `ask [store] Which store?\n  idea [sqlite] SQLite\n    for One file | the docs\n    against Two writers\n  idea [files] Plain files\n  so [pick] SQLite it is | [sqlite]`;

describe("the language", () => {
  test("indent says what belongs to what", () => {
    const r = w(SEED);
    expect(r.slips).toEqual([]);
    expect(r.board.things.get("sqlite")!.parent).toBe("store");
    expect([...r.board.things.values()].filter((t) => t.parent === "sqlite").map((t) => t.kind)).toEqual(["for", "against"]);
    expect(r.board.things.get("pick")!.rests).toEqual(["sqlite"]);
  });
  test("the ! and the [name] may come in any order", () => {
    const r = w("do ! [a] One\n[b] !! Two\ndo! [c] Three\n!!! [d] Four");
    expect(r.slips).toEqual([]);
    expect(["a", "b", "c", "d"].map((i) => [r.board.things.get(i)!.text, r.board.things.get(i)!.lift])).toEqual([
      ["One", 1],
      ["Two", 2],
      ["Three", 1],
      ["Four", 3],
    ]);
  });
  test("a line needs no first word; one that ends in ? asks; ! lifts; a tie needs no direction", () => {
    const r = w("Paper\n  calm, not heavy\n  How does it move?\n  !! [big] This one\nlink big -- calm: feels like\n什麼會讓它活起來？");
    expect(r.slips).toEqual([]);
    const t = [...r.board.things.values()];
    expect(t.map((x) => x.kind)).toEqual(["idea", "idea", "ask", "idea", "ask"]);
    expect(r.board.things.get("big")!.lift).toBe(2);
    expect(ties(r.board).map((l) => l.way)).toEqual([false]);
  });
  test("a thought may start with a changing word; a real change that misses says so", () => {
    const r = w("Looks\n  drop shadows look heavy to some\n  settle on a warm grey");
    expect(r.slips).toEqual([]);
    expect(r.board.things.size).toBe(3);
    expect(w("drop nosuch: gone").slips.length).toBe(1);
    expect(write(b, "drop the thing nobody made here", me, { strict: true }).slips.length).toBe(1);
  });
  test("few words first, the rest behind them; long lines are told", () => {
    const r = w(
      "[a] Calm wins // every heavy look was turned down so far\n  A very long line that goes on and on about many things, far past what anyone takes in at a glance",
    );
    const t = r.board.things.get("a")!;
    expect([t.text, t.more]).toEqual(["Calm wins", "every heavy look was turned down so far"]);
    expect(r.long.length).toBe(1);
    expect(glance([...r.board.things.values()][1]).head.length).toBeLessThan(60);
    expect(glance({ text: "短" }).cut).toBe(false);
    w("edit a: | https://example.com/x");
    expect(load(b).board.things.get("a")!.text).toBe("Calm wins");
  });
  test("a line that can't be used says why, and its children don't land elsewhere", () => {
    const r = w("ask [q] One?\n  idea [q] taken\n    for orphan\n  idea [ok] Fine");
    expect(r.slips.length).toBe(2);
    expect(r.board.things.size).toBe(2);
    expect(r.board.things.get("ok")!.parent).toBe("q");
  });
  test("a page comes from its file, with its size, and a new version takes its place", () => {
    const f = join(home, "p.html");
    writeFileSync(f, "<p>one");
    w(`Idea\n  try [p] The page | ${f} 300x200`);
    expect(load(b).board.things.get("p")!.body).toEqual({ t: "html", html: "<p>one", w: 300, h: 200 });
    writeFileSync(f, "<p>two");
    w(`edit p: | ${f}`);
    const t = load(b).board.things.get("p")!;
    expect((t.body as any).html).toBe("<p>two");
    expect(t.text).toBe("The page");
  });
  test("names come from the words, never twice", () => {
    const r = w("ask Which colour for links?\n  idea Blue links\n  idea Blue links");
    expect(new Set(r.made).size).toBe(3);
  });
  test("中文 gets names and is found by its words", () => {
    const r = w("ask 我們什麼時候需要伺服器？\n  idea 手機要看的時候");
    expect(r.slips).toEqual([]);
    w("settle 手機: 對");
    expect([...load(b).board.things.values()][1].state).toBe("settled");
  });
  test("a thing is found by any words only it has; else the choices are named", () => {
    w(SEED);
    expect(w("settle Plain files because simple").slips).toEqual([]);
    expect(load(b).board.things.get("files")!.why).toBe("simple");
    expect(w("drop sq xx").slips[0].slip).toContain("nothing here is called");
    w("under store\nidea [f2] Plain text");
    expect(w("drop plain").slips[0].slip).toContain("could be");
  });
  test("a near miss is offered", () => {
    w(SEED);
    expect(w("drop sqlit").slips.length + 0).toBe(1);
    expect(w("drop sqllite").slips[0].slip).toContain("[sqlite]");
  });
  test("a colon in a reason or an edit survives", () => {
    w(SEED);
    w("edit files: Files: one per board");
    expect(load(b).board.things.get("files")!.text).toBe("Files: one per board");
  });
  test("figures: table, bars, html, and one that isn't closed", () => {
    const r = w(
      "ask [q] Q?\n  show [t] A table\n    ```table\n    a | b\n    --|--\n    1 | 2\n    ```\n  show [r] Bars\n    ```bars\n    x: 1,200 ms\n    ```\n  show [h] Page\n    ```html\n    <p>hi</p>",
    );
    expect(r.slips.map((s) => s.slip)).toEqual([expect.stringContaining("never closed")]);
    expect(r.board.things.get("t")!.body).toEqual({
      t: "table",
      rows: [
        ["a", "b"],
        ["1", "2"],
      ],
    });
    expect((r.board.things.get("r")!.body as any).rows[0].n).toBe(1200);
    expect((r.board.things.get("h")!.body as any).html).toBe("<p>hi</p>");
  });
  test("code keeps its shape, however far in its fence stands", () => {
    const code = "def f():\n  n = 0\n\n  return n",
      at = (fence: number, by: number) =>
        [
          `[c${fence}${by}] try Code`,
          " ".repeat(fence) + "```py",
          ...code.split("\n").map((l) => l && " ".repeat(by) + l),
          " ".repeat(fence) + "```",
        ].join("\n");
    // (as far in as its fence, further left than it, further in)
    for (const [fence, by, off] of [
      [0, 0, 0],
      [4, 4, 0],
      [2, 0, 0],
      [4, 1, 0],
      [2, 4, 2],
    ])
      expect((w(at(fence, by)).board.things.get(`c${fence}${by}`)!.body as any).text).toBe(code.replace(/^(?=.)/gm, " ".repeat(off)));
  });
  test("loops are refused", () => {
    w(SEED);
    expect(w("move store -> sqlite").slips.length).toBe(1);
    expect(w("link store -> store").slips.length).toBe(1);
  });
});

describe("how firm it is", () => {
  test("backed by a source, shaken when what it rests on goes, and well again", () => {
    w(SEED);
    const at = () => firmness(load(b).board);
    expect(at().get("sqlite")!.sure).toBe("backed");
    expect(at().get("files")!.sure).toBe("said");
    w("settle pick\ndrop sqlite: too slow");
    expect(at().get("pick")).toEqual({ sure: "shaken", because: "sqlite" });
    w("reopen sqlite");
    expect(at().get("pick")!.sure).toBe("settled");
  });
  test("a settled answer closes its question, a shaken one opens it again, and so does a person", () => {
    w(SEED);
    const q = () => firmness(load(b).board).get("store")!.sure;
    expect(q()).toBe("said");
    w("settle pick");
    expect(q()).toBe("settled");
    w("drop sqlite");
    expect(q()).toBe("said");
    w("reopen sqlite");
    expect(q()).toBe("settled");
    Bun.sleepSync(3);
    w("reopen store");
    expect(q()).toBe("said");
  });
  test("a conclusion may come before what it rests on; a wrong name costs the name, not the line", () => {
    const r = w("ask [q] Q?\n  so [c] First | [late] [nope]\n  fact [late] Later");
    expect(r.board.things.get("c")!.rests).toEqual(["late"]);
    expect(r.slips.length).toBe(1);
    expect(r.slips[0].slip).toContain("is on the board, but");
  });
  test("what follows `under` goes there, questions too", () => {
    w(SEED);
    const r = w("under store\nask [sub] Smaller?\n  idea [i] Hm");
    expect(r.board.things.get("sub")!.parent).toBe("store");
    expect(r.board.things.get("i")!.parent).toBe("sub");
  });
  test("things resting on each other don't hang", () => {
    w("ask [q] Q?\n  fact [a] A\n  fact [c] C | [a]\nedit a: A | [c]");
    expect(firmness(load(b).board).get("a")!.sure).toBe("said");
  });
  test("thin spots", () => {
    const r = w("ask [q] Q?\n  idea [one] One\nask [e] Empty?");
    expect(thin(r.board).join("\n")).toContain("[q] has one idea and no rival");
    expect(thin(r.board).join("\n")).toContain("[e] is asked, with nothing under it");
  });
  test("a source knows when its file changed, but not when its line only moved", () => {
    const f = join(home, "a.txt");
    writeFileSync(f, "one\ntwo\n");
    w(`ask [q] Q?\n  fact [l] line | ${f}:2\n  fact [w] whole | ${f}`);
    const s = (i: string) => changed(load(b).board.things.get(i)!.src[0]);
    expect(s("l")).toBe("");
    writeFileSync(f, "zero\none\ntwo\n");
    expect(s("l")).toBe("");
    expect(s("w")).toBe("changed");
    writeFileSync(f, "zero\n");
    expect(s("l")).toBe("changed");
    rmSync(f);
    expect(s("l")).toBe("gone");
  });
});

describe("the log", () => {
  test("adds up the same, whoever reads it", () => {
    w(SEED);
    w("settle pick");
    const a = load(b).board,
      c = replay(readLog(b).log);
    expect([...a.things]).toEqual([...c.things]);
    expect(replay(readLog(b).log, 1).things.get("pick")!.state).toBe("");
  });
  test("a board is made by its first line and by nothing else: looking, asking and undoing leave nothing behind", () => {
    const at = join(process.env.BOARD_HOME!, "nobody");
    load("nobody");
    readLog("nobody");
    expect(() => undo("nobody", me)).toThrow("nothing of claude's to undo");
    expect(drawIn("nobody", me)).toBe(false);
    expect(existsSync(at)).toBe(false);
    write("nobody", "[now] It is here now", me);
    expect(existsSync(at)).toBe(true);
  });
  test("undo takes back your last write, not someone else's, and won't pull the floor out", () => {
    w(SEED);
    write(b, "drop files", { by: "scout" });
    w("drop sqlite");
    undo(b, me);
    expect(load(b).board.things.get("sqlite")!.state).toBe("");
    expect(load(b).board.things.get("files")!.state).toBe("dropped");
    expect(() => undo(b, me)).toThrow("stands on that: [files]");
  });
  test("a line cut short by a crash is passed over and the next write is whole", () => {
    w(SEED);
    appendFileSync(join(home, b, "log.jsonl"), '{"id":"x","at":1,"by":"cl');
    expect(load(b).damaged).toBe(1);
    w("settle pick");
    const r = load(b);
    expect(r.damaged).toBe(1);
    expect(r.board.things.get("pick")!.state).toBe("settled");
  });
  test("a lock left by a dead writer is taken away", () => {
    w(SEED);
    const l = join(home, b, ".lock");
    mkdirSync(l);
    utimesSync(l, new Date(0), new Date(0));
    expect(w("settle pick").touched).toEqual(["pick"]);
  });
  test("eight processes writing at once lose nothing", async () => {
    w("ask [q] Q?");
    const cli = join(import.meta.dir, "../../src/cli.ts");
    await Promise.all(
      Array.from(
        { length: 8 },
        (_, k) =>
          Bun.spawn(
            [
              process.execPath,
              "-e",
              `import {write} from ${JSON.stringify(join(import.meta.dir, "../../src/store.ts"))}; for (let i=0;i<10;i++) write(${JSON.stringify(b)}, "fact same words again", {by:"w${k}"}, {under:"q"})`,
            ],
            { env: { ...process.env, BOARD_HOME: home } },
          ).exited,
      ),
    );
    const r = load(b);
    expect(r.damaged).toBe(0);
    expect(r.log.length).toBe(81);
    expect(r.board.things.size).toBe(81);
    expect(r.board.lost).toEqual([]);
    expect(cli).toBeTruthy();
  }, 30000);
  test("the board in words is on disk after every write", () => {
    w(SEED);
    expect(readFileSync(join(home, b, "board.md"), "utf8")).toContain("[sqlite] SQLite");
  });
});

describe("reading", () => {
  test("claims before reasons when words are short", () => {
    w(SEED);
    expect(outline(load(b).board, { max: 60 }).text).toContain("so [pick]");
    const r = outline(load(b).board, { max: 16 });
    expect(r.text).toContain("SQLite it is");
    expect(r.text).not.toContain("Two writers");
    expect(r.hidden).toBeGreaterThan(0);
  });
  test("where things stand names what's shaken, waiting and new", () => {
    w(SEED);
    markSeen(b, me, 1);
    w("settle pick\ndrop sqlite");
    write(b, "a fresh look", { by: "scout" }, { under: "files" });
    writeOps(b, [{ op: "add", id: "n1", kind: "note", text: "Why not files?", parent: "sqlite" }], { by: "robin" });
    const { board, log } = load(b),
      s = standing(b, board, log, { people: ["robin"], since: seen(b, me), mine: (e) => e.by === "claude" });
    expect(s).toContain("SHAKEN");
    expect(s).toContain("WAITING FOR YOU");
    expect(s).toContain("robin: “Why not files?”");
    expect(s).toMatch(/NEW since[^]*a fresh look/);
    expect(closeUp(board, "sqlite")).toContain("holds up: [pick]");
  });
  test("a note waits until an agent answers it, and again when the person writes back", () => {
    w(SEED);
    const v = { by: "robin" },
      at = () => waiting(load(b).board, ["robin"]).map((t) => t.id);
    writeOps(b, [{ op: "add", id: "n1", kind: "note", text: "Hm?", parent: "files" }], v);
    expect(at()).toEqual(["n1"]);
    w("note Because", { under: "n1" });
    expect(at()).toEqual([]);
    writeOps(b, [{ op: "add", id: "n2", kind: "note", text: "Still?", parent: "n1" }], v);
    expect(at().length).toBe(1);
  });
});

describe("what the fresh agents stumbled on", () => {
  test("a short read keeps to the few words and names what it leaves out", () => {
    w("!! [a] Top // a long explanation that costs many words to read\n  [c] one\n  [d] two\n  [e] three | the docs");
    const r = outline(load(b).board, { max: 6 });
    expect(r.text).toContain("Top //…");
    expect(r.text).not.toContain("explanation");
    expect(r.text).toMatch(/… \d more: \[/);
  });
  test("coming closer shows what the source says, or that it has changed", () => {
    const f = join(home, "src.md");
    writeFileSync(f, "zero\nJiyu took 108 days\n");
    w(`[a] Jiyu | ${f}:2`);
    const { board } = load(b),
      at = () => closeUp(board, "a", home, [], quote);
    expect(at()).toContain('"Jiyu took 108 days"');
    writeFileSync(f, "new\nzero\nJiyu took 108 days\n");
    expect(at()).toContain('"Jiyu took 108 days"');
    writeFileSync(f, "x");
    expect(at()).toContain("(changed since)");
  });
});

describe("what is decided steps back, what is asked steps forward", () => {
  const people = ["robin"],
    up = (id: string) => ground(load(b).board, people).get(id)!;
  test("a question put to a person stands out until they answer, and closing it is an answer too", () => {
    w(`[top] Top\n  Which look? @${people[0]}\n  [mail] Write to someone@example.com or @nobody`);
    const q = [...load(b).board.things.values()].find((t) => t.to)!;
    expect([q.kind, q.text, q.to]).toEqual(["ask", "Which look?", people[0]]);
    expect(load(b).board.things.get("mail")!.text).toContain("@nobody");
    expect(up(q.id).why).toContain("for " + people[0]);
    expect(standing(b, load(b).board, load(b).log, { people, since: null, mine: () => true })).toContain(
      "WAITING FOR " + people[0].toUpperCase(),
    );
    write(b, "Ink", { by: people[0] }, { under: q.id });
    expect(asked(load(b).board)).toEqual([]);
    expect(waiting(load(b).board, people).length).toBe(1);
  });
  test("once a question is settled its options shrink, their pages too, and the answer stays", () => {
    w("ask! [q] Which?\n  [a] Dots\n  try [p] All three\n```html 400x300\n<p>x\n```");
    const was = [up("p").weight, up("a").weight, chart(load(b).log, people).spots.get("p")!.h];
    w("settle a: they said so");
    expect(up("p").past).toBe(1);
    expect(up("a").past).toBeUndefined();
    expect(up("p").weight).toBeLessThan(was[0]);
    expect(chart(load(b).log, people).spots.get("p")!.h).toBeLessThan(was[2] / 1.8);
    w("reopen a");
    expect(up("p").past).toBeUndefined();
  });
});

describe("tidying, and being told what came of it", () => {
  const people = config().people;
  test("merge folds one thing into another: its children, ties and what rests on it go along", () => {
    w("ask [q] Which?\n  [a] Dots\n    [a1] calm\n  [c] Points\n    [c1] quiet\n  so [s] Dots it is | [c]");
    const r = w("merge c into a");
    expect(r.slips).toEqual([]);
    const t = r.board.things;
    expect(t.get("c1")!.parent).toBe("a");
    expect(t.get("s")!.rests).toEqual(["a"]);
    expect(t.get("c")?.state ?? "dropped").toBe("dropped");
  });
  test("a capital makes an ordinary sentence of a line that begins like an order", () => {
    const r = w("Move things only by hand\nDrop shadows look heavy\nMerge is a hard word");
    expect(r.slips).toEqual([]);
    expect(r.board.things.size).toBe(3);
    expect(w("Drop move things only by hand").slips).toEqual([]);
  });
  test("the ! may stand before the shape too", () => {
    const r = w("! ask [q] Which?\n  !! so [s] This one\n  ! For now we wait");
    const t = r.board.things;
    expect([t.get("q")!.kind, t.get("q")!.lift, t.get("s")!.kind, t.get("s")!.lift]).toEqual(["ask", 1, "so", 2]);
    expect([...t.values()].at(-1)!.text).toBe("For now we wait");
  });
  test("a change says what it did to the map", async () => {
    w("[a] One\n[c] Two\n[d] Three\n  [e] Four");
    const r = await put(b, "raise c", me);
    expect(r.text).toContain("[c]");
    expect(r.text).toMatch(/stands \d+ of 4/);
  });
  test("merging loses nothing: the longer words, the ties and the height come along", () => {
    w("! [a] Loud // with a detail that matters\n[c] Quiet // short\n[d] Third\nlink a -> d: feeds");
    const t = w("merge a into c").board;
    expect(t.things.get("c")!.more).toBe("short / with a detail that matters");
    expect(t.things.get("c")!.lift).toBe(1);
    expect(t.links.some((l) => l.from === "c" && l.to === "d" && l.word === "feeds")).toBe(true);
  });
  test("the name may come before the shape", () => {
    const t = w("[q] ask Which one\n  [f] for It is quick\n  ! [s] so This one\n  [n] so far it holds").board.things;
    expect(["q", "f", "s", "n"].map((i) => t.get(i)!.kind)).toEqual(["ask", "for", "so", "idea"]);
    expect(t.get("s")!.lift).toBe(1);
    expect(t.get("n")!.text).toBe("so far it holds");
  });
  test("new words may repeat the old ones", () => {
    w("[wiki] The LLM Wiki: the agent writes, the person reads it");
    const r = w("edit wiki: The LLM Wiki: the agent writes");
    expect(r.slips).toEqual([]);
    expect(r.board.things.get("wiki")!.text).toBe("The LLM Wiki: the agent writes");
  });
  test("what is asked of a person comes with what is concluded so far", () => {
    w(`[q] Which look? @${people[0]}\n  [a] Paper\n  so [s] Paper reads best | [a]`);
    expect(standing(b, load(b).board, readLog(b).log, { people, since: null, mine: () => true })).toMatch(
      /WAITING FOR \w+\n  ask \[q\].*\n    so \[s\]/,
    );
  });
  test("the board says where it is thin, highest first, and once a source is named it's silent", () => {
    w("! ask [q] Which?\n  [a] One\nask [e] Empty?\nfact [f] Rain on 3 days of 10\nso [s] We wait");
    const say = () => standing(b, load(b).board, readLog(b).log, { people: [], since: null, mine: () => true });
    expect(say()).toContain("THIN\n  [q] has one idea and no rival");
    expect(say()).toContain("a fact with no source: [f]");
    expect(say()).toContain("[s] concludes");
    w("edit f: Rain on 3 days of 10 | the station's table");
    expect(say()).not.toContain("no source");
  });
});

describe("the map", () => {
  const big = () => {
    let t = "";
    for (let q = 0; q < 14; q++) {
      t += `Topic number ${q} with a few words\n`;
      for (let i = 0; i < 5; i++) t += `  Thought ${i} of ${q}, said in one line\n    for a reason\n    看看中文會不會重疊\n`;
    }
    return t;
  };
  const over = (a: ReturnType<typeof chart>) => {
    // (a gathered one is a dot at the foot of what it belongs to)
    const s = [...a.spots.values()].filter((q) => !q.in);
    let n = 0;
    for (let i = 0; i < s.length; i++)
      for (let j = i + 1; j < s.length; j++)
        if (Math.abs(s[i].x - s[j].x) < (s[i].w + s[j].w) / 2 && Math.abs(s[i].y - s[j].y) < (s[i].h + s[j].h) / 2) n++;
    return n;
  };
  test("small thoughts have no words from afar, so they take no room: one row of dots under what they belong to, in their order", () => {
    w(
      "!! [top] The top\n  ! [mid] A middle thing\n    note [a] One\n      note [b] Two\n        show [page] A page\n        ```html 200x100\n        <p>x</p>\n        ```\n    note [c] Three\n    note [d] Four\n  ! [other] Another\n    note [e] Alone, so it says what it says",
    );
    const a = chart(readLog(b).log, []),
      s = (i: string) => a.spots.get(i)!,
      m = s("mid"),
      l = ["a", "b", "c", "d"].map(s);
    expect(l.map((q) => q.in)).toEqual(["mid", "mid", "mid", "mid"]);
    expect([new Set(l.map((q) => q.y)).size, l.every((q, i) => !i || q.x > l[i - 1].x)]).toEqual([1, true]);
    expect(l.every((q) => Math.abs(q.x - m.x) < m.w / 2 && Math.abs(q.y - m.y) < m.h / 2)).toBe(true);
    // (what grew from one of them hangs from the thing they belong to; and one alone keeps its words)
    expect([s("page").of, s("page").in, s("e").in, s("e").w > 100]).toEqual(["mid", undefined, undefined, true]);
    expect(over(a)).toBe(0);
    // (a thing with four of them is hardly higher than it was without)
    expect(m.h - s("other").h).toBeLessThan(20);
    // (put somewhere by hand, one has room for its words again)
    writeOps(b, [{ op: "set", id: "c", pin: { x: 900, y: 500 } }], { by: "robin" });
    const c = chart(readLog(b).log, []).spots.get("c")!;
    expect([c.in, c.x, c.y]).toEqual([undefined, 900, 500]);
  });
  test("nothing lies on anything else, and it's quick", () => {
    w(big());
    const t0 = performance.now(),
      a = chart(readLog(b).log, []);
    expect(a.spots.size).toBe(224);
    expect(over(a)).toBe(0);
    expect(performance.now() - t0).toBeLessThan(2500);
  });
  test("everyone sees the same map, and it hardly moves when something is added", () => {
    for (const l of ["Paper", "Ink", "Water"]) {
      w(l);
      w("one\ntwo\nthree", { under: l });
    }
    const x = chart(readLog(b).log, []),
      y = chart(readLog(b).log, []);
    expect([...x.spots]).toEqual([...y.spots]);
    w("four", { under: "Ink" });
    const z = chart(readLog(b).log, []);
    let far = 0;
    for (const [i, s] of x.spots) far = Math.max(far, Math.hypot(s.x - z.spots.get(i)!.x, s.y - z.spots.get(i)!.y));
    expect(far).toBeLessThan(60);
  });
  test("what grows, grows outward: the centre stays, branches keep their quarter and their order, and the rest hardly moves", () => {
    w(
      "ask! [q] What should it be?\n" +
        ["one", "two", "three", "four", "five", "six"]
          .map((x) => `  [${x}] Branch ${x}\n    [${x}-a] first of ${x}\n    [${x}-b] second of ${x}`)
          .join("\n"),
    );
    let was = chart(readLog(b).log, []).spots;
    const quarter = (m: typeof was, i: string) => {
      const s = m.get(i)!,
        q = m.get("q")!;
      return `${Math.sign(s.x - q.x)},${Math.sign(s.y - q.y)}`;
    };
    for (let i = 0; i < 12; i++) {
      const x = ["one", "three", "six"][i % 3];
      w(`[${x}-${i}] another thought, number ${i}`, { under: x });
      const now = chart(readLog(b).log, []).spots;
      expect(now.get("q")).toEqual(was.get("q")!);
      expect(["one", "two", "three", "four", "five", "six"].filter((k) => quarter(now, k) !== quarter(was, k))).toEqual([]);
      const far = [...was].map(([k, s]) => Math.hypot(now.get(k)!.x - s.x, now.get(k)!.y - s.y));
      expect(far.filter((d) => d > 60).length).toBeLessThan(5);
      was = now;
    }
  });
  test("where a person puts something, it stays, and what grew from it comes along", () => {
    w("[a] Paper\n  [c] calm");
    const v = { by: "robin" },
      was = chart(readLog(b).log, []).spots,
      dx = was.get("c")!.x - was.get("a")!.x;
    writeOps(b, [{ op: "set", id: "a", pin: { x: 900, y: 500 } }], v);
    w("Something new\n  and its own");
    const s = chart(readLog(b).log, []).spots;
    expect([s.get("a")!.x, s.get("a")!.y]).toEqual([900, 500]);
    expect(Math.abs(s.get("c")!.x - 900 - dx)).toBeLessThan(40);
  });
});

describe("which board", () => {
  test("a project has one, from any folder in it and from each of its worktrees; outside a project it's scratch", () => {
    const at = mkdtempSync(join(tmpdir(), "board-where-")),
      git = (...a: string[]) =>
        Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@t", ...a], { cwd: join(at, "my shop") }).exitCode,
      was = process.env.BOARD;
    delete process.env.BOARD;
    try {
      mkdirSync(join(at, "my shop/src/deep"), { recursive: true });
      expect([git("init", "-q"), git("commit", "-q", "--allow-empty", "-m", "one"), git("worktree", "add", "-q", "../side")]).toEqual([
        0, 0, 0,
      ]);
      mkdirSync(join(at, "side/src"));
      // (a repository inside another has a file for its .git too, and is a project of its own)
      mkdirSync(join(at, "my shop/part"));
      writeFileSync(join(at, "my shop/part/.git"), "gitdir: ../.git/modules/part\n");
      expect(["my shop", "my shop/src/deep", "side", "side/src", "my shop/part", ""].map((d) => boardHere(join(at, d)))).toEqual([
        "my-shop",
        "my-shop",
        "my-shop",
        "my-shop",
        "part",
        "scratch",
      ]);
    } finally {
      if (was !== undefined) process.env.BOARD = was;
      rmSync(at, { recursive: true });
    }
  });
});

describe("what stands out", () => {
  test("lifted, tied, a person's, or lately worked on; dropped things sink", () => {
    const r = w("[a] One\n[c] Two\n[d] Three\nraise c\ndrop d"),
      g = ground(r.board);
    expect(g.get("c")!.weight).toBeGreaterThan(g.get("a")!.weight);
    expect(g.get("d")!.tier).toBe(0);
    writeOps(b, [{ op: "add", id: "s", kind: "idea", text: "Theirs", parent: null }], { by: "robin" });
    const h = ground(load(b).board, ["robin"]);
    expect(h.get("s")!.why).toContain("waiting");
    expect(h.get("s")!.weight).toBeGreaterThan(h.get("a")!.weight);
  });
});

describe("what stands now, and the talk behind it", () => {
  const people = ["robin"],
    them = { by: "robin" },
    said = (b: string, id: string) =>
      load(b)
        .board.things.get(id)!
        .talk.map((s) => `${s.by}: ${s.text}`),
    ids = (b: string) => [...load(b).board.things.keys()].join(" ");
  test("what is said about a thing goes behind it: the map stays as it was, and it waits for an agent until one has a hand in that thing", () => {
    const b = "talk";
    write(b, "[feel] Does it feel right? @robin\n[other] Something else", me);
    writeOps(b, [{ op: "say", id: "feel", name: "spark-1", text: "Yeah, feel good" }], them);
    let v = load(b).board;
    expect([ids(b), said(b, "feel")]).toEqual(["feel other", ["robin: Yeah, feel good"]]);
    expect(sparks(v, people).map((s) => [s.id, s.t.id])).toEqual([["spark-1", "feel"]]);
    expect(asked(v)).toEqual([]); // (they have answered)
    // (work elsewhere, or a different size, is no answer)
    write(b, "edit other: Something new\nraise feel", me);
    expect(sparks(load(b).board, people).length).toBe(1);
    write(b, "edit feel: It feels right under a finger\nsettle feel: tried by hand", me);
    v = load(b).board;
    expect([sparks(v, people), v.things.get("feel")!.text, v.things.get("feel")!.state]).toEqual([
      [],
      "It feels right under a finger",
      "settled",
    ]);
    // (a word more, also after it is settled, waits again; and an answer in words alone is one)
    writeOps(b, [{ op: "say", id: "feel", name: "spark-2", text: "what about pinching?" }], them);
    expect(sparks(load(b).board, people).map((s) => s.id)).toEqual(["spark-2"]);
    write(b, "say feel: Pinching too // on the map, not on a page", me);
    expect([sparks(load(b).board, people), said(b, "feel").at(-1)]).toEqual([[], "claude: Pinching too"]);
    expect(ids(b)).toBe("feel other");
  });
  test("their own words keep their name on them when an agent rewrites their thing", () => {
    const b = "words";
    writeOps(b, [{ op: "add", id: "s", kind: "idea", text: "how to click into it", parent: null }], them);
    write(b, "edit s: A picture opens large", me);
    write(b, "edit s: A picture opens on the whole screen", me);
    expect(
      load(b)
        .board.things.get("s")!
        .was.map((w) => `${w.by}: ${w.text}`),
    ).toEqual(["robin: how to click into it", "claude: A picture opens large"]);
  });
  test("a question an agent has put doesn't go behind an answer to something else; settled, it does", () => {
    const b = "asked-still";
    write(b, "ask [next] What next? @robin\n  [one] The one\n  [two] The other\n[refs] References | [one]", { by: "scout" });
    write(b, "[domain] An address for it", me, { under: "next" });
    for (const line of ["fold next into domain", "merge next into refs"]) {
      const r = write(b, line, me);
      expect([r.slips[0].slip.includes("[next] still waits"), r.board.things.get("domain")!.parent, r.board.things.has("two")]).toEqual([
        true,
        "next",
        true,
      ]);
    }
    const r = write(b, "settle next: the one\nfold next into one", me);
    expect([r.slips.length, r.board.things.has("next"), r.board.things.get("one")!.parent]).toEqual([0, false, null]);
  });
  test("an option they have just said something about isn't put away by whoever answers another word of theirs", () => {
    for (const line of ["fold jump into icon: A struck spark", "fold struck, jump into icon", "merge jump into icon"]) {
      const b = "just-said-" + line.split(" ").slice(0, 2).join("-").replace(",", "");
      write(b, "ask [icon] Which icon? @robin\n  [struck] A struck spark\n  [jump] A spark between two", { by: "scout" });
      writeOps(b, [{ op: "say", id: "struck", name: "one", text: "this is the right direction" }], them);
      writeOps(b, [{ op: "say", id: "jump", name: "two", text: "this is also interesting!" }], them);
      // (it was started for the first word, and the second came while it was thinking)
      const r = write(b, line, { by: "claude", s: "page", on: ["one"] });
      expect([r.slips[0].slip.includes("this is also interesting!"), r.board.things.has("jump")]).toEqual([true, true]);
      expect(sparks(r.board, ["robin"]).map((s) => s.id)).toContain("two");
      // (the one that was started for it may, and so may anyone once it has been taken up)
      expect(write(b, "fold jump into icon", { by: "claude", s: "page", on: ["two"] }).slips).toEqual([]);
    }
    const b = "just-said-then";
    write(b, "ask [icon] Which icon? @robin\n  [jump] A spark between two", { by: "scout" });
    writeOps(b, [{ op: "say", id: "jump", name: "two", text: "this is also interesting!" }], them);
    expect(write(b, "say jump: I'll take it further\nfold jump into icon", me).slips).toEqual([]);
  });
  test("a remark beside a question that is about something else goes behind that, and the question goes on waiting for its answer", () => {
    for (const line of ["fold rem into domain", "move rem under domain"]) {
      const b = "remark-" + line.slice(0, 4);
      write(b, "ask [next] What next? @robin\n  [one] The one", { by: "scout" });
      writeOps(b, [{ op: "say", id: "next", name: "rem", text: "what should the domain be" }], them);
      expect(asked(load(b).board)).toEqual([]);
      expect(sparks(load(b).board, ["robin"]).map((s) => s.id)).toEqual(["rem"]);
      const r = write(b, "[domain] An address for it\n" + line, me),
        t = r.board.things;
      expect([r.slips.length, t.get("next")!.talk.length, t.get("one")!.parent, t.get("domain")!.parent]).toEqual([0, 0, "next", null]);
      expect(t.get("domain")!.talk.map((s) => [s.id, s.by, s.text])).toEqual([["rem", "robin", "what should the domain be"]]);
      expect(asked(r.board).map((x) => x.id)).toEqual(["next"]);
      expect(sparks(r.board, ["robin"])).toEqual([]);
    }
  });
  test("what they ask back is answered, and the question still waits for them; once settled it doesn't", () => {
    const b = "asked-back";
    write(b, "ask [q] Which one? @robin", me);
    writeOps(b, [{ op: "say", id: "q", name: "back", text: "what do you mean" }], them);
    expect(asked(load(b).board)).toEqual([]);
    expect(asked(write(b, "say q: The paper or the ink", me).board).map((t) => t.id)).toEqual(["q"]);
    writeOps(b, [{ op: "say", id: "q", name: "ans", text: "paper" }], them);
    expect(asked(write(b, "settle q: paper", me).board)).toEqual([]);
  });
  test("a picture may say how wide it stands on the map, and is kept whole", () => {
    const b = "wide-pic",
      f = join(process.env.BOARD_HOME!, "p.png"),
      png = Buffer.alloc(33);
    png.writeUInt32BE(0x89504e47, 0);
    png.writeUInt32BE(600, 16);
    png.writeUInt32BE(300, 20);
    writeFileSync(f, png);
    const body = (l: string) => write(b, l, me).board.things.get("h")!.body as any;
    expect(body(`[h] Haring | ${f} 200 | https://example.org/haring`)).toMatchObject({ t: "image", w: 600, h: 300, at: 200 });
    expect(load(b).board.things.get("h")!.src.length).toBe(1);
    expect(bodySize(load(b).board.things.get("h")!.body!)).toEqual({ w: 200, h: 100 });
    expect(bodySize(body(`edit h: | ${f}`))).toEqual({ w: 380, h: 190 });
  });
  test("unfold gives back what rested on a thing and what it was tied to", () => {
    const b = "ties-back";
    write(b, "[a] One\n[b] Two\n[c] Three\n[on-a] On one | [a]\n[on-both] On two | [a] | [c]\nlink a -> b: feeds", me);
    const was = write(b, "[x] Another", me).board;
    const gone = write(b, "fold a into c", me).board;
    expect(gone.things.get("on-a")!.rests).toEqual(["c"]);
    const back = write(b, "unfold a", me).board;
    for (const i of ["on-a", "on-both"]) expect([...back.things.get(i)!.rests].sort()).toEqual([...was.things.get(i)!.rests].sort());
    expect(back.links.map((l) => [l.from, l.to, l.word])).toEqual([["a", "b", "feeds"]]);
  });
  test("fold: a finished thread goes behind what it led to, what is still open stays, and unfold puts all of it back as it was", () => {
    const b = "fold";
    write(
      b,
      "[look] Which look?\n  [paper] Paper\n    for [calm] It is calm\n  [ink] Ink\n    do [try] Try it at night\n  [who] Who decides? @robin\n[ref] See | [ink]\nlink paper -- ref: like",
      me,
    );
    writeOps(b, [{ op: "say", id: "ink", name: "spark-9", text: "too brown" }], them);
    write(b, "say ink: It is", me);
    const before = load(b).board,
      r = write(b, "fold look: Paper it is // the calmest\nsettle look: picked by hand", me),
      t = r.board.things;
    expect(r.slips).toEqual([]);
    expect([...t.keys()].join(" ")).toBe("look try who ref");
    expect(r.kept.sort()).toEqual(["try", "who"]);
    expect([t.get("look")!.text, t.get("look")!.more, t.get("try")!.parent, t.get("ref")!.rests]).toEqual([
      "Paper it is",
      "the calmest",
      "look",
      ["look"],
    ]);
    expect(said(b, "look")).toEqual(["claude: Paper", "claude: It is calm", "claude: Ink", "robin: too brown", "claude: It is"]);
    // (its old name still finds it)
    expect(find(r.board, "ink")).toEqual({ id: "look" });
    const back = write(b, "unfold look", me).board;
    expect([...back.things.keys()].sort()).toEqual([...before.things.keys()].sort());
    for (const id of ["paper", "calm", "ink"]) expect(back.things.get(id)!.parent).toBe(before.things.get(id)!.parent);
    expect(back.things.get("ink")!.talk.map((s) => s.text)).toEqual(["too brown", "It is"]);
    expect([back.things.get("look")!.talk, find(back, "spark-9")]).toEqual([[], { id: "ink" }]);
    // (and taking back works at every step)
    undo(b, me);
    expect(ids(b)).toBe("look try who ref");
  });
  test("fold: what came of a spark takes its place, and the words and picture go behind it", () => {
    const b = "place",
      body = { t: "image" as const, file: "x.png", w: 3, h: 2 };
    writeOps(
      b,
      [{ op: "add", id: "spark-a", kind: "ask", text: "how to click into it?", parent: null, body, pin: { x: 70, y: 90 } }],
      them,
    );
    const r = write(b, "[viewer] A picture opens on the whole screen\n  do [build] Build it\nfold spark-a into viewer", me, {
      under: "spark-a",
    });
    expect(r.slips).toEqual([]);
    const v = r.board.things.get("viewer")!;
    expect([[...r.board.things.keys()].join(" "), v.parent, v.pin, v.body]).toEqual(["viewer build", null, { x: 70, y: 90 }, undefined]);
    expect(v.talk).toMatchObject([{ id: "spark-a", by: "robin", body }]);
    expect(sparks(r.board, people)).toEqual([]);
    // (one by its own name goes back too)
    expect([...write(b, "unfold spark-a", me).board.things.keys()].sort()).toEqual(["build", "spark-a", "viewer"]);
  });
  test("fold: several at once, and what can't be folded is said", () => {
    const b = "many";
    write(b, "[a] One\n[b] Two\n[c] Three\n  ask [q] Still open?", me);
    expect([...write(b, "fold a, b into c: All three", me).board.things.keys()]).toEqual(["c", "q"]);
    expect(said(b, "c")).toEqual(["claude: One", "claude: Two"]);
    expect(write(b, "fold c", me).slips[0].slip).toContain("still open");
    expect(write(b, "fold q", me).slips[0].slip).toContain("nothing hangs from");
    expect(write(b, "unfold q", me).slips[0].slip).toContain("nothing that stood on the map");
    // (a thought that only begins like one stays a thought)
    expect([...write(b, "Fold the paper twice\nSay it with fewer words", me).board.things.values()].slice(-2).map((t) => t.text)).toEqual([
      "Fold the paper twice",
      "Say it with fewer words",
    ]);
  });
  test("what someone said just before a write that settles it is told to whoever wrote it", async () => {
    const b = "missed";
    write(b, "[a] One", me);
    writeOps(b, [{ op: "say", id: "a", name: "spark-m", text: "not that one" }], them);
    expect((await put(b, "edit a: One, then", me)).text).toContain("robin, about [a] “One”, says: “not that one”   [spark-m]");
  });
});

test("a ! right against the words lifts them too, wherever it stands in the line", () => {
  const b = "lifts",
    t = write(b, 'so [x] !Talk goes behind it\nso !"Now" is a view\n[y] !!Two\nnote !important is a word of CSS\nask Really!', {
      by: "claude",
    }).board.things;
  expect([...t.values()].map((x) => [x.text, x.lift])).toEqual([
    ["Talk goes behind it", 1],
    ['"Now" is a view', 1],
    ["Two", 2],
    ["!important is a word of CSS", 0],
    ["Really!", 0],
  ]);
  expect(write(b, "edit x: !Talk folds", { by: "claude" }).board.things.get("x")!).toMatchObject({ text: "Talk folds" });
});

describe("a map drawn together", () => {
  const me = { by: "claude", s: "s1" },
    them = { by: "robin" },
    size = (b: string) => {
      const l = [...chart(readLog(b).log, ["robin"]).spots.values()];
      return Math.max(...l.map((q) => q.x + q.w / 2)) - Math.min(...l.map((q) => q.x - q.w / 2));
    };
  test("what stands far off comes near, on the side where it was put, with what hangs from it; nothing lies on anything, and undo puts it back", () => {
    const b = "near";
    write(
      b,
      "!! [top] The top\n  ! [a] One branch\n    [a1] And more\n  ! [b] Another\n  [c] A third\n[r] On its own, to the right\n  [r1] with this\n[l] On its own, to the left",
      me,
    );
    writeOps(
      b,
      [
        { op: "set", id: "r", pin: { x: 3200, y: 200 } },
        { op: "set", id: "l", pin: { x: -2600, y: -900 } },
        { op: "set", id: "r1", pin: { x: 3300, y: 420 } },
      ],
      them,
    );
    const was = size(b),
      before = chart(readLog(b).log, ["robin"]).spots;
    expect(drawIn(b, me)).toBe(true);
    const a = chart(readLog(b).log, ["robin"]).spots,
      [r, r1, l, top] = ["r", "r1", "l", "top"].map((i) => a.get(i)!);
    expect(size(b)).toBeLessThan(was / 3);
    expect([r.x > top.x, l.x < top.x, l.y < top.y]).toEqual([true, true, true]);
    expect([Math.round(r1.x - r.x), Math.round(r1.y - r.y)]).toEqual([100, 220]);
    const s = [...a.values()].filter((q) => !q.in);
    expect(
      s.filter((p, i) => s.some((q, j) => j > i && Math.abs(p.x - q.x) < (p.w + q.w) / 2 && Math.abs(p.y - q.y) < (p.h + q.h) / 2)),
    ).toEqual([]);
    // (once is enough: a second time changes nothing)
    expect(drawIn(b, me)).toBe(false);
    undo(b, me);
    expect([...chart(readLog(b).log, ["robin"]).spots]).toEqual([...before]);
  });
  test("what is moved under another thing goes and stands there", () => {
    const b = "goes";
    write(b, "!! [top] The top\n  [a] One\n[s] A spark", me);
    writeOps(b, [{ op: "set", id: "s", pin: { x: 2000, y: 900 } }], them);
    expect(write(b, "move s under top", me).board.things.get("s")).toMatchObject({ parent: "top" });
    expect(load(b).board.things.get("s")!.pin).toBeUndefined();
    expect(chart(readLog(b).log, []).spots.get("s")!.x).toBeLessThan(600);
  });
});

describe("pages", () => {
  const me = { by: "claude", s: "s1" },
    them = { by: "robin" },
    GARDEN = `!! [roof] A garden on the roof
  ! [herbs] Herbs first
    [thyme] Thyme
      [lean] It likes it lean
    ask [sun] How much sun do they get? @robin
  [seat] One good place to sit
  [wind] The north corner is never calm
link thyme -- seat: smells nice there`,
    on = (b: string, leaf = "") => chart(readLog(b).log, ["robin"], undefined, leaf),
    lie = (b: string, leaf = "") => {
      const s = [...on(b, leaf).spots.values()].filter((q) => !q.in);
      return s.filter((p, i) => s.some((q, j) => j > i && Math.abs(p.x - q.x) < (p.w + q.w) / 2 && Math.abs(p.y - q.y) < (p.h + q.h) / 2))
        .length;
    };
  test("a branch gets a map of its own: it stands in the middle there, and one line stays where it was", () => {
    const b = "leaf-own";
    write(b, GARDEN, me);
    const before = on(b);
    const r = write(b, "page herbs", me);
    expect(r.slips).toEqual([]);
    expect(leaves(r.board).map((l) => [l.id, l.name, l.in, l.ids.length])).toEqual([
      ["", "A garden on the roof", null, 3],
      ["herbs", "Herbs first", "", 4],
    ]);
    expect([...on(b).spots.keys()].sort()).toEqual(["herbs", "roof", "seat", "wind"]);
    expect(on(b).seen.things.get("herbs")).toMatchObject({ holds: 3 });
    const page = on(b, "herbs");
    expect([...page.spots.keys()].sort()).toEqual(["herbs", "lean", "sun", "thyme"]);
    expect(page.centre).toBe("herbs");
    expect([lie(b), lie(b, "herbs")]).toEqual([0, 0]);
    // (a tie that leads to another page says where, on both sides)
    expect(page.seen.things.get("thyme")!.away).toEqual([{ id: "seat", name: "A garden on the roof", word: "smells nice there" }]);
    expect(on(b).seen.things.get("seat")!.away).toEqual([{ id: "thyme", name: "Herbs first", word: "smells nice there" }]);
    // (what waits there keeps waiting, and its line stands out for it)
    expect(asked(r.board).map((t) => t.id)).toEqual(["sun"]);
    expect(on(b).land.get("herbs")!.why).toContain("something waits on its page");
    // and all of it goes back as it was
    write(b, "unpage herbs", me);
    expect([...on(b).spots.keys()].sort()).toEqual([...before.spots.keys()].sort());
    expect(leaves(load(b).board).length).toBe(1);
  });
  test("a new page is begun with a few words; what is indented under it stands on it. Without a parent it is only in the list", () => {
    const b = "leaf-new";
    write(b, GARDEN, me);
    const r = write(
      b,
      "page [plan] Plan for spring // from March on\n  March: earth\nunder seat\npage [bench] The bench\n  It has a lid",
      me,
    );
    expect(r.slips).toEqual([]);
    expect(leaves(r.board).map((l) => [l.id, l.in, l.ids.length])).toEqual([
      ["", null, 7],
      ["plan", null, 2],
      ["bench", "", 2],
    ]);
    expect(r.board.things.get("plan")!.more).toBe("from March on");
    expect([on(b).spots.has("plan"), on(b).spots.has("bench")]).toEqual([false, true]);
    // (a thought may begin with the word)
    expect(write(b, "page numbers look wrong\nPage two is thin", me).made.length).toBe(2);
    expect(leaves(load(b).board).length).toBe(3);
  });
  test("a page isn't folded away, a branch that holds one leaves it on the map, and a dropped parent doesn't grey it", () => {
    const b = "leaf-fold";
    write(b, GARDEN + "\npage herbs", me);
    expect(write(b, "fold herbs into seat", me).slips[0].slip).toContain("has a page of its own");
    write(b, "move herbs under seat\nfold roof: What stands", me);
    expect(load(b).board.things.get("herbs")).toMatchObject({ parent: "roof" });
    write(b, "drop roof: no roof", me);
    expect(on(b, "herbs").land.get("thyme")!.past).toBeUndefined();
    expect(asked(load(b).board).map((t) => t.id)).toEqual(["sun"]);
  });
  test("what a person begins, drops on a page, or moves there: only a thought waits for an answer", () => {
    const b = "leaf-them";
    write(b, GARDEN + "\npage herbs", me);
    const go = (what: any, data: any) => {
      const m = move(load(b).board, what, data, () => null);
      expect(sound({ id: "x", at: 1, by: "robin", ops: m.ops })).toBe(true);
      writeOps(b, m.ops, them);
      return m.back.id!;
    };
    const kitchen = go("page", { text: "Kitchen, downstairs" });
    expect(kitchen).toBe("kitchen-downstairs");
    expect(go("page", { text: "Kitchen downstairs!" })).toBe("kitchen-downstairs-2");
    expect(sparks(load(b).board, ["robin"])).toEqual([]);
    const id = go("spark", { text: "Mint too?", at: { x: 300, y: 40 }, leaf: "herbs" });
    expect(sheets(load(b).board).get(id)).toBe("herbs");
    expect([on(b).spots.has(id), on(b, "herbs").spots.get(id)]).toEqual([false, expect.objectContaining({ x: 300, y: 40 })]);
    expect(sparks(load(b).board, ["robin"]).map((s) => s.id)).toEqual([id]);
    expect(() => go("page", { id: "roof", page: true })).toThrow("middle of the first page");
    // (given up, its things stand on the map it left, and where they were put by hand there says nothing here)
    write(b, "unpage herbs", me);
    expect(sheets(load(b).board).get(id)).toBe("");
    expect(load(b).board.things.get(id)!.pin).toBeUndefined();
  });
  test("a page with something on it isn't taken back from under it", () => {
    const b = "leaf-undo";
    write(b, GARDEN, me);
    write(b, "page [plan] Plan for spring", me);
    writeOps(b, move(load(b).board, "spark", { text: "In March", leaf: "plan" }, () => null).ops, them);
    expect(() => undo(b, me)).toThrow("later work stands on that");
  });
  test("one map as ever, as long as there is one page; and in words, each page has a part of its own", () => {
    const b = "leaf-words";
    write(b, GARDEN, me);
    const one = load(b).board;
    expect(view(one, "")).toBe(one);
    expect(outline(one).text).not.toContain("PAGE");
    write(b, "page herbs", me);
    const { log, board } = load(b),
      t = outline(board).text;
    expect(t).toContain("  [herbs] Herbs first (has a page of its own: 3 things)\n");
    expect(t).toContain("\n\nPAGE\n[herbs] Herbs first\n  [thyme] Thyme");
    // (named also when there are no words to spare)
    expect(outline(board, { max: 8 }).text).toContain("PAGE");
    expect(standing(b, board, log, { people: ["robin"], since: null, mine: () => false })).toContain("PAGES, each a map of its own");
    expect(closeUp(board, "lean")).toContain("on the page [herbs] Herbs first");
  });
  test("each page is drawn together by itself, and dealing one out leaves the others as they are", () => {
    const b = "leaf-near";
    write(b, GARDEN + "\npage herbs", me);
    writeOps(b, [{ op: "add", id: "far", kind: "idea", text: "Far off", parent: null, on: "herbs", pin: { x: 5000, y: 10 } }], them);
    const first = JSON.stringify([...on(b).spots]);
    expect(drawIn(b, me)).toBe(true);
    expect(on(b, "herbs").spots.get("far")!.x).toBeLessThan(1500);
    expect(JSON.stringify([...on(b).spots])).toBe(first);
  });
});
