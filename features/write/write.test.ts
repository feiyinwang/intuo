import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type App, launch } from "../../tools/page.ts";

let app: App;
let next = 0;
const notes = Object.fromEntries(Array.from({ length: 16 }, (_, index) => [`${index}.md`, ""]));
before(async () => void (app = await launch(notes)));
after(() => app.close());

/** Types into an empty note and gives back the file. `{Key}` presses a key. */
async function typed(keys: string): Promise<string> {
  const path = `${next++}.md`;
  await app.start(`/?note=${path}`);
  await app.text.click();
  for (const part of keys.split(/(\{[^}]+\})/).filter(Boolean)) {
    if (part.startsWith("{")) await app.page.keyboard.press(part.slice(1, -1));
    else await app.page.keyboard.type(part);
  }
  await app.page.waitForTimeout(700);
  return app.read(path);
}

test("Enter goes on with a list, and an empty item ends it", async () => {
  assert.equal(await typed("- one{Enter}two{Enter}{Tab}deep{Enter}{Enter}{Enter}after"), "- one\n- two\n\t- deep\nafter");
  assert.equal(await typed("9. nine{Enter}ten"), "9. nine\n10. ten");
  assert.equal(await typed("- [x] done{Enter}next"), "- [x] done\n- [ ] next");
});

test("Backspace at the first word steps out, then removes the bullet", async () => {
  assert.equal(await typed("- one{Enter}{Tab}two{Home}{Backspace}"), "- one\n- two");
  assert.equal(await typed("- one{Home}{Backspace}"), "one");
});

test("the cursor steps from the first word to the line above, not in front of the bullet", async () => {
  assert.equal(await typed("- one{Enter}two{Home}{ArrowLeft}!"), "- one!\n- two");
  assert.equal(await typed("- one{Home}{Home}x"), "- xone");
});

test("Shift+Tab steps out", async () => {
  assert.equal(await typed("- a{Enter}{Tab}b{Shift+Tab}"), "- a\n- b");
});

test("undo takes back typing", async () => {
  assert.equal(await typed("- one{Enter}{Tab}{ControlOrMeta+z}"), "- one\n- ");
});

test("marks hide until the cursor is there, and long items wrap under their words", async () => {
  const path = `${next++}.md`;
  await app.writeOutside(path, `# Title\n**bold** word\n\t- ${"long ".repeat(80)}\nend`);
  await app.start(`/?note=${path}`);
  const content = app.text;
  await content.waitFor();
  await app.page.keyboard.press("ControlOrMeta+Shift+t");
  await app.lines.filter({ hasText: "end" }).click();
  assert.match(await content.innerText(), /^Title\nbold word\n/);
  await app.page.locator(".strong").click();
  assert.match(await content.innerText(), /\*\*bold\*\* word/);
  const lefts = await app.page.locator(".item").evaluate((line) => {
    const words = document.createRange();
    words.selectNodeContents(line.lastChild!);
    words.setStart(line.lastChild!, 1); // After the space of the marker
    return [...new Set([...words.getClientRects()].map((box) => Math.round(box.left)))];
  });
  assert.equal(lefts.length, 1, `rows start at ${lefts}`);
});
