<picture>
  <source media="(prefers-color-scheme: dark)" srcset="art/icon-dark.svg">
  <img src="art/icon-light.svg" width="96" alt="A black spark, and three blue pieces flying off it">
</picture>

# Spark Board

**A board you and Claude think on together.**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="art/board-dark.png">
  <img src="art/board-light.png" alt="A mind map called A garden on the roof, on a ground of dots. Around it: herbs to begin with, a place to sit and the wind, each with a small drawing, and one question for the person: who waters it in August?">
</picture>

It is a mind map that lays itself out. What matters most stands highest, and the ground rises under it. You read it in ten seconds, and tap for the rest.

- **Drop a spark anywhere.** Claude takes it up right there, on the map: an answer, a drawing, or a small working page to try.
- **It shows what stands now,** not the conversation. What was said on the way goes behind the thing it was about, one tap away.
- **A branch that grows big gets a page,** a map of its own. One line stays behind and opens it.
- **It asks you** only what you alone can say, and waits.
- **It knows who you mean.** Give a board a list of people, places or terms, by hand or from a page Claude reads for you. Type `@` to name one, and the map shows the face and the name.
- **It's good to learn on.** Notes point at the lines of a piece of code, a tap on a line asks about that one, and a question can let you guess before it tells.
- **It's yours.** Your board is a private artifact in your own Claude account. Nobody else sees it unless you share it.

## Get one

**In Claude Code**

```
/plugin marketplace add funclosure/spark-board
/plugin install spark-board@spark-board
```

**In the Claude app or on claude.ai:** Customize → Plugins → Add marketplace, and enter `funclosure/spark-board`.

Then ask for it:

> Make me a spark board about where to go this summer

> Put what we just talked about on a spark board

Claude gives you a link. Open it, on your phone too. The first one takes Claude about two minutes, because it reads the whole page before it puts it online.

You need a Claude plan that has artifacts. What Claude answers on the board counts towards your own usage; the page asks before the first time.

## On the board

| | |
|---|---|
| **+ Spark**, or `C` | drop a thought, a question, a photo or a drawing |
| tap a thing | read the rest, answer it, add to it |
| drag a thing | give it a place of its own |
| the name at the top left, or `P` | the pages of this board, and a new one |
| `N` | the next new thing |
| `R` | watch how the map came about |
| `?` | all keys and marks |

Claude in a chat or a terminal can read and write the same board. How, is in [for-claude.md](plugin/skills/spark-board/page/for-claude.md), which lies beside every board.

## On your own computer

The same board, with its files on your own disk and a command for your agents. It needs [Bun](https://bun.sh).

```bash
git clone https://github.com/funclosure/spark-board && cd spark-board
bun install
bin/board help      # the whole language, on one page
bin/board open      # the page, on http://localhost:4500
```

Boards lie in `~/.local/share/board/`. When you leave a spark there and no session is waiting for it, the page starts the `claude` you have installed to answer it. That Claude has the board's tools and nothing else: no shell, no files, no web. To turn it off, put `{"answer": false}` in `~/.local/share/board/config.json`.

## Good to know

- Each board is for one person and Claude, so far. On an artifact you share, others can look.
- On an artifact, Claude answers while the page is open.
- The page reads a board's whole history each time it opens. Hundreds of changes are fine; thousands haven't been tried on an artifact.
- Made and tested on macOS, in Chromium and WebKit. Linux and Windows are untried.

## How it works

A board is a log that is only ever added to; the map, the words and the history all follow from it. The layout reckons with the letters and never measures the screen, so everyone sees the same map.

```
plugin/     what you install: the skill, and the page ready-built
web/        the page. web/claude/ is what differs when it lives in an artifact
src/        what a board is: the log, the language, what stands out, where things go
bin/board   the command
test/       bun test test/unit is quick; test/all.sh runs everything, in both browsers, in about a minute
```

Little pages on a board are never trusted: each runs in a sandbox, without a network and without a way to the board.

After a change in `web/` or `src/`, run `bun run pack`: it builds the page in `plugin/` anew, and a test makes sure of it.

## Licence

[MIT](LICENSE)
