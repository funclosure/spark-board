// The names a board knows, at hand where someone writes: "@" and a few letters show who can be meant. And the list itself, to look through and change.
import { stamp, whoIn, type Board, type Thing, type Who } from "../src/core.ts";
import { esc, faceOr } from "./draw.ts";

export interface Desk {
  board(): Board;
  /** one thing the person does; what comes back says why it couldn't be */ post(what: string, data: object): Promise<string>;
  /** the page they are on */ leaf(): string;
  /** who can be asked and answered with an @, whoever is on the lists */ people(): string[];
  say(t: string): void;
  /** nothing can be changed now: they are looking back */ still(): boolean;
}

const low = (s: string) => s.toLowerCase(),
  /** how well a name fits what was typed: the lower the better, null when it doesn't */
  fit = (w: Who, q: string): number | null => {
    const n = low(w.name);
    if (n.startsWith(q)) return 0;
    if (n.split(/[\s-]+/).some((x) => x.startsWith(q)) || w.id.startsWith(q)) return 1;
    if (w.aka?.some((x) => low(x).startsWith(q))) return 2;
    // (one letter is in nearly every name; one character isn't)
    if ((q.length > 1 || q > "\u2e80") && [n, ...(w.aka ?? []).map(low)].some((x) => x.includes(q))) return 3;
    return q.length > 2 && w.more && low(w.more).includes(q) ? 4 : null;
  },
  sorted = (l: Who[], q: string) =>
    l
      .flatMap((w, i) => {
        const k = q ? fit(w, q) : 0;
        return k === null ? [] : [{ w, k, i }];
      })
      .sort((x, y) => x.k - y.k || x.i - y.i)
      // (by what is said about them only when nobody is called so)
      .filter((x, _, all) => x.k < 4 || all[0].k === 4)
      .map((x) => x.w),
  called = (b: Board, name: string) => [...b.whos.values()].some((w) => [w.name, ...(w.aka ?? [])].some((x) => low(x) === low(name)));

/** what stands between an @ and the caret, when it may be a name that is still being typed */
export function typed(b: Board, before: string): string | null {
  const q = before.match(/(?<![A-Za-z0-9_.@/=])@([^\s@][^\n@]{0,40}|)$/)?.[1];
  if (q === undefined) return null;
  // (the name is there already, and they have gone on)
  for (const w of b.whos.values())
    for (const n of [w.name, w.id, ...(w.aka ?? [])])
      if (q.length > n.length && low(q).startsWith(low(n)) && !/^[\p{L}\p{N}-]/u.test(q.slice(n.length))) return null;
  return q;
}

/** who can be meant, under the field while they type. Returns what to call for each field it is to work in */
export function picker(d: Desk): (f: HTMLTextAreaElement) => void {
  const box = document.createElement("div");
  box.id = "whos";
  box.hidden = true;
  box.setAttribute("role", "listbox");
  box.setAttribute("aria-label", "Names on this board");
  document.body.append(box);
  let at: HTMLTextAreaElement | null = null,
    from = 0,
    is: (Who | string)[] = [], // (a string is a name to be put on the list)
    n = -1;
  const hide = () => {
      box.hidden = true;
      at?.removeAttribute("aria-expanded");
      at = null;
    },
    light = () =>
      [...box.children].forEach((e, i) => (e.classList.toggle("at", i === n), i === n && e.scrollIntoView({ block: "nearest" }))),
    place = (f: HTMLTextAreaElement) => {
      // (against the box they write in: below it where there is room, or else above)
      const r = f.closest("#spark, .say")!.getBoundingClientRect(),
        v = window.visualViewport,
        top = v?.offsetTop ?? 0,
        end = top + (v?.height ?? innerHeight),
        room = Math.max(end - r.bottom, r.top - top) - 14;
      box.style.width = r.width + "px";
      box.style.left = r.left + "px";
      box.style.maxHeight = Math.max(90, Math.min(292, room)) + "px";
      const h = box.offsetHeight;
      box.style.top = (end - r.bottom - 14 >= h || end - r.bottom >= r.top - top ? r.bottom + 6 : r.top - h - 6) + "px";
    },
    show = (f: HTMLTextAreaElement) => {
      const b = d.board(),
        caret = f.selectionStart,
        q = caret === f.selectionEnd ? typed(b, f.value.slice(0, caret)) : null;
      if (q === null) return hide();
      const used = new Set([...b.things.values()].flatMap((t) => whoIn(b, t.text).map((w) => w.id))),
        all = [...b.whos.values()].filter((w) => b.things.get(b.aka.get(w.in) ?? w.in)?.state !== "dropped"),
        // (those that are on the map already come first)
        l = sorted([...all.filter((w) => used.has(w.id)), ...all.filter((w) => !used.has(w.id))], low(q.trim())).slice(0, 7),
        add = q.trim().replace(/[.,;:!?，。！？]+$/, ""),
        // (to @claude, or to one of the people: that is no name of a list, and Enter sends what they wrote)
        to = d.people().includes(low(add.split(/\s/)[0])) && !called(b, add),
        may = add.length > 1 && add.split(/\s+/).length < 4 && !to && !called(b, add);
      is = [...l, ...(may ? [add] : [])];
      if (!is.length) return hide();
      at = f;
      from = caret - q.length - 1;
      // (Enter is for a name that is there; to put a new one on the list has to be meant)
      n = l.length && !to ? 0 : -1;
      box.innerHTML = is
        .map((w) =>
          typeof w === "string"
            ? `<button type="button" role="option" class="add"><i>+</i><span><b>Add “${esc(w)}”</b> <small>to this board's names</small></span></button>`
            : `<button type="button" role="option">${faceOr(w)}<span><b>${esc(w.name)}</b>${w.more ? ` <small>${esc(w.more)}</small>` : ""}</span></button>`,
        )
        .join("");
      box.hidden = false;
      f.setAttribute("aria-expanded", "true");
      place(f);
      light();
    },
    take = async (i: number) => {
      const w = is[i],
        f = at;
      if (!f || w === undefined) return;
      const name = typeof w === "string" ? w : w.name,
        after = f.value.slice(f.selectionStart);
      f.setRangeText(`@${name}${/^\s/.test(after) ? "" : " "}`, from, f.selectionStart, "end");
      hide();
      f.focus();
      f.dispatchEvent(new Event("input", { bubbles: true }));
      if (typeof w !== "string") return;
      const leaf = d.leaf(),
        err = await d.post("name", { add: w, ...(leaf && { leaf }) });
      if (err) d.say(err);
    };
  // (the field keeps the caret while they choose)
  box.addEventListener("pointerdown", (e) => e.preventDefault());
  box.addEventListener("click", (e) => void take([...box.children].indexOf((e.target as Element).closest("button")!)));
  return (f) => {
    let composing = false;
    f.addEventListener("compositionstart", () => (composing = true));
    f.addEventListener("compositionend", () => setTimeout(() => ((composing = false), show(f))));
    f.addEventListener("input", () => show(f));
    f.addEventListener("click", () => show(f));
    f.addEventListener("blur", () => at === f && hide());
    f.addEventListener("keydown", (e) => {
      if (at !== f || box.hidden || composing || e.isComposing || e.keyCode === 229) return;
      const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      if (step) n = n < 0 ? (step > 0 ? 0 : is.length - 1) : (n + step + is.length) % is.length;
      else if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey && n >= 0) void take(n);
      else if (e.key === "Escape") hide();
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") return hide();
      else return;
      e.preventDefault();
      e.stopPropagation();
      light();
    });
  };
}

/** what they look for in a list, kept while the list changes under it */
const sought = { of: "", q: "" };
/** All the names of a list, in the panel: one field finds a name, or puts a new one on it */
export function roll(el: HTMLElement, t: Thing, d: Desk) {
  if (t.body?.t !== "names") return;
  if (sought.of !== t.id) Object.assign(sought, { of: t.id, q: "" });
  const l = t.body.of,
    k = `${t.id} ${stamp(t.body)} ${d.still()}`;
  if (el.dataset.k === k) return;
  el.dataset.k = k;
  let f = el.querySelector("input"),
    rows = el.querySelector("div");
  if (!f || !rows) {
    f = document.createElement("input");
    f.placeholder = "Find a name, or add one";
    f.setAttribute("aria-label", f.placeholder);
    f.dir = "auto";
    f.autocomplete = "off";
    rows = document.createElement("div");
    el.append(f, rows);
  }
  const input = f,
    list = rows;
  input.value = sought.q;
  const draw = () => {
      const q = input.value.trim(),
        found = sorted(l, low(q)),
        may = q.length > 1 && !d.still() && !called(d.board(), q.split(/\s\/\/\s|\s\|\s/)[0].trim());
      sought.q = input.value;
      list.innerHTML =
        found
          .map(
            (w) =>
              `<p>${faceOr(w, true)}<span dir="auto">${w.url ? `<a href="${esc(w.url)}" target="_blank" rel="noopener noreferrer">${esc(w.name)}</a>` : `<b>${esc(w.name)}</b>`}${w.more ? `<small>${esc(w.more)}</small>` : ""}</span>${d.still() ? "" : `<button data-off="${esc(w.id)}" title="Take off the list" aria-label="Take ${esc(w.name)} off the list">×</button>`}</p>`,
          )
          .join("") + (may ? `<button class="add"><i>+</i><span><b>Add “${esc(q)}”</b></span></button>` : "");
      list.classList.toggle("none", !found.length);
    },
    add = async () => {
      const q = input.value.trim();
      input.value = sought.q = "";
      const err = await d.post("name", { id: t.id, add: q });
      if (!err) return;
      input.value = sought.q = q;
      draw();
      d.say(err);
    };
  input.oninput = draw;
  input.onkeydown = (e) => {
    if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    if (list.classList.contains("none") && list.querySelector(".add")) void add();
  };
  list.onclick = async (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button");
    if (!b) return;
    if (b.classList.contains("add")) {
      await add();
      return input.focus();
    }
    const err = await d.post("name", { id: t.id, drop: b.dataset.off });
    d.say(err || `${l.find((w) => w.id === b.dataset.off)?.name} is off the list`);
  };
  draw();
}
