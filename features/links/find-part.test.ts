import assert from "node:assert/strict";
import { test } from "node:test";
import { launch } from "../../tools/page.ts";
import { findPart } from "./find-part.ts";

const PLAN = "## Trip\n\n- Bike ^b1\n\n### Costs: food & beds\n\n## Later\n\n### Costs: food & beds\n\n- Train\n\t- window seat\n\t\t- on the left ^w1";

test("finds a name, a heading, and a heading under another", () => {
  const lines = PLAN.split("\n");
  assert.equal(findPart(lines, "^b1"), 2);
  assert.equal(findPart(lines, "costs food beds"), 4);
  assert.equal(findPart(lines, "Later#Costs food & beds"), 8);
  assert.equal(findPart(lines, "Train"), 10);
  for (const part of ["^b", "Trip#Nothing", "", "^"]) assert.equal(findPart(lines, part), null, part);
});

test("a click on a link opens the card it names, in this note and in another", async (t) => {
  const app = await launch({ "a.md": "Go to [[b#^w1|seat]].", "b.md": "- Bike ^b1\n\t- see [[#^w1]]\n- Train\n\t- window seat\n\t\t- on the left ^w1" });
  t.after(() => app.close());
  await app.start("/?note=a.md");
  await app.page.locator(".wiki").click();
  await app.lines.filter({ hasText: "on the left" }).waitFor();
  const opened = async (name: string) => app.page.locator(".open-card-first", { hasText: name }).waitFor();
  await opened("Train");
  // The first Escape lets the box go of the card, the second closes it.
  for (let times = 0; times < 2; times++) await app.page.keyboard.press("Escape");
  await app.cards.filter({ hasText: "Bike" }).click();
  await opened("Bike");
  await app.page.locator(".wiki").click();
  await opened("Train");
});
