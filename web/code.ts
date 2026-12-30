// Code in its colours: what it says of itself, what is a word of the language, what is only text. A few rules for many languages, and where
// they don't know one, the code stays as it is.

const words = (s: string) => new Set(s.split(" ")),
  C = "break case continue default do else for goto if return switch while true false null",
  JS = `${C} as async await catch class const debugger delete enum export extends finally from function get implements import in instanceof interface let new of private protected public readonly satisfies set static super this throw try type typeof undefined var void yield`,
  WORDS: Record<string, Set<string>> = {
    js: words(JS),
    py: words(
      "and as assert async await break class continue def del elif else except finally for from global if import in is lambda match nonlocal not or pass raise return try while with yield True False None self",
    ),
    swift: words(
      `${C} actor any as associatedtype async await catch class defer deinit enum extension fallthrough fileprivate final func guard import in init inout internal is lazy let mutating nil open operator override private protocol public repeat rethrows self Self some static struct subscript super throw throws try typealias var weak where`,
    ),
    go: words(`${C} chan const defer fallthrough func go import interface iota map nil package range select struct type var`),
    rs: words(
      `${C} as async await const crate dyn enum extern fn impl in let loop match mod move mut pub ref self Self static struct super trait type unsafe use where`,
    ),
    java: words(
      `${C} abstract as assert boolean byte catch char class companion const data double enum extends final finally float fun implements import in instanceof int interface internal is lateinit let long namespace native new object open override package private protected public record sealed short static struct super suspend this throw throws try typealias using val var virtual void volatile when where`,
    ),
    c: words(
      `${C} auto bool catch char class const constexpr delete double enum explicit extern float friend inline int long mutable namespace new nullptr operator override private protected public register short signed sizeof static struct template this throw try typedef typename union unsigned using virtual void volatile`,
    ),
    rb: words(
      "alias and begin break case class def do else elsif end ensure false for if in module next nil not or redo require rescue retry return self super then true undef unless until when while yield",
    ),
    sh: words("case do done elif else esac exit export fi for function if in local return set shift then trap unset until while"),
    sql: words(
      "add all alter and as asc begin between by case commit constraint create cross default delete desc distinct drop else end exists foreign from full group having in index inner insert into is join key left like limit not null offset on or order outer primary references returning right rollback select set table then union unique update values view when where with",
    ),
    json: words("true false null"),
  },
  SAME: Record<string, string> = {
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
    lua: "lua",
  },
  /** how it says that something is only a remark */ REMARK: Record<string, string> = {
    py: "#.*",
    rb: "#.*",
    sh: "(?<![^\\s;])#.*",
    json: "(?<!\\S)(?:#|\\/\\/).*",
    sql: "--.*|\\/\\*[\\s\\S]*?\\*\\/",
    lua: "--.*",
    css: "\\/\\*[\\s\\S]*?\\*\\/",
    html: "<!--[\\s\\S]*?-->",
  },
  REST = "\\/\\/.*|\\/\\*[\\s\\S]*?\\*\\/",
  TEXT = '"""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'|"(?:\\\\.|[^"\\\\\\n])*"',
  /** (in these a single ' is a letter, or the name of a lifetime) */ LETTER = new Set(["rs", "c", "java", "swift", "go"]),
  made = new Map<string, RegExp>();

/** Each line of it, as HTML. `esc` makes text safe, and all of it goes through there. */
export function painted(text: string, lang: string, esc: (s: string) => string): string[] {
  const l = SAME[lang] ?? lang,
    own = WORDS[l];
  if (!own && !REMARK[l]) return text.split("\n").map(esc);
  let re = made.get(l);
  if (!re)
    made.set(
      l,
      (re = new RegExp(
        `(${REMARK[l] ?? REST})|(${TEXT}|${LETTER.has(l) ? "'(?:\\\\.|[^'\\\\\\n])'" : "'(?:\\\\.|[^'\\\\\\n])*'"}${/^(js|go)$/.test(l) ? "|`(?:\\\\.|[^`\\\\])*`" : ""})|([\\p{L}_$][\\p{L}\\p{N}_$]*)|(\\d[\\w.]*)`,
        "gu",
      )),
    );
  const out = [""],
    put = (s: string, of = "") => {
      // (what goes over several lines is closed and begun again at each)
      for (const [i, x] of s.split("\n").entries()) {
        if (i) out.push("");
        if (x) out[out.length - 1] += of ? `<span class="${of}">${esc(x)}</span>` : esc(x);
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
