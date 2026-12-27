// How long the reckoning takes. It stands here because these run first and nearly alone: beside ten browser suites it measures the crowd.
import { expect, test } from "bun:test";
import type { Op } from "../../src/core.ts";
import { chart } from "../../src/map.ts";

test("250 thoughts straight under one question, written one by one, are laid out within a second", () => {
  const at = 1,
    by = "claude",
    add = (id: string, parent: string | null): Op => ({ op: "add", id, kind: "idea", text: "A thought about " + id, parent }),
    log = [add("q", null), ...Array.from({ length: 250 }, (_, i) => add("k" + i, "q"))].map((o, i) => ({
      id: "e" + i,
      at,
      by,
      ops: [o],
    })),
    t = performance.now();
  chart(log, []);
  expect(performance.now() - t).toBeLessThan(1000);
});
