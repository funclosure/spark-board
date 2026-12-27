// The skill others install carries the page ready-built: it has to be the page these sources make, and what it says has to be so.
import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { replay } from "../../src/core.ts";
import { compile, SHUT } from "../../src/lang.ts";
import { MAY, pack } from "../../src/pack.ts";

const skill = resolve(import.meta.dir, "../../plugin/skills/spark-board"),
  text = readFileSync(join(skill, "SKILL.md"), "utf8");

test("the page in the skill is the one these sources make (if not: bun run pack)", async () => {
  const out = mkdtempSync(join(tmpdir(), "board-pack-"));
  for (const f of await pack(out)) expect(readFileSync(f, "utf8") === readFileSync(join(skill, "page", basename(f)), "utf8")).toBe(true);
  rmSync(out, { recursive: true });
});

test("the skill asks for exactly what the page may use", () => {
  expect(JSON.parse(text.match(/```json\n([\s\S]*?)```/)![1])).toEqual(MAY);
});

test("the first board it shows is one the board understands", () => {
  const lines = text.match(/\n```\n(!!! [\s\S]*?)\n```\n/)![1],
    r = compile(replay([]), lines, { by: "claude", at: 1 }, { ...SHUT, people: ["you"] }),
    b = replay([{ id: "a", at: 1, by: "claude", ops: r.ops }]);
  expect(r.slips).toEqual([]);
  expect(b.things.get("water")!.to).toBe("you");
  expect(b.things.get("drip")!.body!.t).toBe("svg");
});

test("a skill's description is no longer than what is read of it", () => {
  expect(text.match(/^description: (.*)$/m)![1].length).toBeLessThan(1024);
});
