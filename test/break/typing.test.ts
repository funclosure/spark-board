import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { Browser } from "playwright-core";
import { bring, engines, me, openIn } from "./help.ts";
import { serve } from "../../src/server.ts";
import { load, undo, write } from "../../src/store.ts";

let server: ReturnType<typeof serve>,
  url = "";
beforeAll(() => {
  server = serve({ port: 0 });
  url = `http://127.0.0.1:${server.port}`;
});
afterAll(() => server.stop(true));
const SEED = "!! [store] Which store?\n  ! [sqlite] SQLite\n  ! [files] Plain files",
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

    test("what is typed in the spark box while the last one is still being sent is kept", async () => {
      const b = engine + "-slow";
      write(b, SEED, me);
      const p = await openIn(br, `${url}/${b}`);
      await p.route("**/spark", async (r) => {
        await new Promise((k) => setTimeout(k, 700));
        await r.continue();
      });
      await p.click("#plus");
      await p.keyboard.type("first thought");
      await p.keyboard.press("Enter");
      await p.keyboard.type(" and a second one");
      await p.waitForTimeout(1200);
      const kept =
        (await p.inputValue("#spark textarea")) +
        on(b)
          .map((t) => t.text)
          .join("\n");
      await p.close();
      expect(kept).toContain("first thought");
      expect(kept).toContain("and a second one");
    });

    test("what someone adds to a thing while the last words are still being sent is there when they come back to it", async () => {
      const b = engine + "-slow2";
      write(b, SEED, me);
      const p = await openIn(br, `${url}/${b}`);
      await p.route("**/spark", async (r) => {
        await new Promise((k) => setTimeout(k, 600));
        await r.continue();
      });
      await bring(p, "files", 400, 400);
      await p.click('[data-id="files"] .w');
      await p.click("#panel textarea");
      await p.keyboard.type("first");
      await p.keyboard.press("Enter");
      await p.keyboard.type(" second");
      await p.waitForTimeout(1000);
      await bring(p, "sqlite", 400, 400);
      await p.click('[data-id="sqlite"] .w');
      await bring(p, "files", 400, 400);
      await p.click('[data-id="files"] .w');
      const v = await p.inputValue("#panel textarea");
      await p.close();
      expect(v).toContain("second");
    });

    test("a half-written answer survives a reload (iOS drops a Home Screen page from memory at will)", async () => {
      const b = engine + "-reload";
      write(b, SEED, me);
      const p = await openIn(br, `${url}/${b}`);
      await bring(p, "files");
      await p.click('[data-id="files"] .w');
      await p.click("#panel textarea");
      await p.keyboard.type("half an answer");
      await p.reload();
      await p.waitForSelector(".n");
      await bring(p, "files");
      await p.click('[data-id="files"] .w');
      const v = await p.inputValue("#panel textarea");
      await p.close();
      expect(v).toBe("half an answer");
    });

    test("an agent takes back the thing someone is writing on: their words are still somewhere on the page", async () => {
      const b = engine + "-gone";
      write(b, SEED, me);
      write(b, "[idea] A new idea", me, { under: "store" });
      const p = await openIn(br, `${url}/${b}`);
      await bring(p, "idea");
      await p.click('[data-id="idea"] .w');
      await p.click("#panel textarea");
      await p.keyboard.type("half a sentence that matt");
      undo(b, me);
      await p.waitForFunction(() => !document.querySelector('[data-id="idea"]'));
      await p.waitForTimeout(200);
      await p.keyboard.type("ers");
      const seen = await p.evaluate(() =>
        [...document.querySelectorAll("textarea")]
          .filter((t) => t.checkVisibility())
          .map((t) => t.value)
          .join("|"),
      );
      await p.close();
      expect(seen).toContain("half a sentence that matt");
    });

    test("words someone has selected stay selected when an agent writes, so typing replaces them", async () => {
      const b = engine + "-select";
      write(b, SEED, me);
      const p = await openIn(br, `${url}/${b}`);
      await bring(p, "files");
      await p.click('[data-id="files"] .w');
      await p.fill("#panel textarea", "hello world");
      await p.locator("#panel textarea").evaluate((a: HTMLTextAreaElement) => {
        a.focus();
        a.setSelectionRange(6, 11);
      });
      write(b, "[later] meanwhile", me, { under: "store" });
      await p.waitForSelector('[data-id="later"]', { state: "attached" });
      await p.waitForTimeout(100);
      await p.keyboard.type("there");
      const v = await p.inputValue("#panel textarea");
      await p.close();
      expect(v).toBe("hello there");
    });

    test("every kind of letter arrives as it was typed, and shows", async () => {
      const b = engine + "-letters";
      write(b, SEED, me);
      const p = await openIn(br, `${url}/${b}`);
      for (const t of [
        "👨‍👩‍👧‍👦🇹🇼 family 🏳️‍🌈",
        "「全形」，。！？；：（）",
        "x".repeat(400),
        "שלום, עולם! abc",
        "字".repeat(5000),
        "**a** `b` <img src=x onerror=alert(1)> [store] https://example.com/?a=1&b=2",
        "line one\nline two\n\n  indented",
        "[store] is right",
        "# not a comment",
        "| pipe // slash",
      ]) {
        await p.click("#plus");
        await p.fill("#spark textarea", t);
        await p.click("#spark .go");
        await p.waitForSelector("#spark", { state: "hidden" });
        expect(on(b).at(-1)!.text).toBe(t);
      }
      await p.waitForTimeout(300);
      expect(p.errors).toEqual([]);
      await p.close();
    });

    test("a thought too long to keep is told as that", async () => {
      const b = engine + "-toolong";
      write(b, SEED, me);
      const p = await openIn(br, `${url}/${b}`);
      await p.click("#plus");
      await p.fill("#spark textarea", "word ".repeat(1700));
      await p.click("#spark .go");
      await p.waitForTimeout(400);
      const said = await p.locator("#spark footer span").innerText();
      await p.close();
      expect(said).toContain("long");
    });

    test("right-to-left words read from the right", async () => {
      const b = engine + "-rtl";
      write(b, "!! [he] שלום, עולם!", me);
      const p = await openIn(br, `${url}/${b}`),
        rtl = await p.locator('[data-id="he"] .w').evaluate((e) => e.matches(":dir(rtl)"));
      await p.close();
      expect(rtl).toBe(true);
    });

    if (engine === "chromium")
      test("a real composition (through the browser's own input method) survives an agent's writes, and Enter in it adds nothing", async () => {
        const b = engine + "-ime";
        write(b, SEED, me);
        const p = await openIn(br, `${url}/${b}`),
          cdp = await p.context().newCDPSession(p);
        await bring(p, "files");
        await p.click('[data-id="files"] .w');
        await p.click("#panel textarea");
        await p.keyboard.type("A");
        for (const s of ["ㄋ", "ㄋㄧ", "你", "你ㄏ", "你ㄏㄠ", "你好"]) {
          await cdp.send("Input.imeSetComposition", { text: s, selectionStart: s.length, selectionEnd: s.length });
          if (s === "你ㄏ") {
            write(b, "[mid] meanwhile", me, { under: "store" });
            await p.waitForSelector('[data-id="mid"]', { state: "attached" });
          }
          await p.waitForTimeout(20);
        }
        await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", windowsVirtualKeyCode: 229, key: "Enter", code: "Enter" });
        await cdp.send("Input.insertText", { text: "你好" });
        await p.waitForTimeout(80);
        expect(await p.inputValue("#panel textarea")).toBe("A你好");
        expect(on(b).length).toBe(4);
        await p.keyboard.press("Enter");
        await p.waitForSelector(".n.waiting", { state: "attached" });
        expect(
          load(b)
            .board.things.get("files")!
            .talk.map((s) => s.text),
        ).toEqual(["A你好"]);
        await p.close();
      });

    test("Safari's order: the Enter that ends a composition comes after compositionend, as key 229", async () => {
      const b = engine + "-order";
      write(b, SEED, me);
      const p = await openIn(br, `${url}/${b}`);
      await p.click("#plus");
      const play = (sel: string) =>
        p.locator(sel).evaluate((el: HTMLTextAreaElement) => {
          el.focus();
          el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
          el.value = "嗨";
          el.dispatchEvent(new CompositionEvent("compositionupdate", { bubbles: true, data: "嗨" }));
          el.dispatchEvent(new InputEvent("input", { bubbles: true, data: "嗨" }));
          el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "嗨" }));
          const k = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
          Object.defineProperty(k, "keyCode", { value: 229 });
          el.dispatchEvent(k);
        });
      await play("#spark textarea");
      await p.waitForTimeout(200);
      expect(on(b).length).toBe(3);
      expect(await p.inputValue("#spark textarea")).toBe("嗨");
      await p.click("#spark .no");
      await bring(p, "files");
      await p.click('[data-id="files"] .w');
      await play("#panel textarea");
      await p.waitForTimeout(200);
      expect(on(b).length).toBe(3);
      await p.close();
    });

    test("two people write on the same thing at once: both are kept", async () => {
      const b = engine + "-two";
      write(b, SEED, me);
      const p = await openIn(br, `${url}/${b}`),
        q = await openIn(br, `${url}/${b}`);
      for (const x of [p, q]) {
        await bring(x, "files");
        await x.click('[data-id="files"] .w');
        await x.click("#panel textarea");
      }
      const agent = (async () => {
        for (let i = 0; i < 10; i++) {
          write(b, `note words ${i}`, me, { under: "sqlite" });
          await Bun.sleep(60);
        }
      })();
      const A = "the quick brown fox",
        B = "jumps over a lazy dog";
      await Promise.all([p.keyboard.type(A, { delay: 25 }), q.keyboard.type(B, { delay: 25 }), agent]);
      await p.keyboard.press("Enter");
      await q.keyboard.press("Enter");
      await p.waitForTimeout(500);
      const t = load(b)
        .board.things.get("files")!
        .talk.map((x) => x.text);
      expect(t).toContain(A);
      expect(t).toContain(B);
      expect(load(b).board.lost).toEqual([]);
      await p.close();
      await q.close();
    });
  });
