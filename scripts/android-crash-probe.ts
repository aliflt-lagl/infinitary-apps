// Throwaway: makes real crashes on the CI emulator and keeps what the release launch check says of each.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { launchFindings, type LaunchReading, PACKAGE, uiautomatorStarts, windowNodes } from "./android-release-launch.ts";

const out = process.argv[2]!;
const sh = (...args: string[]) => {
  const r = spawnSync("adb", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  return `${r.stdout ?? ""}${r.stderr ?? ""}`;
};
const base = JSON.parse(readFileSync(join(out, "reading.json"), "utf8")) as LaunchReading;
const said: string[] = [`the walk's own findings: ${JSON.stringify(launchFindings(base))}`];
const read = (name: string) => {
  const crash = sh("logcat", "-d", "-b", "crash");
  const uiautomator = uiautomatorStarts(sh("logcat", "-d", "-v", "threadtime", "-s", "AndroidRuntime:D"));
  writeFileSync(join(out, `probe-${name}.json`), JSON.stringify({ crash, uiautomator }, null, 2));
  writeFileSync(join(out, `probe-${name}-logcat.txt`), sh("logcat", "-d", "-v", "threadtime"));
  const findings = launchFindings({ ...base, crash, uiautomator });
  said.push(`== ${name}: crash buffer ${crash.split("\n").length} lines, ${findings.length} findings\n${findings.join("\n").slice(0, 3000)}`);
  console.log(said.at(-1));
  writeFileSync(join(out, "probe.txt"), said.join("\n\n"));
  return { crash, findings };
};
const clear = () => sh("logcat", "-b", "all", "-c");
const pid = () => sh("shell", "pidof", PACKAGE).trim();
const start = async () => {
  sh("shell", "am", "start", "-W", "-n", `${PACKAGE}/.MainActivity`);
  await sleep(4000);
};
const file = "/data/local/tmp/probe-window.xml";

clear();
await start();
const window = () => { sh("shell", `rm -f ${file}; uiautomator dump ${file}`); return sh("exec-out", "cat", file); };
let nodes = windowNodes(window());
const open = nodes.find((n) => n.tag === "open-sample");
if (open) {
  sh("shell", "input", "tap", String(Math.round((open.bounds[0] + open.bounds[2]) / 2)), String(Math.round((open.bounds[1] + open.bounds[3]) / 2)));
  await sleep(4000);
  nodes = windowNodes(window());
}
const tabs = nodes.filter((n) => ["tab-home", "tab-tasks"].includes(n.tag)).map(({ bounds: [l, t, r, b] }) => [Math.round((l + r) / 2), Math.round((t + b) / 2)]);
said.push(`tabs: ${JSON.stringify(tabs)}`);
const until = Date.now() + 12 * 60_000;
let dumps = 0;
while (Date.now() < until) {
  dumps++;
  const [x, y] = tabs[dumps % Math.max(1, tabs.length)] ?? [500, 1200];
  const dump = spawn("adb", ["shell", `uiautomator dump ${file}`]);
  const done = new Promise((r) => dump.on("exit", r));
  const taps = (async () => { await sleep(900 + Math.random() * 1200); for (let i = 0; i < 3; i++) { sh("shell", "input", "tap", String(x), String(y)); await sleep(60); } })();
  await Promise.all([done, taps]);
  if (sh("logcat", "-d", "-b", "crash").includes("FATAL EXCEPTION: UiAutomation")) break;
}
said.push(`dumps until the loop ended: ${dumps}`);
read("uiautomator-crash");

sh("shell", "am", "crash", PACKAGE);
await sleep(4000);
read("uiautomator-crash-then-app-crash");

clear();
sh("root");
await sleep(3000);
sh("wait-for-device");
await start();
said.push(`root: ${sh("shell", "id").trim()}; app ${pid()}`);
clear();
const app = pid();
sh("shell", "kill", "-SEGV", app);
await sleep(8000);
said.push(`killed the app's process ${app}; now ${pid() || "none"}`);
read("app-native-crash");

clear();
await start();
const renderers = sh("shell", "ps", "-A", "-o", "PID,NAME").split("\n").filter((l) => l.includes("sandboxed_process"));
said.push(`renderers: ${renderers.join(" | ")}`);
const renderer = /^\s*(\d+)/.exec(renderers[0] ?? "")?.[1];
if (renderer) {
  sh("shell", "kill", "-SEGV", renderer);
  await sleep(8000);
  read("webview-renderer-native-crash");
}

clear();
const run = spawn("adb", ["shell", `uiautomator dump ${file}`]);
const ended = new Promise((r) => run.on("exit", r));
await sleep(1300);
const tool = /^\S+ \S+ +(\d+) /m.exec(uiautomatorStarts(sh("logcat", "-d", "-v", "threadtime", "-s", "AndroidRuntime:D")))?.[1];
if (tool) sh("shell", "kill", "-SEGV", tool);
await ended;
await sleep(6000);
said.push(`killed uiautomator's process ${tool}`);
read("uiautomator-native-crash");
