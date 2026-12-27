import assert from "node:assert/strict";
import { test } from "node:test";
import { inline } from "./inline.ts";

const shown = (text: string) =>
  inline(text).map((span) => `${span.kind}:${text.slice(span.marks[0]?.[1] ?? span.from, span.marks[1]?.[0] ?? span.to)}`);

test("reads the marks people use", () => {
  assert.deepEqual(shown("a **bold** and *slanted* ~~gone~~ `co*de*`"), ["strong:bold", "emphasis:slanted", "struck:gone", "code:co*de*"]);
  assert.deepEqual(shown("**bold *both* bold**"), ["emphasis:both", "strong:bold *both* bold"]);
  assert.deepEqual(shown("**想法**很重要"), ["strong:想法"]);
});

test("reads links", () => {
  assert.deepEqual(shown("[[Note]] [[Note#part|words]] ![[a b.png|200]]"), ["wiki:Note", "wiki:words", "embed:200"]);
  assert.deepEqual(shown("see [**this** one](https://a.b/c_(d)) now"), ["link:**this** one", "strong:this"]);
  assert.deepEqual(shown("![](<a b.png>) https://a.b/c_d_e. end"), ["image:", "url:https://a.b/c_d_e"]);
  assert.equal(inline("![x](<a b.png>)")[0]!.target, "a b.png");
  assert.equal(inline("[[Folder/Note#Part|x]]")[0]!.target, "Folder/Note#Part");
});

test("leaves text alone that only looks like marks", () => {
  for (const text of ["2 * 3 * 4", "snake_case_name", "a ** b", "**open", "[ ] x", "[[", "`open", "\\*no\\*", "****", "[a] (b)"]) {
    assert.deepEqual(inline(text), [], text);
  }
});
