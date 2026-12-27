// Little pages when there is no server to give them out: each in a frame of its own that can reach nothing, neither the network nor the board.
import { figure } from "../../src/figure.ts";
import { MOST } from "../../src/map.ts";

const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">`,
  /** light or dark as the board is, whatever the computer says. What it was before is noted beside it, so it can be turned again */
  toned = (s: string, dark: boolean) =>
    s
      .replace(
        /@media\s*(?:\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)|(?:not )?all\/\*(dark|light)\*\/)/g,
        (_, a, b) => `@media ${((a ?? b) === "dark") === dark ? "" : "not "}all/*${a ?? b}*/`,
      )
      .replace(/color-scheme\s*:\s*(?:light dark|(?:light|dark)\/\*both\*\/)/g, `color-scheme:${dark ? "dark" : "light"}/*both*/`),
  doc = (html: string, live: boolean, dark: boolean, first = "") =>
    toned(figure(html, live), dark).replace('<meta charset="utf-8">', `<meta charset="utf-8">${CSP}${first}`);

// ---- one that never comes to rest may take the board with it, where both run in one process. A page that starts leaves a mark, and takes it
// away when it has come to rest: a mark still there when the board opens again says which one it was.
const MARK = "board:running",
  read = (k: string): string[] => {
    try {
      return JSON.parse(localStorage.getItem(k) ?? "[]");
    } catch {
      return [];
    }
  },
  write = (k: string, l: string[]) => {
    try {
      l.length ? localStorage.setItem(k, JSON.stringify(l)) : localStorage.removeItem(k);
    } catch {}
  },
  hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36) + s.length,
  stuck = new Set([...read(MARK), ...read("board:stuck")]);
write("board:stuck", [...stuck].slice(-50));
write(MARK, []);
let running: string[] = [];
const started = (k: string) => write(MARK, (running = [...running, k])),
  rested = (k: string) => write(MARK, (running = running.filter((x) => x !== k)));
addEventListener("pagehide", () => write(MARK, []));
const REST = `<script>addEventListener("load",()=>setTimeout(()=>parent.postMessage({rested:1},"*"),700));document.currentScript.remove()</script>`,
  STUCK = `<style>body{display:grid;place-content:center;justify-items:center;min-height:100vh;padding:16px;text-align:center;color:var(--soft)}button{color:var(--accent);background:none;border:0;cursor:pointer}</style><p style="margin:0 0 6px">This page never comes to rest, so it isn't running.</p><button onclick='parent.postMessage({anyway:1},"*")'>Run it anyway</button>`;

const LEFT = `<style>body{display:grid;place-content:center;min-height:100vh;padding:16px;text-align:center;color:var(--soft)}</style><p>This page stopped answering, or tried to go somewhere else, so it isn't running.</p>`;

/** the page each frame was given last: what is heard of an earlier one no longer counts */
const given = new WeakMap<HTMLIFrameElement, object>();
/** Fill a frame with a page: running, or only as it is written */
export function sealed(f: HTMLIFrameElement, html: string, live: boolean, dark: boolean) {
  const k = hash(html),
    held = live && stuck.has(k),
    me = {},
    fill = (s: string) => {
      given.set(f, me);
      f.srcdoc = s;
    };
  if (!live) return fill(doc(html, false, dark));
  let loads = 0,
    calm = held;
  // (it can't be kept from trying to go to another address, but it is stopped when it does)
  const over = () => {
      forget();
      rested(k);
      f.srcdoc = doc(LEFT, false, dark);
    },
    load = () => {
      if (given.get(f) !== me) return forget();
      if (++loads > 1) return over();
      setTimeout(() => given.get(f) === me && !calm && f.isConnected && over(), 3500);
    },
    hear = (e: MessageEvent) => {
      if (given.get(f) !== me) return forget();
      if (e.source !== f.contentWindow) return;
      if (e.data?.rested) {
        calm = true;
        rested(k);
      }
      if (e.data?.anyway && held) {
        forget();
        stuck.delete(k);
        write("board:stuck", [...stuck]);
        sealed(f, html, live, dark);
      }
    },
    forget = () => {
      removeEventListener("message", hear);
      f.removeEventListener("load", load);
    };
  addEventListener("message", hear);
  f.addEventListener("load", load);
  if (!held) started(k);
  fill(held ? doc(STUCK, true, dark) : doc(html, true, dark, REST));
}

/** What runs inside a page that is tried out: it notes what goes wrong, takes a picture of itself, and presses what can be pressed. */
const TRIAL = `<script>(()=>{const wrong=[],P=parent;let during="";const add=m=>{m=during+String(m).slice(0,200);if(!wrong.includes(m)&&wrong.length<12)wrong.push(m)};
addEventListener("error",e=>add(e.message||"something in it doesn't load"),true);addEventListener("unhandledrejection",e=>add(e.reason&&e.reason.message||e.reason));
const say=console.error;console.error=(...a)=>{add(a.join(" "));say.apply(console,a)};
const pose=()=>{const d=document.documentElement.cloneNode(true),was=[...document.querySelectorAll("canvas")];
[...d.querySelectorAll("canvas")].forEach((c,i)=>{const m=document.createElement("img"),o=was[i];for(const t of c.attributes)if(!/^(width|height)$/.test(t.name))m.setAttribute(t.name,t.value);m.src=o.toDataURL();m.style.width=o.offsetWidth+"px";m.style.height=o.offsetHeight+"px";c.replaceWith(m)});
const now=[...document.querySelectorAll("input,textarea,select")];[...d.querySelectorAll("input,textarea,select")].forEach((c,i)=>{const o=now[i];if(o.type==="checkbox"||o.type==="radio")c.toggleAttribute("checked",o.checked);else if(o.tagName==="TEXTAREA")c.textContent=o.value;else if(o.tagName==="SELECT")[...c.options].forEach((x,j)=>x.toggleAttribute("selected",j===o.selectedIndex));else c.setAttribute("value",o.value)});
d.querySelectorAll("script,meta").forEach(e=>e.remove());for(const e of d.querySelectorAll("*"))for(const a of [...e.attributes])if(/^on/.test(a.name))e.removeAttribute(a.name);
return new XMLSerializer().serializeToString(d)};
addEventListener("load",()=>setTimeout(()=>{const over=document.documentElement.scrollHeight-innerHeight;let xml="";try{xml=pose()}catch(e){}
during="when its buttons are pressed: ";const l=[...document.querySelectorAll("button,[onclick],input[type=checkbox],input[type=radio],summary")].filter(e=>e.checkVisibility()).slice(0,12);
for(const e of l)try{e.click()}catch(x){add(x.message)}
for(const e of [...document.querySelectorAll("input[type=range]")].slice(0,6)){e.value=e.max||"100";for(const k of ["input","change"])e.dispatchEvent(new Event(k,{bubbles:true}))}
setTimeout(()=>P.postMessage({tried:{wrong,over,xml,pressed:l.length}},"*"),160)},450));document.currentScript.remove()})()</script>`;

/** Run a page once, out of sight. */
export async function tryOut(
  html: string,
  w: number,
  h: number,
  dark: boolean,
  again = false,
): Promise<{ wrong: string[]; pressed: number; note?: string; svg?: string }> {
  const f = document.createElement("iframe"),
    k = hash(html);
  if (stuck.has(k)) return { wrong: ["it never came to rest: is there an endless loop?"], pressed: 0 };
  f.setAttribute("sandbox", "allow-scripts");
  f.inert = true;
  f.ariaHidden = "true";
  f.style.cssText = `position:fixed;left:-4000px;top:0;width:${w}px;height:${h}px;border:0`;
  started(k);
  const r = await new Promise<any>((done) => {
    const hear = (e: MessageEvent) => {
      if (e.source === f.contentWindow && e.data?.tried) end(e.data.tried);
    };
    const end = (v: any) => {
      removeEventListener("message", hear);
      done(v);
    };
    addEventListener("message", hear);
    setTimeout(end, 8000, null);
    // (one that has loaded tells within a second how it went, unless it is no longer there; Safari keeps it there, and loads twice)
    const left = { wrong: ["it stops answering, or tries to go to another page: a page here stays where it is"] };
    let loads = 0;
    f.onload = () => (++loads > 1 ? end(left) : setTimeout(end, 3000, left));
    f.srcdoc = doc(html, true, dark, TRIAL);
    document.body.append(f);
  });
  f.remove();
  rested(k);
  if (!r) return { wrong: ["it never came to rest: is there an endless loop?"], pressed: 0 };
  // (Safari doesn't say what went wrong in a sealed page. Then it runs once more, and its scripts say it themselves)
  if (!again && (r.wrong ?? []).some((x: unknown) => /Script error/.test(String(x)))) {
    const told = await tryOut(
        html.replace(
          /(<script(?![^>]*\b(?:src|type)\s*=)[^>]*>)([\s\S]*?)(<\/script>)/gi,
          "$1try{$2\n}catch(e){console.error(e.message)}$3",
        ),
        w,
        h,
        dark,
        true,
      ),
      real = told.wrong.filter((x) => !/Script error/.test(x));
    r.wrong = [
      ...(r.wrong as string[]).filter((x) => !/Script error/.test(x)),
      ...(real.length ? real : ["a script in it fails (this browser doesn't say how: look for a slip in how it is written)"]),
    ];
  }
  const over = +r.over || 0,
    want = h + over,
    wrong = (Array.isArray(r.wrong) ? r.wrong : []).slice(0, 12).map((x: unknown) => String(x).slice(0, 300));
  return {
    wrong,
    pressed: +r.pressed || 0,
    ...(over > 4 && {
      note:
        want <= MOST.h
          ? `it is ${over}px taller than its place: give it ${w}x${want}`
          : `it is ${want}px high, more than a page gets on the map (${MOST.h}): it scrolls there, and has the whole window when opened large`,
    }),
    ...(typeof r.xml === "string" &&
      r.xml && {
        svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%">${r.xml}</foreignObject></svg>`,
      }),
  };
}
/** a picture of a page at rest, as an address for an image: there it can't run anything */
export const posed = (svg: string, dark: boolean) => URL.createObjectURL(new Blob([toned(svg, dark)], { type: "image/svg+xml" }));
