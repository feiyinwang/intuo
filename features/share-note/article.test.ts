import assert from "node:assert/strict";
import { test } from "node:test";
import { blocksOf, cardAt, draftOf, runsOf } from "./article.ts";

const lines = (text: string) => text.split("\n");

test("a note reads as an article, and knows which cards its words came from", () => {
  const note = `---
tags: secret
---
- We present for forty minutes and decide in the last five.
- The decision happens **before** the meeting. ^top1
	- In 4 of 6 interviews [[Interviews#^priya|↗]]
	- From [[Interviews#^priya|Priya]] and [[2026-10-19#^read|People read]]
- Send the pages the day before [[2026-10-19#^read|↗]] ^end1
	- Linked to [[Other#^x|Other]]`;
  assert.deepEqual(draftOf("Send it the day before", lines(note)), {
    title: "Send it the day before",
    blocks: [
      { kind: "text", runs: [["We present for forty minutes and decide in the last five."]] },
      { kind: "text", runs: [["The decision happens "], ["before", "b"], [" the meeting."]], cards: ["Interviews#^priya", "2026-10-19#^read"] },
      { kind: "item", depth: 1, sign: "", runs: [["In 4 of 6 interviews"]], cards: ["Interviews#^priya"] },
      { kind: "text", runs: [["Send the pages the day before"]], cards: ["2026-10-19#^read"] },
    ],
    more: [],
  });
});

test("a single first heading is the title, and headings, code, tables, quotes and pictures stay what they are", () => {
  const note = "# Six pages\n\nIntro\nSecond\n\n## Why\n> Said once\n\n```js\n  a\n    b\n```\n| a | b |\n| - | - |\n---\n1. One\n   goes on\n- [x] Done\n![[talk.jpg]]";
  assert.deepEqual(draftOf("File", lines(note)), {
    title: "Six pages",
    blocks: [
      { kind: "text", runs: [["Intro"]] },
      { kind: "text", runs: [["Second"]] },
      { kind: "heading", level: 2, runs: [["Why"]] },
      { kind: "quote", runs: [["Said once"]] },
      { kind: "code", text: "a\n  b" },
      { kind: "code", text: "| a | b |\n| - | - |" },
      { kind: "line" },
      { kind: "item", depth: 0, sign: "1.", runs: [["One"], [" "], ["goes on"]] },
      { kind: "item", depth: 0, sign: "☑", runs: [["Done"]] },
      { kind: "picture", picture: "talk.jpg" },
    ],
    more: [],
  });
});

test("a card whose words are in another one is not read twice, and what it came from isn't lost", () => {
  const { blocks, more } = draftOf("x", lines("- Tea ^tea\n\t- Hot [[Trip#^far|↗]]\n- Dough\n\t- Tea\n\t- Hot [[#^tea|↗]]"));
  assert.deepEqual(blocks.flatMap((one) => ("runs" in one ? [[one.runs[0]![0], "cards" in one ? one.cards : undefined]] : [])), [["Dough", undefined], ["Tea", undefined], ["Hot", ["#^tea"]]]);
  assert.deepEqual(more, ["Trip#^far"]);
});

test("comments never go online, whether in a line or over several", () => {
  const { blocks } = draftOf("x", lines("Fine %%not this%% here\n%%\nnor this\n%% but this\n<!-- no\nno --> yes\n`%% code %%`"));
  assert.deepEqual(blocks.map((one) => ("runs" in one ? one.runs.map(([text]) => text).join("") : "")), ["Fine  here", "but this", "yes", "%% code %%"]);
});

test("words keep their looks and web links, a link to a note only its words", () => {
  assert.deepEqual(runsOf("a **_b_** [c *d*](https://x.y) [[Note#^id]] [[Note|e]] 5 \\* 3 `\\*` ![[z.png]]"), [["a "], ["b", "ib"], [" "], ["c ", "", "https://x.y"], ["d", "i", "https://x.y"], [" Note e 5 * 3 "], ["\\*", "c"]]);
});

test("a card is found by its name, with what is inside it and nothing beside it", () => {
  const note = lines("- Before\n- Priya: we had agreed ^priya\n\t- By Tuesday we all knew.\n\t\t- Deeper [[A#^b|↗]]\n\t- ![[talk.jpg]]\n- After\n- Only this ^only\n- **Reading** takes six minutes ^bold\n\n## Part\nInside\n### Under\nMore\n## Next\nNo");
  assert.deepEqual(cardAt(note, "^priya"), {
    title: "Priya: we had agreed",
    size: "2 lines and a picture",
    whole: false,
    body: [{ kind: "text", runs: [["By Tuesday we all knew."]] }, { kind: "item", depth: 1, sign: "", runs: [["Deeper"]] }, { kind: "picture", picture: "talk.jpg" }],
  });
  assert.deepEqual(cardAt(note, "^only"), { title: "Only this", size: "", whole: true, body: [] });
  assert.deepEqual([cardAt(note, "^bold")!.title, cardAt(note, "^bold")!.size], ["Reading", "1 line"]);
  assert.deepEqual([cardAt(note, "Part")!.title, cardAt(note, "Part")!.size], ["Part", "3 lines"]);
  assert.equal(cardAt(note, "^gone"), null);
});

test("a long paragraph does not give itself away as its own title", () => {
  const long = `- ${"A sentence that goes on. ".repeat(20).trim()} ^long`;
  const card = cardAt([long], "^long")!;
  assert.ok(card.title.length < 160 && card.title.endsWith("…") && !card.whole);
  assert.equal(card.size, "1 line");
});

test("a source on a wrapped line belongs to its paragraph", () => {
  assert.deepEqual(blocksOf(["- One", "  goes on [[A#^b|↗]]"]), [{ kind: "text", runs: [["One"], [" "], ["goes on"]], cards: ["A#^b"] }]);
});
