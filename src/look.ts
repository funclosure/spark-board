// A picture of the board, taken from the real page; and a first run of every page someone puts on it, before anyone else runs it.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { chromium, type Page } from "playwright-core";
import { leaves } from "./core.ts";
import { MOST, pageSize } from "./map.ts";
import { serve } from "./server.ts";
import { load, poster, ranFile, type Ran } from "./store.ts";

/** the newest Chromium that Playwright has put on this Mac, or Chrome */
export function chromiumPath(): string {
  if (process.env.BOARD_CHROMIUM) return process.env.BOARD_CHROMIUM;
  const dir = join(homedir(), "Library/Caches/ms-playwright");
  if (existsSync(dir))
    for (const d of readdirSync(dir)
      .filter((x) => x.startsWith("chromium_headless_shell-"))
      .sort((a, b) => +b.split("-")[1] - +a.split("-")[1]))
      for (const a of ["mac-arm64", "mac-x64", "linux64"]) {
        const p = join(dir, d, `chrome-headless-shell-${a}/chrome-headless-shell`);
        if (existsSync(p)) return p;
      }
  const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  if (existsSync(chrome)) return chrome;
  throw new Error("no Chromium to look with: npx playwright install chromium-headless-shell");
}
/** A browser that can reach one server on this Mac and nothing else: every other address goes to a door that is shut. */
const alone = (port: number) =>
  chromium.launch({
    executablePath: chromiumPath(),
    proxy: { server: "http://127.0.0.1:9", bypass: `<-loopback>,127.0.0.1:${port}` },
    args: [
      "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1",
      "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
      "--webrtc-ip-handling-policy=disable_non_proxied_udp",
    ],
  });

export async function look(
  name: string,
  o: {
    at?: string;
    /** as a person sees it who opened that thing */ open?: boolean;
    dark?: boolean;
    phone?: boolean;
    clean?: boolean;
    out?: string;
  },
): Promise<string> {
  if (o.open && !o.at) throw new Error("--open shows one thing as someone sees it who tapped it: board look <name> --open");
  const server = serve({ port: 0 }),
    browser = await alone(server.port!);
  try {
    const page = await browser.newPage({
      viewport: o.phone ? { width: 390, height: 844 } : { width: 1500, height: 940 },
      deviceScaleFactor: o.phone ? 2 : o.at ? 2 : 1,
      colorScheme: o.dark ? "dark" : "light",
      hasTouch: !!o.phone,
    });
    await page.goto(
      `http://127.0.0.1:${server.port}/${encodeURIComponent(name)}?${o.open ? "watch" : "still"}${o.clean || o.open ? "" : "&names"}${o.at && !o.open ? "&at=" + encodeURIComponent(o.at) : ""}`,
    );
    if (o.open && o.at) {
      const path = o.out ?? join(tmpdir(), `board-${name}-open.png`);
      await page.waitForFunction(() => (window as any).board?.cam && document.querySelector(".n"), undefined, { timeout: 15000 });
      await page.evaluate(async (id) => {
        await document.fonts.ready;
        (window as any).board.open(id);
      }, o.at);
      await page.waitForTimeout(900);
      await page.screenshot({ path });
      return path;
    }
    await page.waitForFunction(() => (window as any).ready === true, undefined, { timeout: 15000 });
    // (the name of a page shows all of that page)
    const whole = !o.at || (await page.evaluate(() => (window as any).board.leaf as string)) === o.at,
      pages = leaves(load(name).board),
      mine = pages.find((l) => l.id === (whole ? (o.at ?? "") : null));
    // (a big board gets a bigger picture)
    if (whole && !o.phone && (await page.evaluate(() => (window as any).board.cam.z as number)) < 0.45) {
      await page.setViewportSize({ width: 2000, height: 1250 });
      await page.evaluate(() => (window as any).refit());
      await page.waitForTimeout(80);
    }
    const box = await page.evaluate(() => (window as any).frame as { x: number; y: number; w: number; h: number } | null);
    // (a name may hold anything, a file's name may not)
    const path =
      o.out ??
      join(
        tmpdir(),
        `board-${name}${o.at ? "-" + o.at.replace(/[^\p{L}\p{N}_-]+/gu, "_") : ""}${o.dark ? "-dark" : ""}${o.phone ? "-phone" : ""}.png`,
      );
    if (box) {
      await page.setViewportSize({
        width: Math.max(o.phone ? 390 : 400, Math.ceil(box.w)),
        height: Math.min(o.at ? 4000 : 2600, Math.ceil(box.h)),
      });
      await page.evaluate(() => (window as any).reframe());
      await page.waitForTimeout(60);
    }
    await page.screenshot({ path });
    // (on a phone not all of it is in the first view: what stands high and isn't there should be known)
    const beyond = o.phone
      ? await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>(".n.t3, .n.t4")]
            .filter((e) => {
              const r = e.querySelector(".in")!.getBoundingClientRect();
              return r.right < 40 || r.left > innerWidth - 40 || r.bottom < 10 || r.top > innerHeight - 10;
            })
            .map((e) => e.dataset.id!),
        )
      : [];
    const hidden = !whole ? [] : await page.evaluate(() => (window as any).board.hidden as string[]),
      apart = !whole ? ((await page.evaluate(() => (window as any).apart)) as string[] | undefined) : undefined;
    return (
      path +
      (beyond.length
        ? `\n(high, and outside of this first view: ${beyond
            .slice(0, 6)
            .map((i) => `[${i}]`)
            .join(" ")})`
        : "") +
      (apart?.length
        ? `\n(${apart.map((i) => `[${i}]`).join(" ")} ${apart.length > 1 ? "are" : "is"} far off on the map, and not in this picture)`
        : "") +
      (hidden.length
        ? `\n(${hidden.length} of ${mine!.ids.length} can't be read from this far, the highest of them ${hidden
            .slice(0, 5)
            .map((i) => `[${i}]`)
            .join(" ")}: board look <name> goes closer)`
        : "") +
      (whole && pages.length > 1
        ? `\n(one page of ${pages.length}. The others: ${pages
            .filter((l) => l !== mine)
            .map((l) => (l.id ? `board look ${l.id}` : "board look"))
            .join(", ")})`
        : "")
    );
  } finally {
    await browser.close();
    server.stop(true);
  }
}

const PATIENCE = 8000;
/** Run a page once, away from everyone, and keep a picture of it in light and dark. Then press what can be pressed. Tells what went wrong, if something did. */
export async function shoot(
  name: string,
  ids: string[],
): Promise<{ id: string; path: string; wrong: string[]; note?: string; pressed: number }[]> {
  const server = serve({ port: 0, bare: true }),
    browser = await alone(server.port!);
  try {
    return await Promise.all(
      ids.map(async (id) => {
        const y = load(name).board.things.get(id)!.body as { html: string; w?: number; h?: number },
          { w, h } = pageSize(y),
          wrong = new Set<string>();
        let path = "",
          over = 0,
          stuck = false,
          pressed = 0;
        await Promise.all(
          [false, true].map(async (dark) => {
            const out = poster(name, y.html, w, h, dark),
              page = await browser.newPage({
                viewport: { width: w, height: h },
                deviceScaleFactor: 2,
                colorScheme: dark ? "dark" : "light",
              }),
              url = `http://127.0.0.1:${server.port}/x/${encodeURIComponent(name)}/${encodeURIComponent(id)}?live`;
            mkdirSync(dirname(out), { recursive: true });
            if (!dark) path = out;
            let during = "";
            page.on("pageerror", (e) => wrong.add(during + e.message));
            page.on("console", (m) => {
              if (m.type() === "error") wrong.add(during + m.text().slice(0, 200));
            });
            page.on("framenavigated", (f) => {
              if (f === page.mainFrame() && f.url() !== url) wrong.add("it tries to go to another page, and can't");
            });
            const work = (async () => {
              await page.goto(url);
              await page.waitForTimeout(450);
              over = Math.max(over, await page.evaluate(() => document.documentElement.scrollHeight - innerHeight));
              await page.screenshot({ path: out, omitBackground: true });
              if (!dark) {
                during = "when its buttons are pressed: ";
                pressed = await press(page);
                await page.waitForTimeout(120);
                await page.evaluate(() => 1);
              }
            })();
            let timer: Timer;
            await Promise.race([
              work.catch((e) => {
                if (!stuck) wrong.add(String(e.message).split("\n")[0].slice(0, 160));
              }),
              new Promise<void>((r) => {
                timer = setTimeout(() => {
                  stuck = true;
                  r();
                }, PATIENCE);
              }),
            ]);
            clearTimeout(timer!);
            void page.close().catch(() => {});
          }),
        );
        if (stuck)
          wrong.add(
            pressed || existsSync(path)
              ? "it stops answering: is there an endless loop?"
              : "it never came to rest: is there an endless loop?",
          );
        writeFileSync(ranFile(name, y.html), stuck ? "stuck" : ("ok" satisfies Ran));
        const want = h + over,
          note =
            over > 4
              ? want <= MOST.h
                ? `it is ${over}px taller than its place: --size ${w}x${want}`
                : `it is ${want}px high, more than a page gets on the map (${MOST.h}): it scrolls there, and has the whole window when opened large`
              : "";
        return { id, path, wrong: [...wrong], pressed, ...(note && { note }) };
      }),
    );
  } finally {
    await browser.close();
    server.stop(true);
  }
}
/** press up to a dozen of its buttons, as someone trying it would */
const press = (page: Page) =>
  page.evaluate(() => {
    const l = [...document.querySelectorAll<HTMLElement>("button,[onclick],input[type=checkbox],input[type=radio],summary")]
      .filter((e) => e.checkVisibility())
      .slice(0, 12);
    for (const e of l) e.click();
    for (const e of [...document.querySelectorAll<HTMLInputElement>("input[type=range]")].slice(0, 6)) {
      e.value = e.max || "100";
      for (const k of ["input", "change"]) e.dispatchEvent(new Event(k, { bubbles: true }));
    }
    return l.length;
  });

const trying = new Map<string, Promise<Ran>>();
/** Whether a page may run where someone is looking: Safari runs it in the same process as the board, so one that never stops would take the board with it. */
export function runs(name: string, id: string, html: string): Promise<Ran> {
  const k = ranFile(name, html);
  let p = trying.get(k);
  if (!p) {
    p = shoot(name, [id])
      .then(
        (r) => (r[0].wrong.some((w) => w.includes("endless loop")) ? "stuck" : "ok") as Ran,
        () => "ok" as Ran,
      )
      .finally(() => trying.delete(k));
    trying.set(k, p);
  }
  return p;
}
