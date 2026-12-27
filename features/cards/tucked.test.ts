import assert from "node:assert/strict";
import { test } from "node:test";
import { withoutSource } from "../combine/link-cards.ts";
import { readCards } from "./read-cards.ts";
import { tuckedCards } from "./tucked.ts";

const tucked = (text: string) => {
  const lines = text.split("\n");
  return Object.fromEntries([...tuckedCards(lines, readCards(lines))].map(([one, holder]) => [lines[one]!.slice(2, 3), lines[holder]!.slice(2, 3)]));
};

test("cards lie behind the one made from them", () => {
  assert.deepEqual(tucked("- A ^a\n- B ^b\n- C ^c\n\t- From [[#^a|A]] and [[#^b|B]]\n- D\n\t- From [[#^c|C]] and [[#^a|A]]"), { A: "C", B: "C", C: "D" });
  assert.deepEqual(tucked("# Day\n- A ^a\n  goes on ^x\n- C\n\t- deeper\n\t\t- From [[#^x|A]]"), { A: "C" });
});

test("nothing disappears that nobody could find again", () => {
  assert.deepEqual(tucked("- A ^a\n\t- From [[#^b|B]]\n- B ^b\n\t- From [[#^a|A]]"), { B: "A" }, "two made from each other");
  assert.deepEqual(tucked("- A ^a\n\t- From [[#^a|A]]"), {});
  assert.deepEqual(tucked("- A\n\t- inside ^i\n- C\n\t- From [[#^i|inside]] and [[#^gone|G]] and [[Other#^a|O]]"), {});
  assert.deepEqual(tucked("- A ^a\n- C\n\t- Linked to [[#^a|A]]\n\t- ↔ [[#A|A]]: old"), {});
  assert.deepEqual(tucked("- A ^a\n\n## Later\n- C\n\t- From [[#^a|A]]"), {}, "the new card is under a heading");
});

test("a card is taken out of the line, and other words stay", () => {
  const out = (line: string, index: number) => withoutSource(["- C", line], 1, index).slice(1);
  assert.deepEqual(out("\t- From [[#^a|A]] and [[#^b|B]]", 0), ["\t- From [[#^b|B]]"]);
  assert.deepEqual(out("\t- From [[#^a|A]], [[#^b|B]] and [[P#^c|C]]", 1), ["\t- From [[#^a|A]] and [[P#^c|C]]"]);
  assert.deepEqual(out("\t- From [[#^a|A]]", 0), []);
  assert.deepEqual(out("\t- From [[#^a|A]] and [[#^b|B]], page 3", 0), ["\t- From A and [[#^b|B]], page 3"]);
});
