// Makes the page that lives in a Claude Artifact: a folder with everything it needs, to be published as it is.
// The same page as here (web/), with the other home (web/claude/home.ts). Not minified, so that whoever looks at it can read it.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const WEB = resolve(import.meta.dir, "../web"),
  SEARCH =
    "A thinking board shared by one person and Claude: a mind map of short thoughts that lays itself out, where what matters most stands highest. Drop a spark anywhere and Claude takes it up right on the map, sometimes with a small working prototype. Calm paper look, zoom and pan, light and dark. Also called a mind map, idea map, whiteboard or brainstorming canvas.";

export async function pack(out: string): Promise<string[]> {
  mkdirSync(out, { recursive: true });
  const r = await Bun.build({
    entrypoints: [join(WEB, "app.ts")],
    target: "browser",
    plugins: [
      { name: "home", setup: (b) => void b.onResolve({ filter: /^\.\/home\.ts$/ }, () => ({ path: join(WEB, "claude/home.ts") })) },
    ],
  });
  if (!r.success) throw new Error(r.logs.join("\n"));
  writeFileSync(join(out, "app.js"), await r.outputs[0].text());
  writeFileSync(join(out, "app.css"), readFileSync(join(WEB, "app.css"), "utf8") + readFileSync(join(WEB, "claude/more.css"), "utf8"));
  const page = readFileSync(join(WEB, "index.html"), "utf8"),
    swap = (s: string, a: RegExp, b: string) => {
      if (!a.test(s)) throw new Error(`web/index.html has changed: ${a} isn't in it`);
      return s.replace(a, () => b);
    };
  let h = swap(
    page,
    /<title>Board<\/title>/,
    `<title>Spark Board</title>\n<meta name="claude:search" content="${SEARCH}">\n<!-- Claude: to read this board or write on it from a chat or a terminal, see for-claude.md beside this file. -->`,
  );
  h = swap(h, /<meta name="apple-mobile-web-app-title"[^\n]*\n<meta name="mobile-web-app-capable"[^\n]*\n<link rel="icon"[^\n]*\n/, "");
  h = swap(h, /<link rel="stylesheet" href="\/app\.css">/, `<link rel="stylesheet" href="app.css">`);
  h = swap(h, /<p id="none" hidden><\/p>/, `<p id="none">Opening the board</p>`);
  h = swap(
    h,
    /<script type="module" src="\/app\.js"><\/script>/,
    `<div id="shell"><claude-people></claude-people><claude-comment></claude-comment><claude-share></claude-share></div>\n<script type="module" src="app.js"></script>`,
  );
  writeFileSync(join(out, "index.html"), h);
  copyFileSync(join(WEB, "claude/for-claude.md"), join(out, "for-claude.md"));
  return ["index.html", "app.js", "app.css", "for-claude.md"].map((f) => join(out, f));
}
/** what the page may use there: its own boards, Claude, pictures, who is reading, what they have open (for a Claude beside it), and all of the window */
export const MAY = {
  db: {
    rules: [
      { path: "", read: "view", write: "admin" },
      { path: "data/users/{self}", read: "interact", write: "interact" },
    ],
  },
  sample: { images: true },
  assets: {},
  user: {},
  room: {},
  ui: { claims: "all" },
};
if (import.meta.main) {
  const out = resolve(process.argv[2] ?? "");
  if (!process.argv[2]) throw new Error("bun src/pack.ts <folder>");
  console.log((await pack(out)).join("\n") + "\n\nIt may use: " + JSON.stringify(MAY));
}
