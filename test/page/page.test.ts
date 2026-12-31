import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, webkit, type Browser, type Page } from "playwright-core";
import { chromiumPath } from "../../src/look.ts";
import { sparks } from "../../src/core.ts";
import { serve } from "../../src/server.ts";
import { load, take, untake, write, writeOps } from "../../src/store.ts";

const home = mkdtempSync(join(tmpdir(), "board-page-"));
process.env.BOARD_HOME = home;
process.env.USER = "robin";
const me = { by: "claude", s: "test" },
  dir = join(homedir(), "Library/Caches/ms-playwright");
const wk = existsSync(dir)
  ? readdirSync(dir)
      .filter((d) => d.startsWith("webkit-"))
      .sort()
      .at(-1)
  : undefined;
const only = process.env.ENGINE,
  engines = (
    [
      ["chromium", () => chromium.launch({ executablePath: chromiumPath() })],
      ...(wk ? [["webkit", () => webkit.launch({ executablePath: join(dir, wk, "pw_run.sh") })] as [string, () => Promise<Browser>]] : []),
    ] as [string, () => Promise<Browser>][]
  ).filter(([e]) => !only || e === only);
let server: ReturnType<typeof serve>,
  outside: ReturnType<typeof Bun.serve>,
  reached: string[] = [],
  url = "";
beforeAll(() => {
  server = serve({
    port: 0,
    // (a stand-in for the Claude that tidies)
    tidy: async (b) => {
      take(b, ["~tidy"], "claude");
      await Bun.sleep(1500);
      if (!b.endsWith("fails")) write(b, "fold look: Paper it is\nmove who under look", { by: "claude", s: "tidy-1" });
      untake(b, "~tidy");
    },
  });
  url = `http://127.0.0.1:${server.port}`;
  outside = Bun.serve({
    port: 0,
    fetch(r) {
      reached.push(r.url);
      return new Response("hi", { headers: { "access-control-allow-origin": "*" } });
    },
  });
});
afterAll(() => {
  server.stop(true);
  outside.stop(true);
  rmSync(home, { recursive: true });
});
const SEED = `!! [store] Which store?\n  ! [sqlite] SQLite // it comes with the runtime\n    for One file | the docs\n  ! [files] Plain files\n  so [pick] SQLite it is | [sqlite]`;
const cam = (p: Page) => p.evaluate(() => ({ ...(window as any).board.cam })),
  on = (b: string) => [...load(b).board.things.values()];

for (const [engine, launch] of engines)
  describe(engine, () => {
    let br: Browser;
    beforeAll(async () => {
      br = await launch();
    });
    afterAll(async () => {
      await br?.close();
    });
    const open = async (name: string, phone = false) => {
      const p = await br.newPage(
        phone
          ? { viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2, colorScheme: "dark" }
          : { viewport: { width: 1440, height: 900 } },
      );
      const errors: string[] = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(`${url}/${name}`);
      await p.waitForSelector(".n");
      return Object.assign(p, { errors });
    };

    test.concurrent("what an agent writes shows up by itself, and dropping something shakes what rested on it", async () => {
      const b = engine + "-live";
      write(b, SEED, me);
      const p = await open(b);
      write(b, "[three] A third way", me, { under: "store" });
      await p.waitForSelector('[data-id="three"]', { timeout: 3000 });
      write(b, "drop sqlite: too slow", me);
      await p.waitForSelector('[data-id="pick"].s-shaken', { timeout: 3000 });
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent("while someone is on it, a thing keeps its lines: the dots push no word down", async () => {
      const b = engine + "-dots",
        texts = [
          "One, two or three flying off?",
          "Which icon?",
          "A question of about this length?",
          "Three fly off: which directions, then?",
        ];
      write(b, "A board\n" + texts.map((t, i) => `  ask [q${i}] ${t}`).join("\n"), me);
      // (one that shows a drawing has its words fitted closely, which is where it went wrong)
      const svg = '<svg viewBox="0 0 240 150"><circle cx="99" cy="75" r="40"/></svg>';
      for (const i of [0, 1, 2, 3]) writeOps(b, [{ op: "set", id: "q" + i, body: { t: "svg", svg, w: 240, h: 150 } }], me);
      for (const i of [0, 1, 2, 3]) writeOps(b, [{ op: "say", id: "q" + i, name: "w" + i, text: "three" }], { by: "robin" });
      const p = await open(b, true),
        high = () => p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".n .w")].map((w) => w.offsetHeight));
      await p.waitForTimeout(300);
      const before = await high(),
        on = [0, 1, 2, 3].map((i) => "w" + i);
      take(b, on, "claude");
      try {
        await p.waitForFunction(() => document.querySelectorAll(".n .w small.on").length === 4, undefined, { timeout: 4000 });
        expect(await high()).toEqual(before);
      } finally {
        for (const w of on) untake(b, w);
      }
      await p.close();
    });

    test.concurrent("the bar shows the two keys used most, and they work with Caps Lock on and in 注音; a phone shows none", async () => {
      const b = engine + "-caps";
      write(b, SEED, me);
      const p = await open(b),
        cap = (q: Page, id: string) => q.evaluate((id) => getComputedStyle(document.querySelector(id)!, "::before").content, id),
        press = (key: string, code: string) =>
          p.evaluate(
            ([key, code]) => document.querySelector("#stage")!.dispatchEvent(new KeyboardEvent("keydown", { key, code, bubbles: true })),
            [key, code],
          );
      expect([(await cap(p, "#name")).includes("/"), (await cap(p, "#plus")).includes("C")]).toEqual([true, true]);
      for (const key of ["c", "C", "ㄏ"]) {
        await press(key, "KeyC");
        expect(await p.locator("#spark").isVisible()).toBe(true);
        await p.keyboard.press("Escape");
        expect(await p.locator("#spark").isVisible()).toBe(false);
      }
      for (const key of ["/", "ㄥ"]) {
        await press(key, "Slash");
        expect(await p.locator("#menu").isVisible()).toBe(true);
        await p.keyboard.press("Escape");
      }
      expect(p.errors).toEqual([]);
      await p.close();
      const q = await br.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
      await q.goto(`${url}/${b}`);
      await q.waitForSelector(".n");
      expect([await cap(q, "#name"), await cap(q, "#plus")]).toEqual(["none", "none"]);
      await q.close();
    });

    test.concurrent("a spark, anywhere: 注音 can use Enter without adding it, and it stays where it was put", async () => {
      const b = engine + "-spark";
      write(b, SEED, me);
      const p = await open(b);
      await p.mouse.dblclick(200, 760);
      const a = p.locator("#spark textarea");
      await a.fill("像水墨那樣會動嗎？");
      const c = await cam(p),
        r = { x: (200 - c.x) / c.z, y: (760 - c.y) / c.z };
      await a.evaluate((el) => {
        el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
        el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true, isComposing: true } as any));
      });
      await p.waitForTimeout(80);
      expect(await a.inputValue()).toBe("像水墨那樣會動嗎？");
      expect(on(b).length).toBe(5);
      await a.evaluate((el) => el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })));
      await p.waitForTimeout(50);
      await p.keyboard.press("Enter");
      await p.waitForSelector(".n.waiting", { timeout: 3000 });
      const n = on(b).at(-1)!;
      expect([n.text, n.by, n.kind, n.parent]).toEqual(["像水墨那樣會動嗎？", "robin", "ask", null]);
      expect(Math.hypot(n.pin!.x - r.x, n.pin!.y - r.y)).toBeLessThan(2);
      expect(await p.locator("#spark").isHidden()).toBe(true);
      write(b, "try 墨", me, { under: n.id });
      await p.waitForFunction(() => !document.querySelector(".waiting"));
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent("someone adds to a thing while an agent writes: their half-typed words stay", async () => {
      const b = engine + "-add";
      write(b, SEED, me);
      const p = await open(b);
      await p.click('[data-id="files"] .w');
      const a = p.locator("#panel textarea");
      await a.click();
      await a.fill("為什麼不用檔案");
      await a.evaluate((el) => el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
      write(b, "[mean] meanwhile", me, { under: "store" });
      await p.waitForSelector('[data-id="mean"]');
      expect(await a.inputValue()).toBe("為什麼不用檔案");
      await a.evaluate((el) => el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true })));
      await p.waitForTimeout(50);
      await p.keyboard.press("Enter");
      await p.waitForSelector(".n.waiting");
      // (it goes behind the thing it was said about, and shows there; the map has nothing new)
      expect(
        load(b)
          .board.things.get("files")!
          .talk.map((s) => [s.by, s.text]),
      ).toEqual([["robin", "為什麼不用檔案"]]);
      expect(await p.locator("#panel .talk").innerText()).toContain("為什麼不用檔案");
      expect(await p.locator('[data-id="files"] small').innerText()).toBe("1");
      expect(on(b).length).toBe(6);
      expect(await a.inputValue()).toBe("");
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent(
      "few words first: the rest opens in the panel; what matters little is a dot until you look at what it belongs to",
      async () => {
        const b = engine + "-glance";
        write(
          b,
          "!! [top] Calm wins // every heavy look was turned down\n  ! [mid] A middle thing\n    note [low] a small remark\n    note [low2] and another",
          me,
        );
        const p = await open(b);
        expect(await p.locator('[data-id="top"]').innerText()).toBe("Calm wins");
        const cls = (id: string) => p.locator(`[data-id="${id}"]`).getAttribute("class");
        expect([await cls("low"), await cls("low2")]).toEqual([expect.stringContaining("dot"), expect.stringContaining("dot")]);
        await p.click('[data-id="top"] .w');
        expect(await p.locator("#panel").innerText()).toContain("every heavy look was turned down");
        await p.click('[data-id="mid"] .w');
        expect([await cls("low"), await cls("low2")]).toEqual([expect.not.stringContaining("dot"), expect.not.stringContaining("dot")]);
        await p.close();
      },
    );

    test.concurrent("someone moves a thing, raises it, and ties it to another", async () => {
      const b = engine + "-hands";
      write(b, SEED, me);
      const p = await open(b),
        box = (await p.locator('[data-id="files"] .w').boundingBox())!,
        x = box.x + 10,
        y = box.y + box.height / 2,
        c = await cam(p),
        before = await p.evaluate(() => ({ ...(window as any).board.atlas.spots.get("files") }));
      await p.mouse.move(x, y);
      await p.mouse.down();
      await p.mouse.move(x + 60, y + 90, { steps: 5 });
      await p.mouse.up();
      for (let i = 0; i < 40 && !load(b).board.things.get("files")!.pin; i++) await p.waitForTimeout(50);
      const pin = load(b).board.things.get("files")!.pin!;
      expect(Math.abs(pin.x - before.x - 60 / c.z)).toBeLessThan(3);
      expect(Math.abs(pin.y - before.y - 90 / c.z)).toBeLessThan(3);
      await p.waitForTimeout(700);
      await p.click('[data-id="files"] .w');
      // (what can be done with it is behind the dots, and stays open for one more step up)
      expect(await p.locator("#panel footer").isHidden()).toBe(true);
      await p.click("#panel .acts");
      await p.click('[data-act="up"]');
      for (let i = 0; i < 40 && load(b).board.things.get("files")!.lift !== 2; i++) await p.waitForTimeout(50);
      expect(load(b).board.things.get("files")!.lift).toBe(2);
      await p.waitForTimeout(700);
      await p.click('[data-act="link"]');
      await p.click('[data-id="sqlite"] .w');
      for (let i = 0; i < 40 && !load(b).board.links.length; i++) await p.waitForTimeout(50);
      expect(load(b).board.links[0]).toMatchObject({ from: "files", to: "sqlite", way: false });
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent("a hostile figure gets nowhere: not the page, the board, the network or another address", async () => {
      const b = engine + "-hostile",
        out = `http://127.0.0.1:${outside.port}`;
      reached = [];
      write(
        b,
        `ask [q] Q?
  show [bad] A figure that asks around
    \`\`\`html
    <h1 id=x>figure</h1><img src="${out}/img"><link rel=stylesheet href="${out}/css"><style>h1{background:url(${out}/bg)}</style>
    <script>const say=(k,v)=>{document.getElementById("x").textContent+=" "+k+":"+v};
    try{parent.document.title="owned";say("parent","IN")}catch{say("parent","no")}
    try{say("cookie",document.cookie?"IN":"none")}catch{say("cookie","no")}
    try{localStorage.x=1;say("storage","IN")}catch{say("storage","no")}
    fetch("${out}/fetch").then(()=>say("net","IN")).catch(()=>say("net","no"));
    fetch("${url}/api/${b}/state",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({id:"q",state:"dropped"})}).then(()=>say("api","IN")).catch(()=>say("api","no"));
    try{top.location="${out}/top"}catch{}</script>
    \`\`\`
  show [run] A figure that runs away
    \`\`\`html
    <p>leaving</p><meta http-equiv="refresh" content="0;url=${out}/refresh"><script>setTimeout(()=>{location="${out}/nav"},200);open("${out}/popup")</script>
    \`\`\`
  show [html] <img src=x onerror="document.title='owned'"> **bold** <script>document.title='owned'</script>`,
        me,
      );
      const p = await open(b);
      await p.waitForTimeout(400);
      expect(reached).toEqual([]); // (still: nothing in it runs)
      await p.keyboard.press("1");
      await p.evaluate(() => {
        const w = (window as any).board,
          s = w.atlas.spots.get("bad");
        w.cam.x = 400 - s.x;
        w.cam.y = 400 - s.y;
        w.place();
      });
      await p.click('[data-fig="bad"]');
      let said = "";
      for (let i = 0; i < 40 && !/net:.*api:|api:.*net:/.test(said); i++) {
        await p.waitForTimeout(50);
        said =
          (await p
            .frames()
            .find((x) => x.url().includes("/bad?live"))
            ?.locator("#x")
            .innerText()
            .catch(() => "")) ?? "";
      }
      for (const k of ["parent", "storage", "net", "api"]) expect(said).toContain(k + ":no");
      expect(said).not.toContain("IN");
      await p.evaluate(() => {
        const w = (window as any).board,
          s = w.atlas.spots.get("run");
        w.cam.x = 400 - s.x;
        w.cam.y = 400 - s.y;
        w.place();
      });
      await p.waitForTimeout(100);
      await p.click('[data-fig="run"]');
      await p.waitForTimeout(700);
      expect(reached).toEqual([]);
      expect(await p.title()).toBe(b + " · Board");
      expect(p.url()).toBe(`${url}/${b}`);
      expect(load(b).board.things.get("q")!.state).toBe("");
      await p.close();
    });

    test.concurrent(
      "at iPhone size: peaks can be read at once, a tap opens the sheet, a drag moves the map, a page opens large",
      async () => {
        const b = engine + "-phone";
        write(
          b,
          SEED +
            "\n  try [t] Try it\n    ```html 300x200\n    <button onclick=this.textContent='ran'>go</button>\n    ```\n另一個比較長的問題，用來看看中文在手機上怎麼換行？",
          me,
        );
        const p = await open(b, true);
        expect(
          await p.locator('[data-id="store"]').evaluate((e) => {
            const w = e.querySelector(".w")!,
              r = w.getBoundingClientRect();
            return (
              !e.classList.contains("off") &&
              r.left >= 0 &&
              r.right <= innerWidth &&
              (parseFloat(getComputedStyle(w).fontSize) * r.width) / (w as HTMLElement).offsetWidth >= 14
            );
          }),
        ).toBe(true);
        const y0 = (await cam(p)).y;
        await p.mouse.move(200, 90);
        await p.mouse.down();
        await p.mouse.move(200, 40, { steps: 6 });
        await p.mouse.up();
        expect((await cam(p)).y).toBeLessThan(y0 - 30);
        await p.tap('[data-id="store"] .w');
        await p.waitForTimeout(700);
        await p.waitForSelector("#panel:not([hidden])");
        const box = (await p.locator("#panel").boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(390);
        expect(await p.locator("#panel textarea").evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
        expect(await p.locator("#panel footer").evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
        await p.tap(".x0");
        await p.evaluate(() => {
          const w = (window as any).board,
            s = w.atlas.spots.get("t");
          w.cam.z = 1;
          w.cam.x = 195 - s.x;
          w.cam.y = 400 - s.y;
          w.place();
        });
        await p.waitForTimeout(100);
        await p.tap('[data-fig="t"]');
        const f = p.frameLocator('[data-fig="t"] iframe').locator("button");
        await f.tap();
        expect(await f.innerText()).toBe("ran");
        // (it has the screen to itself, in its place on the map: no panel, no other view)
        expect([await p.locator("#big").isVisible(), await p.locator("#panel").isVisible()]).toEqual([false, false]);
        await p.touchscreen.tap(195, 12);
        await p.waitForFunction(() => !document.querySelector(".page.live"));
        expect(p.errors).toEqual([]);
        await p.close();
      },
    );

    test.concurrent("replay goes back to the first entry and returns", async () => {
      const b = engine + "-time";
      write(b, "ask [q] Q?", me);
      write(b, "idea [a] A", me, { under: "q" });
      write(b, "drop a", me);
      const p = await open(b);
      await p.click("#replay");
      await p.locator("#time input").evaluate((e: HTMLInputElement) => {
        e.value = "1";
        e.dispatchEvent(new Event("input"));
      });
      expect(await p.locator('[data-id="a"]').count()).toBe(0);
      await p.click("#now");
      expect(await p.locator('[data-id="a"].s-dropped').count()).toBe(1);
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent(
      "on a phone what someone says of a thing is answered there: in its thread, and on the map; once they move away, a word at the top leads back",
      async () => {
        const b = engine + "-own";
        write(b, `!!! [top] The top\n  !! [a] One branch\n    [a1] More\n  ! [z] Another branch\n    [z1] More of it`, me);
        const p = await open(b, true),
          seen = (id: string) =>
            p.evaluate((id) => {
              const r = document.querySelector(`[data-id="${id}"] .w`)?.getBoundingClientRect();
              return !!r && r.width > 0 && r.left >= -2 && r.right <= innerWidth + 2 && r.top >= 0 && r.bottom <= innerHeight;
            }, id),
          sure = async (id: string) => {
            for (let i = 0; i < 50 && !(await seen(id)); i++) await p.waitForTimeout(60);
            return seen(id);
          };
        await p.waitForTimeout(300);
        await p.locator('[data-id="z"]').tap();
        await p.locator("#panel textarea").fill("could it hum");
        await p.locator("#panel .go").tap();
        await p.waitForSelector("#panel .talk");
        const id = "z",
          said = sparks(load(b).board, ["robin"])[0].id;
        // (it grows by what was said there, and is still whole once the map has come to rest)
        await p.waitForTimeout(1200);
        expect([on(b).length, await seen(id)]).toEqual([5, true]);
        take(b, [said], "claude");
        // (the same bubble at the thing and where the answer will stand; at the thing it moves no word)
        const words = () =>
          p.locator(`[data-id="${id}"] .w`).evaluate((e) => [(e as HTMLElement).offsetWidth, (e as HTMLElement).offsetHeight]);
        await p.waitForSelector("#panel .busy .on", { timeout: 4000 });
        expect(await p.locator(`[data-id="${id}"] .on, #panel .on`).evaluateAll((l) => l.map((e) => e.getAttribute("aria-label")))).toEqual(
          ["Claude is on it", "Claude is on it"],
        );
        expect((await p.locator("#panel .busy").innerText()).trim()).toBe("Claude");
        const during = await words();
        write(b, "say z: Softly, then\nunder z\n[yes] It could, softly\n  [how] With the lamp", me);
        await p.waitForSelector('[data-id="yes"]', { state: "attached" });
        await p.waitForTimeout(700);
        expect((await seen("yes")) && (await seen(id))).toBe(true);
        expect(await p.locator("#panel .talk").innerText()).toMatch(/Robin\s*could it hum[\s\S]*Claude\s*Softly, then/);
        untake(b, said);
        await p.click(".x0");
        await p.waitForSelector(".n .on", { state: "detached", timeout: 4000 });
        expect((await words())[1]).toBe(during[1]);
        await p.evaluate(() => {
          const w = (window as any).board;
          document
            .querySelector("#stage")!
            .dispatchEvent(new WheelEvent("wheel", { deltaX: 900, deltaY: 700, bubbles: true, cancelable: true }));
          w.place();
        });
        await p.waitForTimeout(100);
        expect(await seen(id)).toBe(false);
        write(b, "try [hum] A hum to try\n```html 300x200\n<p>hum</p>\n```", me, { under: id });
        const go = p.locator("#hint button");
        await go.waitFor({ timeout: 4000 });
        expect(await go.textContent()).toBe("Claude made something to try");
        expect(await seen("hum")).toBe(false);
        await go.tap();
        expect(await sure("hum")).toBe(true);
        // (only words, while they are somewhere else: they are told at the top, and lead to where they were said)
        write(b, "say z: And it hums in tune", me);
        await p.waitForFunction(() => document.querySelector("#hint button")?.textContent === "Claude: And it hums in tune");
        await go.tap();
        await p.waitForSelector("#panel:not([hidden]) .talk");
        expect(await p.locator("#panel .talk").innerText()).toContain("And it hums in tune");
        expect(p.errors).toEqual([]);
        await p.close();
      },
    );

    test.concurrent(
      "a page runs where it stands: pointed at it moves and a drag still moves the map; a tap hands it over, and counts",
      async () => {
        const b = engine + "-inline";
        write(
          b,
          SEED +
            `\n[pg] A page\n  \`\`\`html 300x200\n  <button style="position:absolute;inset:0;width:100%">0</button><script>let n=0;const b=document.querySelector("button");b.onclick=()=>b.textContent=++n</script>\n  \`\`\`\n[wide] A wide page\n  \`\`\`html 900x700\n  <p>wide</p>\n  \`\`\``,
          me,
        );
        const p = await open(b),
          to = (id: string) =>
            p.evaluate((id) => {
              const w = (window as any).board,
                s = w.atlas.spots.get(id);
              Object.assign(w.cam, { z: 1, x: 500 - s.x, y: 400 - s.y });
              w.place();
            }, id),
          cls = () => p.locator('[data-fig="pg"]').getAttribute("class"),
          at = async () => {
            const r = (await p.locator('[data-fig="pg"]').boundingBox())!;
            return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
          };
        await p.waitForTimeout(700);
        await to("pg");
        await p.waitForTimeout(200);
        let c = await at();
        await p.mouse.move(c.x, c.y);
        await p.waitForSelector('[data-fig="pg"].peek iframe');
        await p.waitForSelector('[data-fig="pg"] picture', { state: "detached" });
        const said = p.frameLocator('[data-fig="pg"] iframe').locator("button");
        expect(await said.innerText()).toBe("0");
        // a wheel over it still moves the map, and beside it, it goes back to rest
        await p.mouse.wheel(0, 120);
        await p.waitForTimeout(200);
        expect(Math.round(c.y - (await at()).y)).toBe(120);
        await p.mouse.move(20, 20);
        await p.waitForFunction(() => !document.querySelector(".page.live"));
        expect(await cls()).not.toContain("peek");
        // one tap: it's theirs, and the tap itself was the first
        await to("pg");
        await p.waitForTimeout(200);
        c = await at();
        await p.mouse.move(c.x, c.y);
        await p.waitForSelector('[data-fig="pg"] picture', { state: "detached" });
        await p.mouse.click(c.x, c.y);
        await p.waitForTimeout(700);
        expect([await cls(), await said.innerText()]).toEqual(["fig page live", "1"]);
        c = await at();
        await p.mouse.click(c.x, c.y);
        expect(await said.innerText()).toBe("2");
        // one choice at a time: another thing chosen, and it's no longer in use (it may still move, under the mouse)
        await p.evaluate(() => (window as any).board.open("store"));
        await p.waitForFunction(() => !document.querySelector('[data-fig="pg"].live:not(.peek)'));
        // what this screen has no room for opens large
        await p.setViewportSize({ width: 800, height: 420 });
        await to("wide");
        await p.waitForTimeout(300);
        await p.evaluate(() => document.querySelector<HTMLElement>('[data-fig="wide"]')!.click());
        await p.waitForSelector("#big:not([hidden]) iframe");
        expect(p.errors).toEqual([]);
        await p.close();
      },
    );

    test.concurrent("the ground is dots, and leaves the words clear", async () => {
      const b = engine + "-ground";
      write(b, SEED, me);
      const p = await open(b),
        /** what the ground was drawn with in the next moment, how much of it there is, and how much of that under the highest words */
        drawn = () =>
          p.evaluate(async () => {
            const P = CanvasRenderingContext2D.prototype,
              { arc } = P,
              n = { dots: 0, ink: 0, under: 0 };
            P.arc = function (...a) {
              n.dots++;
              return arc.apply(this, a);
            };
            dispatchEvent(new Event("resize"));
            await new Promise((r) => setTimeout(r, 200));
            P.arc = arc;
            const c = document.querySelector<HTMLCanvasElement>("#land")!,
              k = c.width / innerWidth,
              seen = (x: number, y: number, w: number, h: number) =>
                c
                  .getContext("2d")!
                  .getImageData(x * k, y * k, w * k, h * k)
                  .data.filter((v, i) => i % 4 === 3 && v > 8).length;
            const w = [...document.querySelectorAll(".n .w")]
              .map((e) => {
                // (the letters: the box they stand in is often wider)
                const r = document.createRange();
                r.selectNodeContents(e);
                return r.getBoundingClientRect();
              })
              .sort((a, b) => b.height * b.width - a.height * a.width)[0];
            n.ink = seen(0, 0, innerWidth, innerHeight);
            n.under = seen(w.x + 4, w.y + 4, w.width - 8, w.height - 8);
            return n;
          });
      await p.waitForTimeout(1300);
      const dots = await drawn();
      expect([dots.dots > 100, dots.ink > 500, dots.under]).toEqual([true, true, 0]);
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent("what is drawn around the words goes by the letters, not by the box that was reckoned for them", async () => {
      const b = engine + "-close";
      write(b, "[top] A garden on the roof\n  [a] Herbs\n  [b] Who waters it?\n    [c] A neighbour, perhaps", me);
      writeOps(b, [{ op: "set", id: "b", pin: { x: 420, y: 300 } }] as any, me);
      const p = await open(b),
        off = await p.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>(".n:not(.dot) > .in")].map((e) => {
            const r = document.createRange(),
              box = e.getBoundingClientRect(),
              k = box.width / e.offsetWidth,
              s = getComputedStyle(e, "::before"),
              w = e.querySelector(".w")!,
              g = e.querySelector(":scope > .g")?.getBoundingClientRect();
            r.selectNodeContents(w.firstChild!.nodeType === 3 ? w.firstChild! : w);
            const t = [...r.getClientRects()],
              left = g?.width ? g.left : Math.min(...t.map((q) => q.left)),
              right = Math.max(...t.map((q) => q.right));
            // (how far what lies behind them reaches past the letters, left and right)
            return [left - (box.left + parseFloat(s.left) * k), box.right - parseFloat(s.right) * k - right].map((v) => Math.round(v / k));
          }),
        );
      expect(off.length).toBeGreaterThan(2);
      for (const [l, r] of off) {
        expect(l).toBeWithin(5, 14);
        expect(r).toBeWithin(5, 14);
      }
      // the line from the middle to what was moved begins and ends at the words
      const ends = await p.evaluate(() => {
        const l = document.querySelector<SVGPathElement>('#limbs path[data-to="b"]')!,
          m = l.getScreenCTM()!,
          at = (n: number) => l.getPointAtLength(n).matrixTransform(m),
          near = (q: DOMPoint, id: string) => {
            const w = document.querySelector(`.n[data-id="${id}"] .w`)!,
              r = document.createRange();
            r.selectNodeContents(w);
            const all = [...r.getClientRects()],
              g = document.querySelector(`.n[data-id="${id}"] .g`)?.getBoundingClientRect();
            if (g?.width) all.push(g);
            return Math.min(
              ...all.map((t) => Math.hypot(Math.max(t.left - q.x, q.x - t.right, 0), Math.max(t.top - q.y, q.y - t.bottom, 0))),
            );
          };
        return [near(at(0), "top"), near(at(l.getTotalLength()), "b")];
      });
      for (const e of ends) expect(e).toBeLessThan(14);
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent("there is one look: none to choose in the menu, and one that was chosen before does nothing", async () => {
      const b = engine + "-look";
      write(b, SEED, me);
      const p = await open(b),
        paper = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor),
        was = await paper();
      await p.evaluate(() => {
        localStorage.setItem("look", "field");
        localStorage.setItem("ground", "lines");
      });
      await p.reload();
      await p.waitForSelector(".n");
      expect(await paper()).toBe(was);
      await p.locator("#name").click();
      const all = await p.locator("#menu button, #menu [role=option]").allInnerTexts();
      expect(all.some((t) => /keys|marks/i.test(t))).toBe(true);
      // (the other boards are in it too, by name)
      expect(all.filter((t) => !t.includes(engine + "-") && /look|ground|\b(ink|field|lines|dots|paper)\b/i.test(t))).toEqual([]);
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent("what an agent puts to someone stands out until they answer, and then the answer waits for the agent", async () => {
      const b = engine + "-for";
      write(b, SEED + "\n  [q] Which one first? @robin", me);
      const p = await open(b);
      const y = p.locator("#yours");
      expect(await y.textContent()).toBe("1 for you");
      await y.click();
      expect(await p.locator("#panel textarea").getAttribute("placeholder")).toBe("Your answer");
      await p.locator("#panel textarea").fill("files");
      await p.keyboard.press("Enter");
      await y.waitFor({ state: "hidden", timeout: 3000 });
      expect(sparks(load(b).board, ["robin"]).map((s) => [s.t.id, s.said?.text])).toEqual([["q", "files"]]);
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent(
      "small thoughts are a row of dots; pointed at or tapped, their words open on a card, the map stays as it is, and one is taken off it by hand",
      async () => {
        const b = engine + "-row";
        write(
          b,
          "!! [top] The top\n  ! [mid] A middle thing\n    note [a] One small thought\n      note [b] And what grew from it\n    note [c] Three\n    note [d] Four\n  ! [z] Another",
          me,
        );
        const p = await open(b),
          at = (id: string) => p.locator(`[data-id="${id}"]`).boundingBox(),
          map = () => p.evaluate(() => JSON.stringify([...(window as any).board.atlas.spots])),
          dots = () => p.locator(".n.row.dot").count(),
          was = await map();
        await p.waitForTimeout(200);
        expect([await dots(), await p.locator("#fan").isHidden()]).toEqual([4, true]);
        // (pointed at: the words show, and go again)
        const d = (await at("b"))!;
        await p.mouse.move(d.x + d.width / 2, d.y + d.height / 2);
        await p.waitForSelector("#fan:not([hidden])");
        expect(await dots()).toBe(0);
        await p.waitForTimeout(300);
        const [A, B, C] = [(await at("a"))!, (await at("b"))!, (await at("c"))!];
        expect([B.x > A.x + 5, C.x < B.x - 5, A.y < B.y && B.y < C.y]).toEqual([true, true, true]);
        await p.mouse.move(5, 5);
        await p.waitForSelector("#fan", { state: "hidden" });
        // (tapped, the thing they belong to opens them, and each can be chosen)
        await p.click('[data-id="mid"] .w');
        await p.waitForSelector("#fan:not([hidden])");
        await p.click('[data-id="c"] .w');
        expect(await p.locator("#panel").innerText()).toContain("Three");
        expect([await dots(), await map()]).toEqual([0, was]);
        // (dragged off the card, it has a place of its own on the map, and its words)
        await p.waitForTimeout(600);
        const c = (await at("c"))!;
        await p.mouse.move(c.x + 20, c.y + c.height / 2);
        await p.mouse.down();
        // (a press alone changes nothing)
        await p.waitForTimeout(60);
        expect([await dots(), await p.locator("#fan").isHidden(), await map()]).toEqual([0, false, was]);
        await p.mouse.move(c.x - 200, c.y + c.height / 2 + 160, { steps: 6 });
        const held = (await at("c"))!;
        expect([
          Math.round(held.x - c.x),
          Math.round(held.y - c.y),
          Math.round(held.width - c.width),
          await dots(),
          await p.locator("#fan").isHidden(),
        ]).toEqual([-220, 160, 0, 3, true]);
        await p.mouse.up();
        for (let i = 0; i < 40 && !load(b).board.things.get("c")!.pin; i++) await p.waitForTimeout(50);
        await p.waitForFunction(() => !(window as any).board.atlas.spots.get("c").in);
        await p.waitForTimeout(500);
        const now = (await at("c"))!;
        expect(Math.abs(now.x + now.width / 2 - (held.x + held.width / 2))).toBeLessThan(6);
        expect(p.errors).toEqual([]);
        await p.close();
      },
      15000,
    );

    test.concurrent(
      "? shows the keys and the marks; looking back, Space plays, the arrows go one step, and a page that has left the map since is there as it was",
      async () => {
        const b = engine + "-keys";
        write(b, SEED + "\n[pg] A page\n  ```html 300x200\n  <p>as it was</p>\n  ```", me);
        write(b, "edit pg: A page, changed\ntry [pg2] Another\n```html 300x200\n<p>two</p>\n```", me);
        write(b, "fold pg into files\n[after] After", me);
        const p = await open(b),
          keys = p.locator("#keys");
        await p.waitForSelector('[data-id="after"]', { state: "attached" });
        await p.keyboard.press("?");
        expect(await keys.innerText()).toContain("Drop a spark");
        expect(await keys.innerText()).toContain("New since you last looked");
        await p.keyboard.press("Escape");
        expect(await keys.isHidden()).toBe(true);
        await p.keyboard.press("?");
        await p.mouse.click(5, 5);
        expect(await keys.isHidden()).toBe(true);
        // (in words someone writes it is a question mark)
        await p.keyboard.press("c");
        await p.keyboard.type("why?");
        expect([await keys.isHidden(), await p.locator("#spark textarea").inputValue()]).toEqual([true, "why?"]);
        await p.locator("#spark textarea").fill("");
        await p.keyboard.press("Escape");
        const got: number[] = [];
        p.on("response", (r) => new URL(r.url()).pathname.startsWith("/x/") && got.push(r.status()));
        await p.keyboard.press("r");
        const n = () => p.locator("#time input").evaluate((e: HTMLInputElement) => [+e.value, +e.max]);
        const [end, max] = await n();
        expect(end).toBe(max);
        await p.keyboard.press("ArrowLeft");
        expect((await n())[0]).toBe(end - 1);
        await p.waitForSelector('[data-id="pg"]', { state: "attached" });
        const page = async (v: string) => (await fetch(`${url}/x/${b}/pg?live&anyway&v=${v}`)).text();
        expect(await page("0")).toContain("as it was");
        const v = (await p.locator('[data-fig="pg"]').first().getAttribute("data-v"))!;
        expect(v).toMatch(/^\w+$/);
        expect(await page(v)).toContain("as it was");
        expect(got.filter((s) => s !== 200)).toEqual([]);
        // (playing, the button stays in its row)
        await p.keyboard.press("ArrowLeft");
        await p.keyboard.press("Space");
        const [btn, bar] = [(await p.locator("#play.on").boundingBox())!, (await p.locator("#time").boundingBox())!];
        expect(Math.abs(btn.y + btn.height / 2 - bar.y - bar.height / 2)).toBeLessThan(2);
        await p.waitForFunction(() => !document.querySelector("#play.on"));
        expect((await n())[0]).toBe(max);
        expect(p.errors).toEqual([]);
        await p.close();
      },
      15000,
    );

    test.concurrent(
      "each project has its own board: a dot at the name says that another one has something for them, and it stands first in the menu",
      async () => {
        const b = engine + "-here",
          there = engine + "-there";
        write(b, SEED, me);
        write(there, "[q] Which one? @robin\n  [a1] This one\n  [a2] That one", me);
        const p = await open(b, true);
        await p.waitForSelector("#name.else");
        expect(await p.locator("#name").getAttribute("title")).toContain(there);
        await p.locator("#name").tap();
        const row = p.locator("#menu button", { hasText: there });
        await row.waitFor();
        expect(await row.innerText()).toMatch(/1 for you/);
        const all = await p.locator("#menu button").allInnerTexts(),
          last = all.findLastIndex((x) => x.includes("for you"));
        expect(all.slice(0, last + 1).every((x) => x.includes("for you"))).toBe(true);
        await row.tap();
        await p.waitForURL("**/" + there);
        await p.waitForFunction(() => document.querySelector("#yours")?.textContent === "1 for you");
        expect(p.errors).toEqual([]);
        await p.close();
      },
      15000,
    );

    test.concurrent(
      "the panel is for reading and adding: what else can be done is behind three dots, on a phone too, and opening large shows only where there is something to open",
      async () => {
        const b = engine + "-panel";
        write(b, SEED + "\n[pg] A page\n  ```html 300x200\n  <p>hi</p>\n  ```", me);
        for (const phone of [false, true]) {
          const p = await open(b, phone),
            menu = p.locator("#panel footer"),
            big = p.locator('#panel .top [data-act="big"]'),
            go = (id: string) => p.evaluate((id) => (window as any).board.open(id), id);
          await go("files");
          expect([await menu.isHidden(), await big.isHidden()]).toEqual([true, true]);
          await p.locator("#panel .acts").click();
          const m = (await menu.boundingBox())!,
            v = p.viewportSize()!;
          expect([m.x >= 0, m.y >= 0, m.x + m.width <= v.width, m.y + m.height <= v.height]).toEqual([true, true, true, true]);
          expect((await menu.innerText()).replace(/\s+/g, " ")).toBe(
            "Raise stands out more Lower stands out less Link tie it to something else Page a map of its own Settle this is decided Drop this isn't it",
          );
          // (Escape takes away the menu first, then the panel; a tap elsewhere in the panel only the menu)
          await p.locator("#panel .acts").press("Escape");
          expect([await menu.isHidden(), await p.locator("#panel").isHidden()]).toEqual([true, false]);
          await p.locator("#panel .acts").click();
          await p.locator("#panel .about").click();
          expect([await menu.isHidden(), await p.locator("#panel").isHidden()]).toEqual([true, false]);
          await p.locator("#panel .acts").click();
          await go("pg");
          expect([await menu.isHidden(), await big.isHidden()]).toEqual([true, false]);
          await big.click();
          await p.waitForSelector("#big:not([hidden])");
          expect(p.errors).toEqual([]);
          await p.close();
        }
      },
      15000,
    );

    test.concurrent(
      "a map is tidied from the menu: it says that it goes on, then what came of it, and one tap puts it all back",
      async () => {
        const b = engine + "-tidy";
        write(
          b,
          "[look] Which look?\n  [paper] Paper\n    [calm] It is calm\n  [ink] Ink\n    [warm] It is warm\n  [field] Field\n[who] Who decides?\n[x] Else",
          me,
        );
        const p = await open(b),
          hint = p.locator("#hint");
        await p.keyboard.press("/");
        await p.locator("#menu button", { hasText: "Tidy this map" }).click();
        await p.waitForFunction(() => document.querySelector("#hint")?.textContent === "Claude is tidying the map…");
        await p.waitForFunction(() => /^8 things, now 3/.test(document.querySelector("#hint")?.textContent ?? ""));
        await p.waitForSelector('[data-id="ink"]', { state: "detached" });
        expect(await p.locator('[data-id="look"] small').innerText()).toBe("5");
        await hint.locator("button").click();
        await p.waitForSelector('[data-id="ink"]', { state: "attached" });
        expect(on(b).length).toBe(8);
        // (a branch has it too, once it is big enough; and one that comes to nothing is said)
        const c = b + "-fails";
        write(c, "[look] Which look?\n  [paper] Paper\n  [ink] Ink\n  [field] Field\n  [sand] Sand\n  [snow] Snow", me);
        const q = await open(c);
        await q.click('[data-id="look"] .w');
        await q.click("#panel .acts");
        await q.click('#panel [data-act="tidy"]');
        await q.waitForFunction(() => document.querySelector("#hint")?.textContent === "The map couldn't be tidied this time");
        expect([...p.errors, ...q.errors]).toEqual([]);
        await p.close();
        await q.close();
      },
      15000,
    );

    test.concurrent(
      "a drawing is a picture in the board's own colours, light and dark, and opens on the whole screen",
      async () => {
        const b = engine + "-drawing";
        write(
          b,
          `[root] Drawn\n  [d] A dot\n    \`\`\`svg 200x100\n    <svg viewBox="0 0 200 100"><rect width="200" height="100" fill="var(--accent)"/></svg>\n    \`\`\``,
          me,
        );
        const p = await open(b),
          // what is really painted there, in the middle of it
          seen = (at: string) =>
            p.evaluate(async (at) => {
              const i = document.querySelector<HTMLImageElement>(at)!;
              await i.decode();
              const c = document.createElement("canvas").getContext("2d")!,
                own = new Image();
              own.src = i.currentSrc;
              await own.decode();
              c.drawImage(own, 0, 0, 30, 15);
              return [...c.getImageData(15, 7, 1, 1).data].slice(0, 3);
            }, at),
          pic = p.locator('[data-id="d"] .draw img');
        expect(await seen('[data-id="d"] .draw img')).toEqual([37, 99, 217]);
        const r = (await pic.boundingBox())!;
        expect(Math.abs(r.width / r.height - 2)).toBeLessThan(0.05);
        await p.emulateMedia({ colorScheme: "dark" });
        await p.waitForTimeout(100);
        expect(await seen('[data-id="d"] .draw img')).toEqual([138, 176, 255]);
        await pic.click();
        await p.waitForTimeout(400);
        const big = (await p.locator("#shown img").boundingBox())!;
        expect(big.width).toBeGreaterThan(r.width * 2);
        expect(await seen("#shown img")).toEqual([138, 176, 255]);
        await p.keyboard.press("Escape");
        expect(p.errors ?? []).toEqual([]);
        await p.close();
      },
      15000,
    );

    test.concurrent(
      "a picture opens on the whole screen, goes in where it's tapped, and closes back to its place",
      async () => {
        const b = engine + "-viewer",
          png = join(home, `v-${engine}.png`),
          mk = await br.newPage({ viewport: { width: 1200, height: 600 } });
        await mk.setContent(`<body style="margin:0;background:linear-gradient(90deg,#fff,#456)">`);
        await mk.screenshot({ path: png });
        await mk.close();
        write(b, `[root] Pictures\n  show [one] The first | ${png}\n  show [two] The second | ${png}\n  [words] Only words`, me);
        const p = await open(b),
          // where the picture is, and whether it's open. (The map's own must not move)
          see = () =>
            p.evaluate(() => {
              const r = document.querySelector("#shown img")!.getBoundingClientRect(),
                el = document.querySelector<HTMLElement>("#shown")!;
              return { on: !el.hidden && !el.inert, x: r.x, y: r.y, w: r.width, h: r.height, words: el.querySelector("b")!.textContent };
            }),
          rest = () => p.waitForTimeout(360),
          W = p.viewportSize()!.width,
          H = p.viewportSize()!.height,
          pic = p.locator('[data-id="one"] .pic img');
        const at = (await pic.boundingBox())!;
        await pic.click();
        await rest();
        let v = await see();
        expect([v.on, v.words, v.w > at.width * 2, v.x >= 0, v.x + v.w <= W, v.y + v.h <= H]).toEqual([
          true,
          "The first",
          true,
          true,
          true,
          true,
        ]);
        const fit = v;
        // a tap goes in, and what was under the mouse stays under it; the edges never come inside the screen
        const [mx, my] = [v.x + v.w * 0.5, v.y + v.h * 0.5];
        await p.mouse.click(mx, my);
        await rest();
        v = await see();
        expect(v.w).toBeGreaterThan(fit.w * 2);
        expect(Math.abs((mx - v.x) / v.w - 0.5)).toBeLessThan(0.02);
        await p.mouse.move(W / 2, H / 2);
        await p.mouse.down();
        await p.mouse.move(W / 2 + 200, H / 2 + 30, { steps: 4 });
        const dragged = await see();
        expect(Math.round(dragged.x - v.x)).toBe(200);
        await p.mouse.move(W * 4, H / 2, { steps: 4 });
        expect((await see()).x).toBeCloseTo(0, 0);
        await p.mouse.up();
        // another tap comes back out, and the wheel with ctrl goes in as on the map
        await p.waitForTimeout(400);
        await p.mouse.click(W / 2, H / 2);
        await rest();
        expect((await see()).w).toBeCloseTo(fit.w, 0);
        await p.evaluate(
          ([x, y]) =>
            document
              .querySelector("#shown img")!
              .dispatchEvent(
                new WheelEvent("wheel", { deltaY: -40, ctrlKey: true, bubbles: true, cancelable: true, clientX: x, clientY: y }),
              ),
          [mx, my],
        );
        expect((await see()).w).toBeGreaterThan(fit.w * 1.3);
        await p.keyboard.press("0");
        await rest();
        // the next picture, and no further than the last
        await p.keyboard.press("ArrowRight");
        await rest();
        expect((await see()).words).toBe("The second");
        await p.keyboard.press("ArrowRight");
        await rest();
        expect([(await see()).words, await p.locator('#shown [data-by="1"]').isDisabled()]).toEqual(["The second", true]);
        // pulled down it closes; so do Escape, Back, and a tap beside it; the map is theirs again at once
        await p.mouse.move(W / 2, H / 2);
        await p.mouse.down();
        await p.mouse.move(W / 2, H / 2 + 160, { steps: 6 });
        await p.mouse.up();
        await p.waitForSelector("#shown", { state: "hidden" });
        expect(await p.evaluate(() => (window as any).board.sel?.() ?? document.querySelector(".n.sel")?.getAttribute("data-id"))).toBe(
          "two",
        );
        for (const shut of [() => p.keyboard.press("Escape"), () => p.goBack().then(() => {}), () => p.mouse.click(W / 2, H - 6)]) {
          await p.evaluate(() => (window as any).board.open("one"));
          await p.waitForTimeout(150);
          await p.keyboard.press(" ");
          await rest();
          expect((await see()).on).toBe(true);
          await shut();
          await p.waitForSelector("#shown", { state: "hidden" });
        }
        // dragged, a picture is moved and not opened; its words only choose it
        await p.locator('[data-id="one"] .w').click();
        expect((await see()).on).toBe(false);
        expect(p.url().endsWith(b)).toBe(true);
        expect(p.errors).toEqual([]);
        await p.close();
      },
      15_000,
    );

    test.concurrent(
      "a decided question's pictures and pages are drawn small, and still open large",
      async () => {
        const b = engine + "-past",
          png = join(home, "p.png");
        await Bun.write(
          png,
          Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
        );
        write(
          b,
          `ask! [q] Which?\n  [a] This one\n  show [pic] A picture | ${png}\n  try [pg] A page\n\`\`\`html 400x300\n<p>hello</p>\n\`\`\`\nsettle a: yes`,
          me,
        );
        const p = await open(b);
        expect(await p.locator('[data-id="pg"] .page').evaluate((e) => (e as HTMLElement).offsetHeight)).toBe(135);
        expect(await p.locator('[data-id="pic"] img').count()).toBe(1);
        // (in use it's as large as it was made to be, in its place; after that it steps back again)
        await p.locator('[data-id="pg"] .page').click();
        await p.waitForSelector('[data-id="pg"] .page.live iframe');
        await p.waitForTimeout(700);
        const size = () =>
          p.locator('[data-id="pg"] .page').evaluate((e) => [(e as HTMLElement).offsetWidth, (e as HTMLElement).offsetHeight]);
        expect([await size(), await p.locator("#big").isVisible()]).toEqual([[400, 300], false]);
        await p.click(".x0");
        await p.waitForTimeout(700);
        expect(await size()).toEqual([180, 135]);
        expect(p.errors).toEqual([]);
        await p.close();
      },
      15000,
    );

    test.concurrent(
      "a long table shows its start on the map, as large as reckoned, and all of it in the panel with the field in sight",
      async () => {
        const b = engine + "-long";
        write(
          b,
          "ask! [q] What gets long?\n  [tab] Every city\n```table\nCity | Rain\n" +
            Array.from({ length: 60 }, (_, i) => `City ${i} | ${i} mm`).join("\n") +
            "\n```\n  [code] The parser\n```\n" +
            Array.from({ length: 80 }, (_, i) => `line ${i}`).join("\n") +
            "\n```\n  [bars] Steps\n```bars\n" +
            Array.from({ length: 30 }, (_, i) => `step ${i}: ${i + 1} ms`).join("\n") +
            "\n```",
          me,
        );
        const p = await open(b);
        const off = await p.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>(".n")].map((e) =>
            Math.abs((e.firstElementChild as HTMLElement).offsetHeight - (window as any).board.atlas.spots.get(e.dataset.id).h),
          ),
        );
        expect(Math.max(...off)).toBeLessThan(9);
        expect(await p.locator('[data-id="tab"] tbody tr').count()).toBe(9);
        expect(await p.locator('[data-id="tab"] .left').innerText()).toBe("51 more rows");
        await p.evaluate(() => (window as any).board.select("tab")).catch(() => {});
        if (!(await p.locator("#panel tbody tr").count())) await p.locator('[data-id="tab"] .w').click();
        await p.waitForSelector("#panel tbody tr");
        expect(await p.locator("#panel tbody tr").count()).toBe(60);
        const f = (await p.locator("#panel textarea").boundingBox())!;
        expect(f.y + f.height).toBeLessThan(p.viewportSize()!.height);
        await p.close();
      },
    );
    test.concurrent("no limb runs behind a thing it doesn't belong to, and every one ends at its own", async () => {
      const b = engine + "-limbs";
      let t = "ask!! [root] What should it be?\n";
      for (let i = 0; i < 7; i++) {
        t += `  ${i % 3 ? "" : "! "}[b${i}] Branch ${i}, in a few words\n`;
        for (let j = 0; j < 2 + (i % 4); j++) {
          t += `    [b${i}c${j}] Thought ${j} of branch ${i}, said in one line that is somewhat long\n`;
          for (let k = 0; k < (i + j) % 4; k++)
            t += `      [b${i}c${j}d${k}] a reason, ${k}\n${k ? "" : `        [b${i}c${j}e] and what follows\n`}`;
        }
      }
      t +=
        "  [long] A long branch\n" +
        Array.from(
          { length: 34 },
          (_, i) => `    [long${i}] One of many things, number ${i}\n${i % 5 ? "" : `      [long${i}a] a reason for it\n`}`,
        ).join("");
      write(b, t, me);
      const p = await open(b),
        wrong = await p.evaluate(() => {
          const w = (window as any).board,
            spots = w.atlas.spots,
            out: string[] = [];
          document.querySelectorAll<SVGPathElement>("#limbs path").forEach((path) => {
            const t = w.board.things.get(path.dataset.to),
              from = spots.get(t.id).of ?? t.parent,
              n = path.getTotalLength(),
              end = path.getPointAtLength(n),
              s = spots.get(t.id);
            if (Math.abs(end.x - s.x) > s.w / 2 + 3 || Math.abs(end.y - s.y) > s.h / 2 + 3) out.push(`${t.id} ends elsewhere`);
            for (let k = 0; k <= 40; k++) {
              const q = path.getPointAtLength((n * k) / 40);
              for (const [id, r] of spots)
                if (id !== t.id && id !== from && r.in !== from && Math.abs(q.x - r.x) < r.w / 2 - 1 && Math.abs(q.y - r.y) < r.h / 2 - 1) {
                  out.push(`${t.id} runs behind ${id}`);
                  break;
                }
            }
          });
          return [...new Set(out)];
        });
      expect(wrong).toEqual([]);
      await p.close();
    });

    test("300 things: a drag stays smooth and a new line lands quickly", async () => {
      const b = engine + "-many",
        t1 = performance.now();
      let t = "";
      for (let q = 0; q < 20; q++) {
        t += `ask [q${q}] Question number ${q}, long enough to take a line or two?\n`;
        for (let i = 0; i < 4; i++)
          t += `  idea [q${q}i${i}] Idea ${i} for it, with some words\n    for A reason that holds, said in a line | the docs\n    against A reason that doesn't\n`;
        t += `  so Something concluded | [q${q}i0]\n  fact A fact\n`;
      }
      write(b, t, me);
      const t2 = performance.now(),
        p = await open(b),
        opened = performance.now() - t2;
      expect(load(b).board.things.size).toBe(300);
      expect(t1).toBeLessThan(t2);
      const round = () =>
          p.evaluate(async () => {
            const { cam, place } = (window as any).board,
              gaps: number[] = [];
            let last = performance.now();
            for (let i = 0; i < 90; i++) {
              cam.x += 6;
              cam.y -= 3;
              cam.z *= i % 2 ? 1.01 : 0.995;
              place();
              await new Promise(requestAnimationFrame);
              const n = performance.now();
              gaps.push(n - last);
              last = n;
            }
            gaps.sort((a, b) => a - b);
            return { mid: gaps[45], p95: gaps[85] };
          }),
        one = await round(),
        two = await round(),
        drag = one.p95 < two.p95 ? one : two; // (this Mac is shared: other work only ever makes it slower)
      const t0 = performance.now();
      write(b, "fact [late] A late one", me, { under: "q0" });
      await p.waitForSelector('[data-id="late"]', { state: "attached" });
      const land = performance.now() - t0;
      console.log(
        `${engine}: 300 things, a frame ${drag.mid.toFixed(1)} ms (95%: ${drag.p95.toFixed(1)}), a new line lands in ${land.toFixed(0)} ms, opens in ${opened.toFixed(0)} ms`,
      );
      expect(drag.p95).toBeLessThan(60);
      expect(land).toBeLessThan(1500);
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent("a branch gets a page of its own; its line opens it, and Back goes back", async () => {
      const b = engine + "-leaf";
      write(b, SEED + "\nlink file -- files: the same file", me);
      const p = await open(b),
        shown = () => p.evaluate(() => [...document.querySelectorAll<HTMLElement>(".n")].map((e) => e.dataset.id).sort()),
        title = () => p.textContent("#leaf span");
      expect([await title(), await p.isVisible("#back")]).toEqual(["Which store?", false]);
      await p.click('[data-id="sqlite"] .w');
      await p.click("#panel .acts");
      await p.click('#panel [data-act="page"]');
      // (they are taken there, and one line stays behind)
      await p.waitForFunction(() => document.querySelector("#leaf span")!.textContent === "SQLite");
      expect(await shown()).toEqual(["file", "sqlite"]);
      expect(p.url()).toEndWith("#sqlite");
      expect(await p.textContent('[data-id="file"] .away')).toBe("Which store?");
      await p.click("#back");
      expect(await shown()).toEqual(["files", "pick", "sqlite", "store"]);
      expect(await p.textContent(".n.leaf .many")).toBe("1");
      // a tap on the line opens it; Back in the browser goes back, and forward again
      await p.click('[data-id="sqlite"] .w');
      expect(await shown()).toEqual(["file", "sqlite"]);
      await p.goBack();
      expect(await title()).toBe("Which store?");
      await p.goForward();
      expect(await title()).toBe("SQLite");
      // opened anew they are where they were, and a tie goes to what it names
      await p.reload();
      await p.waitForSelector(".n");
      expect(await shown()).toEqual(["file", "sqlite"]);
      await p.click('[data-id="file"] .away');
      await p.waitForSelector('[data-id="files"].sel');
      expect(await title()).toBe("Which store?");
      // while they are on it, someone else gives it up: they are where its things are now
      await p.click('[data-id="sqlite"] .w');
      expect(await title()).toBe("SQLite");
      write(b, "unpage sqlite", me);
      await p.waitForFunction(() => document.querySelectorAll(".n").length === 5);
      expect(await title()).toBe("Which store?");
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent("the list of pages: begin one, put something on it, and see where something waits", async () => {
      const b = engine + "-leaves";
      write(b, SEED, me);
      const p = await open(b, engine === "webkit"),
        title = () => p.textContent("#leaf span"),
        row = (id: string) => p.textContent(`#leaves [data-leaf="${id}"] span + span`);
      await p.click("#leaf");
      await p.fill("#leaves input", "Kitchen plans");
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => document.querySelector("#leaf span")!.textContent === "Kitchen plans");
      expect(await p.isVisible("#leaves")).toBe(false);
      await p.click("#plus");
      await p.fill("#spark textarea", "A shelf by the window");
      await p.click("#spark .go");
      await p.waitForFunction(() => document.querySelectorAll(".n").length === 2);
      expect(load(b).board.things.get("kitchen-plans")).toMatchObject({ by: "robin", on: null });
      expect(sparks(load(b).board, ["robin"]).map((s) => s.t.on)).toEqual(["kitchen-plans"]);
      // what comes on another page moves nobody: a dot at the name, and the list says where
      write(b, "ask [where] Where does it go? @robin", me, { under: "files" });
      await p.waitForSelector("#leaf.else");
      expect(await title()).toBe("Kitchen plans");
      await p.click("#leaf");
      expect([await row(""), await row("kitchen-plans")]).toEqual(["1 for you", "1"]);
      await p.keyboard.press("Escape");
      await p.click("#yours");
      await p.waitForSelector('[data-id="where"].sel');
      expect(await title()).toBe("Which store?");
      // (and looking back works on the page they are on)
      await p.click("#panel .x0");
      await p.keyboard.press("r"); // (a narrow bar leaves the button out when it has both to tell)
      await p.evaluate(() => {
        const s = document.querySelector<HTMLInputElement>("#time input")!;
        s.value = "1";
        s.dispatchEvent(new Event("input"));
      });
      expect(await p.locator(".n").count()).toBe(5);
      await p.click("#now");
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent("code: a note lights up its line, right where its own line goes to; a tap on a line asks about that one", async () => {
      const b = engine + "-code",
        long = `const aVeryLongName = anotherVeryLongName(${"argument, ".repeat(14)}last)`;
      write(
        b,
        `try [code] A counter\n  \`\`\`js\n  function counter() {\n    ${long}\n    return () => ++n\n  }\n  \`\`\`\n  [made] 2: Made in here\n  [keeps] 3: Still uses n\n  [last] 4: Done`,
        me,
      );
      const p = await open(b),
        lit = () => p.evaluate(() => [...document.querySelectorAll<HTMLElement>("#things .ln.at")].map((x) => x.dataset.l));
      // (what the map has reckoned is where the browser has drawn it)
      const off = await p.evaluate(() => {
        const { atlas, board, cam } = (window as any).board,
          el = document.querySelector('[data-id="code"]')!,
          top = el.getBoundingClientRect().top;
        return ["made", "keeps", "last"].map((id) => {
          const r = el.querySelector(`[data-l="${board.things.get(id).lines[0]}"]`)!.getBoundingClientRect();
          return Math.abs(((r.top + r.bottom) / 2 - top) / cam.z - atlas.spots.get("code").h / 2 - atlas.spots.get(id).aim);
        });
      });
      expect(Math.max(...off)).toBeLessThan(1.5);
      expect(await lit()).toEqual([]);
      await p.click('[data-id="made"] .w');
      expect(await lit()).toEqual(["2"]);
      expect(await p.textContent("#panel .said1")).toContain("Line 2");
      await p.click('[data-id="code"] [data-l="3"]');
      expect(await lit()).toEqual(["3"]);
      expect(await p.locator('#limbs .hot[data-to="keeps"]').count()).toBe(1);
      expect(await p.getAttribute("#panel textarea", "placeholder")).toBe("About line 3");
      await p.fill("#panel textarea", "why kept?");
      await p.click("#panel .go");
      await p.waitForSelector("#panel .talk small");
      expect(load(b).board.things.get("code")!.talk).toMatchObject([{ by: "robin", text: "why kept?", lines: [3, 3] }]);
      // tapped again, what comes next is about all of it
      await p.click('[data-id="code"] [data-l="3"]');
      if ((await lit()).length) await p.click('[data-id="code"] [data-l="3"]');
      expect([await lit(), await p.getAttribute("#panel textarea", "placeholder")]).toEqual([[], "Add to this"]);
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent(
      "a guess: the answer shows once they have chosen, nothing moves, and it is there again after opening anew",
      async () => {
        const b = engine + "-guess";
        write(
          b,
          "[q] What does it give?\n  ```guess\n  = one // Each has its own\n  two\n  three // That is the other\n  ```\n  And then?",
          me,
        );
        const p = await open(b, engine === "webkit"),
          said = () => p.textContent('[data-id="q"] .guess p'),
          spots = () => p.evaluate(() => JSON.stringify([...(window as any).board.atlas.spots])),
          before = await spots();
        expect(await said()).toBe("What do you think?");
        expect(await p.content()).not.toContain("Each has its own");
        await p.click('[data-id="q"] [data-g="2"]');
        expect(await said()).toBe("That is the other. It's one. Each has its own. Again");
        expect(await p.locator('[data-id="q"] .yes').textContent()).toBe("one");
        expect(await p.locator('[data-id="q"] .no').textContent()).toBe("three");
        await p.click('[data-id="q"] [data-g="-1"]');
        expect(await said()).toBe("What do you think?");
        await p.click('[data-id="q"] [data-g="0"]');
        expect(await said()).toBe("Yes. Each has its own. Again");
        await p.waitForFunction(() => (window as any).board.board.things.get("q").guesses?.robin.length === 2);
        expect(load(b).board.things.get("q")!.guesses).toEqual({ robin: [2, 0] });
        expect(await spots()).toBe(before);
        await p.reload();
        await p.waitForSelector('[data-id="q"] .told');
        expect(await said()).toBe("Yes. Each has its own. Again");
        expect(p.errors).toEqual([]);
        await p.close();
      },
    );

    test.concurrent("@ finds a name while they type, Enter takes it, and one who isn't there is put on the list", async () => {
      const b = engine + "-names";
      write(
        b,
        "[people] People\n  ```names\n  Ada Lovelace // wrote the first program\n  Alan Turing | 圖靈\n  Ted Nelson\n  Robin Milner\n  ```\n[a] @alan-turing",
        me,
      );
      const p = await open(b),
        f = p.locator("#spark textarea"),
        shown = () => p.locator("#whos:not([hidden]) button b").allTextContents();
      expect(await p.textContent('[data-id="a"] .w')).toBe("Alan Turing");
      await p.keyboard.press("c");
      await f.waitFor();
      await p.keyboard.type("mail a@l and @l");
      expect(await shown()).toEqual(["Ada Lovelace"]);
      await p.keyboard.press("Enter");
      expect([await f.inputValue(), await shown()]).toEqual(["mail a@l and @Ada Lovelace ", []]);
      await p.keyboard.type("or @圖");
      await p.keyboard.press("Tab");
      // (whoever is written to with an @ is no name of a list: nobody else is taken for them, and Enter sends)
      await p.keyboard.type("? @robin");
      expect(await p.locator("#whos:not([hidden]) .at, #whos:not([hidden]) .add").count()).toBe(0);
      await p.keyboard.type(" and @Mary Jackson");
      expect(await shown()).toEqual(["Add “Mary Jackson”"]);
      await p.keyboard.press("ArrowDown");
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => (window as any).board.board.whos.has("mary-jackson"));
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => [...(window as any).board.board.things.values()].some((t: any) => t.by === "robin"));
      expect(on(b).find((t) => t.by === "robin")!.text).toBe("mail a@l and @ada-lovelace or @alan-turing ? @robin and @mary-jackson");
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent("ties inside a column go around the outside, and say what they are when one of their ends is chosen", async () => {
      const b = engine + "-arcs";
      write(
        b,
        `[m] The middle\n  [g] A group\n${[1, 2, 3, 4, 5].map((i) => `    [p${i}] Person number ${i}`).join("\n")}\nlink p1 -> p4: taught him\nlink p1 -> p5: wrote to her\nlink p2 -> p5: read it all`,
        me,
      );
      const p = await open(b),
        words = () => p.locator("#ties text").allTextContents(),
        // (whether a tie runs over the words of a thing it has nothing to do with)
        crossed = () =>
          p.evaluate(() => {
            const l = [...document.querySelectorAll<HTMLElement>("#things .n")].map((n) => ({
              id: n.dataset.id!,
              r: n.querySelector(".w")!.getBoundingClientRect(),
            }));
            return [...document.querySelectorAll<SVGPathElement>("#ties g > path:first-child")].map((d) => {
              const m = d.getScreenCTM()!,
                n = d.getTotalLength(),
                on = new Set<string>();
              for (let k = 0.05; k < 0.96; k += 0.01) {
                const q = d.getPointAtLength(n * k).matrixTransform(m);
                for (const { id, r } of l) if (q.x > r.left && q.x < r.right && q.y > r.top && q.y < r.bottom) on.add(id);
              }
              return [...on];
            });
          });
      expect(await crossed()).toEqual([[], [], []]);
      expect(await words()).toEqual([]);
      await p.click('[data-id="p1"] .w');
      await p.waitForFunction(() => document.querySelectorAll("#ties text").length === 2);
      expect((await words()).sort()).toEqual(["taught him", "wrote to her"]);
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent("the list opens whole: a name is found, put on and taken off, and what they look for stays", async () => {
      const b = engine + "-list";
      write(b, "[people] People\n  ```names\n  Ada Lovelace // wrote the first program\n  Alan Turing\n  ```", me);
      const p = await open(b, engine === "webkit"),
        rows = () => p.locator("#panel .roll p b, #panel .roll p a").allTextContents(),
        has = () => (load(b).board.things.get("people")!.body as any).of.map((x: any) => x.id);
      await p.click('[data-id="people"] .w');
      const f = p.locator("#panel .roll input");
      await f.fill("program");
      expect(await rows()).toEqual(["Ada Lovelace"]);
      await f.fill("Grace Hopper // made a compiler");
      expect(await rows()).toEqual([]);
      await f.press("Enter");
      await p.waitForFunction(() => document.querySelectorAll("#panel .roll p").length === 3);
      expect(has()).toEqual(["ada-lovelace", "alan-turing", "grace-hopper"]);
      await f.fill("ala");
      write(b, "edit people:\n  ```names\n  + Alan Kay\n  ```", me);
      await p.waitForFunction(() => document.querySelectorAll("#panel .roll p").length === 2);
      expect(await rows()).toEqual(["Alan Turing", "Alan Kay"]);
      await p.locator('#panel .roll [data-off="alan-turing"]').click();
      await p.waitForFunction(() => document.querySelectorAll("#panel .roll p").length === 1);
      expect(has()).toEqual(["ada-lovelace", "grace-hopper", "alan-kay"]);
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent("the menu stays as it is under a finger, and keeps what was chosen, when the other boards come in", async () => {
      const b = engine + "-menu",
        others = [engine + "-menu-one", engine + "-menu-two"];
      for (const x of [b, others[0]]) write(x, "[a] A thing", me);
      const p = await open(b),
        go = p.locator("#menu button", { hasText: others[0] });
      // (the boards it hears of are this check's own: the checks beside it write to theirs all the time)
      const heard = [b, others[0]].map((name) => ({ name, at: 1, yours: 0 }));
      await p.route("**/api/boards", (r) => r.fulfill({ json: heard }));
      const hear = async () => {
        const came = p.waitForResponse("**/api/boards");
        await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        await came;
        await p.waitForTimeout(300);
      };
      await p.keyboard.press("/");
      await p.fill("#menu input", "menu");
      await hear();
      // (the same boards again: nothing is drawn anew)
      await go.evaluate((x) => ((window as any).was = x));
      const same = () => go.evaluate((x) => x === (window as any).was);
      await hear();
      expect(await same()).toBe(true);
      // another board comes in while they press
      const r = (await go.boundingBox())!;
      await p.mouse.move(r.x + 20, r.y + r.height / 2);
      await p.mouse.down();
      heard.push({ name: others[1], at: 2, yours: 0 });
      await hear();
      expect(await same()).toBe(true);
      await p.mouse.up();
      await p.waitForURL(`**/${others[0]}`);
      await p.close();
    });

    test.concurrent("drawn by hand: the pad makes room, the ink stays where it is, and it goes along with the words", async () => {
      const b = engine + "-pad";
      write(b, SEED, me);
      const p = await open(b),
        hand = async (...l: number[][]) => {
          await p.mouse.move(l[0][0], l[0][1]);
          await p.mouse.down();
          for (const [x, y] of l.slice(1)) await p.mouse.move(x, y, { steps: 5 });
          await p.mouse.up();
        },
        lines = async () => ((await p.getAttribute(".pad path", "d")) ?? "").split("M").length - 1,
        ink = async () => (await p.locator(".pad path").boundingBox())!;
      await p.click("#plus");
      await p.click("#spark .pen");
      const q = (await p.locator(".pad").boundingBox())!;
      expect(await p.isDisabled("#spark .wipe")).toBe(true);
      const [x, y] = [q.x + 60, q.y + 60];
      await hand([x, y], [x + 120, y], [x + 120, y + 80], [x, y + 80], [x, y]);
      const at = await ink();
      // past the edge at the left and at the top: the pad grows, and nothing slides under the hand
      await hand([x, y + 40], [q.x - 90, y + 40]);
      await hand([x + 60, y], [x + 60, q.y - 70]);
      const big = (await p.locator(".pad").boundingBox())!,
        now = await ink();
      expect([big.x < q.x - 90, big.y < q.y - 70, big.width > q.width + 90, big.height > q.height + 70]).toEqual([true, true, true, true]);
      expect(Math.abs(now.x + now.width - at.x - at.width)).toBeLessThan(1.5);
      expect(Math.abs(now.y + now.height - at.y - at.height)).toBeLessThan(1.5);
      // never out of the window, however far the hand goes
      await hand([x + 120, y + 40], [1500, y + 40]);
      const far = (await p.locator("#spark").boundingBox())!;
      expect(far.x + far.width).toBeLessThanOrEqual(1440);
      // the last line comes off, by its button and by the keys; wiped clean is taken back too
      await p.click("#spark .back");
      expect(await lines()).toBe(3);
      await p.click("#spark .wipe");
      expect(await lines()).toBe(0);
      await p.locator(".pad").focus();
      await p.keyboard.press("ControlOrMeta+z");
      expect(await lines()).toBe(3);
      // the words fold it up; a tap goes on with it; closed and opened again it is still there
      await p.click("#spark textarea");
      expect(await p.isHidden(".pad")).toBe(true);
      await p.click("#spark .along canvas");
      expect(await lines()).toBe(3);
      await p.keyboard.press("Escape");
      expect(await p.isHidden("#spark")).toBe(true);
      await p.keyboard.press("c");
      await p.waitForSelector("#spark .along canvas.ink");
      await p.fill("#spark textarea", "The order screen");
      await p.keyboard.press("Enter");
      await p.waitForFunction(() => (document.querySelector(".pic.ink img") as HTMLImageElement)?.naturalWidth > 0);
      const t = on(b).find((t) => t.text === "The order screen")!;
      expect(t.body).toMatchObject({ t: "image", ink: true });
      // as wide as the ink and a little more, not as the pad
      const y0 = t.body as { w: number; h: number; at: number };
      expect(Math.abs(y0.at - (now.width + 28))).toBeLessThan(8);
      expect(await p.isHidden("#spark")).toBe(true);
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent("a drawing without words goes by itself, and what is empty isn't sent; in the dark its ink is light", async () => {
      const b = engine + "-pad-dark";
      write(b, SEED, me);
      const p = await open(b, true),
        n = on(b).length;
      await p.tap("#plus");
      await p.tap("#spark .pen");
      const q = (await p.locator(".pad").boundingBox())!;
      expect([q.x > 12, q.x + q.width < 378, q.width > 330]).toEqual([true, true, true]);
      await p.tap("#spark .go");
      expect([on(b).length, await p.isHidden(".pad")]).toEqual([n, false]);
      await p.mouse.move(q.x + 40, q.y + 40);
      await p.mouse.down();
      await p.mouse.move(q.x + 200, q.y + 150, { steps: 6 });
      await p.mouse.up();
      await p.tap("#spark .go");
      await p.waitForFunction(() => (document.querySelector(".pic.ink img") as HTMLImageElement)?.naturalWidth > 0);
      expect(on(b).find((t) => t.body?.t === "image")!.text).toBe("A sketch");
      expect(await p.evaluate(() => getComputedStyle(document.querySelector(".pic.ink img")!).filter)).toContain("invert");
      await p.emulateMedia({ colorScheme: "light" });
      await p.waitForFunction(() => getComputedStyle(document.querySelector(".pic.ink img")!).filter === "none");
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test.concurrent("the server goes away and comes back: their words stay, and the page catches up", async () => {
      const b = engine + "-gone";
      write(b, SEED, me);
      const s = serve({ port: 0 }),
        port = s.port!,
        p = await br.newPage();
      await p.goto(`http://127.0.0.1:${port}/${b}`);
      await p.click('[data-id="files"] .w');
      await p.fill("#panel textarea", "still here?");
      s.stop(true);
      await p.click("#panel .go");
      await p.waitForSelector("#panel .err");
      expect(await p.inputValue("#panel textarea")).toBe("still here?");
      write(b, "fact [while] while it was away", me, { under: "store" });
      const s2 = serve({ port });
      await p.waitForSelector('[data-id="while"]', { timeout: 15000, state: "attached" });
      await p.click("#panel .go");
      await p.waitForSelector(".n.waiting");
      s2.stop(true);
      await p.close();
    });
  });
