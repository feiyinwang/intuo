import assert from "node:assert/strict";
import { test } from "node:test";
import { readCards } from "../cards/read-cards.ts";
import { findPart } from "../links/find-part.ts";
import { addIdea, addInside, linkTo, nameCard, pointsTo, shownName } from "./link-cards.ts";

const at = (text: string, card = 0) => ({ lines: text.split("\n"), card: readCards(text.split("\n"))[card]! });
const named = (text: string, card = 0) => {
  const { lines, card: own } = at(text, card);
  const end = nameCard(lines, own);
  assert.equal(findPart(end.lines, end.part), end.lines.findIndex((line, index) => line !== lines[index]) < 0 ? findPart(lines, end.part) : end.lines.findIndex((line, index) => line !== lines[index]));
  return { ...end, text: end.lines.join("\n").replace(/ \^[a-z0-9]{6}(?=\n|$)/g, " ^NEW") };
};

test("a card gets its name at the end of its own words", () => {
  assert.equal(named("- Tea\n- Dough").text, "- Tea ^NEW\n- Dough");
  assert.equal(named("- Tea\n  goes on\n\t- inside").text, "- Tea\n  goes on ^NEW\n\t- inside");
  assert.equal(named("1. one\n2. two\n\n- x").text, "1. one ^NEW\n2. two\n\n- x");
  assert.equal(named("- x\n\nTwo\nlines", 1).text, "- x\n\nTwo\nlines ^NEW");
  assert.deepEqual([named("- Tea ^old-1\n- b").text, named("- Tea ^old-1\n- b").part], ["- Tea ^old-1\n- b", "^old-1"]);
  assert.equal(named("- Tea\n  ```\n  code\n  ```").text, "- Tea ^NEW\n  ```\n  code\n  ```");
});

test("a heading is named by its words, and by those above when two read the same", () => {
  assert.equal(named("## Trip [a]|b\nx\n\n## Later\ny").part, "Trip a b");
  const same = "## One\n\n### Food\n\nx\n\n## Two\n\n### Food\n\ny";
  assert.equal(nameCard(same.split("\n"), { first: 8, last: 10, form: "heading", level: 3 }).part, "Two#Food");
});

test("signs that would break a link stay out of the shown words", () => {
  const { lines, card } = at("- See [[Trip|the trip]] #tag | x\n- b");
  assert.equal(shownName(lines, card), "See the trip tag x");
  assert.equal(shownName(...(Object.values(at("- ![[a.png]]\n- b")) as [string[], never])), "a picture");
  assert.equal(shownName(...(Object.values(at("- \n- b")) as [string[], never])), "");
  assert.ok(shownName([`- ${"word ".repeat(40)}`], card).length <= 60);
  const end = { lines, part: "^a1", shown: "A" };
  assert.deepEqual([linkTo("", end), linkTo("f/N", end), linkTo(null, end)], ["[[#^a1|A]]", "[[f/N#^a1|A]]", "A"]);
});

test("a link line goes inside each kind of card, and is found again", () => {
  const inside = (text: string) => addInside(at(text).lines, at(text).card, "Linked to [[#^b1|B]]").join("\n");
  assert.equal(inside("- Tea\n- B ^b1"), "- Tea\n  - Linked to [[#^b1|B]]\n- B ^b1");
  assert.equal(inside("1. one\n2. two\n\n- B ^b1"), "1. one\n2. two\n   - Linked to [[#^b1|B]]\n\n- B ^b1");
  assert.equal(inside("# T\n\nx\n\n# B"), "# T\n\nx\n\nLinked to [[#^b1|B]]\n\n# B");
  const linked = inside("- Tea\n- B ^b1").split("\n");
  const [a, b] = readCards(linked);
  assert.equal(pointsTo({ lines: linked, card: a! }, { lines: linked, card: b! }, ""), true);
  assert.equal(pointsTo({ lines: linked, card: b! }, { lines: linked, card: a! }, ""), false);
  assert.equal(pointsTo({ lines: linked, card: a! }, { lines: linked, card: b! }, "Other"), false);
});

test("a new idea is a bullet with where it came from under it", () => {
  assert.equal(addIdea(["- a", ""], "Both rest\nslowly ^x1", "From [[#^a|A]]").join("\n"), "- a\n- Both rest\n  - slowly\n  - From [[#^a|A]]\n");
  assert.equal(addIdea([""], "Both", "From x").join("\n"), "- Both\n  - From x");
});
