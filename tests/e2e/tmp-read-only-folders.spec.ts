import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { appPathsFor } from "../../src/core/paths";
import * as m from "../../src/shared/i18n/messages.generated";
import { scratchDir } from "../helpers/scratchDirs";
import { seedKeptFiles } from "./keptFilesFixtures";
import { launchApp } from "./launch";
import { resizeWindow } from "./layout";
import { regionShot } from "./pictures";
import { settingRow } from "./settings";
import { pressKey, pressWindowKey } from "./windowKeys";

const root = (...args: string[]) => execFileSync("sudo", ["-n", ...args], { stdio: "pipe" });

function tree(dir: string, base = dir): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const at = join(dir, name);
    return lstatSync(at).isDirectory() ? tree(at, base) : [at.slice(base.length + 1)];
  });
}

test("read-only folders in what Settings deletes", async () => {
  test.setTimeout(300_000);
  const info = test.info();
  const shot = (name: string) => info.outputPath("evidence", `${name}.png`);
  const userDataDir = scratchDir("infinitary-read-only-");
  const paths = appPathsFor(userDataDir);
  const now = Date.now();
  const seed = (keys: string[]) => {
    seedKeptFiles(
      userDataDir,
      keys.map((key) => ({ key, closedAt: now - 86_400_000, evidenceBytes: 6000, keptAt: Date.now() })),
    );
    for (const key of keys) {
      const modules = join(paths.keptFilesDir, key, "modules");
      mkdirSync(modules);
      writeFileSync(join(modules, "rivet.js"), "module.exports = 48;\n");
    }
    return keys.map((key) => join(paths.keptFilesDir, key, "modules"));
  };
  const inTrash = () => tree(paths.worktreeTrashDir).map((file) => file.replace(/-[0-9a-f]{8}\//, "-<id>/"));
  const clean = (text: string | null) => (text ?? "").replaceAll(userDataDir, "<app data>").replace(/-[0-9a-f]{8}\//g, "-<id>/");
  const facts: Record<string, unknown> = { uid: process.getuid?.() };
  try {
    // A retired copy an earlier run could not delete: its module cache is read-only.
    const cache = join(paths.worktreeTrashDir, "copy-1-0a1b2c3d", "go", "rivet@v1.2.0");
    mkdirSync(cache, { recursive: true });
    writeFileSync(join(cache, "rivet.go"), "package rivet\n");
    chmodSync(cache, 0o555);
    const [readOnly] = seed(["HUL-1", "HUL-2"]);
    if (readOnly) chmodSync(readOnly, 0o555);
    const first = await launchApp({ userDataDir, withMockProvider: true });
    const remove = async (page: typeof first.page) => {
      const kept = settingRow(page, "kept-working-files");
      await pressKey(kept.getByRole("button", { name: m.settingsGeneralKeptFilesRemove() }), "Enter");
      await pressKey(
        kept.getByRole("button", { name: m.settingsGeneralKeptFilesRemoveConfirm() }),
        "Enter",
      );
      await expect(kept.locator("[data-kept-files-question]")).toHaveCount(0);
      return kept;
    };
    try {
      const { app, page } = first;
      await resizeWindow(app, page, { width: 1280, height: 800 });
      await page.waitForTimeout(3000);
      facts.trashAfterStart = inTrash();
      await pressWindowKey(app, ",", ["meta"]);
      const kept = settingRow(page, "kept-working-files");
      await expect(kept).toContainText("2 tasks");
      await regionShot(kept, shot("1-kept-row-before-remove"));
      await remove(page);
      await page.waitForTimeout(1500);
      await regionShot(kept, shot("2-kept-row-after-remove-read-only"));
      facts.readOnlyRemove = { row: clean(await kept.textContent()), trash: inTrash() };
    } finally {
      await first.close();
    }
    const [foreign] = seed(["HUL-3", "HUL-4"]);
    if (foreign) root("chown", "-R", "root:root", foreign);
    const second = await launchApp({ userDataDir, withMockProvider: true });
    try {
      const { app, page } = second;
      await resizeWindow(app, page, { width: 1280, height: 800 });
      await page.waitForTimeout(3000);
      facts.trashAfterSecondStart = inTrash();
      await pressWindowKey(app, ",", ["meta"]);
      const kept = await remove(page);
      await page.waitForTimeout(1500);
      await regionShot(kept, shot("3-kept-row-after-remove-other-account"));
      facts.otherAccountRemove = { row: clean(await kept.textContent()), trash: inTrash() };
      const purge = settingRow(page, "purge-task-data");
      await purge.scrollIntoViewIfNeeded();
      await pressKey(purge.getByRole("button", { name: m.settingsGeneralPurgeButton() }), "Enter");
      await pressKey(purge.getByRole("button", { name: m.settingsGeneralPurgeConfirm() }), "Enter");
      await expect(purge).toContainText(/did not complete|purged/);
      await regionShot(purge, shot("4-purge-row-other-account"));
      facts.otherAccountPurge = { row: clean(await purge.textContent()), trash: inTrash() };
      root("chown", "-R", `${process.getuid?.()}`, paths.worktreeTrashDir);
      await pressKey(purge.getByRole("button", { name: m.settingsGeneralPurgeButton() }), "Enter");
      await pressKey(purge.getByRole("button", { name: m.settingsGeneralPurgeConfirm() }), "Enter");
      await expect(purge).toContainText("purged.");
      await page.waitForTimeout(1500);
      await regionShot(purge, shot("5-purge-row-once-mine-again"));
      facts.onceMineAgain = { row: clean(await purge.textContent()), trash: inTrash() };
    } finally {
      await second.close();
    }
  } finally {
    try {
      root("chown", "-R", `${process.getuid?.()}`, userDataDir);
      root("chmod", "-R", "u+rwX", userDataDir);
    } catch (caught) {
      facts.sudo = String(caught);
    }
    mkdirSync(info.outputPath("evidence"), { recursive: true });
    writeFileSync(info.outputPath("evidence", "facts.json"), JSON.stringify(facts, null, 2));
  }
});
