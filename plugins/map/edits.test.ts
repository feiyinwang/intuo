import assert from "node:assert/strict";
import { test } from "node:test";
import { ChangeSet, type ChangeSpec, Text } from "@codemirror/state";
import { cardsFromParagraphs, followNames } from "./edits.ts";
import { Tree } from "./tree.ts";

/** The note after one word in it was changed, and links by words followed. */
function renamed(text: string, word: string, now: string): string {
  const before = Text.of(text.split("\n"));
  const at = text.lastIndexOf(word);
  const changes = ChangeSet.of({ from: at, to: at + word.length, insert: now }, before.length);
  const after = changes.apply(before);
  const edits: ChangeSpec[] = followNames(before, changes);
  return ChangeSet.of(edits, after.length).apply(after).toString();
}

test("links by words follow an idea that gets other words", () => {
  assert.equal(renamed("- Grind\n\t- ↔ [[#Time|Time]]: longer\n- Time", "Time", "Duration"), "- Grind\n\t- ↔ [[#Duration|Time]]: longer\n- Duration");
  assert.equal(renamed("## Grind\n\nLinked to [[#Time|Time]]\n\n## Time", "Time", "Duration"), "## Grind\n\nLinked to [[#Duration|Time]]\n\n## Duration");
  assert.equal(renamed("- Grind\n\t- Linked to [[#^t1|Time]]\n- Time ^t1", "Time", "Duration"), "- Grind\n\t- Linked to [[#^t1|Time]]\n- Duration ^t1");
  assert.equal(renamed("- Grind\n\t- ↔ [[#Time|Time]]\n- Time\n- Heat", "Heat", "Warm"), "- Grind\n\t- ↔ [[#Time|Time]]\n- Time\n- Warm");
});

test("each paragraph becomes a card and keeps its words", () => {
  assert.equal(cardsFromParagraphs(new Tree("# Day\n\nOne line\nand more\n\n> quoted\n\nTwo".split("\n"))).join("\n"), "# Day\n\n- One line\n  and more\n\n> quoted\n\n- Two");
});
