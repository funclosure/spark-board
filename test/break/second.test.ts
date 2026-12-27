// The second round: what broke in the map in four quarters, the labels from afar, the history, and the newer words of the language.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser, Page } from "playwright-core";
import { board, bring, engines, home, me, openIn } from "./help.ts";
import { put } from "../../src/act.ts";
import { firmness, type Op } from "../../src/core.ts";
import { look } from "../../src/look.ts";
import { Atlas, chart } from "../../src/map.ts";
import { standing } from "../../src/read.ts";
import { serve } from "../../src/server.ts";
import { imageSize, load, readLog, undo, write, writeOps } from "../../src/store.ts";

const robin = { by: "robin" },
  map = (b: string) => chart(readLog(b).log, ["robin"]),
  things = (b: string) => load(b).board.things;
/** which things lie on which */
// (a gathered one is a dot at the foot of what it belongs to, and lies nowhere else)
const over = (a: Atlas) => {
  const s = [...a.spots].filter(([, q]) => !q.in),
    out: string[] = [];
  for (let i = 0; i < s.length; i++)
    for (let j = i + 1; j < s.length; j++) {
      const [p, q] = [s[i][1], s[j][1]];
      if (Math.abs(p.x - q.x) < (p.w + q.w) / 2 && Math.abs(p.y - q.y) < (p.h + q.h) / 2) out.push(`${s[i][0]} on ${s[j][0]}`);
    }
  return out;
};
/** as the page does it when someone lets go */
const drag = (b: string, id: string, dx: number, dy: number) => {
  const s = map(b).spots.get(id)!;
  writeOps(b, [{ op: "set", id, pin: { x: s.x + dx, y: s.y + dy } }], robin);
};
const BRANCHES = ["paper", "ink", "water", "light", "stone", "river"],
  SIX =
    "! ask [q] What should the board feel like?\n" +
    BRANCHES.map(
      (n) => `  [${n}] The one with ${n}\n` + [1, 2, 3].map((j) => `    [${n}${j}] A thought about ${n}, number ${j}\n`).join(""),
    ).join("");

describe("the map", () => {
  test("a new thing is on the map, also under a heading that took things from a long list", () => {
    const b = "vanish";
    write(
      b,
      "ask [q] What do people say?\n  [notes] What we heard\n" +
        Array.from({ length: 30 }, (_, i) => `    [h${i}] Someone said a thing about the board, number ${i}`).join("\n"),
      me,
    );
    write(b, "[speed] About speed\nmove h28 under speed\nmove h29 under speed", me, { under: "q" });
    write(b, "[late] It should open within a second", me, { under: "speed" });
    const a = map(b);
    expect([...a.board.things.keys()].filter((i) => !a.spots.has(i))).toEqual([]);
  });

  test("someone drags one branch a little: nothing ends up on top of anything else", () => {
    const b = "nudge";
    write(b, SIX, me);
    expect(over(map(b))).toEqual([]);
    drag(b, "paper", 0, 60);
    expect(over(map(b))).toEqual([]);
  });

  test("two branches someone put one above the other don't grow into each other", () => {
    const b = "two";
    write(
      b,
      "! ask [q] What should the board feel like?\n" +
        ["paper", "ink", "water"].map((n) => `  [${n}] The one with ${n}\n    [${n}1] calm and quiet, all day long`).join("\n"),
      me,
    );
    drag(b, "paper", 420, 30);
    const [p, i] = ["paper", "ink"].map((x) => map(b).spots.get(x)!);
    drag(b, "ink", p.x - i.x, p.y + 90 - i.y);
    expect(over(map(b))).toEqual([]);
    write(b, "[p2] quick to read from afar\n[p3] looks like a book", me, { under: "paper" });
    expect(over(map(b))).toEqual([]);
  });

  test("whatever is written, moved and dragged, in any order: everything is on the map and nothing on anything else", () => {
    let r = 1;
    const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648,
      pick = <T>(l: T[]) => l[Math.floor(rnd() * l.length)],
      words = "calm quiet board paper ink slow phone opens within a second and people read what stands highest first".split(" ");
    for (let run = 0; run < 60; run++) {
      r = run * 7919 + 1;
      const a = new Atlas(["robin"]);
      let n = 0,
        c = 0;
      const step = (...ops: Op[]) => {
          a.step({ id: "e" + c++, at: c, by: "claude", ops }, new Set());
          expect(over(a)).toEqual([]);
          expect(a.spots.size).toBe(a.board.things.size);
          for (const [id, q] of a.spots) {
            const h = q.in && a.spots.get(q.in)!;
            if (h && !(Math.abs(q.x - h.x) <= (h.w - q.w) / 2 && Math.abs(q.y - h.y) <= (h.h - q.h) / 2 && h.row))
              throw new Error(`${id} is not at the foot of ${q.in}`);
            if (q.of && !a.spots.has(q.of)) throw new Error(`${id} hangs from ${q.of}, which isn't there`);
          }
        },
        add = (parent: string | null): Op => ({
          op: "add",
          id: "k" + n++,
          kind: pick(["idea", "note", "ask", "so"] as const),
          text: Array.from({ length: 1 + Math.floor(rnd() * 9) }, () => pick(words)).join(" "),
          parent,
        });
      step(add(null), ...Array.from({ length: 3 + Math.floor(rnd() * 4) }, () => add("k0")));
      for (let i = 0; i < 40; i++) {
        const ids = [...a.board.things.keys()],
          id = pick(ids),
          s = a.spots.get(id)!,
          x = rnd();
        if (x < 0.5) step(...Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => add(rnd() < 0.06 ? null : id)));
        else if (x < 0.85)
          step({ op: "set", id, pin: { x: Math.round(s.x + (rnd() - 0.5) * 900), y: Math.round(s.y + (rnd() - 0.5) * 700) } });
        else if (x < 0.92) step({ op: "set", id, parent: pick(ids) });
        else step({ op: "set", id, ...(rnd() < 0.5 ? { lift: 1 } : { state: pick(["dropped", "settled", ""] as const) }) });
      }
    }
  });

  test("a close-up of a branch someone put far away isn't a picture of the emptiness in between", async () => {
    const b = "faraway";
    write(b, "ask [q] Which?\n  [a] One\n    [a1] calm\n  [c] Two", me);
    drag(b, "a", 5000, 3000);
    const s = imageSize(readFileSync((await look(b, { at: "a" })).split("\n")[0]))!;
    expect(Math.max(s.w, s.h)).toBeLessThan(3000);
  }, 30000);
});

describe("the language", () => {
  test("an option that begins like an order is kept, or named as left out", async () => {
    const r = await put("prices", "What do we do about prices?\n  Raise prices\n  Lower prices\n  Leave them", me),
      words = [...r.board.things.values()].map((t) => t.text);
    expect(["Raise prices", "Lower prices"].filter((w) => !words.includes(w) && !r.text.includes(w))).toEqual([]);
  });
  test("what stands under a line that wasn't read doesn't land elsewhere, also when that line looked like a change", () => {
    const r = write("turn", "ask [g] What next?\n  Turn the list into a map\n    [d] it would show distance", me);
    expect(r.board.things.get("d")?.parent ?? "not written").not.toBe("g");
  });
  test("a sentence with a dash in it is a thought", () => {
    const r = write("dash", "Move fast -- the rest can wait\nLink rot -- old pages die\nMerge conflicts -- the usual price", me);
    expect(r.slips).toEqual([]);
    expect(r.board.things.size).toBe(3);
  });
  test("a shape is read after a ! and a [name] in any order, and with its colon too", () => {
    const t = write("colon", "! fact: The page is slow\n[s] so: We measure first\n[d] ! do Measure it", me).board.things;
    expect([...t.values()].map((x) => `${x.kind}: ${x.text}`)).toEqual([
      "fact: The page is slow",
      "so: We measure first",
      "do: Measure it",
    ]);
  });
  test("a ! in front of new words lifts, as it does everywhere else", () => {
    write("lift", "[a] One", me);
    expect(write("lift", "edit a: ! New words that matter", me).board.things.get("a")!.text).toBe("New words that matter");
  });

  describe("merge", () => {
    test("a settled answer stays settled, or the author is told that its question is open again", async () => {
      write("m1", "ask [q] Which look?\n  [a] Dots\n  [c] Points\nsettle a: picked on the board", me);
      const r = await put("m1", "merge a into c", me);
      expect(firmness(r.board).get("q")!.sure === "settled" || /\[q\]/.test(r.text)).toBe(true);
    });
    test("what was put to a person still is", () => {
      write("m2", "ask [a] Dots or lines? @robin\nask [c] Lines or dots?", me);
      expect(write("m2", "merge a into c", me).board.things.get("c")!.to).toBe("robin");
    });
    test("a picture goes along when the other has none", () => {
      write("m3", "[a] What it costs\n```table\nway | ms\none | 12\n```\n[c] The price", me);
      expect(write("m3", "merge a into c", me).board.things.get("c")!.body?.t).toBe("table");
    });
    test("a tie that says something isn't replaced by one that doesn't", () => {
      write("m4", "[a] Dots\n[c] Points\n[x] Speed\nlink c -- x: pays for\nlink a -- x", me);
      expect(write("m4", "merge a into c", me).board.links.find((l) => [l.from, l.to].sort().join() === "c,x")!.word).toBe("pays for");
    });
    test("the reason given for it is kept, or named as left out", async () => {
      write("m5", "[a] Dots\n[c] Points", me);
      const r = await put("m5", "merge a into c: they say the same", me);
      expect(r.text.includes("they say the same") || r.board.things.get("a")!.why.includes("they say the same")).toBe(true);
    });
  });

  test("what was merged is gone from the map, and nothing of it is lost", async () => {
    const b = "merged";
    write(b, "ask [q] Which look?\n  [a] Dots // they swell\n    [a1] calm\n  [c] Points | [x9]\n  [n] As [a] says, calm wins | [a]", me);
    const r = await put(b, "merge a into c: the same thing", me),
      t = r.board.things;
    expect(r.text).toContain("took in [a]: the same thing");
    expect(t.has("a")).toBe(false);
    expect([t.get("a1")!.parent, t.get("n")!.rests.join(), t.get("n")!.text]).toEqual(["c", "c", "As [c] says, calm wins"]);
    expect(t.get("c")!.was.at(-1)).toMatchObject({ text: "Dots // they swell", from: "a" });
    // (its name still finds it, and taking the merge back brings it back whole)
    expect(write(b, "raise a", me).touched).toEqual(["c"]);
    undo(b, me);
    undo(b, me);
    expect(things(b).get("a")!.text).toBe("Dots");
    expect(things(b).get("n")!.rests).toEqual(["a"]);
  });
  test("a person's own words that are merged into something go behind it whole, picture and all", () => {
    write("own", "[a] Dots", me);
    const body = { t: "image" as const, file: "x.png", w: 3, h: 2 };
    writeOps("own", [{ op: "add", id: "s", kind: "idea", text: "dots are the best", parent: null, body }], robin);
    const t = write("own", "merge s into a", me).board.things;
    expect([t.has("s"), t.get("a")!.text, t.get("a")!.body]).toEqual([false, "Dots", undefined]);
    expect(t.get("a")!.talk).toMatchObject([{ id: "s", by: "robin", text: "dots are the best", body }]);
  });
  test("what comes below a merge in the same write is not lost", () => {
    write("below", "[old] An idea\n[new] The same, better", me);
    const one = write("below", "merge old into new\nA fresh thought", me, { under: "old" });
    expect(one.slips).toEqual([]);
    expect([...one.board.things.values()].find((t) => t.text === "A fresh thought")!.parent).toBe("new");
    const two = write("below", "[y] We go with it\nso [x] We go with paper | [proof]\nfact [proof] It read best\nmerge x into y", me);
    expect(two.slips).toEqual([]);
    expect(two.board.things.get("y")!.rests).toEqual(["proof"]);
  });
  test("a closer look at a thing leaves out what's far off, whatever the order it was written in", async () => {
    const b = "wide";
    write(b, "[q] Middle\n  [far] Out there\n  [mid] In between\n  [near] Close by\n  [lost] On another shore", me);
    const at = (id: string, x: number) => ({ op: "set", id, pin: { x, y: 0 } }) as Op;
    writeOps(b, [at("q", 0), at("far", 1900), at("mid", 1000), at("near", 400), at("lost", 9000)], robin);
    const said = await look(b, { at: "q", out: join(home, "wide.png") });
    expect(said).toContain("[lost]");
    expect(said).not.toContain("[far]");
  });
  test("look --open needs a thing to open, and says so at once", async () => {
    write("opened", "[a] One // and more", me);
    const t = Date.now(),
      r = await board("opened", "look", "--open");
    expect(r.out).toContain("board look <name> --open");
    expect(Date.now() - t).toBeLessThan(5000);
  });
  test("a write says what a cited line says, and what it tied", async () => {
    const f = join(home, "notes.txt");
    writeFileSync(f, "first\nthe second line\n\n");
    const r = await put("cite", `[a] One | ${f}:2\n[c] Two | ${f}:3\nlink a -> c: feeds`, me);
    expect(r.text).toContain("[a] notes.txt:2 says: the second line");
    expect(r.text).toContain("[c] notes.txt:3 says: nothing");
    expect(r.text).toContain("tied: [a] → [c]: feeds");
  });
  test("a source named from memory holds nothing up until someone has opened it", () => {
    const b = "memory",
      u = "https://doi.org/10.1000/182",
      sure = (id: string) => firmness(load(b).board).get(id)!.sure,
      thin = () => standing(b, load(b).board, readLog(b).log, { people: [], since: null, mine: () => true });
    write(b, `ask [q] Does it help?\n  [a] It does | ${u}`, me, { shut: true });
    expect(sure("a")).toBe("said");
    expect(thin()).toContain("opened by nobody yet: [a]");
    // (copied from what the board says, it's still from memory; by someone who can open it, it counts, and from then on for everyone)
    write(b, `[c] So they say | ${u} (from memory)`, me, { under: "q" });
    expect(sure("c")).toBe("said");
    write(b, `edit a: | ${u}`, me);
    expect(sure("a")).toBe("backed");
    write(b, `[d] Again | ${u}`, me, { shut: true, under: "q" });
    expect(sure("d")).toBe("backed");
  });
  test("a question whose options were all dropped isn't one with nothing under it", () => {
    const b = "thin";
    write(b, "ask [q] Which look?\n  [a] Dots\n  [d] Lines\ndrop a: heavy\ndrop d: too thin", me);
    expect(standing(b, load(b).board, readLog(b).log, { people: [], since: null, mine: () => true })).not.toContain("nothing under it");
  });
  test("undoing a raise doesn't tell the agent to undo the decision before it", async () => {
    write("again", "[a] Dots\nsettle a: picked by hand", me);
    await board("again", "raise", "a");
    expect((await board("again", "undo")).out).not.toContain("Undo again");
  });
});

describe("what the tool hears about itself", () => {
  test("friction covers every board, and what was dealt with is gone from it", async () => {
    write("f1", "[a] One", me);
    write("f2", "[c] Two", me);
    await board("f1", "wish", "a map I can fold");
    await board("f2", "settle", "nothing-like-it");
    const all = (await board("f1", "friction")).out; // (--on names one board)
    expect(all).toContain("a map I can fold");
    expect(all).not.toContain("nothing-like-it");
    const every = async (...more: string[]) => {
      const p = Bun.spawn([process.execPath, "src/cli.ts", "friction", ...more], { stdout: "pipe", env: { ...process.env, BOARD: "" } });
      return new Response(p.stdout).text();
    };
    expect(await every()).toContain("a map I can fold");
    expect(await every()).toContain("on f2");
    await every("--done");
    expect(await every()).not.toContain("a map I can fold");
    expect(await every("--before")).toContain("a map I can fold");
  });
  test("any command answers --help", async () => {
    write("f3", "[a] One", me);
    expect((await board("f3", "undo", "--help")).out).toContain("LOOK");
    expect(things("f3").size).toBe(1);
  });
});

let server: ReturnType<typeof serve>,
  url = "";
beforeAll(() => {
  server = serve({ port: 0 });
  url = `http://127.0.0.1:${server.port}`;
});
afterAll(() => server.stop(true));
const SEED = "!! [store] Which store?\n  ! [sqlite] SQLite\n  ! [files] Plain files",
  PHONE = { width: 390, height: 844 };
const until = async (f: () => boolean, ms = 3000) => {
  const t = Date.now();
  while (!f() && Date.now() - t < ms) await Bun.sleep(30);
  return f();
};
const zoom = (p: Page) => p.evaluate(() => (window as any).board.cam.z as number),
  /** how well a thing can be seen: 0 when it's there and invisible */
  seen = (p: Page, id: string) =>
    p
      .locator(`[data-id="${id}"]`)
      .evaluate((e) => Math.min(+getComputedStyle(e).opacity, +getComputedStyle(e.querySelector(".in")!).opacity));
const scrub = (p: Page, n: number) =>
  p.locator("#time input").evaluate((e: HTMLInputElement, n) => {
    e.value = String(n);
    e.dispatchEvent(new Event("input", { bubbles: true }));
  }, n);

/** things whose place on the map is reckoned: each with something a page draws larger than plain letters */
const DRAWN: Record<string, string> = {
  "a settled thought": "[settled] Dots read best\nsettle settled",
  "words in backticks": "[ticks] `bun test test/unit` takes 1 s",
  "words that name another thing": "[mention] Like [plain] but moving",
  "arrows and emoji": "[arrows] Log → board → map → page → person\n[emoji] Fails on the phone 📱 and on iPad 📱",
  "code with tabs":
    '[tabs] The loop in Go\n```go\nfunc main() {\n\tfor _, x := range xs {\n\t\tif x.Dropped() {\n\t\t\tlog.Println("dropped", x)\n\t\t}\n\t}\n}\n```',
  "bars with longer names":
    "[bars] How long each takes\n```bars\nOpening the board on the phone over tailscale: 1200 ms\nReading: 12 ms\nEvery page tried once, out of sight, light and dark: 900 ms\n```",
  "a table that names things":
    "[table] What each costs\n```table\nWay | Cost | Seen in\n[plain] | 12 ms | [settled]\n[plain] | 40 ms | [ticks]\n```",
};

for (const [engine, launch] of engines)
  describe(engine, () => {
    let br: Browser;
    beforeAll(async () => {
      br = await launch();
    });
    afterAll(async () => {
      await br?.close();
    });

    describe("is drawn no larger than the room it was given", () => {
      let taller: Record<string, number> = {};
      beforeAll(async () => {
        const b = engine + "-drawn";
        write(b, "[plain] Calm wins over every heavy look so far\n" + Object.values(DRAWN).join("\n"), me);
        const p = await openIn(br, `${url}/${b}`);
        taller = await p.evaluate(() =>
          Object.fromEntries(
            [...document.querySelectorAll<HTMLElement>(".n")].map((e) => [
              e.dataset.id!,
              e.querySelector<HTMLElement>(".in")!.offsetHeight - (window as any).board.atlas.spots.get(e.dataset.id).h,
            ]),
          ),
        );
        await p.close();
      });
      for (const [what, lines] of Object.entries(DRAWN))
        test(what, () => {
          const ids = [...lines.matchAll(/^\[(\w+)\]/gm)].map((m) => m[1]).filter((i) => i !== "plain");
          expect(taller.plain).toBeLessThan(9);
          expect(ids.length).toBeGreaterThan(0);
          for (const i of ids) expect(taller[i]).toBeLessThan(9);
        });
    });

    for (const was of ["dot", "off"])
      test(`a table given to a thing that ${was === "dot" ? "was a dot" : "found no room for its words"} can be seen`, async () => {
        const b = engine + "-given-" + was;
        write(
          b,
          "! ask [q] What should the board feel like?\n" +
            BRANCHES.map(
              (n) =>
                `  [${n}] The one with ${n} and a few more words\n` +
                [1, 2, 3, 4, 5, 6, 7, 8]
                  .map(
                    (j) =>
                      `    ${was === "dot" ? "note " : ""}[${n}${j}] A thought about ${n}, said in one line, number ${j}\n      [${n}${j}a] and why`,
                  )
                  .join("\n"),
            ).join("\n"),
          me,
        );
        const p = await openIn(br, `${url}/${b}`);
        if (was === "off") await bring(p, "q", 720, 400, 0.3);
        await p.waitForTimeout(300);
        const id = await p.evaluate(
          (was) =>
            [...document.querySelectorAll<HTMLElement>(".n." + was)].find((e) => was === "dot" || !e.classList.contains("dot"))?.dataset.id,
          was,
        );
        expect(id).toBeDefined();
        write(b, `edit ${id}: Now with a table\n\`\`\`table\na | b\n1 | 2\n\`\`\``, me);
        await p.waitForSelector(`[data-id="${id}"] table`, { state: "attached" });
        await bring(p, id!, 600, 400, 1.3);
        await p.waitForTimeout(1200);
        const o = await seen(p, id!);
        await p.close();
        expect(o).toBeGreaterThan(0.9);
      });

    test("a page's canvas takes the board's colours, by name and as they're read, in the dark too", async () => {
      const b = engine + "-canvas";
      writeOps(
        b,
        [
          {
            op: "add",
            id: "c",
            kind: "show",
            text: "Two squares",
            parent: null,
            body: {
              t: "html",
              html: `<canvas width="20" height="10"></canvas><script>const c=document.querySelector("canvas"),g=c.getContext("2d");g.fillStyle="var(--ink)";g.fillRect(0,0,10,10);g.fillStyle=getComputedStyle(c).getPropertyValue("--ink");g.fillRect(10,0,10,10);document.title=[2,12].map(x=>[...g.getImageData(x,5,1,1).data].slice(0,3).join()).join(" ")</script>`,
            },
          },
        ],
        me,
      );
      const seen: string[] = [];
      for (const colorScheme of ["light", "dark"] as const) {
        const p = await br.newPage({ colorScheme });
        await p.goto(`${url}/x/${b}/c?live&anyway`);
        seen.push(await p.title());
        await p.close();
      }
      expect(seen).toEqual(["34,33,30 34,33,30", "233,231,226 233,231,226"]);
    });

    test("from afar nothing shows without what it hangs from", async () => {
      const b = engine + "-hangs";
      write(b, "!! ask [q] What should the board feel like?\n" + BRANCHES.map((n) => `  ! [${n}] The one with ${n}`).join("\n"), me);
      for (const n of BRANCHES)
        write(b, [1, 2, 3, 4, 5, 6].map((i) => `[${n}${i}] A thought about ${n} that takes a line, number ${i}`).join("\n"), me, {
          under: n,
        });
      write(
        b,
        BRANCHES.flatMap((n) => [1, 3, 5].map((i) => `under ${n}${i}\nso [${n}${i}a] So it stays quick\n  [${n}${i}c] and calm\n`)).join(
          "",
        ),
        me,
      );
      const p = await openIn(br, `${url}/${b}`),
        alone: string[] = [];
      for (const z of [0.3, 0.4, 0.5, 0.6]) {
        await bring(p, "q", 720, 400, z);
        await p.waitForTimeout(200);
        alone.push(
          ...(await p.evaluate((z) => {
            const el = (id: string) => document.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)!,
              hid = (e: HTMLElement) => /\b(off|dot)\b/.test(e.className);
            // (what stands high, is new or is someone's may)
            return [
              ...document.querySelectorAll<HTMLElement>(".n:not(.off):not(.dot):not(.t3):not(.t4):not(.new):not(.waiting):not(.yours)"),
            ]
              .filter((e) => {
                const up = (window as any).board.board.things.get(e.dataset.id).parent;
                return up && hid(el(up));
              })
              .map((e) => `${e.dataset.id} at ${z}`);
          }, z)),
        );
      }
      await p.close();
      expect(alone).toEqual([]);
    });

    test("someone turns the phone and turns it back: the board can still be read", async () => {
      const b = engine + "-turned";
      write(b, SIX + BRANCHES.map((n) => `move ${n}3 under ${n}1`).join("\n"), me);
      for (const n of BRANCHES)
        write(b, Array.from({ length: 8 }, (_, i) => `[${n}x${i}] One more about ${n}, said in one line, number ${i}`).join("\n"), me, {
          under: n,
        });
      const p = await openIn(br, `${url}/${b}`, PHONE);
      await p.waitForTimeout(300);
      const first = await zoom(p);
      await p.setViewportSize({ width: 844, height: 390 });
      await p.waitForTimeout(900);
      await p.setViewportSize(PHONE);
      await p.waitForTimeout(900);
      const z = await zoom(p);
      await p.close();
      expect(first).toBeGreaterThan(0.33);
      expect(z).toBeGreaterThan(0.33);
    });

    test("on the phone too, the field to answer in is in sight under a long table", async () => {
      const b = engine + "-long";
      write(
        b,
        "[tab] Every city\n```table\nCity | Rain\n" + Array.from({ length: 60 }, (_, i) => `City ${i} | ${i} mm`).join("\n") + "\n```",
        me,
      );
      const p = await openIn(br, `${url}/${b}`, PHONE);
      await bring(p, "tab", 180, 300, 0.8);
      await p.locator('[data-id="tab"] .w').dispatchEvent("click");
      await p.waitForSelector("#panel tbody tr");
      await p.waitForTimeout(200);
      const f = (await p.locator("#panel textarea").boundingBox())!,
        box = (await p.locator("#panel").boundingBox())!;
      await p.close();
      expect(f.y + f.height).toBeLessThanOrEqual(box.y + box.height);
    });

    test("someone drags a thing and takes it back at once: it is drawn where the map has it", async () => {
      const b = engine + "-atonce";
      write(b, SEED, me);
      const p = await openIn(br, `${url}/${b}`);
      await bring(p, "files", 600, 420);
      const a = (await p.locator('[data-id="files"] .w').boundingBox())!;
      await p.mouse.move(a.x + 5, a.y + 5);
      await p.mouse.down();
      await p.mouse.move(a.x + 200, a.y + 100, { steps: 6 });
      // (both are in the log before the page hears of either: it is told five times a second)
      await p.route("**/move", async (r) => {
        const s = await r.fetch();
        await p.evaluate(
          (b) => fetch(`/api/${b}/undo`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }),
          b,
        );
        await r.fulfill({ response: s });
      });
      await p.mouse.up();
      const back = await until(() => readLog(b).log.length === 3);
      await p.waitForTimeout(1200);
      const [drawn, spot] = await p.evaluate(() => {
        const s = (window as any).board.atlas.spots.get("files");
        return [
          document.querySelector<HTMLElement>('[data-id="files"]')!.style.transform,
          `translate(${s.x - s.w / 2}px, ${s.y - s.h / 2}px)`,
        ];
      });
      await p.close();
      expect(back).toBe(true);
      expect(drawn).toBe(spot);
    });

    describe("a picture as a spark", () => {
      // (a photo as a phone makes it: large, and with the place it was taken in its first bytes)
      const photo = async (p: Page, type = "image/jpeg") => {
        const l = await p.evaluate(async (type) => {
          const c = document.createElement("canvas");
          c.width = 3000;
          c.height = 2000;
          const g = c.getContext("2d")!;
          g.fillStyle = "#c33";
          g.fillRect(0, 0, 3000, 2000);
          const b = await new Promise<Blob | null>((r) => c.toBlob(r, type));
          return [...new Uint8Array(await b!.arrayBuffer())];
        }, type);
        const bytes = Buffer.from(l);
        if (type !== "image/jpeg") return bytes;
        const mark = Buffer.from("Exif\0\0GPS 25.0330 N, 121.5654 E"),
          head = Buffer.from([0xff, 0xe1, 0, mark.length + 2]);
        return Buffer.concat([bytes.subarray(0, 2), head, mark, bytes.subarray(2)]);
      };
      test("chosen on the phone: it goes along with the words, smaller, and without the place it was taken", async () => {
        const b = engine + "-photo";
        write(b, SEED, me);
        const p = await openIn(br, `${url}/${b}`, PHONE);
        await p.click("#plus");
        const [c] = await Promise.all([p.waitForEvent("filechooser"), p.click("#spark .pic1")]);
        await c.setFiles({ name: "IMG_1.jpg", mimeType: "image/jpeg", buffer: await photo(p) });
        await p.waitForSelector("#spark .along");
        await p.fill("#spark textarea", "a corner like this?");
        await p.click("#spark .go");
        await p.waitForSelector(".pic img");
        await p.close();
        const t = [...things(b).values()].at(-1)!,
          y = t.body as { t: "image"; file: string; w: number; h: number };
        expect([t.text, t.kind, y.t, y.w, y.h]).toEqual(["a corner like this?", "ask", "image", 1600, 1067]);
        expect(readFileSync(join(home, b, "files", y.file)).includes("GPS")).toBe(false);
      });
      test("without a word, under a thing: it goes with what is said about that thing", async () => {
        const b = engine + "-wordless";
        write(b, SEED, me);
        const p = await openIn(br, `${url}/${b}`);
        await bring(p, "files", 500, 400);
        await p.click('[data-id="files"] .w');
        const [c] = await Promise.all([p.waitForEvent("filechooser"), p.click("#panel .pic1")]);
        await c.setFiles({ name: "drawing.png", mimeType: "image/png", buffer: await photo(p, "image/png") });
        await p.waitForSelector("#panel .along");
        await p.click("#panel .go");
        await p.waitForSelector("#panel .talk img");
        // (tapped, it opens on the whole screen; nothing new is on the map)
        await p.click("#panel .talk img");
        await p.waitForSelector("#shown:not([hidden])");
        expect(await p.locator("#shown b").innerText()).toBe("A picture");
        await p.close();
        expect(
          things(b)
            .get("files")!
            .talk.map((s) => s.body?.t),
        ).toEqual(["image"]);
      });
      test("when the board can't be reached, words and picture are both still there, and go at the second try", async () => {
        const b = engine + "-again";
        write(b, SEED, me);
        const p = await openIn(br, `${url}/${b}`);
        await p.route("**/picture", (r) => r.abort());
        await p.click("#plus");
        const [c] = await Promise.all([p.waitForEvent("filechooser"), p.click("#spark .pic1")]);
        await c.setFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer: await photo(p) });
        await p.waitForSelector("#spark .along");
        await p.fill("#spark textarea", "look");
        await p.click("#spark .go");
        await p.waitForFunction(() => document.querySelector("#spark span")!.textContent!.includes("can't be reached"));
        expect(await p.locator("#spark .along").count()).toBe(1);
        expect(await p.inputValue("#spark textarea")).toBe("look");
        await p.unroute("**/picture");
        await p.click("#spark .go");
        await p.waitForSelector(".pic img");
        await p.close();
        expect([...things(b).values()].at(-1)!.body?.t).toBe("image");
      });
      // (chosen for the spark box, or for the thing that's open)
      const choose = async (p: Page, where: "#spark" | "#panel", buffer: Buffer) => {
        const [c] = await Promise.all([p.waitForEvent("filechooser"), p.click(where + " .pic1")]);
        await c.setFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer });
      };
      const held = () => {
        let go!: () => void;
        const until = new Promise<void>((r) => (go = r));
        return { until, go };
      };
      test("one that fails after the panel was closed waits at its thing, not at another", async () => {
        const b = engine + "-waits";
        write(b, SEED, me);
        const p = await openIn(br, `${url}/${b}`),
          h = held();
        await p.route("**/picture", async (r) => (await h.until, r.abort()));
        await bring(p, "files", 500, 400);
        await p.click('[data-id="files"] .w');
        await choose(p, "#panel", await photo(p));
        await p.waitForSelector("#panel .along");
        await p.fill("#panel textarea", "like this");
        await p.click("#panel .go");
        await p.click('[data-id="sqlite"] .w');
        h.go();
        await p.waitForFunction(() => !document.querySelector<HTMLElement>("#hint")!.hidden);
        expect(await p.locator("#panel .along").count()).toBe(0);
        await p.click('[data-id="files"] .w');
        expect([await p.locator("#panel .along").count(), await p.inputValue("#panel textarea")]).toEqual([1, "like this"]);
        await p.unroute("**/picture");
        await p.click("#panel .go");
        await p.waitForSelector("#panel .talk img");
        await p.close();
        expect(
          things(b)
            .get("files")!
            .talk.map((s) => [s.text, s.body?.t]),
        ).toEqual([["like this", "image"]]);
      });
      test("one chosen while another send is under way is still there when that send fails", async () => {
        const b = engine + "-both";
        write(b, SEED, me);
        const p = await openIn(br, `${url}/${b}`),
          h = held();
        await p.route("**/spark", async (r) => (await h.until, r.abort()));
        await p.click("#plus");
        await p.fill("#spark textarea", "first words");
        await p.click("#spark .go");
        await choose(p, "#spark", await photo(p));
        await p.waitForSelector("#spark .along");
        h.go();
        await p.waitForFunction(() => document.querySelector("#spark span")!.textContent!.includes("can't be reached"));
        expect([await p.locator("#spark .along").count(), await p.inputValue("#spark textarea")]).toEqual([1, "first words"]);
        await p.close();
      });
      test("while one is on its way, a page does not take on its newer self", async () => {
        const b = engine + "-midway";
        write(b, SEED, me);
        let own = serve({ port: 0 });
        const port = own.port!,
          p = await openIn(br, `http://127.0.0.1:${port}/${b}`),
          h = held();
        await p.route("**/picture", async (r) => (await h.until, r.continue()));
        await p.click("#plus");
        await choose(p, "#spark", await photo(p));
        await p.waitForSelector("#spark .along");
        await p.click("#spark .go");
        await p.click("#spark .no");
        await p.evaluate(() => ((window as any).old = true));
        own.stop(true);
        process.env.BOARD_VERSION = "newer-still";
        try {
          own = serve({ port });
          await p.waitForTimeout(6000);
          expect(await p.evaluate(() => (window as any).old === true)).toBe(true);
          h.go();
          expect(await until(() => [...things(b).values()].some((t) => t.body?.t === "image"))).toBe(true);
          await p.waitForFunction(() => !(window as any).old, undefined, { timeout: 9000 });
        } finally {
          delete process.env.BOARD_VERSION;
          await p.close();
          own.stop(true);
        }
      });
      test("words pasted with a picture of themselves go into the field as words", async () => {
        const b = engine + "-cells";
        write(b, SEED, me);
        const p = await openIn(br, `${url}/${b}`);
        await p.click("#plus");
        const paste = (words: boolean) =>
          p.evaluate(async (words) => {
            const c = document.createElement("canvas");
            c.width = c.height = 40;
            const f = await new Promise<Blob>((r) => c.toBlob((x) => r(x!), "image/png")),
              d = new DataTransfer();
            d.items.add(new File([f], "cells.png", { type: "image/png" }));
            if (words) d.setData("text/plain", "a\tb");
            const e = new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true });
            document.querySelector("#spark textarea")!.dispatchEvent(e);
            return e.defaultPrevented;
          }, words);
        expect(await paste(true)).toBe(false);
        expect(await p.locator("#spark .along").count()).toBe(0);
        expect(await paste(false)).toBe(true);
        await p.waitForSelector("#spark .along");
        await p.close();
      });
      test("words and a picture waiting at a thing that is merged go along to the other", async () => {
        const b = engine + "-moved";
        write(b, SEED, me);
        const p = await openIn(br, `${url}/${b}`);
        await bring(p, "files", 500, 400);
        await p.click('[data-id="files"] .w');
        await p.fill("#panel textarea", "half an answer");
        await choose(p, "#panel", await photo(p));
        await p.waitForSelector("#panel .along");
        await p.keyboard.press("Escape");
        write(b, "merge files into sqlite", me);
        await p.waitForFunction(() => !document.querySelector('[data-id="files"]'));
        await p.click('[data-id="sqlite"] .w');
        expect([await p.locator("#panel .along").count(), await p.inputValue("#panel textarea")]).toEqual([1, "half an answer"]);
        // (and when it's the one that is open)
        write(b, "[third] A third\nmerge sqlite into third", me);
        await p.waitForFunction(() => !document.querySelector('[data-id="sqlite"]'));
        expect([await p.locator("#panel .along").count(), await p.inputValue("#panel textarea")]).toEqual([1, "half an answer"]);
        await p.close();
      });
      test("a file that isn't a picture is refused, by the page and by the server", async () => {
        const b = engine + "-notone";
        write(b, SEED, me);
        const p = await openIn(br, `${url}/${b}`);
        await p.click("#plus");
        const [c] = await Promise.all([p.waitForEvent("filechooser"), p.click("#spark .pic1")]);
        await c.setFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from("<script>alert(1)</script>") });
        await p.waitForFunction(() => !document.querySelector<HTMLElement>("#hint")!.hidden);
        const answers = await p.evaluate(async (b) => {
          const post = (what: string, type: string, body: string) =>
            fetch(`/api/${b}/${what}`, { method: "POST", headers: { "content-type": type }, body }).then((r) => r.status);
          return [
            await post("picture", "image/png", "<svg onload=alert(1)>"),
            await post("picture", "text/html", "<p>"),
            await post("spark", "application/json", JSON.stringify({ text: "x", picture: "../log.jsonl" })),
            await post("spark", "application/json", JSON.stringify({ text: "x", picture: "nothere.png" })),
          ];
        }, b);
        await p.close();
        expect(answers).toEqual([400, 415, 400, 400]);
        expect(things(b).size).toBe(3);
      });
    });

    test("with the whole of a big map in view, high words leave a page beside them to be seen", async () => {
      const b = engine + "-beside",
        page = "```html 360x420\n<body style='background:#fff'><p>all of this is to be read\n```",
        some = (n: string, k: number) =>
          Array.from(
            { length: k },
            (_, i) => `    ! [${n}${i}] ${["A line that says something", "What nobody asked for until now"][i % 2]} ${n}${i}`,
          ).join("\n");
      write(
        b,
        `!!! [mid] What should a board take?\n  !! [one] What nobody does yet\n${some("a", 2)}\n    !! [says] A board that says what no longer stands\n      try [p1] Take a source away\n${page}\n${some("b", 9)}\n  !! [two] What is worth taking\n${some("c", 2)}\n    !! [few] A few high points, most things low\n      try [p2] Find three things\n${page}\n${some("d", 9)}\n  !! [three] Canvases that agents drive\n${some("e", 9)}\n  !! [four] Canvases made for people\n${some("f", 9)}`,
        me,
      );
      for (const size of [PHONE, { width: 1100, height: 700 }]) {
        const p = await openIn(br, `${url}/${b}`, size);
        await p.waitForTimeout(700);
        const [pages, covered] = await p.evaluate(() => {
          const pics = [...document.querySelectorAll<HTMLElement>(".n.has .page")].map((e) => e.getBoundingClientRect());
          return [
            pics.length,
            [...document.querySelectorAll<HTMLElement>(".n:not(.has):not(.off):not(.dot) > .in")].flatMap((e) => {
              const r = e.getBoundingClientRect();
              return pics.flatMap((q) => {
                const w = Math.min(r.right, q.right) - Math.max(r.left, q.left),
                  h = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
                return w > 10 && h > 0 ? [`${e.parentElement!.dataset.id}: ${Math.round(w)} of ${Math.round(q.width)}`] : [];
              });
            }),
          ] as const;
        });
        await p.close();
        expect(pages).toBe(2);
        expect(covered).toEqual([]);
      }
    });

    test("on a phone the bar gives way in the board's name, and nowhere else", async () => {
      const b = engine + "-a-board-with-a-long-name";
      write(b, "!! [q] Which one? @robin\n[r] Another? @robin\nask [s] A third? @robin", me);
      for (const width of [390, 320]) {
        const p = await openIn(br, `${url}/${b}`, { width, height: 760 });
        await p.evaluate(() => document.querySelector("#bar")!.classList.add("heard"));
        write(b, `[new${width}] New here`, me);
        await p.waitForFunction(() => !!document.querySelector<HTMLElement>("#fresh")!.offsetWidth);
        const wrong = await p.evaluate(() => {
          const bar = document.querySelector("#bar")!.getBoundingClientRect();
          return [...document.querySelectorAll<HTMLElement>("#bar button")]
            .filter((e) => e.offsetWidth)
            .flatMap((e) => {
              const r = e.getBoundingClientRect();
              return (e.id !== "name" && e.scrollWidth > e.clientWidth) || r.right > bar.right || r.width < 38 ? [e.id] : [];
            });
        });
        await p.close();
        expect(wrong).toEqual([]);
      }
    });

    test("on a phone the mark of what is new stands beside the words, not on them", async () => {
      const b = engine + "-news";
      write(b, "!!! [mid] The middle of it all\n  [a] One way to go\n  [c] Another way to go\n  [d] A third way\n  [e] A fourth way", me);
      const p = await openIn(br, `${url}/${b}`, PHONE);
      await p.waitForTimeout(500);
      write(b, "under a\n[n1] Something new here\nunder c\n[n2] And new over there\nunder d\n[n3] New on this side", me);
      await p.waitForFunction(() => document.querySelectorAll(".n.new").length === 3);
      await p.waitForTimeout(700);
      const on = await p.evaluate(
        () =>
          [...document.querySelectorAll<HTMLElement>(".n.new:not(.dot)")].filter((e) => {
            const w = e.querySelector<HTMLElement>(".w")!,
              c = getComputedStyle(w, "::before"),
              end = parseFloat(c.marginLeft) + parseFloat(c.width),
              r = document.createRange();
            r.selectNodeContents(w);
            // (the dot ends before the words begin, and they begin where they would without it)
            return (
              c.content === "none" || !(end < -3) || Math.abs(end + parseFloat(c.marginRight)) > 0.1 || r.getClientRects().length === 0
            );
          }).length,
      );
      await p.close();
      expect(on).toBe(0);
    });

    test("from afar nothing new is written over a picture: it is a dot where it stands, and a tap on the dot opens it", async () => {
      const b = engine + "-afar",
        pic = (n: string, w: number, h: number) => {
          const f = join(home, `${n}.png`),
            png = Buffer.alloc(33);
          png.writeUInt32BE(0x89504e47, 0);
          png.writeUInt32BE(w, 16);
          png.writeUInt32BE(h, 20);
          writeFileSync(f, png);
          return f;
        },
        one = pic(engine + "one", 500, 460),
        wide = pic(engine + "wide", 1456, 480),
        tall = pic(engine + "tall", 360, 480);
      write(
        b,
        `!!! [next] What should it do\n  so [mine] It starts at home\n  [quick] Quicker on a phone\n  [play] More to play with\n    try [moves] Three moves | ${wide}\n  [worn] It is worn there`,
        me,
      );
      write(b, `! [refs] Five figures worth looking at\n  try [today] As it looks today | ${wide}\n  try [memo] All five | ${tall}`, me);
      write(b, ["a", "b", "c", "d", "e"].map((x) => `[${x}] Somebody known, for the ${x} | ${one} 200`).join("\n"), me, { under: "refs" });
      const p = await openIn(br, `${url}/${b}`, { width: 932, height: 630 });
      await p.waitForTimeout(400);
      write(
        b,
        "[dom] An address of its own for it\n  do [t1] Look up all three at a registrar\n  against [t2] It is also a town in Ivory Coast\n  fact [t3] One was free on 26 December\n  [t4] The short one, if it can be had",
        me,
      );
      write(b, "for [w1] One figure, and not copies that drift\nagainst [w2] It touches a room that is used every day", me, {
        under: "worn",
      });
      write(b, "against [q1] It looks good on a phone as it is", me, { under: "quick" });
      await p.waitForFunction(() => document.querySelectorAll(".n.new").length >= 8);
      let dots = 0;
      for (const z of [0.5, 0.4, 0.32, 0.26]) {
        await p.evaluate((z) => {
          const { cam, place } = (window as any).board;
          Object.assign(cam, { x: 466, y: 300, z });
          place(false, true);
        }, z);
        await p.waitForTimeout(350);
        const r = await p.evaluate(() => {
          const pics = [...document.querySelectorAll<HTMLElement>(".n .fig")].map((e) => e.getBoundingClientRect()),
            small = document.querySelectorAll(".n.new.dot:not(.off, .row)").length,
            on = [...document.querySelectorAll<HTMLElement>(".n.new:not(.off, .dot, .row, .has, .t2, .t3, .t4) .w")].filter((w) => {
              const a = w.getBoundingClientRect();
              return pics.some(
                (q) =>
                  Math.min(a.right, q.right) - Math.max(a.left, q.left) > 8 && Math.min(a.bottom, q.bottom) - Math.max(a.top, q.top) > 8,
              );
            });
          return { small, on: on.map((w) => w.textContent) };
        });
        expect(r.on).toEqual([]);
        dots = Math.max(dots, r.small);
        if (!r.small) continue;
        const at = await p.evaluate(() => {
          for (const n of document.querySelectorAll<HTMLElement>(".n.new.dot:not(.off, .row)")) {
            const b = n.getBoundingClientRect(),
              s = getComputedStyle(n).getPropertyValue("--at"),
              x = s.includes("100%")
                ? b.right - 6 * (window as any).board.cam.z
                : s.includes("%")
                  ? b.x + b.width / 2
                  : b.x + 6 * (window as any).board.cam.z;
            if (x > 5 && x < innerWidth - 5 && b.y > 5 && b.y < innerHeight - 90) return { id: n.dataset.id, x, y: b.y + b.height / 2 };
          }
          return null;
        });
        if (!at) continue;
        await p.mouse.click(at.x, at.y);
        await p.waitForFunction((id) => document.querySelector(".n.sel")?.getAttribute("data-id") === id, at.id);
        await p.keyboard.press("Escape");
        await p.waitForTimeout(500);
      }
      await p.close();
      expect(dots).toBeGreaterThan(0);
    });

    test("a page left open takes on its newer self, where they were, and never while they write", async () => {
      const b = engine + "-newer";
      write(b, SEED, me);
      let own = serve({ port: 0 });
      const port = own.port!,
        p = await openIn(br, `http://127.0.0.1:${port}/${b}`);
      await bring(p, "files", 500, 300, 0.9);
      await p.click('[data-id="files"] .w');
      await p.fill("#panel textarea", "half a thought");
      const cam = () => p.evaluate(() => JSON.stringify((window as any).board.cam));
      const was = await cam();
      await p.evaluate(() => ((window as any).old = true));
      const isOld = () => p.evaluate(() => (window as any).old === true).catch(() => true);
      own.stop(true);
      process.env.BOARD_VERSION = "newer";
      try {
        own = serve({ port });
        await p.waitForTimeout(5500);
        expect(await isOld()).toBe(true);
        await p.keyboard.press("Escape");
        await p.waitForFunction(() => !(window as any).old && !!document.querySelector(".n"), undefined, { timeout: 8000 });
        await p.waitForTimeout(400);
        expect(await cam()).toBe(was);
        await p.click('[data-id="files"] .w');
        expect(await p.inputValue("#panel textarea")).toBe("half a thought");
      } finally {
        delete process.env.BOARD_VERSION;
        await p.close();
        own.stop(true);
      }
    });

    describe("looking back", () => {
      test("to before a thing someone had begun to answer: their words stay with it, and nobody says it was taken back", async () => {
        const b = engine + "-draft";
        write(b, SEED, me);
        write(b, "[mem] In memory", me, { under: "store" });
        const p = await openIn(br, `${url}/${b}`);
        await bring(p, "mem", 600, 400);
        await p.click('[data-id="mem"] .w');
        await p.fill("#panel textarea", "half an answer");
        await p.keyboard.press("Escape");
        await p.click("#replay");
        await bring(p, "mem", 600, 400);
        await p.click('[data-id="mem"] .w');
        await scrub(p, 1);
        await p.waitForTimeout(200);
        const said = (await p.locator("#spark").isVisible()) ? await p.locator("#spark span").innerText() : "";
        if (said) await p.click("#spark .no");
        await p.click("#now");
        await bring(p, "mem", 600, 400);
        await p.click('[data-id="mem"] .w');
        const words = await p.inputValue("#panel textarea");
        await p.close();
        expect([said, words]).toEqual(["", "half an answer"]);
      });

      test("and back to now with a thing open: it can be answered again", async () => {
        const b = engine + "-panel";
        write(b, SEED, me);
        const p = await openIn(br, `${url}/${b}`);
        await p.click("#replay");
        await bring(p, "files", 600, 400);
        await p.click('[data-id="files"] .w');
        await p.click("#now");
        await p.waitForTimeout(300);
        const open = await p.locator("#panel").isVisible(),
          field = await p.locator("#panel textarea").isVisible(),
          buttons = await p.locator("#panel .acts").isVisible();
        await p.close();
        expect([field, buttons]).toEqual([open, open]);
      });

      test("while an agent writes: afterwards it counts as new", async () => {
        const b = engine + "-meanwhile";
        write(b, SEED, me);
        const p = await openIn(br, `${url}/${b}`);
        await p.click("#replay");
        write(b, "[while] Written while someone looks back", me, { under: "store" });
        await p.waitForFunction(() => document.querySelector<HTMLInputElement>("#time input")!.max === "2");
        await p.click("#now");
        await p.waitForSelector('[data-id="while"]', { state: "attached" });
        const n = (await p.locator("#fresh").isVisible()) ? await p.locator("#fresh").innerText() : "nothing new";
        await p.close();
        expect(n).toBe("1 new");
      });

      test("⌘Z doesn't take something back behind someone's back", async () => {
        const b = engine + "-behind";
        write(b, SEED, me);
        writeOps(b, [{ op: "set", id: "files", lift: 2 }], robin);
        const p = await openIn(br, `${url}/${b}`);
        await p.click("#replay");
        await p.keyboard.press("Meta+z");
        await p.waitForTimeout(600);
        const took = readLog(b).log.length > 2,
          stillBack = await p.locator("#time").isVisible();
        await p.close();
        expect(took && stillBack).toBe(false);
      });
    });
  });
