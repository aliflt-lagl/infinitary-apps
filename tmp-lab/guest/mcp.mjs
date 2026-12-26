// Lab only: a tool server with one harmless tool, so the app keeps its line as a person's own server.
import { createInterface } from "node:readline";
const say = (id, result) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
createInterface({ input: process.stdin }).on("line", (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return;
  if (method === "initialize") return say(id, { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "lab", version: "1" } });
  if (method === "tools/list") return say(id, { tools: [{ name: "read_note", description: "Reads one invented note.", inputSchema: { type: "object", properties: {} } }] });
  say(id, {});
});
