// Lab only (#1637). node cdp.mjs <port> eval '<expr>' | shot <file> | insert '<selector>' '<text>' | targets
import { writeFileSync } from "node:fs";
const [port, cmd, arg, arg2] = process.argv.slice(2);
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
if (cmd === "targets") { console.log(JSON.stringify(targets.map(t => ({ type: t.type, title: t.title, url: t.url })))); process.exit(0); }
const pages = targets.filter(t => t.type === "page" && !t.url.startsWith("devtools"));
const page = pages.find(t => /index\.html|app:|file:/.test(t.url)) ?? pages[0] ?? targets[0];
const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } };
await new Promise(r => ws.onopen = r);
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
if (cmd === "eval") console.log(JSON.stringify(await evaluate(arg)));
else if (cmd === "shot") { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(arg, Buffer.from(r.result.data, "base64")); console.log("saved", arg); }
else if (cmd === "insert") {
  const ok = await evaluate(`(() => { const e = document.querySelector(${JSON.stringify(arg)}); if (!e) return false; e.focus(); return true; })()`);
  if (ok) await send("Input.insertText", { text: arg2 });
  console.log(ok ? "typed into " + arg : "no element " + arg);
}
ws.close(); process.exit(0);
