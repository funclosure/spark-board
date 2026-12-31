// What is drawn by hand: its lines, and how it is told of. (Drawing itself is tried in the page's own tests.)
import { expect, test } from "bun:test";
import { empty, replay, sparks, type Entry } from "../../src/core.ts";
import { toAnswer } from "../../src/brief.ts";
import { move } from "../../src/moves.ts";
import { outline } from "../../src/read.ts";
import { smooth, trimmed, type Stroke } from "../../web/pad.ts";

const pic = () => ({ t: "image" as const, file: "a.png", w: 900, h: 600 }),
  put = (data: object) => {
    const { ops } = move(empty(), "spark", data, pic);
    return replay([{ id: "a", at: 1, by: "robin", ops } as Entry]);
  };
test("a line is smooth, and a dot is one too", () => {
  expect(smooth([[1, 2]])).toBe("M1.0 2.0h.01");
  expect(smooth([[0, 0], [10, 0], [10, 10]])).toBe("M0.0 0.0Q10.0 0.0 10.0 5.0L10.0 10.0"); // prettier-ignore
});
test("it closes in around the ink, and stays large enough to tap; a long drawing is no trouble", () => {
  expect(trimmed([[[100, 100], [300, 220]]])).toEqual({ l: 86, t: 86, r: 314, b: 234 }); // prettier-ignore
  const dot = trimmed([[[50, 50]]]);
  expect([dot.r - dot.l, dot.b - dot.t, (dot.l + dot.r) / 2]).toEqual([72, 40, 50]);
  const long: Stroke = Array.from({ length: 300_000 }, (_, i) => [i % 500, i % 300]);
  expect(trimmed([long]).r).toBe(513);
});
test("it is kept as wide as it was drawn, and Claude hears that it is a sketch", () => {
  const b = put({ picture: "a.png", ink: 299.6 }),
    [s] = sparks(b, ["robin"]);
  expect([s.t.text, s.t.body]).toEqual(["A sketch", { ...pic(), at: 300, ink: true }]);
  expect(outline(b, { max: 500, people: ["robin"] }).text).toContain("{drawn by hand 900×600}");
  expect(toAnswer("b", b, ["robin"], [s], true)).toContain(`[${s.id}] shows what they drew by hand: it is attached`);
  // a photo stays a photo, and what isn't a width is none
  for (const ink of [undefined, 0, -5, "9", NaN, 1e9]) {
    const [t] = [...put({ picture: "a.png", ink }).things.values()];
    expect([t.text, t.body]).toEqual(["A picture", pic()]);
  }
});
