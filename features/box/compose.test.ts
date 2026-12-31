import assert from "node:assert/strict";
import { test } from "node:test";
import { readCards } from "../cards/read-cards.ts";
import { addToCard, addToNote } from "./compose.ts";

const sent = (note: string, words: string) => addToNote(note.split("\n"), words).lines.join("\n");
const into = (note: string, card: number, words: string) => {
  const lines = note.split("\n");
  return addToCard(lines, readCards(lines)[card]!, words).lines.join("\n");
};

test("a title with lines under it becomes one bullet card at the end", () => {
  assert.equal(sent("- First idea", "Buy a bike\n\tcheck the size\n\n\task Tom"), "- First idea\n- Buy a bike\n  - check the size\n  - ask Tom");
  assert.equal(sent("* a\n\t* b\n", "c\n\td"), "* a\n\t* b\n* c\n\t- d\n");
  assert.equal(sent("", "想法"), "- 想法");
});

test("after plain text comes a blank line, and an empty bullet is filled", () => {
  assert.equal(sent("Some text.", "idea"), "Some text.\n\n- idea");
  assert.equal(sent("- a\n- ", "b"), "- a\n- b");
});

test("lines without a level stay one card", () => {
  assert.equal(sent("- a", "One\ntwo\nthree"), "- a\n- One\n  two\n  three");
});

test("headings and tabs in the box", () => {
  assert.equal(sent("- a", "## Plan\none\n\ttwo"), "- a\n\n## Plan\n- one\n  - two");
  assert.equal(sent("- a\n  - b", "\tc"), "- a\n  - b\n  - c");
  assert.equal(sent("## Plan\ntext", "more"), "## Plan\ntext\n\nmore");
});

test("words sent into a card go last in it, the way its lines are written", () => {
  assert.equal(into("- a\n\t- b\n- c", 0, "new\n\tdeep"), "- a\n\t- b\n\t- new\n\t\t- deep\n- c");
  assert.equal(into("1. a\n2. b\n\ntext", 0, "c"), "1. a\n2. b\n3. c\n\ntext");
  assert.equal(into("- x\n\n## A\ntext\n\n### B\ny", 1, "more"), "- x\n\n## A\ntext\n\nmore\n\n### B\ny");
  assert.equal(into("- x\n\n## A\n- one\n", 1, "two"), "- x\n\n## A\n- one\n- two\n");
  assert.equal(into("- x\n\nplain\n", 1, "next"), "- x\n\nplain\nnext\n");
  assert.equal(into("- x\n\nplain\n", 1, "\tunder"), "- x\n\n- plain\n  - under\n");
});

test("a heading sent into a card stays in it", () => {
  assert.equal(into("# A\ntext\n\n## B\ny\n\n# C", 0, "# New\none"), "# A\ntext\n\n## B\ny\n\n## New\n- one\n\n# C");
  assert.equal(into("- x\n\nplain\n\n- y", 1, "# New"), "- x\n\n- plain\n  - # New\n\n- y");
  assert.equal(into("- a\n- c", 0, "# New"), "- a\n  - # New\n- c");
});

test("bullets typed in the box are saved the way they look there", () => {
  assert.equal(sent("- a", "Plan\n- one\n\t- two\n- three"), "- a\n- Plan\n  - one\n    - two\n  - three");
  assert.equal(sent("- a", "- one\n\t- two\n- three"), "- a\n- one\n  - two\n- three");
  assert.equal(sent("- a", "## Plan\n- one\n- two"), "- a\n\n## Plan\n- one\n- two");
  assert.equal(into("- a\n\t- b\n- c", 0, "- new"), "- a\n\t- b\n\t- new\n- c");
  assert.equal(into("1. a\n2. b", 0, "- c"), "1. a\n2. b\n3. c");
  assert.equal(into("- x\n\nplain", 1, "- under"), "- x\n\n- plain\n  - under");
});

test("a bullet without words is not saved, a year is", () => {
  assert.equal(sent("- a", "Plan\n- one\n- "), "- a\n- Plan\n  - one");
  assert.equal(into("- a\n- c", 0, "- "), "- a\n- c");
  assert.equal(sent("", "2026."), "2026.");
});
