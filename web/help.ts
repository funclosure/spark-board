/** The keys and the marks, on one card: `?`, or from the menu, where a phone finds the marks. */
const KEYS: [string, string][] = [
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
    ["Pause it, one step", "Space ← →"],
  ],
  mark = (of: string) => `<span class="${of}"><i class="g"></i></span>`,
  sign = (of: string, s: string) => `<span class="${of}"><i class="g">${s}</i></span>`,
  MARKS: [string, string][] = [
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
    [`<b class="row1"><i></i><i></i><i></i></b>`, "Small thoughts: tap to open"],
  ];
export const help = () =>
  `<section class="by-key"><h2>Keys</h2>${KEYS.map(
    ([what, k]) =>
      `<p>${what}<span>${k
        .split(" ")
        .map((x) => `<kbd>${x}</kbd>`)
        .join("")}</span></p>`,
  ).join("")}</section>` +
  `<section><h2>Marks</h2>${MARKS.map(([m, what]) => `<p><em aria-hidden="true">${m}</em>${what}</p>`).join("")}<p class="sum">Blue wants your eye, green is decided.</p></section>`;
