import assert from "node:assert/strict";
import { test } from "node:test";
import { broken } from "./rules.ts";

const rules = (path: string, source: string) => broken(path, source, new Set(["--ink", "--rest", "--edge", "--shade"])).map(({ line, rule }) => `${line} ${rule.split(/[:.]/)[0]}`);

test("what breaks the design is found where it stands", () => {
  assert.deepEqual(rules("features/new/new.ts", 'const a = 1;\nel("button", { class: "mine" }, "Go");'), ["2 Button with words"]);
  assert.deepEqual(rules("features/new/new.ts", 'wordButton("Go", go, { look: "main" });\nwordButton("Do", go, { look: "main" });'), ["1 Button with words", "2 Button with words"]);
  assert.deepEqual(rules("features/new/new.ts", 'wordButton("Take everything out of this card now", go);'), ["1 A label has at most 28 characters"]);
  assert.deepEqual(rules("features/new/new.ts", "notice(`Not saved: ${error.message}`);"), ["1 Notice"]);
  assert.deepEqual(rules("features/new/new.ts", 'el("dialog", { class: "mine" });'), ["1 Dialog"]);
  assert.deepEqual(rules("features/new/new.css", ".new .icon-button { inset: 0; width: 36px; }\n.new { box-shadow: var(--rest); color: #777; border-radius: 10px; background: var(--inc); }\n.own { box-shadow: 0 0 0 1px var(--edge), 0 8px 30px -12px var(--shade); }"), ["1 Icon button", "2 Card", "3 Card", "2 A colour is written by hand", "2 A corner is written by hand", "2 Nothing gives this variable a value"]);
});

test("what follows it passes", () => {
  assert.deepEqual(rules("features/new/new.ts", 'wordButton("Go", go, { look: "main" });\nnotice("New card");\npick({ placeholder: "Search", find });'), []);
  assert.deepEqual(rules("features/new/new.css", ".new .icon-button { inset: 0; }\n.new { color: var(--ink); border-radius: 4px; mask-image: linear-gradient(#000, #0000); }"), []);
});
