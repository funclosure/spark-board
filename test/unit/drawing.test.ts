// Drawings: what is put right, what comes back with a reason, and what someone is told who can't see what they drew.
import { expect, test } from "bun:test";
import { replay, type Entry } from "../../src/core.ts";
import { drawing, flaws, painted, type Drawing } from "../../src/drawing.ts";
import { bodyLines, compile, SHUT } from "../../src/lang.ts";
import { bodySize } from "../../src/map.ts";
import { sound } from "../../src/moves.ts";
import { tell } from "../../src/told.ts";

const ok = (s: string, z?: { w: number; h: number }) => {
    const y = drawing(s, z);
    if (typeof y === "string") throw new Error(y);
    return y;
  },
  on = (lines: string) => {
    const o = compile(replay([]), lines, { by: "claude", at: 1 }, { ...SHUT, people: ["you"] }),
      e: Entry = { id: "a", at: 1, by: "claude", ops: o.ops },
      board = replay([e]);
    return {
      o,
      e,
      board,
      said: tell("b", { ...o, before: replay([]), board }, "claude", { people: ["you"], quote: () => "", on: {} }).out.join("\n"),
    };
  },
  fence = (s: string, size = "") => `[a] A thing\n  \`\`\`svg${size}\n  ${s}\n  \`\`\``;

test("small slips in a drawing are put right: quotes, an ampersand, names a page knows, handlers, a missing <svg>", () => {
  const y = ok(
    `<?xml version="1.0"?><!-- x --><svg viewBox="0 0 100 50" width="900"><path d='M0 0' fill=none stroke=var(--ink) onclick="x()" fill="red"/><text x="4" y="20">A & B&nbsp;&lt; C</text></svg>`,
  );
  expect(y.svg).toBe(
    `<svg viewBox="0 0 100 50"><path d="M0 0" fill="none" stroke="var(--ink)"/><text x="4" y="20">A &amp; B&#160;&lt; C</text></svg>`,
  );
  expect(ok(`<circle cx="5" cy="5" r="4"/>`, { w: 200, h: 100 }).svg).toStartWith(`<svg viewBox="0 0 200 100"><circle`);
});

test("what can't be shown comes back with the reason, and nothing is put on the map", () => {
  for (const [s, why] of [
    [`<svg viewBox="0 0 9 9"><g><path d="M0 0"/></svg>`, "<g> isn't closed"],
    [`<svg viewBox="0 0 9 9"><g>`, "never closed"],
    [`<svg viewBox="0 0 9 9"><script>1</script></svg>`, "no script"],
    [`<svg viewBox="0 0 9 9"><image href="https://a.b/c.png"/></svg>`, "nothing from outside"],
    [`<svg viewBox="0 0 9 9"><foreignObject/></svg>`, "no HTML"],
    [`<svg viewBox="0 0 9 9"></svg>`, "empty"],
    [`<svg viewBox="0 0 9 9"><path d="M0 0"/></svg><svg/>`, "one <svg>"],
    [`<svg viewBox="0 0 9 9"><text>a < b</text></svg>`, "isn't whole"],
    ["<g>".repeat(30_000), "too long"],
  ])
    expect(String(drawing(s))).toContain(why);
  const { o, said } = on(fence(`<svg viewBox="0 0 9 9"><g></svg>`));
  expect(o.slips.length).toBe(1);
  expect(said).toContain("isn't closed");
});

test("it stands as wide as was asked, in its own shape, and never wider than a map can carry", () => {
  const size = (s: string, z?: { w: number; h: number }) => bodySize(ok(s, z));
  expect(size(`<svg viewBox="0 0 600 300"><path/></svg>`, { w: 240, h: 999 })).toEqual({ w: 240, h: 120 });
  expect(size(`<svg viewBox="0 0 2000 1000"><path/></svg>`)).toEqual({ w: 360, h: 180 });
  expect(size(`<svg viewBox="0 0 100 900"><path/></svg>`, { w: 300, h: 1 }).h).toBe(420);
  expect(size(`<svg viewBox="nonsense"><path/></svg>`)).toEqual({ w: 240, h: 160 });
});

test("whoever drew it is told what runs out of it, what is too small, and what the dark swallows", () => {
  const f = (s: string) => flaws(ok(`<svg viewBox="0 0 240 150">${s}</svg>`)).join("\n");
  expect(f(`<text x="200" y="60">Much too far to the right</text>`)).toContain(`run out of the drawing: "Much too far to the right"`);
  expect(
    f(`<text x="236" y="60" text-anchor="end">Ends at the edge</text><g transform="scale(.2)"><text x="900" y="60">Who knows</text></g>`),
  ).toBe("");
  expect(f(`<text x="4" y="60" font-size="7">tiny</text>`)).toContain("too small");
  expect(f(`<path stroke="#222" d="M0 0"/><path style="fill:white"/>`)).toContain("#222, white may vanish");
  expect(f(`<path stroke="var(--ink)" fill="#e2574c"/>`)).toBe("");
  expect(on(fence(`<svg viewBox="0 0 240 150"><text x="200" y="60">Much too far to the right</text></svg>`)).said).toContain(
    "[a] words run out",
  );
});

test("a drawing goes to words and back unchanged, and its colours are the board's, light or dark", () => {
  const { board, o } = on(fence(`<svg viewBox="0 0 240 150"><path d="M0 0h9" stroke="var(--accent)"/></svg>`, " 200x125")),
    y = board.things.get("a")!.body as Drawing;
  expect(o.slips).toEqual([]);
  expect(drawing(bodyLines(y).slice(1, -1).join("\n"), { w: y.w, h: y.h })).toEqual(y);
  const hue = (n: string) => (n === "--accent" ? " light-dark(rgb(1, 2, 3), #abc)" : "red"),
    as = (dark: boolean) => decodeURIComponent(painted(y, hue, dark));
  expect(as(false)).toContain("--accent:rgb(1, 2, 3)");
  expect(as(true)).toContain("--accent:#abc");
  // (cut off in the middle of a letter, it still can be sent)
  expect(() => painted({ ...y, svg: y.svg + "\ud83d" }, hue, false)).not.toThrow();
});

test("a drawing from a place others can write to is looked at before it is let in", () => {
  const { e } = on(fence(`<svg viewBox="0 0 240 150"><path/></svg>`)),
    with_ = (body: object) => ({ ...e, ops: [{ ...e.ops[0], body }] });
  expect(sound(e)).toBe(true);
  expect(sound(with_({ t: "svg", svg: "<svg/>", w: 0, h: 5 }))).toBe(false);
  expect(sound(with_({ t: "svg", svg: 5, w: 9, h: 5 }))).toBe(false);
  expect(flaws({ t: "svg", svg: "not a drawing", w: 9, h: 9 })).toEqual([]);
});

test("a write that is all words is asked for something to look at; one that shows something isn't", () => {
  const four = "[a] One\n[b] Two\n[c] Three\n[d] Four";
  expect(on(four).said).toContain("all of it in words");
  expect(on(four + '\n  ```svg\n  <svg viewBox="0 0 9 9"><path/></svg>\n  ```').said).not.toContain("all of it in words");
  expect(on("[a] One\n[b] Two").said).not.toContain("all of it in words");
});

test("words in a drawing made of lines aren't left hollow", () => {
  const d = drawing(
    '<svg viewBox="0 0 200 100" fill="none" stroke="var(--soft)"><path d="M0 0H9"/><text x="9" y="20">one</text><g fill="var(--good)"><text x="9" y="40">two</text></g><text x="9" y="60" fill="none">three</text></svg>',
  ) as Drawing;
  expect(d.svg).toMatch(/<text[^>]*fill="var\(--ink\)"[^>]*>one/);
  expect(d.svg).not.toMatch(/<text[^>]*fill[^>]*>two/);
  expect(d.svg).toMatch(/<text[^>]*fill="none"[^>]*>three/);
});
