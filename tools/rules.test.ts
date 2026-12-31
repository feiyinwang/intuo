import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { TEXT_SIZES } from "./components.ts";
import { broken } from "./rules.ts";

const rules = (path: string, source: string) => broken(path, source, new Set(["--ink", "--rest"])).map(({ line, rule }) => `${line} ${rule.split(/[:.]/)[0]}`);

test("what breaks the design is found where it stands", () => {
  assert.deepEqual(rules("features/new/new.ts", 'const a = 1;\nel("button", { class: "mine" }, "Go");'), ["2 Button with words"]);
  assert.deepEqual(rules("features/new/new.ts", 'wordButton("Go", go, { look: "main" });\nwordButton("Do", go, { look: "main" });'), ["1 Button with words", "2 Button with words"]);
  assert.deepEqual(rules("features/new/new.ts", 'wordButton("Take everything out of this card now", go);'), ["1 A label has at most 28 characters"]);
  assert.deepEqual(rules("features/new/new.ts", "notice(`Not saved: ${error.message}`);"), ["1 Notice"]);
  assert.deepEqual(rules("features/new/new.ts", 'el("dialog", { class: "mine" });'), ["1 Dialog"]);
  assert.deepEqual(rules("features/new/new.css", ".new .icon-button { inset: 0; width: 36px; }\n.new { box-shadow: var(--rest); color: #777; border-radius: 10px; background: var(--inc); }"), ["1 Icon button", "2 Card", "2 A colour is written by hand", "2 A corner is written by hand", "2 Nothing gives this variable a value"]);
});

test("a text size is one of the four of DESIGN.md, except in a title", () => {
  const wrong = "1 A text size is not one of the four";
  assert.deepEqual(rules("features/new/new.css", ".new { font-size: 13px; }"), [wrong]);
  assert.deepEqual(rules("features/new/new.css", ".new { font: 500 15px/24px var(--ink); }"), [wrong]);
  assert.deepEqual(rules("features/new/new.css", ".new { font: 500 14px/19px var(--ink); font-size: 18px; }"), []);
  assert.equal(broken("features/new/new.css", ".new { font: 400 36px/45px var(--title-font); }", new Set(["--title-font"])).length, 0);
  assert.ok(readFileSync(join(import.meta.dirname, "../DESIGN.md"), "utf8").includes(`${TEXT_SIZES.slice(0, -1).join(", ")} and ${TEXT_SIZES.at(-1)} pixels`));
});

test("what follows it passes", () => {
  assert.deepEqual(rules("features/new/new.ts", 'wordButton("Go", go, { look: "main" });\nnotice("New card");\npick({ placeholder: "Search", find });'), []);
  assert.deepEqual(rules("features/new/new.css", ".new .icon-button { inset: 0; }\n.new { color: var(--ink); border-radius: 4px; mask-image: linear-gradient(#000, #0000); }"), []);
});
