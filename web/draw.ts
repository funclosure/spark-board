// From things to HTML. Every word goes through esc() first.
import {
  alone,
  asked,
  atLines,
  calling,
  firmness,
  glance,
  leaves,
  plainly,
  plural,
  waiting,
  type Board,
  type Body,
  type Source,
  type Thing,
  type Who,
  stamp,
  whoIn,
} from "../src/core.ts";
import {
  answer,
  awayName,
  bodySize,
  codeShape,
  cut,
  faceOf,
  guessShape,
  reach,
  start,
  GLYPHED,
  LINKED,
  NAMED,
  namesShape,
  pageSize,
  tableShape,
  SMALL,
  type Atlas,
} from "../src/map.ts";
import { painted, type Drawing } from "../src/drawing.ts";
import { painted as coloured } from "./code.ts";
import type { Home } from "./home.ts";

export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const brief = (s: string, n: number) => esc(cut(s, n));
/** the face of someone, where there is one; `far`: only fetched once it comes into sight */
export const face = (w: Who, far = false) =>
  w.pic ? `<img class="face" src="${esc(places.home!.file(w.pic))}" alt=""${far ? ` loading="lazy"` : ""} draggable="false">` : "";
/** the face, or else the first letters of the name in its place */
export const faceOr = (w: Who, far = false) => {
  const l = w.name.split(/[\s-]+/).filter((x) => /^[\p{L}\p{N}]/u.test(x));
  return (
    face(w, far) ||
    `<i class="face">${esc((l.length > 1 ? [l[0], l.at(-1)!] : [l[0] ?? w.name]).map((x) => [...x][0].toUpperCase()).join(""))}</i>`
  );
};
/** (the face and the first word stay on one line) */
const who = (w: Who) => {
  const [first, ...rest] = w.name.split(" ");
  return `<span class="who${w.pic ? "" : " bare"}"><span>${face(w)}${esc(first)}</span>${rest.length ? " " + esc(rest.join(" ")) : ""}</span>`;
};
export function rich(b: Board, s: string) {
  return calling(b, esc(s), who)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<i>$2</i>")
    .replace(/\n/g, "<br>")
    .replace(/\[([^\]\s]{1,32})\]/g, (all, id) =>
      b.things.has(id.toLowerCase())
        ? `<a data-go="${id.toLowerCase()}">${brief(plainly(b, glance(b.things.get(id.toLowerCase())!).head), NAMED)}</a>`
        : all,
    )
    .replace(
      /(^|[\s(])(https:\/\/[^\s<)]+)/g,
      (_, a, u) =>
        `${a}<a href="${u}" target="_blank" rel="noopener noreferrer">${u.replace(/^https:\/\/(www\.)?/, "").slice(0, LINKED)}</a>`,
    );
}
export const full = (s: Source) => (s.t === "file" ? s.path + (s.line ? ":" + s.line : "") : s.t === "url" ? s.url : s.text);
const GLYPH: Record<string, string> = { for: "+", against: "−", so: "→" };

export interface View {
  atlas: Atlas;
  name: string;
  people: string[];
  newFrom: number;
  names: boolean;
  /** sparks someone is answering right now, and who */ on?: Map<string, string>;
}
export interface Node {
  id: string;
  cls: string;
  html: string;
}

/** where pictures are: the page says it once, at the start */
export const places: { home?: Pick<Home, "file" | "poster" | "dark"> } = {};
const drawn = new Map<string, string>(),
  hue = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n);
/** a drawing as a picture, in the colours of the board */
export function sketch(y: Drawing, dark: boolean): string {
  const k = `${stamp(y)} ${dark}`;
  if (!drawn.has(k)) drawn.set(k, painted(y, hue, dark));
  return drawn.get(k)!;
}
/** what this person has guessed: by the log, and just now, before the log says so (by the thing and what it shows). null: they want to guess again */
export const guessed = { who: "", now: new Map<string, number | null>() };
const code = (y: Extract<Body, { t: "code" }>, whole: boolean) => {
  const text = y.text.replace(/\u0001/g, "").replace(/\t/g, "  "),
    { gut, lines } = codeShape(text),
    // (on the map its long lines go on where the map has reckoned with it; the panel is as wide as it is)
    cut = (l: string, i: number) => lines[i].cuts.reduceRight((l, at) => l.slice(0, at) + "\u0001" + l.slice(at), l);
  return `<pre class="code${whole ? "" : " set"}" style="--gut:${gut.toFixed(1)}px">${coloured(
    whole ? text : text.split("\n").map(cut).join("\n"),
    y.lang,
    esc,
  )
    .map((l, i) => `<span class="ln" data-l="${i + 1}">${l.replaceAll("\u0001", "\n" + " ".repeat(lines[i].hang)) || " "}</span>`)
    .join("")}</pre>`;
};
function guess(b: Board, t: Thing, y: Extract<Body, { t: "guess" }>): string {
  const { cols, rows } = guessShape(y, b),
    now = guessed.now.get(`${t.id} ${stamp(y)}`),
    n = now === undefined ? t.guesses?.[guessed.who]?.at(-1) : (now ?? undefined),
    one = y.choices.length === 1,
    is = (i: number) => (n === undefined ? "" : i === y.right ? ' class="yes"' : i === n ? ' class="no"' : "");
  return (
    `<div class="fig guess${n === undefined ? "" : " told"}"><div class="among" style="grid-template-columns:repeat(${cols},1fr);grid-template-rows:${rows.map((h) => h + "px").join(" ")}">` +
    (one
      ? `<button data-g="0"${n === undefined ? "" : " disabled"}>Look</button>`
      : y.choices
          .map((c, i) => `<button data-g="${i}"${is(i)}${n === undefined ? "" : " disabled"} dir="auto">${rich(b, c.text)}</button>`)
          .join("")) +
    `</div><p dir="auto">${n === undefined ? (one ? "Think first, then look" : "What do you think?") : `${rich(b, answer(y, n))} <button data-g="-1">${one ? "Hide" : "Again"}</button>`}</p></div>`
  );
}
/** who a thing is about, for whoever comes closer: the face, who that is, and where it leads */
export const cards = (b: Board, t: Thing): string => {
  const one = alone(b, t);
  return whoIn(b, `${t.text}\n${t.more ?? ""}`)
    .filter((w) => w.more || w.url || w.pic)
    .slice(0, 8)
    .map((w) => {
      const to = w.url?.replace(/^https?:\/\/(www\.)?/, "").split("/")[0],
        tag = w.url ? "a" : "div",
        said = [one ? "" : `<b>${esc(w.name)}</b>`, w.more ? esc(w.more) : "", to ? `<small>${esc(to)} ↗</small>` : ""];
      return `<${tag} class="card"${w.url ? ` href="${esc(w.url)}" target="_blank" rel="noopener noreferrer"` : ""}>${face(w)}<span dir="auto">${said.filter(Boolean).join("<br>")}</span></${tag}>`;
    })
    .join("");
};
export const named = (by: string) => by.slice(0, 1).toUpperCase() + by.slice(1);
/** what a thing shows; `k` is how large */
export function shows(b: Board, name: string, t: Thing, k = 1, whole = false): string {
  if (!t.body) return "";
  const { body: y, left } = whole ? { body: t.body, left: "" } : start(t.body, reach(b, t)),
    more = left ? `<p class="left">${left}</p>` : "";
  if (y.t === "table") {
    const [h, ...r] = y.rows,
      num = h.map((_, i) => r.length > 0 && r.every((x) => /^[-+~≈$€£]?[\d.,]+\s*\S{0,4}$|^$|^[–-]$/.test(x[i]))),
      td = (c: string, i: number, k: string) => `<${k}${num[i] ? ' class="n-"' : ""}>${rich(b, c)}</${k}>`;
    return `<div class="fig"><table><colgroup>${tableShape(y.rows, b)
      .cols.map((c) => `<col style="width:${c.toFixed(1)}px">`)
      .join(
        "",
      )}</colgroup><thead><tr>${h.map((c, i) => td(c, i, "th")).join("")}</tr></thead><tbody>${r.map((x) => `<tr>${x.map((c, i) => td(c, i, "td")).join("")}</tr>`).join("")}</tbody></table>${more}</div>`;
  }
  if (y.t === "bars") {
    const top = Math.max(...y.rows.map((r) => Math.abs(r.n)), 1e-9);
    return `<div class="fig bars">${y.rows.map((r) => `<span>${esc(r.label)}</span><i><b style="width:${Math.max(0.5, (Math.abs(r.n) / top) * 100).toFixed(1)}%"></b></i><em>${r.n.toLocaleString("en")}${r.unit ? " " + esc(r.unit) : ""}</em>`).join("")}${more}</div>`;
  }
  if (y.t === "code") return `<div class="fig">${code(y, whole)}${more}</div>`;
  if (y.t === "guess") return guess(b, t, y);
  if (y.t === "names") {
    // (all of them, to look through and to change, is for the panel: app.ts fills it in)
    if (whole) return `<div class="roll"></div>`;
    const { faces, words } = namesShape(y.of);
    return `<div class="fig names">${faces.map((w) => face(w)).join("")}${words ? `<span>${esc(words)}</span>` : ""}</div>`;
  }
  if (y.t === "image")
    return `<div class="fig pic${y.at ? " sm" : ""}${y.ink ? " ink" : ""}"><img src="${esc(places.home!.file(y.file))}" width="${y.w}" height="${y.h}"${k < 1 || (y.at && !whole) ? ` style="width:${Math.round(bodySize(y).w * k)}px"` : ""} alt="${esc(plainly(b, t.text))}" draggable="false"></div>`;
  if (y.t === "svg") {
    const now = places.home!.dark?.(),
      { w } = bodySize(y);
    return `<div class="fig pic draw${w <= 260 ? " sm" : ""}"><picture>${now === undefined ? `<source srcset="${esc(sketch(y, true))}" media="(prefers-color-scheme:dark)">` : ""}<img src="${esc(sketch(y, now ?? false))}" width="${y.w}" height="${y.h}" style="width:${whole ? "100%" : Math.round(w * k) + "px"}" alt="${esc(plainly(b, t.text))}" draggable="false"></picture></div>`;
  }
  const light = places.home!.poster(t.id, stamp(y), false),
    dark = places.home!.poster(t.id, stamp(y), true);
  return `<div class="fig page${k < 1 ? " past" : ""}" data-fig="${esc(t.id)}" data-v="${stamp(y)}" style="height:${Math.round(pageSize(y).h * k)}px;--k:${k};--w:${pageSize(y).w}px;--h:${pageSize(y).h}px"><picture>${dark === light ? "" : `<source srcset="${esc(dark)}" media="(prefers-color-scheme:dark)">`}<img src="${esc(light)}" alt="${esc(plainly(b, t.text))}" draggable="false"></picture></div>`;
}
/** someone is on it: the bubble that says how much was said, with three dots in it, on the map and where the answer will stand */
const onIt = (who: string) =>
  `<small class="on" role="img" title="${esc(named(who))} is on it" aria-label="${esc(named(who))} is on it"><i></i><i></i><i></i></small>`;
/** how a thing came to what it is: what was said, what stood on the map before, and its earlier words, oldest first */
export function thread(b: Board, name: string, t: Thing, all: boolean, busy?: string): string {
  const l = [
      ...t.talk.map((s) => ({ ...s, was: false })),
      ...t.was.map((w) => ({ id: "", it: undefined, body: undefined, ...w, was: true })),
    ].sort((x, y) => x.at - y.at),
    few = all || l.length < 7 ? l : l.slice(-5);
  if (!l.length && !busy) return "";
  return (
    `<section class="talk">` +
    (few.length < l.length ? `<button data-act="earlier">${l.length - few.length} earlier</button>` : "") +
    few
      .map(
        (s) =>
          `<div${s.was || s.it ? ` class="old"` : ""}><b>${esc(named(s.by))}</b>${s.was ? " “" : " "}${"lines" in s && s.lines ? `<small>${atLines(s.lines)}</small> ` : ""}<span dir="auto">${rich(b, s.text)}</span>${s.was ? "”" : ""}${s.more ? `<p dir="auto">${rich(b, s.more)}</p>` : ""}${
            s.body?.t === "image"
              ? `<img src="${esc(places.home!.file(s.body.file))}" data-big="${esc(t.id)}#${esc(s.id)}"${s.body.ink ? ` class="ink"` : ""} alt="${esc(s.text)}" width="${s.body.w}" height="${s.body.h}" draggable="false">`
              : ""
          }</div>`,
      )
      .join("") +
    (busy ? `<div class="busy"><b>${esc(named(busy))}</b> ${onIt(busy)}</div>` : "") +
    (t.talk.some((s) => s.it)
      ? `<button data-act="unfold" title="What stood on the map before goes back there">Put back on the map</button>`
      : "") +
    `</section>`
  );
}
export function nodes(v: View): Node[] {
  const b = v.atlas.board,
    sure = firmness(b),
    wait = new Set(waiting(b, v.people).map((t) => t.id)),
    yours = new Set(
      asked(b, sure)
        .filter((t) => t.to === v.people[0])
        .map((t) => t.id),
    ),
    gone = (t: Thing) => v.atlas.land.get(t.id)?.past === 2,
    news = (t: Thing) => t.n >= v.newFrom && !v.people.includes(t.nBy),
    // (said about it, and someone is on it: that is this thing's too)
    busy = (t: Thing) => v.on?.get(t.id) ?? t.talk.map((s) => v.on?.get(s.id)).find(Boolean),
    /** what is on each page whose line stands here */ inside = new Map(
      [...v.atlas.seen.things.values()].some((t) => t.holds !== undefined)
        ? leaves(b).map((l) => [l.id, l.ids.map((i) => b.things.get(i)!)])
        : [],
    );
  return [...v.atlas.seen.things.values()]
    .filter((t) => v.atlas.spots.has(t.id))
    .map((t) => {
      const f = sure.get(t.id)!,
        g = glance(t);
      if (t.holds !== undefined) {
        // the line of another page: a small sheet that opens it. What is new there, or waits for them, shows on it
        const l = inside.get(t.id)!,
          mine = l.filter((x) => yours.has(x.id)).length,
          on = l.map(busy).find(Boolean),
          says = [plural(t.holds, "thing"), ...(mine ? [`${mine} for you`] : [])].join(", ");
        return {
          id: t.id,
          cls: `n t${v.atlas.spots.get(t.id)!.tier} k-idea s-${f.sure} leaf${l.some(news) ? " new" : ""}${mine ? " calls" : ""}${on ? " busy" : ""}`,
          html: `<div class="in" title="Opens its own page: ${says}">${v.names ? `<span class="name">${esc(t.id)} · a page</span>` : ""}<div class="x"><span class="w" dir="auto">${rich(b, g.head).replace(/<\/?a\b[^>]*>/g, "")}${on ? onIt(on) : `<small class="many">${t.holds}</small>`}</span></div></div>`,
        };
      }
      const isNew = news(t),
        on = busy(t),
        whose = faceOf(b, t);
      return {
        id: t.id,
        cls: `n t${v.atlas.spots.get(t.id)!.tier} k-${t.kind} s-${f.sure}${isNew ? " new" : ""}${yours.has(t.id) ? " yours" : ""}${on ? " busy" : wait.has(t.id) ? " waiting" : ""}${GLYPHED.has(t.kind) ? " gl" : ""}${t.body && !gone(t) ? " has" : ""}${whose ? " faced" : ""}`,
        html: `<div class="in">${v.names ? `<span class="name">${esc(t.id)}${yours.has(t.id) ? " · for you" : ""}</span>` : ""}${GLYPHED.has(t.kind) ? `<i class="g">${GLYPH[t.kind] ?? ""}</i>` : ""}${whose ? faceOr(whose) : ""}<div class="x"><span class="w" dir="auto">${whose ? esc(whose.name) : rich(b, g.head)}${on ? onIt(on) : t.talk.length ? `<small title="What was said about it">${t.talk.length}</small>` : ""}</span>${gone(t) ? "" : shows(b, v.name, t, v.atlas.land.get(t.id)?.past ? SMALL : 1)}${t.away && !gone(t) ? `<a class="away" data-go="${esc(t.away[0].id)}" title="Tied to “${esc(plainly(b, glance(b.things.get(t.away[0].id)!).head))}”${t.away[0].word ? `: ${esc(t.away[0].word)}` : ""}"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.500 8.500l5-5M4.500 3.500h4v4"/></svg>${esc(awayName(t.away))}</a>` : ""}</div>${yours.has(t.id) && !on && !v.names ? `<span class="for">For you</span>` : ""}</div>`,
      };
    });
}
