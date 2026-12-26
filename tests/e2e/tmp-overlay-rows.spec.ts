import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { launchApp } from "./launch";
import { resizeWindow } from "./layout";
import { heroShot } from "./pictures";
import { MAC_ONLY_TAG } from "./tags";
import { commandSearch, keyboardSettings, pressWindowKey } from "./windowKeys";

const OUT = join(process.cwd(), "test-results", "overlay-rows-pictures");

test("pictures of the card overlay and call mute rows", { tag: MAC_ONLY_TAG }, async () => {
  test.setTimeout(240_000);
  const launched = await launchApp();
  try {
    const { app, page } = launched;
    await resizeWindow(app, page, { width: 1280, height: 900 });
    await pressWindowKey(app, "k", ["meta"]);
    const search = commandSearch(page);
    await search.field.fill("keyboard");
    await expect(search.row("settings.keyboard")).toBeVisible();
    await pressWindowKey(app, "Enter");
    await expect(search.dialog).toBeHidden();
    await expect(keyboardSettings(page).search).toBeFocused();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const overlay = page.locator('[data-setting="keyboard-card-overlay"]');
    const mute = page.locator('[data-setting="keyboard-call-mute"]');
    await expect(mute).toBeVisible();
    const wrapper = overlay.locator("..");
    const preset = page.locator('[data-setting="keyboard-preset"]');
    const searchBox = page.locator("[data-keyboard-search]");
    const measure = () =>
      page.evaluate(() => {
        const a = document.querySelector('[data-setting="keyboard-card-overlay"]');
        const b = document.querySelector('[data-setting="keyboard-call-mute"]');
        if (!a || !b) return null;
        return b.getBoundingClientRect().top - a.getBoundingClientRect().bottom;
      });
    const lines: string[] = [];
    for (const material of ["translucent", "opaque"] as const) {
      for (const state of ["before", "after"] as const) {
        const ready = async () => {
          await page.evaluate(
            ({ material, state }) => {
              document.documentElement.dataset.windowMaterial = material;
              const row = document.querySelector('[data-setting="keyboard-card-overlay"]');
              const box = row?.parentElement;
              if (!box) return;
              if (state === "before") {
                box.style.display = "block";
                box.style.gap = "";
              } else {
                box.style.display = "flex";
                box.style.flexDirection = "column";
              }
            },
            { material, state },
          );
          await page.waitForTimeout(300);
        };
        await ready();
        lines.push(`${material} ${state}: gap ${await measure()} px`);
        await heroShot(app, page, {
          region: wrapper,
          anchors: [preset, searchBox],
          name: `${material}-${state}`,
          dir: OUT,
          ready,
        });
      }
    }
    await page.evaluate(() => {
      document.documentElement.dataset.windowMaterial = "translucent";
      const box = document.querySelector('[data-setting="keyboard-card-overlay"]')?.parentElement;
      if (box) {
        box.style.display = "flex";
        box.style.flexDirection = "column";
      }
    });
    await heroShot(app, page, {
      region: wrapper,
      anchors: [preset],
      name: "card-overlay-rows-see-through",
      dir: OUT,
      ready: async () => {
        await page.evaluate(() => {
          document.documentElement.dataset.windowMaterial = "translucent";
        });
        await page.waitForTimeout(300);
      },
    });
    console.log(lines.join("\n"));
    // Fails on purpose so journeys.yml keeps test-results as an artifact.
    throw new Error(`Pictures taken:\n${lines.join("\n")}`);
  } finally {
    await launched.close();
  }
});
