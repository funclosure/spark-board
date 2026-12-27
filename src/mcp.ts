// The board's tools (tools.ts) for a Claude started on this Mac. One board, named by whoever started it.
// It speaks MCP over stdin and stdout, one JSON message per line.
import { readFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { put } from "./act.ts";
import { config, kindOf, load, pictureFile, quote, type Who } from "./store.ts";
import { named, TOOLS, use, type Desk } from "./tools.ts";

export async function mcp(name: string, who: Who) {
  const desk: Desk = {
    board: () => load(name).board,
    people: config().people,
    by: who.by,
    quote,
    put: (lines, under) => put(name, lines, who, { under, shut: true }),
  };
  const run = async (tool: string, a: any): Promise<object> => {
    if (tool === "look") {
      const { look } = await import("./look.ts"),
        out = join(tmpdir(), `board-look-${process.pid}.png`);
      await look(name, { at: a?.name ? named(desk.board(), String(a.name)) : undefined, out });
      const data = readFileSync(out).toString("base64");
      unlinkSync(out);
      return { content: [{ type: "image", data, mimeType: "image/png" }] };
    }
    const { text, picture, bad } = await use(desk, tool, a),
      said = (t: string) => ({ content: [{ type: "text", text: t }], ...(bad && { isError: true }) });
    if (!picture) return said(text);
    // (what it is, its first bytes say; a name given to it long ago may not)
    const bytes = readFileSync(pictureFile(name, picture)),
      kind = kindOf(bytes);
    if (!kind || bytes.length > 3_600_000)
      return said(
        `${text}\n(the picture itself is ${kind ? "too large" : "of a kind you can't be shown"}: say so, if it matters to your answer)`,
      );
    return {
      content: [
        { type: "text", text },
        { type: "image", data: bytes.toString("base64"), mimeType: `image/${kind === "jpg" ? "jpeg" : kind}` },
      ],
    };
  };
  const send = (id: unknown, v: object) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id, ...v }) + "\n");
  for await (const line of console) {
    let m: any;
    try {
      m = JSON.parse(line);
    } catch {
      continue;
    }
    if (m.id === undefined) continue;
    if (m.method === "initialize")
      send(m.id, {
        result: {
          protocolVersion: m.params?.protocolVersion ?? "2025-06-18",
          capabilities: { tools: {} },
          serverInfo: { name: "board", version: "1" },
        },
      });
    else if (m.method === "tools/list") send(m.id, { result: { tools: TOOLS } });
    else if (m.method === "ping") send(m.id, { result: {} });
    else if (m.method === "tools/call") {
      try {
        send(m.id, { result: await run(m.params?.name, m.params?.arguments) });
      } catch (e: any) {
        send(m.id, { result: { content: [{ type: "text", text: "✗ " + e.message }], isError: true } });
      }
    } else send(m.id, { error: { code: -32601, message: "not here" } });
  }
}
