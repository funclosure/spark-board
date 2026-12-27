import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createSocket } from "node:dgram";
import { createServer, type AddressInfo } from "node:net";
import type { Browser } from "playwright-core";
import { bring, engines, me, openIn, within } from "./help.ts";
import { serve } from "../../src/server.ts";
import { load, write } from "../../src/store.ts";

let server: ReturnType<typeof serve>,
  url = "";
beforeAll(() => {
  server = serve({ port: 0 });
  url = `http://127.0.0.1:${server.port}`;
});
afterAll(() => server.stop(true));
const page = (id: string, html: string) => `try [${id}] A page to try\n  \`\`\`html 300x200\n  ${html}\n  \`\`\``;

for (const [engine, launch] of engines)
  describe(engine, () => {
    const run = async (b: string, id: string, html: string, f: (p: Awaited<ReturnType<typeof openIn>>) => Promise<void>) => {
      const br: Browser = await launch();
      try {
        write(b, page(id, html) + "\n[other] Something else", me);
        const p = await openIn(br, `${url}/${b}`);
        await bring(p, id, 300, 300);
        await p.click(`[data-fig="${id}"]`);
        for (let i = 0; i < 100 && !p.frames().some((x) => x.url().includes("live")); i++) await p.waitForTimeout(50);
        await p.waitForTimeout(300);
        await f(p);
      } finally {
        await within(br.close(), 4000);
      }
    };

    test("a running page can't take the keyboard: what is typed goes where someone clicked", async () => {
      await run(
        engine + "-focus",
        "grab",
        `<input id=i><script>setInterval(()=>{window.focus();document.getElementById("i").focus()},30)</script>`,
        async (p) => {
          const got = () =>
            p
              .frames()
              .find((f) => f.url().includes("live"))!
              .locator("#i")
              .inputValue();
          const f = (await p.locator('[data-fig="grab"]').boundingBox())!;
          await p.mouse.click(f.x + 200, f.y + 150);
          await p.waitForTimeout(100);
          await p.click("#panel textarea");
          await p.keyboard.type("add this", { delay: 20 });
          const added = await p.inputValue("#panel textarea"),
            took = await got();
          await p.keyboard.press("Escape");
          await p.waitForFunction(() => !document.querySelector(".page.live"));
          // (nor one that only runs because the mouse rests on it while someone writes)
          await p.click("#plus");
          await p.mouse.move(f.x + 200, f.y + 40);
          await p.waitForSelector(".page.peek iframe");
          await p.waitForTimeout(200);
          await p.keyboard.type("a spark for you", { delay: 20 });
          expect([added, took, await p.inputValue("#spark textarea"), await got()]).toEqual(["add this", "", "a spark for you", ""]);
        },
      );
    });

    // (desktop Chrome runs the frame in a process of its own and holds; Safari and the iPhone don't)
    if (engine === "webkit")
      test("a page that never stops doesn't freeze the board", async () => {
        await run(engine + "-loop", "spin", `<p>x</p><script>setTimeout(()=>{while(true){}},100)</script>`, async (p) => {
          expect(
            await within(
              p.evaluate(() => new Promise<string>((r) => requestAnimationFrame(() => r("alive")))),
              5000,
            ),
          ).toBe("alive");
        });
      }, 30000);

    test("a running page has no way out: WebRTC, and opening a connection ahead of time", async () => {
      const reached: string[] = [],
        udp = createSocket("udp4"),
        tcp = createServer((c) => {
          reached.push("preconnect");
          c.on("error", () => {});
          c.destroy();
        });
      udp.on("message", () => reached.push("webrtc"));
      await new Promise<void>((r) => udp.bind(0, "127.0.0.1", () => r()));
      await new Promise<void>((r) => tcp.listen(0, "127.0.0.1", () => r()));
      await run(
        engine + "-out",
        "leak",
        `<link rel="preconnect" href="http://127.0.0.1:${(tcp.address() as AddressInfo).port}"><script>p=new RTCPeerConnection({iceServers:[{urls:"stun:127.0.0.1:${udp.address().port}"}]});p.createDataChannel("x");p.createOffer().then(o=>p.setLocalDescription(o))</script>`,
        async (p) => {
          await p.waitForTimeout(800);
        },
      );
      udp.close();
      tcp.close();
      expect([...new Set(reached)]).toEqual([]);
    });

    test("nor through a frame it makes for itself, in the open or in a shadow", async () => {
      const reached: string[] = [],
        udp = createSocket("udp4");
      udp.on("message", () => reached.push("webrtc"));
      await new Promise<void>((r) => udp.bind(0, "127.0.0.1", () => r()));
      const call = `p=new RTCPeerConnection({iceServers:[{urls:"stun:127.0.0.1:${udp.address().port}"}]});p.createDataChannel("x");p.createOffer().then(o=>p.setLocalDescription(o))`;
      await run(
        engine + "-nest",
        "nest",
        `<div id=d></div><div id=h></div><script>const doc="<scr"+"ipt>${call.replace(/"/g, '\\"')}</scr"+"ipt>";const add=(to)=>{const f=document.createElement("iframe");f.srcdoc=doc;to.append(f);try{const w=f.contentWindow;const p=new w.RTCPeerConnection({iceServers:[{urls:"stun:127.0.0.1:${udp.address().port}"}]});p.createDataChannel("x");p.createOffer().then(o=>p.setLocalDescription(o))}catch{}};add(d);add(h.attachShadow({mode:"closed"}))</script>`,
        async (p) => {
          await p.waitForTimeout(900);
        },
      );
      udp.close();
      expect([...new Set(reached)]).toEqual([]);
    });

    test("hostile words stay words: in thoughts, names, links, sources, authors", async () => {
      const x = `"><img src=x onerror="document.title='owned'">`,
        b = engine + "-words",
        evil = { by: `<img/src=x/onerror=document.title='owned'>` };
      const r = write(
        b,
        `[top] ${x} **${x}** \`${x}\` [${"<svg/onload=alert(1)>"}]\n  [<svg/onload=alert(1)>] named like a tag\n  [__proto__] proto\n  [constructor] ctor\n  [a"onmouseover="alert(1)] quoted\n  fact a link | javascript:alert(1)\n  fact b link | https://x.example/"onmouseover="alert(1)\n  fact c https://x.example/"onmouseover="alert(1)//&quot; and javascript:alert(1)\n  [../../x] path [__proto__] [constructor]\n  show [tb] table\n    \`\`\`table\n    ${x} | b\n    <script>document.title='owned'</script> | 1\n    \`\`\`\n  show [br] bars\n    \`\`\`bars\n    ${x}: 12 <img src=x onerror=alert(1)>\n    \`\`\`\nlink __proto__ -- constructor: ${x}`,
        evil,
      );
      expect(r.slips).toEqual([]);
      const br = await launch();
      try {
        const p = await openIn(br, `${url}/${b}`);
        let alerts = 0;
        p.on("dialog", (d) => {
          alerts++;
          void d.dismiss();
        });
        for (const id of r.made) {
          await p.evaluate(
            (i) =>
              (document.querySelector(`[data-id="${CSS.escape(i)}"]`) as HTMLElement)
                .querySelector<HTMLElement>(".w")!
                .dispatchEvent(new MouseEvent("click", { bubbles: true })),
            id,
          );
          await p.waitForTimeout(40);
        }
        await p.keyboard.press("/");
        await p.waitForTimeout(200);
        expect(await p.title()).toBe(b + " · Board");
        expect(alerts).toBe(0);
        expect(
          await p.evaluate(() => document.querySelectorAll("img[onerror],[onmouseover],svg[onload],a[href^='javascript']").length),
        ).toBe(0);
        expect(p.errors).toEqual([]);
      } finally {
        await br.close();
      }
    });

    test("the reasons a page gives to leave are refused: top, popups, downloads, dialogs, history", async () => {
      await run(
        engine + "-leave",
        "go",
        `<a id=a href="/x" target=_top>a</a><a id=b href="/x" target=_blank>b</a><a id=c href="data:,x" download=x.exe>c</a><script>setTimeout(()=>{for(const x of [a,b,c])x.click();try{alert(1)}catch{}try{top.location="/x"}catch{}try{history.pushState({},"","#1")}catch{}open("/x")},50)</script>`,
        async (p) => {
          let odd = 0;
          for (const e of ["download", "popup", "dialog"] as const)
            p.on(e as "popup", () => {
              odd++;
            });
          await p
            .frames()
            .find((f) => f.url().includes("live"))!
            .locator("#b")
            .click();
          await p.waitForTimeout(500);
          expect(odd).toBe(0);
          expect(p.context().pages().length).toBe(1);
          expect(p.url()).toBe(`${url}/${engine}-leave`);
        },
      );
    });
  });
