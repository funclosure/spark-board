// How the ground meets what stands on it.
import { expect, test } from "bun:test";
import { ceiling, trace } from "../../web/land.ts";

test("beside the words there are no dots, and further off they grow back bit by bit until nothing holds them down", () => {
  const at = [0, 10, 20, 30, 40, 50].map((d) => ceiling(d, 0, 50, 30));
  expect(at[0]).toBe(0);
  expect(at[1]).toBe(0);
  for (let i = 2; i < at.length; i++) expect(at[i]).toBeGreaterThan(at[i - 1]);
  expect(at.at(-1)).toBeGreaterThan(1);
  // (it reaches less far up and down than to the sides, and its corners are round)
  expect(ceiling(0, 30, 50, 30)).toBeGreaterThan(1);
  expect(ceiling(30, 20, 50, 30)).toBeGreaterThan(ceiling(30, 0, 50, 30));
});

test("a line is followed from one end to the other, whatever it is drawn with", () => {
  const p = trace("M0,0L40,0Q50,0 50,10C50,40 -20.5,40 -20.5,80", 4);
  expect(p.slice(0, 2)).toEqual([0, 0]);
  expect(p.slice(-2)).toEqual([-20.5, 80]);
  for (let i = 2; i < p.length; i += 2) expect(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])).toBeLessThan(6);
  expect(trace("M5,5")).toEqual([]);
});
