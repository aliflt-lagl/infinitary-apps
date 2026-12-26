import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { openDatabase } from "../../src/core/storage/db";
import { SettingsStore } from "../../src/core/storage/settingsStore";
import { seedTask } from "../../src/core/tasks/seedTask";
import { TaskService } from "../../src/core/tasks/taskService";
import { setCurrentLanguage } from "../../src/shared/i18n/current";
import "../helpers/everyLanguage";
import { scratchDir } from "../helpers/scratchDirs";
import { launchApp } from "./launch";
import { resizeWindow } from "./layout";
import { regionShot } from "./pictures";
import { expandDock, openGroup, openRecord, recordCard } from "./rails";

/** Throwaway: photographs the task record's attention line in four languages. */
const TAGS = ["en", "de", "ja", "ar"];

for (const tag of TAGS)
  test(`the record's attention line in ${tag}`, async () => {
    test.setTimeout(240_000);
    const out = test.info().outputPath("evidence");
    mkdirSync(out, { recursive: true });
    const userDataDir = scratchDir("infinitary-attention-");
    const db = openDatabase(userDataDir);
    new SettingsStore(db).setAppearance({ theme: "dark", language: tag });
    const tasks = new TaskService({ db, strict: true, now: () => Date.now() });
    seedTask(tasks, {
      id: "count-stores",
      title: "Count the stores",
      intent: { goal: "Count every barrel.", userWords: "Count the stores." },
      status: "running",
    });
    tasks.turns.recordTurnFailure("count-stores", "zzz");
    tasks.close("count-stores", { status: "dropped", reason: "failed", actor: "host" });
    seedTask(tasks, {
      id: "chart-harbour",
      title: "Chart the harbour",
      intent: { goal: "Chart it before the spring tide.", userWords: "Chart the harbour." },
      startPolicy: "on-request",
      status: "queued",
    });
    seedTask(tasks, {
      id: "rig-mast",
      title: "Rig the mast",
      intent: { goal: "Rig it once the harbour is charted.", userWords: "Rig the mast." },
      startPolicy: "on-request",
      blockedBy: ["chart-harbour"],
      status: "queued",
    });
    const keys = Object.fromEntries(
      ["count-stores", "chart-harbour", "rig-mast"].map((id) => [id, tasks.get(id)?.key ?? id]),
    );
    db.close();
    setCurrentLanguage(tag);
    const launched = await launchApp({ userDataDir, withMockProvider: true, deviceScaleFactor: 2 });
    const { app, page } = launched;
    const words: string[] = [];
    try {
      await resizeWindow(app, page, { width: 1280, height: 800 });
      await expect(page.locator("html")).toHaveAttribute("lang", tag);
      await expandDock(page, "now");
      for (const group of ["backlog", "landed"] as const)
        await openGroup(page, group).catch(() => {});
      for (const [id, key] of Object.entries(keys)) {
        const opened = await openRecord(page, key, id).then(
          () => true,
          async (error) => {
            words.push(`${id}: not opened: ${String(error).slice(0, 300)}`);
            await page.screenshot({ path: join(out, `${tag}-${id}-window.png`) });
            return false;
          },
        );
        if (!opened) continue;
        await page.waitForTimeout(800);
        words.push(`${id}: ${(await recordCard(page).innerText()).replace(/\s+/g, " ").slice(0, 400)}`);
        await regionShot(recordCard(page), join(out, `${tag}-${id}.png`));
      }
    } finally {
      setCurrentLanguage("en");
      writeFileSync(join(out, `words-${tag}.txt`), `${words.join("\n")}\n`);
      await launched.close();
    }
  });
