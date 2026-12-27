// What the breaking tests share: a home of their own, the two engines, and a page on a board.
import { existsSync, mkdirSync, mkdtempSync, readdirSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, webkit, type Browser, type Page } from "playwright-core";
import { chromiumPath } from "../../src/look.ts";

process.env.USER = "robin";
mkdirSync(tmpdir(), { recursive: true });
export const home = (process.env.BOARD_HOME = mkdtempSync(join(tmpdir(), "board-break-")));
export const me = { by: "claude", s: "test" },
  CLI = join(import.meta.dir, "../../src/cli.ts"),
  STORE = join(import.meta.dir, "../../src/store.ts");
const dir = join(homedir(), "Library/Caches/ms-playwright"),
  wk = existsSync(dir)
    ? readdirSync(dir)
        .filter((d) => d.startsWith("webkit-"))
        .sort()
        .at(-1)
    : undefined,
  only = process.env.ENGINE;
export const engines = (
  [
    ["chromium", () => chromium.launch({ executablePath: chromiumPath() })],
    ...(wk ? [["webkit", () => webkit.launch({ executablePath: join(dir, wk, "pw_run.sh") })]] : []),
  ] as [string, () => Promise<Browser>][]
).filter(([e]) => !only || e === only);
/** the command, as an agent runs it */
export async function board(name: string, ...args: string[]) {
  const t0 = performance.now(),
    p = Bun.spawn([process.execPath, CLI, "--on", name, ...args], {
      env: { ...process.env, BOARD_HOME: home },
      stdout: "pipe",
      stderr: "pipe",
      stdin: "ignore",
    }),
    [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()]);
  return { out: out + err, code: await p.exited, ms: performance.now() - t0 };
}
export const openIn = async (br: Browser, url: string, size = { width: 1440, height: 900 }, more = {}) => {
  const p = await br.newPage({ viewport: size, ...more }),
    errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(url);
  await p.waitForSelector(".n", { state: "attached", timeout: 8000 });
  return Object.assign(p, { errors });
};
/** bring a thing to a place on screen, at full size */
export const bring = (p: Page, id: string, x = 400, y = 400, z = 1) =>
  p
    .evaluate(
      ([id, x, y, z]) => {
        const w = (window as any).board,
          s = w.atlas.spots.get(id);
        w.cam.z = z;
        w.cam.x = (x as number) - s.x * (z as number);
        w.cam.y = (y as number) - s.y * (z as number);
        w.place();
      },
      [id, x, y, z] as const,
    )
    .then(() => p.waitForTimeout(180));
export const within = <T>(p: Promise<T>, ms: number): Promise<T | "no answer"> =>
  Promise.race([p.catch(() => "no answer" as const), new Promise<"no answer">((r) => setTimeout(() => r("no answer"), ms))]);
