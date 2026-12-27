// A drawing on a board: SVG, shown as a picture. As a picture no script in it runs and nothing is fetched, so it needs no box of its own.
// Whoever draws can't always see it, so what is easily put right is, and what isn't comes back with the reason.
import type { Body } from "./core.ts";
import { ems } from "./map.ts";

export type Drawing = Extract<Body, { t: "svg" }>;
const MOST = 60_000,
  // (names an XML picture doesn't know, though a page does)
  SIGNS: Record<string, string> = { nbsp: "160", times: "215", middot: "183", rarr: "8594", larr: "8592", uarr: "8593", darr: "8595", harr: "8596", mdash: "8212", ndash: "8211", hellip: "8230", deg: "176", bull: "8226", euro: "8364" }, // prettier-ignore
  whole = (s: string) =>
    s.replace(/&(?:(#\d+|#x[\da-f]+|amp|lt|gt|quot|apos)|([a-z]\w*));|&/gi, (m, ok, name) =>
      ok ? m : name && Object.hasOwn(SIGNS, name) ? `&#${SIGNS[name]};` : "&amp;" + m.slice(1),
    ),
  PIECE =
    /<!\[CDATA\[[\s\S]*?\]\]>|<\/([A-Za-z_][\w:.-]*)\s*>|<([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_:][\w:.-]*(?:\s*=\s*(?:"[^"<]*"|'[^'<]*'|[^\s"'<>=]+(?=[\s>])))?)*)\s*(\/?)>|[^<]+|</g,
  ATTR = /([A-Za-z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>=]+)))?/g;

interface Tag {
  name: string;
  at: Record<string, string>;
}
type Bit = { open: Tag; empty: boolean } | { close: string } | { text: string };
function bits(src: string): Bit[] | string {
  const out: Bit[] = [],
    up: string[] = [];
  for (const m of src.matchAll(PIECE)) {
    const [all, close, open, attrs, empty] = m;
    if (all === "<") return `a tag isn't whole at "${src.slice(m.index, m.index + 40).replace(/\s+/g, " ")}"`;
    if (close) {
      if (up.at(-1) !== close) return up.length ? `<${up.at(-1)}> isn't closed before </${close}>` : `</${close}> closes nothing`;
      up.pop();
      out.push({ close });
    } else if (open) {
      if (/^script$/i.test(open)) return "a drawing runs no script. For something that is used: try What it is, with an html fence";
      if (/^foreignObject$/i.test(open)) return "a drawing has no HTML in it: use <text>, or an html fence";
      const at: Record<string, string> = {};
      for (const [, k, a, b, c] of attrs.matchAll(ATTR)) {
        if (Object.hasOwn(at, k) || /^on/i.test(k) || /^xmlns/.test(k) || (k.includes(":") && !/^(xlink|xml):/.test(k))) continue;
        at[k] = whole(a ?? b ?? c ?? "");
      }
      const to = at.href ?? at["xlink:href"];
      if (to && !/^(#|data:image\/)/i.test(to) && open !== "a")
        return "nothing from outside shows in a drawing. A picture stands on a thing of its own: words | shot.png 200 | https://…";
      out.push({ open: { name: open, at }, empty: !!empty });
      if (!empty) up.push(open);
    } else out.push({ text: all.startsWith("<!") ? all : whole(all) });
  }
  return up.length ? `<${up.at(-1)}> is never closed` : out;
}
const said = (b: Bit) =>
    "text" in b
      ? b.text
      : "close" in b
        ? `</${b.close}>`
        : `<${b.open.name}${Object.entries(b.open.at)
            .map(([k, v]) => ` ${k}="${v.replaceAll('"', "&quot;")}"`)
            .join("")}${b.empty ? "/" : ""}>`,
  num = (s?: string) => (s && /^\s*-?[\d.]+(px)?\s*$/.test(s) ? parseFloat(s) : undefined),
  box = (t: Tag) => {
    const v = t.at.viewBox
      ?.trim()
      .split(/[\s,]+/)
      .map(Number);
    return v?.length === 4 && v.every(Number.isFinite) && v[2] > 0 && v[3] > 0 ? v : null;
  };

/** What someone drew, made whole, and how large it stands; or why it can't be shown */
export function drawing(src: string, size?: { w: number; h: number }): Drawing | string {
  if (src.length > MOST) return `too long for a drawing (${Math.round(src.length / 1000)} kB): fewer shapes say it better`;
  const s = src
      .replace(/<\?xml[\s\S]*?\?>|<!DOCTYPE[^>]*>|<!--[\s\S]*?-->/gi, "")
      .trim()
      .replace(/;$/, ""),
    l = bits(/^<svg[\s>]/.test(s) ? s : `<svg viewBox="0 0 ${size?.w ?? 240} ${size?.h ?? 160}">${s}</svg>`);
  if (typeof l === "string") return l;
  const root = l[0];
  if (!("open" in root)) return "a drawing is one <svg>";
  // (one picture: what comes after its end would break it)
  let deep = 0;
  for (const [i, b] of l.entries()) {
    if ("open" in b && !b.empty) deep++;
    if ("close" in b) deep--;
    if (!deep && i < l.length - 1) return "a drawing is one <svg>, with everything inside it";
  }
  if (!l.some((b) => "open" in b && b !== root)) return "the drawing is empty";
  const at = root.open.at,
    v = box(root.open) ?? [0, 0, num(at.width) ?? size?.w ?? 240, num(at.height) ?? size?.h ?? 160],
    // (as wide as was asked, in its own shape; else as it was drawn, within what a map can carry)
    w = Math.round(size?.w ?? Math.min(360, Math.max(140, num(at.width) ?? v[2]))),
    h = Math.max(24, Math.round((w * v[3]) / v[2]));
  if (!(w > 0) || !Number.isFinite(h)) return 'a drawing needs a size: <svg viewBox="0 0 240 160">';
  // (a drawing made of lines often says fill="none" once, for all of it. Its words then come out hollow: they are filled)
  if (!l.some((b) => "open" in b && b.open.name === "style")) {
    const up: string[] = [];
    for (const b of l)
      if ("close" in b) up.pop();
      else if ("open" in b) {
        const { name, at } = b.open,
          own = at.style?.match(/(?:^|;)\s*fill\s*:\s*([^;]+)/)?.[1].trim() ?? at.fill;
        if (name === "text" && !own && up.at(-1) === "none") Object.assign(at, { fill: "var(--ink)", stroke: "none" });
        if (!b.empty) up.push(own ?? (name === "text" ? "" : (up.at(-1) ?? "")));
      }
  }
  root.open.at = { ...at, viewBox: v.join(" ") };
  delete root.open.at.width;
  delete root.open.at.height;
  return { t: "svg", svg: l.map(said).join(""), w, h };
}

/** the names a drawing takes its colours by: the board's own */
export const HUES = ["--ink", "--soft", "--line", "--paper", "--accent", "--good", "--bad"];
/** light-dark(a, b), as it is now */
const lit = (v: string, dark: boolean) => {
  const m = v.trim().match(/^light-dark\((.*)\)$/s);
  if (!m) return v.trim();
  let deep = 0;
  for (let i = 0; i < m[1].length; i++) {
    const c = m[1][i];
    if (c === "(") deep++;
    else if (c === ")") deep--;
    else if (c === "," && !deep) return (dark ? m[1].slice(i + 1) : m[1].slice(0, i)).trim();
  }
  return v.trim();
};
/** The picture itself, in the colours of the board around it. Large, so that it stays sharp when someone goes close. */
export const painted = (y: Drawing, hue: (name: string) => string, dark: boolean) =>
  "data:image/svg+xml," +
  encodeURIComponent(
    // (half a letter, cut off somewhere on the way, can't be sent)
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${y.w * 3}" height="${y.h * 3}" viewBox="0 0 ${y.w} ${y.h}" style="color-scheme:${dark ? "dark" : "light"}"><style>:root{${HUES.map((n) => `${n}:${lit(hue(n), dark)}`).join(";")};color:var(--ink)}</style><g fill="${lit(hue("--ink"), dark).replaceAll('"', "'")}" font-family="-apple-system,BlinkMacSystemFont,'PingFang TC','Noto Sans TC',sans-serif" font-size="13">${y.svg.replace(/^<svg/, `<svg width="${y.w}" height="${y.h}"`)}</g></svg>`.toWellFormed(),
  );

/** What someone who can't see it should know: words that run out of the picture, and colours that vanish when it turns dark */
export function flaws(y: Drawing): string[] {
  const l = bits(y.svg),
    out: string[] = [];
  if (typeof l === "string" || !l[0] || !("open" in l[0]) || !box(l[0].open)) return out;
  const v = box(l[0].open)!,
    k = y.w / v[2],
    // (only where the place is plain to reckon: no turning or moving on the way, and a size that is said)
    up: { size?: number; mid?: string; x?: number; y?: number; sure: boolean; text: boolean }[] = [],
    off = new Set<string>(),
    tiny = new Set<string>(),
    fixed = new Set<string>();
  for (const b of l) {
    if ("close" in b) up.pop();
    else if ("open" in b) {
      const { name, at } = b.open,
        css = (p: string) => at.style?.match(new RegExp(`(?:^|;)\\s*${p}\\s*:\\s*([^;]+)`))?.[1],
        was = up.at(-1),
        size = css("font-size") ?? at["font-size"],
        me = {
          size: size ? num(size) : (was?.size ?? 13),
          mid: css("text-anchor") ?? at["text-anchor"] ?? was?.mid,
          x: num(at.x) ?? was?.x,
          y: num(at.y) ?? was?.y,
          sure:
            (was?.sure ?? true) &&
            !at.transform &&
            !css("transform") &&
            !at.class &&
            !(b !== l[0] && name === "svg") &&
            !/^(defs|symbol|pattern|marker|clipPath|mask)$/.test(name) &&
            !at.dx &&
            !at.rotate,
          text: name === "text" || (!!was?.text && name === "tspan"),
        };
      for (const p of ["fill", "stroke"]) {
        const c = (css(p) ?? at[p] ?? "").trim().toLowerCase(),
          h = c.match(/^#([\da-f]{3}|[\da-f]{6})$/)?.[1],
          [r, g, bl] = h ? (h.length === 3 ? [...h].map((x) => x + x) : h.match(/../g)!).map((x) => parseInt(x, 16)) : [],
          far = h ? Math.max(r!, g!, bl!) - Math.min(r!, g!, bl!) : 99;
        if (/^(black|white|gr[ae]y)$/.test(c) || far < 24) fixed.add(c);
      }
      if (!b.empty) up.push(me);
    } else {
      const t = up.at(-1),
        words = b.text
          .replace(/&#?\w+;/g, "x")
          .replace(/\s+/g, " ")
          .trim();
      if (!t?.text || !words || !t.sure || t.x === undefined || t.y === undefined || !t.size) continue;
      const w = ems(words) * t.size,
        x = t.mid === "middle" ? t.x - w / 2 : t.mid === "end" ? t.x - w : t.x,
        say = `"${words.slice(0, 30)}"`;
      if (x < v[0] - 3 || x + w > v[0] + v[2] + 3 || t.y > v[1] + v[3] + 1 || t.y < v[1] + t.size * 0.5) off.add(say);
      if (t.size * k < 9) tiny.add(say);
    }
  }
  const some = (s: Set<string>) => [...s].slice(0, 4).join(", ") + (s.size > 4 ? " …" : "");
  if (off.size) out.push(`words run out of the drawing: ${some(off)}`);
  if (tiny.size) out.push(`too small to read on the map: ${some(tiny)}`);
  if (fixed.size) out.push(`${some(fixed)} may vanish in the dark: use var(--ink) var(--soft) var(--line) var(--paper) instead`);
  return out;
}
