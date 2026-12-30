// Code that can be pointed into, and questions to guess at before the answer shows.
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { asked, follow, linesOf, replay, sparks, type Body, type Lines } from "../../src/core.ts";
import { answer, bodySize, chart, CODE, codeShape, guessShape } from "../../src/map.ts";
import { move, sound } from "../../src/moves.ts";
import { closeUp, outline, spark } from "../../src/read.ts";
import { tell, type Written } from "../../src/told.ts";
import { load, write, writeOps } from "../../src/store.ts";
import { painted } from "../../web/code.ts";

const says = (r: Written) => tell(b, r, "claude", { people: [], quote: () => "", on: {} }).out;
const home = mkdtempSync(join(tmpdir(), "board-learn-"));
process.env.BOARD_HOME = home;
afterAll(() => rmSync(home, { recursive: true }));
let n = 0,
  b = "";
beforeEach(() => {
  b = "l" + ++n;
});
const me = { by: "claude", s: "one" },
  w = (t: string, o = {}) => write(b, t, me, o),
  CODED = `try [counter] A counter
  \`\`\`js
  function counter() {
    let n = 0
    return () => ++n
  }

  const next = counter()
  next()
  next()
  \`\`\``,
  at = (id: string) => load(b).board.things.get(id)!.lines;

describe("code that can be pointed into", () => {
  test("a number before the words points at that line; it goes with a name and a shape, and what comes first doesn't matter", () => {
    const r = w(`${CODED}
  2: n is made in here
  [keeps] 3: This still uses n // so it is kept
  4: [end] That is all
  7-8: ask [both] The same n?
  line 6: done with that
  lines 7–8: Twice
  7:30 is when it starts`);
    expect(r.slips).toEqual([]);
    const l = [...r.board.things.values()].filter((t) => t.parent === "counter");
    expect(l.map((t) => [t.lines, t.kind, t.text])).toEqual([
      [[2, 2], "idea", "n is made in here"],
      [[3, 3], "idea", "This still uses n"],
      [[4, 4], "idea", "That is all"],
      [[7, 8], "ask", "The same n?"],
      [[6, 6], "idea", "done with that"],
      [[7, 8], "idea", "Twice"],
      [undefined, "idea", "7:30 is when it starts"],
    ]);
    expect(linesOf(r.board, r.board.things.get("both")!)!.text).toBe("next() next()");
    // (and it is said in words the way it was written)
    expect(outline(r.board, { at: "counter" }).text).toContain("line 3: [keeps] This still uses n // so it is kept");
    expect(closeUp(r.board, "keeps")).toContain("points at line 3 of it: return () => ++n");
    expect(says(r).join("\n")).toContain("[keeps] points at line 3: return () => ++n");
  });
  test("a line that isn't there is said, and the thought is kept; under words a number is only a number", () => {
    const r = w(`${CODED}\n  12: Not there\n  5-2: Backwards\nPlans\n  3: the third of them`);
    expect(r.slips.map((s) => s.slip)).toEqual(["[counter] has 8 lines, and no line 12", "5 comes after 2"]);
    expect([...r.board.things.values()].map((t) => [t.text, t.lines])).toEqual([
      ["A counter", undefined],
      ["Not there", undefined],
      ["Backwards", undefined],
      ["Plans", undefined],
      ["3: the third of them", undefined],
    ]);
  });
  test("a note is pointed at another line with edit, with or without new words", () => {
    w(`${CODED}\n  [keeps] 3: This still uses n`);
    w("edit keeps: 2: Made in here");
    expect([at("keeps"), load(b).board.things.get("keeps")!.text]).toEqual([[2, 2], "Made in here"]);
    w("edit keeps: 7-8:");
    expect([at("keeps"), load(b).board.things.get("keeps")!.text]).toEqual([[7, 8], "Made in here"]);
    expect(w("edit keeps: 40: Nowhere").slips.length).toBe(1);
    expect(at("keeps")).toEqual([7, 8]);
    // under something else it points at nothing any more
    w("Elsewhere");
    w("move keeps under elsewhere");
    expect(at("keeps")).toBeUndefined();
  });
  test("when the code changes, its notes go along with their lines", () => {
    const f = (was: string, now: string, l: Lines) => follow(was.replaceAll(" ", "\n"), now.replaceAll(" ", "\n"), l);
    expect(f("a b c d", "x a b c d", [2, 3])).toEqual([3, 4]); // put before it
    expect(f("a b c d", "a b x c d", [2, 3])).toEqual([2, 4]); // put into it
    expect(f("a b c d", "a c d", [3, 3])).toEqual([2, 2]); // taken out before it
    expect(f("a b c d", "a B c d", [2, 2])).toEqual([2, 2]); // said differently
    expect(f("a b c d", "d c b a", [1, 1])).toEqual([4, 4]); // dealt out anew
    expect(f("a b c d", "a", [3, 4])).toEqual([1, 1]); // gone
    w(`${CODED}\n  [keeps] 3: This still uses n\n  [twice] 7-8: Twice`);
    writeOps(b, [{ op: "say", id: "counter", name: "why", text: "why here?", lines: [6, 6] }], { by: "robin" });
    const r = w(
      "edit counter:\n```js\n// one of its own for each\nfunction counter() {\n  let n = 0\n  return () => ++n\n}\nconst next = counter()\nnext()\nnext()\n```",
    );
    expect([at("keeps"), at("twice"), r.board.things.get("counter")!.talk[0].lines]).toEqual([
      [4, 4],
      [7, 8],
      [6, 6],
    ]);
    expect(says(r).join("\n")).toContain("[keeps] points at line 4: return () => ++n");
    w("edit counter:\n```table\na | b\n1 | 2\n```");
    expect(at("keeps")).toBeUndefined();
  });
  test("a person taps a line and asks: whoever answers hears which", () => {
    w(CODED);
    const { board } = load(b),
      m = move(board, "spark", { on: "counter", text: "why not inside?", lines: [2, 2] }, () => null);
    writeOps(b, m.ops, { by: "robin" });
    const now = load(b).board;
    expect(sparks(now, ["robin"]).map((s) => spark(now, s))[0]).toContain(
      "robin, about line 2 (let n = 0) of [counter] “A counter”, says: “why not inside?”",
    );
    expect(closeUp(now, "counter")).toContain("robin, about line 2: why not inside?");
    // (what makes no sense is left out, and their words are kept)
    for (const lines of [[99, 99], [3, 1], "2", [1.5, 2], [0, 1]]) {
      const m = move(board, "spark", { on: "counter", text: "hm", lines }, () => null);
      expect(m.ops).toMatchObject([{ op: "say", text: "hm" }]);
      expect("lines" in m.ops[0]).toBe(false);
    }
  });
  test("a note stands beside the code at the height of its line, and nothing lies on anything", () => {
    const long = Array.from({ length: 30 }, (_, i) => (i % 7 === 3 ? `call${i}(${"argument, ".repeat(12)}last)` : `call${i}()`));
    const r = w(
      `The whole\n  try [code] Some code\n    \`\`\`js\n${long.map((x) => "    " + x).join("\n")}\n    \`\`\`\n` +
        [2, 4, 4, 5, 18, 26].map((l) => `    [n${l}${"abc"[n++ % 3]}] ${l}: What line ${l} does, in a few words`).join("\n") +
        "\n    What grew from it\n      And from that",
    );
    expect(r.slips).toEqual([]);
    const { spots } = chart(load(b).log, []),
      code = spots.get("code")!,
      notes = [...r.board.things.values()].filter((t) => t.lines).map((t) => ({ t, s: spots.get(t.id)! }));
    // (the code shows as far as something points into it)
    expect(bodySize(r.board.things.get("code")!.body!, r.board, 26).h).toBeGreaterThan(26 * CODE.line);
    const side = Math.sign(notes[0].s.x - code.x);
    for (const { s } of notes) {
      expect(Math.sign(s.x - code.x)).toBe(side);
      expect(Math.abs(s.aim!)).toBeLessThan(code.h / 2);
    }
    // in the order of their lines, and one that stands alone right at its own
    const ys = notes.map((x) => x.s.y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(Math.abs(notes[4].s.y - (code.y + notes[4].s.aim!))).toBeLessThan(2);
    const l = [...spots.values()].filter((s) => !(s as { in?: string }).in);
    for (const [i, a] of l.entries())
      for (const c of l.slice(i + 1))
        expect(Math.abs(a.x - c.x) >= (a.w + c.w) / 2 - 1 || Math.abs(a.y - c.y) >= (a.h + c.h) / 2 - 1).toBe(true);
  });
  test("the map says where a long line goes on: no row is wider than the code, and no letter is lost", () => {
    const text = [
        "short()",
        `const aVeryLongName = anotherVeryLongName(${"argument, ".repeat(14)}last)`,
        "        " + "x".repeat(300),
        "// " + "很長".repeat(60),
        "\tone\ttab",
        "👩‍👩‍👧".repeat(40),
      ].join("\n"),
      { w: width, gut, at, lines } = codeShape(text),
      cols = Math.floor((width - gut - CODE.x * 2) / CODE.em + 0.01);
    expect(lines[0].cuts).toEqual([]);
    for (const [i, l] of text.replace(/\t/g, "  ").split("\n").entries()) {
      const rows = [0, ...lines[i].cuts].map((c, k, all) => l.slice(c, all[k + 1]));
      expect(rows.join("")).toBe(l);
      expect(at[i + 1] - at[i]).toBe(rows.length);
      if (i !== 5)
        for (const [k, r] of rows.entries())
          expect(r.trimEnd().length * (i === 3 && k ? 2 : 1) + (k ? lines[i].hang : 0)).toBeLessThanOrEqual(cols);
    }
    expect(lines[1].cuts.every((c) => text.split("\n")[1][c - 1] === " ")).toBe(true);
  });
  test("the colours of code change none of it, close at the end of each line, and let nothing through", () => {
    const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;"),
      plain = (s: string) =>
        s
          .replace(/<\/?span[^>]*>/g, "")
          .replaceAll("&lt;", "<")
          .replaceAll("&gt;", ">")
          .replaceAll("&amp;", "&"),
      text = `/* two\nlines */ if (a < b && c) return "<script>alert(1)</script>" // done\nlet s = \`one\n\${two}\`; x.if = 3.5\n# no 'closed quote`;
    for (const lang of ["js", "python", "sh", "css", "html", "sql", "rust", "nonsense", "", "constructor", "__proto__"]) {
      const l = painted(text, lang, esc);
      expect(l.map(plain).join("\n")).toBe(text);
      for (const x of l) {
        expect((x.match(/<span/g) ?? []).length).toBe((x.match(/<\/span/g) ?? []).length);
        expect(x.replace(/<\/?span[^>]*>/g, "")).not.toContain("<");
      }
    }
    expect(painted("return x // why", "ts", esc)[0]).toBe('<span class="k-">return</span> x <span class="c-">// why</span>');
  });
});

describe("guess first, then look", () => {
  const ASK = `[b] What does b() give?
  \`\`\`guess
  = 1 // It has an n of its own
  2
  3 // That would be the n of a
  \`\`\``;
  test("one choice to a line, = before the right one; it comes back the way it was written", () => {
    const r = w(ASK),
      t = r.board.things.get("b")!;
    expect(r.slips).toEqual([]);
    expect(t.body).toEqual({
      t: "guess",
      choices: [{ text: "1", why: "It has an n of its own" }, { text: "2" }, { text: "3", why: "That would be the n of a" }],
      right: 0,
    });
    // (a question that knows its answer waits for nobody)
    expect(t.kind).toBe("show");
    expect(sound({ ...load(b).log[0] })).toBe(true);
    const lines = outline(r.board, { at: "b", bodies: true } as never).text;
    expect(lines).toContain("= 1 // It has an n of its own");
  });
  test("what can't be guessed at is said: none marked, two marked, too many", () => {
    const g = (x: string) => w(`What is it?\n  \`\`\`guess\n${x}\n  \`\`\``).slips.map((s) => s.slip)[0];
    expect(g("  1\n  2")).toContain("which one is right?");
    expect(g("  = 1\n  = 2")).toContain("only that one");
    expect(g("  = 1\n" + "  2\n".repeat(6))).toContain("six at most");
    expect(w("What is it?\n  ```guess\n  Forty-two // so they say\n  ```").slips).toEqual([]);
  });
  test("what someone chose is kept, theirs alone, and the board is no different for it", () => {
    w(ASK);
    const before = chart(load(b).log, []).spots,
      go = (by: string, n: unknown) => {
        const { board } = load(b);
        writeOps(b, move(board, "guess", { id: "b", n }, () => null).ops, { by });
      };
    go("robin", 2);
    go("robin", 0);
    go("sam", 1);
    for (const n of [3, -1, 0.5, "0", null]) expect(() => go("robin", n)).toThrow("nothing to guess");
    const { board } = load(b);
    expect(board.things.get("b")!.guesses).toEqual({ robin: [2, 0], sam: [1] });
    expect(sparks(board, ["robin"])).toEqual([]);
    expect(asked(board)).toEqual([]);
    expect(chart(load(b).log, []).spots).toEqual(before);
    expect(outline(board, {}).text).toContain("{guess; robin said “3”, then “1”, right; sam said “2”}");
    // another question in its place begins afresh
    w("edit b:\n```guess\n= yes\nno\n```");
    expect(load(b).board.things.get("b")!.guesses).toBeUndefined();
  });
  test("what is said after a choice reads in the right order, and has its room from the start", () => {
    const y = load(b).board && (w(ASK).board.things.get("b")!.body as Extract<Body, { t: "guess" }>);
    expect([0, 1, 2].map((i) => answer(y, i))).toEqual([
      "Yes. It has an n of its own.",
      "It's 1. It has an n of its own.",
      "That would be the n of a. It's 1. It has an n of its own.",
    ]);
    const s = guessShape(y);
    expect([s.cols, s.say, bodySize(y).h]).toEqual([3, 2, s.h]);
    const long = {
      ...y,
      choices: y.choices.map((c) => ({ ...c, text: c.text + " and quite a few words more, so it needs all of a row" })),
    };
    expect(guessShape(long).cols).toBe(1);
  });
  test("an older entry, or one from somewhere else, that makes no sense is left out", () => {
    const e = (o: object) => ({ id: "e1", at: 1, by: "robin", ops: [o] }) as never;
    expect(sound(e({ op: "guess", id: "b", n: 1 }))).toBe(true);
    expect(sound(e({ op: "guess", id: "b", n: "1" }))).toBe(false);
    expect(sound(e({ op: "add", id: "x", text: "x", lines: [2, 1] }))).toBe(false);
    expect(replay([e({ op: "guess", id: "nosuch", n: 1 })]).things.size).toBe(0);
  });
});
