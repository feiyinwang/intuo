import assert from "node:assert/strict";
import { test } from "node:test";
import { broken } from "./rules.ts";

const rules = (path: string, source: string) => broken(path, source, new Set(["--ink", "--rest"])).map(({ line, rule }) => `${line} ${rule.split(/[:.]/)[0]}`);

test("what breaks the design is found where it stands", () => {
  assert.deepEqual(rules("features/new/new.ts", 'const a = 1;\nel("button", { class: "mine" }, "Go");'), ["2 Button with words"]);
  assert.deepEqual(rules("features/new/new.ts", 'wordButton("Go", go, { look: "main" });\nwordButton("Do", go, { look: "main" });'), ["1 Button with words", "2 Button with words"]);
  assert.deepEqual(rules("features/new/new.ts", 'wordButton("Take everything out of this card now", go);'), ["1 A label has at most 28 characters"]);
  assert.deepEqual(rules("features/new/new.ts", "notice(`Not saved: ${error.message}`);"), ["1 Notice"]);
  assert.deepEqual(rules("features/new/new.ts", 'pick({ placeholder: "New name", value: name, find });'), ["1 Search list"]);
  assert.deepEqual(rules("features/new/new.css", ".new .icon-button { inset: 0; width: 36px; }\n.new { box-shadow: var(--rest); color: #777; border-radius: 10px; background: var(--inc); }"), ["1 Icon button", "2 Card", "2 A colour is written by hand", "2 A corner is written by hand", "2 Nothing gives this variable a value"]);
});

test("what follows it passes", () => {
  assert.deepEqual(rules("features/new/new.ts", 'wordButton("Go", go, { look: "main" });\nnotice("New card");\npick({ placeholder: "Search", find });'), []);
  assert.deepEqual(rules("features/new/new.css", ".new .icon-button { inset: 0; }\n.new { color: var(--ink); border-radius: 4px; mask-image: linear-gradient(#000, #0000); }"), []);
});
