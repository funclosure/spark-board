import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { answering, spent, tidy, TIDYING } from "../../src/answer.ts";
import { listening, load, take, taken, undo, write, writeOps } from "../../src/store.ts";
import { waiting } from "../../src/core.ts";

// A stand-in for the installed Claude: it notes what it was given, then answers through the same tools the real one gets.
process.env.USER = "robin"; // (whoever runs this)
const home = mkdtempSync(join(tmpdir(), "board-answer-")),
  CLI = resolve(import.meta.dir, "../../src/cli.ts"),
  people = ["robin"];
beforeEach(() => {
  process.env.BOARD_HOME = mkdtempSync(join(home, "h"));
});
afterAll(() => rmSync(home, { recursive: true }));
const fake = (does: string) => {
  const f = join(process.env.BOARD_HOME!, "claude");
  writeFileSync(
    f,
    `#!${process.execPath}\nimport { appendFileSync } from "node:fs";\nconst a = process.argv.slice(2), ask = await Bun.stdin.text(), conf = JSON.parse(a[a.indexOf("--mcp-config") + 1]).mcpServers.board, id = conf.env.BOARD_ON?.split(" ")[0]; appendFileSync(${JSON.stringify(f + ".saw")}, JSON.stringify({ a, ask, env: process.env, cwd: process.cwd() }) + "\\n");\n${does}\nconsole.log(JSON.stringify({ result: "done", num_turns: 2 }));\n`,
  );
  chmodSync(f, 0o755);
  return f;
};
const ANSWER = `const p = Bun.spawn([conf.command, ...conf.args], { env: { ...process.env, ...conf.env }, stdin: "pipe", stdout: "pipe" }); p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "write", arguments: { lines: "so [yes] Do it", near: id } } }) + "\\n"); p.stdin.end(); await new Response(p.stdout).text();`;
const saw = (f: string) =>
  existsSync(f + ".saw")
    ? readFileSync(f + ".saw", "utf8")
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l))
    : [];
const drop = (b: string, id = "spark-1") => {
  if (!existsSync(join(process.env.BOARD_HOME!, b))) write(b, "!! [top] The top", { by: "claude" });
  writeOps(b, [{ op: "add", id, kind: "idea", text: "What if it hums", parent: "top" }], { by: people[0] });
};
const until = async (f: () => boolean, ms = 6000) => {
  const t = Date.now();
  while (!f()) {
    if (Date.now() - t > ms) return false;
    await Bun.sleep(25);
  }
  return true;
};
const left = (b: string) => waiting(load(b).board, people).length;
const go = (claude: string, o = {}) => answering({ every: 40, patience: 0, claude, spent: () => 10, ...o });

describe("a spark with nobody here", () => {
  test("is answered once, in its place, by a Claude with the board's tools and nothing else", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-not-this";
    process.env.CLAUDE_CODE_SESSION_ID = "outer";
    const f = fake(ANSWER);
    drop("a");
    const stop = go(f);
    expect(await until(() => left("a") === 0)).toBe(true);
    expect(await until(() => !taken("a")["spark-1"])).toBe(true);
    await Bun.sleep(200);
    stop();
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.CLAUDE_CODE_SESSION_ID;
    const yes = load("a").board.things.get("yes")!;
    expect([yes.parent, yes.by]).toEqual(["spark-1", "claude"]);
    const s = saw(f);
    expect(s.length).toBe(1);
    const at = (k: string) => s[0].a[s[0].a.indexOf(k) + 1];
    expect([at("--tools"), at("--allowedTools"), at("--setting-sources"), at("--permission-mode")]).toEqual([
      "",
      "mcp__board",
      "",
      "dontAsk",
    ]);
    for (const k of ["--restricted", "--strict-mcp-config", "--no-session-persistence"]) expect(s[0].a).toContain(k);
    expect(s[0].env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(s[0].env.CLAUDE_CODE_SESSION_ID).toBeUndefined();
    expect(s[0].ask).toContain("What if it hums");
    expect(s[0].cwd).toContain(".answers");
  });
  test("waits for whoever is listening, and isn't answered twice when they've taken it up", async () => {
    const f = fake(ANSWER);
    const quiet = listening("claude");
    drop("a");
    const stop = go(f);
    await Bun.sleep(300);
    expect(saw(f).length).toBe(0);
    take("a", ["spark-1"], "claude");
    quiet();
    await Bun.sleep(300);
    expect(saw(f).length).toBe(0);
    drop("a", "spark-2");
    expect(await until(() => saw(f).length === 1)).toBe(true);
    stop();
    expect(saw(f)[0].ask).toContain("near [spark-2]");
  });
  test("isn't started when the week is nearly spent, or when it's switched off", async () => {
    const f = fake(ANSWER);
    drop("a");
    let stop = go(f, { spent: () => 88 });
    await Bun.sleep(250);
    stop();
    writeFileSync(join(process.env.BOARD_HOME!, "config.json"), '{"answer":false}');
    stop = go(f);
    await Bun.sleep(250);
    stop();
    expect(saw(f).length).toBe(0);
    expect(left("a")).toBe(1);
  });
  test("a Claude that fails is tried twice, then the spark is kept for the next agent", async () => {
    const f = fake("process.exit(1);");
    drop("a");
    const stop = go(f);
    await until(() => saw(f).length === 2);
    await Bun.sleep(400);
    stop();
    expect(saw(f).length).toBe(2);
    expect(left("a")).toBe(1);
    expect(taken("a")).toEqual({});
    expect(readFileSync(join(process.env.BOARD_HOME!, "answers.jsonl"), "utf8").trim().split("\n").length).toBe(2);
  });
  test("three sparks in a row are answered side by side, a fourth when there's room", async () => {
    const f = fake("await Bun.sleep(700);" + ANSWER.replace("[yes] Do it", 'Do it, says " + id + "').replace('"so Do', '"so Do'));
    for (const i of [1, 2, 3, 4]) drop("a", "spark-" + i);
    const stop = go(f);
    expect(await until(() => saw(f).length === 3)).toBe(true);
    expect(Object.keys(taken("a")).length).toBe(3);
    expect(await until(() => left("a") === 0, 8000)).toBe(true);
    stop();
    expect(saw(f).length).toBe(4);
  }, 12000);
  test("the week's usage is the highest of the newest readings that still count", () => {
    const d = join(process.env.BOARD_HOME!, "limits");
    mkdirSync(d);
    const put = (n: string, used: number, ends: number) =>
      writeFileSync(
        join(d, n),
        JSON.stringify({ rate_limits: { seven_day: { used_percentage: used, resets_at: Date.now() / 1000 + ends } } }),
      );
    expect(spent(d)).toBeNull();
    put("a.json", 40, 999);
    put("b.json", 63, 999);
    put("old.json", 97, -5);
    writeFileSync(join(d, "c.json"), "{");
    expect(spent(d)).toBe(63);
    expect(spent(join(d, "none"))).toBeNull();
  });
});

describe("the tools it gets", () => {
  const call = async (b: string, ...calls: [string, object][]) => {
    const p = Bun.spawn([process.execPath, CLI, "mcp"], {
      env: { ...process.env, BOARD: b, BOARD_AS: "claude" },
      stdin: "pipe",
      stdout: "pipe",
    });
    p.stdin.write(
      calls
        .map(([name, a], i) => JSON.stringify({ jsonrpc: "2.0", id: i, method: "tools/call", params: { name, arguments: a } }))
        .join("\n") + "\n",
    );
    p.stdin.end();
    return (await new Response(p.stdout).text())
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l).result);
  };
  test("reach no file on this Mac, by any way of writing", async () => {
    const secret = join(process.env.BOARD_HOME!, "secret.txt"),
      page = join(process.env.BOARD_HOME!, "secret.html");
    writeFileSync(secret, "first\nthe-secret-words\n");
    writeFileSync(page, "<p>the-secret-words");
    drop("a");
    const r = await call(
      "a",
      [
        "write",
        { lines: `[a] One | ${secret}:2\n[b] Two | ${page}\ntry [c] Three | ${page} 300x200\nedit top: | ${secret}:2`, near: "spark-1" },
      ],
      ["read", { name: "a" }],
      ["read", { name: "top" }],
      ["read", {}],
    );
    expect(JSON.stringify(r)).not.toContain("the-secret-words");
    expect(JSON.stringify(load("a").log)).not.toContain("the-secret-words");
    for (const t of load("a").board.things.values()) for (const s of t.src) expect(s.t).not.toBe("file");
  });
  test("a picture is told by its bytes, whatever it was called; and no path comes back when a page has run", async () => {
    drop("a");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
      d = join(process.env.BOARD_HOME!, "a", "files");
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, "shot.jpg"), png);
    writeOps(
      "a",
      [{ op: "add", id: "shot", kind: "show", text: "A shot", parent: null, body: { t: "image", file: "shot.jpg", w: 1, h: 1 } }],
      {
        by: "claude",
      },
    );
    const r = await call(
      "a",
      ["read", { name: "shot" }],
      ["try", { what: "two buttons", html: "<button>a</button><button>b</button>", near: "top", width: 300, height: 200 }],
    );
    expect(r[0].content[1]).toMatchObject({ type: "image", mimeType: "image/png" });
    expect(r[1].content[0].text).toContain("runs (2 buttons pressed)");
    expect(r[1].content[0].text).not.toContain("/");
  }, 30000);
  test("read, find and write in the board's own words, and say what went wrong", async () => {
    drop("a");
    const r = await call(
      "a",
      ["find", { words: "hums" }],
      ["write", { lines: "settle nosuch: x" }],
      ["read", { name: "nosuch" }],
      ["shell", { cmd: "ls" }],
    );
    expect(r[0].content[0].text).toContain("[spark-1]");
    expect(r[1].isError && r[2].isError && r[3].isError).toBe(true);
  });
  test("a page's code is told only when asked for; someone else's page isn't overwritten", async () => {
    write("a", "[top] Top\n  try [mine] Mine\n```html 300x200\n<p>zebra</p>\n```", { by: "claude" });
    write("a", "try [his] His\n```html 300x200\n<p>lion</p>\n```", { by: people[0] });
    const r = await call(
      "a",
      ["read", { name: "mine" }],
      ["read", { name: "mine", page: true }],
      ["try", { what: "his", html: "<p>x", width: 300, height: 200 }],
    );
    expect(r[0].content[0].text).not.toContain("zebra");
    expect(r[1].content[0].text).toContain("zebra");
    expect(r[2].isError).toBe(true);
    expect(JSON.stringify(load("a").board.things.get("his")!.body)).toContain("lion");
  });
});

test("wait --watch hears of a new spark, and neither takes it nor keeps the page's Claude from it", async () => {
  drop("a");
  write("a", "Heard", { by: "claude" }, { under: "spark-1" });
  const p = Bun.spawn([process.execPath, CLI, "--on", "a", "wait", "--watch", "--for", "5s"], { env: { ...process.env }, stdout: "pipe" });
  await Bun.sleep(500);
  const f = fake(ANSWER),
    stop = go(f);
  drop("a", "spark-2");
  expect(await until(() => left("a") === 0)).toBe(true);
  stop();
  const said = await new Response(p.stdout).text();
  expect(said).toContain("[spark-2]");
  expect(said).not.toContain("[spark-1]");
});

test("wait --watch goes on from where the session last looked or listened: nothing is missed in between, and nothing is told twice", async () => {
  const run = async (...a: string[]) => {
      const p = Bun.spawn([process.execPath, CLI, "--on", "a", ...a], {
        env: { ...process.env, CLAUDE_CODE_SESSION_ID: "11112222-3" },
        stdout: "pipe",
      });
      return new Response(p.stdout).text();
    },
    hear = () => run("wait", "--watch", "--for", "300ms");
  drop("a", "early");
  expect(await run("ask [which] Which one? @" + people[0])).toContain("board wait --watch");
  expect(await run("a thought")).not.toContain("board wait --watch");
  drop("a", "between");
  const first = await hear();
  expect([first.includes("[between]"), first.includes("[early]")]).toEqual([true, false]);
  expect(await hear()).toContain("nothing yet");
  drop("a", "later");
  expect(await hear()).toContain("[later]");
  drop("a", "seen-myself");
  await run("stand");
  expect(await hear()).toContain("nothing yet");
  drop("a", "answered-myself");
  await run("a word on it", "--near", "answered-myself");
  expect(await hear()).toContain("nothing yet");
});

test("a session that listens at one map keeps the page's Claude from that one only", async () => {
  const f = fake(ANSWER),
    quiet = listening("claude", "a");
  drop("a");
  drop("b");
  const stop = go(f);
  expect(await until(() => left("b") === 0)).toBe(true);
  await Bun.sleep(200);
  expect(left("a")).toBe(1);
  quiet();
  expect(await until(() => left("a") === 0)).toBe(true);
  stop();
});

describe("a board tidied on request", () => {
  const TIDIES = `const p = Bun.spawn([conf.command, ...conf.args], { env: { ...process.env, ...conf.env }, stdin: "pipe", stdout: "pipe" }); for (const lines of ["fold look: Paper it is", "edit top: The top, tidied"]) p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "write", arguments: { lines } } }) + "\\n"); p.stdin.end(); await new Response(p.stdout).text();`;
  test("one Claude does it with the board's tools, says so while it lasts, and all it wrote is taken back in one go", async () => {
    write("t", "!! [top] The top\n  [look] Which look?\n    [paper] Paper\n    [ink] Ink", { by: "claude" });
    const f = fake(TIDIES),
      before = [...load("t").board.things.keys()],
      going = tidy("t", undefined, { claude: f });
    expect(taken("t")[TIDYING]).toBe("claude");
    const r = await going;
    expect([r.ok, r.spark, taken("t")]).toEqual([true, TIDYING, {}]);
    expect(saw(f)[0].ask).toContain("[ink] Ink");
    const { board, log } = load("t"),
      s = log.at(-1)!.s!;
    expect([[...board.things.keys()], board.things.get("top")!.text, s.startsWith("tidy-")]).toEqual([
      ["top", "look"],
      "The top, tidied",
      true,
    ]);
    undo("t", { by: people[0] }, { s });
    const back = load("t").board;
    expect([[...back.things.keys()].sort(), back.things.get("top")!.text]).toEqual([before.sort(), "The top"]);
    expect(() => undo("t", { by: people[0] }, { s })).toThrow("already");
  });
  test("one branch only: it is given that branch and nothing else; and one that wrote nothing says so", async () => {
    write("t", "[a] One\n  [a1] Under one\n[b] Two", { by: "claude" });
    const f = fake("");
    const r = await tidy("t", "a", { claude: f });
    expect([r.ok, taken("t")]).toEqual([false, {}]);
    expect(saw(f)[0].ask).toContain("Under one");
    expect(saw(f)[0].ask).not.toContain("[b] Two");
  });
});
