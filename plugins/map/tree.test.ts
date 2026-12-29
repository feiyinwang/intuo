import assert from "node:assert/strict";
import { test } from "node:test";
import { readCards } from "../../features/cards/read-cards.ts";
import { paragraphs, Tree, wordsShared } from "./tree.ts";

const read = (text: string) => new Tree(text.split("\n"));
/** The names with one > for each level. */
const outline = (tree: Tree) => tree.dots.slice(1).map((dot) => ">".repeat(dot.depth - 1) + tree.face(dot.id).title);

test("bullets, numbers and headings become levels", () => {
  assert.deepEqual(outline(read("- a\n\t- b\n\t\t- c\n\t- d\n1. e\n   - f\n")), ["a", ">b", ">>c", ">d", "e", ">f"]);
  assert.deepEqual(outline(read("## A\nwords\n- x\n\t- y\n### B\n- z\n## C\n")), ["A", ">x", ">>y", ">B", ">>z", "C"]);
  assert.deepEqual(outline(read("## A\n#### Skips\n## C\n")), ["A", ">Skips", "C"]);
});

test("one heading over everything is the title, and properties are no ideas", () => {
  assert.deepEqual(outline(read("---\ntags: x\n---\n\n# Coffee\n\n## Grind\n## Water\n")), ["Grind", "Water"]);
  assert.deepEqual(outline(read("## Grind\n## Water\n")), ["Grind", "Water"]);
  assert.deepEqual(outline(read("# T\n```\n# not a heading\n```\n- a\n")), ["a"]);
});

test("a heading in a card owns the items beside it, but not at the top of a note", () => {
  assert.deepEqual(outline(read("- Shop\n\t- open\n\t- # Loops\n\t- post\n\t- ## Small\n\t- share\n\t- # Money\n\t- rent\n")), ["Shop", ">open", ">Loops", ">>post", ">>Small", ">>>share", ">Money", ">>rent"]);
  assert.deepEqual(outline(read("- # Loops\n- post\n")), ["Loops", "post"]);
});

test("lines that go on, code and pictures belong to their idea", () => {
  const tree = read("- **Grind.** Fine is slow\n  and bitter\n  ```\n  - not an item\n  ```\n- ![[beans.png]]\n- [ ] weigh\n- [x] rinse\n- [[Water]]\n");
  assert.equal(tree.dots.length, 6);
  assert.deepEqual(tree.face(1), { title: "Grind.", words: "Fine is slow\nand bitter\nnot an item", mark: "", picture: "", code: true, page: "" });
  assert.equal(tree.face(2).picture, "beans.png");
  assert.deepEqual([tree.face(3).mark, tree.face(4).mark, tree.face(5).page], ["☐", "☑", "Water"]);
});

test("an empty bullet is no idea, and what is under it moves up", () => {
  assert.deepEqual(outline(read("- a\n\t- \n\t\t- b\n- \n- c\n")), ["a", ">b", "c"]);
});

test("a note of paragraphs has none, only its paragraphs", () => {
  const tree = read("# Day\n\nOne line\nand more\n\n> quoted\n\nTwo");
  assert.equal(tree.dots.length, 1);
  assert.deepEqual(paragraphs(tree), [[2, 3], [7, 7]]);
});

test("lines that link are read, new and old, and are no ideas of their own", () => {
  const tree = read("- Grind ^gr\n\t- ↔ [[#Time|Time]]: fine runs longer\n- Time\n- Light\n\t- Acids\n- Dark\n\t- Acids\n\t- ↔ [[#Light#Acids|Acids]]: burns\n\t- Linked to [[#^gone|Nobody]]\n- Taste\n\t- From [[#^gr|Grind]] and [[Other#^x|Walks]]\n");
  assert.deepEqual(outline(tree), [">Grind", "Time", "Light", ">Acids", "Dark", ">Acids", "Taste"]);
  assert.deepEqual([tree.dot(0).kids, tree.dot(7).kids, tree.dot(7).tall, tree.dot(7).last], [[2, 3, 5, 7], [1], 1, 10], "an idea is inside the one made from it");
  assert.deepEqual(tree.ties.map((tie) => [tree.name(tie.from), tie.to, tie.shown]), [["Grind", 2, "Time"], ["Dark", 4, "Acids"], ["Dark", null, "Nobody"], ["Taste", 1, "Grind"], ["Taste", null, "Walks"]]);
  assert.equal(tree.address(4), "Light#Acids");
  assert.equal(tree.address(2), "Time");
  const headings = read("## Grind\nFine.\n\nLinked to [[#Time|Time]]\n\n## Time\n");
  assert.deepEqual([outline(headings), headings.ties[0]!.to, headings.face(1).words], [["Grind", "Time"], 2, "Fine."]);
});

test("several notes stand side by side, and link to each other", () => {
  const notes = [["Day", "- a ^x\n- b\n\t- Linked to [[Coffee#Grind|Grind]]"], ["Coffee", "---\nt: 1\n---\n# Coffee\n\n## Grind\n```\nnever closed"], ["Empty", "words"], ["Last", "1. n ^x\n\t- From [[#^x|n]]\n> q"]];
  const lines: string[] = [];
  const pages = notes.map(([name, text]) => (lines.push(name!), lines.push(...text!.split("\n")) - text!.split("\n").length - 1));
  const tree = new Tree(lines, pages);
  assert.deepEqual(outline(tree), ["Day", ">a", ">b", "Coffee", ">Grind", "Empty", ">words", "Last", ">n"]);
  assert.deepEqual(tree.ties.map((tie) => [tree.name(tie.from), tree.name(tie.to!)]), [["b", "Grind"], ["n", "n"]]);
  assert.deepEqual([tree.dot(0).tall, tree.startingAt(pages[3]!), tree.dot(tree.pageOf(8)).id], [2, 8, 8]);
});

test("ideas that share a rarer word are found", () => {
  const tree = read("- the filter holds the coarse dust\n- wash filters first\n- 咖啡很苦\n- 我喝咖啡\n");
  assert.deepEqual([...wordsShared(tree, 1, [2, 3])], [[2, "filter"]]);
  assert.deepEqual([...wordsShared(tree, 3, [4, 1])], [[4, "咖啡"]]);
});

test("every card of a page is on the first level of the map", () => {
  const pieces = ["- a", "\t- b", "\t\t- c", "1. n", "2. m", "## H", "### I", "words", "", "", "> q", "- # T", "\t- # U", "```\n- code\n```", "  goes on"];
  let state = 7;
  const roll = (sides: number) => (state = (state * 1103515245 + 12345) % 2147483648) % sides;
  for (let round = 0; round < 3000; round++) {
    const lines = Array.from({ length: 2 + roll(14) }, () => pieces[roll(pieces.length)]!).join("\n").split("\n");
    if (/^\s/.test(lines.find((line) => line.trim()) ?? "")) continue;
    const tree = new Tree(lines);
    const top = new Set(tree.dot(0).kids.map((id) => tree.dot(id).first));
    // The page shows a bullet without anything above it as text, the map keeps its level.
    for (const card of readCards(lines)) assert.ok(top.has(card.first) || (/^\s/.test(lines[card.first]!) && tree.startingAt(card.first)), `line ${card.first} of ${JSON.stringify(lines)}`);
  }
});
