// A stand-in for what a Claude Artifact gives its page (window.claude), as its rules say: the database keeps to its path grammar and its sizes,
// hands out frozen copies, and tells every open page. What Claude answers is up to the test: window.fakeClaude(turns, tools).
(() => {
  const heard = new Set(),
    at = "/db?room=" + window.fakeRoom,
    err = (code, message = code) => ({ code, message }),
    nap = (ms) => new Promise((r) => setTimeout(r, ms)),
    freeze = (v) => {
      if (v && typeof v === "object") (Object.values(v).forEach(freeze), Object.freeze(v));
      return v;
    };
  // (one store for every page that is open on it, kept by the test's server; a write shows here at once, and there a moment later)
  let docs = {};
  const all = () => docs;
  {
    const x = new XMLHttpRequest();
    x.open("GET", at, false);
    x.send();
    docs = JSON.parse(x.responseText);
  }
  const line = new EventSource(at + "&live");
  line.onmessage = (m) => {
    const { path, v } = JSON.parse(m.data);
    if (JSON.stringify(docs[path]) === JSON.stringify(v)) return;
    if (v) docs[path] = v;
    else delete docs[path];
    tell(path);
  };
  const send = async (path, op) => {
    const r = await fetch(at, { method: "POST", body: JSON.stringify({ path, ...op }) });
    return r.json();
  };
  const check = (path, even) => {
    const s = path.split("/");
    if (s.length % 2 !== (even ? 0 : 1)) throw new TypeError(`${path}: ${s.length} segments`);
    for (const x of s)
      if (!/^[A-Za-z0-9_\-.~:@+]+$/.test(x) || x === "." || x === ".." || x.length > 200) throw new TypeError(`a bad segment: ${x}`);
    return path;
  };
  const plain = (v, deep = 0) => {
    if (deep > 32) throw err("invalid_argument", "too deep");
    if (v === undefined || typeof v === "function" || (typeof v === "number" && !Number.isFinite(v)))
      throw err("invalid_argument", "not plain JSON");
    if (v && typeof v === "object") for (const x of Object.values(v)) plain(x, deep + 1);
  };
  const change = async (path, data, op) => {
    if (window.fakeDown) throw err(window.fakeDown);
    if (data) {
      plain(data);
      if (new Blob([JSON.stringify(data)]).size > 262144) throw err("invalid_argument", "too large");
      docs[path] = { ...docs[path], data: structuredClone(data) };
    } else delete docs[path];
    tell(path);
    await send(path, { op, data });
  };
  const tell = (path) => heard.forEach((h) => h(path));
  const snap = (path, v) => ({
    id: path.split("/").at(-1),
    exists: !!v,
    data: () => v && freeze(structuredClone(v.data)),
    metadata: { fromCache: false, hasPendingWrites: false },
  });
  const doc = (path) => {
    check(path, true);
    return {
      id: path.split("/").at(-1),
      path,
      async get() {
        await nap(15);
        return snap(path, all()[path]);
      },
      set: (data) => change(path, data, "set"),
      async update(data) {
        if (!docs[path]) throw err("invalid_argument", "no such document");
        await change(path, { ...docs[path].data, ...data }, "set");
      },
      delete: () => change(path, null, "delete"),
      async acquire(o) {
        if (window.fakeDown) throw err(window.fakeDown);
        const r = await send(path, { op: "acquire", ...o });
        if (r.acquired) {
          docs[path] = r.v;
          tell(path);
        }
        return { acquired: r.acquired };
      },
      collection: (p) => collection(path + "/" + p),
    };
  };
  const collection = (path) => {
    check(path, false);
    const now = () =>
      Object.entries(all())
        .filter(([k]) => k.startsWith(path + "/") && !k.slice(path.length + 1).includes("/"))
        .sort(([a], [b]) => (a < b ? -1 : 1));
    return {
      path,
      doc: (id) => doc(path + "/" + id),
      async get() {
        await nap(15);
        return { docs: now().map(([k, v]) => snap(k, v)), metadata: { fromCache: false } };
      },
      onSnapshot(next) {
        let was = new Map();
        const go = () => {
          const l = now(),
            is = new Map(l.map(([k, v]) => [k, JSON.stringify(v.data)])),
            changes = [];
          for (const [k, v] of l) if (was.get(k) !== is.get(k)) changes.push({ type: was.has(k) ? "modified" : "added", doc: snap(k, v) });
          for (const k of was.keys()) if (!is.has(k)) changes.push({ type: "removed", doc: { id: k.split("/").at(-1) } });
          if (!changes.length && was.on) return;
          was = is;
          was.on = true;
          next({ docs: l.map(([k, v]) => snap(k, v)), empty: !l.length, docChanges: () => changes, metadata: { fromCache: false } });
        };
        // (a slow line: a board opens when the test lets it)
        const come = () => (window.fakeHold ? setTimeout(come, 25) : go());
        setTimeout(come, 25);
        const h = (p) => p.startsWith(path + "/") && was.on && go();
        heard.add(h);
        return () => heard.delete(h);
      },
    };
  };
  const sample = async (input, o = {}) => {
    const turns = typeof input === "string" ? [{ role: "user", content: input }] : input;
    window.fakeAsked = [...(window.fakeAsked ?? []), { turns, images: o.images?.length ?? 0, tier: o.modelTier }];
    if (turns[0].role !== "user" || turns.at(-1).role !== "user") throw err("invalid_request");
    if (o.tools && o.cache !== undefined && o.cache !== false) throw err("invalid_request");
    const tools = Object.fromEntries(
      (o.tools ?? []).map((t) => [
        t.name,
        async (a) => {
          try {
            const r = await t.execute(a, {});
            return typeof r === "string" ? r : JSON.stringify(r);
          } catch (e) {
            return "Error: " + e.message;
          }
        },
      ]),
    );
    await nap(400);
    return { text: (await window.fakeClaude?.(turns, tools)) ?? "ok", truncated: false };
  };
  sample.limits = async () => ({
    maxPromptBytes: 262144,
    images: { maxCount: 4 },
    modelTiers: ["default", "complex", "quick", "inherit"],
    ...(!window.fakeNoTools && { tools: { maxCount: 16 } }),
  });
  const has = {
    db: { doc, collection },
    sample,
    user: { id: async () => "u-1" },
    room: { presence: async (p) => void (plain(p), (window.fakeEyes = { ...window.fakeEyes, ...p })) },
    assets: {
      async upload(b) {
        const id = "as" + Math.random().toString(36).slice(2);
        await fetch("/_blob/" + id, { method: "POST", headers: { "content-type": b.type }, body: b });
        return { id, url: "/_blob/" + id };
      },
    },
  };
  window.claude = { use: async (n) => (await nap(5), (window.fakeWithout ?? []).includes(n) ? null : (has[n] ?? null)) };
  /** as a Claude outside of the page writes: straight into the database */
  window.fakeWrite = (path, data) => doc(path).set(data);
  window.fakeRead = all;
})();
