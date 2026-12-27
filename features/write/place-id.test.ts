import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type App, launch } from "../../tools/page.ts";
import { placeId, withoutId } from "./place-id.ts";
import { plainWords } from "./plain-words.ts";
import { titleAndRest } from "./title-and-rest.ts";

const NOTE = "Intro\n\n- Buy a bike ^bike2\n- Train\n\t- window seat ^s-1\n- **Lamp** ^lamp\n";
let app: App;
let next = 0;
before(async () => void (app = await launch(Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`${index}.md`, NOTE])))));
after(() => app.close());

/** Opens a note as text, puts the cursor at the end of a line, presses keys and gives back the file. */
async function edited(words: string, ...keys: string[]): Promise<string> {
  const path = `${next++}.md`;
  await app.start(`/?note=${path}`);
  await app.text.waitFor();
  await app.page.keyboard.press("ControlOrMeta+Shift+t");
  await app.lines.filter({ hasText: words }).click();
  await app.page.keyboard.press("End");
  for (const key of keys) await (key.length > 1 && /^[A-Z]/.test(key) ? app.page.keyboard.press(key) : app.page.keyboard.type(key));
  await app.page.waitForTimeout(700);
  return app.read(path);
}

test("a name is letters, digits and dashes behind a space at the end", () => {
  assert.deepEqual(placeId("- Buy ^a-1"), { id: "a-1", from: 5 });
  assert.deepEqual(placeId("- ^a1"), { id: "a1", from: 2 });
  for (const line of ["2^10", "- Buy^a1", "^a b", "- Buy ^a_b", "plain"]) assert.equal(placeId(line), null, line);
  assert.equal(withoutId("Buy ^a1 "), "Buy");
});

test("names stay out of titles and words", () => {
  assert.equal(plainWords("- [ ] Buy ^a1"), "Buy");
  assert.deepEqual(titleAndRest("- **Lamp** ^lamp\n\t- old ^o1\n\t^o2"), { title: "Lamp", rest: ["old"] });
});

test("words typed at the end stay before the name, which is not shown", async () => {
  assert.equal(await edited("Buy", " now"), NOTE.replace("bike ^", "bike now ^"));
  assert.equal((await app.text.innerText()).includes("^"), false);
});

test("Enter keeps the name with the first half", async () => {
  assert.equal(await edited("Buy", "Enter", "helmet"), NOTE.replace("^bike2", "^bike2\n- helmet"));
  assert.equal(await edited("Buy", "ArrowLeft", "ArrowLeft", "ArrowLeft", "ArrowLeft", "Enter"), NOTE.replace("bike ^bike2", " ^bike2\n- bike"));
});

test("the arrow goes on to the next line, and Delete and Backspace join lines", async () => {
  assert.equal(await edited("Buy", "ArrowRight", "x"), NOTE.replace("- Train", "- xTrain"));
  assert.equal(await edited("Lamp", "Enter", "Enter", "end", "Home", "Backspace"), NOTE.replace("** ^lamp\n", "**end ^lamp\n"));
  assert.equal(await edited("Buy", "Delete"), NOTE.replace("bike ^bike2\n- Train", "bikeTrain ^bike2"));
});

test("a copy in the same note has no name, and a cut line keeps it", async () => {
  const chosen = ["Home", "Shift+ArrowDown"];
  assert.equal(await edited("Buy", ...chosen, "ControlOrMeta+c", "ArrowRight", "ControlOrMeta+v").then((text) => text.match(/\^bike2/g)?.length), 1);
  assert.equal(await edited("Buy", ...chosen, "ControlOrMeta+x", "ControlOrMeta+End", "ControlOrMeta+v").then((text) => text.match(/\^bike2/g)?.length), 1);
});
