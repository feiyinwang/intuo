import assert from "node:assert/strict";
import { test } from "node:test";
import { type Drop, moveCard } from "./move-cards.ts";
import { readCards } from "./read-cards.ts";

function moved(text: string, card: number, target: number, drop: Drop = "into"): string {
  const lines = text.split("\n");
  const cards = readCards(lines);
  return moveCard(lines, cards[card]!, cards[target]!, drop).join("\n");
}

test("a card dropped on another goes under it", () => {
  assert.equal(moved("- Bike\n  - red\n- Shop\n  - on Main St\n- end", 0, 1), "- Shop\n  - on Main St\n  - Bike\n    - red\n- end");
  assert.equal(moved("- Shop\n\t- on Main St\n- Bike\n\t- red", 1, 0), "- Shop\n\t- on Main St\n\t- Bike\n\t\t- red");
});

test("headings take bullets as they are and other headings one size smaller", () => {
  assert.equal(moved("- a\n\n## B\ntext\n\n### C\nx", 0, 1), "## B\ntext\n\n- a\n\n### C\nx");
  assert.equal(moved("## A\none\n\n## B\ntwo\n### C\n", 0, 1), "## B\ntwo\n### C\n\n### A\none\n");
  assert.equal(moved("- a\n\n## Bike\nred", 1, 0), "- a\n  - ## Bike\n    red");
  assert.equal(moved("- a\n\n## Bike\nred\n### Wheel\nround", 1, 0), "- a\n  - ## Bike\n    red\n  - ### Wheel\n    round");
  assert.equal(moved("###### A\none\n\n###### B\ntwo", 1, 0), "###### A\none\n\n- ###### B\ntwo");
});

test("a card inside another keeps one level under its new place", () => {
  const lines = "- A\n\t- b\n\t- c\n\t\t- d".split("\n");
  const inner = (first: number, last: number) => ({ first, last, form: "bullet" as const, level: 0 });
  assert.equal(moveCard(lines, inner(2, 3), inner(1, 1), "into").join("\n"), "- A\n\t- b\n\t\t- c\n\t\t\t- d");
});

test("paragraphs and numbered lists", () => {
  assert.equal(moved("- a\n\nlater\n", 0, 1), "- later\n  - a\n");
  assert.equal(moved("- a\n\none\n\ntwo\n", 2, 1), "- a\n\none\ntwo\n");
  assert.equal(moved("- a\n  - b\n\n1. x\n2. y", 0, 1), "1. x\n2. y\n3. a\n  - b");
});

test("a card dropped beside another only changes the order", () => {
  assert.equal(moved("- a\n  - b\n- c\n- d", 0, 2, "after"), "- c\n- d\n- a\n  - b");
  assert.equal(moved("- a\n- c\n- d", 2, 0, "before"), "- d\n- a\n- c");
  assert.equal(moved("## A\none\n\n## B\ntwo", 1, 0, "before"), "## B\ntwo\n\n## A\none");
});

test("a heading keeps its blank line when the card above it leaves", () => {
  assert.equal(moved("- a\n- b\n\n## C\n", 1, 0, "before"), "- b\n- a\n\n## C\n");
  assert.equal(moved("- a\n- b\n\n## C\n", 1, 0), "- a\n  - b\n\n## C\n");
});

test("no word is lost, wherever a card goes", () => {
  const text = "intro\n\n- a1\n  - a2\n\n1. n1\n2. n2\n\npara1\npara2\n\n## H1\nh2\n\n### S1\ns2\n\n## G1\ng2";
  const words = (text: string) => text.match(/\w+/g)!.filter((word) => /[a-z]/i.test(word)).sort();
  const count = readCards(text.split("\n")).length;
  for (let card = 0; card < count; card++) {
    for (let target = 0; target < count; target++) {
      if (card === target) continue;
      for (const drop of ["into", "before", "after"] as const) assert.deepEqual(words(moved(text, card, target, drop)), words(text), `${card} ${drop} ${target}`);
    }
  }
});
