import { ChangeSet, type ChangeSpec, type Text } from "@codemirror/state";
import { openNote } from "../../features/saving/open-note.ts";
import { itemTitle, listLine } from "../../features/write/list-line.ts";
import { paragraphs, Tree } from "./tree.ts";

/** Every paragraph of a note without cards becomes one. The words stay. */
export function cardsFromParagraphs(tree: Tree): string[] {
  const lines = [...tree.lines];
  for (const [first, last] of paragraphs(tree)) {
    for (let line = first; line <= last; line++) lines[line] = (line === first ? "- " : "  ") + lines[line]!.trimStart();
  }
  return lines;
}

/** Where a line went when the note changed, or null when all its words are gone. */
export function lineAfter(before: Text, changes: ChangeSet, after: Text, line: number): number | null {
  const { from, to, text } = before.line(line + 1);
  const start = from + (itemTitle(text)?.start ?? listLine(text)?.start ?? 0);
  const now = changes.mapPos(start, 1);
  return start < to && now >= changes.mapPos(to, -1) ? null : after.lineAt(now).number - 1;
}

/** What to change so that links by words still mean the same idea after it got other words. */
export function followNames(before: Text, changes: ChangeSet): ChangeSpec[] {
  const after = changes.apply(before);
  const [old, now] = [new Tree(before.toJSON()), new Tree(after.toJSON())];
  return old.ties.flatMap((tie) => {
    if (tie.to === null || !tie.target.startsWith("#") || tie.target.startsWith("#^")) return [];
    const line = lineAfter(before, changes, after, tie.line);
    const first = lineAfter(before, changes, after, old.dot(tie.to).first);
    const target = first === null ? null : now.startingAt(first);
    if (line === null || target === null || now.ties.some((one) => one.line === line && one.target === tie.target && one.to === target)) return [];
    const { from, text } = after.line(line + 1);
    const at = text.indexOf(`[[${tie.target}`);
    return at < 0 ? [] : [{ from: from + at + 2, to: from + at + 2 + tie.target.length, insert: `#${now.address(target)}` }];
  });
}

/** Writes new names of ideas into the links to them, if nothing else changed meanwhile. */
export async function keepNames(path: string, before: Text, changes: ChangeSet): Promise<void> {
  const edits = followNames(before, changes);
  if (!edits.length) return;
  const note = await openNote(path);
  if (note.text.eq(changes.apply(before))) note.change(ChangeSet.of(edits, changes.newLength));
}
