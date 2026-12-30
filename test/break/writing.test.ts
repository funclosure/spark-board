import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createSocket } from "node:dgram";
import { dirname, join } from "node:path";
import { board, CLI, home, me, STORE } from "./help.ts";
import { firmness } from "../../src/core.ts";
import { chart } from "../../src/map.ts";
import { load, readLog, undo, write } from "../../src/store.ts";
import { rich } from "../../web/draw.ts";

const scout = { by: "scout" };
/** a process that has a board to itself, until it's killed */
async function holder(b: string) {
  const p = Bun.spawn(
    [
      process.execPath,
      "-e",
      `import {locked} from ${JSON.stringify(STORE)}; locked("${b}", () => { console.log("mine"); Bun.sleepSync(20000); })`,
    ],
    { env: { ...process.env, BOARD_HOME: home }, stdout: "pipe", stderr: "ignore" },
  );
  await p.stdout.getReader().read();
  return p;
}
describe("nothing written is lost", () => {
  test("when a writer is killed in the middle, the ones waiting get in one at a time, and at once", async () => {
    // six writers wait for one that dies holding the board; each adds a thing with the same words
    const b = "stale",
      d = join(home, b),
      N = 6,
      ROUNDS = 8;
    write(b, "ask [q] Q?", me);
    const kid = `import {write} from ${JSON.stringify(STORE)}; import {existsSync,writeFileSync} from "node:fs"; for (let r=0;r<${ROUNDS};r++) { while(!existsSync(${JSON.stringify(d)}+"/go"+r)) Bun.sleepSync(1); write("${b}","fact same words again",{by:"w"+process.argv.at(-1)},{under:"q"}); writeFileSync(${JSON.stringify(d)}+"/done"+r+"."+process.argv.at(-1),""); }`;
    const ps = Array.from({ length: N }, (_, k) =>
      Bun.spawn([process.execPath, "-e", kid, String(k)], { env: { ...process.env, BOARD_HOME: home }, stderr: "ignore" }),
    );
    try {
      for (let r = 0; r < ROUNDS; r++) {
        const p = await holder(b);
        writeFileSync(join(d, "go" + r), "");
        await Bun.sleep(60);
        p.kill(9);
        const t = Date.now();
        while (readdirSync(d).filter((f) => f.startsWith(`done${r}.`)).length < N && Date.now() - t < 12_000) await Bun.sleep(3);
      }
    } finally {
      for (const p of ps) p.kill();
      await Promise.all(ps.map((p) => p.exited));
    }
    const r = load(b);
    expect(r.log.length).toBe(1 + N * ROUNDS);
    expect(r.board.lost.length).toBe(0);
    expect(r.board.things.size).toBe(1 + (r.log.length - 1));
  }, 60000);

  test("a server that waits for one board still answers for the others", async () => {
    write("shut", "[a] one", me);
    write("open", "[a] one", me); // (a server of its own, on a free port, in a process of its own)
    const p = Bun.spawn(
      [
        process.execPath,
        "-e",
        `import {serve} from ${JSON.stringify(join(import.meta.dir, "../../src/server.ts"))}; console.log(serve({port:0}).port)`,
      ],
      { env: { ...process.env, BOARD_HOME: home }, stdout: "pipe", stderr: "ignore" },
    );
    let ms = 0,
      sent = 0;
    try {
      const first = await p.stdout.getReader().read(),
        u = `http://127.0.0.1:${new TextDecoder().decode(first.value).trim()}`;
      const h = await holder("shut");
      setTimeout(() => h.kill(9), 1500);
      const s = fetch(`${u}/api/shut/spark`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: u },
        body: '{"text":"hm"}',
      });
      await Bun.sleep(100);
      const t = performance.now();
      await fetch(`${u}/open`);
      ms = performance.now() - t;
      sent = (await s).status;
    } finally {
      p.kill();
      await p.exited;
    }
    expect(sent).toBe(200);
    expect(ms).toBeLessThan(1000);
  }, 30000);

  test("undo doesn't take away what someone's conclusion rests on", () => {
    write("rest", "ask [q] Q?", scout);
    write("rest", "fact [base] The base", me, { under: "q" });
    write("rest", "so [c] It follows | [base]\nsettle c", scout, { under: "q" });
    let refused = false;
    try {
      undo("rest", me);
    } catch {
      refused = true;
    }
    const b = load("rest").board;
    expect(refused || firmness(b).get("c")!.sure === "shaken").toBe(true);
  });

  test("a write that says ✗ hasn't been written", async () => {
    write("half", "[a] one", me);
    rmSync(join(home, "half", "board.md"));
    mkdirSync(join(home, "half", "board.md")); // (as when the disk is full after the log took the entry)
    const r = await board("half", "a second thought"),
      n = readLog("half").log.length;
    expect([r.out.includes("✗"), n]).toEqual(r.out.includes("✗") ? [true, 1] : [false, 2]);
  });

  test("a line that starts with # is kept, or named as left out", () => {
    const r = write("hash", "#1 reason: it is already here\n# Heading\n[ok] fine", me);
    expect(r.made.length + r.slips.length).toBe(3);
  });

  test("a reply that names a thing first is kept, or named as left out", async () => {
    write("say", "[store] Which store?\n  [paper] Paper", me);
    const r = await board("say", "reply", "store", "Yes, do that.\n[paper] is what they meant");
    // (it goes behind what it answers, and is no command)
    const store = load("say").board.things.get("store")!;
    expect([store.talk.map((s) => s.text), load("say").board.things.size]).toEqual([["Yes, do that. [paper] is what they meant"], 2]);
    expect(r.out).not.toContain("✗");
  });

  test("a question that starts with Do, So, Note or Show keeps its words and stays a question", () => {
    const r = write("do", "Do we need a server?\nSo what does it cost?\nShow it to them first?", me);
    expect([...r.board.things.values()].map((t) => `${t.kind}: ${t.text}`)).toEqual([
      "ask: Do we need a server?",
      "ask: So what does it cost?",
      "ask: Show it to them first?",
    ]);
  });

  test("a table with no rows is refused, or can be drawn", () => {
    write("rows", "show [t] A table to fill in\n```table\n---|---\n```", me);
    expect(() => chart(readLog("rows").log, [])).not.toThrow();
  });

  test("tabs in code stay tabs", () => {
    const r = write("tabs", "show [m] Makefile\n```make\nall:\n\techo hi\n```", me);
    expect((r.board.things.get("m")!.body as any).text).toBe("all:\n\techo hi");
  });

  test("a very long word doesn't become a name nobody can use", () => {
    const r = write(
      "long",
      "test_that_the_server_comes_back_after_it_has_been_killed_in_the_middle_of_a_write_and_nothing_is_lost fails",
      me,
    );
    expect(r.made[0].length).toBeLessThanOrEqual(32);
  });
});

describe("the rest", () => {
  test("a name that looks like a path doesn't send the picture elsewhere", async () => {
    write("look", "[x/../../../pwn] Named like a path", me);
    const t = join(home, "a", "b");
    mkdirSync(t, { recursive: true });
    const p = Bun.spawn([process.execPath, CLI, "--on", "look", "look", "x/../../../pwn"], {
      env: { ...process.env, BOARD_HOME: home, TMPDIR: t },
      stdout: "ignore",
      stderr: "ignore",
    });
    await p.exited;
    expect(existsSync(join(home, "pwn.png"))).toBe(false);
  }, 20000);
  test("a mention cut short doesn't cut an emoji in two", () => {
    const b = write("cut", "[x] aaaaaaaaaaaaaaaaaaaaaaaa😀😀 and more\n[y] see [x]", me).board;
    expect(rich(b, "see [x]").isWellFormed()).toBe(true);
  });
  test("a board of 600 writes is laid out within a second: opening it, coming back to it and every undo wait for that", () => {
    const d = join(home, "years");
    mkdirSync(d);
    writeFileSync(
      join(d, "log.jsonl"),
      Array.from(
        { length: 600 },
        (_, i) =>
          JSON.stringify({
            id: "e" + i,
            at: 1,
            by: "claude",
            ops: [
              {
                op: "add",
                id: "x" + i,
                kind: "idea",
                text: `Thought number ${i} about ink, and what follows from ${i * 7}`,
                parent: i % 6 ? "x" + (i - (i % 6)) : null,
              },
            ],
          }) + "\n",
      ).join(""),
    );
    // (the best of three: the other suites run at the same time)
    const { log } = readLog("years"),
      took = [0, 1, 2].map(() => {
        const t = performance.now();
        chart(log, ["robin"]);
        return performance.now() - t;
      });
    expect(Math.min(...took)).toBeLessThan(1000);
  });
});

describe("board try", () => {
  const page = join(home, "p.html");
  writeFileSync(page, "<p>hi</p>");
  test("ends when it is done", async () => {
    const r = await board("quick", "try", "A small page", page);
    expect(r.out).toContain("runs");
    expect(r.ms).toBeLessThan(5000);
  }, 20000);
  test("takes --size where the help puts it", async () => {
    const r = await board("size", "try", "A small page", page, "--size", "300x200");
    expect(r.out).not.toContain("✗");
  }, 20000);
  test("takes a page from a folder with a space in its name", async () => {
    const f = join(home, "My Pages", "p.html");
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, "<p>hi</p>");
    await board("space", "try", "A small page", f);
    expect([...load("space").board.things.values()][0].body?.t).toBe("html");
  }, 20000);
  test("runs a page once without letting it reach the network", async () => {
    const reached: string[] = [],
      web = Bun.serve({
        port: 0,
        fetch(r) {
          reached.push(new URL(r.url).pathname);
          return new Response("hi");
        },
      }),
      udp = createSocket("udp4");
    udp.on("message", () => reached.push("webrtc"));
    await new Promise<void>((r) => udp.bind(0, "127.0.0.1", () => r()));
    const out = `http://127.0.0.1:${web.port}`;
    for (const [k, html] of Object.entries({
      go: `<script>location="${out}/location?words"</script>`,
      meta: `<meta http-equiv="refresh" content="0;url=${out}/refresh">`,
      link: `<a id=a href="${out}/click">a</a><script>a.click()</script>`,
      spec: `<script type="speculationrules">{"prefetch":[{"source":"list","urls":["${out}/speculation"],"eagerness":"immediate"}]}</script>`,
      rtc: `<script>p=new RTCPeerConnection({iceServers:[{urls:"stun:127.0.0.1:${udp.address().port}"}]});p.createDataChannel("x");p.createOffer().then(o=>p.setLocalDescription(o))</script>`,
    })) {
      const f = join(home, k + ".html");
      writeFileSync(f, html);
      await board("net", "try", "Page " + k, f);
    }
    web.stop(true);
    udp.close();
    expect([...new Set(reached)]).toEqual([]);
  }, 60000);
});
