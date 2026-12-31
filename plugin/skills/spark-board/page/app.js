// src/core.ts
var KINDS = ["ask", "idea", "for", "against", "fact", "so", "do", "show", "note"];
var unread = (s) => s.t !== "file" && !!s.unread;
var empty = () => ({ things: new Map, links: [], aka: new Map, whos: new Map, n: 0, undone: new Set, lost: [] });
var joins = (l, a, z) => l.from === a && l.to === z || l.from === z && l.to === a;
function apply(b, op, e) {
  if (op.op === "undo" || op.op === "anew")
    return true;
  const hand = (t) => ({ ...t.hand, [e.by]: b.n });
  if (op.op === "add") {
    if (b.things.has(op.id))
      return false;
    if (op.parent !== null && !b.things.has(op.parent))
      return false;
    if (op.on && !b.things.has(op.on) && !b.aka.has(op.on))
      return false;
    b.aka.delete(op.id);
    b.things.set(op.id, {
      id: op.id,
      kind: op.kind,
      text: op.text,
      ...op.more && { more: op.more },
      parent: op.parent,
      rests: op.rests ?? [],
      src: op.src ?? [],
      body: op.body,
      ...op.lines && { lines: op.lines },
      state: "",
      why: "",
      lift: op.lift ?? 0,
      ...op.to && { to: op.to, putAt: b.n },
      ...op.pin && { pin: op.pin },
      ...op.page && { page: b.n },
      ...op.on !== undefined && { on: op.on },
      by: e.by,
      at: e.at,
      born: b.n,
      n: b.n,
      nBy: e.by,
      was: [],
      talk: [],
      hand: {}
    });
    const up = op.parent !== null && b.things.get(op.parent);
    if (up)
      b.things.set(up.id, { ...up, hand: hand(up) });
    enlist(b, op.id, op.body);
    return true;
  }
  if (op.op === "link") {
    if (!b.things.has(op.from) || !b.things.has(op.to) || op.from === op.to)
      return false;
    b.links = b.links.filter((l) => !joins(l, op.from, op.to));
    b.links.push({ from: op.from, to: op.to, word: op.word, way: !!op.way, by: e.by, n: b.n });
    return true;
  }
  if (op.op === "unlink") {
    const k = b.links.length;
    b.links = b.links.filter((l) => !joins(l, op.from, op.to));
    return b.links.length < k;
  }
  if (op.op === "merge")
    return merge(b, op, e.by);
  const t = b.things.get(op.id);
  if (!t)
    return op.op === "fold" && carry(b, op, e.by);
  if (op.op === "say") {
    if (b.things.has(op.name) || b.aka.has(op.name))
      return false;
    const said = {
      id: op.name,
      text: op.text,
      ...op.more && { more: op.more },
      ...op.body && { body: op.body },
      ...op.lines && { lines: op.lines },
      by: e.by,
      at: e.at,
      n: b.n
    };
    b.things.set(t.id, { ...t, n: b.n, nBy: e.by, hand: hand(t), talk: [...t.talk, said] });
    b.aka.set(op.name, t.id);
    return true;
  }
  if (op.op === "guess") {
    if (t.body?.t !== "guess" || !t.body.choices[op.n])
      return false;
    b.things.set(t.id, { ...t, guesses: { ...t.guesses, [e.by]: [...t.guesses?.[e.by] ?? [], op.n] } });
    return true;
  }
  if (op.op === "names") {
    if (t.body?.t !== "names")
      return false;
    const now = new Map(t.body.of.map((w) => [w.id, w]));
    for (const w of op.add ?? [])
      now.set(w.id, w);
    for (const w of op.drop ?? [])
      now.delete(w);
    const body = { t: "names", of: [...now.values()] };
    b.things.set(t.id, { ...t, body, n: b.n, nBy: e.by, hand: hand(t) });
    enlist(b, t.id, body);
    return true;
  }
  if (op.op === "fold") {
    if (!fold(b, t, op.into))
      return false;
    const it = b.things.get(op.into);
    b.things.set(it.id, { ...it, nBy: e.by, hand: hand(it) });
    return true;
  }
  if (op.op === "unfold")
    return unfold(b, t, op.name, e.by);
  if (op.parent && (!b.things.has(op.parent) || path(b, op.parent).includes(op.id)))
    return false;
  const moved = op.pin !== undefined && Object.keys(op).length === 3, next = { ...t, ...!moved && { n: b.n, nBy: e.by } };
  if (op.text !== undefined && op.text !== t.text) {
    next.was = [
      ...t.was,
      {
        text: t.text,
        ...t.more && op.more !== undefined && op.more !== t.more && { more: t.more },
        by: t.worded?.by ?? t.by,
        at: t.worded?.at ?? t.at
      }
    ];
    next.text = op.text;
    if (e.by !== t.by || t.worded)
      next.worded = { by: e.by, at: e.at };
  }
  if (op.more !== undefined)
    next.more = op.more;
  if (op.kind)
    next.kind = op.kind;
  if (op.parent !== undefined && op.parent !== t.parent) {
    next.parent = op.parent;
    delete next.lines;
  }
  if (op.rests)
    next.rests = op.rests;
  if (op.src)
    next.src = op.src;
  if (op.lines)
    next.lines = op.lines;
  if (op.body) {
    next.body = op.body;
    delete next.guesses;
    if (t.body?.t === "code") {
      const was = t.body.text, now = op.body.t === "code" ? op.body.text : null, moved = (x) => ({ ...x, lines: now === null ? undefined : follow(was, now, x.lines) });
      for (const x of b.things.values())
        if (x.parent === t.id && x.lines)
          b.things.set(x.id, moved(x));
      if (t.talk.some((s) => s.lines && !s.of))
        next.talk = t.talk.map((s) => s.lines && !s.of ? moved(s) : s);
    }
  }
  if (op.lift !== undefined)
    next.lift = Math.max(-2, Math.min(3, op.lift));
  if (op.to !== undefined) {
    next.to = op.to;
    next.putAt = b.n;
  }
  if ([op.text, op.more, op.kind, op.body, op.state].some((x) => x !== undefined))
    next.hand = hand(t);
  if (op.pin !== undefined) {
    if (op.pin)
      next.pin = op.pin;
    else
      delete next.pin;
  }
  if (op.state !== undefined) {
    next.state = op.state;
    next.why = op.why ?? "";
    next.stateBy = e.by;
    next.stateAt = e.at;
  }
  if (op.page !== undefined && op.page !== (t.page !== undefined)) {
    for (const x of onIt(b, op.id))
      if (x.pin)
        b.things.set(x.id, { ...x, pin: undefined });
    if (op.page)
      next.page = b.n;
    else
      delete next.page;
  }
  b.things.set(op.id, next);
  if (op.body)
    enlist(b, op.id, op.body);
  return true;
}
function enlist(b, id, y) {
  if (y?.t !== "names" && ![...b.whos.values()].some((w) => w.in === id))
    return;
  b.whos = new Map([...b.whos].filter(([, w]) => w.in !== id));
  if (y?.t !== "names")
    return;
  const faces = y.of.filter((w) => w.pic).length > 2;
  for (const w of y.of)
    if (!b.whos.has(w.id))
      b.whos.set(w.id, { ...w, in: id, ...faces && { faces } });
}
function onIt(b, id) {
  const at = sheets(b, id);
  return [...b.things.values()].filter((t) => t.id !== id && (at.get(t.id) === id || t.page !== undefined && lineOn(b, t, at) === id));
}
function leave(b, id, into) {
  const name = new RegExp(`\\[${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]`, "gi"), to = (s) => s.replace(name, `[${into}]`);
  for (const t of b.things.values()) {
    if (t.id === id)
      continue;
    const said = (t.text + (t.more ?? "") + t.why).toLowerCase().includes(`[${id}]`);
    if (t.parent !== id && !t.rests.includes(id) && !said)
      continue;
    b.things.set(t.id, {
      ...t,
      ...t.parent === id && { parent: into, lines: undefined },
      ...t.rests.includes(id) && { rests: [...new Set(t.rests.map((r) => r === id ? into : r))].filter((r) => r !== t.id) },
      ...said && { text: to(t.text), ...t.more && { more: to(t.more) }, why: to(t.why) }
    });
  }
  b.links = b.links.map((l) => ({ ...l, from: l.from === id ? into : l.from, to: l.to === id ? into : l.to })).filter((l, i, all) => l.from !== l.to && all.findIndex((x) => joins(x, l.from, l.to)) === i);
  b.things.delete(id);
  for (const [k, v] of b.aka)
    if (v === id)
      b.aka.set(k, into);
  b.aka.set(id, into);
}
var inTime = (l) => l.sort((x, y) => x.at - y.at || x.n - y.n);
function merge(b, op, by) {
  const one = b.things.get(op.id), it = b.things.get(op.into);
  if (!one || !it || one === it || path(b, op.into).includes(op.id))
    return false;
  leave(b, op.id, op.into);
  const t = b.things.get(op.into);
  b.things.set(op.into, {
    ...t,
    n: b.n,
    nBy: by,
    was: [...t.was, ...one.was, { text: one.text + (one.more ? " // " + one.more : ""), by: one.by, at: one.at, from: one.id }],
    ...one.talk.length && { talk: inTime([...t.talk, ...one.talk]) }
  });
  return true;
}
function fold(b, one, into) {
  if (!b.things.has(into) || path(b, into).includes(one.id))
    return false;
  const kids = childrenOf(b), all = (t) => [t, ...kids(t.id).flatMap(all)], gone = all(one), ids = new Set(gone.map((t) => t.id)), held = (id) => ({
    rests: [...b.things.values()].filter((t) => !ids.has(t.id) && t.id !== into && t.rests.includes(id)).map((t) => ({ id: t.id, too: t.rests.includes(into) })),
    links: b.links.flatMap((link) => {
      const other = link.from === id ? link.to : link.to === id ? link.from : into;
      return other === into || ids.has(other) ? [] : [{ link, too: b.links.some((l) => joins(l, into, other)) }];
    })
  }), said = gone.flatMap((t) => [
    {
      id: t.id,
      text: t.text,
      ...t.more && { more: t.more },
      ...t.body && { body: t.body },
      by: t.by,
      at: t.at,
      n: t.born,
      it: t,
      held: held(t.id)
    },
    ...t.talk.map((s) => ({ ...s, of: s.of ?? t.id }))
  ]);
  for (const t of gone.reverse())
    leave(b, t.id, into);
  const it = b.things.get(into);
  b.things.set(into, { ...it, n: b.n, talk: inTime([...it.talk, ...said]) });
  return true;
}
function carry(b, op, by) {
  const from = b.things.get(b.aka.get(op.id) ?? ""), s = from?.talk.find((x) => x.id === op.id && !x.it), to = b.things.get(op.into);
  if (!from || !s || !to || from === to)
    return false;
  b.things.set(from.id, { ...from, talk: from.talk.filter((x) => x !== s) });
  b.things.set(to.id, { ...to, n: b.n, nBy: by, hand: { ...to.hand, [by]: b.n }, talk: inTime([...to.talk, { ...s, of: undefined }]) });
  b.aka.set(s.id, to.id);
  return true;
}
function unfold(b, host, name, by) {
  const all = host.talk.filter((s) => s.it), of = (s) => s.it.parent, back = new Set(name ? all.filter((s) => s.id === name).map((s) => s.id) : all.map((s) => s.id));
  if (!back.size)
    return false;
  for (let more = true;more; ) {
    more = false;
    for (const s of all)
      if (!back.has(s.id) && back.has(of(s) ?? "")) {
        back.add(s.id);
        more = true;
      }
  }
  if ([...back].some((i) => b.things.has(i)))
    return false;
  for (const s of all.filter((s) => back.has(s.id))) {
    b.aka.delete(s.id);
    const p = of(s);
    b.things.set(s.id, { ...s.it, n: b.n, nBy: by, parent: p !== null && (back.has(p) || b.things.has(p)) ? p : host.id });
    for (const x of s.it.talk)
      b.aka.set(x.id, s.id);
  }
  for (const i of back) {
    const t = b.things.get(i);
    b.things.set(i, { ...t, rests: t.rests.filter((r) => b.things.has(r)) });
  }
  const theirs = all.filter((s) => back.has(s.id) && s.held), loose = new Set;
  for (const s of theirs) {
    for (const { id, too } of s.held.rests) {
      const t = b.things.get(id);
      if (!t || !(t.rests.includes(host.id) || loose.has(id)))
        continue;
      if (!too)
        loose.add(id);
      b.things.set(id, { ...t, rests: [...new Set([...t.rests.filter((r) => too || r !== host.id), s.id])] });
    }
    for (const { link, too } of s.held.links) {
      const other = link.from === s.id ? link.to : link.from, k = `${host.id} ${other}`;
      if (!b.things.has(other) || !(loose.has(k) || b.links.some((l) => joins(l, host.id, other))))
        continue;
      if (!too) {
        loose.add(k);
        b.links = b.links.filter((l) => !joins(l, host.id, other));
      }
      b.links = [...b.links, link];
    }
  }
  b.things.set(host.id, {
    ...b.things.get(host.id),
    n: b.n,
    nBy: by,
    talk: host.talk.filter((s) => !back.has(s.id) && !back.has(s.of ?? ""))
  });
  return true;
}
function replay(log, upTo = log.length) {
  const b = empty(), seen = log.slice(0, upTo);
  for (const e of seen)
    for (const op of e.ops)
      if (op.op === "undo")
        b.undone.has(op.entry) ? b.undone.delete(op.entry) : b.undone.add(op.entry);
  for (const e of seen) {
    if (!b.undone.has(e.id)) {
      for (const op of e.ops)
        if (!apply(b, op, e))
          b.lost.push({ entry: e.id, op });
    }
    b.n++;
  }
  return b;
}
var CALLED = /(?<![A-Za-z0-9_.@/=])@([\p{L}\p{N}_-]+)/gu;
var over = (rest) => !/^(?:[\p{Script=Latin}\p{N}_]|-[\p{L}\p{N}])/u.test(rest);
var apart = (s, f) => s.includes("`") ? s.split(/(`[^`]*`)/).map((x, i) => i % 2 ? x : f(x)).join("") : f(s);
function calling(b, s, put, not) {
  if (!b.whos.size || !s.includes("@"))
    return s;
  return apart(s, (s) => s.replace(CALLED, (all, run) => {
    const r = run.toLowerCase();
    for (let n = r.length;n > 0; n--) {
      const w = b.whos.get(r.slice(0, n));
      if (w && over(r.slice(n)))
        return put(w) + run.slice(n);
    }
    not?.(run);
    return all;
  }));
}
var plainly = (b, s) => calling(b, s, (w) => w.name);
function whoIn(b, s) {
  const out = new Map;
  calling(b, s, (w) => (out.set(w.id, w), ""));
  return [...out.values()];
}
function alone(b, t) {
  const w = t.text[0] === "@" && !t.body ? whoIn(b, t.text)[0] : undefined;
  return w && t.text.trim().toLowerCase() === "@" + w.id ? w : undefined;
}
var byName = new WeakMap;
function known(b, s) {
  if (!b.whos.size || !s.includes("@"))
    return s;
  let all = byName.get(b.whos);
  if (!all) {
    all = [...b.whos.values()].flatMap((w) => [w.name, ...w.aka ?? []].map((n) => [n.toLowerCase(), w.id]));
    byName.set(b.whos, all.sort((x, y) => y[0].length - x[0].length));
  }
  return apart(s, (s) => {
    let out = "", from = 0;
    for (const m of s.matchAll(/(?<![A-Za-z0-9_.@/=])@(?=[\p{L}\p{N}])/gu)) {
      const at = m.index + 1, rest = s.slice(at), hit = all.find(([n]) => rest.slice(0, n.length).toLowerCase() === n && over(rest.slice(n.length)));
      if (!hit)
        continue;
      out += s.slice(from, at) + hit[1];
      from = at + hit[0].length;
    }
    return out + s.slice(from);
  });
}
function handle(name, had) {
  const base = name.toLowerCase().replace(/['’.]/g, "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "name";
  let id = base;
  for (let k = 2;had(id); k++)
    id = `${base}-${k}`;
  return id;
}
function follow(was, now, [a, z]) {
  const o = was.split(`
`).map((l) => l.trimEnd()), n = now.split(`
`).map((l) => l.trimEnd());
  let head = 0, tail = 0;
  while (head < o.length && head < n.length && o[head] === n[head])
    head++;
  while (tail < o.length - head && tail < n.length - head && o.at(-1 - tail) === n.at(-1 - tail))
    tail++;
  const at = (l) => {
    if (l <= head)
      return l;
    if (l > o.length - tail)
      return l + n.length - o.length;
    let best = 0;
    for (let i = head + 1;i <= n.length - tail; i++)
      if (n[i - 1].trim() === o[l - 1].trim() && (!best || Math.abs(i - l) < Math.abs(best - l)))
        best = i;
    return best || Math.max(1, Math.min(l, n.length - tail));
  }, l = [at(a), at(z)];
  return [Math.min(...l), Math.max(...l)];
}
function linesOf(b, t) {
  const of = t.lines && t.parent !== null ? b.things.get(t.parent) : undefined;
  return of?.body?.t === "code" ? linesIn(of, t.lines) : null;
}
function linesIn(of, [a, z]) {
  if (of.body?.t !== "code")
    return null;
  const l = of.body.text.split(`
`), text = l.slice(a - 1, z).map((x) => x.trim()).filter(Boolean).join(" ");
  return a >= 1 && a <= z && a <= l.length ? { of, lines: [a, Math.min(z, l.length)], text } : null;
}
var atLines = ([a, z]) => a === z ? `line ${a}` : `lines ${a}-${z}`;
function path(b, id) {
  const p = [];
  while (id && !p.includes(id)) {
    p.push(id);
    id = b.things.get(id)?.parent ?? null;
  }
  return p;
}
function childrenOf(b) {
  const m = new Map;
  for (const t of b.things.values()) {
    const l = m.get(t.parent);
    l ? l.push(t) : m.set(t.parent, [t]);
  }
  return (id) => m.get(id) ?? [];
}
function sheets(b, as = "") {
  const out = new Map;
  const of = (id) => {
    const had = out.get(id);
    if (had !== undefined)
      return had;
    out.set(id, "");
    const t = b.things.get(id), up = t.parent ?? t.on, to = up && (b.things.has(up) ? up : b.aka.get(up)), at = t.page !== undefined || id === as ? id : to && b.things.has(to) ? of(to) : "";
    out.set(id, at);
    return at;
  };
  for (const id of b.things.keys())
    of(id);
  return out;
}
function lineOn(b, t, at = sheets(b)) {
  const up = t.parent ?? t.on;
  if (up === null && t.parent === null && t.on === null)
    return null;
  const to = up && (b.things.has(up) ? up : b.aka.get(up));
  return to && at.get(to) || "";
}
function leaves(b) {
  const at = sheets(b), ids = new Map([["", []]]);
  for (const t of b.things.values())
    if (t.page !== undefined)
      ids.set(t.id, []);
  for (const [id, leaf] of at)
    ids.get(leaf).push(id);
  const kids = childrenOf(b), count = (t) => 1 + (t.page !== undefined ? 0 : kids(t.id).reduce((n, k) => n + count(k), 0)), loose = ids.get("").map((i) => b.things.get(i)).filter((t) => !t.parent && !t.pin).map((t) => ({ t, n: count(t) })), most = Math.max(0, ...loose.map((x) => x.n)), middle = loose.find((x) => x.n * 2 >= most)?.t;
  return [...ids].map(([id, l]) => ({
    id,
    name: id ? plainly(b, glance(b.things.get(id)).head) : middle ? plainly(b, glance(middle).head) : "First page",
    in: id ? lineOn(b, b.things.get(id), at) : null,
    middle: id || middle?.id,
    ids: l,
    n: id ? b.things.get(id).page : -1
  })).sort((x, y) => x.n - y.n).map(({ n, ...l }) => l);
}
function view(b, leaf) {
  if (!leaf && ![...b.things.values()].some((t) => t.page !== undefined))
    return b;
  const at = sheets(b, leaf), many = new Map, things = new Map, then = !!leaf && b.things.get(leaf)?.page === undefined;
  for (const l of at.values())
    many.set(l, (many.get(l) ?? 0) + 1);
  for (const t of b.things.values())
    if (t.id === leaf)
      things.set(t.id, { ...t, parent: null, pin: undefined });
    else if (t.page !== undefined) {
      if (lineOn(b, t, at) === leaf)
        things.set(t.id, { ...t, body: undefined, holds: many.get(t.id) - 1, ...then && { pin: undefined } });
    } else if (at.get(t.id) === leaf)
      things.set(t.id, then && t.pin ? { ...t, pin: undefined } : t);
  const off = b.links.filter((l) => things.has(l.from) !== things.has(l.to));
  if (off.length) {
    const name = new Map(leaves(b).map((l) => [l.id, l.name]));
    for (const l of off) {
      const [here, there] = things.has(l.from) ? [l.from, l.to] : [l.to, l.from], t = things.get(here);
      if (t.holds !== undefined || b.things.get(there).state === "dropped")
        continue;
      things.set(here, { ...t, away: [...t.away ?? [], { id: there, name: name.get(at.get(there)) ?? "", word: l.word }] });
    }
  }
  return { ...b, things, links: b.links.filter((l) => things.has(l.from) && things.has(l.to)) };
}
function trunk(b, id, leaf) {
  const p = path(b, id), i = p.findIndex((x, n) => x === leaf || b.things.get(x).page !== undefined && (n > 0 || leaf === undefined));
  return i < 0 ? p : p.slice(0, i + 1);
}
function firmness(b) {
  const kids = childrenOf(b), out = new Map, busy = new Set;
  const of = (id) => {
    const had = out.get(id);
    if (had)
      return had;
    const t = b.things.get(id);
    if (busy.has(id))
      return { sure: "said" };
    busy.add(id);
    let r;
    if (t.state === "dropped")
      r = { sure: "dropped" };
    else {
      const bad = t.rests.find((i) => b.things.has(i) && ["dropped", "shaken"].includes(of(i).sure));
      if (bad)
        r = { sure: "shaken", because: bad };
      else if (t.state === "settled")
        r = { sure: "settled" };
      else if (t.kind === "ask")
        r = {
          sure: kids(id).some((k) => (k.kind === "idea" || k.kind === "so") && of(k.id).sure === "settled" && (k.stateAt ?? 0) >= (t.stateAt ?? 0)) ? "settled" : "said"
        };
      else if (t.src.some((s) => !unread(s)) || t.rests.some((i) => b.things.has(i) && of(i).sure !== "said"))
        r = { sure: "backed" };
      else if (kids(id).some((k) => (k.kind === "for" || k.kind === "fact") && ["backed", "settled"].includes(of(k.id).sure)))
        r = { sure: "backed" };
      else
        r = { sure: "said" };
    }
    busy.delete(id);
    out.set(id, r);
    return r;
  };
  for (const id of b.things.keys())
    of(id);
  return out;
}
var heard = (t, people) => Math.max(-1, ...Object.entries(t.hand).map(([by, n]) => people.includes(by) ? -1 : n));
var unheard = (t, people) => {
  const n = heard(t, people);
  return t.talk.filter((s) => !s.it && !s.of && people.includes(s.by) && s.n > n);
};
var saidOf = (b, id) => {
  const t = b.things.get(b.aka.get(id) ?? ""), said = t?.talk.find((s) => s.id === id);
  return t && said ? { t, said } : null;
};
function sparks(b, people) {
  const kids = childrenOf(b), last = (id) => Math.max(-1, ...kids(id).map((k) => Math.max(people.includes(k.by) ? -1 : k.born, last(k.id))));
  return [...b.things.values()].flatMap((t) => [
    ...people.includes(t.by) && !t.state && t.on !== null && t.body?.t !== "names" && heard(t, people) < t.born && last(t.id) < t.born && !kids(t.id).some((k) => people.includes(k.by) && !k.state) ? [{ id: t.id, t }] : [],
    ...unheard(t, people).map((said) => ({ id: said.id, t, said }))
  ]);
}
var waiting = (b, people) => [...new Set(sparks(b, people).map((s) => s.t))];
function spoke(t) {
  const last = Math.max(-1, ...t.talk.filter((s) => s.by === t.to && !s.it).map((s) => s.n));
  return last > (t.putAt ?? t.born) && !Object.entries(t.hand).some(([by, n]) => by !== t.to && n > last);
}
function asked(b, sure = firmness(b)) {
  const kids = childrenOf(b), said = (id, by) => kids(id).some((k) => k.by === by || said(k.id, by));
  return [...b.things.values()].filter((t) => t.to && !t.state && !t.guesses?.[t.to] && sure.get(t.id).sure !== "settled" && !spoke(t) && !trunk(b, t.id).some((i) => b.things.get(i).state === "dropped") && !said(t.id, t.to));
}
function past(b, sure = firmness(b), leaf) {
  const out = new Set;
  for (const t of b.things.values())
    if (trunk(b, t.id, leaf).some((i, n) => {
      const x = b.things.get(i), s = sure.get(i).sure;
      return s === "dropped" || n > 0 && x.kind === "ask" && s === "settled";
    }) && !(sure.get(t.id).sure === "settled" && t.kind !== "ask"))
      out.add(t.id);
  return out;
}
var wide = (s) => {
  let n = 0;
  for (const c of s)
    n += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/.test(c) ? 2 : 1;
  return n;
};
var words = (s) => (s.match(/[\u3400-\u9fff]|[^\s\u3400-\u9fff]+/g) || []).length;
var plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
function ago(at, now = Date.now()) {
  const s = Math.max(0, (now - at) / 1000);
  if (s < 60)
    return "just now";
  if (s < 3600)
    return `${Math.floor(s / 60)} min ago`;
  if (s < 86400)
    return `${Math.floor(s / 3600)} h ago`;
  return plural(Math.floor(s / 86400), "day") + " ago";
}
var GLANCE = 56;
function glance(t) {
  const s = t.text.split(`
`)[0];
  if (wide(s) <= GLANCE)
    return { head: s, cut: s !== t.text };
  let n = 0, i = 0;
  for (const c of s) {
    n += wide(c);
    if (n > GLANCE)
      break;
    i += c.length;
  }
  const part = s.slice(0, i), stop = Math.max(...[". ", "; ", ": ", ", ", " (", "。", "；", "：", "，", "？", "？ "].map((x) => part.lastIndexOf(x)));
  const at = stop > i * 0.4 ? stop : Math.max(part.lastIndexOf(" "), wide(part) > part.length * 1.4 ? i - 1 : 0) || i;
  return { head: s.slice(0, at).replace(/[\s,;:，；：(]+$/, "") + "…", cut: true };
}
var stamps = new WeakMap;
function stamp(y) {
  let v = stamps.get(y);
  if (!v) {
    let h = 5381;
    const s = JSON.stringify(y);
    for (let i = 0;i < s.length; i++)
      h = (h * 33 ^ s.charCodeAt(i)) >>> 0;
    stamps.set(y, v = h.toString(36));
  }
  return v;
}

// src/salience.ts
var DEPTH = [1.5, 0.75, 0.35];
var KIND = { ask: 0.35, so: 0.35, for: -0.2, against: -0.2, note: -0.15, fact: -0.1 };
var STEP = [0.4, 0.95, 1.65, 2.45];
var mentions = (b, id) => [
  ...new Set([...b.things.get(id).text.matchAll(/\[([^\]\s]{1,32})\]/g)].map((m) => m[1].toLowerCase()).filter((x) => x !== id && b.things.has(x)))
];
function ties(b) {
  const out = [], had = new Set, key = (a, z) => a < z ? a + `
` + z : z + `
` + a;
  const add = (a, z, word, way, rests) => {
    const k = key(a, z);
    if (had.has(k) || !b.things.has(a) || !b.things.has(z) || a === z)
      return;
    had.add(k);
    if (b.things.get(a).parent === z || b.things.get(z).parent === a) {
      if (!word)
        return;
    }
    out.push({ a, z, word, way, rests });
  };
  for (const l of b.links)
    add(l.from, l.to, l.word, l.way, false);
  for (const t of b.things.values()) {
    for (const r of t.rests)
      add(t.id, r, "", false, true);
    for (const m of mentions(b, t.id))
      add(t.id, m, "", false, false);
  }
  return out;
}
function ground(b, people = [], leaf) {
  const at = sheets(b, leaf), shown = leaf === undefined ? b : view(b, leaf), kids = childrenOf(b), wait = new Set(waiting(b, people).map((t) => t.id)), sure = firmness(b), yours = new Set(asked(b, sure).map((t) => t.id)), old = past(b, sure, leaf), calls = new Set([...yours].map((id) => at.get(id))), deg = new Map, out = new Map;
  for (const t of ties(b)) {
    deg.set(t.a, (deg.get(t.a) ?? 0) + 1);
    deg.set(t.z, (deg.get(t.z) ?? 0) + 1);
  }
  const warm = new Map;
  for (const t of b.things.values()) {
    let h = Math.exp(-(b.n - 1 - t.n) / 3);
    for (const i of path(b, t.id)) {
      if ((warm.get(i) ?? 0) < h)
        warm.set(i, h);
      h *= 0.55;
    }
  }
  for (const { id, holds } of shown.things.values()) {
    const t = b.things.get(id), why = [], p = trunk(b, t.id, leaf), d = p.length - 1, k = kids(t.id).filter((x) => x.state !== "dropped").length, n = deg.get(t.id) ?? 0;
    let w = (DEPTH[d] ?? 0) + (KIND[t.kind] ?? 0) + t.lift * 0.8 + Math.min(0.9, k * 0.16) + Math.min(1, n * 0.2);
    if (t.lift > 0)
      why.push("raised");
    if (t.lift < 0)
      why.push("lowered");
    if (k > 3)
      why.push(`${k} under it`);
    if (n > 1)
      why.push(`${n} ties`);
    if (people.includes(t.by)) {
      w += 0.4;
      why.push(t.by + "'s");
    }
    if (wait.has(t.id)) {
      w += 0.6;
      why.push("waiting");
    }
    if (yours.has(t.id)) {
      w += 1;
      why.push("for " + t.to);
    } else if (holds !== undefined && calls.has(t.id)) {
      w += 0.6;
      why.push("something waits on its page");
    }
    if (old.has(t.id) || t.kind === "ask" && sure.get(t.id).sure === "settled" || t.kind === "do" && t.state === "settled") {
      w -= 0.6;
      why.push("decided");
    }
    const gone = p.some((i) => b.things.get(i).state === "dropped");
    if (gone)
      w = Math.min(w * 0.2, 0.3);
    const heat = gone ? 0 : warm.get(t.id) ?? 0;
    if (heat > 0.5)
      why.push("just now");
    out.set(t.id, {
      weight: w,
      heat,
      up: Math.max(0, w) + heat * 0.7,
      tier: Math.max(holds !== undefined && !gone ? 1 : 0, STEP.filter((s) => w >= s).length),
      why,
      ...yours.has(t.id) && { put: true },
      ...(gone || old.has(t.id)) && { past: gone ? 2 : 1 }
    });
  }
  const pages = new Map;
  for (const x of [...out].sort((x, y) => y[1].weight - x[1].weight)) {
    const l = leaf ?? at.get(x[0]);
    pages.get(l)?.push(x) ?? pages.set(l, [x]);
  }
  for (const high of pages.values())
    for (const [tier, most] of [
      [4, 2],
      [3, 3 + Math.floor(high.length / 25)]
    ])
      for (const [, g] of high.filter(([, g]) => g.tier === tier).slice(most))
        g.tier--;
  return out;
}

// src/map.ts
var DOT = 11;
var SMALL = 0.45;
var TYPE = [
  { size: 13, wide: 300 },
  { size: 14.5, wide: 300 },
  { size: 17, wide: 230 },
  { size: 22, wide: 290 },
  { size: 34, wide: 410 }
];
var LEAD = 1.3;
var PAD = { x: 10, y: 6 };
var FACE = [28, 32, 38, 48, 66];
var FACED = 9;
var ROOM = { x: 14 };
var MOST = { w: 1000, h: 900 };
var pageSize = (b) => ({
  w: Math.max(80, Math.min(MOST.w, b.w ?? 340)),
  h: Math.max(40, Math.min(MOST.h, b.h ?? 260))
});
function start(b, least = 0) {
  const cut = (n, most, one) => n > most + 3 ? { n: most, left: `${n - most} more ${one}` } : null;
  if (b.t === "code") {
    const l = b.text.split(`
`), c = cut(l.length, Math.min(80, Math.max(14, least)), "lines");
    if (c)
      return { body: { ...b, text: l.slice(0, c.n).join(`
`) }, left: c.left };
    if (b.text.length > 1400 && !least)
      return { body: { ...b, text: b.text.slice(0, 1200) + " …" }, left: `${b.text.length - 1200} more letters` };
  }
  if (b.t === "table") {
    const c = cut(b.rows.length - 1, 9, "rows");
    if (c)
      return { body: { ...b, rows: b.rows.slice(0, c.n + 1) }, left: c.left };
  }
  if (b.t === "bars") {
    const c = cut(b.rows.length, 12, "bars");
    if (c)
      return { body: { ...b, rows: b.rows.slice(0, c.n) }, left: c.left };
  }
  return { body: b, left: "" };
}
var reach = (b, t) => {
  let n = 0;
  if (t.body?.t === "code") {
    for (const x of b.things.values())
      if (x.parent === t.id && x.lines)
        n = Math.max(n, x.lines[1]);
  }
  return n;
};
function bodySize(whole, b, least = 0) {
  const { body, left } = start(whole, least), s = sizeOne(body, b);
  return left ? { w: s.w, h: s.h + 24 } : s;
}
function sizeOne(b, on) {
  if (b.t === "html")
    return pageSize(b);
  if (b.t === "svg") {
    const k = Math.min(1, 380 / b.w, 420 / b.h);
    return { w: Math.round(b.w * k), h: Math.round(b.h * k) };
  }
  if (b.t === "image") {
    const k = Math.min(1, Math.min(b.at ?? 380, 380) / b.w, 420 / b.h);
    return { w: Math.max(60, Math.round(b.w * k)), h: Math.round(b.h * k) };
  }
  if (b.t === "bars") {
    const label = b.rows.map((r) => wrap(r.label, 170 / (13.5 * 1.04))), n = b.rows.map((r) => ems(r.n.toLocaleString("en") + (r.unit ? " " + r.unit : "")));
    return {
      w: Math.ceil(Math.max(280, Math.max(...label.map((l) => l.w), ...n.map(() => 0)) * 14 + Math.max(0, ...n) * 14 + 64)),
      h: label.reduce((h, l) => h + l.n * 20.25 + 5, -1)
    };
  }
  if (b.t === "table") {
    const { w, h } = tableShape(b.rows, on);
    return { w, h };
  }
  if (b.t === "guess") {
    const { w, h } = guessShape(b, on);
    return { w, h };
  }
  if (b.t === "names") {
    const { w, h } = namesShape(b.of);
    return { w, h };
  }
  const { w, h } = codeShape(b.text);
  return { w, h };
}
function namesShape(l) {
  const pics = l.filter((w) => w.pic), faces = pics.length > 2 ? pics.slice(0, 9) : [], left = l.length - faces.length, em = 12.5 * 1.04;
  if (faces.length) {
    const words = left ? `+${left}` : "";
    return { w: Math.ceil(faces.length * 20 + 8 + ems(words) * em + (left ? 8 : 0)), h: 28, faces, words };
  }
  let words = "", n = 0;
  for (const w of l) {
    const next = words + (n ? ", " : "") + w.name;
    if (n && ems(next) * em > 210)
      break;
    words = next;
    n++;
  }
  words = cut(words, 60) + (n < l.length ? `, +${l.length - n}` : "");
  return { w: Math.ceil(ems(words) * em) + 6, h: 20, faces, words };
}
var CODE = { em: 7.8, line: 19.5, x: 12, y: 10 };
function codeShape(text) {
  const l = text.replace(/\t/g, "  ").split(`
`), gut = l.length > 1 ? String(l.length).length * CODE.em + 12 : 0, long = Math.max(...l.map(wide)) * CODE.em, w = Math.min(460, Math.max(180, long + gut + CODE.x * 2 + 2)), at = [0];
  const lines = l.map((x) => broken(x, Math.floor((w - gut - CODE.x * 2) / CODE.em + 0.01)));
  for (const { cuts } of lines)
    at.push(at.at(-1) + cuts.length + 1);
  return { w: Math.ceil(w), h: at.at(-1) * CODE.line + CODE.y * 2, gut, at, lines };
}
function broken(line, cols) {
  const hang = Math.min(line.search(/\S|$/) + 2, cols >> 1), cuts = [];
  let from = 0, n = 0, best = 0, good = 0, i = 0;
  if (wide(line) <= cols)
    return { cuts, hang };
  for (const c of line) {
    const k = /[\p{M}\u200d]/u.test(c) || line[i - 1] === "‍" ? 0 : wide(c);
    if (k && c !== " " && n + k > cols && i > from) {
      const cut = best > from ? best : i;
      cuts.push(cut);
      n = hang + wide(line.slice(cut, i));
      from = cut;
      best = good = 0;
    }
    n += k;
    i += c.length;
    const now = n < cols / 2 ? 0 : c === " " ? 2 : /[,;:)(\]}[{|&/.=+?-]/.test(c) ? 1 : 0;
    if (now && now >= good)
      [best, good] = [i, now];
  }
  return { cuts: cuts.filter((x) => x < line.trimEnd().length), hang };
}
function guessShape(b, on) {
  const em = 14 * 1.04, w = 300, told = (s) => on ? spoken(on, s) : s, long = Math.max(...b.choices.map((c) => ems(told(c.text)) * em)), n = b.choices.length, cols = n === 1 ? 1 : [n, n === 4 ? 2 : 1].find((k) => k < 5 && long + 20 <= (w - 8 * (k - 1)) / k) ?? 1, rows = Array.from({ length: Math.ceil(n / cols) }, (_, i) => cols > 1 || n === 1 ? 38 : 18 + 20 * wrap(told(b.choices[i].text), (w - 26) / em).n), say = Math.max(...b.choices.map((_, i) => wrap(told(answer(b, i)) + " Again", w / em).n));
  return { w, cols, rows, say, h: rows.reduce((a, x) => a + x + 8, 0) + say * 20 };
}
function answer(b, n) {
  const right = b.choices[b.right], end = (s) => !s ? "" : /[.!?…。！？」)`]$/.test(s) ? s : s + ".", why = end(b.choices[n].why);
  return (b.choices.length === 1 ? [end(right.text), why] : n === b.right ? ["Yes.", why] : ems(right.text) < 12 ? [why, `It's ${end(right.text)}`, end(right.why)] : ["Not quite.", why, end(right.why)]).filter(Boolean).join(" ");
}
function tableShape(raw, on) {
  if (!raw.length)
    return { w: 200, h: 4, cols: [] };
  const rows = on ? raw.map((r) => r.map((c) => spoken(on, c))) : raw, long = (s) => ems(s) * 13.5 * 1.04, want = rows[0].map((_, i) => Math.min(210, Math.max(26, ...rows.map((r) => long(r[i]))) + 20)), all = want.reduce((n, x) => n + x, 0), w = Math.round(Math.max(200, Math.min(470, all))), cols = want.map((x) => x * w / all);
  return {
    w,
    cols,
    h: rows.reduce((n, r) => n + 11 + 20.25 * Math.max(1, ...r.map((c, i) => wrap(c, Math.max(12, cols[i] - 20) / (13.5 * 1.04)).n)), 0) + 2
  };
}
var NARROW = /[iljI.,:;'’!|()[\] ]/;
var SLIM = /[frt\-"“”/]/;
var BROAD = /[mwMW@%—]/;
var SIGN = /[\u2190-\u21ff\u2300-\u27bf\u2b00-\u2bff]/;
var PICTURE = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
var JOINED = /[\u200d\ufe0e\ufe0f\u{1f3fb}-\u{1f3ff}]/u;
var AS = { code: "", gap: "", edge: "", mark: "", talk: "", leaf: "", face: "", big: "" };
var OWN = {
  [AS.code]: 0.55,
  [AS.gap]: 0.27,
  [AS.edge]: 0.3,
  [AS.mark]: 0.85,
  [AS.talk]: 1.35,
  [AS.leaf]: 0.6,
  [AS.face]: 1.4,
  [AS.big]: 0
};
var letter = (c) => OWN[c] ?? (wide(c) === 2 ? 1 : JOINED.test(c) ? 0 : SIGN.test(c) ? 1 : PICTURE.test(c) ? 1.1 : NARROW.test(c) ? 0.27 : SLIM.test(c) ? 0.375 : BROAD.test(c) ? 0.84 : /[A-Z]/.test(c) ? 0.67 : /\d/.test(c) ? 0.62 : 0.555);
var ems = (s) => {
  let k = 0;
  for (const c of s)
    k += letter(c);
  return k;
};
var letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
var cut = (s, n) => {
  if (s.length <= n)
    return s;
  let out = "";
  for (const { segment } of letters.segment(s)) {
    if (out.length + segment.length > n - 1)
      break;
    out += segment;
  }
  return out.trimEnd() + "…";
};
var NAMED = 26;
var LINKED = 40;
var spoken = (b, s) => !/[`*[:@]/.test(s) ? s : calling(b, s, (w) => (w.pic ? AS.face : "") + w.name).replace(/`([^`]+)`/g, (_, c) => AS.edge + [...c].map((x) => x === " " ? " " + AS.gap : wide(x) === 2 ? x : AS.code).join("") + AS.edge).replace(/\*\*(.+?)\*\*/g, "$1").replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1$2").replace(/\[([^\]\s]{1,32})\]/g, (all, id) => {
  const t = b.things.get(id.toLowerCase());
  return t ? cut(plainly(b, glance(t).head), NAMED) : all;
}).replace(/(^|[\s(])https:\/\/([^\s<)]+)/g, (_, a, u) => a + u.replace(/^www\./, "").slice(0, LINKED));
function wrap(s, max, even = false) {
  if (even) {
    let l = wrap(s, max);
    if (l.n > 1)
      for (let m = max * 0.96;m > max * 0.45; m *= 0.96) {
        const t = wrap(s, m);
        if (t.n > l.n)
          break;
        l = t;
      }
    return l;
  }
  let n = 1, x = 0, w = 0;
  for (const part of s.match(/[\u2e80-\u9fff\uff00-\uffef]|[^\s\u2e80-\u9fff\uff00-\uffef]+|\s+/g) ?? []) {
    const k = ems(part);
    if (/^\s/.test(part)) {
      x += k;
      continue;
    }
    if (x > 0 && x + k > max) {
      n++;
      x = 0;
    }
    x += k;
    while (x > max) {
      n++;
      w = max;
      x -= max;
    }
    w = Math.max(w, x);
  }
  return { n, w };
}
var HEFT = [1.05, 1.025, 1.025, 1.045, 1.05];
var sizes = new WeakMap;
function sizeOf(b, t, tier, past = 0) {
  const who = faceOf(b, t), said = (who ? AS.big + who.name : spoken(b, glance(t).head)) + (t.state === "settled" && !MARKED.has(t.kind) ? AS.mark : "") + (t.holds !== undefined ? AS.leaf + AS.code.repeat(String(t.holds).length) : t.talk.length ? AS.talk + AS.gap.repeat(String(t.talk.length).length) : ""), least = past === 2 ? 0 : reach(b, t), as = least + (t.body?.t === "table" && t.body.rows.some((r) => r.some((c) => c.includes("["))) ? said + JSON.stringify(t.body.rows.map((r) => r.map((c) => spoken(b, c)))) : said);
  if (t.away && past !== 2)
    return withAway(sizeOf(b, { ...t, away: undefined }, tier, past), t.away);
  let l = sizes.get(t);
  if (l?.as !== as)
    sizes.set(t, l = { as, l: [] });
  return l.l[tier * 3 + past] ??= reckon(b, t, said, tier, past, least);
}
var withAway = (s, l) => ({
  w: Math.max(s.w, Math.ceil(ems(awayName(l)) * 12 * 1.04) + 20 + PAD.x * 2),
  h: s.h + 19
});
var awayName = (l) => cut(l[0].name, NAMED) + (l.length > 1 ? ` +${l.length - 1}` : "");
var faceOf = (b, t) => {
  const w = t.text[0] === "@" && t.holds === undefined && !GLYPHED.has(t.kind) ? alone(b, t) : undefined;
  return w?.pic || w?.faces ? w : undefined;
};
function reckon(b, t, said, tier, past, least) {
  const k = TYPE[tier], face = said[0] === AS.big ? FACE[tier] : 0, glyph = GLYPHED.has(t.kind) ? 18 : face && face + FACED, em = k.size * HEFT[tier] * (t.kind === "so" ? 1.04 : 1), l = wrap(said, k.wide / em, true), full = past < 2 && t.body ? bodySize(t.body, b, least) : undefined, k0 = past && full && t.body && (t.body.t === "html" || t.body.t === "image" || t.body.t === "svg") ? SMALL : 1, body = full && { w: full.w * k0, h: full.h * k0 };
  return {
    w: Math.ceil(Math.max(l.w * em + 3 + glyph, body?.w ?? 0) + PAD.x * 2),
    h: Math.ceil(Math.max(l.n * k.size * LEAD, face) + (body ? body.h + 10 : 0) + PAD.y * 2)
  };
}
var GLYPHED = new Set(["ask", "for", "against", "so", "do"]);
var MARKED = new Set(["ask", "do", "so"]);
var over2 = (a, x, y, q, mx, my) => Math.abs(a.x + x - q.x) < (a.w + q.w) / 2 + mx && Math.abs(a.y + y - q.y) < (a.h + q.h) / 2 + my;

class Near {
  cells = new Map;
  static C = 160;
  each(b, x, y, m, f) {
    const C = Near.C;
    for (let i = Math.floor((b.x + x - b.w / 2 - m) / C);i <= Math.floor((b.x + x + b.w / 2 + m) / C); i++)
      for (let j = Math.floor((b.y + y - b.h / 2 - m) / C);j <= Math.floor((b.y + y + b.h / 2 + m) / C); j++)
        if (f(i * 65536 + j))
          return true;
    return false;
  }
  add(b) {
    this.each(b, 0, 0, 0, (k) => {
      const l = this.cells.get(k);
      l ? l.push(b) : this.cells.set(k, [b]);
    });
  }
  past(l, x, y, way, m) {
    let d = 0;
    for (let more = true, i = 0;more && i < 500; i++) {
      more = false;
      for (const b of l)
        this.each(b, x, y + d * way, m, (k) => {
          for (const q of this.cells.get(k) ?? [])
            if (over2(b, x, y + d * way, q, m, m)) {
              d += (b.h + q.h) / 2 + m + 0.5 - (b.y + y + d * way - q.y) * way;
              more = true;
            }
        });
    }
    return d;
  }
  hit(l, x, y, m) {
    return l.some((b) => this.each(b, x, y, m, (k) => !!this.cells.get(k)?.some((q) => over2(b, x, y, q, m, m))));
  }
}
var SHAPE = 1.55;
var AIR = { first: 28, col: 44, row: 30, half: 17 };

class Atlas {
  people;
  leaf;
  board = empty();
  seen = this.board;
  spots = new Map;
  land = new Map;
  column = new Map;
  slot = new Map;
  at = new Map;
  tried = new Map;
  had = new Map;
  centre = "";
  constructor(people = [], leaf = "") {
    this.people = people;
    this.leaf = leaf;
  }
  step(e, undone) {
    if (!undone.has(e.id))
      for (const op of e.ops) {
        apply(this.board, op, e);
        if (op.op === "anew" && (op.on ?? this.leaf) === this.leaf) {
          for (const m of [this.slot, this.column, this.tried, this.had])
            m.clear();
          for (const id of [...this.at.keys()])
            if (id !== this.centre && !this.seen.things.get(id)?.pin)
              this.at.delete(id);
        }
      }
    this.board.n++;
    this.lay();
  }
  lay() {
    const whole = this.board, b = this.seen = view(whole, this.leaf), kids = childrenOf(b), size = new Map;
    this.land = ground(whole, this.people, this.leaf);
    const points = new Map, aim = new Map;
    for (const t of b.things.values()) {
      const l = t.lines && t.holds === undefined ? linesOf(b, t) : null;
      if (l && this.land.get(l.of.id).past !== 2)
        points.set(t.id, l);
    }
    const small = new Set, rows = new Map, holder = (id) => {
      let p = b.things.get(id).parent;
      while (p && small.has(p))
        p = b.things.get(p).parent;
      return p;
    };
    for (const t of b.things.values()) {
      const g = this.land.get(t.id);
      if (t.parent && !t.pin && g.tier === 0 && !g.put && (!t.body || g.past === 2) && t.holds === undefined && !points.has(t.id))
        small.add(t.id);
    }
    for (const t of b.things.values())
      if (!small.has(t.id)) {
        const l = [], walk = (id) => {
          for (const k of kids(id))
            if (small.has(k.id)) {
              l.push(k.id);
              walk(k.id);
            }
        };
        walk(t.id);
        if (l.length)
          rows.set(t.id, l);
      }
    for (const [id, l] of rows)
      if (l.length === 1) {
        small.delete(l[0]);
        rows.delete(id);
      }
    for (const t of b.things.values()) {
      if (small.has(t.id))
        continue;
      const g = this.land.get(t.id), { w, h } = sizeOf(whole, t, g.tier, g.past), n = rows.get(t.id)?.length ?? 0, per = Math.max(10, Math.floor((w - PAD.x * 2) / DOT)), row = n && Math.ceil(n / per) * DOT + 3;
      size.set(t.id, {
        id: t.id,
        x: 0,
        y: 0,
        w: Math.max(w, Math.min(n, per) * DOT + PAD.x * 2),
        h: h + row + (g.put ? 14 : 0),
        tier: g.tier,
        dir: 0,
        ...row && { row }
      });
    }
    for (const [id, { of, lines }] of points) {
      const g = this.land.get(of.id), { at } = codeShape(start(of.body, reach(whole, of)).body.text), words = sizeOf(whole, of, g.tier, 2).h - PAD.y;
      aim.set(id, Math.round((g.put ? 14 : 0) + words + 8 + CODE.y + (at[lines[0] - 1] + at[lines[1]]) / 2 * CODE.line - size.get(of.id).h / 2));
    }
    const mine = new Map, own = (id) => {
      let l = mine.get(id);
      if (!l)
        mine.set(id, l = kids(id).flatMap((k) => k.pin ? [] : small.has(k.id) ? own(k.id) : [k]));
      return l;
    };
    const tree = (id, sx, sy, deep) => {
      const me = { ...size.get(id), dir: sx }, beside = notes(id, sx, deep), k = own(id).filter((x) => !aim.has(x.id) || x.parent !== id), low = Math.max(me.h / 2, ...beside.map((q) => q.y * sy + q.h / 2));
      if (!k.length)
        return [me, ...beside];
      if (deep === 2 && !beside.length) {
        const l = stack(k, sx, 1, me.w / 2 + 34, deep + 1), h = l.filter((q) => k.some((x) => x.id === q.id)), mid = (h[0].y + h.at(-1).y) / 2;
        for (const q of l)
          q.y -= mid;
        return [me, ...l];
      }
      const out = [me], under = (k, x0) => {
        const l = stack(k, sx, sy, x0, deep + 1), edge = Math.min(...l.map((q) => q.y * sy - q.h / 2));
        for (const q of l)
          q.y += sy * (low + 5 - edge);
        return l;
      };
      let x0 = 24 - me.w / 2;
      for (const [c, col] of (deep === 1 ? this.fold(id, k, (l) => {
        const s = under(l, x0);
        return { w: Math.max(...s.map((q) => q.x * sx + q.w / 2)) - x0, h: Math.max(...s.map((q) => q.y * sy + q.h / 2)) - low };
      }) : [k]).entries()) {
        const l = under(col, x0), ids = new Set(col.map((t) => t.id));
        if (c) {
          for (const q of l)
            if (ids.has(q.id))
              q.over = true;
        }
        out.push(...l);
        x0 = Math.max(me.w / 2 + 4, ...out.map((q) => q.x * sx + q.w / 2)) + AIR.col;
      }
      return [...out, ...beside];
    };
    const notes = (id, sx, deep) => {
      const l = own(id).filter((x) => aim.has(x.id) && x.parent === id).sort((x, y) => x.lines[0] - y.lines[0] || x.lines[1] - y.lines[1] || x.born - y.born);
      if (!l.length)
        return [];
      const x0 = size.get(id).w / 2 + 46, block = [];
      let y = 0;
      const all = l.map((k) => {
        const t = tree(k.id, sx, 1, Math.max(2, deep + 1)), top = Math.min(...t.map((q) => q.y - q.h / 2));
        const at = y - top;
        y = at + Math.max(...t.map((q) => q.y + q.h / 2)) + 10;
        block.push({ at: aim.get(k.id) - at, n: 1 });
        while (block.length > 1 && block.at(-2).at > block.at(-1).at) {
          const b = block.pop(), a = block.pop();
          block.push({ at: (a.at * a.n + b.at * b.n) / (a.n + b.n), n: a.n + b.n });
        }
        return { t, at };
      });
      const by = block.flatMap((b) => Array(b.n).fill(b.at));
      return all.flatMap(({ t, at }, i) => {
        const x = sx * (x0 + t[0].w / 2);
        for (const q of t) {
          q.x += x;
          q.y += at + by[i];
        }
        return t;
      });
    };
    const stack = (l, sx, sy, x0, deep) => {
      const out = [];
      let big = false;
      for (const k of l) {
        const t = tree(k.id, sx, sy, deep), x = sx * (x0 + t[0].w / 2), much = t.length > 1, air = much || big ? 17 : 8;
        let y = out.length ? -Infinity : 0;
        for (const p of t) {
          p.x += x;
          for (const q of out)
            if (Math.abs(p.x - q.x) < (p.w + q.w) / 2 + ROOM.x)
              y = Math.max(y, q.y * sy + (q.h + p.h) / 2 + air - p.y * sy);
        }
        for (const p of t) {
          p.y += y * sy;
          out.push(p);
        }
        big = much;
      }
      return out;
    };
    const isles = [...b.things.values()].filter((t) => !t.parent || t.pin).map((t) => ({ t, n: 0 })), count = (id) => own(id).reduce((n, k) => n + count(k.id), 1 + (rows.get(id)?.length ?? 0));
    for (const i of isles)
      i.n = count(i.t.id);
    const loose = isles.filter((i) => !i.t.pin).sort((x, y) => y.n - x.n), old = loose.find((i) => i.t.id === this.centre), main = old && old.n * 2 >= loose[0].n ? old : loose[0];
    this.centre = main?.t.id ?? "";
    const is = (k) => {
      const z = size.get(k);
      return `${k} ${z.w} ${z.h}${aim.has(k) ? "@" + aim.get(k) : ""}(${own(k).map((x) => is(x.id)).join()})`;
    }, sig = new Map(isles.map((i) => [i.t.id, is(i.t.id)])), same = (i) => !!this.had.get(i.t.id)?.is.endsWith("|" + sig.get(i.t.id)), pin = (i) => i.t.pin ? `${i.t.pin.x},${i.t.pin.y}` : "", fresh = (i) => this.at.get(i.t.id)?.pin !== pin(i), turns = (l) => [
      ...l.filter((i) => i.t.pin && fresh(i)),
      ...l.filter((i) => !(i.t.pin && fresh(i)) && same(i)),
      ...l.filter((i) => !(i.t.pin && fresh(i)) && !same(i))
    ], near = new Near, out = new Map, c0 = (main && this.at.get(main.t.id)) ?? { x: 0, y: 0 }, from = (i) => i.t.parent ? this.spots.get(holder(i.t.id) ?? i.t.parent) ?? c0 : undefined, was = (i) => i.t.pin && fresh(i) ? i.t.pin : this.at.get(i.t.id) ?? i.t.pin ?? c0, keep = (i, p) => this.at.set(i.t.id, { x: p.x, y: p.y, pin: pin(i) }), put = (l, p) => {
      for (const q of l) {
        q.x = Math.round(q.x + p.x);
        q.y = Math.round(q.y + p.y);
        near.add(q);
        out.set(q.id, q);
      }
    }, shape = (i, how, grow) => {
      const id = i.t.id, now = `${how}|${sig.get(id)}`, had = this.had.get(id);
      if (had?.is === now)
        return had.boxes.map((q) => ({ ...q, tier: size.get(q.id).tier }));
      const l = grow();
      this.had.set(id, { is: now, boxes: l.map((q) => ({ ...q })) });
      return l;
    }, star = (i, p, way) => {
      const me = size.get(i.t.id), beside = notes(i.t.id, 1, 1), on = beside.length ? way?.(beside, 0, 0, 1) ?? 0 : 0;
      for (const q of beside)
        q.y += on;
      const [, ...rest] = this.around({ ...me, h: 2 * Math.max(me.h / 2, ...beside.map((q) => Math.abs(q.y) + q.h / 2)) }, own(i.t.id).filter((k) => !aim.has(k.id) || k.parent !== i.t.id).map((k) => k.id), (k, sx, sy) => tree(k, sx, sy, 1), (q) => near.hit([q], p.x, p.y, 8), way);
      return [{ ...me }, ...beside, ...rest];
    };
    const stay = [...main ? [main] : [], ...turns(isles.filter((i) => i.t.pin && !i.t.parent))], place = new Map;
    for (const i of stay) {
      const me = { ...size.get(i.t.id) };
      let p = was(i);
      if (near.hit([me], p.x, p.y, 1))
        p = seek(near, [me], p, 6);
      keep(i, p);
      place.set(i, p);
      put([me], p);
    }
    for (const i of turns(isles.filter((i) => i.t.pin && i.t.parent))) {
      let p = was(i);
      const o = from(i), sx = p.x >= o.x ? 1 : -1, sy = p.y >= o.y ? 1 : -1, l = shape(i, `${sx},${sy}`, () => tree(i.t.id, sx, sy, 1));
      if (near.hit(l, p.x, p.y, 1))
        p = seek(near, l, p, 6);
      keep(i, p);
      put(l, p);
    }
    for (const i of [...stay.slice(main ? 1 : 0), ...main ? [main] : []]) {
      const p = place.get(i);
      const inTheWay = out.size > 1 ? [...out.values()].map((q) => `${q.x},${q.y},${q.w},${q.h}`).join(" ") : "";
      put(shape(i, inTheWay && `${p.x},${p.y} ${inTheWay}`, () => star(i, p, (l, x, y, sy) => near.past(l, p.x + x, p.y + y, sy, 8))).slice(1), p);
    }
    for (const i of turns(isles.filter((i) => i !== main && !i.t.pin))) {
      let p = was(i);
      const l = shape(i, "", () => star(i, p, null)), old = this.at.has(i.t.id);
      if (!old || near.hit(l, p.x, p.y, 14))
        p = seek(near, l, p, old ? 26 : 56);
      keep(i, p);
      put(l, p);
    }
    for (const id of [...this.at.keys()])
      if (!isles.some((i) => i.t.id === id)) {
        this.at.delete(id);
        this.had.delete(id);
      }
    const dots = new Map;
    for (const [id, l] of rows) {
      const q = out.get(id);
      if (!q)
        continue;
      const per = Math.max(1, Math.floor((q.w - PAD.x * 2) / DOT));
      for (const [i, k] of l.entries())
        dots.set(k, {
          x: q.x - q.w / 2 + PAD.x + i % per * DOT + DOT / 2,
          y: q.y + q.h / 2 - q.row + Math.floor(i / per) * DOT + DOT / 2,
          w: DOT,
          h: DOT,
          tier: 0,
          dir: q.dir,
          in: id
        });
    }
    this.spots = new Map([...b.things.values()].flatMap(({ id, parent }) => {
      const q = out.get(id), of = q && parent && holder(id);
      if (!q)
        return dots.has(id) ? [[id, dots.get(id)]] : [];
      const { x, y, w, h, tier, dir, over, row } = q;
      return [
        [
          id,
          {
            x,
            y,
            w,
            h,
            tier,
            dir,
            ...over && { over },
            ...row && { row },
            ...aim.has(id) && { aim: aim.get(id) },
            ...of && of !== parent && { of }
          }
        ]
      ];
    }));
  }
  fold(of, k, box) {
    const one = box(k), n = one.h < 720 ? 1 : Math.max(1, Math.min(4, k.length, Math.round(Math.sqrt(1.7 * one.h / one.w)))), tall = new Map(k.map((t) => [t.id, box([t]).h + 14])), all = [...tall.values()].reduce((a, x) => a + x, 0), col = (t) => {
      const l = this.column.get(t.id);
      return l?.of === of ? l.c : undefined;
    };
    const deal = () => {
      let c = 0, y = 0;
      for (const t of k) {
        const h = tall.get(t.id);
        if (c < n - 1 && y > 0 && y + h / 2 > all / n) {
          c++;
          y = 0;
        }
        this.column.set(t.id, { of, c });
        y += h;
      }
    };
    if (!k.some((t) => col(t) !== undefined))
      deal();
    else {
      const high = Array(Math.max(n, ...k.map((t) => (col(t) ?? 0) + 1))).fill(0);
      for (const t of k)
        if (col(t) !== undefined)
          high[col(t)] += tall.get(t.id);
      for (const t of k)
        if (col(t) === undefined) {
          const c = high.indexOf(Math.min(...high));
          this.column.set(t.id, { of, c });
          high[c] += tall.get(t.id);
        }
      if (Math.max(...high) > 900 && Math.max(...high) > all / n * 1.6)
        deal();
    }
    const cols = [];
    for (const t of k)
      (cols[col(t)] ??= []).push(t);
    return cols.filter(Boolean);
  }
  around(me, ids, grow, taken, way) {
    if (!ids.length)
      return [{ ...me }];
    const box = (l, sx, sy) => ({
      w: Math.max(...l.map((q) => q.x * sx + q.w / 2)) - Math.min(...l.map((q) => q.x * sx - q.w / 2)),
      h: Math.max(...l.map((q) => q.y * sy + q.h / 2)) - Math.min(...l.map((q) => q.y * sy - q.h / 2))
    });
    const real = new Map(ids.map((i) => [i, box(grow(i, 1, 1), 1, 1)]));
    const key = (s) => s.sx + "," + s.sy, put = (m, s, z) => {
      const l = m.get(key(s)) ?? [];
      m.set(key(s), l);
      while (l.length <= s.c)
        l.push({ w: 0, h: 0 });
      l[s.c].w = Math.max(l[s.c].w, z.w);
      l[s.c].h += z.h + (l[s.c].h ? AIR.row : 0);
    };
    const spread = (m) => {
      const side = (sx) => Math.max(me.w / 2, ...[1, -1].map((sy) => (m.get(sx + "," + sy) ?? []).reduce((n, c) => n + c.w + AIR.col, 0))), rise = (sy) => Math.max(0, ...[1, -1].flatMap((sx) => (m.get(sx + "," + sy) ?? []).map((c) => c.h + AIR.first)));
      return Math.max((side(1) + side(-1)) / SHAPE, rise(1) + rise(-1) + me.h);
    };
    const choose = (l, slots, z) => {
      const m = new Map;
      for (const [i, s] of slots)
        if (real.has(i))
          put(m, s, z(i));
      for (const i of l) {
        if (slots.has(i))
          continue;
        let best = { cost: Infinity, s: { sx: 1, sy: 1, c: 0 } };
        for (const [n, [sx, sy]] of [
          [1, 1],
          [-1, 1],
          [1, -1],
          [-1, -1]
        ].entries())
          for (let c = 0;c <= (m.get(sx + "," + sy)?.length ?? 0); c++) {
            const s = { sx, sy, c }, l = m.get(key(s)) ?? [], was = l[c] && { ...l[c] };
            put(m, s, z(i));
            const wide = spread(m);
            was ? l[c] = was : m.get(key(s)).pop();
            const cost = wide + n * 4 + c * 12 + (was?.h ?? 0) * 0.6 + (taken({ ...me, x: sx * (AIR.half + 150), y: sy * (me.h / 2 + 70), w: 280, h: 90 }) ? 300 : 0);
            if (cost < best.cost)
              best = { cost, s };
          }
        slots.set(i, best.s);
        put(m, best.s, z(i));
      }
      return m;
    };
    const roomy = (i) => {
      const r = real.get(i);
      return { w: Math.max(420, r.w), h: Math.max(260, r.h) };
    }, mine = new Map(ids.flatMap((i) => this.slot.has(i) ? [[i, this.slot.get(i)]] : []));
    choose(ids, mine, roomy);
    const now = new Map;
    for (const [i, s] of mine)
      put(now, s, real.get(i));
    let anew = mine, least = spread(now);
    if (ids.length > 3 && least > Math.max(700, (this.tried.get(me.id) ?? 0) * 1.05)) {
      this.tried.set(me.id, least);
      for (const l of [
        ids,
        [...ids].sort((a, b) => real.get(b).h - real.get(a).h || (a < b ? -1 : 1)),
        [...ids].sort((a, b) => real.get(b).w - real.get(a).w || (a < b ? -1 : 1))
      ]) {
        const m = new Map, z = spread(choose(l, m, (i) => real.get(i)));
        if (z < least) {
          least = z;
          anew = m;
        }
      }
    }
    const use = spread(now) > least * 1.5 ? anew : mine;
    if (use !== mine)
      this.tried.set(me.id, least);
    for (const [i, s] of use)
      this.slot.set(i, s);
    const out = [{ ...me }];
    for (const sx of [1, -1])
      for (const sy of [1, -1]) {
        const cols = [];
        for (const i of ids) {
          const s = use.get(i);
          if (s.sx === sx && s.sy === sy)
            (cols[s.c] ??= []).push(i);
        }
        let x = AIR.half;
        for (const col of cols) {
          if (!col)
            continue;
          let y = me.h / 2 + AIR.first, w = 0;
          for (const i of col) {
            const l = grow(i, sx, sy), left = Math.min(...l.map((q) => q.x * sx - q.w / 2)), low = Math.min(...l.map((q) => q.y * sy - q.h / 2));
            for (const q of l) {
              q.x += sx * (x - left);
              q.y += sy * (y - low);
              out.push(q);
            }
            const z = box(l, sx, sy), on = way?.(l, 0, 0, sy) ?? 0;
            for (const q of l)
              q.y += sy * on;
            y += on + z.h + AIR.row;
            w = Math.max(w, z.w);
          }
          x += w + AIR.col;
        }
      }
    return out;
  }
}
function seek(near, l, from, air) {
  let best = { d: Infinity, x: from.x, y: from.y };
  for (let ring = 0;ring < 400 && ring * 26 < best.d; ring++)
    for (let i = 0, n = ring ? Math.min(48, 8 + ring * 2) : 1;i < n; i++) {
      const a = (i + ring % 2 / 2) / n * Math.PI * 2, dx = Math.cos(a) * ring * 40, dy = Math.sin(a) * ring * 26, d = Math.hypot(dx * 0.65, dy);
      if (d < best.d && !near.hit(l, from.x + dx, from.y + dy, air))
        best = { d, x: Math.round(from.x + dx), y: Math.round(from.y + dy) };
    }
  return best;
}
function closer(log, people) {
  return leaves(replay(log)).flatMap((l) => closerOn(log, people, l.id));
}
function closerOn(log, people, leaf) {
  const at = new Map, wide = (a) => {
    const l = [...a.spots.values()];
    return Math.max(...l.map((q) => q.x + q.w / 2)) - Math.min(...l.map((q) => q.x - q.w / 2)) + 1.6 * (Math.max(...l.map((q) => q.y + q.h / 2)) - Math.min(...l.map((q) => q.y - q.h / 2)));
  }, ops = (to) => [
    { op: "anew", on: leaf },
    ...[...to].map(([id, pin]) => ({ op: "set", id, pin }))
  ], draw = (to) => chart([...log, { id: "closer", at: 0, by: "", ops: ops(to) }], people, undefined, leaf);
  const was = chart(log, people, undefined, leaf);
  if (was.spots.size < 2)
    return [];
  let a = draw(at), least = wide(a);
  for (let round = 0;round < 4; round++) {
    const { things } = a.seen, isle = (id) => {
      const t = things.get(id);
      return t.pin || !t.parent ? id : isle(t.parent);
    }, group = (id) => {
      const i = isle(id), up = things.get(i).parent;
      return i === a.centre || !up || group(up) === a.centre ? i : group(up);
    }, all = new Map, near = new Near, to = new Map(at);
    for (const [id, s] of a.spots)
      if (!s.in)
        (all.get(group(id)) ?? all.set(group(id), []).get(group(id))).push({ id, ...s });
    for (const q of all.get(a.centre) ?? [])
      near.add(q);
    const c = a.spots.get(a.centre), l = [...all].filter(([id]) => id !== a.centre).map(([id, boxes]) => ({ id, boxes, x: a.spots.get(id).x - c.x, y: a.spots.get(id).y - c.y }));
    for (const { boxes, x, y } of l.sort((p, q) => Math.hypot(p.x, p.y) - Math.hypot(q.x, q.y))) {
      const far = Math.hypot(x, y), n = Math.max(1, Math.ceil(far / 16));
      let k = 0;
      while (k < n && near.hit(boxes, x * k / n - x, y * k / n - y, 34))
        k++;
      const [dx, dy] = [Math.round(x * k / n - x), Math.round(y * k / n - y)];
      for (const q of boxes) {
        near.add({ ...q, x: q.x + dx, y: q.y + dy });
        const t = things.get(q.id);
        if ((t.pin || !t.parent) && Math.hypot(dx, dy) > 24)
          to.set(q.id, { x: q.x + dx, y: q.y + dy });
      }
    }
    const next = draw(to), z = wide(next);
    if (z >= least * 0.985)
      break;
    least = z;
    a = next;
    for (const [id, p] of to)
      at.set(id, p);
  }
  return least < wide(was) * 0.9 ? ops(at) : [];
}
function chart(log, people, upTo = log.length, leaf = "") {
  const undone = undoneIn(log.slice(0, upTo)), a = new Atlas(people, leaf);
  for (const e of log.slice(0, upTo))
    a.step(e, undone);
  return a;
}
function undoneIn(log) {
  const u = new Set;
  for (const e of log)
    for (const op of e.ops)
      if (op.op === "undo")
        u.has(op.entry) ? u.delete(op.entry) : u.add(op.entry);
  return u;
}

// src/drawing.ts
var MOST2 = 60000;
var SIGNS = { nbsp: "160", times: "215", middot: "183", rarr: "8594", larr: "8592", uarr: "8593", darr: "8595", harr: "8596", mdash: "8212", ndash: "8211", hellip: "8230", deg: "176", bull: "8226", euro: "8364" };
var whole = (s) => s.replace(/&(?:(#\d+|#x[\da-f]+|amp|lt|gt|quot|apos)|([a-z]\w*));|&/gi, (m, ok, name) => ok ? m : name && Object.hasOwn(SIGNS, name) ? `&#${SIGNS[name]};` : "&amp;" + m.slice(1));
var PIECE = /<!\[CDATA\[[\s\S]*?\]\]>|<\/([A-Za-z_][\w:.-]*)\s*>|<([A-Za-z_][\w:.-]*)((?:\s+[A-Za-z_:][\w:.-]*(?:\s*=\s*(?:"[^"<]*"|'[^'<]*'|[^\s"'<>=]+(?=[\s>])))?)*)\s*(\/?)>|[^<]+|</g;
var ATTR = /([A-Za-z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>=]+)))?/g;
function bits(src) {
  const out = [], up = [];
  for (const m of src.matchAll(PIECE)) {
    const [all, close, open, attrs, empty] = m;
    if (all === "<")
      return `a tag isn't whole at "${src.slice(m.index, m.index + 40).replace(/\s+/g, " ")}"`;
    if (close) {
      if (up.at(-1) !== close)
        return up.length ? `<${up.at(-1)}> isn't closed before </${close}>` : `</${close}> closes nothing`;
      up.pop();
      out.push({ close });
    } else if (open) {
      if (/^script$/i.test(open))
        return "a drawing runs no script. For something that is used: try What it is, with an html fence";
      if (/^foreignObject$/i.test(open))
        return "a drawing has no HTML in it: use <text>, or an html fence";
      const at = {};
      for (const [, k, a, b, c] of attrs.matchAll(ATTR)) {
        if (Object.hasOwn(at, k) || /^on/i.test(k) || /^xmlns/.test(k) || k.includes(":") && !/^(xlink|xml):/.test(k))
          continue;
        at[k] = whole(a ?? b ?? c ?? "");
      }
      const to = at.href ?? at["xlink:href"];
      if (to && !/^(#|data:image\/)/i.test(to) && open !== "a")
        return "nothing from outside shows in a drawing. A picture stands on a thing of its own: words | shot.png 200 | https://…";
      out.push({ open: { name: open, at }, empty: !!empty });
      if (!empty)
        up.push(open);
    } else
      out.push({ text: all.startsWith("<!") ? all : whole(all) });
  }
  return up.length ? `<${up.at(-1)}> is never closed` : out;
}
var said = (b) => ("text" in b) ? b.text : ("close" in b) ? `</${b.close}>` : `<${b.open.name}${Object.entries(b.open.at).map(([k, v]) => ` ${k}="${v.replaceAll('"', "&quot;")}"`).join("")}${b.empty ? "/" : ""}>`;
var num = (s) => s && /^\s*-?[\d.]+(px)?\s*$/.test(s) ? parseFloat(s) : undefined;
var box = (t) => {
  const v = t.at.viewBox?.trim().split(/[\s,]+/).map(Number);
  return v?.length === 4 && v.every(Number.isFinite) && v[2] > 0 && v[3] > 0 ? v : null;
};
function drawing(src, size) {
  if (src.length > MOST2)
    return `too long for a drawing (${Math.round(src.length / 1000)} kB): fewer shapes say it better`;
  const s = src.replace(/<\?xml[\s\S]*?\?>|<!DOCTYPE[^>]*>|<!--[\s\S]*?-->/gi, "").trim().replace(/;$/, ""), l = bits(/^<svg[\s>]/.test(s) ? s : `<svg viewBox="0 0 ${size?.w ?? 240} ${size?.h ?? 160}">${s}</svg>`);
  if (typeof l === "string")
    return l;
  const root = l[0];
  if (!("open" in root))
    return "a drawing is one <svg>";
  let deep = 0;
  for (const [i, b] of l.entries()) {
    if ("open" in b && !b.empty)
      deep++;
    if ("close" in b)
      deep--;
    if (!deep && i < l.length - 1)
      return "a drawing is one <svg>, with everything inside it";
  }
  if (!l.some((b) => ("open" in b) && b !== root))
    return "the drawing is empty";
  const at = root.open.at, v = box(root.open) ?? [0, 0, num(at.width) ?? size?.w ?? 240, num(at.height) ?? size?.h ?? 160], w = Math.round(size?.w ?? Math.min(360, Math.max(140, num(at.width) ?? v[2]))), h = Math.max(24, Math.round(w * v[3] / v[2]));
  if (!(w > 0) || !Number.isFinite(h))
    return 'a drawing needs a size: <svg viewBox="0 0 240 160">';
  if (!l.some((b) => ("open" in b) && b.open.name === "style")) {
    const up = [];
    for (const b of l)
      if ("close" in b)
        up.pop();
      else if ("open" in b) {
        const { name, at } = b.open, own = at.style?.match(/(?:^|;)\s*fill\s*:\s*([^;]+)/)?.[1].trim() ?? at.fill;
        if (name === "text" && !own && up.at(-1) === "none")
          Object.assign(at, { fill: "var(--ink)", stroke: "none" });
        if (!b.empty)
          up.push(own ?? (name === "text" ? "" : up.at(-1) ?? ""));
      }
  }
  root.open.at = { ...at, viewBox: v.join(" ") };
  delete root.open.at.width;
  delete root.open.at.height;
  return { t: "svg", svg: l.map(said).join(""), w, h };
}
var HUES = ["--ink", "--soft", "--line", "--paper", "--accent", "--good", "--bad"];
var lit = (v, dark) => {
  const m = v.trim().match(/^light-dark\((.*)\)$/s);
  if (!m)
    return v.trim();
  let deep = 0;
  for (let i = 0;i < m[1].length; i++) {
    const c = m[1][i];
    if (c === "(")
      deep++;
    else if (c === ")")
      deep--;
    else if (c === "," && !deep)
      return (dark ? m[1].slice(i + 1) : m[1].slice(0, i)).trim();
  }
  return v.trim();
};
var painted = (y, hue, dark) => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${y.w * 3}" height="${y.h * 3}" viewBox="0 0 ${y.w} ${y.h}" style="color-scheme:${dark ? "dark" : "light"}"><style>:root{${HUES.map((n) => `${n}:${lit(hue(n), dark)}`).join(";")};color:var(--ink)}</style><g fill="${lit(hue("--ink"), dark).replaceAll('"', "'")}" font-family="-apple-system,BlinkMacSystemFont,'PingFang TC','Noto Sans TC',sans-serif" font-size="13">${y.svg.replace(/^<svg/, `<svg width="${y.w}" height="${y.h}"`)}</g></svg>`.toWellFormed());
function flaws(y) {
  const l = bits(y.svg), out = [];
  if (typeof l === "string" || !l[0] || !("open" in l[0]) || !box(l[0].open))
    return out;
  const v = box(l[0].open), k = y.w / v[2], up = [], off = new Set, tiny = new Set, fixed = new Set;
  for (const b of l) {
    if ("close" in b)
      up.pop();
    else if ("open" in b) {
      const { name, at } = b.open, css = (p) => at.style?.match(new RegExp(`(?:^|;)\\s*${p}\\s*:\\s*([^;]+)`))?.[1], was = up.at(-1), size = css("font-size") ?? at["font-size"], me = {
        size: size ? num(size) : was?.size ?? 13,
        mid: css("text-anchor") ?? at["text-anchor"] ?? was?.mid,
        x: num(at.x) ?? was?.x,
        y: num(at.y) ?? was?.y,
        sure: (was?.sure ?? true) && !at.transform && !css("transform") && !at.class && !(b !== l[0] && name === "svg") && !/^(defs|symbol|pattern|marker|clipPath|mask)$/.test(name) && !at.dx && !at.rotate,
        text: name === "text" || !!was?.text && name === "tspan"
      };
      for (const p of ["fill", "stroke"]) {
        const c = (css(p) ?? at[p] ?? "").trim().toLowerCase(), h = c.match(/^#([\da-f]{3}|[\da-f]{6})$/)?.[1], [r, g, bl] = h ? (h.length === 3 ? [...h].map((x) => x + x) : h.match(/../g)).map((x) => parseInt(x, 16)) : [], far = h ? Math.max(r, g, bl) - Math.min(r, g, bl) : 99;
        if (/^(black|white|gr[ae]y)$/.test(c) || far < 24)
          fixed.add(c);
      }
      if (!b.empty)
        up.push(me);
    } else {
      const t = up.at(-1), words = b.text.replace(/&#?\w+;/g, "x").replace(/\s+/g, " ").trim();
      if (!t?.text || !words || !t.sure || t.x === undefined || t.y === undefined || !t.size)
        continue;
      const w = ems(words) * t.size, x = t.mid === "middle" ? t.x - w / 2 : t.mid === "end" ? t.x - w : t.x, say = `"${words.slice(0, 30)}"`;
      if (x < v[0] - 3 || x + w > v[0] + v[2] + 3 || t.y > v[1] + v[3] + 1 || t.y < v[1] + t.size * 0.5)
        off.add(say);
      if (t.size * k < 9)
        tiny.add(say);
    }
  }
  const some = (s) => [...s].slice(0, 4).join(", ") + (s.size > 4 ? " …" : "");
  if (off.size)
    out.push(`words run out of the drawing: ${some(off)}`);
  if (tiny.size)
    out.push(`too small to read on the map: ${some(tiny)}`);
  if (fixed.size)
    out.push(`${some(fixed)} may vanish in the dark: use var(--ink) var(--soft) var(--line) var(--paper) instead`);
  return out;
}

// web/code.ts
var words2 = (s) => new Set(s.split(" "));
var C = "break case continue default do else for goto if return switch while true false null";
var JS = `${C} as async await catch class const debugger delete enum export extends finally from function get implements import in instanceof interface let new of private protected public readonly satisfies set static super this throw try type typeof undefined var void yield`;
var WORDS = {
  js: words2(JS),
  py: words2("and as assert async await break class continue def del elif else except finally for from global if import in is lambda match nonlocal not or pass raise return try while with yield True False None self"),
  swift: words2(`${C} actor any as associatedtype async await catch class defer deinit enum extension fallthrough fileprivate final func guard import in init inout internal is lazy let mutating nil open operator override private protocol public repeat rethrows self Self some static struct subscript super throw throws try typealias var weak where`),
  go: words2(`${C} chan const defer fallthrough func go import interface iota map nil package range select struct type var`),
  rs: words2(`${C} as async await const crate dyn enum extern fn impl in let loop match mod move mut pub ref self Self static struct super trait type unsafe use where`),
  java: words2(`${C} abstract as assert boolean byte catch char class companion const data double enum extends final finally float fun implements import in instanceof int interface internal is lateinit let long namespace native new object open override package private protected public record sealed short static struct super suspend this throw throws try typealias using val var virtual void volatile when where`),
  c: words2(`${C} auto bool catch char class const constexpr delete double enum explicit extern float friend inline int long mutable namespace new nullptr operator override private protected public register short signed sizeof static struct template this throw try typedef typename union unsigned using virtual void volatile`),
  rb: words2("alias and begin break case class def do else elsif end ensure false for if in module next nil not or redo require rescue retry return self super then true undef unless until when while yield"),
  sh: words2("case do done elif else esac exit export fi for function if in local return set shift then trap unset until while"),
  sql: words2("add all alter and as asc begin between by case commit constraint create cross default delete desc distinct drop else end exists foreign from full group having in index inner insert into is join key left like limit not null offset on or order outer primary references returning right rollback select set table then union unique update values view when where with"),
  json: words2("true false null")
};
var SAME = {
  ...Object.fromEntries("javascript jsx ts tsx mjs typescript".split(" ").map((x) => [x, "js"])),
  ...Object.fromEntries("kotlin kt cs csharp dart scala groovy php".split(" ").map((x) => [x, "java"])),
  ...Object.fromEntries("cpp c++ cc h hpp objc m glsl metal".split(" ").map((x) => [x, "c"])),
  ...Object.fromEntries("bash zsh shell fish".split(" ").map((x) => [x, "sh"])),
  ...Object.fromEntries("yaml yml toml jsonc json5".split(" ").map((x) => [x, "json"])),
  python: "py",
  golang: "go",
  rust: "rs",
  ruby: "rb",
  css: "css",
  scss: "css",
  html: "html",
  xml: "html",
  svg: "html",
  vue: "html",
  lua: "lua"
};
var REMARK = {
  py: "#.*",
  rb: "#.*",
  sh: "(?<![^\\s;])#.*",
  json: "(?<!\\S)(?:#|\\/\\/).*",
  sql: "--.*|\\/\\*[\\s\\S]*?\\*\\/",
  lua: "--.*",
  css: "\\/\\*[\\s\\S]*?\\*\\/",
  html: "<!--[\\s\\S]*?-->"
};
var REST = "\\/\\/.*|\\/\\*[\\s\\S]*?\\*\\/";
var TEXT = `"""[\\s\\S]*?"""|'''[\\s\\S]*?'''|"(?:\\\\.|[^"\\\\\\n])*"`;
var LETTER = new Set(["rs", "c", "java", "swift", "go"]);
var made = new Map;
function painted2(text, lang, esc) {
  const l = SAME[lang] ?? lang, own = WORDS[l];
  if (!own && !REMARK[l])
    return text.split(`
`).map(esc);
  let re = made.get(l);
  if (!re)
    made.set(l, re = new RegExp(`(${REMARK[l] ?? REST})|(${TEXT}|${LETTER.has(l) ? "'(?:\\\\.|[^'\\\\\\n])'" : "'(?:\\\\.|[^'\\\\\\n])*'"}${/^(js|go)$/.test(l) ? "|`(?:\\\\.|[^`\\\\])*`" : ""})|([\\p{L}_$][\\p{L}\\p{N}_$]*)|(\\d[\\w.]*)`, "gu"));
  const out = [""], put = (s, of = "") => {
    for (const [i, x] of s.split(`
`).entries()) {
      if (i)
        out.push("");
      if (x)
        out[out.length - 1] += of ? `<span class="${of}">${esc(x)}</span>` : esc(x);
    }
  };
  let i = 0;
  for (const m of text.matchAll(re)) {
    put(text.slice(i, m.index));
    i = m.index + m[0].length;
    const word = m[3] && own?.has(l === "sql" ? m[3].toLowerCase() : m[3]) && text[m.index - 1] !== ".";
    put(m[0], m[1] ? "c-" : m[2] ? "s-" : m[4] ? "s-" : word ? "k-" : "");
  }
  put(text.slice(i));
  return out;
}

// web/draw.ts
var esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
var brief = (s, n) => esc(cut(s, n));
var face = (w, far = false) => w.pic ? `<img class="face" src="${esc(places.home.file(w.pic))}" alt=""${far ? ` loading="lazy"` : ""} draggable="false">` : "";
var faceOr = (w, far = false) => {
  const l = w.name.split(/[\s-]+/).filter((x) => /^[\p{L}\p{N}]/u.test(x));
  return face(w, far) || `<i class="face">${esc((l.length > 1 ? [l[0], l.at(-1)] : [l[0] ?? w.name]).map((x) => [...x][0].toUpperCase()).join(""))}</i>`;
};
var who = (w) => {
  const [first, ...rest] = w.name.split(" ");
  return `<span class="who${w.pic ? "" : " bare"}"><span>${face(w)}${esc(first)}</span>${rest.length ? " " + esc(rest.join(" ")) : ""}</span>`;
};
function rich(b, s) {
  return calling(b, esc(s), who).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<i>$2</i>").replace(/\n/g, "<br>").replace(/\[([^\]\s]{1,32})\]/g, (all, id) => b.things.has(id.toLowerCase()) ? `<a data-go="${id.toLowerCase()}">${brief(plainly(b, glance(b.things.get(id.toLowerCase())).head), NAMED)}</a>` : all).replace(/(^|[\s(])(https:\/\/[^\s<)]+)/g, (_, a, u) => `${a}<a href="${u}" target="_blank" rel="noopener noreferrer">${u.replace(/^https:\/\/(www\.)?/, "").slice(0, LINKED)}</a>`);
}
var full = (s) => s.t === "file" ? s.path + (s.line ? ":" + s.line : "") : s.t === "url" ? s.url : s.text;
var GLYPH = { for: "+", against: "−", so: "→" };
var places = {};
var drawn = new Map;
var hue = (n) => getComputedStyle(document.documentElement).getPropertyValue(n);
function sketch(y, dark) {
  const k = `${stamp(y)} ${dark}`;
  if (!drawn.has(k))
    drawn.set(k, painted(y, hue, dark));
  return drawn.get(k);
}
var guessed = { who: "", now: new Map };
var code = (y, whole) => {
  const text = y.text.replace(/\u0001/g, "").replace(/\t/g, "  "), { gut, lines } = codeShape(text), cut = (l, i) => lines[i].cuts.reduceRight((l, at) => l.slice(0, at) + "\x01" + l.slice(at), l);
  return `<pre class="code${whole ? "" : " set"}" style="--gut:${gut.toFixed(1)}px">${painted2(whole ? text : text.split(`
`).map(cut).join(`
`), y.lang, esc).map((l, i) => `<span class="ln" data-l="${i + 1}">${l.replaceAll("\x01", `
` + " ".repeat(lines[i].hang)) || " "}</span>`).join("")}</pre>`;
};
function guess(b, t, y) {
  const { cols, rows } = guessShape(y, b), now = guessed.now.get(`${t.id} ${stamp(y)}`), n = now === undefined ? t.guesses?.[guessed.who]?.at(-1) : now ?? undefined, one = y.choices.length === 1, is = (i) => n === undefined ? "" : i === y.right ? ' class="yes"' : i === n ? ' class="no"' : "";
  return `<div class="fig guess${n === undefined ? "" : " told"}"><div class="among" style="grid-template-columns:repeat(${cols},1fr);grid-template-rows:${rows.map((h) => h + "px").join(" ")}">` + (one ? `<button data-g="0"${n === undefined ? "" : " disabled"}>Look</button>` : y.choices.map((c, i) => `<button data-g="${i}"${is(i)}${n === undefined ? "" : " disabled"} dir="auto">${rich(b, c.text)}</button>`).join("")) + `</div><p dir="auto">${n === undefined ? one ? "Think first, then look" : "What do you think?" : `${rich(b, answer(y, n))} <button data-g="-1">${one ? "Hide" : "Again"}</button>`}</p></div>`;
}
var cards = (b, t) => {
  const one = alone(b, t);
  return whoIn(b, `${t.text}
${t.more ?? ""}`).filter((w) => w.more || w.url || w.pic).slice(0, 8).map((w) => {
    const to = w.url?.replace(/^https?:\/\/(www\.)?/, "").split("/")[0], tag = w.url ? "a" : "div", said = [one ? "" : `<b>${esc(w.name)}</b>`, w.more ? esc(w.more) : "", to ? `<small>${esc(to)} ↗</small>` : ""];
    return `<${tag} class="card"${w.url ? ` href="${esc(w.url)}" target="_blank" rel="noopener noreferrer"` : ""}>${face(w)}<span dir="auto">${said.filter(Boolean).join("<br>")}</span></${tag}>`;
  }).join("");
};
var named = (by) => by.slice(0, 1).toUpperCase() + by.slice(1);
function shows(b, name, t, k = 1, whole = false) {
  if (!t.body)
    return "";
  const { body: y, left } = whole ? { body: t.body, left: "" } : start(t.body, reach(b, t)), more = left ? `<p class="left">${left}</p>` : "";
  if (y.t === "table") {
    const [h, ...r] = y.rows, num = h.map((_, i) => r.length > 0 && r.every((x) => /^[-+~≈$€£]?[\d.,]+\s*\S{0,4}$|^$|^[–-]$/.test(x[i]))), td = (c, i, k) => `<${k}${num[i] ? ' class="n-"' : ""}>${rich(b, c)}</${k}>`;
    return `<div class="fig"><table><colgroup>${tableShape(y.rows, b).cols.map((c) => `<col style="width:${c.toFixed(1)}px">`).join("")}</colgroup><thead><tr>${h.map((c, i) => td(c, i, "th")).join("")}</tr></thead><tbody>${r.map((x) => `<tr>${x.map((c, i) => td(c, i, "td")).join("")}</tr>`).join("")}</tbody></table>${more}</div>`;
  }
  if (y.t === "bars") {
    const top = Math.max(...y.rows.map((r) => Math.abs(r.n)), 0.000000001);
    return `<div class="fig bars">${y.rows.map((r) => `<span>${esc(r.label)}</span><i><b style="width:${Math.max(0.5, Math.abs(r.n) / top * 100).toFixed(1)}%"></b></i><em>${r.n.toLocaleString("en")}${r.unit ? " " + esc(r.unit) : ""}</em>`).join("")}${more}</div>`;
  }
  if (y.t === "code")
    return `<div class="fig">${code(y, whole)}${more}</div>`;
  if (y.t === "guess")
    return guess(b, t, y);
  if (y.t === "names") {
    if (whole)
      return `<div class="roll"></div>`;
    const { faces, words } = namesShape(y.of);
    return `<div class="fig names">${faces.map((w) => face(w)).join("")}${words ? `<span>${esc(words)}</span>` : ""}</div>`;
  }
  if (y.t === "image")
    return `<div class="fig pic${y.at ? " sm" : ""}${y.ink ? " ink" : ""}"><img src="${esc(places.home.file(y.file))}" width="${y.w}" height="${y.h}"${k < 1 || y.at && !whole ? ` style="width:${Math.round(bodySize(y).w * k)}px"` : ""} alt="${esc(plainly(b, t.text))}" draggable="false"></div>`;
  if (y.t === "svg") {
    const now = places.home.dark?.(), { w } = bodySize(y);
    return `<div class="fig pic draw${w <= 260 ? " sm" : ""}"><picture>${now === undefined ? `<source srcset="${esc(sketch(y, true))}" media="(prefers-color-scheme:dark)">` : ""}<img src="${esc(sketch(y, now ?? false))}" width="${y.w}" height="${y.h}" style="width:${whole ? "100%" : Math.round(w * k) + "px"}" alt="${esc(plainly(b, t.text))}" draggable="false"></picture></div>`;
  }
  const light = places.home.poster(t.id, stamp(y), false), dark = places.home.poster(t.id, stamp(y), true);
  return `<div class="fig page${k < 1 ? " past" : ""}" data-fig="${esc(t.id)}" data-v="${stamp(y)}" style="height:${Math.round(pageSize(y).h * k)}px;--k:${k};--w:${pageSize(y).w}px;--h:${pageSize(y).h}px"><picture>${dark === light ? "" : `<source srcset="${esc(dark)}" media="(prefers-color-scheme:dark)">`}<img src="${esc(light)}" alt="${esc(plainly(b, t.text))}" draggable="false"></picture></div>`;
}
var onIt2 = (who) => `<small class="on" role="img" title="${esc(named(who))} is on it" aria-label="${esc(named(who))} is on it"><i></i><i></i><i></i></small>`;
function thread(b, name, t, all, busy) {
  const l = [
    ...t.talk.map((s) => ({ ...s, was: false })),
    ...t.was.map((w) => ({ id: "", it: undefined, body: undefined, ...w, was: true }))
  ].sort((x, y) => x.at - y.at), few = all || l.length < 7 ? l : l.slice(-5);
  if (!l.length && !busy)
    return "";
  return `<section class="talk">` + (few.length < l.length ? `<button data-act="earlier">${l.length - few.length} earlier</button>` : "") + few.map((s) => `<div${s.was || s.it ? ` class="old"` : ""}><b>${esc(named(s.by))}</b>${s.was ? " “" : " "}${"lines" in s && s.lines ? `<small>${atLines(s.lines)}</small> ` : ""}<span dir="auto">${rich(b, s.text)}</span>${s.was ? "”" : ""}${s.more ? `<p dir="auto">${rich(b, s.more)}</p>` : ""}${s.body?.t === "image" ? `<img src="${esc(places.home.file(s.body.file))}" data-big="${esc(t.id)}#${esc(s.id)}"${s.body.ink ? ` class="ink"` : ""} alt="${esc(s.text)}" width="${s.body.w}" height="${s.body.h}" draggable="false">` : ""}</div>`).join("") + (busy ? `<div class="busy"><b>${esc(named(busy))}</b> ${onIt2(busy)}</div>` : "") + (t.talk.some((s) => s.it) ? `<button data-act="unfold" title="What stood on the map before goes back there">Put back on the map</button>` : "") + `</section>`;
}
function nodes(v) {
  const b = v.atlas.board, sure = firmness(b), wait = new Set(waiting(b, v.people).map((t) => t.id)), yours = new Set(asked(b, sure).filter((t) => t.to === v.people[0]).map((t) => t.id)), gone = (t) => v.atlas.land.get(t.id)?.past === 2, news = (t) => t.n >= v.newFrom && !v.people.includes(t.nBy), busy = (t) => v.on?.get(t.id) ?? t.talk.map((s) => v.on?.get(s.id)).find(Boolean), inside = new Map([...v.atlas.seen.things.values()].some((t) => t.holds !== undefined) ? leaves(b).map((l) => [l.id, l.ids.map((i) => b.things.get(i))]) : []);
  return [...v.atlas.seen.things.values()].filter((t) => v.atlas.spots.has(t.id)).map((t) => {
    const f = sure.get(t.id), g = glance(t);
    if (t.holds !== undefined) {
      const l = inside.get(t.id), mine = l.filter((x) => yours.has(x.id)).length, on = l.map(busy).find(Boolean), says = [plural(t.holds, "thing"), ...mine ? [`${mine} for you`] : []].join(", ");
      return {
        id: t.id,
        cls: `n t${v.atlas.spots.get(t.id).tier} k-idea s-${f.sure} leaf${l.some(news) ? " new" : ""}${mine ? " calls" : ""}${on ? " busy" : ""}`,
        html: `<div class="in" title="Opens its own page: ${says}">${v.names ? `<span class="name">${esc(t.id)} · a page</span>` : ""}<div class="x"><span class="w" dir="auto">${rich(b, g.head).replace(/<\/?a\b[^>]*>/g, "")}${on ? onIt2(on) : `<small class="many">${t.holds}</small>`}</span></div></div>`
      };
    }
    const isNew = news(t), on = busy(t), whose = faceOf(b, t);
    return {
      id: t.id,
      cls: `n t${v.atlas.spots.get(t.id).tier} k-${t.kind} s-${f.sure}${isNew ? " new" : ""}${yours.has(t.id) ? " yours" : ""}${on ? " busy" : wait.has(t.id) ? " waiting" : ""}${GLYPHED.has(t.kind) ? " gl" : ""}${t.body && !gone(t) ? " has" : ""}${whose ? " faced" : ""}`,
      html: `<div class="in">${v.names ? `<span class="name">${esc(t.id)}${yours.has(t.id) ? " · for you" : ""}</span>` : ""}${GLYPHED.has(t.kind) ? `<i class="g">${GLYPH[t.kind] ?? ""}</i>` : ""}${whose ? faceOr(whose) : ""}<div class="x"><span class="w" dir="auto">${whose ? esc(whose.name) : rich(b, g.head)}${on ? onIt2(on) : t.talk.length ? `<small title="What was said about it">${t.talk.length}</small>` : ""}</span>${gone(t) ? "" : shows(b, v.name, t, v.atlas.land.get(t.id)?.past ? SMALL : 1)}${t.away && !gone(t) ? `<a class="away" data-go="${esc(t.away[0].id)}" title="Tied to “${esc(plainly(b, glance(b.things.get(t.away[0].id)).head))}”${t.away[0].word ? `: ${esc(t.away[0].word)}` : ""}"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.500 8.500l5-5M4.500 3.500h4v4"/></svg>${esc(awayName(t.away))}</a>` : ""}</div>${yours.has(t.id) && !on && !v.names ? `<span class="for">For you</span>` : ""}</div>`
    };
  });
}

// web/help.ts
var KEYS = [
  ["Drop a spark", "C"],
  ["Find, or go to another board", "/"],
  ["The pages", "P"],
  ["The next new thing", "N"],
  ["See everything", "0"],
  ["Closer, further", "+ −"],
  ["From thing to thing", "↑ ↓ ← →"],
  ["Write to it", "Enter"],
  ["Someone the board knows by name", "@"],
  ["Open its picture or page", "Space"],
  ["Take back the last thing you did", "⌘Z"],
  ["Watch how it came about", "R"],
  ["Pause it, one step", "Space ← →"]
];
var mark = (of) => `<span class="${of}"><i class="g"></i></span>`;
var sign = (of, s) => `<span class="${of}"><i class="g">${s}</i></span>`;
var MARKS = [
  [`<b class="dot1"></b>`, "New since you last looked"],
  [mark("k-ask"), "An open question"],
  [mark("k-ask yours"), "A question for you"],
  [mark("k-ask s-settled"), "It has its answer"],
  [mark("k-do"), "To do"],
  [sign("k-for", "+") + sign("k-against", "−"), "Speaks for it, against it"],
  [sign("k-so", "→"), "What follows from it"],
  [`<span class="w"><small>3</small></span>`, "How much was said about it"],
  [`<span class="w"><small class="on"><i></i><i></i><i></i></small></span>`, "Claude is on it"],
  [`<b class="sheet"></b>`, "A page of its own: tap to open"],
  [`<b class="row1"><i></i><i></i><i></i></b>`, "Small thoughts: tap to open"]
];
var help = () => `<section class="by-key"><h2>Keys</h2>${KEYS.map(([what, k]) => `<p>${what}<span>${k.split(" ").map((x) => `<kbd>${x}</kbd>`).join("")}</span></p>`).join("")}</section>` + `<section><h2>Marks</h2>${MARKS.map(([m, what]) => `<p><em aria-hidden="true">${m}</em>${what}</p>`).join("")}<p class="sum">Blue wants your eye, green is decided.</p></section>`;

// web/names.ts
var low = (s) => s.toLowerCase();
var fit = (w, q) => {
  const n = low(w.name);
  if (n.startsWith(q))
    return 0;
  if (n.split(/[\s-]+/).some((x) => x.startsWith(q)) || w.id.startsWith(q))
    return 1;
  if (w.aka?.some((x) => low(x).startsWith(q)))
    return 2;
  if ((q.length > 1 || q > "⺀") && [n, ...(w.aka ?? []).map(low)].some((x) => x.includes(q)))
    return 3;
  return q.length > 2 && w.more && low(w.more).includes(q) ? 4 : null;
};
var sorted = (l, q) => l.flatMap((w, i) => {
  const k = q ? fit(w, q) : 0;
  return k === null ? [] : [{ w, k, i }];
}).sort((x, y) => x.k - y.k || x.i - y.i).filter((x, _, all) => x.k < 4 || all[0].k === 4).map((x) => x.w);
var called = (b, name) => [...b.whos.values()].some((w) => [w.name, ...w.aka ?? []].some((x) => low(x) === low(name)));
function typed(b, before) {
  const q = before.match(/(?<![A-Za-z0-9_.@/=])@([^\s@][^\n@]{0,40}|)$/)?.[1];
  if (q === undefined)
    return null;
  for (const w of b.whos.values())
    for (const n of [w.name, w.id, ...w.aka ?? []])
      if (q.length > n.length && low(q).startsWith(low(n)) && !/^[\p{L}\p{N}-]/u.test(q.slice(n.length)))
        return null;
  return q;
}
function picker(d) {
  const box = document.createElement("div");
  box.id = "whos";
  box.hidden = true;
  box.setAttribute("role", "listbox");
  box.setAttribute("aria-label", "Names on this board");
  document.body.append(box);
  let at = null, from = 0, is = [], n = -1;
  const hide = () => {
    box.hidden = true;
    at?.removeAttribute("aria-expanded");
    at = null;
  }, light = () => [...box.children].forEach((e, i) => (e.classList.toggle("at", i === n), i === n && e.scrollIntoView({ block: "nearest" }))), place = (f) => {
    const r = f.closest("#spark, .say").getBoundingClientRect(), v = window.visualViewport, top = v?.offsetTop ?? 0, end = top + (v?.height ?? innerHeight), room = Math.max(end - r.bottom, r.top - top) - 14;
    box.style.width = r.width + "px";
    box.style.left = r.left + "px";
    box.style.maxHeight = Math.max(90, Math.min(292, room)) + "px";
    const h = box.offsetHeight;
    box.style.top = (end - r.bottom - 14 >= h || end - r.bottom >= r.top - top ? r.bottom + 6 : r.top - h - 6) + "px";
  }, show = (f) => {
    const b = d.board(), caret = f.selectionStart, q = caret === f.selectionEnd ? typed(b, f.value.slice(0, caret)) : null;
    if (q === null)
      return hide();
    const used = new Set([...b.things.values()].flatMap((t) => whoIn(b, t.text).map((w) => w.id))), all = [...b.whos.values()].filter((w) => b.things.get(b.aka.get(w.in) ?? w.in)?.state !== "dropped"), l = sorted([...all.filter((w) => used.has(w.id)), ...all.filter((w) => !used.has(w.id))], low(q.trim())).slice(0, 7), add = q.trim().replace(/[.,;:!?，。！？]+$/, ""), to = d.people().includes(low(add.split(/\s/)[0])) && !called(b, add), may = add.length > 1 && add.split(/\s+/).length < 4 && !to && !called(b, add);
    is = [...l, ...may ? [add] : []];
    if (!is.length)
      return hide();
    at = f;
    from = caret - q.length - 1;
    n = l.length && !to ? 0 : -1;
    box.innerHTML = is.map((w) => typeof w === "string" ? `<button type="button" role="option" class="add"><i>+</i><span><b>Add “${esc(w)}”</b> <small>to this board's names</small></span></button>` : `<button type="button" role="option">${faceOr(w)}<span><b>${esc(w.name)}</b>${w.more ? ` <small>${esc(w.more)}</small>` : ""}</span></button>`).join("");
    box.hidden = false;
    f.setAttribute("aria-expanded", "true");
    place(f);
    light();
  }, take = async (i) => {
    const w = is[i], f = at;
    if (!f || w === undefined)
      return;
    const name = typeof w === "string" ? w : w.name, after = f.value.slice(f.selectionStart);
    f.setRangeText(`@${name}${/^\s/.test(after) ? "" : " "}`, from, f.selectionStart, "end");
    hide();
    f.focus();
    f.dispatchEvent(new Event("input", { bubbles: true }));
    if (typeof w !== "string")
      return;
    const leaf = d.leaf(), err = await d.post("name", { add: w, ...leaf && { leaf } });
    if (err)
      d.say(err);
  };
  box.addEventListener("pointerdown", (e) => e.preventDefault());
  box.addEventListener("click", (e) => void take([...box.children].indexOf(e.target.closest("button"))));
  return (f) => {
    let composing = false;
    f.addEventListener("compositionstart", () => composing = true);
    f.addEventListener("compositionend", () => setTimeout(() => (composing = false, show(f))));
    f.addEventListener("input", () => show(f));
    f.addEventListener("click", () => show(f));
    f.addEventListener("blur", () => at === f && hide());
    f.addEventListener("keydown", (e) => {
      if (at !== f || box.hidden || composing || e.isComposing || e.keyCode === 229)
        return;
      const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      if (step)
        n = n < 0 ? step > 0 ? 0 : is.length - 1 : (n + step + is.length) % is.length;
      else if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey && n >= 0)
        take(n);
      else if (e.key === "Escape")
        hide();
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End")
        return hide();
      else
        return;
      e.preventDefault();
      e.stopPropagation();
      light();
    });
  };
}
var sought = { of: "", q: "" };
function roll(el, t, d) {
  if (t.body?.t !== "names")
    return;
  if (sought.of !== t.id)
    Object.assign(sought, { of: t.id, q: "" });
  const l = t.body.of, k = `${t.id} ${stamp(t.body)} ${d.still()}`;
  if (el.dataset.k === k)
    return;
  el.dataset.k = k;
  let f = el.querySelector("input"), rows = el.querySelector("div");
  if (!f || !rows) {
    f = document.createElement("input");
    f.placeholder = "Find a name, or add one";
    f.setAttribute("aria-label", f.placeholder);
    f.dir = "auto";
    f.autocomplete = "off";
    rows = document.createElement("div");
    el.append(f, rows);
  }
  const input = f, list = rows;
  input.value = sought.q;
  const draw = () => {
    const q = input.value.trim(), found = sorted(l, low(q)), may = q.length > 1 && !d.still() && !called(d.board(), q.split(/\s\/\/\s|\s\|\s/)[0].trim());
    sought.q = input.value;
    list.innerHTML = found.map((w) => `<p>${faceOr(w, true)}<span dir="auto">${w.url ? `<a href="${esc(w.url)}" target="_blank" rel="noopener noreferrer">${esc(w.name)}</a>` : `<b>${esc(w.name)}</b>`}${w.more ? `<small>${esc(w.more)}</small>` : ""}</span>${d.still() ? "" : `<button data-off="${esc(w.id)}" title="Take off the list" aria-label="Take ${esc(w.name)} off the list">×</button>`}</p>`).join("") + (may ? `<button class="add"><i>+</i><span><b>Add “${esc(q)}”</b></span></button>` : "");
    list.classList.toggle("none", !found.length);
  }, add = async () => {
    const q = input.value.trim();
    input.value = sought.q = "";
    const err = await d.post("name", { id: t.id, add: q });
    if (!err)
      return;
    input.value = sought.q = q;
    draw();
    d.say(err);
  };
  input.oninput = draw;
  input.onkeydown = (e) => {
    if (e.key !== "Enter" || e.isComposing || e.keyCode === 229)
      return;
    e.preventDefault();
    if (list.classList.contains("none") && list.querySelector(".add"))
      add();
  };
  list.onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b)
      return;
    if (b.classList.contains("add")) {
      await add();
      return input.focus();
    }
    const err = await d.post("name", { id: t.id, drop: b.dataset.off });
    d.say(err || `${l.find((w) => w.id === b.dataset.off)?.name} is off the list`);
  };
  draw();
}

// web/pad.ts
var INK = "#111";
var WIDE = 2.6;
var NEAR = 26;
var AROUND = 14;
var LEAST = { w: 72, h: 40 };
function smooth(s) {
  const at = (p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
  if (s.length < 2)
    return `M${at(s[0])}h.01`;
  let d = `M${at(s[0])}`;
  for (let i = 1;i < s.length - 1; i++)
    d += `Q${at(s[i])} ${at([(s[i][0] + s[i + 1][0]) / 2, (s[i][1] + s[i + 1][1]) / 2])}`;
  return d + `L${at(s.at(-1))}`;
}
function trimmed(l) {
  const x = l.flatMap((s) => s.map((p) => p[0])), y = l.flatMap((s) => s.map((p) => p[1])), span = (v, least) => {
    let a = v.reduce((m, n) => Math.min(m, n), Infinity) - AROUND, b = v.reduce((m, n) => Math.max(m, n), -Infinity) + AROUND;
    const more = Math.max(0, least - (b - a)) / 2;
    return [Math.floor(a - more), Math.ceil(b + more)];
  }, [l0, r] = span(x, LEAST.w), [t, b] = span(y, LEAST.h);
  return { l: l0, t, r, b };
}
function inked(l) {
  const box = trimmed(l), w = box.r - box.l, h = box.b - box.t, draw = (k) => {
    const c = document.createElement("canvas");
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.setTransform(k, 0, 0, k, -box.l * k, -box.t * k);
    g.strokeStyle = INK;
    g.lineWidth = WIDE;
    g.lineCap = g.lineJoin = "round";
    for (const s of l)
      g.stroke(new Path2D(smooth(s)));
    return c;
  }, blob = new Promise((ok, no) => draw(Math.min(3, 1600 / Math.max(w, h))).toBlob((b) => b ? ok(b) : no(new Error("no picture")), "image/png"));
  blob.catch(() => {});
  return { blob, small: draw(Math.min(2, 320 / Math.max(w, h))), wide: w };
}
function pad(form, el, changed) {
  const svg = el.querySelector("svg"), path = svg.querySelector("path");
  let box = { l: 0, t: 0, r: 0, b: 0 }, strokes = [], before = [], k = 1, hand = null;
  const EDGE = 12;
  function show(dx = 0, dy = 0) {
    const r = form.getBoundingClientRect();
    el.style.width = (box.r - box.l) * k + "px";
    el.style.height = (box.b - box.t) * k + "px";
    svg.setAttribute("viewBox", `${box.l} ${box.t} ${box.r - box.l} ${box.b - box.t}`);
    path.setAttribute("d", strokes.map(smooth).join(""));
    if (dx || dy)
      put(r.x - dx * k, r.y - dy * k);
  }
  const put = (x, y) => {
    form.style.left = x + "px";
    form.style.top = y + "px";
  };
  function fit() {
    const w = box.r - box.l, h = box.b - box.t;
    k = 1;
    show();
    const r = form.getBoundingClientRect(), over = { w: r.width - w, h: r.height - h };
    k = Math.min(1, (innerWidth - 2 * EDGE - over.w) / w, (innerHeight - 2 * EDGE - over.h) / h);
    if (k < 1)
      show();
    const n = form.getBoundingClientRect();
    put(Math.max(EDGE, Math.min(innerWidth - EDGE - n.width, n.x)), Math.max(EDGE, Math.min(innerHeight - EDGE - n.height, n.y)));
  }
  const at = (e) => {
    const r = el.getBoundingClientRect();
    return [box.l + (e.clientX - r.x) / k, box.t + (e.clientY - r.y) / k];
  };
  function add([x, y]) {
    const r = form.getBoundingClientRect(), room = {
      l: Math.max(0, r.left - EDGE) / k,
      t: Math.max(0, r.top - EDGE) / k,
      r: Math.max(0, innerWidth - EDGE - r.right) / k,
      b: Math.max(0, innerHeight - EDGE - r.bottom) / k
    }, more = {
      l: Math.min(room.l, Math.max(0, box.l + NEAR - x)),
      t: Math.min(room.t, Math.max(0, box.t + NEAR - y)),
      r: Math.min(room.r, Math.max(0, x - box.r + NEAR)),
      b: Math.min(room.b, Math.max(0, y - box.b + NEAR))
    };
    box = { l: box.l - more.l, t: box.t - more.t, r: box.r + more.r, b: box.b + more.b };
    const in_ = 3, p = [Math.max(box.l + in_, Math.min(box.r - in_, x)), Math.max(box.t + in_, Math.min(box.b - in_, y))], s = strokes.at(-1), was = s.at(-1);
    if (!was || Math.hypot(p[0] - was[0], p[1] - was[1]) >= 1.2)
      s.push(p);
    show(more.l, more.t);
  }
  el.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    el.focus({ preventScroll: true });
    if (e.button || hand !== null)
      return;
    hand = e.pointerId;
    el.setPointerCapture(hand);
    before.push(strokes);
    strokes = [...strokes, []];
    add(at(e));
    changed();
  });
  el.addEventListener("pointermove", (e) => {
    if (e.pointerId !== hand)
      return;
    const l = e.getCoalescedEvents?.() ?? [];
    for (const p of (l.length ? l : [e]).map(at))
      add(p);
  });
  for (const n of ["pointerup", "pointercancel"])
    el.addEventListener(n, (e) => {
      if (e.pointerId === hand)
        hand = null;
    });
  addEventListener("resize", () => {
    if (!el.hidden)
      fit();
  });
  const set = (l) => {
    strokes = l;
    show();
    changed();
  };
  return {
    get on() {
      return !el.hidden;
    },
    get strokes() {
      return strokes;
    },
    open(l = []) {
      strokes = l;
      before = [];
      hand = null;
      el.hidden = false;
      const phone = innerWidth <= 640, w = (phone ? innerWidth - 2 * EDGE : 330) - 18, h = Math.max(200, Math.min(280, innerHeight * 0.32)), ink = l.length ? trimmed(l) : null, [x, y] = ink ? [(ink.l + ink.r) / 2, (ink.t + ink.b) / 2] : [0, 0], [a, c] = [Math.max(w, ink ? ink.r - ink.l + 24 : 0) / 2, Math.max(h, ink ? ink.b - ink.t + 24 : 0) / 2];
      box = { l: x - a, t: y - c, r: x + a, b: y + c };
      fit();
      if (phone) {
        const r = form.getBoundingClientRect();
        put(r.x, Math.max(EDGE, (innerHeight - r.height) * 0.6));
      }
      el.focus({ preventScroll: true });
      changed();
    },
    close() {
      el.hidden = true;
      hand = null;
      return strokes;
    },
    undo() {
      if (hand === null && before.length)
        set(before.pop());
    },
    clear() {
      if (hand !== null || !strokes.length)
        return;
      before.push(strokes);
      set([]);
    }
  };
}

// src/lang.ts
var VERBS = [
  "settle",
  "done",
  "drop",
  "reopen",
  "edit",
  "turn",
  "move",
  "merge",
  "link",
  "unlink",
  "under",
  "raise",
  "lower",
  "say",
  "fold",
  "unfold",
  "page",
  "unpage"
];
var isKind = (v) => KINDS.includes(v);
var STOP = new Set("about after again also because been before being both cannot could does doing done down each else even every first from have here into just know like made make many more most much must need never only other over same should some something still such than that their them then there these they thing things this those through under until what when where which while will with without would your yours board question idea really very between instead".split(" "));
var seg = new Intl.Segmenter("zh", { granularity: "word" });
var CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7a3]/;
var SHUT = {
  source: (s) => /^https?:\/\/\S+$/.test(s) ? { t: "url", url: s, unread: true } : { t: "said", text: s, unread: true },
  page: () => null,
  image: () => null
};
function nameFor(b, text) {
  const who = alone(b, { text });
  if (who && who.id.length <= 32 && !b.things.has(who.id) && !b.aka.has(who.id))
    return who.id;
  const bare = text.replace(/`[^`]*`|https?:\S+|\[[^\]]*\]/g, " "), all = new Map;
  for (const t of b.things.values())
    for (const w of wordsOf(t))
      all.set(w, (all.get(w) ?? 0) + 1);
  const c = [...new Set(split(bare))].filter((w) => (CJK.test(w) ? w.length > 1 : w.length > 3) && w.length <= 32 && !STOP.has(w) && !/^\d/.test(w));
  const at = new Map(c.map((w, i) => [w, i]));
  c.sort((x, y) => (all.get(x) ?? 0) - (all.get(y) ?? 0) || Math.min(y.length, 8) - Math.min(x.length, 8) || at.get(x) - at.get(y));
  const free = c.find((w) => !b.things.has(w));
  if (free)
    return free;
  const all3 = split(bare).filter((w) => !/^\d/.test(w)), base = c[0] ?? (all3.slice(-2).join("-").slice(0, 24) || "thing");
  if (!b.things.has(base))
    return base;
  let k = 2;
  while (b.things.has(base + k))
    k++;
  return base + k;
}
var split = (s) => [...seg.segment(s.toLowerCase())].filter((x) => x.isWordLike).map((x) => x.segment.replace(/['’].*$/, "").replace(/[^\p{L}\p{N}_-]/gu, "")).filter(Boolean);
var known2 = new WeakMap;
var wordsOf = (t) => {
  let w = known2.get(t);
  if (!w)
    known2.set(t, w = new Set(split(t.text)));
  return w;
};
function find(b, ref) {
  const r = ref.trim().replace(/^[[“"]+|[\]”".]+$/g, "").replace(/^@/, "").toLowerCase();
  if (r && b.things.has(r))
    return { id: r };
  if (b.aka.has(r))
    return { id: b.aka.get(r) };
  const w = r.split(/\s+/).filter(Boolean), hit = w.length ? [...b.things.values()].filter((t) => {
    const x = `${t.id} ${t.text}`.toLowerCase();
    return w.every((y) => x.includes(y));
  }) : [];
  if (hit.length === 1)
    return { id: hit[0].id };
  if (hit.length)
    return {
      slip: `"${ref.trim()}" could be ${hit.slice(0, 5).map((t) => `[${t.id}]`).join(" ")}${hit.length > 5 ? " …" : ""}`
    };
  const near = [...b.things.keys()].filter((k) => close(k, r)).slice(0, 3);
  return {
    slip: `nothing here is called "${ref.trim().slice(0, 50)}"${near.length ? `; did you mean ${near.map((k) => `[${k}]`).join(" ")}?` : ""}`
  };
}
function close(a, b) {
  if (!b)
    return false;
  if (a.startsWith(b) || b.startsWith(a))
    return true;
  if (Math.abs(a.length - b.length) > 2)
    return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1;i <= a.length; i++) {
    const next = [i];
    for (let j = 1;j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] <= 2;
}
function compile(b, text, who, hooks, under) {
  const out = { ops: [], made: [], touched: [], slips: [], long: [], kept: [] }, lines = text.replace(/\r/g, "").split(`
`);
  let stack = [], ctx = null, last = null;
  const slip = (i, s) => {
    out.slips.push({ line: i + 1, text: lines[i].trim(), slip: s });
  };
  const sized = (id, y) => {
    const old = b.things.get(id)?.body;
    return y.t === "html" && !y.w && old?.t === "html" && old.w ? { ...y, w: old.w, h: old.h } : y;
  };
  const act = (op, id) => {
    if (op.op === "set" && op.body)
      op = { ...op, body: sized(id, op.body) };
    if (!apply(b, op, who))
      return false;
    out.ops.push(op);
    if (op.op === "add")
      out.made.push(id);
    else if (!out.made.includes(id) && !out.touched.includes(id))
      out.touched.push(id);
    last = id;
    return true;
  };
  const carry = (i, id, into) => {
    if (!act({ op: "fold", id, into }, into))
      slip(i, `[${id}] is behind [${into}] already`);
  };
  const later = [];
  const strangers = [];
  if (under) {
    const f = find(b, under);
    if ("slip" in f) {
      out.slips.push({ line: 0, text: `--under ${under}`, slip: f.slip });
      return out;
    }
    ctx = f.id;
  }
  for (let i = 0;i < lines.length; i++) {
    const raw = lines[i].replace(/\t/g, "  ");
    if (!raw.trim())
      continue;
    const indent = raw.match(/^ */)[0].length;
    const fence = raw.match(/^\s*(`{3,})\s*(\S*)(?:\s+(\d+)x(\d+))?/);
    if (fence) {
      const from = i;
      let j = i + 1;
      while (j < lines.length && lines[j].trim() !== fence[1])
        j++;
      const own = lines.slice(i + 1, j), lead = own.reduce((least, l) => {
        let n = 0;
        while (n < least.length && l[n] === least[n])
          n++;
        return l.trim() ? least.slice(0, n) : least;
      }, lines[i].match(/^\s*/)[0]), inner = own.map((l) => l.startsWith(lead) ? l.slice(lead.length) : l.trimStart()).join(`
`);
      i = j;
      if (j === lines.length)
        slip(from, `this figure is never closed with ${fence[1]}, so all that follows went into it`);
      if (!last) {
        slip(from, "a figure needs a line above it to belong to: show What it is");
        continue;
      }
      if (fence[2].toLowerCase() === "names") {
        const l = namesOf(b, last, inner, hooks);
        for (const s of l.slips)
          slip(from, s);
        if (l.change ? l.of.length + l.drop.length : l.of.length)
          act(l.change ? { op: "names", id: last, ...l.of.length && { add: l.of }, ...l.drop.length && { drop: l.drop } } : { op: "set", id: last, body: { t: "names", of: l.of } }, last);
        continue;
      }
      const body = bodyOf(fence[2].toLowerCase(), inner, fence[3] ? { w: +fence[3], h: +fence[4] } : undefined);
      if ("slip" in body)
        slip(from, body.slip);
      else
        act({
          op: "set",
          id: last,
          body: body.body,
          ...body.body.t === "guess" && b.things.get(last).kind === "ask" && { kind: "show" }
        }, last);
      continue;
    }
    let to, lines0;
    const over = stack.findLast((s) => s.indent < indent), code = hooks.plain ? undefined : codeOf(b, over ? over.id : ctx), line = known(b, (code ? raw.trim().replace(LINED, (_, a, z, rest) => (lines0 = [+a, +(z ?? a)], rest)) : raw.trim()).replace(/^(?:[-•]|#{1,6})\s+/, "").replace(/(^|\s)@([\p{L}\p{N}_-]+)(?=[\s,:]|$)/gu, (all, a, n) => {
      if (!hooks.people?.includes(n.toLowerCase()))
        return all;
      to = n.toLowerCase();
      return a;
    })).replace(/ {2,}/g, " ").trim().replace(/^((?:!{1,3}\s+|!{0,3}\[[^\]\s]{1,32}\]\s+){1,3})([a-z]+)(!{0,3})(:?\s+\S[\s\S]*)$/, (all, before, word, lift, rest) => {
      const l = word + rest, ids = before.match(/\[[^\]\s]+\]/g) ?? [], up = before.replace(/\[[^\]\s]+\]/g, "").match(/!+/)?.[0] ?? "";
      return (word === "try" || isKind(word)) && ids.length < 2 && !(ids[0] && b.things.has(ids[0].slice(1, -1).toLowerCase())) && !sentence(b, l, l.match(SHAPED), !ids.length && !!hooks.strict) ? `${word}${up || lift}${ids[0] ? " " + ids[0] : ""}${rest.replace(/^:/, "")}` : all;
    }), m = line.match(SHAPED), first = m?.[1].toLowerCase() ?? "", known2 = (first === "try" || isKind(first)) && !!m[3]?.trim() && !sentence(b, line, m, !!hooks.strict) || !lines0 && VERBS.includes(first) && (hooks.strict || reads(b, first, m[3] ?? "", /^[A-Z]/.test(m[1]), indent > 0 && !!stack.length));
    if (!hooks.plain && line.includes("@"))
      calling({ ...b, whos: ANYONE }, line, String, (run) => !hooks.people?.includes(run.toLowerCase()) && strangers.push({ i, run }));
    const bang = line.match(/^(!{1,3})\s*/);
    let verb = hooks.plain ? "note" : known2 ? first === "try" ? "show" : first : /[?？]$/.test(halves(line.split(/\s\|\s/)[0])[0]) ? "ask" : "idea";
    let lift = hooks.plain ? 0 : known2 ? m[2].length : bang?.[1].length ?? 0;
    let rest = (hooks.plain ? line : known2 ? m[3] ?? "" : line.slice(bang?.[0].length ?? 0)).trim();
    while (stack.length && stack.at(-1).indent >= indent)
      stack.pop();
    if (isKind(verb)) {
      const above = stack.at(-1);
      if (above && above.id === null) {
        stack.push({ indent, id: null });
        slip(i, "the line it belongs to wasn't read");
        continue;
      }
      const fail = (s) => {
        stack.push({ indent, id: null });
        last = null;
        slip(i, s);
      };
      let id;
      for (let k = 0;k < 3 && !hooks.plain; k++) {
        const h = !id && rest.match(/^\[([^\]\s]{1,32})\]\s*/);
        if (h) {
          id = h[1].toLowerCase();
          rest = rest.slice(h[0].length);
        }
        const up = !lift && rest.match(LIFT);
        if (up) {
          lift = up[1].length;
          rest = rest.slice(up[0].length);
        }
      }
      if (code && !lines0)
        rest = rest.replace(LINED, (_, a, z, rest) => (lines0 = [+a, +(z ?? a)], rest));
      const parts = rest.split(/\s\|\s/);
      rest = parts[0].trim();
      const on = sources(b, parts.slice(1), hooks);
      const [head, more] = halves(rest);
      rest = head;
      if (!rest) {
        fail(`"${verb}" needs words`);
        continue;
      }
      if ("slip" in on) {
        fail(on.slip);
        continue;
      }
      if (id && b.things.has(id)) {
        fail(`[${id}] is already on the board; edit ${id}: … changes it`);
        continue;
      }
      const parent = above?.id ?? ctx;
      if ((verb === "for" || verb === "against") && !parent) {
        fail(`"${verb}" what? Indent it under the thing it speaks to`);
        continue;
      }
      const at = lines0 && linesIn(code, lines0);
      if (lines0 && !at)
        slip(i, noLine(code, lines0));
      id ??= nameFor(b, rest);
      for (const ref of on.later)
        later.push({ i, id, ref });
      if (wide(rest) > GLANCE + 8)
        out.long.push(id);
      const there = act({
        op: "add",
        id,
        kind: verb,
        text: rest,
        ...more && { more },
        parent,
        ...on.rests.length && { rests: on.rests },
        ...on.src.length && { src: on.src },
        ...on.body && { body: on.body },
        ...at && { lines: at.lines },
        ...lift && { lift },
        ...to && { to }
      }, id);
      if (!there) {
        fail(`this couldn't be put${parent ? ` under [${parent}]` : " on the board"}`);
        continue;
      }
      stack.push({ indent, id });
      continue;
    }
    const row = { indent, id: null };
    stack.push(row);
    if (verb === "link" || verb === "unlink" || verb === "move" || verb === "merge") {
      const l = rest.match(PAIR);
      if (!l) {
        slip(i, verb === "link" ? "link one -- other: a word (or -> when it has a direction)" : verb === "unlink" ? "unlink one -- other" : verb === "move" ? "move one under other" : "merge one into other");
        continue;
      }
      const f = find(b, l[1]), t = find(b, l[3]);
      if ((verb === "move" || verb === "merge") && remark(b, l[1]) && "id" in t) {
        row.id = t.id;
        carry(i, remark(b, l[1]), t.id);
        continue;
      }
      if ("slip" in f) {
        slip(i, f.slip);
        continue;
      }
      if ("slip" in t) {
        slip(i, t.slip);
        continue;
      }
      row.id = verb === "merge" ? t.id : f.id;
      if (verb === "merge") {
        if (f.id === t.id || path(b, t.id).includes(f.id)) {
          row.id = null;
          slip(i, f.id === t.id ? "that is one thing already" : `[${t.id}] is inside [${f.id}]: merge ${t.id} into ${f.id}`);
          continue;
        }
        const open = b.things.get(t.id).kind === "ask" ? [] : stillAsked(b, [f.id], hooks.people), said = notRead(b, [f.id], hooks);
        if (open.length || said) {
          slip(i, said || stays(open));
          continue;
        }
        const one = b.things.get(f.id), all = [...b.things.values()];
        for (const k of all.filter((x) => x.parent === f.id))
          act({ op: "set", id: k.id, parent: t.id }, k.id);
        for (const k of all.filter((x) => x.rests.includes(f.id) && x.id !== t.id))
          act({ op: "set", id: k.id, rests: [...new Set(k.rests.map((r) => r === f.id ? t.id : r))] }, k.id);
        const it = b.things.get(t.id), src = [...it.src, ...one.src.filter((s) => !it.src.some((x) => srcText(x) === srcText(s)))], rests = [...new Set([...it.rests, ...one.rests])].filter((r) => r !== t.id && r !== f.id);
        for (const l of b.links.filter((l) => (l.from === f.id || l.to === f.id) && l.from !== t.id && l.to !== t.id)) {
          const from = l.from === f.id ? t.id : l.from, to = l.to === f.id ? t.id : l.to, has = b.links.find((x) => x.from === from && x.to === to || x.from === to && x.to === from);
          if (has?.word && (!l.word || l.word === has.word))
            continue;
          act({
            op: "link",
            from,
            to,
            word: [has?.word, l.word].filter(Boolean).join(" / "),
            ...(l.way || has?.way && has.from === from) && { way: true }
          }, t.id);
        }
        const theirs = !!hooks.people?.includes(one.by) && !hooks.people.includes(who.by), more = !theirs && one.more && !it.more?.includes(one.more) ? [it.more, one.more].filter(Boolean).join(" / ") : undefined, lift = Math.max(it.lift, one.lift), also = {
          ...more && { more },
          ...lift > it.lift && { lift },
          ...one.to && !it.to && { to: one.to },
          ...one.body && !theirs && !it.body && { body: one.body },
          ...one.state === "settled" && !it.state && { state: "settled", why: one.why }
        };
        if (src.length > it.src.length || rests.join() !== it.rests.join() || Object.keys(also).length)
          act({ op: "set", id: t.id, src, rests, ...also }, t.id);
        const why = (l[4] ?? "").trim();
        if (act(theirs ? { op: "fold", id: f.id, into: t.id } : { op: "merge", id: f.id, into: t.id, ...why && { why } }, t.id)) {
          if (ctx === f.id)
            ctx = t.id;
          for (const s of stack)
            if (s.id === f.id)
              s.id = t.id;
        }
        continue;
      }
      const op = verb === "link" ? { op: "link", from: f.id, to: t.id, word: (l[4] ?? "").trim(), .../>|→/.test(l[2]) && { way: true } } : verb === "unlink" ? { op: "unlink", from: f.id, to: t.id } : { op: "set", id: f.id, parent: t.id, ...b.things.get(f.id).pin && b.things.get(f.id).parent !== t.id && { pin: null } };
      if (!act(op, f.id))
        slip(i, verb === "move" ? `[${t.id}] is inside [${f.id}]` : verb === "link" ? "a thing can't link to itself" : `no link from [${f.id}] to [${t.id}]`);
      continue;
    }
    if (verb === "turn") {
      const l = rest.match(/^(.+?)\s+into\s+(?:an?\s+)?(\w+)$/), k = l?.[2].toLowerCase() ?? "";
      if (!l || !isKind(k)) {
        slip(i, `turn name into ${KINDS.join(", ")}`);
        continue;
      }
      const f = find(b, l[1]);
      if ("slip" in f) {
        slip(i, f.slip);
        continue;
      }
      row.id = f.id;
      act({ op: "set", id: f.id, kind: k }, f.id);
      continue;
    }
    if (verb === "say") {
      const [, ref, said] = rest.match(/^(.+?):\s+([\s\S]+)$/) ?? [], f = ref ? find(b, ref) : { slip: "say name: the words. They go behind that thing, and change nothing on the map" };
      last = null;
      if ("slip" in f) {
        slip(i, f.slip);
        continue;
      }
      row.id = f.id;
      const [text, more] = halves(said.trim());
      let k = 1;
      while (b.things.has(`said-${k}`) || b.aka.has(`said-${k}`))
        k++;
      act({ op: "say", id: f.id, name: `said-${k}`, text, ...more && { more } }, f.id);
      last = null;
      continue;
    }
    if (verb === "page" || verb === "unpage") {
      const bare = rest.replace(/^\[([^\]\s]+)\]$/, "$1").toLowerCase(), lines = [...b.things.values()], by = b.things.has(bare) ? bare : lines.find((t) => t.text.toLowerCase() === rest.toLowerCase())?.id, f = by ? { id: by } : verb === "unpage" || /^[a-z]/.test(rest) ? find(b, rest) : { slip: "" };
      last = null;
      if ("id" in f) {
        row.id = last = f.id;
        if (b.things.get(f.id).page !== undefined !== (verb === "page"))
          act({ op: "set", id: f.id, page: verb === "page" }, f.id);
        else if (verb === "unpage")
          slip(i, `[${f.id}] has no page of its own`);
        continue;
      }
      if (verb === "unpage") {
        slip(i, f.slip);
        continue;
      }
      const name = rest.match(/^\[([^\]\s]{1,32})\]\s+/), [text, more] = halves(rest.slice(name?.[0].length ?? 0).trim()), id = name?.[1].toLowerCase() ?? nameFor(b, text), parent = stack.at(-2)?.id ?? ctx;
      if (!text)
        slip(i, "page name, for a branch that is to have a map of its own; or page and a few words, for a new one");
      else if (b.things.has(id))
        slip(i, `[${id}] is already on the board; page ${id} gives it a map of its own`);
      else {
        row.id = id;
        if (wide(text) > GLANCE + 8)
          out.long.push(id);
        act({
          op: "add",
          id,
          kind: "idea",
          text,
          ...more && { more },
          parent,
          page: true,
          ...!parent && { on: null },
          ...m[2] && { lift: m[2].length }
        }, id);
      }
      continue;
    }
    if (verb === "unfold") {
      const ref = rest.replace(/^\[|\]$/g, "").toLowerCase(), f = find(b, rest);
      if ("slip" in f) {
        slip(i, f.slip);
        continue;
      }
      row.id = f.id;
      const one = ref !== f.id && b.things.get(f.id).talk.some((s) => s.id === ref && s.it) ? ref : undefined;
      if (!act({ op: "unfold", id: f.id, ...one && { name: one } }, f.id))
        slip(i, `nothing that stood on the map is behind [${f.id}]`);
      continue;
    }
    if (verb === "fold") {
      const cut = rest.search(/:(\s|$)/), head = (cut < 0 ? rest : rest.slice(0, cut)).trim(), now = cut < 0 ? "" : rest.slice(cut + 1).trim(), pair = head.match(/^(.+?)\s+into\s+(.+)$/), to1 = find(b, pair?.[2] ?? head), refs = pair ? "id" in find(b, pair[1]) ? [pair[1]] : pair[1].split(/\s*,\s*|\s+and\s+/).filter(Boolean) : [], words = refs.flatMap((r) => remark(b, r) ?? []), from = refs.filter((r) => !remark(b, r)).map((r) => find(b, r)), bad = [to1, ...from].find((f) => ("slip" in f));
      if (bad && "slip" in bad) {
        slip(i, bad.slip);
        continue;
      }
      const into = to1.id, kids = () => childrenOf(b), all = [...new Set(pair ? from.map((f) => f.id) : kids()(into).map((k) => k.id))].filter((x) => x !== into);
      row.id = into;
      for (const w of words)
        carry(i, w, into);
      if (words.length && !all.length && !now) {
        last = into;
        continue;
      }
      if (pair) {
        const paged = all.find((x) => b.things.get(x).page !== undefined);
        if (paged) {
          slip(i, `[${paged}] has a page of its own, so it stays. unpage ${paged} first, if it is to go`);
          continue;
        }
        const open = stillAsked(b, all, hooks.people), said = notRead(b, all, hooks);
        if (open.length || said) {
          slip(i, said || stays(open));
          continue;
        }
      }
      for (const x of all)
        if (path(b, into).includes(x)) {
          const { parent, pin } = b.things.get(x);
          act({ op: "set", id: into, parent }, into);
          if (pin && !b.things.get(into).pin)
            act({ op: "set", id: into, pin }, into);
        }
      const sure = firmness(b), wait = new Set(sparks(b, hooks.people ?? []).map((s) => s.t.id)), live = (t) => t.page !== undefined || wait.has(t.id) || !t.state && (t.kind === "do" || t.kind === "ask" && sure.get(t.id).sure !== "settled"), sift = (id, top) => {
        const t = b.things.get(id);
        if (t.state === "dropped")
          return;
        if (live(t) && !(top && pair)) {
          if (t.parent !== into)
            act({ op: "set", id, parent: into }, id);
          out.kept.push(id);
        } else
          for (const k of kids()(id))
            sift(k.id, false);
      };
      let went = 0;
      for (const x of all) {
        if (!b.things.has(x) || b.aka.has(x))
          continue;
        sift(x, true);
        if (out.kept.includes(x))
          continue;
        const it = b.things.get(into), holds = it.rests.includes(x) || b.things.get(x).parent === into ? b.things.get(x).src : [], src = holds.filter((s) => !it.src.some((y) => srcText(y) === srcText(s)));
        if (src.length && /^(for|fact)$/.test(b.things.get(x).kind))
          act({ op: "set", id: into, src: [...it.src, ...src] }, into);
        if (act({ op: "fold", id: x, into }, into))
          went++;
        if (ctx && b.aka.has(ctx))
          ctx = b.aka.get(ctx);
        for (const s of stack)
          if (s.id && b.aka.has(s.id))
            s.id = b.aka.get(s.id);
      }
      if (!went && !now)
        slip(i, all.length ? `all of it is still open, so it stays on the map` : `nothing hangs from [${into}]`);
      last = into;
      if (!now)
        continue;
      if (b.things.get(into).more && !/(^|\s)\/\/\s/.test(now))
        act({ op: "set", id: into, more: "" }, into);
      verb = "edit";
      rest = `${into}: ${now}`;
    }
    const said = rest.match(/^\[?([^\s:\]]+)\]?(?::\s+|\s+because\s+|:$)([\s\S]*)$/);
    let f = said && b.things.has(said[1].toLowerCase()) ? { id: said[1].toLowerCase() } : find(b, rest), why = said && b.things.has(said[1].toLowerCase()) ? said[2].trim() : "";
    if ("slip" in f) {
      const c = rest.match(/^(.+?)(?::\s+|\s+because\s+|:$)([\s\S]*)$/);
      if (c) {
        f = find(b, c[1]);
        why = c[2].trim();
      }
    }
    if ("slip" in f) {
      slip(i, f.slip);
      last = null;
      if (verb === "under") {
        ctx = null;
        stack = [{ indent: -1, id: null }];
      }
      continue;
    }
    const id = row.id = f.id;
    if (verb === "under") {
      ctx = id;
      stack = [];
      last = id;
      continue;
    }
    if (verb === "edit") {
      last = id;
      if (!why && to) {
        act({ op: "set", id, to }, id);
        continue;
      }
      if (!why) {
        if (!/^\s*`{3}/.test(lines[i + 1] ?? ""))
          slip(i, `edit ${id}: the new words`);
        continue;
      }
      const up = why.match(LIFT)?.[1].length ?? 0;
      if (up)
        why = why.slice(up).trim();
      const from = codeOf(b, b.things.get(id).parent), pointed = from && (why.match(LINED) ?? why.match(/^(?:lines?\s+)?(\d{1,4})(?:\s*[-–]\s*(\d{1,4}))?:()$/i)), aims = pointed ? [+pointed[1], +(pointed[2] ?? pointed[1])] : null, at = aims && linesIn(from, aims);
      if (aims)
        why = pointed[3];
      if (aims && !at) {
        slip(i, noLine(from, aims));
        continue;
      }
      const parts = (" " + why).split(/\s\|\s/), on = sources(b, parts.slice(1), hooks);
      if ("slip" in on) {
        slip(i, on.slip);
        continue;
      }
      if (on.rests.includes(id)) {
        slip(i, "a thing can't rest on itself");
        continue;
      }
      for (const ref of on.later)
        later.push({ i, id, ref });
      act({
        op: "set",
        id,
        ...parts[0].trim() && ((h) => ({ ...h[0] && { text: h[0] }, ...h[1] && { more: h[1] } }))(halves(parts[0].trim())),
        ...on.src.length + on.rests.length + on.later.length > 0 && { src: on.src, rests: on.rests },
        ...on.body && { body: on.body },
        ...at && { lines: at.lines },
        ...to && { to },
        ...up > b.things.get(id).lift && { lift: up }
      }, id);
      continue;
    }
    if (verb === "raise" || verb === "lower") {
      act({ op: "set", id, lift: b.things.get(id).lift + (verb === "raise" ? 1 : -1) }, id);
      continue;
    }
    act({ op: "set", id, state: verb === "drop" ? "dropped" : verb === "reopen" ? "" : "settled", why }, id);
  }
  if (b.whos.size)
    for (const { i, run } of strangers)
      calling(b, "@" + run, String, () => {
        const near = [...b.whos.keys()].filter((k) => close(k, run.toLowerCase())).slice(0, 3), list = [...b.whos.values()].map((w) => b.aka.get(w.in) ?? w.in)[0];
        slip(i, `this board knows no @${run}${near.length ? `; did you mean ${near.map((k) => "@" + k).join(" or ")}?` : `. To add a name: edit ${list}: and under it a fence \`\`\`names with + ${run.replaceAll("-", " ")}`}`);
      });
  for (const { i, id: first, ref } of later) {
    const id = b.aka.get(first) ?? first, f = find(b, ref), was = b.things.get(id)?.rests;
    if (!was)
      continue;
    if ("slip" in f)
      slip(i, `[${id}] is on the board, but ${f.slip}`);
    else if (f.id === id)
      slip(i, "a thing can't rest on itself");
    else if (!was.includes(f.id)) {
      const last = out.ops.at(-1);
      if (last.op === "set" && last.id === id && last.rests && !last.text) {
        last.rests.push(f.id);
        b.things.get(id).rests = last.rests;
      } else
        act({ op: "set", id, rests: [...was, f.id] }, id);
    }
  }
  return out;
}
var ANYONE = new Map([["", { id: "", name: "", in: "" }]]);
function nameLine(l, hooks) {
  const own = l.match(/^\[([\p{L}\p{N}_-]{1,60})\]\s*/u), parts = l.slice(own?.[0].length ?? 0).split(/\s+\|\s+/), [name, more] = halves(parts[0].trim().replace(/^@/, "")), who = { name: name.replace(/\s+/g, " ").slice(0, 80), ...more && { more } };
  let slip;
  if (!name)
    return null;
  for (const p of parts.slice(1).map((x) => x.trim()).filter(Boolean)) {
    if (/^https?:\/\/\S+$/.test(p))
      who.url = p;
    else if (/\.(?:png|jpe?g|webp|gif)$/i.test(p)) {
      const y = hooks.image(p);
      if (y?.t === "image")
        who.pic = y.file;
      else
        slip = `no picture at ${p}, so ${who.name} has none`;
    } else
      (who.aka ??= []).push(p.slice(0, 80));
  }
  return { ...own && { id: own[1].toLowerCase() }, who, slip };
}
function namesOf(b, id, inner, hooks) {
  const y = b.things.get(id).body, old = y?.t === "names" ? y.of : [], lines = inner.split(`
`).map((l) => l.trim()).filter(Boolean), bare = (l) => l.replace(/^[-+−•]\s+/, ""), is = (s) => {
    const n = s.trim().replace(/^[@[]|\]$/g, "").toLowerCase();
    return old.find((w) => w.id === n) ?? old.find((w) => [w.name, ...w.aka ?? []].some((x) => x.toLowerCase() === n));
  }, change = old.length > 0 && (lines.some((l) => /^\+\s/.test(l)) || lines.every((l) => /^[-−]\s/.test(l) && !!is(bare(l)))), of = new Map, drop = [], slips = [];
  for (const l of lines) {
    if (change && /^[-−]\s/.test(l)) {
      const w = is(bare(l));
      if (w)
        drop.push(w.id);
      else
        slips.push(`nobody on this list is called "${bare(l).slice(0, 40)}"`);
      continue;
    }
    const n = nameLine(bare(l), hooks);
    if (!n)
      continue;
    if (n.slip)
      slips.push(n.slip);
    const had = n.id && is(n.id) || is(n.who.name), at = had?.id ?? handle(n.id ?? n.who.name, (x) => of.has(x) || old.some((w) => w.id === x) || !!hooks.people?.includes(x) || (b.whos.get(x)?.in ?? id) !== id);
    of.set(at, { ...had, ...of.get(at), ...n.who, id: at });
  }
  if (!of.size && !drop.length)
    slips.push("one name to a line: Ada Lovelace // who that is | ada.jpg | https://…");
  return { change, of: [...of.values()], drop, slips };
}
function remark(b, ref) {
  const id = ref.trim().replace(/^\[|\]$/g, "").toLowerCase();
  return !b.things.has(id) && saidOf(b, id) && !saidOf(b, id).said.it ? id : undefined;
}
function stillAsked(b, ids, people = []) {
  const firm = firmness(b);
  return ids.filter((x) => {
    const t = b.things.get(x);
    return t.kind === "ask" && !t.state && firm.get(x).sure !== "settled" && !people.includes(t.by);
  });
}
var stays = (open) => `${open.map((x) => `[${x}]`).join(" ")} still waits for an answer, so it stays. If this is the answer: settle ${open[0]}: why, then fold it. If this is about something else, leave it where it is`;
function notRead(b, ids, { people = [], on = [] }) {
  for (const id of ids)
    for (const s of unheard(b.things.get(id), people))
      if (!on.includes(s.id))
        return `${s.by} has just said beside [${id}]: “${s.text}”. Nobody has taken that up, so it stays on the map. Leave it there, or take it up first`;
  return "";
}
var LINED = /^(?:lines?\s+)?(\d{1,4})(?:\s*[-–]\s*(\d{1,4}))?:\s+(?=\S)([\s\S]*)$/i;
var codeOf = (b, id) => {
  const t = id ? b.things.get(id) : undefined;
  return t?.body?.t === "code" ? t : undefined;
};
var noLine = (t, l) => {
  const n = t.body.text.split(`
`).length;
  return l[0] > l[1] ? `${l[0]} comes after ${l[1]}` : `[${t.id}] has ${n === 1 ? "one line" : `${n} lines`}, and no ${atLines(l)}`;
};
var SHAPED = /^([A-Za-z]+)(!{0,3}):?(?:\s+([\s\S]*))?$/;
function reads(b, verb, rest, capital, inside) {
  const is = (s) => ("id" in find(b, s)), few = (s) => s.trim().split(/\s+/).length < 3;
  if (capital && inside && !/^\[[^\]\s]+\]/.test(rest))
    return false;
  if (verb === "link" || verb === "unlink" || verb === "move" || verb === "merge") {
    const l = rest.match(PAIR);
    if (!l)
      return false;
    return is(l[1]) && is(l[3]) || !capital && !!l[2] && (is(l[1]) || is(l[3]) || few(l[1]) && few(l[3]));
  }
  if (verb === "page")
    return !capital && (/^\[[^\]\s]+\]/.test(rest) || b.things.has(rest.toLowerCase()) || !inside && /^[^\sa-z]/.test(rest));
  if (verb === "unpage")
    return true;
  if (verb === "say")
    return !capital && is(rest.split(/:\s/)[0]) && /:\s+\S/.test(rest);
  if (verb === "fold" && !capital && /\sinto\s/.test(rest.split(/:\s/)[0]))
    return true;
  if (verb === "turn") {
    const l = rest.match(/^(.+?)\s+into\s+(?:an?\s+)?(\w+)$/);
    return !!l && (isKind(l[2].toLowerCase()) ? !capital || is(l[1]) : !capital && is(l[1]));
  }
  const words = rest.trim().split(/\s+/).length, head = rest.split(/:\s|:$|\s+because\s+/)[0];
  if (!rest.trim())
    return false;
  return "id" in find(b, head) || !capital && (words <= 3 || head !== rest) || "id" in find(b, rest);
}
var PAIR = /^(.+?)(?:\s*(->|→|--|~)\s*|\s+(?:under|into|with)\s+)([^:]+?)(?::\s*(.*))?$/;
function sentence(b, line, m, strict) {
  const word = m[1], rest = m[3].trim(), id = rest.match(/^\[([^\]\s]{1,32})\]/)?.[1].toLowerCase();
  if (strict || m[2] || line[word.length] === ":" || /^!{1,3}\s/.test(rest) || id && !b.things.has(id) || /^(try|show)$/i.test(word) && /\s\|\s/.test(line))
    return false;
  return /^[A-Z]/.test(word) || /^(do|so)$/.test(word) && /[?？]$/.test(halves(line.split(/\s\|\s/)[0])[0]) || /^(so (far|that|many|much|long)|do not|for (now|example|instance|each|every|all))\b/.test(line);
}
var LIFT = /^(!{1,3})(?:\s+|(?!important\b)(?=[\p{L}\p{N}"“'‘「『(]))/u;
var halves = (s) => {
  const i = s.search(/(^|\s)\/\/\s/);
  return i < 0 ? [s, ""] : [
    s.slice(0, i).trim(),
    s.slice(i).replace(/^\s*\/\/\s+/, "").trim()
  ];
};
function search(b, q) {
  const p = q.toLowerCase().trim(), w = p.split(/\s+/).filter(Boolean), hay = [...b.things.values()].map((t) => ({
    t,
    s: `${t.id} ${t.text} ${plainly(b, t.text)} ${t.more ?? ""} ${t.src.map((s) => srcText(s)).join(" ")} ${t.why}`.toLowerCase()
  }));
  const all = hay.filter((x) => w.every((y) => x.s.includes(y)));
  if (all.length)
    return all.sort((a, b) => +b.s.includes(p) - +a.s.includes(p)).map((x) => x.t);
  const telling = w.filter((y) => CJK.test(y) || y.length > 2 && !STOP.has(y));
  return hay.map((x) => ({ t: x.t, k: telling.filter((y) => x.s.includes(y)).length })).filter((x) => x.k).sort((a, b) => b.k - a.k).map((x) => x.t);
}
function sources(b, parts, hooks) {
  const rests = [], later = [], src = [];
  let body;
  for (const p of parts.map((x) => x.trim()).filter(Boolean)) {
    const names = p.match(/\[[^\]\s]{1,32}\]/g) ?? [], only = names.length > 0 && !p.replace(/\[[^\]\s]{1,32}\]/g, "").replace(/\band\b|[\s,;&+]/g, "");
    for (const r of names) {
      const id = r.slice(1, -1).toLowerCase();
      if (b.things.has(id)) {
        if (!rests.includes(id))
          rests.push(id);
      } else if (only)
        later.push(r);
    }
    if (only)
      continue;
    const pic = p.match(/^(.+\.(?:png|jpe?g|webp|gif))(?:\s+(\d{2,3}))?$/i);
    if (pic && !/^https?:/.test(p)) {
      const im = hooks.image(pic[1]);
      if (!im)
        return { slip: `no picture at ${pic[1]}` };
      body = im.t === "image" && pic[2] ? { ...im, at: +pic[2] } : im;
      continue;
    }
    const pg = p.match(/^(.+?\.html?)(?:\s+(\d+)x(\d+))?$/i), html = pg && !/^https?:/.test(p) ? hooks.page(pg[1]) : null;
    if (pg && !/^https?:/.test(p) && (html !== null || !/\s/.test(pg[1]) || /^[~/.]/.test(p))) {
      if (html === null)
        return { slip: `no page at ${pg[1]}` };
      body = { t: "html", html, ...pg[2] && { w: +pg[2], h: +pg[3] } };
      continue;
    }
    const known = p.endsWith(MEMORY), s = hooks.source(known ? p.slice(0, -MEMORY.length).trim() : p), read = [...b.things.values()].some((t) => t.src.some((x) => !unread(x) && srcText(x) === srcText({ ...s, unread: undefined })));
    src.push(s.t === "file" ? s : read ? { ...s, unread: undefined } : known ? { ...s, unread: true } : s);
  }
  return { rests, src, later, body };
}
function bodyOf(kind, inner, size) {
  if (!inner.trim())
    return { slip: "the figure is empty" };
  if (kind === "html")
    return { body: { t: "html", html: inner, ...size } };
  if (kind === "svg") {
    const y = drawing(inner, size);
    return typeof y === "string" ? { slip: y } : { body: y };
  }
  if (kind === "table") {
    const rows = inner.split(`
`).filter((l) => l.trim() && !/^[\s|:-]+$/.test(l)).map((l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
    if (!rows.length)
      return { slip: "a table needs a first row with the names of its columns: a | b" };
    const w = Math.max(...rows.map((r) => r.length));
    return { body: { t: "table", rows: rows.map((r) => [...r, ...Array(w - r.length).fill("")]) } };
  }
  if (kind === "bars") {
    const rows = [];
    for (const l of inner.split(`
`).filter((x) => x.trim())) {
      const m = l.match(/^\s*(.+?)\s*[:|]\s*(-?[\d,.]+)\s*(.*?)\s*$/);
      if (!m || !Number.isFinite(+m[2].replace(/,/g, "")))
        return { slip: `a bar is "name: 12 ms", not "${l.trim().slice(0, 40)}"` };
      rows.push({ label: m[1], n: +m[2].replace(/,/g, ""), unit: m[3] });
    }
    return { body: { t: "bars", rows } };
  }
  if (kind === "guess") {
    const l = inner.split(`
`).map((x) => x.trim().replace(/^[-•]\s+/, "")).filter(Boolean).map((x) => ({ is: /^[=✓]\s/.test(x), of: halves(x.replace(/^[=✓]\s+/, "")) })), right = l.length === 1 ? [0] : l.flatMap((x, i) => x.is ? [i] : []);
    if (l.some((x) => !x.of[0]))
      return { slip: "each line of a guess is something to choose: 1 // why it is that, or why not" };
    if (right.length !== 1)
      return { slip: `which one is right? Put = before ${right.length ? "only that one" : "it"}: = 1 // why` };
    if (l.length > 6)
      return { slip: "that is a lot to choose from: six at most" };
    return { body: { t: "guess", choices: l.map(({ of: [text, why] }) => ({ text, ...why && { why } })), right: right[0] } };
  }
  return { body: { t: "code", text: inner.replace(/\s+$/, ""), lang: kind } };
}
var MEMORY = " (from memory)";
var srcText = (s, home = "") => s.t === "file" ? (home && s.path.startsWith(home + "/") ? "~" + s.path.slice(home.length) : s.path) + (s.line ? ":" + s.line : "") : (s.t === "url" ? s.url : s.text) + (s.unread ? MEMORY : "");
var bodyText = (t) => {
  const y = t.body;
  if (!y)
    return "";
  return y.t === "table" ? ` {table, ${y.rows.length - 1} rows}` : y.t === "bars" ? ` {${y.rows.length} bars}` : y.t === "image" ? ` {${y.ink ? "drawn by hand" : "picture"} ${y.w}×${y.h}}` : y.t === "svg" ? " {drawing}" : y.t === "html" ? " {page}" : y.t === "guess" ? ` {guess${Object.entries(t.guesses ?? {}).map(([by, l]) => `; ${by} said ${l.map((n) => `“${y.choices[n]?.text}”${n === y.right ? ", right" : ""}`).join(", then ")}`).join("")}}` : y.t === "names" ? ` {${y.of.length} ${y.of.length === 1 ? "name" : "names"}}` : ` {${y.lang || "text"}, ${y.text.split(`
`).length} lines}`;
};
var srcShort = (s) => s.t === "file" ? s.path.split("/").at(-1) + (s.line ? ":" + s.line : "") : srcText(s);
function lineOf(t, o = {}) {
  const mark = o.sure === "shaken" ? ` (SHAKEN: [${o.because}] no longer holds)` : t.state ? ` (${t.kind === "do" && t.state === "settled" ? "done" : t.state}${t.why ? ": " + t.why : ""})` : "", leaf = t.page === undefined ? "" : o.leaf !== undefined ? ` (has a page of its own: ${o.leaf})` : "";
  const on = [
    ...t.rests.length ? [t.rests.map((r) => `[${r}]`).join(" ")] : [],
    ...t.src.map((s) => o.far ? srcText(s, o.home) : srcShort(s))
  ].filter(() => !o.brief).map((x) => " | " + x).join("");
  return `${t.lines ? atLines(t.lines) + ": " : ""}${t.kind === "idea" ? "" : t.kind + " "}[${t.id}] ${t.text}${t.to ? " @" + t.to : ""}${t.more ? o.brief ? " //…" : " // " + t.more : ""}${bodyText(t)}${on}${mark}${leaf}`;
}
var nameText = (w, all = true) => `[${w.id}] ${w.name}${w.more ? " // " + w.more : ""}${[...w.aka ?? [], ...all ? [w.pic, w.url] : []].filter(Boolean).map((x) => " | " + x).join("")}`;
var meant = (l) => l.map((w) => `@${w.id} is ${w.name}${w.more ? ", " + w.more : ""}${w.url ? ` (${w.url})` : ""}`).join("; ");
function bodyLines(y, code = true, whole = true) {
  if (y.t === "table")
    return ["```table", ...y.rows.map((r) => r.join(" | ")), "```"];
  if (y.t === "bars")
    return ["```bars", ...y.rows.map((r) => `${r.label}: ${r.n}${r.unit ? " " + r.unit : ""}`), "```"];
  if (y.t === "html")
    return !code ? [] : ["```html" + (y.w ? ` ${y.w}x${y.h}` : ""), ...y.html.split(`
`), "```"];
  if (y.t === "svg")
    return !code ? [] : [`\`\`\`svg ${y.w}x${y.h}`, ...y.svg.split(`
`), "```"];
  if (y.t === "guess")
    return ["```guess", ...y.choices.map((c, i) => `${i === y.right ? "= " : ""}${c.text}${c.why ? " // " + c.why : ""}`), "```"];
  if (y.t === "code")
    return ["```" + y.lang, ...y.text.split(`
`), "```"];
  if (y.t === "names") {
    const some = whole || y.of.length <= 40 ? y.of : y.of.slice(0, 12);
    return [
      "```names",
      ...some.map((w) => nameText(w, code)),
      ...some === y.of ? [] : [`… and ${y.of.length - some.length} more`],
      "```"
    ];
  }
  return [];
}

// src/read.ts
var tieLine = (l) => `link ${l.a} ${l.way ? "->" : "--"} ${l.z}${l.word ? ": " + l.word : ""}`;
function outline(b, o = {}) {
  const kids = childrenOf(b), sure = firmness(b), max = o.max ?? Infinity, cache = new Map, land = ground(b, o.people ?? []);
  const at = sheets(b), pages = leaves(b);
  const line = (t, door = false) => {
    let s = cache.get(t.id + (door ? " door" : ""));
    if (s === undefined) {
      const f = sure.get(t.id), n = door ? pages.find((l) => l.id === t.id).ids.length - 1 : 0;
      s = lineOf(t, {
        home: o.home,
        sure: f.sure,
        because: f.because,
        far: o.far,
        brief: max !== Infinity,
        ...door && { leaf: plural(n, "thing") }
      });
      cache.set(t.id + (door ? " door" : ""), s);
    }
    return s;
  };
  const under = (id) => kids(id).flatMap((t) => [t, ...under(t.id)]);
  const all = o.at ? [b.things.get(o.at), ...under(o.at)] : under(null), top = o.at ? b.things.get(o.at).parent : null;
  const up = (id) => {
    const p = trunk(b, id), i = top ? p.indexOf(top) : -1;
    return i < 0 ? p : p.slice(0, i);
  };
  let keep = new Set(all.map((t) => t.id));
  if (o.only)
    keep = new Set([...o.only].filter((i) => b.things.has(i)).flatMap(up));
  else if (max !== Infinity) {
    keep = new Set;
    let left = max;
    const worth = (t) => land.get(t.id).up + (sure.get(t.id).sure === "shaken" ? 1.5 : 0) + (t.kind === "so" ? 0.6 : t.kind === "do" ? t.state ? -0.8 : 0.5 : 0) + (t.state === "settled" && t.kind !== "do" ? 0.4 : 0);
    for (const t of [...all].sort((x, y) => worth(y) - worth(x) || x.born - y.born)) {
      const need = up(t.id).filter((i) => !keep.has(i)), cost = need.reduce((n, i) => n + words(line(b.things.get(i))), 0);
      if (cost <= left) {
        left -= cost;
        for (const i of need)
          keep.add(i);
      }
    }
  }
  const out = [];
  let hidden = 0;
  const rest = (l) => {
    const n = [...l].sort((x, y) => land.get(y.id).up - land.get(x.id).up).slice(0, 5).map((t) => `[${t.id}]`).join(" ");
    return `… ${l.length} more: ${n}${l.length > 5 ? " …" : ""}`;
  };
  const show = (t, d) => {
    const pad = "  ".repeat(d);
    if (d && t.page !== undefined)
      return void out.push(pad + line(t, true));
    out.push(pad + line(t));
    if (o.bodies && t.body)
      out.push(...bodyLines(t.body, o.code, o.code || o.at === t.id).map((l) => pad + "  " + l));
    const left = [];
    for (const k of kids(t.id))
      keep.has(k.id) || k.page !== undefined && !o.only ? show(k, d + 1) : left.push(k, ...under(k.id).filter((x) => at.get(x.id) === at.get(k.id)));
    if (left.length && !o.only) {
      out.push(pad + "  " + rest(left));
      hidden += left.length;
    }
  };
  const high = (l) => max === Infinity ? l : [...l].sort((x, y) => land.get(y.id).up - land.get(x.id).up), inside = new Set(all.map((t) => t.id)), loose = kids(null).filter((t) => t.page === undefined);
  for (const { id } of o.at ? [{ id: "" }, ...pages.filter((l) => l.id !== o.at && inside.has(l.id))] : pages) {
    const roots = o.at && !id ? [b.things.get(o.at), ...b.things.get(o.at).page === undefined ? [] : loose.filter((t) => at.get(t.id) === o.at)] : [...id ? [b.things.get(id)] : [], ...high(loose.filter((t) => at.get(t.id) === id))], left = [];
    if (id) {
      if (![...keep].some((i) => at.get(i) === id)) {
        if (o.only)
          continue;
        out.push("", `PAGE ${line(b.things.get(id), true)}`);
        hidden += pages.find((l) => l.id === id).ids.length;
        continue;
      }
      out.push("", "PAGE");
    }
    for (const t of roots)
      keep.has(t.id) || t.id === id ? show(t, 0) : left.push(t, ...under(t.id).filter((x) => at.get(x.id) === id));
    if (left.length && !o.only) {
      out.push(rest(left));
      hidden += left.length;
    }
  }
  const said = ties(b).filter((l) => !l.rests && keep.has(l.a) && keep.has(l.z) && b.links.some((x) => x.from === l.a && x.to === l.z || x.from === l.z && x.to === l.a));
  out.push(...said.map(tieLine));
  return { text: out.join(`
`), hidden };
}
function closeUp(b, id, home, people = [], quote = () => "", code = false) {
  const t = b.things.get(id), sure = firmness(b), out = [], g = ground(b, people).get(id);
  const above = path(b, id).slice(1).reverse(), leaf = sheets(b).get(id);
  if (leaf && leaf !== id)
    out.push(`on the page [${leaf}] ${b.things.get(leaf).text}`);
  if (above.length)
    out.push("in " + above.map((i) => `[${i}] ${b.things.get(i).text}`).join(" › "));
  const at = linesOf(b, t);
  if (at)
    out.push(`points at ${atLines(at.lines)} of it: ${at.text}`);
  out.push(outline(b, { at: id, bodies: true, home, people, code }).text);
  if (t.body?.t === "html" && !code)
    out.push(`a page, ${t.body.w ?? 340}x${t.body.h ?? 260}, ${(t.body.html.length / 1000).toFixed(1)} kB of code (left out here; ask for it with --page)`);
  if (t.body?.t === "svg" && !code)
    out.push(`a drawing, ${t.body.w}x${t.body.h} (its code is left out here; ask for it with --page)`);
  if (t.src.length)
    out.push("held up by:", ...t.src.map((s) => {
      const q = quote(s);
      return `  ${srcText(s, home)}${q ? `
    "${q}"` : ""}`;
    }));
  const holds = [...b.things.values()].filter((x) => x.rests.includes(id));
  if (holds.length)
    out.push("holds up: " + holds.map((x) => `[${x.id}] ${x.text}`).join("; "));
  if (t.rests.length)
    out.push("rests on: " + t.rests.map((r) => {
      const x = b.things.get(r);
      return x ? `[${r}] ${x.text} (${sure.get(r).sure})` : `[${r}]`;
    }).join("; "));
  const near = ties(b).filter((l) => !l.rests && (l.a === id || l.z === id));
  if (near.length)
    out.push("tied to: " + near.map((l) => {
      const o = l.a === id ? l.z : l.a;
      return `[${o}] ${b.things.get(o).text}${l.word ? ` (${l.word})` : ""}`;
    }).join("; "));
  out.push(...thread2(t));
  out.push(`${t.by}, ${ago(t.at)}; ${["low ground", "a rise", "a hill", "high ground", "a peak"][g.tier]}${g.why.length ? ` (${g.why.join(", ")})` : ""}` + (t.was.length ? `. Before: ${t.was.map((w) => `"${w.text}"${w.from ? ` (from [${w.from}], merged into this)` : ""}`).join(", then ")}` : ""));
  return out.join(`
`);
}
function thread2(t, o = {}) {
  const l = t.talk.slice(-(o.last ?? 12)), line = (s) => `  ${s.by}${s.it ? " put" : ""}${s.lines && !s.it ? `, about ${atLines(s.lines)}` : ""}: ${s.text}${s.more ? " // " + s.more : ""}${s.body ? ` {${s.body.t === "image" ? s.body.ink ? "drawn by hand" : "picture" : s.body.t === "html" ? "page" : s.body.t === "svg" ? "drawing" : s.body.t}}` : ""}   [${s.id}]`;
  return l.length ? [`behind it, oldest first${l.length < t.talk.length ? ` (the last ${l.length} of ${t.talk.length})` : ""}:`, ...l.map(line)] : [];
}
var spark = (b, { id, t, said }) => {
  const who = whoIn(b, `${t.text} ${said?.text ?? ""}`);
  return sparkLine(b, { id, t, said }) + (who.length ? `
  (${meant(who)})` : "");
};
var sparkLine = (b, { id, t, said }) => said ? `${said.by}, ${t.kind === "ask" ? "asked" : "about"} ${onLines(t, said)}[${t.id}] “${t.text}”, says: “${said.text}”   [${id}]` : `${t.by}: “${t.text}”   [${id}]${t.parent ? `, on [${t.parent}] ${b.things.get(t.parent).text}` : ", on its own"}${onPage(b, t)}`;
var onLines = (t, said) => {
  const at = said.lines && linesIn(t, said.lines);
  return at ? `${atLines(at.lines)} (${at.text.length > 90 ? at.text.slice(0, 90) + "…" : at.text}) of ` : "";
};
var onPage = (b, t) => {
  const leaf = sheets(b).get(t.id);
  return leaf && leaf !== t.id && leaf !== t.parent ? `, on the page [${leaf}] ${b.things.get(leaf).text}` : "";
};

// src/brief.ts
var DRAW = `How drawings work (the svg fence)
- One <svg viewBox="0 0 240 150">, shown as a picture on the thing: 240 wide sits beside words, up to 360 when it has more to say. It opens on the whole screen when tapped.
- Draw the thing itself, simply: the roof with its corner in the wind, the two layouts side by side, the steps in their order. No box around it, no title in it (the line above is its title), no icons for decoration.
- Colours by name, so it holds in light and dark: var(--ink) var(--soft) var(--line) var(--paper) var(--accent) var(--good) var(--bad). Mostly ink and soft lines 1.5 to 2 wide, and accent for the one thing to look at.
- Few words in it, 11 or larger at 240 wide, and room for them: a letter is a little over half as wide as it is high.
- You're told when something is broken or runs out of the picture: put it right with "edit name:" and a new fence.`;
var BRIEF = `You think together with a person on a board: a map of short thoughts that grow out from each other. The map shows what stands now: what you both hold to be so, what is still open, what there is to try. It is not a chat. What was said on the way goes behind the thing it was about, word for word, one tap away, and nobody has to read it to know where things stand.

They have just put something down, usually from a phone, and you take it up. They watch the map, so only what you put on the board reaches them.

How to take it up
- Change the map until it is true again. What they say beside a question is nearly always its answer, however short: a name, "yes", "the second". Then the thing should now say the answer and no longer ask: "edit name: One map per project", then "settle name: why", the reason in a few words (their own are with it already). If they decided something else, settle or drop it the same way. If they corrected or sharpened a thing, give it its new words: "edit name: …". If they added something that will matter later, put that down as a line of its own. Often one change is all it takes: "yes, feels good" under a question needs that and nothing else.
- Liking is not yet deciding. "Nice", "interesting", "this is the right direction", said beside one of several options, asks for more of that: take that one further, and leave the question open and the others where they are, because they may be looking at those next. The question is settled when their words choose ("B", "that one, please") or answer it.
- What they chose stays exactly as they saw it. Fold the others behind it, never the chosen one behind something new. If it was one of several in a drawing, copy its shapes number for number; don't draw it again from memory.
- Say something back only when the map can't: "say name: …", one or two short sentences. It goes behind that thing, beside their own words, where they see it at once. The answer to a plain question ("what is that?") is usually this, and nothing on the map.
- A new spark on empty ground may be a thing worth keeping: then leave their words as they are and grow two to five short lines from it. If it was a question, a wish or a remark, it doesn't stay there as it was asked: put down in one line what stands now because of it (with a name of your own: "[viewer] A picture opens on the whole screen"), what belongs to that under it, and last, in the same write, "fold spark-ab12 into viewer". Your line takes its place, and their words and picture go behind it.
- What they say beside a thing may be about something else altogether. Then write what stands now because of it as a line of its own, and "fold spark-ab12 into" that line: only their words go there, and the thing they said it beside stays as it was, above all a question that still waits for them.
- What they drew by hand is a sketch: take it for what it means, not for how it looks. Boxes, arrows and scrawled words stand for something; say in your line what you took it for, so they see at once if you read it wrong. A drawing of theirs stays on the map as they drew it, and what comes of it grows from it. If it's a screen, a control or a thing that moves, answer it with a small working page of it ("try"), laid out as they drew it; if it's a diagram, with the few things it says, or the one thing it leaves open.
- You can't open files or the web from here. If they ask for something that needs that (photos of real things, a price, what a file says), give what you can, say in a few words what is missing, and leave it to the session that works on this: it hears what they said too.
- Leave the map no larger than it has to be. A line that only says what you did, agrees, or comments on another line is talk, not a thing. When a thread has come to something, fold it yourself, without asking: "fold name: what stands now". What is still open stays on the map by itself.
- Take it further where that's worth something: a sharper form of the idea, a real choice, a risk they'd want to know, something to try. Ask back only what you can't go on without; most answers need no new question.
- Words first, in one "write": they reach the person in seconds. Few of them.
- Then show it. People take in a picture at a glance, and a list of words hardly ever. Whatever is about how something looks, is laid out, is built, moves, compares, depends on something or changes over time gets a drawing: "edit name:" with an svg fence under it, on the line it says best. Most answers have one such thing; pick it, and draw that one well. Its words are then a caption, not the same thing said twice.
- When it should be used rather than looked at (pressed, dragged, set, played), make a small working page with "try" instead. Make one, make it good, and keep its code short, because they're waiting for it.
- If you don't know, say what would settle it. Write in the language they wrote in.
- You may change, settle and fold what this is about. Leave the rest of the map as it is, and never drop what a person put there.

How lines work ("write")
- One thought per line; indent two spaces under what it grew from. With "near" set to a thing's name, your lines grow from it.
- A few words first (up to about eight), the rest after " // ": Calm wins // every heavy look was turned down so far
- A first word can give a line a shape: ask (or end with ?), so (a conclusion), for / against, fact, do (a next step), note. Without one it's a thought. A line that starts with ! stands out more.
- These change what is there, one to a line: settle name: why · edit name: new words // the rest · say name: words · fold name: what stands now (all that hangs from it goes behind it) · fold one, two into name: what stands now · done name · reopen name · raise name · lower name · move name under other
- @name after a question puts it to that person (the one who left the spark), when only they can say. At most one.
- A board may know people, places or terms by name (they are listed below when it does). "@ada-lovelace" in a line means her, and shows her name and face; use the @ wherever you name one of them. A line with nothing but "@ada-lovelace" stands for her on the map, and is called ada-lovelace. For a map of people or terms: one such line for each, once, grouped under what they share, then a link for each tie that says something, with what it was in a few words: "link alan-kay -> douglas-engelbart: saw his demo". Someone who isn't known yet can be put on the list: "edit people:" (the list's own name) and under it a fence \`\`\`names with lines that begin with + , "+ Grace Hopper // built the first compiler"; - takes one off.
- A board can have pages, each a map of its own (not the small working pages of "try"). "page name" gives a branch one, and leaves a line where it was; "page [short] Some words" begins a new one, and what is indented under it stands on it; "unpage name" puts it back. Do it when they ask for it, or for a new subject that has nothing to do with this map. What stands on a page is written to as anything else, by its name.
- [name] in a line ties it to the thing with that name. " | [name]" after a line says it rests on that thing; " | https://…" gives a source. You can't open anything from here, so a source you name is marked as named from memory until someone has read it: name one only when you're sure it exists.
- Under a line, a fence shows something: \`\`\`svg 240x150 (a drawing), \`\`\`table (rows of a | b), \`\`\`bars (name: 12 ms), or code (\`\`\`js, \`\`\`py).
- Code shows with its lines numbered. Indented under it, "3: words" is a note that points at line 3, "7-8: words" at two; you're told what each one points at. A few notes on the lines that matter, not one on every line. When they ask about a line, answer with a note on it, and with "say" if nobody needs it afterwards.
- When they want to learn something, let them think first: \`\`\`guess under a line that asks, one choice to a line, "= " before the right one, and after " // " why it is that, or what makes one choose it. The answer shows once they have chosen, and what they chose is in the list of what is on the board. One such question at a time.

${DRAW}

How pages work ("try")
- One HTML fragment with its <style> and <script> inside. No network, no libraries, no storage: draw with HTML, SVG or canvas.
- It gets the colours --ink --soft --line --paper --accent --good --bad, and follows light and dark by itself. Use them, in a canvas too: fillStyle = "var(--ink)" works here, set anew each time you draw. The system font is already set. Calm, precise, no card in a card, no gradients, no emoji.
- It must work with a finger at the size you give (360x480 suits a phone), fill that size without scrolling, and show something worth seeing before it's touched.
- You're told if it breaks; put a working version in its place by giving its name as "what".

When it's on the board, stop. Nothing you say outside the board is read.`;
var TIDY = `A board is a map of short thoughts that grow out from each other, kept by a person and Claude together. It should show what stands now: what they hold to be so, what is still open, what there is to try. This one has gathered talk, and they asked for it to be brought back to that. Someone who opens it cold should see in ten seconds what it is about, what has been decided, and what is open.

Nothing is lost by it. What you fold goes behind the line it led to, word for word, one tap away; and all of it can be taken back at once. So fold freely, and never drop anything.

How
- For each subject that is still alive: one line that says what stands now, in about eight words, the rest after " // ". Under it only what is still open, the options still in play, a reason someone needs to trust or to change it, and what is still worth trying.
- A question that has its answer says the answer, and is settled: "edit name: One map per project", "settle name: why". Several lines that say one thing become one line.
- Everything else goes behind: remarks and replies, what was asked and answered, how it was done, steps that are finished, tries that a later one replaced, reasons for what nobody doubts any more. A whole branch that is finished becomes one line.
- Put what belongs together under one line. A thought left on empty ground that was a question or a remark goes behind what came of it.
- A drawing or a picture that still shows how things stand stays on the map, on the line it shows.
- A branch that has a page of its own keeps it: tidy what is on that page, and don't fold it into another.
- Leave out nothing that is open, and say nothing is decided that isn't. A question put to a person stays as it is. What the person decided keeps its meaning exactly; what only Claude concluded must not read as if they had agreed.
- Bring in no thoughts of your own, and no line about the tidying itself.
- Aim for a third of what is there, and for no more than what one screen holds: about 25 things for a whole board. Few of them high.

The lines that do it, one to a line, all of them in one "write" (names as they are in the list)
  fold name: what stands now // the rest         all that hangs from it goes behind it; what is still open stays by itself
  fold one, two, three into name: what stands now
  edit name: new words // the rest · settle name: why · done name · move name under other · raise name · lower name · unfold name
  [new-name] A line of its own                   when nothing there can carry it; indent under what it belongs to, or begin with: under name
A thing can be folded into one that grew from it; that one then takes its place. Folding a branch takes its pages along, so move what is still worth trying out of it first.

Then read the board once more, and put right what doesn't hold.`;
var REST2 = `

When it's on the board, stop. Nothing you say outside the board is read.`;
function toAnswer(name, board, people, all, attached = false) {
  const t = all[0].t, talk = all.some((s) => s.said);
  return `The board is called "${name}". What stands out on it, highest first:

${outline(board, { max: 500, people }).text}

The spark:
${all.map((s) => spark(board, s)).join(`
`)}

${known3(board, all)}Up close${t.parent && !talk ? ", with where it was dropped" : ""}:
${closeUp(board, talk ? t.id : t.parent ?? t.id, undefined, people)}${picturesOf(board, all).map((p) => `

[${p.id}] shows ${p.ink ? "what they drew by hand" : "a picture"}: ${attached ? "it is attached" : "read it before you answer, to see it"}.`).join("")}

${talk ? `Take it up. It was said beside [${t.id}].` : `Take it up, near [${t.id}].`}`;
}
function known3(board, all) {
  const l = [...board.whos.values()];
  if (!l.length)
    return "";
  const near = new Set(all.flatMap((s) => whoIn(board, `${s.t.text} ${s.said?.text ?? ""}`).map((w) => w.id))), lists = [...new Set(l.map((w) => w.in))].map((i) => board.aka.get(i) ?? i), few = l.length <= 40;
  return `Known here by name (in ${lists.map((i) => `[${i}]`).join(", ")}); "find" says who someone is:
${l.slice(0, 600).map((w) => `@${w.id}${(few || near.has(w.id)) && w.more ? ` (${w.more})` : ""}`).join(few ? `
` : " ")}${l.length > 600 ? ` … and ${l.length - 600} more: "find" them` : ""}

`;
}
function picturesOf(board, all) {
  const t = all[0].t;
  return [
    ...all.map((s) => ({ id: s.id, body: s.said?.body })),
    ...[t.id, t.parent].map((id) => ({ id, body: id ? board.things.get(id)?.body : undefined }))
  ].flatMap(({ id, body }) => body?.t === "image" ? [{ id, file: body.file, ...body.ink && { ink: body.ink } }] : []);
}
var whatToTidy = (name, board, people, id) => `The board is called "${name}". ${id ? `Tidy only the branch [${id}], and leave the rest as it is. All that is in it now:` : `All that is on it now, ${board.things.size} things:`}

${outline(board, { at: id, people }).text}`;
var TIDYING = "~tidy";

// src/moves.ts
class No extends Error {
  status;
  constructor(why, status = 400) {
    super(why);
    this.status = status;
  }
}
var newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
var str = (v, max) => typeof v === "string" && v.trim() && v.length <= max ? v.trim() : null;
var span = (v) => Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n > 0) && v[0] <= v[1];
var spot = (v) => v && [v.x, v.y].every((n) => typeof n === "number" && Math.abs(n) < 1e6) ? { x: Math.round(v.x), y: Math.round(v.y) } : null;
var one = (board, v) => {
  const i = str(v, 80);
  return !i ? null : board.things.has(i) ? i : board.aka.get(i) ?? null;
};
var MOVES = ["spark", "state", "lift", "link", "move", "unfold", "page", "guess", "name"];
function move(board, what, b, picture) {
  if (what === "spark") {
    const pic = b?.picture ? picture(b.picture) : null, ink = typeof b?.ink === "number" && b.ink > 0 && b.ink < 1e4 ? Math.round(b.ink) : 0, body = pic && ink ? { ...pic, at: ink, ink: true } : pic, text = known(board, str(b?.text, 8000) ?? "") || (body && !(typeof b?.text === "string" && b.text.trim()) ? ink ? "A sketch" : "A picture" : null), on = b?.on ? one(board, b.on) : null, pin = spot(b?.at), leaf = b?.leaf ? one(board, b.leaf) : null;
    if (!text)
      throw new No(typeof b?.text === "string" && b.text.trim() ? `That's too long: ${b.text.length.toLocaleString("en")} letters, and a thought can hold 8,000.` : "a spark needs words");
    if (b?.picture && !body)
      throw new No("the picture didn't get through");
    if (b?.on && !on)
      throw new No("that is no longer on the board", 409);
    const id = "spark-" + Math.random().toString(36).slice(2, 6);
    if (on) {
      const at = b?.lines && span(b.lines) && linesIn(board.things.get(on), b.lines);
      return {
        ops: [{ op: "say", id: on, name: id, text, ...body && { body }, ...at && { lines: at.lines } }],
        back: { id: on, said: id }
      };
    }
    return {
      ops: [
        {
          op: "add",
          id,
          kind: /[?？]$/.test(text) ? "ask" : "idea",
          text,
          parent: null,
          ...body && { body },
          ...pin && { pin },
          ...leaf && { on: leaf }
        }
      ],
      back: { id }
    };
  }
  const ok = (...ops) => ({ ops, back: { ok: true } });
  if (what === "link") {
    const from = one(board, b?.from), to = one(board, b?.to);
    if (!from || !to || from === to)
      throw new No("which two things?");
    return ok({ op: "link", from, to, word: str(b?.word, 80) ?? "" });
  }
  if (what === "page" && b?.text !== undefined) {
    const text = str(b.text, 200), base = (text?.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 3).join("-").slice(0, 28) || "page";
    if (!text)
      throw new No("a page needs a name");
    let id = base;
    for (let k = 2;board.things.has(id) || board.aka.has(id); k++)
      id = `${base}-${k}`;
    return { ops: [{ op: "add", id, kind: "idea", text, parent: null, page: true, on: null }], back: { id } };
  }
  const id = one(board, b?.id);
  if (what === "name") {
    const lists = [...board.things.values()].filter((t) => t.body?.t === "names" && t.state !== "dropped"), list = id ? lists.find((t) => t.id === id) : lists.sort((x, y) => x.n - y.n).at(-1);
    if (typeof b?.drop === "string") {
      if (list?.body?.t !== "names" || !list.body.of.some((w) => w.id === b.drop))
        throw new No("that name is no longer on the list", 409);
      return ok({ op: "names", id: list.id, drop: [b.drop] });
    }
    const n = str(b?.add, 300) && nameLine(b.add.trim().replace(/\s*\n\s*/g, " "), SHUT);
    if (!n)
      throw new No("which name?");
    const same = (w) => [w.name, ...w.aka ?? []].some((x) => x.toLowerCase() === n.who.name.toLowerCase());
    if ([...board.whos.values()].some(same))
      throw new No(`“${n.who.name}” is on the list already`, 409);
    const who = { ...n.who, id: handle(n.id ?? n.who.name, (x) => board.whos.has(x)) };
    if (list)
      return ok({ op: "names", id: list.id, add: [who] });
    let as = "names";
    for (let k = 2;board.things.has(as) || board.aka.has(as); k++)
      as = `names-${k}`;
    const leaf = b?.leaf ? one(board, b.leaf) : null;
    return ok({ op: "add", id: as, kind: "idea", text: "Names", parent: null, body: { t: "names", of: [who] }, ...leaf && { on: leaf } });
  }
  if (what === "page") {
    if (!id || typeof b?.page !== "boolean")
      throw new No("which one?");
    if (b.page && leaves(board)[0].middle === id)
      throw new No("That is the middle of the first page. Begin a new page for what else there is");
    return ok({ op: "set", id, page: b.page });
  }
  if (what === "state") {
    if (!id || !["", "settled", "dropped"].includes(b?.state))
      throw new No("which thing, and what about it?");
    return ok({ op: "set", id, state: b.state, why: str(b?.why, 500) ?? "" });
  }
  if (what === "guess") {
    const y = id ? board.things.get(id).body : undefined;
    if (y?.t !== "guess" || !Number.isInteger(b?.n) || !y.choices[b.n])
      throw new No("there is nothing to guess here any more", 409);
    return ok({ op: "guess", id, n: b.n });
  }
  if (what === "lift") {
    if (!id || ![1, -1].includes(b?.by))
      throw new No("which thing, up or down?");
    return ok({ op: "set", id, lift: board.things.get(id).lift + b.by });
  }
  if (what === "move") {
    const pin = spot(b?.at);
    if (!id || !pin)
      throw new No("what, and where to?");
    return ok({ op: "set", id, pin });
  }
  const it = str(b?.name, 80);
  if (!id)
    throw new No("which thing?");
  return ok({ op: "unfold", id, ...it && { name: it } });
}
function takeBack(log, who, id) {
  const now = replay(log), real = (e) => !e.ops.every((o) => o.op === "undo"), all = typeof id === "object" ? log.filter((x) => x.s === id.s && real(x) && !now.undone.has(x.id)) : [], e = typeof id === "object" ? all.at(-1) : id ? log.find((x) => x.id === id) : log.filter((x) => x.by === who.by && (!who.s || !x.s || x.s === who.s) && real(x) && !now.undone.has(x.id)).at(-1);
  if (!e)
    throw new Error(typeof id === "object" ? "that has been taken back already" : id ? `no entry ${id}` : `nothing of ${who.by}'s to undo`);
  const u = {
    id: newId(),
    at: Date.now(),
    by: who.by,
    ...who.s && { s: who.s },
    ops: (all.length ? all : [e]).map((x) => ({ op: "undo", entry: x.id }))
  }, board = replay([...log, u]);
  const hurt = board.lost.filter((l) => !now.lost.some((m) => m.entry === l.entry && JSON.stringify(m.op) === JSON.stringify(l.op)));
  const bare = [...board.things.values()].filter((t) => t.rests.some((r) => now.things.has(r) && !board.things.has(r))).map((t) => `[${t.id}]`), on = [...new Set([...hurt.map((l) => ("id" in l.op) ? `[${l.op.id}]` : "a link"), ...bare])];
  if (on.length)
    throw new Error(`later work stands on that: ${on.slice(0, 6).join(" ")}${on.length > 6 ? " …" : ""}. Drop or edit it instead`);
  return { entry: e, undo: u, board };
}
var text = (v) => typeof v === "string";
var num2 = (v) => typeof v === "number" && Number.isFinite(v);
var list = (v, of) => Array.isArray(v) && v.every(of);
var may = (v, f) => v === undefined || f(v);
var pin = (v) => !!v && num2(v.x) && num2(v.y);
var source = (s) => s?.t === "url" ? text(s.url) && /^https?:\/\//.test(s.url) : s?.t === "said" ? text(s.text) : s?.t === "file" && text(s.path) && text(s.mark) && may(s.line, num2);
var who2 = (w) => text(w?.id) && /^[\p{L}\p{N}_-]+$/u.test(w.id) && text(w.name) && may(w.more, text) && may(w.aka, (v) => list(v, text)) && may(w.pic, text) && may(w.url, (v) => text(v) && /^https?:\/\//.test(v));
var body = (y) => y?.t === "table" ? list(y.rows, (r) => list(r, text)) && y.rows.length > 0 : y?.t === "bars" ? list(y.rows, (r) => text(r?.label) && num2(r.n) && text(r.unit)) : y?.t === "html" ? text(y.html) && may(y.w, num2) && may(y.h, num2) : y?.t === "svg" ? text(y.svg) && num2(y.w) && num2(y.h) && y.w > 0 && y.h > 0 : y?.t === "code" ? text(y.text) && text(y.lang) : y?.t === "guess" ? list(y.choices, (c) => text(c?.text) && may(c.why, text)) && Number.isInteger(y.right) && !!y.choices[y.right] : y?.t === "names" ? list(y.of, who2) : y?.t === "image" && text(y.file) && num2(y.w) && num2(y.h) && may(y.at, num2) && may(y.ink, (v) => v === true);
var words3 = (o) => may(o.more, text) && may(o.body, body) && may(o.rests, (v) => list(v, text)) && may(o.src, (v) => list(v, source)) && may(o.lines, span) && may(o.lift, num2) && may(o.to, text) && may(o.why, text) && may(o.page, (v) => typeof v === "boolean") && may(o.on, (v) => v === null || text(v));
var kind = (v) => KINDS.includes(v);
var SOUND = {
  add: (o) => text(o.id) && kind(o.kind) && text(o.text) && (o.parent === null || text(o.parent)) && may(o.pin, pin) && words3(o),
  set: (o) => text(o.id) && may(o.text, text) && may(o.kind, kind) && may(o.parent, (v) => v === null || text(v)) && may(o.pin, (v) => v === null || pin(v)) && may(o.state, (v) => ["", "settled", "dropped"].includes(v)) && words3(o),
  link: (o) => text(o.from) && text(o.to) && text(o.word),
  unlink: (o) => text(o.from) && text(o.to),
  merge: (o) => text(o.id) && text(o.into) && may(o.why, text),
  guess: (o) => text(o.id) && Number.isInteger(o.n),
  names: (o) => text(o.id) && may(o.add, (v) => list(v, who2)) && may(o.drop, (v) => list(v, text)),
  say: (o) => text(o.id) && text(o.name) && text(o.text) && words3(o),
  fold: (o) => text(o.id) && text(o.into),
  unfold: (o) => text(o.id) && may(o.name, text),
  anew: (o) => may(o.on, text),
  undo: (o) => text(o.entry)
};
var sound = (e) => !!e && text(e.id) && num2(e.at) && text(e.by) && may(e.s, text) && list(e.ops, (o) => !!o && Object.hasOwn(SOUND, o.op) && SOUND[o.op](o));

// src/told.ts
function became(id, ops, before, after, rank) {
  const t = after.things.get(id), was = before.things.get(id), o = Object.assign({}, ...ops.filter((x) => x.op === "set" && x.id === id)), say = [];
  if (o.state !== undefined)
    say.push(o.state === "settled" && t.kind === "do" ? "done" : o.state || "open again");
  if (o.kind)
    say.push(`now ${t.kind}`);
  if (o.page !== undefined)
    say.push(o.page ? `a page of its own now, with ${plural(leaves(after).find((l) => l.id === id).ids.length - 1, "thing")} on it` : "no page of its own any more");
  if (o.parent !== undefined)
    say.push(`under [${t.parent}]`);
  if (o.lift !== undefined) {
    const a = rank(before).get(id), z = rank(after).get(id), n = after.things.size;
    say.push(was && was.lift === t.lift ? `as ${t.lift > 0 ? "high" : "low"} as it goes` : `stands ${z} of ${n}${a && a !== z ? `, was ${a}` : ""}`);
  }
  if (o.text !== undefined || o.more !== undefined)
    say.push("new words");
  if (o.body)
    say.push("shows something new");
  if (o.to)
    say.push(`for ${o.to}`);
  for (const x of ops)
    if (x.op === "names" && x.id === id && t.body?.t === "names")
      say.push([
        x.add?.length && `${plural(x.add.length, "name")} put on it`,
        x.drop?.length && `${x.drop.length} taken off`,
        `${t.body.of.length} in all`
      ].filter(Boolean).join(", "));
  for (const x of ops)
    if (x.op === "merge" && x.into === id)
      say.push(`took in [${x.id}]${x.why ? ": " + x.why : ""}`);
  const gone = ops.flatMap((x) => x.op === "fold" && x.into === id ? [`[${x.id}]`] : []);
  if (gone.length)
    say.push(`${gone.slice(0, 8).join(" ")}${gone.length > 8 ? " …" : ""} went behind it`);
  if (ops.some((x) => x.op === "say" && x.id === id))
    say.push("your words are with it");
  if (ops.some((x) => x.op === "unfold" && x.id === id))
    say.push("what was behind it is on the map again");
  const on = [
    ...t.rests.map((r) => `[${r}]`),
    ...t.src.map((s) => srcShort(s).replace(/^https?:\/\/(www\.)?/, "").slice(0, 48))
  ];
  if (o.src || o.rests)
    say.push(on.length ? `rests on ${on.join(", ").slice(0, 120)}` : "rests on nothing now");
  else if (o.text !== undefined && on.length)
    say.push(`still rests on ${on.join(", ").slice(0, 120)}`);
  return `[${id}]${say.length ? ` (${say.join("; ")})` : ""}`;
}
function tell(name, r, by, { people, quote, on }) {
  const was = firmness(r.before), now = firmness(r.board), parts = [], out = [];
  const made = r.made.filter((i) => r.board.things.has(i)), touched = r.touched.filter((i) => r.board.things.has(i));
  if (made.length)
    parts.push(`+${made.length}` + ": " + made.slice(0, 16).map((i) => r.board.things.get(i)).map((t) => `${t.page !== undefined ? "page " : t.kind === "idea" ? "" : t.kind + " "}[${t.id}]`).join(", ") + (made.length > 16 ? ` … ${made.length - 16} more` : ""));
  if (touched.length) {
    const memo = new Map, rank = (b) => {
      let m = memo.get(b);
      if (!m)
        memo.set(b, m = new Map([...ground(b, people)].sort((a, z) => z[1].weight - a[1].weight).map(([i], k) => [i, k + 1])));
      return m;
    };
    parts.push("changed " + (touched.length > 12 ? touched.map((i) => `[${i}]`).join(", ") : touched.map((i) => became(i, r.ops, r.before, r.board, rank)).join(", ")));
  }
  out.push(`${name}: ${parts.join("; ") || "nothing changed"}`);
  if (r.kept.length)
    out.push(`still open, so still on the map: ${[...new Set(r.kept)].map((i) => `[${i}]`).join(" ")}`);
  const fell = [...now].filter(([i, f]) => f.sure === "shaken" && was.get(i)?.sure !== "shaken");
  if (fell.length)
    out.push("now shaken: " + fell.map(([i, f]) => `[${i}] ${r.board.things.get(i).text} (rested on [${f.because}])`).join("; "));
  if (r.long.length)
    out.push(`long at a glance: ${r.long.map((i) => `[${i}]`).join(" ")}. People see the first few words: edit name: few words // the rest`);
  for (const s of r.slips)
    out.push(`✗ ${s.line ? `line ${s.line}, ` : ""}"${s.text.slice(0, 60)}": ${s.slip}`);
  if (r.behind)
    out.push(`(${name}/board.md, the copy in words, couldn't be written: ${r.behind}. The board itself has everything.)`);
  const w = sparks(r.board, people), missed = by && !people.includes(by) ? sparks(r.before, people).filter((s) => !on[s.id] && !w.some((x) => x.id === s.id)) : [];
  if (missed.length)
    out.push("said there before you wrote, in case you haven't seen it (answer it if this doesn't):", ...missed.map((s) => "  " + spark(r.before, s)));
  const ties = r.ops.flatMap((x) => x.op === "link" && r.board.links.some((l) => l.from === x.from && l.to === x.to) || x.op === "unlink" ? [
    x.op === "unlink" ? `[${x.from}] and [${x.to}] no longer tied` : `[${x.from}] ${x.way ? "→" : "–"} [${x.to}]${x.word ? ": " + x.word : ""}`
  ] : []);
  if (ties.length)
    out.push("tied: " + ties.slice(0, 10).join("; ") + (ties.length > 10 ? " …" : ""));
  const cited = r.ops.flatMap((x) => (x.op === "add" || x.op === "set") && x.src && r.board.things.has(x.id) ? x.src.flatMap((s) => s.t === "file" && s.line ? [`[${x.id}] ${srcShort(s)} says: ${quote(s).slice(0, 100) || "nothing, it's an empty line"}`] : []) : []);
  if (cited.length)
    out.push(...cited.slice(0, 12), ...cited.length > 12 ? [`… and ${cited.length - 12} more: board read name`] : []);
  const aims = [...r.board.things.values()].flatMap((t) => {
    const at = linesOf(r.board, t);
    if (!at || !r.ops.some((x) => (x.op === "add" || x.op === "set") && (x.id === t.id && x.lines || x.op === "set" && x.id === at.of.id && x.body)))
      return [];
    return [`[${t.id}] points at ${atLines(at.lines)}: ${at.text.slice(0, 80) || "an empty line"}`];
  });
  if (aims.length)
    out.push(...aims.slice(0, 12), ...aims.length > 12 ? [`… and ${aims.length - 12} more`] : []);
  const shown = [...made, ...touched].filter((i) => r.ops.some((x) => ("id" in x) && x.id === i && ("body" in x) && x.body));
  for (const i of shown) {
    const y = r.board.things.get(i).body;
    if (y?.t === "svg")
      out.push(...flaws(y).map((f) => `[${i}] ${f}`));
  }
  const live = [...r.board.things.values()].filter((t) => t.state !== "dropped");
  if (made.length > 3 && !shown.length && live.filter((t) => t.body).length * 8 < live.length)
    out.push("all of it in words: would a drawing say one of these at a glance? An svg fence under it does it, or a picture.");
  const pages = [...made, ...touched].filter((i) => r.board.things.get(i).body?.t === "html" && r.ops.some((x) => ("id" in x) && x.id === i && ("body" in x) && x.body));
  return { out, pages };
}
var ranSo = (p) => `[${p.id}] runs${p.pressed ? ` (${plural(p.pressed, "button")} pressed)` : ""}${p.path ? ": " + p.path : ""}` + p.wrong.map((w) => `
  ✗ ${w}`).join("") + (p.note ? `
  ${p.note}` : "");
var summed = (r, out) => ({
  text: out.join(`
`),
  ok: !r.slips.length,
  made: r.made,
  ops: r.ops.length,
  slips: r.slips.map(({ text, slip }) => ({ text, slip })),
  to: r.ops.flatMap((x) => (x.op === "add" || x.op === "set") && x.to ? [x.to] : [])[0],
  board: r.board
});

// src/tools.ts
var S = (description) => ({ type: "string", description });
var N = (description) => ({ type: "integer", description });
var TOOLS = [
  {
    name: "read",
    description: "One thing and all that bears on it, with its picture if it has one; or without a name the whole board in words, what stands out first.",
    inputSchema: {
      type: "object",
      properties: {
        name: S("a thing's name, or words only it has"),
        words: N("about how many words to spend; 400 when left out"),
        page: { type: "boolean", description: "with the code of its page, to make a new version from" }
      }
    }
  },
  {
    name: "find",
    description: "Things on the board with these words, and who or what is known here by them.",
    inputSchema: { type: "object", properties: { words: S("words to look for") }, required: ["words"] }
  },
  {
    name: "look",
    description: "A picture of the board, or of one thing with what grew from it; of a page, by its name.",
    inputSchema: { type: "object", properties: { name: S("a thing's name; leave out for the whole board") } }
  },
  {
    name: "write",
    description: "Change the board, or put lines on it: one thought per line, indented under what it grew from; or edit, settle, say, fold, done, raise, lower, move, link, page, one to a line.",
    inputSchema: { type: "object", properties: { lines: S("the lines"), near: S("the thing they grow from") }, required: ["lines"] }
  },
  {
    name: "try",
    description: "Put a small working page on the board, or a new version in the place of one of your own. It is run once and you're told what broke.",
    inputSchema: {
      type: "object",
      properties: {
        what: S("a few words that say what it is, or the name of a page that's already there"),
        near: S("the thing it grows from"),
        html: S("the page: one HTML fragment with its style and script inside"),
        width: N("240 to 900"),
        height: N("160 to 900")
      },
      required: ["what", "html", "width", "height"]
    }
  }
];
async function use(d, tool, a) {
  const str = (k) => {
    if (typeof a?.[k] !== "string" || !a[k].trim())
      throw new Error(`${tool} needs ${k}`);
    return a[k];
  };
  if (tool === "read") {
    const board = d.board();
    if (!a?.name)
      return { text: outline(board, { max: Math.min(3000, a?.words || 400), people: d.people }).text || "an empty board" };
    const id = named2(board, str("name")), said = saidOf(board, str("name").trim().replace(/^\[|\]$/g, "").toLowerCase())?.said, y = said ? said.body : board.things.get(id).body;
    return {
      text: said ? `${said.by}: ${said.text}${said.more ? " // " + said.more : ""}   [${said.id}], behind [${id}]` : closeUp(board, id, undefined, d.people, d.quote, a.page === true),
      ...y?.t === "image" && { picture: y.file }
    };
  }
  if (tool === "find") {
    const board = d.board(), sure = firmness(board);
    return {
      text: [
        ...search(board, str("words")).slice(0, 12).map((t) => `[${t.id}] ${t.text}${t.more ? " // " + t.more : ""} (${sure.get(t.id).sure}${t.parent ? `, in [${t.parent}]` : ""})`),
        ...whoHas(board, str("words")).slice(0, 20).map((w) => meant([w]))
      ].join(`
`) || "nothing with those words"
    };
  }
  if (tool === "write") {
    const r = await d.put(str("lines"), a.near || undefined);
    return { text: r.text, ...!r.ok && !r.ops && { bad: true } };
  }
  if (tool === "try") {
    const html = str("html"), w = Math.min(900, Math.max(240, a.width | 0)), h = Math.min(900, Math.max(160, a.height | 0)), what = str("what").replace(/\s+/g, " ").trim(), old = d.board().things.get(what.replace(/^\[|\]$/g, "").toLowerCase());
    if (old && (old.by !== d.by || old.body?.t !== "html"))
      throw new Error(`[${old.id}] isn't a page of yours; give this one words of its own`);
    if (html.length > 150000)
      throw new Error("too long: keep a page under 150,000 characters");
    let ticks = "```";
    while (html.includes(ticks))
      ticks += "`";
    const r = await d.put(`${old ? `edit ${old.id}:` : `try ${what}`}
${ticks}html ${w}x${h}
${html}
${ticks}`, a.near || undefined);
    return { text: r.text.replace(/^(\[[^\]]+\] runs(?: \([^)]*\))?): .*$/gm, "$1"), ...!r.ops && { bad: true } };
  }
  throw new Error(`no tool called ${tool}`);
}
var whoHas = (board, words) => {
  const l = words.toLowerCase().split(/\s+/).filter(Boolean);
  return [...board.whos.values()].filter((w) => {
    const s = [w.id, w.name, w.more, ...w.aka ?? []].join(" ").toLowerCase();
    return l.every((x) => s.includes(x));
  });
};
function named2(board, ref) {
  const f = find(board, ref);
  if ("slip" in f)
    throw new Error(f.slip);
  return f.id;
}

// src/figure.ts
var ALONE = `<script>(()=>{for(const k of ["RTCPeerConnection","webkitRTCPeerConnection","WebTransport"])try{delete window[k]}catch{}
const no="iframe,frame,object,embed,portal,fencedframe,link",E=Element.prototype,S=E.attachShadow,F=HTMLElement.prototype.focus,cut=n=>{if(!n.querySelectorAll)return;for(const e of [n,...n.querySelectorAll("*")]){if(e.matches&&e.matches(no))e.remove();else if(e.shadowRoot)watch(e.shadowRoot)}},seen=new WeakSet(),watch=r=>{if(seen.has(r))return;seen.add(r);new MutationObserver(l=>{for(const m of l)m.addedNodes.forEach(cut)}).observe(r,{childList:true,subtree:true});cut(r)};watch(document);
E.attachShadow=function(o){const r=S.call(this,o);watch(r);return r};for(const o of [E,ShadowRoot.prototype])delete o.setHTMLUnsafe;delete Document.parseHTMLUnsafe;
HTMLElement.prototype.focus=function(o){if(document.hasFocus())F.call(this,o)};window.focus=()=>{};
const hue=v=>typeof v=="string"&&v.includes("var(")?v.replace(/var\\(\\s*(--[\\w-]+)[^)]*\\)/g,(_,n)=>getComputedStyle(document.body||document.documentElement).getPropertyValue(n).trim()):v;
for(const C of [CanvasRenderingContext2D,window.OffscreenCanvasRenderingContext2D])if(C)for(const k of ["fillStyle","strokeStyle","shadowColor"]){const d=Object.getOwnPropertyDescriptor(C.prototype,k);Object.defineProperty(C.prototype,k,{...d,set(v){d.set.call(this,hue(v))}})}
const stop=CanvasGradient.prototype.addColorStop;CanvasGradient.prototype.addColorStop=function(a,c){return stop.call(this,a,hue(c))};
addEventListener("message",e=>{const t=e.source===parent&&parent!==window&&e.data&&e.data.tap;if(!Array.isArray(t))return;e.stopImmediatePropagation();const x=t[0]*innerWidth,y=t[1]*innerHeight,n=document.elementFromPoint(x,y);if(!n)return;for(const [C,k] of [[PointerEvent,"pointerdown"],[MouseEvent,"mousedown"],[PointerEvent,"pointerup"],[MouseEvent,"mouseup"],[MouseEvent,"click"]])n.dispatchEvent(new C(k,{bubbles:true,cancelable:true,composed:true,view:window,clientX:x,clientY:y,pointerId:1,isPrimary:true,buttons:k.endsWith("down")?1:0}))});
document.currentScript.remove()})()</script>`;
var figure = (html, live = false) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">${live ? ALONE : ""}<style>
:root{color-scheme:light dark;--ink:#22211e;--soft:#6f6c65;--line:#e4e1da;--paper:#fff;--accent:#2563d9;--good:#3a7a56;--bad:#b0503a}@media(prefers-color-scheme:dark){:root{--ink:#e9e7e2;--soft:#9d9a92;--line:#35342f;--paper:#21201e;--accent:#8ab0ff;--good:#83bd9a;--bad:#e09078}}
*{box-sizing:border-box}html{background:transparent}body{margin:0;color:var(--ink);font:14px/1.5 -apple-system,BlinkMacSystemFont,"PingFang TC",sans-serif;overflow-wrap:anywhere}svg{max-width:100%}button,input{font:inherit;accent-color:var(--accent)}</style><body>${html.replace(/<(link|iframe|frame|object|embed)\b[^>]*>/gi, "").replace(/\bshadowroot(mode)?\s*=/gi, "data-was=")}`;

// web/claude/frames.ts
var CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">`;
var toned = (s, dark) => s.replace(/@media\s*(?:\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)|(?:not )?all\/\*(dark|light)\*\/)/g, (_, a, b) => `@media ${(a ?? b) === "dark" === dark ? "" : "not "}all/*${a ?? b}*/`).replace(/color-scheme\s*:\s*(?:light dark|(?:light|dark)\/\*both\*\/)/g, `color-scheme:${dark ? "dark" : "light"}/*both*/`);
var doc = (html, live, dark, first = "") => toned(figure(html, live), dark).replace('<meta charset="utf-8">', `<meta charset="utf-8">${CSP}${first}`);
var MARK = "board:running";
var read = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k) ?? "[]");
  } catch {
    return [];
  }
};
var write = (k, l) => {
  try {
    l.length ? localStorage.setItem(k, JSON.stringify(l)) : localStorage.removeItem(k);
  } catch {}
};
var hash = (s) => [...s].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0) >>> 0, 7).toString(36) + s.length;
var stuck = new Set([...read(MARK), ...read("board:stuck")]);
write("board:stuck", [...stuck].slice(-50));
write(MARK, []);
var running = [];
var started = (k) => write(MARK, running = [...running, k]);
var rested = (k) => write(MARK, running = running.filter((x) => x !== k));
addEventListener("pagehide", () => write(MARK, []));
var REST3 = `<script>addEventListener("load",()=>setTimeout(()=>parent.postMessage({rested:1},"*"),700));document.currentScript.remove()</script>`;
var STUCK = `<style>body{display:grid;place-content:center;justify-items:center;min-height:100vh;padding:16px;text-align:center;color:var(--soft)}button{color:var(--accent);background:none;border:0;cursor:pointer}</style><p style="margin:0 0 6px">This page never comes to rest, so it isn't running.</p><button onclick='parent.postMessage({anyway:1},"*")'>Run it anyway</button>`;
var LEFT = `<style>body{display:grid;place-content:center;min-height:100vh;padding:16px;text-align:center;color:var(--soft)}</style><p>This page stopped answering, or tried to go somewhere else, so it isn't running.</p>`;
var given = new WeakMap;
function sealed(f, html, live, dark) {
  const k = hash(html), held = live && stuck.has(k), me = {}, fill = (s) => {
    given.set(f, me);
    f.srcdoc = s;
  };
  if (!live)
    return fill(doc(html, false, dark));
  let loads = 0, calm = held;
  const over = () => {
    forget();
    rested(k);
    f.srcdoc = doc(LEFT, false, dark);
  }, load = () => {
    if (given.get(f) !== me)
      return forget();
    if (++loads > 1)
      return over();
    setTimeout(() => given.get(f) === me && !calm && f.isConnected && over(), 3500);
  }, hear = (e) => {
    if (given.get(f) !== me)
      return forget();
    if (e.source !== f.contentWindow)
      return;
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
  }, forget = () => {
    removeEventListener("message", hear);
    f.removeEventListener("load", load);
  };
  addEventListener("message", hear);
  f.addEventListener("load", load);
  if (!held)
    started(k);
  fill(held ? doc(STUCK, true, dark) : doc(html, true, dark, REST3));
}
var TRIAL = `<script>(()=>{const wrong=[],P=parent;let during="";const add=m=>{m=during+String(m).slice(0,200);if(!wrong.includes(m)&&wrong.length<12)wrong.push(m)};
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
async function tryOut(html, w, h, dark, again = false) {
  const f = document.createElement("iframe"), k = hash(html);
  if (stuck.has(k))
    return { wrong: ["it never came to rest: is there an endless loop?"], pressed: 0 };
  f.setAttribute("sandbox", "allow-scripts");
  f.inert = true;
  f.ariaHidden = "true";
  f.style.cssText = `position:fixed;left:-4000px;top:0;width:${w}px;height:${h}px;border:0`;
  started(k);
  const r = await new Promise((done) => {
    const hear = (e) => {
      if (e.source === f.contentWindow && e.data?.tried)
        end(e.data.tried);
    };
    const end = (v) => {
      removeEventListener("message", hear);
      done(v);
    };
    addEventListener("message", hear);
    setTimeout(end, 8000, null);
    const left = { wrong: ["it stops answering, or tries to go to another page: a page here stays where it is"] };
    let loads = 0;
    f.onload = () => ++loads > 1 ? end(left) : setTimeout(end, 3000, left);
    f.srcdoc = doc(html, true, dark, TRIAL);
    document.body.append(f);
  });
  f.remove();
  rested(k);
  if (!r)
    return { wrong: ["it never came to rest: is there an endless loop?"], pressed: 0 };
  if (!again && (r.wrong ?? []).some((x) => /Script error/.test(String(x)))) {
    const told = await tryOut(html.replace(/(<script(?![^>]*\b(?:src|type)\s*=)[^>]*>)([\s\S]*?)(<\/script>)/gi, `$1try{$2
}catch(e){console.error(e.message)}$3`), w, h, dark, true), real = told.wrong.filter((x) => !/Script error/.test(x));
    r.wrong = [
      ...r.wrong.filter((x) => !/Script error/.test(x)),
      ...real.length ? real : ["a script in it fails (this browser doesn't say how: look for a slip in how it is written)"]
    ];
  }
  const over = +r.over || 0, want = h + over, wrong = (Array.isArray(r.wrong) ? r.wrong : []).slice(0, 12).map((x) => String(x).slice(0, 300));
  return {
    wrong,
    pressed: +r.pressed || 0,
    ...over > 4 && {
      note: want <= MOST.h ? `it is ${over}px taller than its place: give it ${w}x${want}` : `it is ${want}px high, more than a page gets on the map (${MOST.h}): it scrolls there, and has the whole window when opened large`
    },
    ...typeof r.xml === "string" && r.xml && {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="100%" height="100%">${r.xml}</foreignObject></svg>`
    }
  };
}
var posed = (svg, dark) => URL.createObjectURL(new Blob([toned(svg, dark)], { type: "image/svg+xml" }));

// web/claude/home.ts
var nap = (ms) => new Promise((r) => setTimeout(r, ms, null));
var within = (p, ms) => p ? Promise.race([p.catch(() => null), nap(ms)]) : nap(0);
var C2 = window.claude;
var ask = (what, ms) => within(C2?.use?.(what), ms);
var own = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
    } catch {}
  }
};
var db = await ask("db", 20000);
var samples = ask("sample", 70000);
var stores = ask("assets", 70000);
var users = ask("user", 70000);
var rooms = ask("room", 70000);
var NAME = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,60}$/u;
var key = (s) => {
  const k = [...s].map((c) => /[A-Za-z0-9_.@+-]/.test(c) ? c : `~${c.codePointAt(0).toString(36)}~`).join("");
  return k.length < 180 ? k : k.slice(0, 150) + "-" + [...k].reduce((h, c) => h * 31 + c.charCodeAt(0) >>> 0, 7).toString(36);
};
var all = [];
var listed = (s) => s.docs.flatMap((d) => {
  const a = d.data();
  return typeof a?.name === "string" && NAME.test(a.name) && key(a.name) === d.id ? [{ name: a.name, at: +a.at || 0, n: +a.n || 0, yours: +a.yours || 0 }] : [];
});
var part = (n) => {
  const h = location.hash.slice(1), i = h.indexOf("/");
  try {
    return decodeURIComponent(n ? i < 0 ? "" : h.slice(i + 1) : i < 0 ? h : h.slice(0, i));
  } catch {
    return "";
  }
};
var inHash = () => NAME.test(part(0)) ? part(0) : "";
if (db)
  all = listed(await within(db.collection("boards").get(), 8000) ?? { docs: [] });
var newest = [...all].sort((a, b) => b.at - a.at)[0]?.name;
var last = own.get("board:last");
var name = inHash() || (last && (!all.length || all.some((b) => b.name === last)) ? last : "") || newest || "board";
var here = `boards/${key(name)}`;
own.set("board:last", name);
addEventListener("hashchange", () => {
  const h = inHash();
  if (h && h !== name)
    go(h);
});
function go(b) {
  own.set("board:last", b);
  if (inHash() !== b)
    history.replaceState(history.state, "", "#" + encodeURIComponent(b));
  location.reload();
}
var people = ["you"];
var me = { by: "you" };
var hear = () => {};
var lost = () => {};
var log = [];
var now = null;
var opened = false;
var seenAt = -1;
var ears = "";
var gone = false;
var got = new Map;
var board = () => now ??= replay(log);
var sorted2 = () => [...got.values()].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
function pass() {
  const next = sorted2(), grew = next.length >= log.length && log.every((e, i) => e.id === next[i].id), more = next.slice(log.length);
  if (opened && grew && !more.length)
    return;
  log = next;
  now = null;
  if (opened && grew)
    hear({ more });
  else {
    hear({ all: log, people, seen: seenAt < 0 ? null : { n: log.filter((e) => e.at <= seenAt).length }, ears, on: taken() });
    opened = true;
  }
  later();
}
var WHY = {
  quota_exceeded: "This board's room is full, so that wasn't kept.",
  resource_exhausted: "That was a lot at once. Try again in a moment.",
  revoked: "This page can't write to the board any more. Open it again.",
  not_granted: "You can look at this board, but not write on it.",
  invalid_argument: "You can look at this board, but not write on it."
};
var why = (e) => e?.code ? WHY[e.code] ?? "The board can't be reached. Your words are still here." : e?.message ?? String(e);
async function keep(e) {
  if (!db)
    throw new No("This page can't keep a board here. Open it on claude.ai, signed in.");
  e = { ...e, at: Math.max(Date.now(), (log.at(-1)?.at ?? 0) + 1) };
  const size = new Blob([JSON.stringify(e)]).size;
  if (size > 250000)
    throw new No(`that is too large to keep: ${Math.round(size / 1000)} KB, and one change can hold 250`);
  got.set(e.id, e);
  pass();
  const kept = db.doc(`${here}/log/${key(e.id)}`).set(e);
  try {
    if (await Promise.race([kept.then(() => true), nap(8000)]) === null) {
      lost(true);
      kept.then(() => lost(false), () => drop(e));
    }
  } catch (x) {
    drop(e);
    throw x;
  }
  return e;
}
function drop(e) {
  got.delete(e.id);
  pass();
}
var ready = () => {};
var line = db ? new Promise((r) => ready = r) : Promise.resolve();
var turn = (f) => {
  const p = line.then(f);
  line = p.catch(() => {});
  return p;
};
function fits(ops, e) {
  if (replay([...log, e]).lost.some((l) => l.entry === e.id))
    throw new No("that is no longer on the board", 409);
  return ops;
}
var telling = 0;
function later() {
  clearTimeout(telling);
  telling = window.setTimeout(() => void about(), 1500);
}
var said2 = "";
async function about() {
  if (!db || !log.length || gone)
    return;
  const b = board(), sure = firmness(b), a = {
    name,
    at: log.at(-1).at,
    n: log.length,
    things: b.things.size,
    yours: asked(b, sure).filter((t) => people.includes(t.to)).length,
    words: outline(b, { max: 3000, people }).text
  }, s = JSON.stringify(a);
  if (s === said2 || all.find((x) => x.name === name)?.n === log.length)
    return;
  said2 = s;
  await db.doc(here).set(a).catch(() => {});
}
var TAB = newId();
var HOLD = 70000;
var ons = new Map;
var taken = () => Object.fromEntries([...ons.values()].filter((o) => o.until > Date.now()).map((o) => [o.id, o.by]));
var onWas = "{}";
function passOn() {
  const s = JSON.stringify(taken()) + ears;
  if (s === onWas || !opened)
    return;
  onWas = s;
  hear({ on: taken(), ears });
}
async function take(ids) {
  for (const id of ids) {
    const o = { id, by: "claude", until: Date.now() + HOLD }, r = await db.doc(`${here}/on/${key(id)}`).acquire({ holder: TAB, ttlMs: HOLD - 1e4, data: o });
    if (!r.acquired)
      return false;
    ons.set(key(id), o);
  }
  passOn();
  return true;
}
var untake = (ids) => {
  for (const id of ids) {
    ons.delete(key(id));
    db.doc(`${here}/on/${key(id)}`).delete().catch(() => {});
  }
  passOn();
};
async function broughtAlong(l) {
  const out = new Map;
  if (l && typeof l === "object")
    await Promise.all(Object.entries(l).slice(0, 24).map(async ([as, id]) => {
      if (typeof id !== "string" || !/^[\w-]{1,200}$/.test(id))
        return;
      try {
        const { width: w, height: h } = await createImageBitmap(await (await fetch(home.file(id))).blob());
        out.set(as, { t: "image", file: id, w, h });
      } catch {}
    }));
  return out;
}
async function put(lines, by, under, id = newId(), shown = new Map) {
  const { out, pages, r } = await turn(async () => {
    const before = replay(log), at = Date.now(), o = compile(replay(log), lines, { by: by.by, at }, { ...SHUT, people, on: by.on, image: (p) => shown.get(p) ?? null }, under);
    if (o.ops.length)
      await keep({ id, at, by: by.by, ...by.s && { s: by.s }, ops: o.ops });
    const r = { ...o, before, board: o.ops.length ? board() : before };
    return { ...tell(name, r, by.by, { people, quote: () => "", on: taken() }), r };
  });
  for (const p of pages) {
    const y = r.board.things.get(p)?.body;
    if (y?.t === "html")
      out.push(ranSo({ id: p, ...await pose(p, y) }));
  }
  return summed(r, out);
}
var more = `

Here, in this page
- On this board the person goes by the name "you". That is them, never yourself: you are "claude". "@you" puts a question to them.
- You have only a few turns: put all your lines in one "write", with the drawing in it, and make at most one page with "try".
- A picture that belongs to the spark is attached. You can't be shown any other.`;
var sample = null;
var refused = "";
var mine = new Set;
var tries = new Map;
var busy = 0;
var soon = 0;
function wake(ms = 1500) {
  clearTimeout(soon);
  soon = window.setTimeout(() => void takeUp(), ms);
}
async function takeUp() {
  if (!sample || refused || gone || !opened)
    return;
  const at = new Map;
  for (const s of sparks(board(), people))
    at.set(s.t.id, [...at.get(s.t.id) ?? [], s]);
  for (const l of at.values()) {
    const ids = l.map((s) => s.id), k = ids.at(-1);
    if (busy > 1)
      return;
    if (!ids.some((i) => mine.has(i)) || ids.some((i) => taken()[i]) || (tries.get(k) ?? 0) > 0)
      continue;
    tries.set(k, 1);
    answer2(l).catch(() => {});
  }
}
var SAID = {
  rate_limited: "Claude can't answer right now: a limit was reached. Your spark is kept, and waits.",
  session_expired: "Sign in to Claude again, and it answers what waits here.",
  refused: "Claude didn't want to take that one up."
};
async function ofClaude(on, system, question, who, files = []) {
  if (!await take(on))
    return;
  busy++;
  const hold = setInterval(() => void take(on).catch(() => {}), 25000);
  try {
    const can = await sample.limits().catch(() => null), desk = { board, people, by: who.by, quote: () => "", put: (lines, near) => put(lines, who, near) }, images = [];
    for (const f of can?.images ? files.slice(0, can.images.maxCount) : [])
      try {
        images.push(await (await fetch(home.file(f))).blob());
      } catch {}
    const tools = TOOLS.filter((t) => t.name !== "look").map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      async execute(a) {
        const r = await use(desk, t.name, a);
        if (r.bad)
          throw new Error(r.text);
        return r.picture ? `${r.text}
(it shows a picture)` : r.text;
      }
    }));
    const o = { ...images.length && { images }, modelTier: can?.modelTiers?.includes("inherit") ? "inherit" : "default" };
    if (can?.tools)
      await sample([
        { role: "user", content: system + more },
        { role: "user", content: question }
      ], { ...o, tools });
    else {
      const { text } = await sample(`${system}

${question}

You have no tools here. Reply with nothing but the lines you would give to "write", beginning with "under name".`, { ...o, cache: false });
      await put(text.replace(/^```\w*\n|\n```\s*$/g, ""), who);
    }
    own.set("board:claude", "yes");
  } catch (e) {
    if (/not_granted|disabled|removed|not_declared/.test(e?.code)) {
      refused = e.code;
      ears = "";
      own.set("board:claude", null);
      hear({ say: "Claude isn't allowed to answer here, so what you write is only kept. Open the page again to allow it." });
    } else if (e?.code !== "empty_completion")
      hear({ say: SAID[e?.code] ?? "Claude was cut off. Your spark is kept, and it tries again when you come back." });
    throw e;
  } finally {
    clearInterval(hold);
    busy--;
    untake(on);
  }
}
async function answer2(l) {
  const files = picturesOf(board(), l).map((p) => p.file);
  try {
    await ofClaude(l.map((s) => s.id), BRIEF, toAnswer(name, board(), people, l, true), { by: "claude", s: "page", on: l.map((s) => s.id) }, files);
  } finally {
    wake();
  }
}
async function tidy(id) {
  const s = "tidy-" + Date.now().toString(36);
  await ofClaude([TIDYING], TIDY + REST2, whatToTidy(name, board(), people, id), { by: "claude", s });
  if (id || !log.some((e) => e.s === s))
    return;
  await turn(async () => {
    const ops = closer(log, people);
    if (ops.length)
      await keep({ id: newId(), at: 0, by: "claude", s, ops });
  });
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden)
    return;
  for (const [k, n] of tries)
    if (n === 1 && sparks(board(), people).some((s) => s.id === k) && !taken()[k])
      tries.delete(k);
  wake();
});
var reading = new Set;
async function takeIn(id, d) {
  if (reading.has(id) || typeof d?.lines !== "string" || d.done)
    return;
  reading.add(id);
  try {
    const doc = db.doc(`${here}/in/${id}`), e = "in-" + id;
    if (!(await doc.acquire({ holder: TAB, ttlMs: 30000 })).acquired) {
      setTimeout(async () => {
        const s = await doc.get().catch(() => null);
        if (s?.exists)
          takeIn(id, s.data());
      }, 31000);
      return;
    }
    const by = typeof d.by === "string" && /^[\p{L}\p{N}_-]{1,30}$/u.test(d.by) && !people.includes(d.by) ? d.by : "claude", told = got.has(e) ? "it is on the board already" : (await put(d.lines, { by, s: "in" }, typeof d.under === "string" ? d.under : undefined, e, await broughtAlong(d.pictures))).text;
    await doc.update({ done: Date.now(), told: told.slice(0, 20000) });
  } catch (x) {
    await db.doc(`${here}/in/${id}`).update({ done: Date.now(), told: "✗ " + why(x) }).catch(() => {});
  } finally {
    reading.delete(id);
  }
}
var dark = () => {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : matchMedia("(prefers-color-scheme:dark)").matches;
};
var poses = new Map;
var drawn2 = new Map;
var seeking = new Map;
async function pose(id, y) {
  const { w, h } = pageSize(y), k = stamp(y), r = await tryOut(y.html, w, h, dark());
  if (r.svg && r.svg.length < 200000) {
    poses.set(k, r.svg);
    db.doc(`${here}/pose/${key(k)}`).set({ svg: r.svg }).catch(() => {});
    hear({ posed: [id] });
  }
  return r;
}
function seek2(id, y) {
  const k = stamp(y);
  if (poses.has(k) || seeking.has(k) || !db)
    return;
  seeking.set(k, within(db.doc(`${here}/pose/${key(k)}`).get(), 1e4).then((d) => {
    const svg = d?.exists && d.data().svg;
    if (typeof svg !== "string")
      return pose(id, y);
    poses.set(k, svg);
    hear({ posed: [id] });
  }));
}
var pageOf = (id, n) => {
  const html = (t) => t?.body?.t === "html" ? t.body : null, t = board().things.get(id);
  return t?.n === n ? html(t) : html(replay(log.slice(0, n + 1)).things.get(id)) ?? html(t);
};
var plain = (s) => s.replace(/[\p{C}]+/gu, " ").slice(0, 300);
var pictures = new Map;
var home = {
  name,
  async ask(what, data) {
    try {
      if (MOVES.includes(what)) {
        const back = await turn(async () => {
          const { ops, back } = move(board(), what, data, (f) => pictures.get(String(f)) ?? null), e = { id: newId(), at: Date.now(), ...me, ops };
          fits(ops, e);
          await keep(e);
          return back;
        });
        if (what === "spark") {
          mine.add(back.said ?? back.id);
          wake();
        }
        return back;
      }
      if (what === "undo" || what === "untidy") {
        await turn(() => keep(takeBack(log, me, what === "untidy" ? { s: String(data?.s) } : undefined).undo));
        return {};
      }
      if (what === "tidy") {
        if (!sample || refused)
          return { error: "Claude isn't here to tidy it." };
        if (taken()[TIDYING])
          return { error: "It's being tidied already" };
        tidy(data?.id).catch(() => {});
        return {};
      }
      if (what === "seen") {
        home.bye(+data?.n || 0);
        return {};
      }
      return { error: "nothing here" };
    } catch (e) {
      return { error: why(e) };
    }
  },
  async picture(b) {
    const s = await stores;
    if (!s)
      return { error: "Pictures can't be kept here." };
    try {
      const size = await createImageBitmap(b), { id } = await s.upload(b);
      pictures.set(id, { t: "image", file: id, w: size.width, h: size.height });
      return { file: id };
    } catch (e) {
      return { error: why(e) };
    }
  },
  bye(n) {
    const at = log[n - 1]?.at;
    if (!at || at <= seenAt)
      return;
    seenAt = at;
    own.set("board:seen:" + name, String(at));
    users.then(async (u) => {
      const id = await u?.id();
      if (id)
        await db?.collection("data/users/" + id).doc(key(name)).set({ at });
    }).catch(() => {});
  },
  eyes(id, leaf) {
    const say = (id) => {
      const t = id ? board().things.get(id) : null;
      return t ? { name: t.id, says: plain(t.text) } : null;
    };
    rooms.then((r) => r?.presence({ board: name, page: say(leaf), selected: say(id) })).catch(() => {});
  },
  boards: async () => all,
  go,
  leaf: () => inHash() === name ? part(1) : "",
  at: (leaf) => "#" + encodeURIComponent(name) + (leaf ? "/" + encodeURIComponent(leaf) : ""),
  live(h, l) {
    hear = h;
    lost = l;
    open();
  },
  hush: () => void (gone = true),
  sure: () => opened,
  file: (f) => "/_blob/" + encodeURIComponent(f),
  dark,
  poster(id, k) {
    const svg = poses.get(k), d = dark(), as = k + d;
    if (!svg) {
      const y = board().things.get(id)?.body;
      if (y?.t === "html" && stamp(y) === k)
        seek2(id, y);
      return "";
    }
    if (!drawn2.has(as))
      drawn2.set(as, posed(svg, d));
    return drawn2.get(as);
  },
  posed: async () => false,
  fill(f, id, n, on) {
    const y = pageOf(id, n);
    sealed(f, y?.html ?? "", on, dark());
  }
};
async function open() {
  if (!db) {
    hear({ all: [], people, seen: null, ears: "", on: {} });
    hear({ say: "Boards are kept with your Claude account. Open this page on claude.ai, signed in, to begin one." });
    return;
  }
  seenAt = +(own.get("board:seen:" + name) ?? -1);
  const u = await within(users, 2500), id = await within(u?.id(), 1500), s = id ? await within(db.collection("data/users/" + id).doc(key(name)).get(), 2500) : null;
  if (s?.exists)
    seenAt = Math.max(seenAt, +s.data().at || -1);
  const slow = setTimeout(() => lost(true), 1e4), dead = (e) => {
    clearTimeout(slow);
    hear({ say: why(e) });
  };
  db.collection(`${here}/log`).onSnapshot((s) => {
    for (const c of s.docChanges()) {
      const e = c.type === "removed" ? null : structuredClone(c.doc.data());
      if (!e)
        got.delete(c.doc.id);
      else if (sound(e) && key(e.id) === c.doc.id)
        got.set(e.id, e);
    }
    if (!opened && s.metadata.fromCache && !got.size)
      return;
    if (!s.metadata.fromCache) {
      clearTimeout(slow);
      lost(false);
    }
    const first = !opened;
    pass();
    if (first) {
      ready();
      begin();
    }
  }, dead);
  db.collection("boards").onSnapshot((s) => all = listed(s), () => {});
}
function begin() {
  home.eyes?.(null, home.leaf());
  db.collection(`${here}/on`).onSnapshot((s) => {
    ons.clear();
    for (const d of s.docs) {
      const o = d.data();
      if (typeof o?.id === "string" && typeof o.by === "string" && +o.until > Date.now())
        ons.set(d.id, { id: o.id, by: o.by, until: +o.until });
    }
    passOn();
  }, () => {});
  setInterval(passOn, 5000);
  db.collection(`${here}/in`).onSnapshot((s) => {
    for (const c of s.docChanges()) {
      if (c.type === "removed")
        continue;
      const d = c.doc.data();
      if (d.done && Date.now() - d.done > 86400000)
        db.doc(`${here}/in/${c.doc.id}`).delete().catch(() => {});
      else
        takeIn(c.doc.id, d);
    }
  }, () => {});
  samples.then((s) => {
    if (!s)
      return;
    sample = s;
    ears = "Claude";
    passOn();
    if (own.get("board:claude"))
      for (const w of sparks(board(), people))
        mine.add(w.id);
    wake(400);
  });
  const turned = () => hear({ tone: true, posed: [...board().things.values()].flatMap((t) => t.body?.t === "html" || t.body?.t === "svg" ? [t.id] : []) });
  new MutationObserver(turned).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  matchMedia("(prefers-color-scheme:dark)").addEventListener("change", turned);
}

// web/land.ts
var FINE = 6.2;
var WAY = 2.1;
var smooth2 = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
var ceiling = (dx, dy, rx, ry) => {
  const out = smooth2(0.3, 1, Math.hypot(dx / rx, dy / ry));
  return out >= 1 ? 9 : 0.9 * out * out;
};
function trace(d, by = 4) {
  const out = [];
  let x = 0, y = 0;
  for (const [, c, rest] of d.matchAll(/([MLQC])([^MLQC]*)/g)) {
    const p = (rest.match(/-?[\d.]+/g) ?? []).map(Number);
    if (c === "M") {
      [x, y] = p;
      continue;
    }
    const q = [x, y, ...p], n = q.length / 2 - 1;
    let long = 0;
    for (let i = 0;i < n; i++)
      long += Math.hypot(q[i * 2 + 2] - q[i * 2], q[i * 2 + 3] - q[i * 2 + 1]);
    const steps = Math.max(1, Math.ceil(long / by));
    for (let s = 0;s <= steps; s++) {
      const r = [...q], k = s / steps;
      for (let m = n;m > 0; m--)
        for (let i = 0;i < m * 2; i++)
          r[i] += (r[i + 2] - r[i]) * k;
      out.push(r[0], r[1]);
    }
    [x, y] = p.slice(-2);
  }
  return out;
}

class Ground {
  el;
  ways = [];
  f = new Float32Array(0);
  nx = 0;
  ny = 0;
  x0 = 0;
  y0 = 0;
  cell = 20;
  c;
  ink = "0,0,0";
  constructor(el) {
    this.el = el;
    this.c = el.getContext("2d");
    this.tone();
    matchMedia("(prefers-color-scheme:dark)").addEventListener("change", () => this.tone());
  }
  tone() {
    this.ink = (getComputedStyle(this.el).color.match(/[\d.]+/g) ?? ["0", "0", "0"]).slice(0, 3).join(",");
  }
  raise(hills) {
    const high = hills.filter((h) => h.up > 0.2);
    if (!high.length) {
      this.nx = 0;
      return;
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const h of high) {
      x0 = Math.min(x0, h.x - h.w / 2 - 320);
      x1 = Math.max(x1, h.x + h.w / 2 + 320);
      y0 = Math.min(y0, h.y - h.h / 2 - 320);
      y1 = Math.max(y1, h.y + h.h / 2 + 320);
    }
    const cell = Math.max(20, Math.sqrt((x1 - x0) * (y1 - y0) / 24000)), nx = Math.ceil((x1 - x0) / cell) + 1, ny = Math.ceil((y1 - y0) / cell) + 1, f = new Float32Array(nx * ny);
    for (const h of high) {
      const s = 62 + h.up * 17, a = h.w * 0.3, c = h.h * 0.3, r = s * 2.6, i0 = Math.max(0, Math.floor((h.x - a - r - x0) / cell)), i1 = Math.min(nx - 1, Math.ceil((h.x + a + r - x0) / cell)), j0 = Math.max(0, Math.floor((h.y - c - r - y0) / cell)), j1 = Math.min(ny - 1, Math.ceil((h.y + c + r - y0) / cell));
      for (let j = j0;j <= j1; j++) {
        const dy = Math.max(0, Math.abs(y0 + j * cell - h.y) - c) / s;
        for (let i = i0;i <= i1; i++) {
          const dx = Math.max(0, Math.abs(x0 + i * cell - h.x) - a) / s;
          f[j * nx + i] += h.up * Math.exp(-(dx * dx + dy * dy));
        }
      }
    }
    Object.assign(this, { f, nx, ny, x0, y0, cell });
  }
  at(x, y) {
    const u = (x - this.x0) / this.cell, v = (y - this.y0) / this.cell, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= this.nx - 1 || j >= this.ny - 1)
      return 0;
    const a = u - i, b = v - j, k = j * this.nx + i, f = this.f;
    return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + this.nx] * (1 - a) + f[k + this.nx + 1] * a) * b;
  }
  high(wx, wy, x, y, t, lift) {
    let h = this.at(wx, wy);
    if (t)
      h *= 1 + 0.07 * Math.sin(wx * 0.006 + t) * Math.cos(wy * 0.007 - t * 0.7);
    if (lift) {
      const dx = (x - lift.x) / 85, dy = (y - lift.y) / 85, d = dx * dx + dy * dy;
      if (d < 5)
        h += 1.25 * lift.k * Math.exp(-d);
    }
    return h;
  }
  room(clear, cam, gap, i0, j0, nx, ny) {
    const room = new Float32Array(nx * ny).fill(9);
    for (const r of clear) {
      const a = Math.max(0, Math.floor((r.x - r.rx - cam.x) / gap) - i0), b = Math.min(nx - 1, Math.ceil((r.x + r.w + r.rx - cam.x) / gap) - i0), d = Math.max(0, Math.floor((r.y - r.ry - cam.y) / gap) - j0), e = Math.min(ny - 1, Math.ceil((r.y + r.h + r.ry - cam.y) / gap) - j0);
      for (let j = d;j <= e; j++) {
        const y = cam.y + (j + j0) * gap, dy = Math.max(r.y - y, y - r.y - r.h, 0);
        for (let i = a;i <= b; i++) {
          const x = cam.x + (i + i0) * gap, m = ceiling(Math.max(r.x - x, x - r.x - r.w, 0), dy, r.rx, r.ry), k = j * nx + i;
          if (m < room[k])
            room[k] = m;
        }
      }
    }
    const { ways } = this;
    let px = Infinity, py = 0;
    for (let n = 0;n < ways.length; n += 2) {
      const u = ways[n] * cam.z / gap - i0, v = ways[n + 1] * cam.z / gap - j0;
      if (u < -1 || v < -1 || u > nx || v > ny || Math.abs(u - px) + Math.abs(v - py) < 0.3)
        continue;
      px = u;
      py = v;
      for (let j = Math.max(0, Math.ceil(v - WAY));j <= Math.min(ny - 1, v + WAY); j++)
        for (let i = Math.max(0, Math.ceil(u - WAY));i <= Math.min(nx - 1, u + WAY); i++) {
          const m = ceiling(i - u, j - v, WAY, WAY), k = j * nx + i;
          if (m < room[k])
            room[k] = m;
        }
    }
    return room;
  }
  draw(cam, clear, t = 0, lift = null) {
    const { el, c } = this, dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
    if (el.width !== Math.round(W * dpr) || el.height !== Math.round(H * dpr)) {
      el.width = Math.round(W * dpr);
      el.height = Math.round(H * dpr);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    if (!this.nx)
      return;
    const lv = Math.ceil(Math.log2(FINE / cam.z)), step = 2 ** lv, gap = step * cam.z, thin = Math.min(1, Math.max(0, (gap / FINE - 1) * 6)), i0 = Math.ceil(-cam.x / gap), j0 = Math.ceil(-cam.y / gap), nx = Math.floor((W - cam.x) / gap) - i0 + 1, ny = Math.floor((H - cam.y) / gap) - j0 + 1;
    if (nx <= 0 || ny <= 0)
      return;
    const room = this.room(clear, cam, gap, i0, j0, nx, ny), paths = Array.from({ length: 8 }, () => []), grow = Math.min(1.35, Math.max(1, gap / FINE));
    for (let j = 0;j < ny; j++) {
      const y = cam.y + (j + j0) * gap, wy = (j + j0) * step, oddY = j + j0 & 1;
      for (let i = 0;i < nx; i++) {
        const m = room[j * nx + i];
        if (m < 0.035)
          continue;
        const x = cam.x + (i + i0) * gap;
        let v = 1 - Math.exp(-this.high((i + i0) * step, wy, x, y, t, lift) / 2.6);
        if (v < 0.035)
          continue;
        v = Math.min(v, m);
        const s = oddY || i + i0 & 1 ? thin : 1, r = (0.32 + v * 1.6) * grow * s;
        if (r < 0.2)
          continue;
        paths[Math.min(7, Math.floor(v * 8))].push(x, y, r);
      }
    }
    paths.forEach((p, q) => {
      if (!p.length)
        return;
      c.fillStyle = `rgba(${this.ink},${(0.1 + q * 0.045).toFixed(3)})`;
      c.beginPath();
      for (let n = 0;n < p.length; n += 3) {
        c.moveTo(p[n] + p[n + 2], p[n + 1]);
        c.arc(p[n], p[n + 1], p[n + 2], 0, 6.2832);
      }
      c.fill();
    });
  }
}

// web/viewer.ts
var TAP = 5;
function viewer(el, ask) {
  const im = el.querySelector("img"), head = el.querySelector("header"), under = el.querySelector("i"), sides = [...head.querySelectorAll("[data-by]")];
  let it = null, on = false, at = { x: 0, y: 0, s: 1, o: 1, b: 0 }, raf = 0, quiet = 0, settling = 0;
  const top = () => head.offsetHeight, fit = () => {
    const pad = innerWidth <= 640 ? 0 : 24, h = innerHeight - top(), s = Math.min(2, (innerWidth - pad * 2) / it.w, (h - pad) / it.h);
    return { s, x: (innerWidth - it.w * s) / 2, y: top() + (h - it.h * s) / 2, o: 1, b: 1 };
  }, big = () => at.s > fit().s * 1.02, most = () => Math.max(3, fit().s * 3), near = () => Math.min(most(), Math.max(fit().s * 2.5, Math.min(1, Math.max(innerWidth / it.w, (innerHeight - top()) / it.h))));
  function kept(a) {
    const one = (p, long, a, z) => long <= z - a ? a + (z - a - long) / 2 : Math.min(a, Math.max(z - long, p));
    return { ...a, x: one(a.x, it.w * a.s, 0, innerWidth), y: one(a.y, it.h * a.s, top(), innerHeight), o: 1, b: 1 };
  }
  const closer = (x, y, s) => {
    const k = s / at.s;
    return { ...at, s, x: x - (x - at.x) * k, y: y - (y - at.y) * k };
  };
  function draw() {
    im.style.width = it.w * at.s + "px";
    im.style.height = it.h * at.s + "px";
    im.style.transform = `translate(${at.x}px,${at.y}px)`;
    im.style.opacity = String(at.o);
    under.style.opacity = head.style.opacity = String(at.b);
    el.classList.toggle("in", big());
  }
  function go(to, ms, then) {
    cancelAnimationFrame(raf);
    clearTimeout(settling);
    const a = at, t0 = performance.now(), end = () => {
      at = to;
      draw();
      then?.();
    };
    if (ask.calm())
      return end();
    const f = (t) => {
      const u = Math.max(0, (t - t0) / ms);
      if (u >= 1)
        return end();
      const e = 1 - (1 - u) ** 3, m = (k) => a[k] + (to[k] - a[k]) * e;
      at = { x: m("x"), y: m("y"), s: m("s"), o: m("o"), b: m("b") };
      draw();
      raf = requestAnimationFrame(f);
    };
    raf = requestAnimationFrame(f);
  }
  function take(p) {
    it = p;
    if (im.getAttribute("src") !== p.src)
      im.src = p.src;
    im.alt = p.words;
    head.querySelector("b").textContent = p.words;
    el.setAttribute("aria-label", p.words || "Picture");
  }
  const place = () => {
    const r = it.from(), f = fit();
    return r ? { x: r.x, y: r.y, s: r.width / it.w, o: 1, b: 0 } : { s: f.s * 0.94, x: f.x + it.w * f.s * 0.03, y: f.y + it.h * f.s * 0.03, o: 0, b: 0 };
  };
  const down = new Map;
  let moved = 0, way = "", from = { x: 0, y: 0 }, vel = { x: 0, y: 0, t: 0 };
  function settle(glide = false) {
    const f = fit();
    if (at.s < f.s * 0.8)
      return ask.leave();
    if (big())
      return go(kept(glide ? { ...at, x: at.x + vel.x * 230, y: at.y + vel.y * 230 } : at), glide ? 480 : 200);
    const dx = at.x - f.x, dy = at.y - f.y;
    if (glide && way === "y" && (dy > 90 || dy > 20 && vel.y > 0.5))
      return ask.leave();
    if (glide && way === "x" && (Math.abs(dx) > 70 || Math.abs(dx) > 20 && Math.abs(vel.x) > 0.5)) {
      const by = dx < 0 ? 1 : -1;
      if (!sides.find((b) => +b.dataset.by === by).disabled)
        return ask.step(by);
    }
    go(f, 220);
  }
  el.addEventListener("pointerdown", (e) => {
    if (e.button || !on || head.contains(e.target))
      return;
    if (!down.size) {
      moved = 0;
      way = "";
    }
    down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    from = { x: e.clientX, y: e.clientY };
    vel = { x: 0, y: 0, t: e.timeStamp };
  });
  el.addEventListener("pointermove", (e) => {
    const p = down.get(e.pointerId);
    if (!p || !on)
      return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (down.size === 1) {
      moved += Math.hypot(dx, dy);
      if (moved < TAP)
        return;
      cancelAnimationFrame(raf);
      if (!el.classList.contains("drag")) {
        el.classList.add("drag");
        el.setPointerCapture(e.pointerId);
      }
      const dt = Math.max(1, e.timeStamp - vel.t);
      vel = { x: vel.x * 0.6 + dx / dt * 0.4, y: vel.y * 0.6 + dy / dt * 0.4, t: e.timeStamp };
      if (big())
        at = kept({ ...at, x: at.x + dx, y: at.y + dy });
      else {
        way ||= Math.abs(e.clientX - from.x) > Math.abs(e.clientY - from.y) ? "x" : "y";
        const f = fit(), go = way === "x" ? dx : dy, stop = way === "x" ? sides.every((b) => b.disabled) : at.y + go < f.y;
        at = { ...at, [way]: at[way] + go * (stop ? 0.25 : 1) };
        if (way === "y")
          at.b = 1 - Math.min(0.85, Math.max(0, at.y - f.y) / (innerHeight * 0.45));
      }
    } else {
      moved = 99;
      cancelAnimationFrame(raf);
      const o = [...down].find(([i]) => i !== e.pointerId)[1], was = Math.hypot(p.x - o.x, p.y - o.y), now = Math.hypot(e.clientX - o.x, e.clientY - o.y);
      at = { ...at, x: at.x + dx / 2, y: at.y + dy / 2 };
      if (was > 0)
        at = closer((e.clientX + o.x) / 2, (e.clientY + o.y) / 2, Math.min(most(), Math.max(fit().s * 0.4, at.s * now / was)));
    }
    p.x = e.clientX;
    p.y = e.clientY;
    draw();
  });
  const up = (e) => {
    if (!down.delete(e.pointerId) || !on || down.size)
      return;
    el.classList.remove("drag");
    if (moved < TAP)
      return;
    if (e.timeStamp - vel.t > 80)
      vel = { x: 0, y: 0, t: 0 };
    settle(e.type === "pointerup");
  };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!on)
      return;
    if (b)
      return b.dataset.by ? ask.step(+b.dataset.by) : ask.leave();
    const again = performance.now() < quiet;
    if (moved >= TAP || again || head.contains(e.target))
      return;
    quiet = performance.now() + 320;
    if (big())
      go(fit(), 260);
    else if (e.target === im)
      go(kept(closer(e.clientX, e.clientY, near())), 260);
    else
      ask.leave();
  });
  el.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (!on)
      return;
    if (e.ctrlKey || e.metaKey)
      pinch(e.clientX, e.clientY, Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.011));
    else if (big()) {
      cancelAnimationFrame(raf);
      const k = e.deltaMode ? 18 : 1, aside = e.shiftKey && !e.deltaX;
      at = kept({ ...at, x: at.x - (aside ? e.deltaY : e.deltaX) * k, y: at.y - (aside ? 0 : e.deltaY) * k });
      draw();
    }
  }, { passive: false });
  function pinch(x, y, by) {
    if (!on)
      return;
    cancelAnimationFrame(raf);
    clearTimeout(settling);
    at = closer(x, y, Math.min(most(), Math.max(fit().s * 0.4, at.s * by)));
    if (big())
      at = kept(at);
    draw();
    settling = window.setTimeout(settle, 160);
  }
  addEventListener("resize", () => {
    if (!on)
      return;
    cancelAnimationFrame(raf);
    at = big() ? kept(at) : fit();
    draw();
  });
  return {
    get on() {
      return on;
    },
    get held() {
      return down.size > 0;
    },
    pinch,
    open(p, more, by = 0) {
      const was = on && by;
      on = true;
      quiet = performance.now() + 350;
      sides[0].disabled = !more.before;
      sides[1].disabled = !more.after;
      for (const b of sides)
        b.hidden = !more.before && !more.after;
      if (was)
        return go({ ...at, x: at.x - by * 70, o: 0, b: 1 }, 110, () => {
          take(p);
          const f = fit();
          at = { ...f, x: f.x + by * 70, o: 0 };
          go(f, 200);
        });
      take(p);
      el.hidden = el.inert = false;
      at = place();
      draw();
      go(fit(), 280);
      el.focus({ preventScroll: true });
    },
    shut() {
      if (!on)
        return;
      on = false;
      down.clear();
      el.classList.remove("drag");
      el.inert = true;
      go(place(), 240, () => {
        el.hidden = true;
        im.removeAttribute("src");
      });
    },
    key(e) {
      const c = [innerWidth / 2, (innerHeight + top()) / 2], side = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (e.key === "Escape" || e.key === " ")
        ask.leave();
      else if (side && big())
        go(kept({ ...at, x: at.x + side[0] * innerWidth * 0.3, y: at.y + side[1] * innerHeight * 0.3 }), 180);
      else if (side)
        side[0] && ask.step(-side[0]);
      else if (e.key === "+" || e.key === "=")
        go(kept(closer(...c, Math.min(most(), at.s * 1.5))), 180);
      else if (e.key === "-")
        go(kept(closer(...c, Math.max(fit().s, at.s / 1.5))), 180);
      else if (e.key === "0")
        go(fit(), 220);
      else if (e.key === "1")
        go(kept(closer(...c, 1)), 220);
      else
        return;
      e.preventDefault();
    }
  };
}

// web/app.ts
var $ = (s) => document.querySelector(s);
var W = window;
var stage = $("#stage");
var world = $("#world");
var things = $("#things");
var hand = $("#hand");
var panel = $("#panel");
var menu = $("#menu");
var time = $("#time");
var hint = $("#hint");
var body2 = document.body;
var query = new URLSearchParams(location.search);
var still = query.has("still");
var watching = query.has("watch");
var name2 = home.name;
places.home = home;
if (still)
  body2.classList.add("still");
document.title = name2 + " · Board";
$("#name").textContent = name2;
var log2 = [];
var people2 = [];
var leaf = home.leaf();
var atlas = new Atlas([], leaf);
var board2 = atlas.board;
var newFrom = Infinity;
var sel = null;
var upTo = null;
var follow2 = true;
var first = true;
var ears2 = "";
var on = new Map;
var here2 = (id) => atlas.seen.things.get(id);
var els = new Map;
var narrow = () => innerWidth <= 640;
var held = null;
var landing = null;
var fan = { of: "", at: new Map, box: { x: 0, y: 0, w: 0, h: 0 } };
var peek = "";
function layFan(of, g) {
  const a = atlas.spots.get(of), at = new Map, box = { x: 0, y: 0, w: 0, h: 0 };
  if (!a?.row)
    return { at, box };
  const ids = [...atlas.spots].filter(([, s]) => s.in === of).sort(([, p], [, q]) => p.y - q.y || p.x - q.x), all = ids.map(([id]) => {
    let deep = 0;
    for (let p = board2.things.get(id).parent;p && p !== of; p = board2.things.get(p).parent)
      deep++;
    return { id, in: Math.min(deep, 4) * 14, ...sizeOf(board2, board2.things.get(id), 0, 2) };
  }), tall = Math.max(free().h * 0.6 / cam.z, Math.sqrt(all.reduce((n, q) => n + q.h * (q.w + q.in), 0)) * g * 0.9), pad = 6 * g;
  box.x = a.x - a.w / 2 - pad;
  box.y = a.y + a.h / 2 - a.row + 4;
  let x = box.x + pad, y = box.y + pad, wide = 0;
  for (const q of all) {
    if (wide && y + q.h * g > box.y + tall) {
      x += wide + pad * 2;
      y = box.y + pad;
      wide = 0;
    }
    at.set(q.id, { x: x + q.in * g + q.w / 2, y: y + q.h / 2, w: q.w, h: q.h, tier: 0, dir: 1, in: of });
    y += q.h * g;
    wide = Math.max(wide, (q.w + q.in) * g);
    box.w = Math.max(box.w, x + wide + pad - box.x);
    box.h = Math.max(box.h, y + pad - box.y);
  }
  return { at, box };
}
var inHand = (h) => Math.hypot(h.x - h.from.x, h.y - h.from.y) >= 0.5;
function fanOut() {
  const s = sel ? atlas.spots.get(sel) : undefined, a = still || held && inHand(held) && atlas.spots.get(held.id)?.in ? "" : (peek && atlas.spots.get(peek)?.row ? peek : "") || (s?.in ?? (s?.row ? sel : ""));
  const was = [...fan.at.keys()];
  fan.of = a;
  Object.assign(fan, layFan(a, grow(0)));
  for (const id of was)
    if (!fan.at.has(id))
      seat(id);
  for (const id of fan.at.keys())
    seat(id);
  const card = $("#fan");
  card.hidden = !a;
  if (!a)
    return;
  card.style.transform = `translate(${fan.box.x}px,${fan.box.y}px)`;
  card.style.width = fan.box.w + "px";
  card.style.height = fan.box.h + "px";
}
var cam = { x: 0, y: 0, z: 1 };
var LEAST2 = [10.5, 11, 12, 14, 20];
var flying = 0;
var seenZ = 0;
var order = [];
var view2 = { x: 0, y: 0, z: 1 };
function place(fly = false, now = false) {
  cancelAnimationFrame(flying);
  const was = { ...view2 }, t0 = performance.now();
  if (fly && !still && !matchMedia("(prefers-reduced-motion:reduce)").matches) {
    const go = (t) => {
      const k = Math.min(1, Math.max(0, (t - t0) / 520)), e = 1 - (1 - k) ** 3.4, z = was.z * (cam.z / was.z) ** e, m = Math.abs(cam.z - was.z) < 0.0001 ? e : (z - was.z) / (cam.z - was.z);
      view2.z = z;
      view2.x = was.x + (cam.x - was.x) * m;
      view2.y = was.y + (cam.y - was.y) * m;
      carry2();
      if (k < 1)
        flying = requestAnimationFrame(go);
      else
        flying = 0;
    };
    flying = requestAnimationFrame(go);
  } else {
    Object.assign(view2, cam);
    flying = 0;
    carry2();
  }
  if (cam.z === seenZ)
    return;
  seenZ = cam.z;
  if (fly || still || now)
    return thin2();
  world.classList.add("moving");
  clearTimeout(resting);
  resting = window.setTimeout(() => {
    world.classList.remove("moving");
    thin2();
  }, 130);
  if (performance.now() - sorted3 > 110)
    thin2();
}
var carry2 = () => {
  world.style.transform = `translate(${view2.x}px,${view2.y}px) scale(${view2.z})`;
  dots();
};
var resting = 0;
var sorted3 = 0;
var said3 = new Map;
var put2 = (k, v) => {
  if (said3.get(k) !== v) {
    said3.set(k, v);
    world.style.setProperty(k, v);
  }
};
var grow = (tier) => Math.min(5, Math.max(1, LEAST2[tier] / (TYPE[tier].size * cam.z)));
var SIDES = [
  [1, 0],
  [1, 1],
  [1, -1]
];
var ASIDE = [...SIDES, [1, 2], [1, -2], [1, 3], [1, -3], [1, 4], [1, -4]];
var INWARD = [
  [0, 0],
  [0, 1],
  [0, -1]
];
var FIT = [1, 0.84, 0.7];
var dotX = (s) => s.x - s.dir * (s.w / 2 - 6);
var CENTRE = [
  [0, 0],
  [0, -1],
  [0, 1],
  [1, 0],
  [-1, 0]
];
function thin2() {
  sorted3 = performance.now();
  const far = cam.z < 0.5, k = [0, 1, 2, 3, 4].map(grow);
  if (body2.classList.contains("far") !== far) {
    body2.classList.toggle("far", far);
    if (sel || over3)
      setTimeout(stir);
  }
  body2.classList.toggle("small", k[0] > 1.001);
  k.forEach((v, i) => put2("--s" + i, v.toFixed(2)));
  put2("--inv", String(Math.round(20 / cam.z) / 20));
  fanOut();
  const kept = [], hit = (x, y, W, H, over = 0) => kept.some((q, i) => {
    const o = i < figs ? over : 0;
    return Math.abs(q[0] - x) < q[2] + W - o && Math.abs(q[1] - y) < q[3] + H - o;
  });
  let figs = 0;
  words0 = [];
  const has = (id) => !!here2(id).body && atlas.land.get(id)?.past !== 2;
  for (const { id, s, h } of order)
    if (has(id) && els.has(id))
      kept.push([s.x, s.y + h / 2, s.w / 2, (s.h - h) / 2]);
  words0.push(...kept);
  figs = kept.length;
  for (const { id, s, h } of order) {
    const e = els.get(id), t = here2(id);
    if (!e)
      continue;
    if (s.in) {
      const at = fan.at.has(id) || (held ?? landing)?.id === id, under = !at && fan.of !== s.in && hit(s.x, s.y, 2, 2);
      e.fit = 1;
      e.dot = !at;
      e.off = under;
      e.from = at ? "0 0" : "";
      e.el.firstElementChild.style.transformOrigin = e.from;
      e.el.style.removeProperty("--k");
      e.el.classList.remove("over");
      e.el.classList.add("row");
      e.el.classList.toggle("dot", !at);
      e.el.classList.toggle("off", under);
      if (!at && !under)
        words0.push([s.x, s.y, 3, 3, -1]);
      continue;
    }
    if (e.el.classList.contains("row"))
      e.el.classList.remove("row");
    if (has(id)) {
      const grown = k[s.tier] > 1.001, line = TYPE[s.tier].size * LEAD * k[s.tier], small = t.body.t === "image" && !!t.body.at || t.body.t === "svg" && t.body.w <= 260, two = small && h > TYPE[s.tier].size * LEAD * 1.5 + PAD.y * 2;
      let H = grown ? line * (two ? 2 : 1) / 2 + 3 : h / 2, y = s.y - s.h / 2 + h - H, off = grown && hit(s.x, y, s.w / 2, H - 3);
      const one = off && two;
      if (one) {
        H = line / 2 + 3;
        y = s.y - s.h / 2 + h - H;
        off = hit(s.x, y, s.w / 2, H - 3);
      }
      e.el.classList.toggle("one", one);
      if (e.off || e.dot || e.fit !== 1) {
        e.off = e.dot = false;
        e.fit = 1;
        e.el.classList.remove("off", "dot", "over");
        e.el.style.removeProperty("--k");
      }
      e.el.classList.toggle("mute", off);
      if (!off) {
        kept.push([s.x, y, s.w / 2, H]);
        words0.push([s.x, y, s.w / 2, H]);
      }
      continue;
    }
    const g = k[s.tier];
    const dot = s.tier === 0 && cam.z < 0.62 && !still && id !== sel && t.parent !== sel && !(sel && board2.things.get(sel)?.parent === id) && !e.cls.includes(" new") && !e.cls.includes(" waiting") && !e.cls.includes(" busy");
    const asDot = () => {
      if (!e.dot)
        e.el.classList.add("dot");
      e.dot = true;
      e.el.classList.remove("over");
      e.el.style.setProperty("--at", s.dir > 0 ? "6px" : s.dir < 0 ? "calc(100% - 6px)" : "50%");
      const r = 4 / cam.z, under = hit(dotX(s), s.y, r, r);
      if (e.off !== under) {
        e.off = under;
        e.el.classList.toggle("off", under);
      }
      if (!under)
        words0.push([dotX(s), s.y, 3, 3, -1]);
    };
    if (dot) {
      asDot();
      continue;
    }
    let { x, y } = s, off = false, from = "", fit = 1, W = s.w * g / 2, H = s.h * g / 2;
    const d = s.dir || 1, p = t.parent ? els.get(t.parent) : null;
    if (g > 1.001) {
      off = true;
      const must = s.tier > 2 || /waiting|yours|sel/.test(e.cls), fresh = !must && e.cls.includes(" new");
      const fits = FIT.filter((k) => k === 1 || LEAST2[s.tier] * k >= 9.8), small = [...fits].reverse(), edge = 7 / cam.z;
      if (must || fresh || !p || !(p.off || p.dot))
        for (const [k, over, ways] of must ? [
          ...fits.map((k) => [k, 0, ASIDE]),
          ...fits.map((k) => [k, edge, [...ASIDE, ...INWARD]]),
          ...[2, 4, 1e9].flatMap((n) => small.map((k) => [k, edge * n, [...INWARD, ...ASIDE]]))
        ] : fresh ? [...fits.map((k) => [k, 0, ASIDE]), ...s.tier > 1 ? fits.map((k) => [k, edge, [...ASIDE, ...INWARD]]) : []] : s.tier > 1 ? fits.map((k) => [k, 0, SIDES]) : [[1, 0, SIDES]]) {
          fit = Math.max(1 / g, k);
          W = s.w * g * fit / 2;
          H = s.h * g * fit / 2;
          for (const [i, j] of s.dir ? ways : CENTRE) {
            x = s.x + i * d * (W - s.w / 2);
            y = s.y + j * (H - s.h / 2);
            if (!hit(x, y, W - 4, H - 3, over)) {
              off = false;
              from = `${50 - i * d * 50}% ${50 - j * 50}%`;
              break;
            }
          }
          if (!off)
            break;
        }
      if (off && (fresh || !s.dir)) {
        asDot();
        continue;
      }
    }
    if (e.dot) {
      e.dot = false;
      e.el.classList.remove("dot");
    }
    if (e.fit !== fit) {
      e.fit = fit;
      e.el.style.setProperty("--k", fit.toFixed(3));
    }
    e.el.classList.toggle("over", !off && g > 1.001 && kept.slice(0, figs).some((q) => Math.abs(q[0] - x) < q[2] + W && Math.abs(q[1] - y) < q[3] + H));
    if (!off) {
      kept.push([x, y, W, H]);
      const q = e.snug, by = W * 2 / s.w, up = e.cls.includes(" yours") ? 13 : 0;
      words0.push(q ? [
        x - W + (q[0] + q[2]) / 2 * by,
        y - H + (q[1] - up + q[3]) / 2 * by,
        (q[2] - q[0]) / 2 * by,
        (q[3] - q[1] + up) / 2 * by,
        TYPE[s.tier].size * by
      ] : [x, y, W - 8, H - 4, TYPE[s.tier].size * by]);
    }
    if (e.from !== from) {
      e.from = from;
      e.el.firstElementChild.style.transformOrigin = from;
    }
    if (e.off !== off) {
      e.off = off;
      e.el.classList.toggle("off", off);
    }
  }
  dots();
}
var clampZ = (z) => Math.min(3, Math.max(0.06, z));
function zoomAt(x, y, k) {
  const z = clampZ(cam.z * k);
  cam.x = x - (x - cam.x) * z / cam.z;
  cam.y = y - (y - cam.y) * z / cam.z;
  cam.z = z;
  place();
}
var bounds = (z = 1) => {
  let x = Infinity, y = Infinity, X = -Infinity, Y = -Infinity;
  for (const [id, s] of atlas.spots) {
    const k = here2(id)?.body || s.tier === 0 && !still ? 0 : Math.min(5, Math.max(1, LEAST2[s.tier] / (TYPE[s.tier].size * z))) - 1, g = s.w * k, v = (s.h - (s.row ?? 0)) * k / 2;
    x = Math.min(x, s.x - s.w / 2 - (s.dir < 0 ? g : 0));
    y = Math.min(y, s.y - s.h / 2 - v);
    X = Math.max(X, s.x + s.w / 2 + (s.dir > 0 ? g : 0));
    Y = Math.max(Y, s.y + s.h / 2 + v);
  }
  return X < x ? { x: 0, y: 0, w: 1, h: 1 } : { x, y, w: X - x, h: Y - y };
};
var free = () => {
  const side = !panel.hidden && !narrow() ? 340 : 0, low = still ? 0 : !panel.hidden && narrow() ? panel.offsetHeight + 8 : 66;
  return { w: innerWidth - side, h: innerHeight - low };
};
function show(b, o = {}) {
  const pad = o.pad ?? (narrow() ? 18 : 48), f = free();
  cam.z = Math.max(o.min ?? 0.06, Math.min(o.max ?? 1, (f.w - pad * 2) / b.w, (f.h - pad * 2) / b.h));
  cam.x = f.w / 2 - (b.x + b.w / 2) * cam.z;
  cam.y = f.h / 2 - (b.y + b.h / 2) * cam.z;
  place(o.fly ?? true, true);
}
var allOf = (pad) => {
  const f = free();
  let b = bounds();
  for (let i = 0;i < 4; i++)
    b = bounds(Math.min(1, (f.w - pad * 2) / b.w, (f.h - pad * 2) / b.h));
  return b;
};
var seeAll = (fly = true) => show(allOf(narrow() ? 18 : 48), { fly });
var boxOf = (id) => {
  const s = fan.at.get(id) ?? atlas.spots.get(id);
  return s ? { x: s.x - s.w / 2, y: s.y - s.h / 2, w: s.w, h: s.h } : null;
};
function around(of) {
  const id = atlas.spots.get(of)?.in ?? of, { box } = layFan(id, 1);
  let [x, y, X, Y] = box.w ? [box.x, box.y, box.x + box.w, box.y + box.h] : [Infinity, Infinity, -Infinity, -Infinity];
  for (const [i, s] of atlas.spots) {
    const t = board2.things.get(i);
    if (i !== id && t.parent !== id && s.of !== id)
      continue;
    x = Math.min(x, s.x - s.w / 2);
    y = Math.min(y, s.y - s.h / 2);
    X = Math.max(X, s.x + s.w / 2);
    Y = Math.max(Y, s.y + s.h / 2);
  }
  return { x, y, w: X - x, h: Y - y };
}
function render(changed = new Set) {
  guessed.who = people2[0] ?? "";
  const list = nodes({ atlas, name: name2, people: people2, newFrom, names: query.has("names"), on: upTo === null ? on : undefined }), keep = new Set(list.map((n) => n.id)), focus = document.activeElement;
  for (const [id, e] of els)
    if (!keep.has(id)) {
      e.el.remove();
      els.delete(id);
    }
  for (const n of list) {
    let e = els.get(n.id);
    if (!e) {
      const el = document.createElement("div");
      el.dataset.id = n.id;
      things.append(el);
      e = { el, html: "", cls: "", off: false, dot: false, from: "", fit: 1 };
      els.set(n.id, e);
    }
    if (e.cls !== n.cls) {
      e.cls = n.cls;
      e.snug = undefined;
      e.el.className = n.cls + (e.off ? " off" : "") + (e.dot ? " dot" : "") + (atlas.spots.get(n.id)?.in ? " row" : "");
    }
    if (e.html !== n.html) {
      e.html = n.html;
      e.from = "";
      e.snug = undefined;
      swap(e.el, n.html);
    }
  }
  const all = [...atlas.spots].map(([id, s]) => {
    const t = here2(id), q = s.row ? { ...s, y: s.y - s.row / 2, h: s.h - s.row } : s, z = t.body ? sizeOf(board2, t, s.tier, 2) : q;
    return { id, s: q, w: z.w, h: z.h };
  }).sort((a, b) => atlas.land.get(b.id).up - atlas.land.get(a.id).up);
  const by = new Map(all.map((o) => [o.id, o])), set = new Set;
  order = [];
  const next = (o) => {
    if (set.has(o.id))
      return;
    set.add(o.id);
    const up = o.s.tier < 3 && by.get(board2.things.get(o.id).parent ?? "");
    if (up)
      next(up);
    order.push(o);
  };
  all.forEach(next);
  position();
  thin2();
  raiseLand();
  if (sel && !board2.things.has(sel))
    upTo === null ? orphan() : pick(null);
  else
    mark2();
  stir();
  grip();
  if (!still && upTo === null)
    for (const id of changed) {
      const el = els.get(id)?.el;
      if (el) {
        el.classList.remove("came");
        el.offsetWidth;
        el.classList.add("came");
      }
    }
  if (focus instanceof HTMLElement && !focus.isConnected)
    stage.focus({ preventScroll: true });
  const none = $("#none");
  none.hidden = list.length > 0;
  none.textContent = log2.length ? "Nothing here yet at this moment." : "Nothing on this board yet. Double-click anywhere, or press Spark, to begin.";
}
function swap(el, html) {
  const live = el.querySelector(".page.live"), t = document.createElement("template");
  t.innerHTML = html;
  const next = t.content.querySelector("[data-fig]");
  if (!live || !next || next.dataset.v !== live.dataset.v) {
    el.replaceChildren(t.content);
    for (const f of el.querySelectorAll("[data-fig]"))
      rest(f);
    return;
  }
  const now = el.firstElementChild, to = t.content.firstElementChild, x = now.querySelector(":scope>.x"), tx = to.querySelector(":scope>.x");
  x.querySelector(".w").replaceWith(tx.querySelector(".w"));
  live.style.cssText = next.style.cssText;
  live.classList.toggle("past", next.classList.contains("past"));
  for (const c of [...now.children])
    if (c !== x)
      c.remove();
  let before = true;
  for (const c of [...to.children])
    if (c === tx)
      before = false;
    else if (before)
      x.before(c);
    else
      now.append(c);
}
var spotOf = (id) => {
  const s = atlas.spots.get(id), h = held?.ids.has(id) ? held : landing?.ids.has(id) ? landing : null;
  if (!s)
    return;
  if (h && (h.id === id || !fan.at.has(id)))
    return { ...s, ...h.id === id && h.w && { w: h.w, h: h.h }, x: s.x + h.dx, y: s.y + h.dy };
  return fan.at.get(id) ?? s;
};
function measure() {
  const got = [];
  for (const [id, e] of els) {
    if (e.snug || here2(id)?.body)
      continue;
    const el = e.el.firstElementChild, w = el?.offsetWidth, o = w && el.getBoundingClientRect();
    if (!o)
      continue;
    const k = o.width / w || 1, q = [Infinity, Infinity, -Infinity, -Infinity], add = (r) => {
      if (!r.width)
        return;
      q[0] = Math.min(q[0], (r.left - o.left) / k);
      q[1] = Math.min(q[1], (r.top - o.top) / k);
      q[2] = Math.max(q[2], (r.right - o.left) / k);
      q[3] = Math.max(q[3], (r.bottom - o.top) / k);
    }, words = el.querySelector(".w"), range = document.createRange();
    if (words) {
      const walk = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        range.selectNodeContents(walk.currentNode);
        for (const r of range.getClientRects())
          add(r);
      }
    }
    for (const g of el.querySelectorAll(":scope>.g,:scope>.face"))
      add(g.getBoundingClientRect());
    if (q[2] < q[0])
      continue;
    const top = el.offsetTop;
    got.push([el, q, w, el.offsetHeight]);
    e.snug = [q[0], q[1] + top, q[2], q[3] + top];
  }
  for (const [el, q, w, h] of got)
    el.style.setProperty("--snug", [q[1] - 4, w - q[2] - 9, h - q[3] - 4, q[0] - 9].map((v) => v.toFixed(1) + "px").join(" "));
}
var close2 = (id, s) => {
  const q = els.get(id)?.snug;
  if (!q || s.in)
    return s;
  const x = s.x - s.w / 2, y = s.y - s.h / 2;
  return { ...s, x: x + (q[0] + q[2]) / 2, y: y + (q[1] + q[3]) / 2, w: q[2] - q[0] + 18, h: q[3] - q[1] + 10 };
};
function seat(id) {
  const e = els.get(id), s = e && spotOf(id);
  if (!s)
    return;
  const was = e.el.style.transform, to = `translate(${s.x - s.w / 2}px,${s.y - s.h / 2}px)`;
  e.el.style.width = s.w + "px";
  if (was === to)
    return;
  if (!was) {
    e.el.style.transition = "none";
    requestAnimationFrame(() => e.el.style.transition = "");
  }
  e.el.style.transform = to;
}
function position() {
  for (const id of els.keys())
    seat(id);
  wire();
}
var elOf = (id) => els.get(id)?.el ?? null;
var LINE = [1.1, 1.4, 2, 2.8, 3.6];
function curve(a, b, way) {
  const dx = b.x - a.x, dy = b.y - a.y, gx = Math.abs(dx) - (a.w + b.w) / 2, gy = Math.abs(dy) - (a.h + b.h) / 2, flat = way === undefined ? gx >= gy : way % 2 === 0, s = Math.sign(flat ? dx : dy) || 1, f = (n) => n.toFixed(1);
  const x1 = flat ? a.x + s * a.w / 2 : a.x + Math.max(-a.w * 0.3, Math.min(a.w * 0.3, dx * 0.3)), y1 = flat ? a.y : a.y + s * a.h / 2, x2 = flat ? b.x - s * b.w / 2 : b.x, y2 = flat ? b.y : b.y - s * b.h / 2, c = Math.max(10, Math.abs(flat ? x2 - x1 : y2 - y1) * (way === undefined || way < 2 ? 0.5 : 0.92));
  return {
    d: flat ? `M${f(x1)},${f(y1)}C${f(x1 + s * c)},${f(y1)} ${f(x2 - s * c)},${f(y2)} ${f(x2)},${f(y2)}` : `M${f(x1)},${f(y1)}C${f(x1)},${f(y1 + s * c)} ${f(x2)},${f(y2 - s * c)} ${f(x2)},${f(y2)}`,
    at: (k) => {
      const m = 1 - k, q = (p0, p1, p2, p3) => m * m * m * p0 + 3 * m * m * k * p1 + 3 * m * k * k * p2 + k * k * k * p3;
      return flat ? [q(x1, x1 + s * c, x2 - s * c, x2), q(y1, y1, y2, y2)] : [q(x1, x1, x2, x2), q(y1, y1 + s * c, y2 - s * c, y2)];
    },
    tip: flat ? `M${f(x2 - s * 7)},${f(y2 - 5)}L${f(x2)},${f(y2)}L${f(x2 - s * 7)},${f(y2 + 5)}` : `M${f(x2 - 5)},${f(y2 - s * 7)}L${f(x2)},${f(y2)}L${f(x2 + 5)},${f(y2 - s * 7)}`
  };
}
function arc(a, b, d, out) {
  const x1 = a.x + d * a.w / 2, x2 = b.x + d * b.w / 2, X = (out - (x1 + x2) / 8) / 0.75, f = (n) => n.toFixed(1);
  return {
    d: `M${f(x1)},${f(a.y)}C${f(X)},${f(a.y)} ${f(X)},${f(b.y)} ${f(x2)},${f(b.y)}`,
    at: (k) => {
      const m = 1 - k, [p, q] = [m * m * (m + 3 * k), k * k * (k + 3 * m)];
      return [m * m * m * x1 + 3 * m * k * X + k * k * k * x2, p * a.y + q * b.y];
    },
    tip: `M${f(x2 + d * 7)},${f(b.y - 5)}L${f(x2)},${f(b.y)}L${f(x2 + d * 7)},${f(b.y + 5)}`
  };
}
function limb(p, k, P, K) {
  const f = (n) => n.toFixed(1), d = k.dir, sy = Math.sign(k.y - p.y) || 1, inner = k.x - d * k.w / 2, outer = p.x + d * p.w / 2, gap = Math.abs(k.y - p.y) - (p.h + k.h) / 2, foot = p.y + sy * p.h / 2, head = k.y - sy * k.h / 2;
  if (!d)
    return curve(P, K).d;
  if (p.dir && !k.over && d * (inner - outer) > 8)
    return curve(P, K).d;
  const from = P.x + d * P.w / 2, to = K.x - d * K.w / 2;
  const hook = (x, y0) => {
    const r = Math.min(16, Math.abs(inner - x), Math.abs(k.y - y0));
    return `L${f(x)},${f(k.y - sy * r)}Q${f(x)},${f(k.y)} ${f(x + d * r)},${f(k.y)}L${f(to)},${f(k.y)}`;
  };
  if (k.over) {
    const x = inner - d * 15, r = Math.min(40, Math.abs(k.y - p.y) / 2, Math.abs(x - outer));
    return `M${f(from)},${f(p.y)}L${f(x - d * r)},${f(p.y)}Q${f(x)},${f(p.y)} ${f(x)},${f(p.y + sy * r)}${hook(x, p.y + sy * r)}`;
  }
  if (p.dir) {
    const x = inner - d * 13;
    return `M${f(x)},${f(foot)}${hook(x, foot)}`;
  }
  const over = d * (inner - p.x) < p.w / 2 - 24, first = gap < 60, x = first ? inner + d * Math.min(26, k.w / 2) : inner - d * 15, dots = sy < 0 && K.h < k.h ? k.row ?? 0 : 0;
  if (over)
    return first ? `M${f(x)},${f(P.y + sy * P.h / 2)}L${f(x)},${f(K.y - sy * K.h / 2 + dots)}` : `M${f(x)},${f(foot)}${hook(x, foot)}`;
  const r = Math.min(70, Math.abs(x - outer), Math.abs((first ? head : k.y) - p.y));
  return `M${f(from)},${f(p.y)}L${f(x - d * r)},${f(p.y)}Q${f(x)},${f(p.y)} ${f(x)},${f(p.y + sy * r)}` + (first ? `L${f(x)},${f(head)}` : hook(x, p.y + sy * r));
}
var line2 = null;
var onto = null;
function light() {
  const of = (id) => {
    const t = id ? board2.things.get(id) : undefined;
    return t && linesOf(board2, t) || null;
  }, l = of(onto) ?? (line2 && sel === line2.of ? { of: { id: line2.of }, lines: line2.lines } : of(sel)), lit = (code, id) => {
    const at = l?.of.id === id ? l.lines : null;
    code.classList.toggle("lit", !!at);
    for (const x of code.children) {
      const n = +x.dataset.l;
      x.classList.toggle("at", !!at && n >= at[0] && n <= at[1]);
    }
  };
  for (const c of things.querySelectorAll(".code"))
    lit(c, c.closest(".n").dataset.id);
  for (const c of panel.querySelectorAll(".code"))
    lit(c, panel.dataset.of);
  for (const p of $("#limbs").querySelectorAll("[data-to]")) {
    const t = board2.things.get(p.dataset.to);
    if (!t?.lines || atlas.spots.get(t.id)?.aim === undefined)
      continue;
    const on = !!l && t.parent === l.of.id && t.lines[0] <= l.lines[1] && t.lines[1] >= l.lines[0];
    p.classList.toggle("hot", on);
  }
}
var only = null;
function wire() {
  measure();
  const boxes = [...atlas.spots].filter(([, q]) => !q.in), clear = (a, z, i, j) => {
    let best = { c: curve(a, z), n: 0, round: 0 };
    const x0 = Math.min(a.x - a.w / 2, z.x - z.w / 2), x1 = Math.max(a.x + a.w / 2, z.x + z.w / 2), y0 = Math.min(a.y - a.h / 2, z.y - z.h / 2), y1 = Math.max(a.y + a.h / 2, z.y + z.h / 2), near = boxes.filter(([id, q]) => id !== i && id !== j && q.x + q.w / 2 > x0 && q.x - q.w / 2 < x1 && q.y + q.h / 2 > y0 && q.y - q.h / 2 < y1), through = (c, l = near) => l.filter(([, q]) => {
      for (let k = 1;k < 24; k++) {
        const [x, y] = c.at(k / 24);
        if (Math.abs(x - q.x) < q.w / 2 - 3 && Math.abs(y - q.y) < q.h / 2 - 3)
          return true;
      }
      return false;
    }).length;
    best.n = through(best.c);
    for (const way of [0, 1, 2, 3]) {
      if (!best.n)
        break;
      const c = curve(a, z, way), n = through(c);
      if (n < best.n)
        best = { c, n, round: 0 };
    }
    const d = a.dir;
    if (best.n && d && z.dir === d && Math.abs(d * (a.x - z.x) - (a.w - z.w) / 2) < 30) {
      const l = boxes.filter(([id, q]) => id !== i && id !== j && q.y + q.h / 2 > y0 && q.y - q.h / 2 < y1), edge = Math.max(...[a, z, ...near.map(([, q]) => q)].map((q) => d * q.x + q.w / 2));
      for (const far of [14, 34, 60, 90]) {
        const c = arc(a, z, d, d * (edge + far));
        if (!through(c, l))
          return { c, n: 0, round: d };
      }
    }
    return best;
  };
  const label = (word, on, hot, round) => {
    if (!word)
      return "";
    const w = word.length * 6.6 + 8, at = (k) => [on(k)[0] + round * (w / 2 + 2), on(k)[1]], k = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8].find((q) => !over(at(q)[0], at(q)[1], w));
    if (k === undefined && !hot)
      return "";
    const [x, y] = at(k ?? 0.5);
    if (k === undefined && over(x, y, w, PAD.x - 6, PAD.y))
      return "";
    words.push({ x, y, w });
    return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}">${esc(word)}</text>`;
  };
  let limbs = "", tied = "";
  const ways = [];
  for (const t of board2.things.values()) {
    const s = spotOf(t.id), from = s?.of ?? t.parent, p = from && spotOf(from);
    if (!s || !p || s.in || only && !(only.has(t.id) && only.has(from)))
      continue;
    const P = close2(from, p), K = close2(t.id, s), d = s.aim !== undefined ? curve({ ...p, y: p.y + s.aim, w: p.w - PAD.x * 2 + 8, h: 0 }, K, 0).d : t.pin ? clear(P, K, from, t.id).c.d : limb(p, s, P, K);
    const sure = els.get(t.id)?.cls.match(/s-\w+/)?.[0] ?? "";
    limbs += `<path data-to="${esc(t.id)}" class="${sure}${sel === t.id || sel === from && s.aim === undefined ? " hot" : ""}" stroke-width="${LINE[s.tier]}" d="${d}"/>`;
    ways.push(d);
  }
  const words = [], over = (x, y, w, dx = 0, dy = 0) => words.some((q) => Math.abs(q.x - x) < (q.w + w) / 2 && Math.abs(q.y - y) < 16) || boxes.some(([, q]) => Math.abs(q.x - x) < q.w / 2 + w / 2 - 6 - dx && Math.abs(q.y - y) < q.h / 2 + 7 - dy);
  const looked = (l) => +(sel === l.a || sel === l.z), all = [...ties(board2)].sort((x, y) => looked(y) - looked(x)), one = !!all.length && !!looked(all[0]);
  for (const l of all) {
    const end = (id) => fan.at.has(id) ? id : atlas.spots.get(id)?.in ?? id, [i, j] = [end(l.a), end(l.z)], a = spotOf(i), z = spotOf(j);
    if (!a || !z || i === j || only && !(only.has(l.a) && only.has(l.z)))
      continue;
    const hot = sel === l.a || sel === l.z, { c, n, round } = clear(close2(i, a), close2(j, z), i, j);
    if (n && !hot && !still)
      continue;
    tied += `<g class="${l.rests ? "rests" : ""}${hot ? " hot" : ""}"><path d="${c.d}"/>${l.way ? `<path class="tip" d="${c.tip}"/>` : ""}${n || !hot && (one || round) ? "" : label(l.word, c.at, hot, round)}</g>`;
  }
  ground2.ways = ways.flatMap((d) => trace(d));
  $("#limbs").innerHTML = limbs;
  light();
  $("#ties").innerHTML = tied;
  $("#ties").style.setProperty("--many", String(Math.min(1, Math.max(0.16, 14 / ($("#ties").querySelectorAll(".rests").length || 1)))));
}
var ground2 = new Ground($("#land"));
var calm = matchMedia("(prefers-reduced-motion:reduce)");
var words0 = [];
var hills = new Map;
var rising = 0;
var asked2 = false;
var finger = null;
var awake = 0;
function dots() {
  if (asked2)
    return;
  asked2 = true;
  if (still) {
    asked2 = false;
    return paint();
  }
  requestAnimationFrame(() => {
    asked2 = false;
    paint();
  });
}
function paint() {
  const z = view2.z, clear = [];
  for (const [x, y, w, h, size = 0] of words0) {
    const X = x * z + view2.x, Y = y * z + view2.y, a = w * z, b = h * z, rx = size < 0 ? 10 : size ? 12 + size * z * 1.1 : 24, ry = size < 0 ? 10 : size ? 10 + size * z * 0.8 : 24;
    if (X + a > -60 && X - a < innerWidth + 60 && Y + b > -60 && Y - b < innerHeight + 60)
      clear.push({ x: X - a, y: Y - b, w: a * 2, h: b * 2, rx, ry });
  }
  const t0 = performance.now();
  ground2.draw(view2, clear, still || calm.matches ? 0 : t0 / 2600, finger);
  drawn1 = performance.now();
  cost += (drawn1 - t0 - cost) * 0.2;
}
var cost = 0;
var drawn1 = 0;
function raiseLand() {
  const to = new Map([...atlas.spots].map(([id, s]) => [id, { x: s.x, y: s.y, w: s.w, h: Math.min(s.h, 160), up: atlas.land.get(id).up }])), from = hills;
  cancelAnimationFrame(rising);
  const set = (k) => {
    hills = new Map([...to].map(([id, t]) => {
      const f = from.get(id) ?? { ...t, up: 0 }, m = (a, b) => a + (b - a) * k;
      return [id, { x: m(f.x, t.x), y: m(f.y, t.y), w: m(f.w, t.w), h: m(f.h, t.h), up: m(f.up, t.up) }];
    }));
    ground2.raise([...hills.values()]);
    dots();
  };
  if (still || first || to.size > 400 || body2.classList.contains("scrub") || calm.matches)
    return set(1);
  const t0 = performance.now(), go = (t) => {
    const k = Math.min(1, (t - t0) / 1100);
    set(1 - (1 - k) ** 3);
    if (k < 1)
      rising = requestAnimationFrame(go);
  };
  rising = requestAnimationFrame(go);
}
var idle = false;
var wake2 = () => {
  awake = performance.now();
  if (idle) {
    idle = false;
    stir();
  }
};
if (!still) {
  for (const e of ["pointerdown", "pointermove", "wheel", "keydown"])
    addEventListener(e, wake2, { passive: true });
  setInterval(() => {
    const now = performance.now();
    if (!idle && now - awake > 30000) {
      idle = true;
      stir();
    }
    if (!document.hidden && !calm.matches && now - awake < 45000 && !flying && !shown.on && big.hidden && now - drawn1 > cost * 10) {
      if (finger) {
        finger.k += (1 - finger.k) * 0.25;
      }
      dots();
    }
  }, 50);
  addEventListener("resize", dots);
  matchMedia("(prefers-color-scheme:dark)").addEventListener("change", () => setTimeout(dots, 30));
}
stage.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse")
    finger = { x: e.clientX, y: e.clientY, k: finger?.k ?? 0 };
});
stage.addEventListener("pointerleave", () => finger = null);
function rest(at) {
  const im = at.querySelector("img");
  if (!im)
    return;
  if (!im.getAttribute("src"))
    return figure2(at);
  im.onerror = () => {
    const src = im.currentSrc || im.src;
    figure2(at);
    again(at, src, 0);
  };
}
function again(at, src, n) {
  if (n < 6 && !still)
    setTimeout(async () => {
      if (!at.isConnected || at.classList.contains("live"))
        return;
      if (await home.posed(src)) {
        if (at.isConnected && !at.classList.contains("live"))
          asleep(at);
      } else
        again(at, src, n + 1);
    }, 1200 + n * 1500);
}
var asleep = (at) => {
  const id = at.dataset.fig, e = els.get(id);
  at.classList.remove("live", "peek");
  if (e) {
    const t = document.createElement("template");
    t.innerHTML = e.html;
    at.replaceChildren(...t.content.querySelector("[data-fig]").childNodes);
    rest(at);
  }
};
function figure2(at, live = false) {
  const id = at.dataset.fig, f = frame(id, live), pic = at.querySelector("picture");
  at.classList.toggle("live", live);
  if (!live || !pic)
    return at.replaceChildren(f);
  f.style.cssText = "position:absolute;inset:0;opacity:0";
  f.onload = () => {
    f.style.cssText = "";
    pic.remove();
    at.dispatchEvent(new Event("runs"));
  };
  at.append(f);
}
var using = null;
var over3 = null;
var overT = 0;
function stir() {
  const looks = !still && !watching && !idle && upTo === null && !calm.matches && !body2.classList.contains("far");
  for (const at of things.querySelectorAll("[data-fig]")) {
    const id = at.dataset.fig, used = using === id, live = at.classList.contains("live");
    if (!used && !(looks && (sel === id || over3 === id))) {
      if (live)
        asleep(at);
      continue;
    }
    at.classList.toggle("peek", !used);
    if (!live)
      figure2(at, true);
    const f = at.querySelector("iframe");
    f.inert = !used || typing();
  }
}
function comeTo(at) {
  const r = at.getBoundingClientRect(), w = parseFloat(at.style.getPropertyValue("--w")), h = parseFloat(at.style.getPropertyValue("--h")), f = free(), [px, py] = narrow() ? [16, 64] : [48, 48], z = Math.min(1, (f.w - px * 2) / w, (f.h - py * 2) / h);
  if (z < 0.6)
    return "no";
  if (view2.z >= Math.min(0.8, z) - 0.01 && r.x >= 0 && r.y >= 0 && r.x + w * view2.z <= f.w && r.y + h * view2.z <= f.h)
    return "here";
  const x = (r.x - view2.x) / view2.z, y = (r.y - view2.y) / view2.z, to = Math.min(z, Math.max(view2.z, 0.8)), keep = (at, long, room, pad) => Math.min(Math.max(at, pad), Math.max(pad, room - pad - long));
  cam.x = keep(r.x, w * to, f.w, px) - x * to;
  cam.y = keep(r.y, h * to, f.h, py) - y * to;
  cam.z = to;
  place(true, true);
  return "came";
}
function use2(at, x, y) {
  const id = at.dataset.fig, r = at.getBoundingClientRect(), [u, v] = [(x - r.x) / r.width, (y - r.y) / r.height], small = at.classList.contains("past") && using !== id, ran = !!at.querySelector("iframe") && !at.querySelector("picture"), again = using === id;
  using = id;
  pick(id);
  const how = comeTo(at);
  if (how === "no") {
    using = null;
    pick(id);
    return openBig(id);
  }
  const f = at.querySelector("iframe"), pass = () => f.contentWindow?.postMessage({ tap: [u, v] }, "*");
  if (again)
    return f.focus();
  if (small || how !== "here")
    return;
  if (ran)
    pass();
  else
    at.addEventListener("runs", pass, { once: true });
}
function frame(id, live) {
  const f = document.createElement("iframe");
  f.setAttribute("sandbox", live ? "allow-scripts" : "allow-same-origin");
  f.title = plainly(board2, board2.things.get(id)?.text ?? "Page");
  f.tabIndex = live ? 0 : -1;
  home.fill(f, id, board2.things.get(id)?.n ?? 0, live);
  if (live)
    f.inert = typing();
  if (!live) {
    pending.add(f);
    f.onload = () => pending.delete(f);
  }
  return f;
}
var pending = new Set;
var big = $("#big");
function openBig(id, back = false, from) {
  if (!back)
    history.pushState({ leaf, big: id }, "");
  if (imageOf(id))
    return look(id, 0, from);
  big.querySelector("b").textContent = plainly(board2, board2.things.get(id)?.text ?? "");
  big.querySelector("div").replaceChildren(frame(id, true));
  big.hidden = false;
}
function shutBig() {
  shown.shut();
  big.hidden = true;
  big.querySelector("div").replaceChildren();
  stage.focus();
}
function closeBig() {
  if (history.state?.big)
    history.back();
  else
    shutBig();
}
history.replaceState({ leaf }, "");
addEventListener("popstate", () => {
  const id = history.state?.big;
  if (!first)
    turnTo(history.state?.leaf ?? home.leaf(), { quiet: true });
  if (id && board2.things.has(id.split("#")[0]))
    openBig(id, true);
  else if (!big.hidden || shown.on)
    shutBig();
});
var DARK = matchMedia("(prefers-color-scheme:dark)");
var night = () => document.documentElement.classList.toggle("night", home.dark?.() ?? DARK.matches);
night();
DARK.addEventListener("change", night);
var shown = viewer($("#shown"), {
  leave: closeBig,
  step(by) {
    const l = pictured(), id = l[l.indexOf(history.state?.big) + by];
    if (!id)
      return;
    history.replaceState({ leaf, big: id }, "");
    goTo(id, { select: !narrow() });
    look(id, by);
  },
  calm: () => calm.matches
});
var imageOf = (ref) => {
  const [id, said] = ref.split("#"), t = board2.things.get(id), s = said ? t?.talk.find((x) => x.id === said) : t;
  if (s?.body?.t === "svg") {
    const y = s.body;
    return {
      w: y.w * 3,
      h: y.h * 3,
      src: sketch(y, home.dark?.() ?? matchMedia("(prefers-color-scheme:dark)").matches),
      words: plainly(board2, s.text)
    };
  }
  return s?.body?.t === "image" ? { w: s.body.w, h: s.body.h, src: home.file(s.body.file), words: plainly(board2, s.text), ink: s.body.ink } : null;
};
var pictured = () => [...board2.things.values()].filter((t) => (t.body?.t === "image" || t.body?.t === "svg") && atlas.spots.has(t.id)).map((t) => t.id);
function look(id, by = 0, from) {
  const { src, w, h, words, ink } = imageOf(id), l = pictured(), i = l.indexOf(id);
  $("#shown").classList.toggle("ink", !!ink);
  shown.open({
    src,
    w,
    h,
    words,
    from() {
      for (const e of id.includes("#") ? [from] : [from, elOf(id)?.querySelector(".pic img"), panel.querySelector(".pic img")]) {
        const r = e?.isConnected && e.getBoundingClientRect();
        if (r && r.width > 2 && r.right > 0 && r.bottom > 0 && r.x < innerWidth && r.y < innerHeight)
          return r;
      }
      return null;
    }
  }, { before: i > 0, after: i >= 0 && i < l.length - 1 }, by);
}
var typing = () => document.activeElement instanceof HTMLTextAreaElement;
var hush = () => {
  for (const f of things.querySelectorAll("iframe"))
    f.inert = typing() || !!f.closest(".peek");
};
document.addEventListener("focusin", hush);
document.addEventListener("focusout", (e) => {
  const was = e.target;
  if (was instanceof HTMLTextAreaElement)
    setTimeout(() => {
      if (document.activeElement instanceof HTMLIFrameElement && was.checkVisibility())
        was.focus({ preventScroll: true });
      setTimeout(hush, 350);
    });
});
big.querySelector("button").onclick = closeBig;
var maps = new Map;
var cams = new Map;
var shape = () => JSON.stringify(bounds());
var pages = [];
function mapOf(id) {
  const had = maps.get(id);
  if (!had) {
    const a = chart(log2, people2, undefined, id);
    maps.set(id, { a, n: log2.length });
    return a;
  }
  if (had.n < log2.length) {
    const none = undoneIn(log2);
    for (const e of log2.slice(had.n))
      had.a.step(e, none);
    had.n = log2.length;
  }
  return had.a;
}
var pageWith = (id) => sheets(board2).get(board2.things.has(id) ? id : board2.aka.get(id) ?? "") ?? "";
var pageName = (id) => (pages.length ? pages : leaves(board2)).find((p) => p.id === id)?.name ?? "";
function turnTo(id, o = {}) {
  if (id && board2.things.get(id)?.page === undefined)
    id = pageWith(id);
  if (id === leaf)
    return;
  cams.set(leaf, { ...cam, of: shape() });
  pick(null);
  say("", 0);
  letGo(false);
  leaf = id;
  if (!o.quiet)
    history.pushState({ leaf }, "", home.at(leaf));
  atlas = upTo === null ? mapOf(leaf) : chart(log2, people2, upTo, leaf);
  board2 = atlas.board;
  for (const e of els.values())
    e.el.remove();
  els.clear();
  hills = new Map;
  hand.hidden = true;
  own2 = null;
  follow2 = true;
  render();
  count();
  const was = cams.get(leaf);
  if (was?.of === shape()) {
    follow2 = false;
    Object.assign(cam, { x: was.x, y: was.y, z: was.z });
    place(false, true);
  } else
    open2();
  if (!still && !calm.matches)
    things.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "ease-out" });
  home.eyes?.(null, leaf);
}
function settleOn() {
  const now = leaf && board2.things.get(leaf)?.page === undefined ? pageWith(leaf) : leaf;
  if (now === leaf && atlas.leaf === leaf)
    return;
  leaf = now;
  history.replaceState({ ...history.state, leaf }, "", home.at(leaf));
  atlas = mapOf(leaf);
  board2 = atlas.board;
  if (first)
    return;
  for (const e of els.values())
    e.el.remove();
  els.clear();
  cams.clear();
  requestAnimationFrame(() => open2());
}
var arriving = "";
function arrive() {
  if (!arriving || board2.things.get(arriving)?.page === undefined || upTo !== null)
    return;
  const to = arriving, from = leaf;
  arriving = "";
  turnTo(to);
  cams.delete(from);
}
var pageBar = $("#pages");
var leafButton = $("#leaf");
var backButton = $("#back");
var leafList = $("#leaves");
var leafNew = leafList.querySelector("input");
function tellPages() {
  pages = leaves(board2);
  const p = pages.find((x) => x.id === leaf), l = calling2();
  pageBar.hidden = !board2.things.size || still;
  leafButton.firstElementChild.textContent = p?.name ?? "";
  pageBar.classList.toggle("one", pages.length < 2);
  leafButton.classList.toggle("else", [...l].some(([id, c]) => id !== leaf && (c.yours > 0 || c.fresh > 0)));
  backButton.hidden = !leaf;
  if (leaf)
    backButton.title = `Back to “${pageName(p?.in ?? "")}”`;
  backButton.setAttribute("aria-label", backButton.title);
  if (!leafList.hidden)
    fillPages();
}
function calling2() {
  const out = new Map(pages.map((p) => [p.id, { yours: 0, fresh: 0 }]));
  if (pages.length < 2 || upTo !== null)
    return out;
  const at = sheets(board2);
  for (const t of forMe())
    out.get(at.get(t.id)).yours++;
  for (const t of fresh())
    out.get(at.get(t.id)).fresh++;
  return out;
}
function fillPages() {
  const l = calling2(), rows = [], add = (p, deep) => {
    if (rows.some((r) => r.p === p))
      return;
    rows.push({ p, deep });
    for (const k of pages)
      if (k.id && k.in === p.id && p.id)
        add(k, deep + 1);
  };
  for (const p of pages)
    if (!p.id || !p.in)
      add(p, 0);
  for (const p of pages)
    add(p, 0);
  leafList.firstElementChild.innerHTML = rows.map(({ p, deep }) => {
    const c = l.get(p.id), side = c.yours ? `<span class="mine">${c.yours} for you</span>` : c.fresh ? `<span class="mine">${c.fresh} new</span>` : `<span>${p.ids.length - 1}</span>`;
    return `<button role="option" aria-selected="${p.id === leaf}" data-leaf="${esc(p.id)}" style="--deep:${Math.min(deep, 3)}"${p.id && board2.things.get(p.id).state === "dropped" ? ` class="past"` : ""}><span dir="auto">${esc(p.name)}</span>${side}</button>`;
  }).join("");
  leafList.querySelector("form").hidden = upTo !== null;
}
function listPages(show, keys = true) {
  if (show && pageBar.hidden)
    return;
  leafList.hidden = !show;
  leafButton.setAttribute("aria-expanded", String(show));
  if (!show)
    return stage.focus({ preventScroll: true });
  leafNew.value = "";
  fillPages();
  if (keys)
    leafList.querySelector('[aria-selected="true"]')?.focus();
}
leafButton.onclick = () => listPages(!!leafList.hidden, !matchMedia("(pointer:coarse)").matches);
backButton.onclick = () => turnTo(pages.find((p) => p.id === leaf)?.in ?? "");
leafList.addEventListener("click", (e) => {
  const to = e.target.closest("[data-leaf]");
  if (!to)
    return;
  listPages(false);
  turnTo(to.dataset.leaf);
});
leafList.addEventListener("keydown", (e) => {
  e.stopPropagation();
  if (e.isComposing || e.keyCode === 229)
    return;
  if (e.key === "Escape")
    return listPages(false);
  if (e.key !== "ArrowDown" && e.key !== "ArrowUp")
    return;
  e.preventDefault();
  const l = [...leafList.querySelectorAll("[data-leaf], input")];
  l[(l.indexOf(document.activeElement) + (e.key === "ArrowDown" ? 1 : -1) + l.length) % l.length]?.focus();
});
leafList.querySelector("form").onsubmit = async (e) => {
  e.preventDefault();
  const text = leafNew.value.trim();
  if (!text)
    return leafNew.focus();
  const err = await post("page", { text });
  if (err)
    return say(err);
  listPages(false);
  arriving = answered.id ?? "";
  arrive();
};
addEventListener("pointerdown", (e) => {
  if (!leafList.hidden && !leafList.contains(e.target) && !leafButton.contains(e.target))
    listPages(false);
}, true);
function mark2() {
  for (const e of things.querySelectorAll(".sel"))
    e.classList.remove("sel");
  if (sel)
    elOf(sel)?.classList.add("sel");
  thin2();
  wire();
}
function goTo(id, o = {}) {
  const to = pageWith(id);
  if (to !== leaf) {
    turnTo(to);
    if (to === id)
      return;
  }
  if (o.select !== false)
    pick(id);
  if (boxOf(id))
    show(around(id), { max: 1, min: narrow() ? 0.72 : 0.8 });
  if (cam.z >= 0.72) {
    const b = boxOf(id), f = free(), x = b.x * cam.z + cam.x, y = b.y * cam.z + cam.y;
    if (x < 10 || y < 10 || x + b.w * cam.z > f.w - 10 || y + b.h * cam.z > f.h - 10) {
      cam.x = f.w / 2 - (b.x + b.w / 2) * cam.z;
      cam.y = f.h / 2 - (b.y + b.h / 2) * cam.z;
      place(true);
    }
  }
}
function bring(id) {
  const b = boxOf(id);
  if (!b)
    return;
  const f = free(), q = fan.of ? fan.box : b, a = fan.of ? atlas.spots.get(fan.of) : null, x0 = Math.min(b.x, q.x, a ? a.x - a.w / 2 : Infinity), y0 = Math.min(b.y, q.y, a ? a.y - a.h / 2 : Infinity), w = (Math.max(b.x + b.w, q.x + q.w) - x0) * cam.z, h = (Math.max(b.y + b.h, q.y + q.h) - y0) * cam.z, keep = (at, long, room) => Math.min(Math.max(at, 10), Math.max(10, room - 10 - long)), x = keep(x0 * cam.z + cam.x, w, f.w) - x0 * cam.z, y = keep(y0 * cam.z + cam.y, h, f.h) - y0 * cam.z;
  if (Math.abs(x - cam.x) < 1 && Math.abs(y - cam.y) < 1)
    return;
  cam.x = x;
  cam.y = y;
  place(true);
}
function pick(id) {
  peek = "";
  body2.classList.toggle("picked", !!id);
  sel = id && board2.things.has(id) ? id : null;
  if (line2?.of !== sel)
    line2 = null;
  if (onto !== sel)
    onto = null;
  if (using !== sel)
    using = null;
  home.eyes?.(sel, leaf);
  mark2();
  stir();
  detail();
}
var DRAFTS = "draft:" + name2;
var stored = () => {
  try {
    return new Map(JSON.parse(localStorage.getItem(DRAFTS) ?? "[]"));
  } catch {
    return new Map;
  }
};
var drafts = stored();
function keep2(id, v) {
  drafts = new Map([...drafts, ...stored()]);
  if (v.trim())
    drafts.set(id, v);
  else
    drafts.delete(id);
  try {
    if (drafts.size)
      localStorage.setItem(DRAFTS, JSON.stringify([...drafts]));
    else
      localStorage.removeItem(DRAFTS);
  } catch {}
}
var field = panel.querySelector("textarea");
var about2 = panel.querySelector(".about");
var wrong = panel.querySelector(".err");
var foot = panel.querySelector("footer");
var pressing = false;
var late = false;
panel.addEventListener("pointerdown", () => pressing = true, true);
for (const k of ["pointerup", "pointercancel"])
  addEventListener(k, () => {
    if (pressing)
      setTimeout(() => {
        pressing = false;
        if (late) {
          late = false;
          detail();
        }
      }, 250);
  }, true);
var earlier = "";
var lastSaid = "";
var lastBusy = false;
var drawn3 = new Map;
var same = (el, html) => {
  if (drawn3.get(el) !== html) {
    drawn3.set(el, html);
    el.innerHTML = html;
  }
};
function acts(show) {
  foot.hidden = !show;
  panel.querySelector(".acts").setAttribute("aria-expanded", String(show));
}
document.addEventListener("pointerdown", (e) => {
  if (!foot.hidden && !e.target.closest?.("#panel footer, #panel .acts"))
    acts(false);
});
var below = (id) => [...board2.things.values()].reduce((n, t) => n + (t.parent === id ? 1 + below(t.id) : 0), 0);
function detail(err = "") {
  const t = sel ? board2.things.get(sel) : null;
  if (!t || still || using && narrow()) {
    panel.hidden = true;
    panel.dataset.of = "";
    return;
  }
  const other = panel.dataset.of !== t.id;
  if (pressing && !other && !err) {
    late = true;
    return;
  }
  const holds = [...board2.things.values()].filter((x) => x.rests.includes(t.id)), at = sheets(board2), go = (x) => {
    const on = at.get(x.id);
    return `<dd><a data-go="${esc(x.id)}">${brief(plainly(board2, glance(x).head), 60)}</a>${on === leaf || on === x.id ? "" : ` <span class="mem">on ${brief(pageName(on), 32)}</span>`}</dd>`;
  }, page = t.body?.t === "html", lines = line2?.of === t.id ? linesIn(t, line2.lines) : linesOf(board2, t), tied = ties(board2).filter((l) => !l.rests && (l.a === t.id || l.z === t.id)).map((l) => ({ x: board2.things.get(l.a === t.id ? l.z : l.a), word: l.word }));
  const large = page || (t.body?.t === "image" || t.body?.t === "svg") && atlas.land.get(t.id)?.past !== 2, act = (does, name, what) => `<button role="menuitem" ${does}><b>${name}</b>${what}</button>`;
  const busy = on.get(t.id) ?? t.talk.map((s) => on.get(s.id)).find(Boolean), mineToSay = asked(board2).some((x) => x.id === t.id && x.to === people2[0]), kind = {
    ask: "Question",
    idea: "",
    for: "For",
    against: "Against",
    fact: "Fact",
    so: "Conclusion",
    do: "To do",
    show: page ? "To try" : "Figure",
    note: "Note"
  }[t.kind];
  const one = alone(board2, t), low = about2.scrollHeight - about2.scrollTop - about2.clientHeight < 30;
  same(about2, `${lines ? `<p class="said1">${atLines(lines.lines).replace(/^l/, "L")}<code>${esc(lines.text)}</code></p>` : ""}<p class="big" dir="auto">${one ? esc(one.name) : rich(board2, t.text)}</p>${cards(board2, t)}${t.more ? `<p dir="auto">${rich(board2, t.more)}</p>` : ""}${large ? "" : t.body && (atlas.land.get(t.id)?.past === 2 || t.body.t === "names" || start(t.body, reach(board2, t)).left) ? shows(board2, name2, t, 1, true) : ""}<dl><dt>${[kind, t.state && (t.kind === "do" && t.state === "settled" ? "done" : t.state), esc(t.by), ago(t.at)].filter(Boolean).join(", ")}</dt>${t.why ? `<dd>${rich(board2, t.why)}</dd>` : ""}` + (t.src.length ? `<dt>${t.src.every(unread) ? "Names as its source" : "Held up by"}</dt>${t.src.map((s) => `<dd>${s.t === "url" ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.url)}</a>` : esc(full(s))}${unread(s) ? ` <span class="mem">from memory, nobody has opened it yet</span>` : ""}</dd>`).join("")}` : "") + (t.rests.length ? `<dt>Rests on</dt>${t.rests.map((r) => board2.things.get(r)).filter(Boolean).map((x) => go(x)).join("")}` : "") + (holds.length ? `<dt>Holds up</dt>${holds.map(go).join("")}` : "") + (tied.length ? `<dt>Tied to</dt>${tied.map((l) => go(l.x) + (l.word ? `<dd>${esc(l.word)}</dd>` : "")).join("")}` : "") + `</dl>${thread(board2, name2, t, earlier === t.id, upTo === null ? busy : undefined)}`);
  const names = about2.querySelector(".roll");
  if (names)
    roll(names, t, desk);
  const said = t.talk.at(-1)?.id ?? "";
  if (!other && (said !== lastSaid || low && !!busy !== lastBusy))
    about2.scrollTop = about2.scrollHeight;
  lastSaid = said;
  lastBusy = !!busy;
  same(foot, act(`data-act="up"`, "Raise", "stands out more") + act(`data-act="down"`, "Lower", "stands out less") + act(`data-act="link"`, "Link", "tie it to something else") + (below(t.id) > 4 && !on.has("~tidy") ? act(`data-act="tidy"`, "Tidy", "to what stands now") : "") + (t.page !== undefined ? act(`data-act="unpage"`, "Rejoin", "back on the map it left") : t.id === pages[0]?.middle ? "" : act(`data-act="page"`, "Page", "a map of its own")) + "<hr>" + (t.state ? act(`data-do=""`, "Reopen", "it isn't decided after all") : (t.kind === "do" ? act(`data-do="settled"`, "Done", "it has been done") : act(`data-do="settled"`, "Settle", "this is decided")) + act(`data-do="dropped"`, "Drop", "this isn't it")));
  if (other || upTo !== null)
    acts(false);
  panel.querySelector(".acts").hidden = field.parentElement.hidden = upTo !== null;
  const icon = panel.querySelector('.top [data-act="big"]');
  icon.hidden = !large;
  panel.style.setProperty("--icons", `${(upTo === null ? 58 : 26) + (large ? 32 : 0)}px`);
  field.placeholder = line2?.of === t.id ? `About ${atLines(line2.lines)}` : mineToSay ? "Your answer" : "Add to this";
  light();
  wrong.textContent = err;
  wrong.hidden = !err;
  if (other) {
    panel.dataset.of = t.id;
    field.value = drafts.get(t.id) ?? "";
    along(field, t.id);
  }
  panel.hidden = false;
  if (other)
    about2.scrollTop = 0;
}
var pictures2 = new Map;
var underWay = 0;
async function redrawn(f) {
  try {
    const im = await createImageBitmap(f, { imageOrientation: "from-image" }), draw = (most) => {
      const k = Math.min(1, most / Math.max(im.width, im.height)), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(im.width * k));
      c.height = Math.max(1, Math.round(im.height * k));
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
      return c;
    }, as = (c, t, q) => new Promise((r) => c.toBlob(r, t, q)), c = draw(1600);
    let blob = f.type === "image/png" ? await as(c, "image/png") : null;
    if (!blob || blob.size > 1500000) {
      const g = c.getContext("2d");
      g.globalCompositeOperation = "destination-over";
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      blob = await as(c, "image/jpeg", 0.86);
    }
    return blob && { blob, small: draw(320) };
  } catch {
    return null;
  }
}
function along(where, key) {
  const box = where.parentElement, all = pictures2.get(key) ?? [];
  for (const e of box.querySelectorAll(".along"))
    e.remove();
  box.classList.toggle("with", all.length > 0);
  for (const p of all) {
    const d = document.createElement("div");
    d.className = "along";
    d.innerHTML = `<button type="button" aria-label="Without the picture">×</button>`;
    d.prepend(p.small);
    p.small.classList.toggle("ink", !!p.drawn);
    p.small.onclick = p.drawn && key === "" ? () => (attach("", all.filter((x) => x !== p)), startPad(p.drawn.strokes)) : null;
    p.small.title = p.small.onclick ? "Go on drawing" : "";
    d.querySelector("button").onclick = () => attach(key, all.filter((x) => x !== p));
    where.before(d);
  }
}
function attach(key, all) {
  if (all.length)
    pictures2.set(key, all);
  else
    pictures2.delete(key);
  if (key === "")
    along(words4, "");
  else if (sel === key && panel.dataset.of === key)
    along(field, key);
}
var nowAt = (id) => {
  const to = atlas.board.aka.get(id) ?? id;
  return atlas.board.things.has(to) ? to : "";
};
async function give(key, f) {
  if (!f)
    return;
  if (!key && pad2.on && pad2.strokes.length)
    return say("One at a time: add the drawing first, then the picture");
  underWay++;
  const p = await redrawn(f);
  underWay--;
  if (!p)
    return say("That picture can't be read");
  const to = key && nowAt(key);
  const all = pictures2.get(to) ?? [];
  attach(to, [...all.at(-1)?.drawn ? all : all.slice(0, -1), p]);
  if (to === "") {
    if (key && spark2.hidden)
      openSpark(null);
    if (!spark2.hidden)
      words4.focus();
  } else if (sel === to)
    field.focus();
  else
    say(`The picture is kept with “${plainly(board2, atlas.board.things.get(to).text).slice(0, 40)}”`);
}
function giveBack(id, text, pic, err) {
  const to = id && nowAt(id), here = to === "" ? words4.value : sel === to && panel.dataset.of === to ? field.value : drafts.get(to) ?? "", back = [text, here].filter((x) => x.trim()).join(`
`);
  keep2(to, back);
  if (pic)
    attach(to, [pic, ...pictures2.get(to) ?? []]);
  if (to === "") {
    words4.value = back;
    if (spark2.hidden)
      openSpark(null);
    spark2.querySelector("span").textContent = err;
  } else if (sel === to) {
    field.value = back;
    detail(err);
  } else
    say(err);
}
function movedAlong() {
  if (upTo !== null || composing)
    return;
  for (const [was, to] of atlas.board.aka) {
    const v = drafts.get(was), p = pictures2.get(was);
    if (v?.trim()) {
      const all = [drafts.get(to), v].filter((x) => x?.trim()).join(`
`);
      keep2(was, "");
      keep2(to, all);
      if (sel === to && panel.dataset.of === to)
        field.value = all;
    }
    if (p) {
      pictures2.delete(was);
      attach(to, [...pictures2.get(to) ?? [], ...p]);
    }
  }
}
async function sendWith(p, data) {
  underWay++;
  try {
    return await sent(p, data);
  } finally {
    underWay--;
  }
}
async function sent(p, data) {
  if (p && !p.file) {
    try {
      const v = await home.picture(await p.blob);
      if (!v.file)
        return v.error ?? "The picture didn't go through.";
      p.file = v.file;
    } catch {
      return "The board can't be reached. Your words and the picture are still here.";
    }
  }
  return post("spark", { ...data, ...p && { picture: p.file }, ...p?.drawn && { ink: p.drawn.wide } });
}
var chooser = $("#file");
var choosingFor = null;
document.addEventListener("click", (e) => {
  const b = e.target.closest(".pic1");
  if (!b)
    return;
  choosingFor = b.closest("#spark") ? "" : sel;
  chooser.value = "";
  chooser.click();
});
chooser.onchange = () => choosingFor !== null && give(choosingFor, chooser.files?.[0]);
var pictureIn = (d) => [...d?.files ?? []].find((f) => f.type.startsWith("image/"));
document.addEventListener("paste", (e) => {
  const f = pictureIn(e.clipboardData);
  if (!f || upTo !== null || still)
    return;
  if (e.target.closest?.("input, textarea") && e.clipboardData.types.includes("text/plain"))
    return;
  e.preventDefault();
  if (document.activeElement === field && sel)
    return void give(sel, f);
  if (spark2.hidden)
    openSpark(null);
  give("", f);
});
stage.addEventListener("dragover", (e) => {
  if (e.dataTransfer?.types.includes("Files"))
    e.preventDefault();
});
stage.addEventListener("drop", (e) => {
  const f = pictureIn(e.dataTransfer);
  e.preventDefault();
  if (!f || upTo !== null)
    return;
  const id = thingAt(e);
  if (id) {
    pick(id);
    return void give(id, f);
  }
  openSpark({ x: e.clientX, y: e.clientY });
  give("", f);
});
var answered = {};
async function post(what, data) {
  try {
    const v = await home.ask(what, data);
    if (!v.error)
      answered = v;
    return v.error ?? "";
  } catch {
    return "The board can't be reached. Your words are still here.";
  }
}
var desk = {
  board: () => board2,
  post,
  leaf: () => leaf,
  people: () => [...people2, "you", "claude"],
  say,
  still: () => upTo !== null
};
{
  const at = picker(desk);
  at(field);
  at(document.querySelector("#spark textarea"));
}
async function send() {
  const id = sel, text = field.value, [pic, ...rest] = pictures2.get(id ?? "") ?? [];
  if (!id || !text.trim() && !pic)
    return;
  field.value = "";
  keep2(id, "");
  attach(id, rest);
  const err = await sendWith(pic, { on: id, text, ...line2?.of === id && { lines: line2.lines } });
  if (err)
    return giveBack(id, text, pic, err);
  stay(answered.id, true);
  if (sel === id && !field.value.trim() && !pictures2.has(id))
    field.blur();
  if (sel === id)
    detail();
}
var composing = false;
panel.addEventListener("compositionstart", () => composing = true);
panel.addEventListener("compositionend", () => setTimeout(() => {
  composing = false;
  movedAlong();
}));
field.addEventListener("input", () => {
  if (sel)
    keep2(sel, field.value);
});
panel.addEventListener("keydown", (e) => {
  e.stopPropagation();
  if (e.isComposing || composing || e.keyCode === 229)
    return;
  if (e.key === "Enter" && !e.shiftKey && !matchMedia("(pointer:coarse)").matches && e.target === field) {
    e.preventDefault();
    send();
  }
  if (e.key === "Escape") {
    if (!foot.hidden)
      return acts(false);
    pick(null);
    stage.focus();
  }
});
panel.addEventListener("click", async (e) => {
  const el = e.target, go = el.closest("[data-go]"), act = el.closest("[data-do]"), more = el.closest("[data-act]")?.dataset.act;
  if (el.closest(".acts"))
    return acts(!!foot.hidden);
  if (guess2(el, sel))
    return;
  if (!go && toLine(el, sel))
    return;
  if (el.closest("footer") && more !== "up" && more !== "down")
    acts(false);
  if (el instanceof HTMLImageElement && el.dataset.big)
    openBig(el.dataset.big, false, el);
  else if (sel && el.matches(".pic img"))
    openBig(sel, false, el);
  else if (el.closest(".x0")) {
    pick(null);
    stage.focus();
  } else if (go)
    goTo(go.dataset.go);
  else if (el.closest(".go"))
    send();
  else if (act && sel) {
    const err = await post("state", { id: sel, state: act.dataset.do });
    if (err)
      detail(err);
  } else if (more && sel) {
    if (more === "big")
      openBig(sel);
    else if (more === "tidy")
      tidy2(sel);
    else if (more === "earlier") {
      earlier = sel;
      detail();
      about2.scrollTop = about2.scrollHeight;
    } else if (more === "unfold") {
      const err = await post("unfold", { id: sel });
      if (err)
        detail(err);
    } else if (more === "page") {
      const id = sel, name = plainly(board2, glance(board2.things.get(id)).head);
      arriving = id;
      const err = await post("page", { id, page: true });
      if (err) {
        arriving = "";
        return detail(err);
      }
      arrive();
      say(`“${cut(name, 34)}” has a page of its own. Its line stays where it was`);
    } else if (more === "unpage") {
      const err = await post("page", { id: sel, page: false });
      if (err)
        detail(err);
    } else if (more === "link") {
      linking = sel;
      body2.classList.add("linking");
      say("Now tap what it belongs with");
      if (narrow())
        panel.hidden = true;
    } else {
      const err = await post("lift", { id: sel, by: more === "up" ? 1 : -1 });
      if (err)
        detail(err);
    }
  }
});
var linking = null;
var hintT = 0;
function say(t, ms = 6000) {
  hint.textContent = t;
  hint.hidden = !t;
  clearTimeout(hintT);
  hintT = window.setTimeout(() => hint.hidden = true, ms);
}
var endLink = () => {
  linking = null;
  body2.classList.remove("linking");
  hint.hidden = true;
};
var down = new Map;
var moved = 0;
var vel = { x: 0, y: 0, t: 0 };
var glide = 0;
var holdT = 0;
var mine2 = () => {
  follow2 = false;
  staying = false;
  cancelAnimationFrame(glide);
  if (flying) {
    cancelAnimationFrame(flying);
    flying = 0;
    Object.assign(cam, view2);
    seenZ = 0;
  }
};
var thingAt = (e) => e.target.closest(".n")?.dataset.id ?? null;
function hold(id) {
  const under = (i) => i === id || !!board2.things.get(i).parent && !board2.things.get(i).pin && under(board2.things.get(i).parent);
  const s = spotOf(id);
  if (!s)
    return;
  if (landing?.id === id)
    landing = null;
  held = {
    id,
    ids: new Set([...atlas.spots.keys()].filter(under)),
    x: s.x,
    y: s.y,
    dx: 0,
    dy: 0,
    from: { x: s.x, y: s.y },
    ...s.in && { w: s.w, h: s.h }
  };
  grip();
}
function grip() {
  for (const h of [held, landing]) {
    const s = h && atlas.spots.get(h.id);
    if (!h)
      continue;
    if (!s) {
      if (h === held)
        held = null;
      else
        landing = null;
      continue;
    }
    const dx = h.x - s.x, dy = h.y - s.y;
    if (dx === h.dx && dy === h.dy && h !== held)
      continue;
    h.dx = dx;
    h.dy = dy;
    for (const i of h.ids) {
      const p = spotOf(i), e = elOf(i);
      if (p && e) {
        e.style.transform = `translate(${p.x - p.w / 2}px,${p.y - p.h / 2}px)`;
        if (h === held)
          e.classList.add("held");
      }
    }
  }
  if (held)
    wire();
}
async function letGo(keep) {
  const h = held;
  if (!h)
    return;
  held = null;
  for (const i of h.ids)
    elOf(i)?.classList.remove("held");
  if (!keep || !inHand(h))
    return thin2(), position();
  landing = h;
  const err = await post("move", { id: h.id, at: { x: h.x, y: h.y } });
  if (err) {
    if (landing === h)
      landing = null;
    position();
    say(err);
  }
}
var landed = (news) => {
  const l = landing;
  if (!l)
    return;
  const there = (p) => !!p && Math.abs(p.x - l.x) <= 1 && Math.abs(p.y - l.y) <= 1;
  if (!board2.things.has(l.id) || there(board2.things.get(l.id).pin) || news.some((e) => e.ops.some((o) => o.op === "set" && o.id === l.id && there(o.pin))))
    landing = null;
};
stage.addEventListener("pointerdown", (e) => {
  if (e.button)
    return;
  mine2();
  if (!down.size)
    moved = 0;
  down.set(e.pointerId, { x: e.clientX, y: e.clientY });
  vel = { x: 0, y: 0, t: e.timeStamp };
  clearTimeout(holdT);
  if (down.size > 1) {
    letGo(false);
    return;
  }
  const id = thingAt(e);
  if (upTo !== null || linking || e.target.closest("a,.page.live:not(.peek)"))
    return;
  const touch = e.pointerType === "touch", at = { x: e.clientX, y: e.clientY };
  if (id && id !== leaf && !body2.classList.contains("far")) {
    if (touch)
      holdT = window.setTimeout(() => {
        if (moved < 6 && down.size === 1) {
          hold(id);
          navigator.vibrate?.(8);
        }
      }, 380);
    else
      hold(id);
  } else if (!id && touch)
    holdT = window.setTimeout(() => {
      if (moved < 6 && down.size === 1) {
        moved = 99;
        openSpark(at);
      }
    }, 520);
});
stage.addEventListener("pointermove", (e) => {
  const p = down.get(e.pointerId);
  if (!p)
    return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (down.size === 1) {
    moved += Math.hypot(dx, dy);
    if (moved < 5)
      return;
    if (!held)
      clearTimeout(holdT);
    if (!stage.classList.contains("drag")) {
      stage.classList.add("drag");
      stage.setPointerCapture(e.pointerId);
    }
    if (held) {
      const was = inHand(held);
      held.x += dx / cam.z;
      held.y += dy / cam.z;
      if (!was && atlas.spots.get(held.id)?.in)
        thin2();
      grip();
    } else {
      cam.x += dx;
      cam.y += dy;
      const dt = Math.max(1, e.timeStamp - vel.t);
      vel = { x: vel.x * 0.6 + dx / dt * 0.4, y: vel.y * 0.6 + dy / dt * 0.4, t: e.timeStamp };
      place();
    }
  } else {
    moved = 99;
    const o = [...down].find(([i]) => i !== e.pointerId)[1], was = Math.hypot(p.x - o.x, p.y - o.y), now = Math.hypot(e.clientX - o.x, e.clientY - o.y);
    cam.x += dx / 2;
    cam.y += dy / 2;
    if (was > 0)
      zoomAt((e.clientX + o.x) / 2, (e.clientY + o.y) / 2, now / was);
  }
  p.x = e.clientX;
  p.y = e.clientY;
});
var up = (e) => {
  clearTimeout(holdT);
  if (!down.delete(e.pointerId))
    return;
  const drag = stage.classList.contains("drag"), had = !!held;
  if (down.size)
    return;
  stage.classList.remove("drag");
  letGo(e.type === "pointerup");
  if (drag && !had && e.pointerType === "touch" && e.timeStamp - vel.t < 60 && Math.hypot(vel.x, vel.y) > 0.15) {
    let last = performance.now();
    const go = (t) => {
      const dt = Math.min(40, t - last);
      last = t;
      cam.x += vel.x * dt;
      cam.y += vel.y * dt;
      const k = Math.exp(-dt / 320);
      vel.x *= k;
      vel.y *= k;
      place();
      if (Math.hypot(vel.x, vel.y) > 0.02)
        glide = requestAnimationFrame(go);
    };
    glide = requestAnimationFrame(go);
  }
};
stage.addEventListener("pointerup", up);
stage.addEventListener("pointercancel", up);
stage.addEventListener("click", async (e) => {
  if (moved >= 5) {
    e.preventDefault();
    return;
  }
  const el = e.target, id = thingAt(e);
  if (linking) {
    const from = linking;
    endLink();
    if (id && id !== from) {
      const err = await post("link", { from, to: id });
      if (err)
        say(err);
    }
    return pick(from);
  }
  const go = el.closest("[data-go]");
  if (go)
    return goTo(go.dataset.go);
  if (el.closest("a[href]"))
    return;
  if (id && here2(id)?.holds !== undefined)
    return turnTo(id);
  if (body2.classList.contains("far") && id)
    return goTo(id);
  const fig = el.closest("[data-fig]");
  if (fig)
    return use2(fig, e.clientX, e.clientY);
  using = null;
  if (guess2(el, id))
    return;
  const pic = id && el.closest(".pic img");
  if (!toLine(el, id))
    pick(pic && narrow() ? null : id);
  if (sel && !pic)
    bring(sel);
  if (el.closest("small"))
    about2.scrollTop = about2.scrollHeight;
  if (pic)
    openBig(id, false, pic);
});
function toLine(el, id) {
  const n = +(el.closest("[data-l]")?.dataset.l ?? 0);
  if (!n || !id || upTo !== null || board2.things.get(id)?.body?.t !== "code")
    return false;
  const same = line2?.of === id && line2.lines[0] === n;
  if (sel !== id)
    pick(id);
  line2 = same ? null : { of: id, lines: [n, n] };
  light();
  detail();
  return true;
}
function guess2(el, id) {
  const b = el.closest("[data-g]");
  if (!b || b.disabled || !id || upTo !== null)
    return false;
  const n = +b.dataset.g, at = `${id} ${stamp(board2.things.get(id).body)}`;
  guessed.now.set(at, n < 0 ? null : n);
  render();
  detail();
  if (n >= 0)
    post("guess", { id, n }).then((err) => {
      if (!err)
        return;
      guessed.now.delete(at);
      render();
      say(err);
    });
  return true;
}
var peekT = 0;
stage.addEventListener("pointerover", (e) => {
  if (e.pointerType !== "mouse")
    return;
  const to = thingAt(e);
  if (to !== onto) {
    onto = to;
    light();
  }
  const at = thingAt(e);
  pointedAt(at && atlas.spots.get(at)?.in || (e.target.id === "fan" ? fan.of : ""), e.target.closest("[data-fig]")?.dataset.fig ?? null);
});
stage.addEventListener("pointerleave", (e) => {
  if (e.pointerType !== "mouse")
    return;
  pointedAt("", null);
  onto = null;
  light();
});
function pointedAt(row, id) {
  clearTimeout(peekT);
  if (row !== peek)
    peekT = window.setTimeout(() => {
      if (down.size || held)
        return;
      peek = row;
      thin2();
      wire();
    }, row ? 120 : 320);
  clearTimeout(overT);
  if (id !== over3)
    overT = window.setTimeout(() => {
      if (down.size || linking)
        return;
      over3 = id;
      stir();
    }, id ? 140 : 260);
}
stage.addEventListener("dblclick", (e) => {
  if (!thingAt(e) && upTo === null)
    openSpark({ x: e.clientX, y: e.clientY });
});
var spark2 = $("#spark");
var words4 = spark2.querySelector("textarea");
var sparkAt = null;
var choosing = false;
function openSpark(at) {
  pick(null);
  sparkAt = at && { x: (at.x - cam.x) / cam.z, y: (at.y - cam.y) / cam.z };
  const x = at?.x ?? innerWidth / 2, y = at?.y ?? innerHeight * 0.6;
  spark2.style.left = Math.max(12, Math.min(innerWidth - 342, x - 24)) + "px";
  spark2.style.top = Math.max(12, Math.min(innerHeight - 170, y - 24)) + "px";
  spark2.hidden = false;
  spark2.querySelector("span").textContent = ears2 ? `${ears2.split(",")[0]} is listening` : "Kept for the next agent";
  words4.focus();
}
var pad2 = pad(spark2, spark2.querySelector(".pad"), () => {
  spark2.querySelector(".wipe").disabled = !pad2.strokes.length;
});
var pen = spark2.querySelector(".pen");
var SAYS = words4.placeholder;
function startPad(strokes = []) {
  words4.blur();
  spark2.classList.add("drawing");
  pen.setAttribute("aria-pressed", "true");
  words4.placeholder = "Words, if it needs any";
  pad2.open(strokes);
}
function endPad() {
  if (!pad2.on)
    return;
  const strokes = pad2.close();
  spark2.classList.remove("drawing");
  pen.setAttribute("aria-pressed", "false");
  words4.placeholder = SAYS;
  if (!strokes.length)
    return;
  const { blob, small, wide } = inked(strokes);
  attach("", [...pictures2.get("") ?? [], { blob, small, drawn: { strokes, wide } }]);
}
pen.onclick = () => {
  if (!pad2.on)
    return startPad();
  words4.focus();
};
words4.addEventListener("focus", endPad);
spark2.querySelector(".back").onclick = () => pad2.undo();
spark2.querySelector(".wipe").onclick = () => pad2.clear();
function closeSpark() {
  endPad();
  spark2.hidden = true;
  stage.focus();
}
async function putSpark() {
  if (pad2.on && !pad2.strokes.length && !words4.value.trim() && !pictures2.has(""))
    return;
  endPad();
  const text = words4.value.trim(), at = sparkAt, [pic, ...rest] = pictures2.get("") ?? [];
  if (!text && !pic)
    return;
  words4.value = "";
  keep2("", "");
  attach("", rest);
  const err = await sendWith(pic, { text, ...at && { at }, ...leaf && { leaf } });
  if (err) {
    giveBack("", text, pic, err);
    sparkAt = at;
    return;
  }
  if (!words4.value.trim() && !pictures2.has(""))
    closeSpark();
  else
    sparkAt = null;
  stay(answered.id);
}
words4.value = drafts.get("") ?? "";
words4.addEventListener("input", () => keep2("", words4.value));
function orphan() {
  const v = field.value, was = sel, now = board2.aka.get(was), p = pictures2.get(was);
  if (now) {
    if (v.trim() && drafts.has(was))
      keep2(now, [drafts.get(now), v].filter((x) => x?.trim()).join(`
`));
    keep2(was, "");
    return pick(now);
  }
  keep2(was, "");
  pictures2.delete(was);
  field.value = "";
  pick(null);
  if (!v.trim() && !p)
    return;
  openSpark(null);
  words4.value = [words4.value, v].filter((x) => x.trim()).join(`
`);
  keep2("", words4.value);
  if (p)
    attach("", [...pictures2.get("") ?? [], ...p]);
  spark2.querySelector("span").textContent = p ? "That was taken back. What you had for it is here" : "That was taken back. Your words are here";
}
spark2.onsubmit = (e) => {
  e.preventDefault();
  putSpark();
};
spark2.querySelector(".no").onclick = closeSpark;
words4.addEventListener("compositionstart", () => choosing = true);
words4.addEventListener("compositionend", () => setTimeout(() => choosing = false));
spark2.addEventListener("keydown", (e) => {
  e.stopPropagation();
  if (e.isComposing || choosing || e.keyCode === 229)
    return;
  if (e.key === "Escape")
    closeSpark();
  if (pad2.on && (e.metaKey || e.ctrlKey) && e.key === "z") {
    e.preventDefault();
    pad2.undo();
  }
  if (pad2.on && e.key === "Enter" && !e.target.closest("button")) {
    e.preventDefault();
    return void putSpark();
  }
  if (e.key === "Enter" && !e.shiftKey && e.target === words4 && !matchMedia("(pointer:coarse)").matches) {
    e.preventDefault();
    putSpark();
  }
});
$("#plus").onclick = () => openSpark(null);
stage.addEventListener("wheel", (e) => {
  e.preventDefault();
  mine2();
  if (e.ctrlKey)
    pinched = performance.now();
  if (e.ctrlKey || e.metaKey)
    zoomAt(e.clientX, e.clientY, Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.011));
  else {
    const k = e.deltaMode ? 18 : 1;
    cam.x -= (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * k;
    cam.y -= (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * k;
    place();
  }
}, { passive: false });
var pinched = -1e9;
var spread = 1;
for (const g of ["gesturestart", "gesturechange"])
  document.addEventListener(g, (e) => {
    e.preventDefault();
    const by = g === "gesturestart" ? 1 : e.scale / spread;
    spread = g === "gesturestart" ? 1 : e.scale;
    if (by === 1 || !(by > 0) || down.size || shown.held || performance.now() - pinched < 300)
      return;
    if (shown.on)
      shown.pinch(e.clientX, e.clientY, by);
    else if (big.hidden && e.target.closest?.("#stage")) {
      mine2();
      zoomAt(e.clientX, e.clientY, by);
    }
  });
function step(dx, dy) {
  const all = [...els].filter(([, e]) => !e.off && !e.dot).map(([id, e]) => ({ id, r: e.el.getBoundingClientRect() })), at = all.find((t) => t.id === sel);
  mine2();
  if (!at) {
    const c = all.sort((a, b) => Math.hypot(a.r.x - 80, a.r.y - 80) - Math.hypot(b.r.x - 80, b.r.y - 80))[0];
    if (c)
      goTo(c.id);
    return;
  }
  let best = null;
  for (const t of all) {
    if (t === at)
      continue;
    const ax = t.r.x - at.r.x, ay = t.r.y - at.r.y, along = ax * dx + ay * dy, off = Math.abs(ax * dy) + Math.abs(ay * dx);
    if (along <= 2)
      continue;
    const d = along + off * 2.2;
    if (!best || d < best.d)
      best = { id: t.id, d };
  }
  if (best) {
    pick(best.id);
    const r = elOf(best.id).getBoundingClientRect();
    if (r.top < 40 || r.bottom > innerHeight - 90 || r.left < 20 || r.right > innerWidth - 350)
      goTo(best.id);
  }
}
window.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    return menu.hidden ? openMenu() : closeMenu();
  }
  if ((e.metaKey || e.ctrlKey) && e.key === "z" && !/INPUT|TEXTAREA/.test(e.target.tagName ?? "")) {
    e.preventDefault();
    if (upTo !== null)
      return say("You're looking back. Press Now first, then take it back");
    post("undo", {}).then((err) => err && say(err));
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || !menu.hidden || /INPUT|TEXTAREA/.test(e.target.tagName ?? "")) {
    if (e.target === slider && e.key === " ") {
      e.preventDefault();
      play();
    }
    if (e.key === "Escape") {
      closeMenu();
      endReplay();
    }
    return;
  }
  if (!big.hidden) {
    if (e.key === "Escape")
      closeBig();
    return;
  }
  if (shown.on)
    return shown.key(e);
  const asks = e.key === "?" || e.key === "？";
  if (asks || !keys.hidden) {
    e.preventDefault();
    if (asks || e.key === "Escape")
      showKeys(keys.hidden && asks);
    return;
  }
  if (upTo !== null && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    e.preventDefault();
    stop();
    return at(upTo + (e.key === "ArrowLeft" ? -1 : 1));
  }
  const k = /^[A-Z]$|^[^\x00-\x7f]$/.test(e.key) ? e.code === "Slash" ? "/" : e.code.match(/^Key(.)$/)?.[1].toLowerCase() ?? e.key : e.key, arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
  if (arrow) {
    e.preventDefault();
    step(arrow[0], arrow[1]);
  } else if (k === "Escape") {
    linking ? endLink() : upTo !== null ? endReplay() : pick(null);
  } else if (k === "Enter" && sel && here2(sel)?.holds !== undefined && (e.target === stage || e.target === body2)) {
    e.preventDefault();
    turnTo(sel);
  } else if (k === "Enter" && sel && (e.target === stage || e.target === body2)) {
    e.preventDefault();
    panel.querySelector("textarea")?.focus();
  } else if (k === " " && sel && (e.target === stage || e.target === body2) && /^(image|html)$/.test(board2.things.get(sel).body?.t ?? "")) {
    e.preventDefault();
    openBig(sel);
  } else if (k === " " && upTo !== null && (e.target === stage || e.target === body2)) {
    e.preventDefault();
    play();
  } else if (k === "0") {
    mine2();
    seeAll();
  } else if (k === "1") {
    mine2();
    zoomAt(innerWidth / 2, innerHeight / 2, 1 / cam.z);
  } else if (k === "+" || k === "=") {
    mine2();
    zoomAt(innerWidth / 2, innerHeight / 2, 1.25);
  } else if (k === "-") {
    mine2();
    zoomAt(innerWidth / 2, innerHeight / 2, 0.8);
  } else if (k === "c") {
    e.preventDefault();
    openSpark(null);
  } else if (k === "p") {
    e.preventDefault();
    listPages(true);
  } else if (k === "n")
    nextNew();
  else if (k === "r")
    upTo === null ? startReplay() : endReplay();
  else if (k === "/") {
    e.preventDefault();
    openMenu();
  }
});
var keys = $("#keys");
function showKeys(on) {
  if (on && !keys.firstChild)
    keys.innerHTML = help();
  keys.hidden = !on;
  (on ? keys : stage).focus({ preventScroll: true });
}
document.addEventListener("pointerdown", (e) => {
  if (!keys.hidden && !keys.contains(e.target))
    showKeys(false);
});
async function tidy2(id) {
  say("Claude is tidying the map…", 9 * 60000);
  const err = await post("tidy", { id });
  if (err)
    say(err);
}
async function untidy(s) {
  const err = await post("untidy", { s });
  say(err || "Everything is back where it was");
  if (!err)
    seeAll();
}
function lastTidy() {
  const none = undoneIn(log2), e = log2.findLast((e) => e.s?.startsWith("tidy-") && !none.has(e.id));
  return e ? {
    s: e.s,
    from: replay(log2, log2.findIndex((x) => x.s === e.s)).things.size
  } : null;
}
var tidying = false;
function tidied() {
  const now = on.has("~tidy");
  if (now === tidying)
    return;
  tidying = now;
  body2.classList.toggle("tidying", now);
  if (now)
    return say("Claude is tidying the map…", 9 * 60000);
  say("", 0);
  const t = lastTidy();
  if (!t || log2.findLast((e) => e.s === t.s).at < Date.now() - 60000)
    return say("The map couldn't be tidied this time");
  offer("Undo", () => untidy(t.s));
  hint.prepend(`${t.from} things, now ${board2.things.size}. All the talk is behind them. `);
  newFrom = Infinity;
  if (!query.has("watch"))
    post("seen", { n: log2.length });
  pick(null);
  render();
  count();
  seeAll();
}
var newAt = 0;
var yourAt = 0;
var byPage = (l) => {
  if (pages.length < 2)
    return l;
  const at = sheets(board2), n = (t) => at.get(t.id) === leaf ? -1 : pages.findIndex((p) => p.id === at.get(t.id));
  return [...l].sort((a, b) => n(a) - n(b));
};
var forMe = () => byPage(asked(board2).filter((t) => t.to === people2[0]));
function nextYours() {
  const f = forMe();
  if (!f.length)
    return;
  mine2();
  goTo(f[yourAt++ % f.length].id);
}
var fresh = () => byPage([...board2.things.values()].filter((t) => t.n >= newFrom && !people2.includes(t.nBy)));
function nextNew() {
  const f = fresh();
  if (!f.length)
    return;
  mine2();
  goTo(f[newAt % f.length].id);
  newAt++;
  if (newAt >= f.length) {
    newFrom = log2.length;
    newAt = 0;
    if (!query.has("watch"))
      post("seen", { n: log2.length });
    setTimeout(() => {
      render();
      count();
    }, 2500);
  }
}
function count() {
  tellPages();
  const n = fresh().length, b = $("#fresh");
  b.hidden = !n || upTo !== null;
  b.textContent = `${n} new`;
  const y = forMe().length, u = $("#yours");
  u.hidden = !y || upTo !== null;
  u.textContent = `${y} for you`;
  body2.classList.toggle("both", y > 0 && n > 0);
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !still && !query.has("watch") && log2.length)
    home.bye(log2.length);
});
var player = 0;
var slider = time.querySelector("input");
var clock = time.querySelector("output");
function at(n) {
  upTo = Math.max(1, Math.min(log2.length, n));
  slider.value = String(upTo);
  const e = log2[upTo - 1];
  clock.textContent = `${e.by}, ${new Date(e.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`;
  atlas = chart(log2, people2, upTo, leaf);
  board2 = atlas.board;
  body2.classList.add("scrub");
  render();
  tellPages();
  const last = [...board2.things.values()].filter((t) => t.n === upTo - 1).at(-1);
  if (last)
    handAt(last.id, e.by);
}
function startReplay() {
  if (!log2.length)
    return;
  pick(null);
  $("#bar").hidden = true;
  time.hidden = false;
  slider.max = String(log2.length);
  at(log2.length);
}
function endReplay() {
  if (upTo === null)
    return;
  stop();
  upTo = null;
  $("#bar").hidden = false;
  time.hidden = true;
  hand.hidden = true;
  body2.classList.remove("scrub");
  atlas = mapOf(leaf);
  board2 = atlas.board;
  settleOn();
  render();
  count();
  detail();
}
function stop() {
  clearInterval(player);
  player = 0;
  $("#play").classList.remove("on");
}
$("#play").onclick = play;
function play() {
  if (player)
    return stop();
  if (upTo === log2.length)
    at(1);
  $("#play").classList.add("on");
  player = window.setInterval(() => {
    if (upTo >= log2.length)
      return stop();
    at(upTo + 1);
  }, Math.max(140, Math.min(900, 16000 / log2.length)));
}
slider.oninput = () => {
  stop();
  at(+slider.value);
};
$("#now").onclick = endReplay;
$("#replay").onclick = startReplay;
$("#all").onclick = () => {
  mine2();
  seeAll();
};
$("#fresh").onclick = nextNew;
$("#yours").onclick = nextYours;
$("#name").onclick = () => openMenu();
var hits = [];
var hit = 0;
var ask2 = menu.querySelector("input");
var list2 = menu.querySelector("div");
var others = [];
async function hearOthers() {
  const was = JSON.stringify(others);
  try {
    others = (await home.boards()).filter((b) => b.name !== name2).sort((a, b) => +!!b.yours - +!!a.yours);
  } catch {
    return;
  }
  const y = others.filter((b) => b.yours), b = $("#name");
  b.classList.toggle("else", y.length > 0);
  b.title = y.length ? `Something for you on ${y.map((x) => x.name).join(", ")}` : "Find a thing, or go to another board (/ or ⌘K)";
  if (!menu.hidden && JSON.stringify(others) !== was)
    searchAgain();
}
function searchAgain() {
  if (menu.hidden)
    return;
  if (list2.matches(":active"))
    return void addEventListener("pointerup", () => setTimeout(searchAgain), { once: true });
  const at = hits[hit]?.text;
  search2();
  const i = hits.findIndex((h) => h.text === at);
  if (i < 1)
    return;
  list2.children[hit]?.classList.remove("at");
  list2.children[hit = i]?.classList.add("at");
}
if (!still) {
  setTimeout(hearOthers, 1200);
  setInterval(() => document.hidden || hearOthers(), 60000);
  document.addEventListener("visibilitychange", () => document.hidden || hearOthers());
}
function openMenu() {
  menu.hidden = false;
  ask2.value = "";
  ask2.focus();
  search2();
  hearOthers();
}
function closeMenu() {
  if (menu.hidden)
    return;
  menu.hidden = true;
  stage.focus();
}
function search2() {
  const w = ask2.value.toLowerCase().split(/\s+/).filter(Boolean), ok = (s) => w.every((x) => s.toLowerCase().includes(x)), side = (t) => ({
    ask: "question",
    idea: "",
    for: "for",
    against: "against",
    fact: "fact",
    so: "conclusion",
    do: "to do",
    show: "to try",
    note: "note"
  })[t.kind];
  const at = sheets(board2);
  const things = [...board2.things.values()].filter((t) => !w.length || ok(t.id + " " + plainly(board2, t.text))).sort((a, b) => (atlas.land.get(b.id)?.up ?? 0) - (atlas.land.get(a.id)?.up ?? 0)).slice(0, 30).map((t) => ({
    text: plainly(board2, t.text),
    side: [
      t.page !== undefined ? "page" : side(t),
      at.get(t.id) !== leaf && at.get(t.id) !== t.id && `on ${cut(pageName(at.get(t.id)), 24)}`
    ].filter(Boolean).join(", "),
    go: () => {
      mine2();
      goTo(t.id);
    }
  }));
  const bs = others.filter((b) => ok(b.name)).map((b) => ({
    text: b.name,
    yours: b.yours,
    side: b.yours ? `${b.yours} for you` : `board, ${ago(b.at)}`,
    go: () => {
      home.go(b.name);
    }
  }));
  const last = lastTidy(), tidies = [
    ...ok("tidy this map") && board2.things.size > 7 && !on.has("~tidy") ? [{ text: leaf ? "Tidy this page" : "Tidy this map", side: "to what stands now", go: () => tidy2(leaf || undefined) }] : [],
    ...last && ok("undo the tidying") ? [{ text: "Undo the last tidying", side: `${last.from} things before`, go: () => untidy(last.s) }] : []
  ];
  const marks = ok("keys hotkeys marks help ?") ? [{ text: matchMedia("(pointer:coarse)").matches ? "What the marks mean" : "Keys and marks", side: "?", go: () => showKeys(true) }] : [];
  const fresh = ask2.value.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60), made = fresh && fresh !== name2 && !others.some((b) => b.name === fresh) ? [
    {
      text: fresh,
      side: "new board",
      go: () => {
        home.go(fresh);
      }
    }
  ] : [];
  hits = w.length ? [...things, ...bs, ...tidies, ...marks, ...made] : [...bs.filter((b) => b.yours), ...tidies, ...marks, ...bs.filter((b) => !b.yours), ...things];
  hit = 0;
  list2.innerHTML = hits.map((h, i) => `<button role="option" class="${i ? "" : "at"}"><span>${esc(h.text)}</span><span${h.yours ? ` class="mine"` : ""}>${esc(h.side)}</span></button>`).join("") || `<button disabled><span>Nothing with those words</span></button>`;
}
ask2.oninput = search2;
ask2.addEventListener("keydown", (e) => {
  if (e.isComposing || e.keyCode === 229)
    return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    list2.children[hit]?.classList.remove("at");
    hit = (hit + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % Math.max(1, hits.length);
    list2.children[hit]?.classList.add("at");
    list2.children[hit]?.scrollIntoView({ block: "nearest" });
  }
  if (e.key === "Enter") {
    e.preventDefault();
    const h = hits[hit];
    if (h) {
      closeMenu();
      h.go();
    }
  }
});
list2.onclick = (e) => {
  const i = [...list2.children].indexOf(e.target.closest("button"));
  if (hits[i]) {
    closeMenu();
    hits[i].go();
  }
};
addEventListener("pointerdown", (e) => {
  if (!menu.hidden && !menu.contains(e.target))
    closeMenu();
}, true);
var about1 = null;
var own2 = null;
var staying = false;
var within2 = (id, top) => {
  for (let t = board2.things.get(id);t; t = t.parent ? board2.things.get(t.parent) : undefined)
    if (t.id === top)
      return true;
  return false;
};
function boxAll(ids) {
  const b = ids.map(boxOf).filter((x) => x !== null);
  const x = Math.min(...b.map((r) => r.x)), y = Math.min(...b.map((r) => r.y));
  return { x, y, w: Math.max(...b.map((r) => r.x + r.w)) - x, h: Math.max(...b.map((r) => r.y + r.h)) - y };
}
function stay(id, said = false) {
  if (!id)
    return;
  own2 = id;
  staying = true;
  about1 = said ? new Set([id]) : null;
  if (!said && board2.things.has(id))
    lead([id]);
}
var inSight = (id) => {
  const b = boxOf(id), f = free();
  if (!b)
    return true;
  const x = b.x * cam.z + cam.x, y = b.y * cam.z + cam.y;
  return cam.z > 0.5 && x > 0 && y > 0 && x + b.w * cam.z < f.w && y + b.h * cam.z < f.h;
};
function lead(ids) {
  const page = ids.find((i) => board2.things.get(i)?.body?.t === "html");
  if (about1)
    for (const i of ids)
      about1.add(i);
  if (page)
    show(boxOf(page), { max: 1, min: 0.5, pad: narrow() ? 14 : 90 });
  else if (about1) {
    const l = [...about1].filter((i) => atlas.spots.has(i));
    if (l.length && !ids.every(inSight))
      show(boxAll(l), { max: Math.max(cam.z, 0.7), min: narrow() ? 0.62 : 0.7 });
  } else
    show(boxAll([...board2.things.keys()].filter((i) => atlas.spots.has(i) && within2(i, own2))), { max: 1, min: narrow() ? 0.62 : 0.7 });
}
function grew(news) {
  if (own2 && !board2.things.has(own2))
    own2 = board2.aka.get(own2) ?? null;
  const e = news.filter((x) => !people2.includes(x.by)).at(-1), back = e?.ops.flatMap((o) => o.op === "say" && board2.things.get(o.id)?.talk.some((s) => people2.includes(s.by)) ? [o] : []).at(-1);
  if (e && back && sel !== back.id)
    offer(`${named(e.by)}: ${cut(plainly(board2, back.text), 90)}`, () => {
      goTo(back.id);
      about2.scrollTop = about2.scrollHeight;
    });
  if (!own2 || !board2.things.has(own2))
    return false;
  const ids = [
    ...new Set(news.flatMap((e) => e.ops.flatMap((o) => (o.op === "add" || o.op === "set") && !(("pin" in o) && o.op === "set") && atlas.spots.has(o.id) && within2(o.id, own2) ? [o.id] : [])))
  ];
  if (!ids.length) {
    const there = back ? undefined : news.filter((e) => !people2.includes(e.by)).flatMap((e) => e.ops.flatMap((o) => o.op === "add" && board2.things.has(o.id) && within2(o.id, own2) ? [o.id] : [])).at(-1);
    if (there)
      offer(`${named(news.at(-1).by)} answered on “${cut(pageName(pageWith(there)), 30)}”`, () => goTo(there));
    return !!there;
  }
  if (staying) {
    lead(ids);
    return true;
  }
  const by = news.at(-1).by, b = boxAll(ids), f = free(), x = b.x * cam.z + cam.x, y = b.y * cam.z + cam.y;
  if (back || people2.includes(by) || x > 0 && y > 0 && x + b.w * cam.z < f.w && y + b.h * cam.z < f.h && cam.z > 0.5)
    return true;
  offer(ids.some((i) => board2.things.get(i).body?.t === "html") ? `${named(by)} made something to try` : `${named(by)} answered`, () => {
    staying = true;
    pick(null);
    lead(ids);
  });
  return true;
}
function offer(t, go) {
  say("", 0);
  const b = document.createElement("button");
  b.textContent = t;
  b.onclick = () => {
    hint.hidden = true;
    go();
  };
  hint.replaceChildren(b);
  hint.hidden = false;
  clearTimeout(hintT);
  hintT = window.setTimeout(() => hint.hidden = true, 30000);
}
var handT = 0;
function handAt(id, by) {
  const b = boxOf(id);
  if (!b)
    return;
  hand.hidden = false;
  hand.firstElementChild.textContent = by;
  hand.style.transform = `translate(${b.x}px,${b.y}px)`;
  clearTimeout(handT);
  if (upTo === null)
    handT = window.setTimeout(() => hand.hidden = true, 9000);
}
function hear2(e) {
  ears2 = e;
  $("#bar").classList.toggle("heard", !!e);
  $("#plus").title = e ? `Spark a thought (C): ${e.split(",")[0]} is listening` : "Spark a thought (C, or double-click anywhere)";
}
var LOST = "Not connected. What you write is kept here";
var mine0 = "";
var newer = false;
var AGAIN = "again:" + name2;
function renew() {
  if (!newer || still || upTo !== null || held || down.size || !panel.hidden || !spark2.hidden || !menu.hidden || !keys.hidden || !leafList.hidden || !$("#big").hidden)
    return;
  if (pictures2.size || underWay || linking || things.querySelector(".page.live:not(.peek)") || !home.sure())
    return;
  newer = false;
  sessionStorage.setItem(AGAIN, JSON.stringify({ cam, follow: follow2 }));
  location.reload();
}
setInterval(renew, 4000);
document.addEventListener("visibilitychange", renew);
function hearAll(d) {
  if (d.ears !== undefined)
    hear2(d.ears);
  if (d.say)
    say(d.say, 9000);
  if (d.tone) {
    night();
    ground2.tone();
    raiseLand();
    thin2();
  }
  if (d.posed && !first)
    render();
  if (d.v) {
    if (mine0 && d.v !== mine0)
      newer = true;
    mine0 ||= d.v;
  }
  const was = JSON.stringify([...on]);
  if (d.on)
    on = new Map(Object.entries(d.on));
  if (!d.all && !d.more) {
    if (JSON.stringify([...on]) !== was && !first) {
      render();
      if (sel)
        detail();
      tidied();
    }
    return;
  }
  const before = log2.length, add = d.all ?? d.more;
  if (d.all) {
    if (!first && d.all.length === log2.length && JSON.stringify([...on]) === was)
      return;
    log2 = d.all;
    people2 = d.people;
    if (first)
      newFrom = d.seen && d.seen.n < log2.length ? d.seen.n : Infinity;
  } else
    log2 = log2.concat(add);
  if (d.all || add.some((e) => e.ops.some((o) => o.op === "undo")))
    maps.clear();
  if (upTo !== null) {
    slider.max = String(log2.length);
    if (newFrom === Infinity && log2.slice(before).some((e) => !people2.includes(e.by)))
      newFrom = before;
    return;
  }
  atlas = mapOf(leaf);
  board2 = atlas.board;
  if (first && still && wanted && board2.things.has(wanted))
    leaf = pageWith(wanted);
  settleOn();
  movedAlong();
  const news = first ? [] : d.all ? log2.slice(before) : add, ids = new Set(news.flatMap((e) => e.ops.flatMap((o) => ("id" in o) && !(("pin" in o) && o.op === "set") && board2.things.has(o.id) ? [o.id] : [])));
  landed(news);
  if (!first && newFrom === Infinity && news.some((e) => !people2.includes(e.by)))
    newFrom = before;
  render(ids);
  count();
  if (sel)
    detail();
  if (first) {
    first = false;
    if (still)
      return settleDown();
    open2();
    const was = sessionStorage.getItem(AGAIN);
    if (was) {
      sessionStorage.removeItem(AGAIN);
      const w = JSON.parse(was);
      Object.assign(cam, w.cam);
      follow2 = w.follow;
      place(false, true);
    }
    if (document.activeElement === document.body)
      stage.focus({ preventScroll: true });
  } else {
    const e = news.filter((x) => !people2.includes(x.by) && !x.s?.startsWith("tidy-")).at(-1), id = e?.ops.flatMap((o) => ("id" in o) && board2.things.has(o.id) ? [o.id] : []).at(-1);
    if (e && id)
      handAt(id, e.by);
    if (e && !grew(news) && id && follow2)
      keepUp(id);
    if (sel && news.some((x) => people2.includes(x.by) && x.ops.some((o) => o.op === "say" && o.id === sel)))
      bring(sel);
  }
  tidied();
  arrive();
}
function open2() {
  seeAll(false);
  if (!narrow() || cam.z >= 0.34 || !order.length)
    return;
  const z = 0.46, w = innerWidth / z, h = (innerHeight - 66) / z, top = atlas.spots.get(order[0].id), all = [...atlas.spots].filter(([, s]) => s.tier > 0).map(([id, s]) => {
    const g = here2(id)?.body ? 1 : Math.min(5, Math.max(1, LEAST2[s.tier] / (TYPE[s.tier].size * z))), W = s.w * g, H = s.h * g, x = s.dir > 0 ? s.x - s.w / 2 : s.dir < 0 ? s.x + s.w / 2 - W : s.x - W / 2;
    return { x, y: s.y - H / 2, X: x + W, Y: s.y + H / 2, v: s.tier * s.tier };
  });
  let best = { v: -Infinity, x: top.x - w / 2, y: top.y - h / 2 };
  for (let i = 0;i <= 30; i++)
    for (let j = 0;j <= 20; j++) {
      const x = top.x - top.w / 2 - 14 / z - (w - top.w - 28 / z) * i / 30, y = top.y - top.h / 2 - 10 - (h - top.h - 20) * j / 20;
      let v = -Math.abs(i - 15) * 0.02 - Math.abs(j - 9) * 0.05;
      for (const q of all) {
        if (q.X < x || q.x > x + w || q.Y < y || q.y > y + h)
          continue;
        v += q.x >= x + 8 && q.X <= x + w - 8 && q.y >= y && q.Y <= y + h ? q.v : -q.v * 0.7;
      }
      if (v > best.v)
        best = { v, x, y };
    }
  const seen = all.filter((q) => q.X > best.x && q.x < best.x + w), low = Math.min(...seen.map((q) => q.y)), deep = Math.max(...seen.map((q) => q.Y));
  show({ x: best.x, y: deep - low < h - 20 ? (low + deep - h) / 2 : best.y, w, h }, { max: z, min: z, fly: false, pad: 0 });
}
function keepUp(id) {
  if (!atlas.spots.has(id))
    return;
  const b = bounds();
  if (!narrow() && Math.min(innerWidth / b.w, innerHeight / b.h) > 0.5)
    seeAll();
  else
    show(around(id), { max: 1, min: 0.62 });
}
var resized = 0;
addEventListener("resize", () => {
  clearTimeout(resized);
  resized = window.setTimeout(() => {
    if (!still && follow2)
      open2();
  }, 160);
});
var wanted = query.get("at");
W.reframe = () => {
  const pad = 44;
  let b = bounds();
  if (wanted && wanted !== leaf && atlas.spots.has(wanted)) {
    const near = new Set(ties(board2).flatMap((l) => l.a === wanted ? [l.z] : l.z === wanted ? [l.a] : []).filter((i) => atlas.spots.has(i)));
    let x = Infinity, y = Infinity, X = -Infinity, Y = -Infinity;
    const add = (s) => {
      x = Math.min(x, s.x - s.w / 2);
      y = Math.min(y, s.y - s.h / 2);
      X = Math.max(X, s.x + s.w / 2);
      Y = Math.max(Y, s.y + s.h / 2);
    }, on = new Set, up = here2(wanted).parent, off = (s, d) => s.x + s.w / 2 < x - d || s.x - s.w / 2 > X + d || s.y + s.h / 2 < y - d || s.y - s.h / 2 > Y + d;
    const apart = [], inside = (id) => {
      on.add(id);
      add(atlas.spots.get(id));
      for (const t of atlas.seen.things.values())
        if (t.parent === id)
          waiting.add(t.id);
    }, waiting = new Set;
    inside(wanted);
    for (let more = true;more; ) {
      more = false;
      for (const id of [...waiting])
        if (!off(atlas.spots.get(id), 900)) {
          waiting.delete(id);
          inside(id);
          more = true;
        }
    }
    apart.push(...waiting);
    if (up) {
      const s = atlas.spots.get(up);
      if (off(s, 900))
        apart.push(up);
      else {
        on.add(up);
        add(s);
      }
    }
    W.apart = apart;
    const far = { x: x - 260, y: y - 260, X: X + 260, Y: Y + 260 };
    for (const i of near) {
      const s = atlas.spots.get(i);
      if (!on.has(i) && s.x - s.w / 2 > far.x && s.x + s.w / 2 < far.X && s.y - s.h / 2 > far.y && s.y + s.h / 2 < far.Y) {
        on.add(i);
        add(s);
      }
    }
    for (const [i, s] of atlas.spots) {
      const e = els.get(i).el, out = s.x + s.w / 2 < x || s.x - s.w / 2 > X || s.y + s.h / 2 < y || s.y - s.h / 2 > Y;
      e.style.visibility = on.has(i) || !out ? "" : "hidden";
      e.classList.toggle("aside", !on.has(i));
      if (!out) {
        for (let p = i;p; p = board2.things.get(p).parent)
          if (p === up && on.has(p) || p === wanted) {
            on.add(i);
            break;
          }
      }
    }
    only = on;
    wire();
    b = { x, y, w: X - x, h: Y - y };
  }
  cam.z = 1;
  cam.x = pad - b.x;
  cam.y = pad - b.y;
  place();
  W.frame = { x: 0, y: 0, w: b.w + pad * 2, h: b.h + pad * 2 };
};
W.refit = () => {
  show(allOf(40), { fly: false, pad: 40 });
};
async function settleDown() {
  await document.fonts.ready;
  await Promise.all([...things.querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
  for (let i = 0;i < 60 && pending.size; i++)
    await new Promise((r) => setTimeout(r, 50));
  if (wanted && wanted !== leaf)
    W.reframe();
  else if (narrow()) {
    open2();
    W.frame = null;
  } else {
    W.refit();
    W.frame = null;
  }
  requestAnimationFrame(() => requestAnimationFrame(() => W.ready = true));
}
wake2();
home.live((d) => {
  hearAll(d);
  if (still && !first)
    home.hush();
}, (is) => {
  if (is && !still && !first)
    say(LOST, 1e8);
  if (!is && hint.textContent === LOST)
    hint.hidden = true;
});
W.board = {
  cam,
  sure: () => home.sure(),
  open: (id) => goTo(id),
  turn: (id) => turnTo(id),
  get leaf() {
    return leaf;
  },
  place,
  get board() {
    return board2;
  },
  get atlas() {
    return atlas;
  },
  get hidden() {
    return order.filter((o) => {
      const e = els.get(o.id);
      return e && !o.s.in && (e.off || e.dot);
    }).map((o) => o.id);
  }
};
