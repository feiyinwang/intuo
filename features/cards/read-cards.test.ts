import assert from "node:assert/strict";
import { test } from "node:test";
import { innerCards, readCards } from "./read-cards.ts";

const shown = (text: string) => {
  const lines = text.split("\n");
  return readCards(lines).map((card) => `${card.form}: ${lines.slice(card.first, card.last + 1).join("/")}`);
};

test("a bullet with everything under it is a card, a numbered list is one card", () => {
  assert.deepEqual(shown("- a\n  - b\n\n  c\n- d\n\n1. x\n2. y\n   z\n"), ["bullet: - a/  - b//  c", "bullet: - d", "numbers: 1. x/2. y/   z"]);
});

test("a heading takes everything up to the next one of its size", () => {
  assert.deepEqual(shown("intro\n\n## A\ntext\n### B\n- c\n```\n# not a heading\n```\n\n## D\n![](p.png)"), [
    "heading: ## A/text/### B/- c/```/# not a heading/```",
    "heading: ## D/![](p.png)",
  ]);
});

test("only paragraphs stays a page", () => {
  assert.deepEqual(shown("one\n\ntwo"), []);
  assert.deepEqual(shown("# Title\n\none\n\ntwo"), []);
});

test("one heading over everything is the title, and what is under it still becomes cards", () => {
  assert.deepEqual(shown("---\na: 1\n---\n# Title\n\ntext\n- b\n## c"), ["bullet: - b", "heading: ## c"]);
});

test("text above the first card stays text, text below becomes a card", () => {
  assert.deepEqual(shown("intro\n\n- a\n\nlater\nmore\n\n> quote\n"), ["bullet: - a", "paragraph: later/more"]);
});

test("inside an open card, only lines with something under them are small cards", () => {
  const lines = "- plan\n\t- one\n\t- two\n\t\t- deep\n\t\t- er\n\t- three".split("\n");
  const [card] = readCards([...lines, "- other"]);
  assert.deepEqual(innerCards(lines, card!).map(({ first, last }) => [first, last]), [[2, 4]]);
  const under = "## h\ntext\n### s\nx\n- a\n  - b".split("\n");
  assert.deepEqual(innerCards(under, { first: 0, last: 5, form: "heading", level: 2 }).map(({ first, last }) => [first, last]), [[2, 5]]);
});

test("inside an open card, a heading written as a list item takes the items after it", () => {
  const lines = "- talk\n\t- note\n\t- # Loops\n\t- one\n\t- two\n\t\t- deep\n\t- ## Smaller\n\t- three\n\t- # Next\n\t\t- four\n\t- # Alone".split("\n");
  const [card] = readCards([...lines, "- other"]);
  assert.deepEqual(innerCards(lines, card!).map(({ first, last }) => [first, last]), [[2, 7], [8, 9]]);
  const under = "## h\n- # a\n- b\n- c\n- # d\n- e\n### f\ng".split("\n");
  assert.deepEqual(innerCards(under, { first: 0, last: 7, form: "heading", level: 2 }).map(({ first, last }) => [first, last]), [[1, 3], [4, 5], [6, 7]]);
});
