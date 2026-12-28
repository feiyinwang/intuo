import assert from "node:assert/strict";
import { test } from "node:test";
import type { ElementHandle, Page } from "playwright-core";
import { launch, placeOf } from "../../tools/page.ts";

/** Presses everything that can be pressed, lets go beside it, and names what did not give way to 97% within 160 ms. */
async function stiff(page: Page): Promise<string[]> {
  const found: string[] = [];
  const all = page.locator("button:visible:enabled, .pressable:visible");
  for (const one of (await all.elementHandles()) as ElementHandle<HTMLElement>[]) {
    const place = await one.boundingBox();
    if (!place) continue;
    await page.mouse.move(place.x + place.width / 2, place.y + place.height / 2);
    if (!(await one.evaluate((one) => one.matches(":hover")))) continue;
    await page.mouse.down();
    const [name, size, time] = await one.evaluate(async (one) => {
      const moving = one.getAnimations().filter((each) => each instanceof CSSTransition && each.transitionProperty === "transform");
      const time = moving[0]?.effect?.getTiming().duration;
      for (const each of moving) each.finish();
      return [one.getAttribute("aria-label") ?? one.textContent, new DOMMatrix(getComputedStyle(one).transform).a, time] as const;
    });
    if (size !== 0.97 || time !== 160) found.push(`${name}: ${size} in ${time} ms`);
    await page.mouse.move(2, 2);
    await page.mouse.up();
  }
  return found;
}

test("every button gives way when it is pressed, and stands still for people who want less movement", async (t) => {
  const app = await launch({ "One.md": "- an idea\n\t- more\n- another\n\t- [[Two]]\n", "Two.md": "- [[One]]\n" });
  t.after(() => app.close());
  const { page } = app;
  page.setDefaultTimeout(5000);
  await app.start("/?note=One.md");
  await app.cards.first().waitFor();
  await page.getByRole("button", { name: "Sidebar", exact: true }).click();
  await page.getByRole("button", { name: "Side panel", exact: true }).click();
  await page.locator(".calendar-day").first().waitFor();
  assert.deepEqual(await stiff(page), []);
  await app.cards.first().click();
  await page.locator(".open-tools").waitFor();
  assert.deepEqual(await stiff(page), []);
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+Shift+m");
  await page.locator(".map[data-mode] .idea").first().waitFor();
  assert.deepEqual(await stiff(page), []);
  const idea = await placeOf(page.locator(".map-queue .idea").first());
  await page.mouse.move(idea.x + 30, idea.y + 30);
  await page.mouse.down();
  await page.waitForFunction(() => new DOMMatrix(getComputedStyle(document.querySelector(".map-queue .idea-front")!).transform).a === 0.97);
  await page.mouse.up();
  await page.keyboard.press("ControlOrMeta+o");
  await page.locator(".picker-row").first().waitFor();
  assert.deepEqual(await stiff(page), []);
  await page.keyboard.press("Escape");
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.match((await stiff(page))[0]!, /: 1 in/);
});
