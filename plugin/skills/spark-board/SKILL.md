---
name: spark-board
description: Makes a Spark Board, a thinking board that a person and Claude share, kept as a private Claude Artifact in the person's own account. It is a mind map of short thoughts, drawings and small working pages that lays itself out, where what matters most stands highest, and Claude is in it - drop a spark anywhere and it answers right there. Use it when someone asks for a spark board, a thinking board, a mind map or a brainstorming canvas; says "let's think this through", "map this out" or "put it on a board" about something with open questions or rival options; or gives you a Spark Board they already have, to read it, add to it or bring it up to date. Not for a plain answer, a to-do list, or a chart of numbers.
---

# Spark Board

A map of short thoughts that a person and Claude keep together. It shows what stands now, not the conversation: questions, options, reasons, decisions, things to try. The person watches it grow, drops sparks on it, and Claude takes them up on the map.

- **They have none yet:** make one, below.
- **They have one** (an artifact called Spark Board, or one with `for-claude.md` beside its page): go to "Work on one".
- **You have no tool that makes artifacts,** or they want it on their own computer: go to "On their own computer".

## Make one

The page is ready in `${CLAUDE_SKILL_DIR}/page`: `index.html`, `app.js`, `app.css` and `for-claude.md`. Use it as it is. Don't write your own, and if your tools offer a whiteboard or another ready kind of artifact, this page is still the one they asked for.

1. **Create the artifact** with the tool that takes files from disk: all four files, at the top level, under these names. Title: `Spark Board`, or what they call it. Icon: `map`. You didn't write these files, so look at them first, as with anything you are about to put online. `app.js` is long: read it in parts. It is built from `src/` and `web/` in the repository this skill came from, and not minified. If none of your tools takes files from disk, say so and stop: the page is far too long to type out.
2. **Declare what the page may use.** This is all of it, and without `db` it can't keep anything:

   ```json
   {
     "db": { "rules": [
       { "path": "", "read": "view", "write": "admin" },
       { "path": "data/users/{self}", "read": "interact", "write": "interact" }
     ] },
     "sample": { "images": true },
     "assets": {}, "user": {}, "room": {}, "ui": { "claims": "all" }
   }
   ```

   `db` keeps the boards, `sample` is Claude in the page, `assets` holds photos, `user` and `room` say who is there and what they have in front of them, `ui` gives the map the whole window. A note that the artifact gets no preview picture is fine.
3. **Put the first thoughts on it**, both documents in one write. `<name>` is short, in plain letters, digits and hyphens: `roof-garden`.

   - `boards/<name>`: `{ "name": "<name>" }`. With it the plain link opens this board.
   - `boards/<name>/in/first`: `{ "by": "claude", "lines": "…" }`, in the board's language. The page puts the lines on the map when it is first opened, so you can't check them before that: read them over once more yourself. Afterwards `told` in the same document says what came of each.
4. **Tell them,** in two or three sentences: the link; that only they can see it; that **+ Spark** (or the C key) drops a thought anywhere and Claude answers right there, on their own Claude usage, after asking once; and, only if your tools say that you are woken by them, that comments sent to Claude on the page reach this chat.

### What a good first board looks like

Read `${CLAUDE_SKILL_DIR}/page/for-claude.md` for the language before you write. Then:

- One thing in the middle, with `!!!`: what this is about, in a few words. Three to five branches. Ten to twenty lines are plenty.
- Take it from what they told you. A question they left open is an `ask`; something you suppose is said as a guess, never as a fact. What you can look up quickly, look up, and give the source (` | https://…`); what you know only from memory, say so after the ` // `.
- About eight words a line, the rest after ` // `.
- At least one drawing, on the branch it says best. People take in a picture at a glance, and a list of words hardly ever.
- One question only they can answer, with `@you` at its end: the one whose answer moves the map furthest. That is often not the question they came with, but the one that would settle it.

```
!!! [garden] A garden on the roof // Sixty square metres, sixth floor.
  !! [herbs] Herbs first // They forgive a beginner and are ready in weeks.
    for Light boxes need no permit
  !! ask [water] Who waters it in August? @you // Everyone is away for the same two weeks.
    [drip] A drip line on a timer
      ```svg 220x92
      <svg viewBox="0 0 220 92" fill="none" stroke="var(--soft)" stroke-width="1.6"><path d="M20 24H200M80 24v10M140 24v10" stroke="var(--accent)"/><path d="M64 60h32l-4 22H68zM124 60h32l-4 22h-24z"/><text x="150" y="16" font-size="12" fill="var(--soft)" stroke="none">twice a day</text></svg>
      ```
    [neighbours] A rota with the neighbours
  ! ask [wind] How much wind does it get?
```

If they gave you nothing to go on, make the board with one line that asks what is on their mind. Don't fill it with an example.

## Work on one

Everything you need is in `for-claude.md`, beside the page or here in `${CLAUDE_SKILL_DIR}/page/for-claude.md`. In short: read `words` in `boards/<name>`; write a new document at `boards/<name>/in/<any new id>`; never touch `log`. Read your document again to see in `told` what came of each line. It is taken in while the page is open, or when it is next opened: say so if nobody has it open.

**Bring one up to date:** publish the four files over it, with its present version as the base. The boards are in its database and stay. Compare the declaration with the one above.

## On their own computer

The same board as a page on their machine, with a command for you. It needs [Bun](https://bun.sh) and the whole repository, https://github.com/funclosure/spark-board, which isn't part of this skill. Ask before you clone it, then run `bun install` in it once. The command is `bin/board` there, below just `board`.

- `board help` has the whole language on one page. Read it before the first write.
- `board` says where things stand, `board write` puts thoughts down, `board open` starts the page (only on that machine, port 4500), `board wait` waits for a spark.
- Boards lie in `~/.local/share/board/`. When someone leaves a spark and no session is waiting, the page starts the installed `claude` for it, on their login, with the board's own tools and nothing else. `{"answer": false}` in `config.json` there turns that off. Tell them so before you open the page for the first time.
