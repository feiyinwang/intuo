import assert from "node:assert/strict";
import { test } from "node:test";
import { launch } from "../../tools/page.ts";

test("a dialog stays on Enter, closes with its button, Escape and a click beside it, and shows its tip above itself", async (t) => {
  const app = await launch({ "One.md": "- an idea\n" });
  t.after(() => app.close());
  await app.start("/?note=One.md");
  const { page } = app;
  const dialog = page.getByRole("dialog", { name: "Share card" });
  const open = async () => {
    await app.cards.first().hover();
    await app.cards.first().getByRole("button", { name: "Share card" }).click();
    await page.locator(".share-go").waitFor();
  };
  await open();
  await page.keyboard.press("Enter");
  assert.equal(await dialog.count(), 1, "Enter closes nothing");
  await dialog.getByRole("button", { name: "Close" }).hover();
  const tip = page.locator(".tip", { hasText: "Close" });
  await tip.waitFor();
  assert.ok(await tip.evaluate((one) => one.matches(":popover-open")), "the words lie under the dialog");
  await dialog.getByRole("button", { name: "Close" }).click();
  await dialog.waitFor({ state: "detached" });
  await open();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await open();
  await page.mouse.click(4, 4);
  await dialog.waitFor({ state: "detached" });
});
