import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { connect, createServer, type AddressInfo, type Socket } from "node:net";
import type { Browser, Page } from "playwright-core";
import { bring, engines, me, openIn, within } from "./help.ts";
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
const spots = (p: Page) =>
    p.evaluate(() =>
      Object.fromEntries([...(window as any).board.atlas.spots].map(([i, s]: any) => [i, [Math.round(s.x), Math.round(s.y)]])),
    ),
  cam = (p: Page) => p.evaluate(() => ({ ...(window as any).board.cam }));
const mid = async (p: Page, id: string) => {
  const b = (await p.locator(`[data-id="${id}"] .w`).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const until = async (f: () => boolean, ms = 3000) => {
  const t = Date.now();
  while (!f() && Date.now() - t < ms) await Bun.sleep(30);
  return f();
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

    test("a figure without rows doesn't take the whole board down", async () => {
      const b = engine + "-rows";
      write(b, SEED + "\nshow [t] A table to fill in\n  ```table\n  ---|---\n  ```", me);
      const p = await br.newPage(),
        errors: string[] = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(`${url}/${b}`);
      await p.waitForTimeout(1200);
      const n = await p.locator(".n").count();
      await p.close();
      expect(errors).toEqual([]);
      expect(n).toBe(4);
    });

    test("someone drags a thing while an agent writes: afterwards their map is still everyone's map", async () => {
      const b = engine + "-drag";
      write(b, SEED + "\n  ! [third] A third way\n  ! [fourth] A fourth way", me);
      const p = await openIn(br, `${url}/${b}`);
      await bring(p, "files", 600, 420);
      const a = await mid(p, "files");
      await p.mouse.move(a.x, a.y);
      await p.mouse.down();
      await p.mouse.move(a.x + 120, a.y + 60, { steps: 6 });
      write(b, "[w1] one more thing here\n[w2] and another beside it", me, { under: "files" });
      await p.waitForSelector('[data-id="w2"]', { state: "attached" });
      await p.waitForTimeout(200);
      await p.mouse.move(a.x - 160, a.y - 100, { steps: 6 });
      await p.mouse.up();
      expect(await until(() => !!load(b).board.things.get("files")!.pin)).toBe(true);
      await p.waitForTimeout(500);
      const own = await spots(p),
        q = await openIn(br, `${url}/${b}`),
        theirs = await spots(q);
      await p.close();
      await q.close();
      expect(own).toEqual(theirs);
    });

    test("an agent undoes something while someone drags: the thing lands where they let go", async () => {
      const b = engine + "-dragundo";
      write(b, SEED, me);
      write(b, "[extra] Something else", me);
      const p = await openIn(br, `${url}/${b}`);
      await bring(p, "files", 600, 420);
      const a = await mid(p, "files"),
        was = (await spots(p)).files,
        z = (await cam(p)).z;
      await p.mouse.move(a.x, a.y);
      await p.mouse.down();
      await p.mouse.move(a.x + 60, a.y + 60, { steps: 6 });
      undo(b, me);
      await p.waitForFunction(() => !document.querySelector('[data-id="extra"]'));
      await p.mouse.move(a.x + 200, a.y + 150, { steps: 6 });
      await p.mouse.up();
      await p.waitForTimeout(600);
      const pin = load(b).board.things.get("files")!.pin;
      await p.close();
      expect(pin && Math.hypot(pin.x - was[0] - 200 / z, pin.y - was[1] - 150 / z) < 8).toBe(true);
    });

    test("letting go over a running page lets go: the board doesn't stick to the pointer", async () => {
      const b = engine + "-stick";
      write(b, SEED + "\n[pg] A page\n  ```html 300x200\n  <p>hi</p>\n  ```", me);
      const p = await openIn(br, `${url}/${b}`);
      await bring(p, "pg", 600, 400);
      await p.click('[data-fig="pg"]');
      await p.waitForTimeout(300);
      const f = (await p.locator('[data-fig="pg"]').boundingBox())!;
      await p.mouse.move(f.x + 100, f.y + f.height + 2);
      await p.mouse.down();
      await p.mouse.move(f.x + 100, f.y + f.height - 1);
      await p.mouse.move(f.x + 100, f.y + f.height - 60);
      await p.mouse.up();
      const c0 = await cam(p);
      await p.mouse.move(f.x + 100, f.y + f.height + 60, { steps: 4 });
      await p.mouse.move(f.x + 300, f.y + f.height + 120, { steps: 6 });
      const c1 = await cam(p);
      await p.close();
      expect([c1.x, c1.y]).toEqual([c0.x, c0.y]);
    });

    test("a proxy answers 502 while the server restarts (as `tailscale serve` does): the page comes back by itself", async () => {
      const b = engine + "-502";
      write(b, SEED, me);
      const s = serve({ port: 0 }),
        port = s.port!,
        p = await openIn(br, `http://127.0.0.1:${port}/${b}`);
      s.stop(true);
      let asked = 0;
      const px = Bun.serve({
        hostname: "127.0.0.1",
        port,
        fetch() {
          asked++;
          return new Response("bad gateway", { status: 502 });
        },
      });
      for (let i = 0; i < 100 && !asked; i++) await p.waitForTimeout(100);
      await p.waitForTimeout(300);
      px.stop(true);
      const s2 = serve({ port });
      write(b, "[back] while it was away", me);
      const came = await p.waitForSelector('[data-id="back"]', { state: "attached", timeout: 9000 }).then(
        () => true,
        () => false,
      );
      s2.stop(true);
      await p.close();
      expect(asked).toBeGreaterThan(0);
      expect(came).toBe(true);
    });

    test("a board that isn't there yet says so, and comes alive when it is made", async () => {
      const b = engine + "-later",
        p = await br.newPage();
      await p.goto(`${url}/${b}`);
      await p.waitForTimeout(500);
      const said = (await p.locator("#none").isVisible()) ? await p.locator("#none").innerText() : "";
      write(b, SEED, me);
      const came = await p.waitForSelector(".n", { state: "attached", timeout: 6000 }).then(
        () => true,
        () => false,
      );
      await p.close();
      expect(said).not.toBe("");
      expect(came).toBe(true);
    });

    test("the seventh board in a seventh tab still opens, and a spark there is sent", async () => {
      const ctx = await br.newContext(),
        b = engine + "-tab";
      for (let i = 0; i < 7; i++) write(b + i, SEED, me);
      const tabs: Page[] = [];
      for (let i = 0; i < 6; i++) {
        const p = await ctx.newPage();
        await p.goto(`${url}/${b}${i}`);
        await p.waitForSelector(".n", { state: "attached" });
        tabs.push(p);
      }
      const p = tabs[0];
      await p.bringToFront();
      await p.click("#plus");
      await p.fill("#spark textarea", "from the first tab");
      await p.click("#spark .go");
      const sent = await until(() => on(b + 0).length === 4, 5000);
      const q = await ctx.newPage(),
        opened = await within(
          q
            .goto(`${url}/${b}6`, { timeout: 5000 })
            .then(() => q.waitForSelector(".n", { state: "attached", timeout: 3000 }))
            .then(() => "opened" as const),
          8000,
        );
      await ctx.close();
      expect([sent, opened]).toEqual([true, "opened"]);
    }, 40000);

    test("Back, after opening a page large, closes the page and not the board", async () => {
      const b = engine + "-back";
      write(b, SEED + "\n[pg] A page\n  ```html 300x200\n  <p>hi</p>\n  ```", me);
      const p = await openIn(br, `${url}/${b}`);
      await p.goto(`${url}/${b}?x`);
      await p.waitForSelector(".n", { state: "attached" });
      await bring(p, "pg", 600, 400);
      await p.click('[data-fig="pg"]');
      await p.click('[data-act="big"]');
      await p.waitForSelector("#big:not([hidden])");
      await p.goBack().catch(() => {});
      await p.waitForTimeout(400);
      const at = p.url(),
        big = await p.locator("#big").isVisible();
      await p.close();
      expect([at, big]).toEqual([`${url}/${b}?x`, false]);
    });

    for (const w of [1440, 390])
      test(`the panel shows all of its buttons, ${w} wide`, async () => {
        const b = engine + "-foot" + w;
        write(b, "!! [plain] A thought\n[pg] A page to try\n  ```html 300x200\n  <p>hi</p>\n  ```", me);
        const p = await openIn(br, `${url}/${b}`, { width: w, height: 800 }),
          out: Record<string, (string | null)[]> = {};
        for (const id of ["plain", "pg"]) {
          await bring(p, id, w / 2 - 20, 120, 0.8);
          await p.locator(`[data-id="${id}"] .w`).dispatchEvent("click");
          await p.waitForTimeout(150);
          out[id] = await p
            .locator("#panel footer button")
            .evaluateAll((l) =>
              l
                .filter((x) => x.getBoundingClientRect().right > document.querySelector("#panel")!.getBoundingClientRect().right)
                .map((x) => x.textContent),
            );
        }
        await p.close();
        expect(out).toEqual({ plain: [], pg: [] });
      });

    test("a button in the panel works though an agent writes while it is pressed", async () => {
      const b = engine + "-press";
      write(b, SEED, me);
      const p = await openIn(br, `${url}/${b}`);
      await bring(p, "files");
      await p.click('[data-id="files"] .w');
      await p.waitForTimeout(200);
      await p.click("#panel .acts");
      const g = (await p.locator('#panel [data-do="settled"]').boundingBox())!;
      await p.mouse.move(g.x + 10, g.y + 10);
      await p.mouse.down();
      write(b, "[later] meanwhile", me, { under: "store" });
      await p.waitForSelector('[data-id="later"]', { state: "attached" });
      await p.mouse.up();
      const done = await until(() => load(b).board.things.get("files")!.state === "settled", 1500);
      await p.close();
      expect(done).toBe(true);
    });

    test("a page someone is using keeps running when its thing is raised", async () => {
      const b = engine + "-using";
      write(b, SEED + "\n[pg] A page\n  ```html 300x200\n  <input id=i>\n  ```", me);
      const p = await openIn(br, `${url}/${b}`);
      await bring(p, "pg", 500, 400);
      await p.click('[data-fig="pg"]');
      const i = p.frameLocator('[data-fig="pg"] iframe').locator("#i");
      await i.fill("what I tried");
      write(b, "raise pg", me);
      await until(() => load(b).board.things.get("pg")!.lift === 1);
      await p.waitForTimeout(500);
      const v = await i.inputValue({ timeout: 1000 }).catch(() => "gone");
      await p.close();
      expect(v).toBe("what I tried");
    });

    test("a connection that goes silent (the phone changes networks) is noticed, and the page catches up", async () => {
      const b = engine + "-silent";
      write(b, SEED, me);
      let frozen = false;
      const old = new Set<Socket>(),
        px = createServer((c) => {
          const up = connect(server.port!, "127.0.0.1");
          if (!frozen) for (const x of [c, up]) old.add(x);
          c.on("data", (d) => {
            if (!(frozen && old.has(c)))
              up.write(
                d.toString("latin1").replaceAll(`127.0.0.1:${(px.address() as AddressInfo).port}`, `127.0.0.1:${server.port}`),
                "latin1",
              );
          });
          up.on("data", (d) => {
            if (!(frozen && old.has(up))) c.write(d);
          });
          for (const [x, y] of [
            [c, up],
            [up, c],
          ]) {
            x.on("error", () => {});
            x.on("close", () => {
              if (!(frozen && old.has(x))) y.destroy();
            });
          }
        });
      await new Promise<void>((r) => px.listen(0, "127.0.0.1", () => r()));
      const p = await openIn(br, `http://127.0.0.1:${(px.address() as AddressInfo).port}/${b}`);
      await p.waitForTimeout(300);
      frozen = true;
      write(b, "[missed] written meanwhile", me);
      const came = await p.waitForSelector('[data-id="missed"]', { state: "attached", timeout: 45_000 }).then(
        () => true,
        () => false,
      );
      await p.close();
      for (const x of old) x.destroy();
      px.close();
      expect(came).toBe(true);
    }, 60000);

    test("one page of an absurd height doesn't shrink everything else out of sight", async () => {
      const b = engine + "-tall";
      write(b, SEED + "\n[pg] A page\n  ```html 340x100000\n  <p>hi</p>\n  ```", me);
      const p = await openIn(br, `${url}/${b}`);
      await p.waitForTimeout(300);
      const z = (await cam(p)).z,
        seen = await p.evaluate(
          () =>
            [...document.querySelectorAll<HTMLElement>(".n")].filter((e) => {
              const r = e.querySelector(".w")!.getBoundingClientRect();
              return !e.classList.contains("off") && r.bottom > 0 && r.top < innerHeight;
            }).length,
        );
      await p.close();
      expect(z).toBeGreaterThan(0.3);
      expect(seen).toBe(4);
    });
  });
