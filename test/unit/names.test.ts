// Names a board knows: "@ada-lovelace" in a line means her, and one list says who that is.
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { alone, known, plainly, sparks, whoIn, type Body } from "../../src/core.ts";
import { BRIEF, toAnswer } from "../../src/brief.ts";
import { bodySize, chart, faceOf, sizeOf, spoken } from "../../src/map.ts";
import { move, sound } from "../../src/moves.ts";
import { closeUp, outline, spark } from "../../src/read.ts";
import { load, undo, write, writeOps } from "../../src/store.ts";

const home = mkdtempSync(join(tmpdir(), "board-names-"));
process.env.BOARD_HOME = home;
afterAll(() => rmSync(home, { recursive: true }));
let n = 0,
  b = "";
beforeEach(() => {
  b = "n" + ++n;
});
const me = { by: "claude", s: "one" },
  robin = { by: "robin" },
  w = (t: string, o = {}) => {
    const r = write(b, t, me, o);
    return { ...r, said: JSON.stringify(r.slips).replaceAll('\\"', '"') };
  },
  bd = () => load(b).board,
  fence = (l: string) => "  ```names\n" + l.replace(/^/gm, "  ") + "\n  ```",
  LIST = `[people] People\n${fence("Ada Lovelace // wrote the first program | https://example.org/ada\nAlan Turing // asked if machines can think\nFei-Fei Li // ImageNet | 李飛飛\nAda // another one")}`,
  list = (id = "people") => (bd().things.get(id)!.body as Extract<Body, { t: "names" }>).of,
  // (a picture of one dot, to be brought along)
  png = (name: string) => {
    const f = join(home, name);
    writeFileSync(
      f,
      Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"),
    );
    return f;
  };

describe("a list of names", () => {
  test("one to a line, with who that is, a link and other names; it is read back the way it was written", () => {
    expect(w(LIST).slips).toEqual([]);
    expect(list()).toEqual([
      { id: "ada-lovelace", name: "Ada Lovelace", more: "wrote the first program", url: "https://example.org/ada" },
      { id: "alan-turing", name: "Alan Turing", more: "asked if machines can think" },
      { id: "fei-fei-li", name: "Fei-Fei Li", more: "ImageNet", aka: ["李飛飛"] },
      { id: "ada", name: "Ada", more: "another one" },
    ]);
    const was = list(),
      said = outline(bd(), { bodies: true, code: true, home, people: [] }).text;
    b += "-again";
    expect(w(said).slips).toEqual([]);
    expect(list()).toEqual(was);
  });

  test("+ puts one on and - takes one off, the others stay; what isn't said again of someone stays too", () => {
    w(LIST);
    expect(
      w(
        `edit people:\n${fence("+ Grace Hopper // made a compiler\n+ Ada Lovelace // saw what an engine could be\n- Alan Turing\n- Nobody")}`,
      ).said,
    ).toContain(`nobody on this list is called "Nobody"`);
    expect(list().map((x) => x.id)).toEqual(["ada-lovelace", "fei-fei-li", "ada", "grace-hopper"]);
    expect(list()[0]).toEqual({
      id: "ada-lovelace",
      name: "Ada Lovelace",
      more: "saw what an engine could be",
      url: "https://example.org/ada",
    });
    undo(b, me);
    expect(list().map((x) => x.id)).toEqual(["ada-lovelace", "alan-turing", "fei-fei-li", "ada"]);
    // (written out anew, it is what is written: only who was there keeps what was known of them)
    w(`edit people:\n${fence("Ada Lovelace\nKatherine Johnson")}`);
    expect(list()).toMatchObject([{ id: "ada-lovelace", url: "https://example.org/ada" }, { id: "katherine-johnson" }]);
  });

  test("a picture comes along; one that isn't there is said, and the name is kept", () => {
    const r = w(`[p] P\n${fence(`Ada Lovelace | ${png("ada.png")}\nAlan Turing | ${join(home, "none.png")}`)}`);
    expect(list("p")[0].pic).toMatch(/\.png$/);
    expect(list("p")[1]).toEqual({ id: "alan-turing", name: "Alan Turing" });
    expect(r.said).toContain("so Alan Turing has none");
  });

  test("a long list is told of in short, and whole when it is asked for", () => {
    w(`[p] P\n${fence(Array.from({ length: 60 }, (_, i) => `Person Number${i}`).join("\n"))}\n  [a] A thought`);
    const read = outline(bd(), { bodies: true, home, people: [] }).text;
    expect([read.includes("number11"), read.includes("number12"), read.includes("… and 48 more")]).toEqual([true, false, true]);
    expect(closeUp(bd(), "p", home)).toContain("Number59");
  });
});

describe("@ and a name", () => {
  test("means the one with the longest name that fits, in any writing, and nothing inside code or an address", () => {
    w(LIST);
    const k = (s: string) => known(bd(), s);
    expect(k("Did @Ada Lovelace meet @ada, or @ALAN TURING?")).toBe("Did @ada-lovelace meet @ada, or @alan-turing?");
    expect(k("問問 @李飛飛")).toBe("問問 @fei-fei-li");
    for (const s of ["`@Ada Lovelace`", "mail@ada.org", "@Adam and @Adas", "https://x.org/@ada"]) expect(k(s)).toBe(s);
    expect(whoIn(bd(), "@ada-lovelace, @ada-lovelace and @alan-turing's `@fei-fei-li`").map((x) => x.id)).toEqual([
      "ada-lovelace",
      "alan-turing",
    ]);
    expect(plainly(bd(), "@ada-lovelace's idea")).toBe("Ada Lovelace's idea");
  });

  test("a line that is only a name stands for them, is called as they are, and can be tied", () => {
    const r = w(
      `${LIST}\n[all] Who began it\n  @Ada Lovelace // of the notes\n  @alan-turing\nlink ada-lovelace -> alan-turing: answered by him`,
    );
    expect(r.slips).toEqual([]);
    const t = bd().things.get("ada-lovelace")!;
    expect([t.text, t.more, t.parent, alone(bd(), t)?.name]).toEqual(["@ada-lovelace", "of the notes", "all", "Ada Lovelace"]);
    expect(bd().links).toMatchObject([{ from: "ada-lovelace", to: "alan-turing", word: "answered by him" }]);
  });

  test("the list may come after the line that uses it; who isn't known is said, with who may be meant", () => {
    const r = w(`Asked by @alan-turing and @alan-turning\n${LIST}\nWhat did @grace-hopper say?`);
    expect(r.slips.length).toBe(2);
    expect(r.said).toContain("did you mean @alan-turing?");
    expect(r.said).toContain("+ grace hopper");
    // (a board without a list has nothing to say about any @)
    b += "-none";
    expect(w("A thought about @media and @grace-hopper").slips).toEqual([]);
  });

  test("a question to a person stays one, whoever is on the list", () => {
    w(`[p] P\n${fence("Robin // a bird\nAda")}`, { people: ["robin"] });
    write(b, "[q] Which one, @ada's? @robin", me, {});
    const q = bd().things.get("q")!;
    expect(q.text).toContain("@ada");
  });

  test("who is meant is told to whoever reads it", () => {
    w(LIST);
    const m = move(bd(), "spark", { text: "What did @Ada Lovelace see?" }, () => null);
    writeOps(b, m.ops, robin);
    const [s] = sparks(bd(), ["robin"]);
    expect(s.t.text).toBe("What did @ada-lovelace see?");
    expect(spark(bd(), s)).toContain("@ada-lovelace is Ada Lovelace, wrote the first program");
    const asked = toAnswer(b, bd(), ["robin"], [s]);
    expect(asked).toContain("Known here by name (in [people])");
    expect(asked).toContain("@fei-fei-li");
    expect(BRIEF).toContain("```names");
  });
});

describe("on the map", () => {
  test("a face has its room: at the head of who it stands for, in the middle of a line, and in the list", () => {
    const f = ["a", "b", "c"].map((x) => png(x + ".png"));
    w(
      `[p] P\n${fence(`Ada Lovelace | ${f[0]}\nAlan Turing | ${f[1]}\nFei-Fei Li | ${f[2]}\nTed Nelson`)}\n[x] About\n  @ada-lovelace\n  @ted-nelson\n  [line] What @ada-lovelace saw`,
    );
    const d = bd(),
      t = (id: string) => d.things.get(id)!;
    expect(faceOf(d, t("ada-lovelace"))?.pic).toBeTruthy();
    // (among faces, one without a picture has the letters of the name in its place)
    expect([faceOf(d, t("ted-nelson"))?.pic, faceOf(d, t("ted-nelson"))?.faces]).toEqual([undefined, true]);
    const bare = { ...t("line"), id: "bare", text: "What Ada Lovelace saw" };
    expect(sizeOf(d, t("line"), 1).w).toBeGreaterThan(sizeOf(d, bare, 1).w + 10);
    expect(spoken(d, "@ada-lovelace")).toContain("Ada Lovelace");
    expect(bodySize(t("p").body!, d)).toEqual({ w: 3 * 20 + 8 + bodySize({ t: "names", of: list("p") }, d).w - 68, h: 28 });
    // nothing lies on anything
    const spots = [...chart(load(b).log, []).spots.values()];
    for (const [i, x] of spots.entries())
      for (const y of spots.slice(i + 1))
        expect(Math.abs(x.x - y.x) < (x.w + y.w) / 2 - 1 && Math.abs(x.y - y.y) < (x.h + y.h) / 2 - 1).toBe(false);
  });

  test("a list without pictures shows the first names, and how many more there are", () => {
    w(LIST);
    expect(bodySize(bd().things.get("people")!.body!, bd()).h).toBe(20);
    expect(faceOf(bd(), { ...bd().things.get("people")!, text: "@ada", body: undefined })).toBeUndefined();
  });
});

describe("a person changes the list", () => {
  const does = (x: object) => {
    const m = move(bd(), "name", x, () => null);
    writeOps(b, m.ops, robin);
  };
  test("the first name begins one, the next go on it, and one is taken off", () => {
    w("A board");
    does({ add: "Mary Jackson // engineer" });
    expect(list("names")).toEqual([{ id: "mary-jackson", name: "Mary Jackson", more: "engineer" }]);
    // (it is no thought of theirs that waits for an answer)
    expect(sparks(bd(), ["robin"])).toEqual([]);
    does({ add: "Ada Lovelace" });
    expect(() => does({ add: "ada lovelace" })).toThrow("on the list already");
    expect(() => does({ add: " " })).toThrow();
    does({ id: "names", drop: "mary-jackson" });
    expect(list("names").map((x) => x.id)).toEqual(["ada-lovelace"]);
    expect(() => does({ id: "names", drop: "mary-jackson" })).toThrow("no longer on the list");
  });

  test("a file of theirs is not to be had by naming it", () => {
    w("A board");
    does({ add: `Eve | ${png("eve.png")}` });
    expect(list("names")[0].pic).toBeUndefined();
  });

  test("an entry from somewhere else that makes no sense is left out", () => {
    const ok = (of: unknown) => sound({ id: "x", at: 1, by: "claude", ops: [{ op: "set", id: "p", body: { t: "names", of } }] });
    expect(ok([{ id: "ada", name: "Ada" }])).toBe(true);
    for (const of of [
      null,
      "x",
      [{ id: "ada" }],
      [{ id: "<b>", name: "x" }],
      [{ id: "a", name: "A", url: "javascript:alert(1)" }],
      [{ id: "a", name: "A", pic: 7 }],
    ])
      expect(ok(of)).toBe(false);
  });
});
