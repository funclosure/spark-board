// What the server tells an open page, and in which order.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "../../src/server.ts";
import { take, untake, write } from "../../src/store.ts";

const home = mkdtempSync(join(tmpdir(), "board-server-"));
process.env.BOARD_HOME = home;
const server = serve({ port: 0 });
afterAll(() => {
  server.stop(true);
  rmSync(home, { recursive: true });
});

test("what someone wrote reaches the page before the news that they are done", async () => {
  // (who is on what is looked at less often than the log, so it is tried at every point of that beat)
  const order = await Promise.all(
    Array.from({ length: 12 }, async (_, i) => {
      const b = "order" + i,
        heard: string[] = [];
      write(b, "[a] A", { by: "claude", s: "t" });
      take(b, ["a"], "claude");
      const ws = new WebSocket(`ws://127.0.0.1:${server.port}/api/${b}/live`, {
        headers: { origin: `http://127.0.0.1:${server.port}` },
      } as never);
      ws.onmessage = (e) => {
        const d = JSON.parse(String(e.data));
        if (d.more) heard.push("written");
        if (d.on && !d.all && !d.on.a) heard.push("done");
      };
      await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
      await Bun.sleep(300 + i * 100);
      write(b, "[b] B", { by: "claude", s: "t" });
      untake(b, "a");
      for (let k = 0; k < 60 && heard.length < 2; k++) await Bun.sleep(50);
      ws.close();
      return heard.join(", ");
    }),
  );
  expect(order).toEqual(order.map(() => "written, done"));
});
