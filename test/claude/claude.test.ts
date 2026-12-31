// The page as it lives in a Claude Artifact: packed as it would be published, with a stand-in for what the artifact gives it (fake.js).
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Browser, Page } from "playwright-core";
import { engines } from "../break/help.ts";
import { pack } from "../../src/pack.ts";

const dir = mkdtempSync(join(tmpdir(), "board-pack-")),
  blobs = new Map<string, Blob>(),
  /** the database of each artifact there is */ rooms = new Map<string, { docs: Record<string, any>; ears: Set<(s: string) => void> }>();
let server: ReturnType<typeof Bun.serve>;
beforeAll(async () => {
  await pack(dir);
  const fake = readFileSync(join(import.meta.dir, "fake.js"), "utf8");
  server = Bun.serve({
    port: 0,
    idleTimeout: 0,
    async fetch(r) {
      const url = new URL(r.url),
        p = url.pathname;
      if (p === "/db") {
        const k = url.searchParams.get("room")!,
          room = rooms.get(k) ?? { docs: {}, ears: new Set() };
        rooms.set(k, room);
        if (url.searchParams.has("live")) {
          let ear: (s: string) => void;
          return new Response(
            new ReadableStream({
              start(c) {
                room.ears.add((ear = (s) => c.enqueue(`data: ${s}\n\n`)));
                c.enqueue(": here\n\n");
              },
              cancel: () => void room.ears.delete(ear),
            }),
            { headers: { "content-type": "text/event-stream" } },
          );
        }
        if (r.method === "GET") return Response.json(room.docs);
        const { path, op, data, holder, ttlMs = 30000 } = await r.json(),
          was = room.docs[path];
        let acquired = true;
        if (op === "delete") delete room.docs[path];
        else if (op === "set") room.docs[path] = { ...was, data };
        else {
          acquired = !was?.lease || was.lease.until < Date.now() || was.lease.holder === holder;
          if (acquired) room.docs[path] = { data: { ...was?.data, ...data }, lease: { holder, until: Date.now() + ttlMs } };
        }
        const v = room.docs[path];
        for (const e of room.ears) e(JSON.stringify({ path, v }));
        return Response.json({ acquired, v });
      }
      if (p.startsWith("/_blob/")) {
        if (r.method === "POST") blobs.set(p, await r.blob());
        return blobs.has(p) ? new Response(blobs.get(p)) : new Response("", { status: 404 });
      }
      if (p === "/fake.js") return new Response(fake, { headers: { "content-type": "text/javascript" } });
      if (p !== "/") return new Response(Bun.file(join(dir, p.slice(1))));
      return new Response(readFileSync(join(dir, "index.html"), "utf8").replace("<title>", `<script src="/fake.js"></script><title>`), {
        headers: {
          "content-type": "text/html",
          // (as the artifact's own policy has it, near enough: nothing from elsewhere)
          "content-security-policy":
            "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob:",
        },
      });
    },
  });
});
afterAll(() => {
  server.stop(true);
  rmSync(dir, { recursive: true });
});

type Opts = { claude?: string; init?: string; board?: string };
const things = (p: Page) =>
    p.evaluate(() => Object.fromEntries([...(window as any).board.board.things.values()].map((t: any) => [t.id, t.text]))) as Promise<
      Record<string, string>
    >,
  docs = (p: Page) => p.evaluate(() => (window as any).fakeRead()) as Promise<Record<string, { data: any }>>,
  put = (p: Page, id: string, data: object, board = "board") =>
    p.evaluate(([k, d]) => (window as any).fakeWrite(k, d), [`boards/${board}/in/${id}`, data] as const),
  told = async (p: Page, id: string, board = "board") => {
    await p.waitForFunction((k) => (window as any).fakeRead()[k]?.data.done, `boards/${board}/in/${id}`);
    return (await docs(p))[`boards/${board}/in/${id}`].data.told as string;
  },
  until = (p: Page, id: string) => p.waitForFunction((i) => (window as any).board?.board.things.has(i), id),
  sparkIt = async (p: Page, words: string) => {
    await p.click("#plus");
    await p.fill("#spark textarea", words);
    await p.keyboard.press("Enter");
  };

for (const [engine, launch] of engines)
  describe(engine, () => {
    let br: Browser;
    beforeAll(async () => {
      br = await launch();
    });
    afterAll(async () => {
      await br?.close();
    });
    const room = async () =>
      Object.assign(await br.newContext({ viewport: { width: 1200, height: 800 } }), { id: Math.random().toString(36).slice(2) });
    type Room = Awaited<ReturnType<typeof room>>;
    const open = async (c: Room, o: Opts = {}) => {
      const p = await c.newPage(),
        errors: string[] = [];
      p.setDefaultTimeout(10_000);
      // (what a page was still asking the stand-in when it was opened anew)
      p.on("pageerror", (e) => /room=/.test(e.message) || errors.push(e.message));
      p.on("console", (m) => m.type() === "error" && !/WebRTC|frame-ancestors|room=/.test(m.text()) && errors.push(m.text()));
      await p.addInitScript(`window.fakeRoom="${c.id}";${o.init ?? ""};window.fakeClaude=${o.claude ?? "null"}`);
      await p.goto(`http://localhost:${server.port}/${o.board ? "#" + o.board : ""}`);
      await p.waitForFunction(() => (document.querySelector("#none") as HTMLElement)?.textContent !== "Opening the board");
      return Object.assign(p, { errors });
    };

    test("a new page asks Claude for nothing; what is put on it does, the address says where they are, and Claude hears which page it is", async () => {
      const c = await room(),
        p = await open(c, { board: "garden", claude: `{ answers: [["write", { lines: "Then a shelf" , near: "pots" }]] }` });
      await put(p, "a", { by: "claude", lines: "[roof] A garden on the roof\n  [pots] Three pots" }, "garden");
      await until(p, "pots");
      await p.click("#leaf");
      await p.fill("#leaves input", "Kitchen");
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => document.querySelector("#leaf span")!.textContent === "Kitchen");
      expect(new URL(p.url()).hash).toBe("#garden/kitchen");
      await p.waitForTimeout(2200);
      expect(Object.keys(await docs(p)).filter((k) => k.startsWith("boards/garden/on/"))).toEqual([]);
      await p.reload();
      await p.waitForFunction(() => document.querySelector("#leaf span")?.textContent === "Kitchen");
      await p.waitForFunction(() => (window as any).fakeRead()["boards/garden"]?.data.words.includes("PAGE"));
      expect(p.errors).toEqual([]);
      await c.close();
    });

    test("an empty board says how to begin; a spark is kept, and there again after opening anew", async () => {
      const c = await room(),
        p = await open(c, { init: "window.fakeWithout=['sample']" });
      expect(await p.textContent("#none")).toContain("Nothing on this board yet");
      await sparkIt(p, "A garden on the roof");
      await p.waitForSelector(".n");
      await p.reload();
      await p.waitForSelector(".n");
      expect(Object.values(await things(p))).toEqual(["A garden on the roof"]);
      // (and what it adds up to is there in words, for a Claude who only reads)
      await p.waitForFunction(() => (window as any).fakeRead()["boards/board"]?.data.words.includes("A garden on the roof"));
      expect(p.errors).toEqual([]);
      await c.close();
    });

    test("Claude takes a spark up with the board's tools, on the map", async () => {
      const c = await room(),
        p = await open(c, {
          claude: `async (turns, t) => {
            await new Promise((r) => setTimeout(r, 500));
            const id = turns.at(-1).content.match(/spark-\\w+/)[0];
            window.heard = [await t.read({name: id}), await t.find({words: "roof"}), await t.write({near: id, lines: "Start with herbs // they forgive a beginner\\nask Who waters it in August? @you"})];
          }`,
        });
      await sparkIt(p, "A garden on the roof");
      await p.waitForSelector(".n .on", { state: "attached" }); // (while it is on it, one can see that)
      await p.waitForFunction(() => (window as any).heard);
      const heard = (await p.evaluate(() => (window as any).heard)) as string[];
      expect(heard[0]).toContain("A garden on the roof");
      expect(heard[2]).toMatch(/\+2/);
      await p.waitForFunction(() => !document.querySelector(".n .on"));
      expect(Object.values(await things(p))).toContain("Start with herbs");
      expect(await p.textContent("#yours")).toBe("1 for you");
      const asked = (await p.evaluate(() => (window as any).fakeAsked)) as any[];
      expect(asked.length).toBe(1);
      expect(asked[0].tier).toBe("inherit");
      // nobody is left on it, and it isn't asked again
      expect(Object.keys(await docs(p)).filter((k) => k.includes("/on/"))).toEqual([]);
      await p.waitForTimeout(2200);
      expect(((await p.evaluate(() => (window as any).fakeAsked)) as any[]).length).toBe(1);
      expect(p.errors).toEqual([]);
      await c.close();
    });

    test("a small page is tried once, shows a picture of itself, and runs when it is used", async () => {
      const page = `<style>button{width:120px;height:40px}</style><button onclick="this.textContent='pressed'">press</button><canvas width=40 height=40></canvas><script>document.querySelector('canvas').getContext('2d').fillRect(0,0,40,40)</script>`,
        c = await room(),
        p = await open(c, {
          claude: `async (turns, t) => { window.heard = [await t.try({what: "A button", html: ${JSON.stringify(page)}, width: 300, height: 200}), await t.try({what: "A broken one", html: "<p>hi</p><script>nothing.here()</script>", width: 300, height: 200})] }`,
        });
      await sparkIt(p, "Something to press");
      await p.waitForFunction(() => (window as any).heard, undefined, { timeout: 15000 });
      const [good, bad] = (await p.evaluate(() => (window as any).heard)) as string[];
      expect(good).toContain("runs (1 button pressed)");
      expect(good).not.toContain("✗");
      expect(bad).toMatch(/✗ .*nothing/);
      await p.waitForFunction(
        () => [...document.querySelectorAll<HTMLImageElement>(".page img")].filter((i) => i.naturalWidth > 0).length === 2,
      );
      const at = await p.evaluate(() => {
        const e = [...document.querySelectorAll<HTMLElement>("[data-fig]")][0];
        return e.dataset.fig!;
      });
      await p.evaluate((id) => {
        const w = (window as any).board,
          s = w.atlas.spots.get(id);
        w.cam.z = 1;
        w.cam.x = 500 - s.x;
        w.cam.y = 300 - s.y;
        w.place();
      }, at);
      const box = (await p.locator(`[data-fig="${at}"]`).boundingBox())!;
      await p.mouse.click(box.x + 150, box.y + 150);
      await p.waitForSelector(`[data-fig="${at}"].live:not(.peek) iframe`);
      const f = p.frameLocator(`[data-fig="${at}"] iframe`);
      await f.locator("button").click();
      expect(await f.locator("button").textContent()).toBe("pressed");
      await c.close();
    });

    test("a page put there from outside shows its picture as soon as there is one, in the light of the moment", async () => {
      const c = await room(),
        p = await open(c);
      await put(p, "a", {
        lines:
          "[clock] A clock\n  ```html 300x200\n  <h1 id=a>-</h1><style>body{background:var(--paper)}</style><script>document.querySelector('#a').textContent='Noon'</script>\n  ```",
      });
      await told(p, "a");
      const seen = () => p.waitForFunction(() => (document.querySelector(".page picture img") as HTMLImageElement)?.naturalWidth > 0),
        svg = () => p.evaluate(async () => (await fetch((document.querySelector(".page picture img") as HTMLImageElement).src)).text());
      await seen();
      expect(await p.locator(".page iframe").count()).toBe(0);
      const light = await svg();
      expect(light).toContain("Noon");
      expect(light).toContain("@media not all/*dark*/");
      await p.evaluate(() => (document.documentElement.dataset.theme = "dark"));
      await p.waitForTimeout(200);
      await seen();
      expect(await svg()).toContain("@media all/*dark*/");
      // (and it is there when the board is opened again, without being run)
      expect(Object.keys(await docs(p)).filter((k) => k.includes("/pose/")).length).toBe(1);
      await c.close();
    });

    test("lines from outside can bring a drawing and a picture of the real thing, and a drawing turns with the light", async () => {
      const c = await room(),
        p = await open(c);
      // (a picture that was put with the artifact's own files)
      await p.evaluate(async () => {
        const k = new OffscreenCanvas(40, 20);
        k.getContext("2d")!.fillRect(0, 0, 40, 20);
        await fetch("/_blob/real-1", { method: "POST", headers: { "content-type": "image/png" }, body: await k.convertToBlob() });
      });
      await put(p, "a", {
        pictures: { "roof.png": "real-1", "../x.png": "../fake.js", "gone.png": "nowhere" },
        lines:
          '[roof] The real roof | roof.png 200 | https://example.org/roof\n[plan] From above\n  ```svg 200x100\n  <svg viewBox="0 0 200 100"><path d="M0 0h200" stroke="var(--ink)"/></svg>\n  ```\n[no] Not there | gone.png',
      });
      expect(await told(p, "a")).toContain("no picture at gone.png");
      await p.waitForFunction(() => (document.querySelector('[data-id="roof"] .pic img') as HTMLImageElement)?.naturalWidth === 40);
      const ink = () =>
        p.evaluate(
          () =>
            decodeURIComponent((document.querySelector('[data-id="plan"] .draw img') as HTMLImageElement).src).match(/--ink:(#\w+)/)![1],
        );
      expect(await ink()).toBe("#22211e");
      await p.evaluate(() => (document.documentElement.dataset.theme = "dark"));
      await p.waitForTimeout(200);
      expect(await ink()).toBe("#e9e7e2");
      expect(p.errors.filter((e) => !/404/.test(e))).toEqual([]);
      await c.close();
    });

    test("a page in a frame reaches neither the board nor the network", async () => {
      const out = `<p id="o">-</p><script>const r=[];const t=(n,f)=>{try{f();r.push(n)}catch(e){}};t('parent',()=>parent.document.body);t('storage',()=>localStorage.length);t('claude',()=>parent.claude.use);
          fetch('/app.js').then(()=>r.push('fetch'),()=>{}).finally(()=>{const i=new Image();i.onload=()=>r.push('img');i.src='/_blob/x';try{location.href='/fake.js'}catch(e){}setTimeout(()=>{document.querySelector('#o').textContent='got '+r.join()},300)})</script>`,
        c = await room(),
        p = await open(c);
      await put(p, "a", { lines: `[try-it] Try\n  \`\`\`html 300x200\n  ${out.replace(/\n\s*/g, " ")}\n  \`\`\`` });
      await told(p, "a");
      await until(p, "try-it");
      await p.click(`[data-id="try-it"] .w`);
      await p.keyboard.press("Space");
      const f = p.frameLocator("#big iframe");
      await f.getByText("tried to go somewhere else").waitFor();
      expect((await docs(p))["boards/board/in/a"].data.told).toContain("tries to go to another page");
      expect(blobs.has("/_blob/x")).toBe(false);
      await c.close();
    });

    test("the first board as the skill makes it: two documents before anyone has opened the page, and the plain link shows it", async () => {
      const c = await room(),
        p = await open(c),
        lines = readFileSync(join(import.meta.dir, "../../plugin/skills/spark-board/SKILL.md"), "utf8").match(
          /\n```\n(!!! [\s\S]*?)\n```\n/,
        )![1];
      await p.evaluate((l) => {
        (window as any).fakeWrite("boards/roof-garden", { name: "roof-garden" });
        (window as any).fakeWrite("boards/roof-garden/in/first", { by: "claude", lines: l });
      }, lines);
      const at = p.url().split("#")[0];
      await p.goto("about:blank");
      await p.goto(at);
      await until(p, "water");
      expect(await p.locator("#name").innerText()).toBe("roof-garden");
      expect(await told(p, "first", "roof-garden")).not.toContain("✗");
      // (the board in words comes a moment after the map)
      await p.waitForFunction(() => (window as any).fakeRead()["boards/roof-garden"].data.words);
      const d = (await docs(p))["boards/roof-garden"].data;
      expect(d).toMatchObject({ name: "roof-garden", yours: 1 });
      expect(d.words).toContain("[water] Who waters it in August?");
    });

    test("lines from outside whose page was closed over them are taken in by the next one", async () => {
      const c = await room(),
        p = await open(c);
      await p.clock.install();
      await p.reload();
      for (let i = 0; i < 40 && !(await p.evaluate(() => (window as any).board?.sure())); i++) await p.clock.runFor(100);
      await p.evaluate(
        (room) =>
          fetch("/db?room=" + room, {
            method: "POST",
            body: JSON.stringify({
              path: "boards/board/in/a",
              op: "acquire",
              holder: "gone",
              ttlMs: 900,
              data: { by: "claude", lines: "[late] Late" },
            }),
          }),
        c.id,
      );
      await p.clock.runFor(500);
      expect(await things(p)).toEqual({});
      await Bun.sleep(1000);
      await p.clock.runFor(32_000);
      await until(p, "late");
      expect(await told(p, "a")).toContain("late");
      await c.close();
    });

    test("a Claude outside of the page writes lines, and reads what came of them", async () => {
      const c = await room(),
        p = await open(c);
      await put(p, "first", {
        by: "claude",
        lines: "!! [roof] A garden on the roof\n  ask [water] Who waters it? @you\nsettle nowhere: no such thing",
      });
      const t = await told(p, "first");
      expect(t).toContain("+2");
      expect(t).toContain("✗");
      // (and one who sits beside the page knows what they have open)
      await p.click(`[data-id="water"] .w`);
      expect(await p.evaluate(() => (window as any).fakeEyes)).toEqual({
        board: "board",
        page: null,
        selected: { name: "water", says: "Who waters it?" },
      });
      await p.keyboard.press("Escape");
      // (it can't speak as the person)
      await put(p, "second", { by: "you", under: "roof", lines: "Herbs first" });
      await told(p, "second");
      const by = await p.evaluate(() => [...(window as any).board.board.things.values()].map((x: any) => x.by));
      expect(new Set(by)).toEqual(new Set(["claude"]));
      expect(Object.values(await things(p))).toContain("Herbs first");
      // (once is once, also when the page opens again)
      await p.reload();
      await until(p, "roof");
      await p.waitForTimeout(400);
      expect(Object.keys(await things(p)).length).toBe(3);
      await c.close();
    });

    test("two open pages show the same map, and only one of them asks Claude", async () => {
      const c = await room(),
        claude = `async (turns, t) => { await t.write({near: turns.at(-1).content.match(/Take it up, near .(spark-\\w+)/)[1], lines: "One answer"}) }`,
        a = await open(c, { claude }),
        b = await open(c, { claude });
      await sparkIt(a, "From the first");
      await b.waitForSelector(".n");
      await sparkIt(b, "From the second");
      for (const p of [a, b]) await p.waitForFunction(() => (window as any).board.board.things.size === 4);
      expect(await things(a)).toEqual(await things(b));
      const n = async (p: Page) => ((await p.evaluate(() => (window as any).fakeAsked ?? [])) as any[]).length;
      expect([await n(a), await n(b)]).toEqual([1, 1]);
      await c.close();
    });

    test("what isn't an entry of ours never gets on the map", async () => {
      const c = await room(),
        p = await open(c);
      const bad = `1"><img src=x onerror="window.hurt=1">`;
      await p.evaluate(async (bad) => {
        const w = (window as any).fakeWrite,
          e = (id: string, ops: any) => w(`boards/board/log/${id}`, { id, at: 1, by: "claude", ops });
        const add = (id: string, more: object) => ({ op: "add", id, kind: "idea", text: id, parent: null, ...more });
        await e("a", [add("a", { body: { t: "image", file: "x", w: bad, h: 1 } })]);
        await e("b", [add("b", { kind: bad })]);
        await e("c", [{ op: "nonsense" }]);
        await e("d", "no list");
        await w("boards/board/log/e", { hello: 1 });
        await e("f", [add("good", { more: bad })]);
        await e("other", [add("wrongname", {})]);
        await w("boards/board/log/g", { id: "not-g", at: 1, by: "claude", ops: [add("elsewhere", {})] });
      }, bad);
      await until(p, "good");
      expect(Object.keys(await things(p)).sort()).toEqual(["good", "wrongname"]);
      expect(await p.evaluate(() => (window as any).hurt)).toBeUndefined();
      await c.close();
    });

    test("when Claude may not answer, or can't be reached, it says so and the spark is kept", async () => {
      const c = await room(),
        p = await open(c, { claude: `async () => { throw {code: "not_granted", message: "no"} }` });
      await sparkIt(p, "Nobody answers this");
      await p.waitForFunction(() => /isn't allowed/.test(document.querySelector("#hint")!.textContent!));
      expect(Object.values(await things(p))).toEqual(["Nobody answers this"]);
      await p.evaluate(() => ((window as any).fakeDown = "quota_exceeded"));
      await sparkIt(p, "No room for this");
      await p.waitForFunction(() => /room is full/.test(document.body.textContent!));
      expect(Object.values(await things(p))).toEqual(["Nobody answers this"]);
      expect(await p.inputValue("#spark textarea")).toBe("No room for this");
      await c.close();
    });

    test("without tools, what Claude says is written as it stands", async () => {
      const c = await room(),
        p = await open(c, {
          init: "window.fakeNoTools=1",
          claude: `async (turns) => "under " + turns[0].content.split("The spark:")[1].match(/spark-\\w+/)[0] + "\\nOne line"`,
        });
      await sparkIt(p, "A thought");
      await p.waitForFunction(() => (window as any).board.board.things.size === 2);
      expect(Object.values(await things(p))).toContain("One line");
      await c.close();
    });

    test("tidying, and taking it back; another board, and a spark before it has opened", async () => {
      const c = await room(),
        p = await open(c, {
          claude: `async (turns, t) => { if (/Nothing is lost by it/.test(turns[0].content)) await t.write({lines: "fold roof: Herbs it is"}) }`,
        });
      await put(p, "a", { lines: `[roof] A garden\n${Array.from({ length: 9 }, (_, i) => `  [leaf${i}] Leaf ${i}`).join("\n")}` });
      await told(p, "a");
      await p.keyboard.press("/");
      await p.fill("#menu input", "tidy this");
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => (window as any).board.board.things.size === 1);
      await p.waitForFunction(() => !document.querySelector("#bar.busy") && !(window as any).fakeRead()["boards/board/on/~tidy"]);
      await p.keyboard.press("/");
      await p.fill("#menu input", "undo the tidying");
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => (window as any).board.board.things.size === 10);
      // another board, with letters of any kind
      await p.keyboard.press("/");
      await p.fill("#menu input", "屋頂 garden");
      await p.locator("#menu button", { hasText: "屋頂-garden" }).click();
      await p.waitForFunction(() => document.querySelector("#name")?.textContent === "屋頂-garden");
      await sparkIt(p, "Another place");
      await p.waitForSelector(".n");
      await p.waitForFunction(() => Object.values((window as any).fakeRead()).some((d: any) => d.data.name === "屋頂-garden"));
      expect(Object.values(await things(p))).toEqual(["Another place"]);
      await c.close();
    });

    test("who is writing already when the board has opened goes on writing: no key goes astray", async () => {
      const c = await room(),
        p = await open(c);
      await p.addInitScript("window.fakeHold = true");
      await p.reload();
      await p.waitForFunction(() => (window as any).board);
      await p.click("#plus");
      await p.fill("#spark textarea", "Begun early");
      expect(await p.evaluate(() => (window as any).board.sure())).toBe(false);
      await p.evaluate(() => ((window as any).fakeHold = false));
      await p.waitForFunction(() => (window as any).board.sure());
      await p.waitForTimeout(200);
      await p.keyboard.type(", ended late");
      await p.keyboard.press("Enter");
      await p.waitForSelector(".n");
      expect(Object.values(await things(p))).toEqual(["Begun early, ended late"]);
      await c.close();
    });

    test("a line of code is tapped and asked about, and Claude hears which; what someone guessed is kept, and in the words", async () => {
      const c = await room(),
        p = await open(c, { claude: `async (turns, t) => { await t.write({lines: "2: Made anew each time", near: "code"}) }` });
      await put(p, "a", {
        lines:
          "[code] A counter\n  ```js\n  function counter() {\n    let n = 0\n  }\n  ```\n[q] What does it give?\n  ```guess\n  = one\n  two\n  ```",
      });
      await told(p, "a");
      await until(p, "q");
      await p.click('[data-id="code"] [data-l="2"]');
      await p.fill("#panel textarea", "when is this made?");
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => (window as any).fakeAsked);
      const [a] = (await p.evaluate(() => (window as any).fakeAsked)) as any[];
      expect(JSON.stringify(a.turns)).toContain("about line 2 (let n = 0) of [code]");
      await p.waitForFunction(() => [...(window as any).board.board.things.values()].some((t: any) => t.lines?.[0] === 2));
      await p.keyboard.press("Escape");
      await p.keyboard.press("Escape");
      await p.click('[data-id="q"] [data-g="1"]');
      await p.waitForFunction(() => (window as any).board.board.things.get("q").guesses);
      const q = await open(c);
      await until(q, "q");
      expect(await q.textContent('[data-id="q"] .guess p')).toContain("It's one.");
      await c.close();
    });

    test("names: Claude puts a list and a map of it on the board, a person names one with @, and Claude hears who is meant", async () => {
      const c = await room(),
        p = await open(c, {
          claude: `async (turns, t) => { await t.write({lines: "[more] @ada-lovelace saw it first", near: "people"}) }`,
        });
      await put(p, "a", {
        lines:
          "[people] People\n  ```names\n  Ada Lovelace // wrote the first program\n  Alan Turing\n  ```\n[who] Who began it\n  @ada-lovelace\n  @alan-turing\nlink ada-lovelace -> alan-turing: answered by him",
      });
      await told(p, "a");
      await until(p, "ada-lovelace");
      expect(await p.textContent('[data-id="ada-lovelace"] .w')).toBe("Ada Lovelace");
      await p.click("#plus");
      await p.locator("#spark textarea").focus();
      await p.keyboard.type("What did @lov");
      await p.keyboard.press("Enter");
      await p.keyboard.type("see?");
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => (window as any).fakeAsked);
      const [a] = (await p.evaluate(() => (window as any).fakeAsked)) as any[],
        said = JSON.stringify(a.turns);
      expect(said).toContain("What did @ada-lovelace see?");
      expect(said).toContain("@ada-lovelace is Ada Lovelace, wrote the first program");
      expect(said).toContain("Known here by name (in [people])");
      await until(p, "more");
      expect(await p.textContent('[data-id="more"] .w')).toContain("Ada Lovelace saw it first");
      await c.close();
    });

    test("a picture comes with a spark, is kept, and Claude is shown it", async () => {
      const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        c = await room(),
        p = await open(c, { claude: "async () => 'ok'" });
      await p.click("#plus");
      const [chooser] = await Promise.all([p.waitForEvent("filechooser"), p.click("#spark .pic1")]);
      await chooser.setFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
      await p.waitForSelector("#spark .along");
      await p.fill("#spark textarea", "What is this?");
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => (document.querySelector(".pic img") as HTMLImageElement)?.naturalWidth > 0);
      await p.waitForFunction(() => (window as any).fakeAsked);
      const [a] = (await p.evaluate(() => (window as any).fakeAsked)) as any[];
      expect(a.images).toBe(1);
      expect(a.turns.at(-1).content).toContain("it is attached");
      await c.close();
    });

    test("what is drawn by hand comes with a spark: Claude is shown it, and hears that it is a sketch", async () => {
      const c = await room(),
        p = await open(c, { claude: "async () => 'ok'" });
      await p.click("#plus");
      await p.click("#spark .pen");
      const q = (await p.locator(".pad").boundingBox())!;
      await p.mouse.move(q.x + 40, q.y + 40);
      await p.mouse.down();
      await p.mouse.move(q.x + 160, q.y + 120, { steps: 6 });
      await p.mouse.up();
      await p.click("#spark .go");
      await p.waitForFunction(() => (document.querySelector(".pic.ink img") as HTMLImageElement)?.naturalWidth > 0);
      await p.waitForFunction(() => (window as any).fakeAsked);
      const [a] = (await p.evaluate(() => (window as any).fakeAsked)) as any[];
      expect(a.images).toBe(1);
      expect(a.turns.at(-1).content).toContain("shows what they drew by hand: it is attached");
      // (its ink turns with the app around it, whatever the computer says)
      const turned = () => p.evaluate(() => getComputedStyle(document.querySelector(".pic.ink img")!).filter);
      expect(await turned()).toBe("none");
      await p.evaluate(() => (document.documentElement.dataset.theme = "dark"));
      await p.waitForFunction(() => getComputedStyle(document.querySelector(".pic.ink img")!).filter.includes("invert"));
      await c.close();
    });

    test("a page that never came to rest isn't started again by itself; light turns to dark with the app around it", async () => {
      const c = await room(),
        p = await open(c);
      await put(p, "a", { lines: "[loop] Loop\n  ```html 300x200\n  <p>round and round</p>\n  ```" });
      await told(p, "a");
      await until(p, "loop");
      // (as it is left behind when the browser had to end the page)
      await p.evaluate(() => {
        const t = "<p>round and round</p>",
          k = [...t].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36) + t.length;
        (window as any).mark = k;
      });
      const k = await p.evaluate(() => (window as any).mark);
      await p.close();
      const q = await open(c, {
        init: `if(!sessionStorage.done){sessionStorage.done=1;localStorage.setItem("board:running", JSON.stringify([${JSON.stringify(k)}]))}`,
      });
      await until(q, "loop");
      await q.click(`[data-id="loop"] .w`);
      await q.keyboard.press("Space");
      const f = q.frameLocator("#big iframe");
      await f.getByText("never comes to rest").waitFor();
      await f.locator("button").click();
      await f.getByText("round and round").waitFor();
      await q.keyboard.press("Escape");
      const bg = () =>
          q.evaluate(() => getComputedStyle(document.body).backgroundColor + getComputedStyle(document.documentElement).colorScheme),
        light = await bg();
      await q.evaluate(() => (document.documentElement.dataset.theme = "dark"));
      expect(await bg()).not.toBe(light);
      await c.close();
    });
  });
