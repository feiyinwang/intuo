import { isolateHistory } from "@codemirror/commands";
import { ChangeSet, type Extension, Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { childIndent, stepOf } from "../cards/move-cards.ts";
import { type Card, headingLevel, isBlank } from "../cards/read-cards.ts";
import { type Back, backOf, through, writeSteps } from "../cards/steps.ts";
import { openLink } from "../links/follow.ts";
import { linkName } from "../links/link-name.ts";
import { picturesIn } from "../pictures/picture.ts";
import type { OpenNote } from "../saving/open-note.ts";
import { linkLine } from "../write/link-line.ts";
import { itemTitle, listLine, nextMarker } from "../write/list-line.ts";
import { plainWords } from "../write/plain-words.ts";
import { placeId, sourceMark, sourcesOf, tailOf, withoutId, withoutName } from "../write/place-id.ts";
import { nameCard } from "./link-cards.ts";

type Place = { note: OpenNote; card: () => Card | undefined; view?: EditorView };
/** A line on its way into another card. What isn't prose, like code, a table or a picture, can't hold a mark at its end. */
type Line = { text: string; prose: boolean };

const FENCE = /^\s*(`{3,}|~{3,})/;

/** The words of a card as running text: no bullets, no names, nothing about where that card came from itself. Code and tables stay as they are. */
export function running(lines: string[], card: Card): Line[] {
  const found: Line[] = [];
  let fence: { mark: string; indent: number } | undefined;
  for (const line of lines.slice(card.first, card.last + 1)) {
    const mark = FENCE.exec(line)?.[1];
    if (fence || mark) {
      const indent = fence?.indent ?? line.search(/\S/);
      found.push({ text: line.slice(Math.min(indent, line.search(/\S|$/))), prose: false });
      if (!fence) fence = { mark: mark!, indent };
      else if (mark?.startsWith(fence.mark)) fence = undefined;
      continue;
    }
    if (isBlank(line)) {
      if (found.length && found.at(-1)!.text) found.push({ text: "", prose: false });
      continue;
    }
    if (linkLine(line)) continue;
    const words = withoutId(line);
    const start = itemTitle(words)?.start ?? listLine(words)?.start ?? (headingLevel(words) ? words.search(/[^#\s]|$/) : 0);
    const text = words.slice(start).trim();
    if (text) found.push({ text, prose: !/^[|>]/.test(text) && !(picturesIn(text).length && !plainWords(text)) });
  }
  while (found.length && !found.at(-1)!.text) found.pop();
  return found;
}

/** Puts a mark on the last line that can hold one, else on a line of its own. */
function marked(words: Line[], mark: string): Line[] {
  const at = words.findLastIndex(({ prose }) => prose);
  return at < 0 ? [...words, { text: mark, prose: true }] : words.with(at, { text: `${words[at]!.text} ${mark}`, prose: true });
}

/** Adds text at the end of a card, the way the card goes on there: in the same paragraph, or as one more line of its list. Also tells the last line that was added. */
export function addBehind(lines: string[], card: Card, words: Line[]): { lines: string[]; at: number } {
  const put = (added: string[], before: string[] = []) => ({ lines: lines.toSpliced(card.last + 1, 0, ...before, ...added), at: card.last + before.length + added.length });
  if (card.form === "heading") return put(words.map(({ text }) => text), [""]);
  const own = lines.slice(card.first, card.last + 1);
  const last = card.form === "numbers" ? listLine(own.findLast((line) => listLine(line)?.indent === "")!) : null;
  if (last || (card.form === "bullet" && own.slice(1).some((line) => listLine(line)))) {
    const indent = last ? "" : childIndent(own, stepOf(lines));
    let marker = last?.marker ?? "-";
    let code = false;
    return put(words.filter(({ text }) => text).map(({ text, prose }, index) => {
      const goesOn = index > 0 && (code || (!prose && !picturesIn(text).length));
      if (FENCE.test(text)) code = !code;
      if (goesOn) return `${indent}${" ".repeat(marker.length + 1)}${text}`;
      if (last) marker = nextMarker(marker);
      return `${indent}${marker} ${text}`;
    }));
  }
  const item = card.form === "paragraph" ? null : listLine(own[0]!);
  const indent = item ? item.indent + " ".repeat(item.marker.length + 1) : "";
  // A blank line ends a paragraph, and with it the card.
  const added = words.filter(({ text }) => item || text).map(({ text }) => (text ? indent + text : ""));
  // The name of a paragraph only counts at its very end.
  const id = card.form === "paragraph" ? placeId(lines[card.last]!)?.id : undefined;
  if (!id) return put(added);
  return { lines: lines.toSpliced(card.last, 1, withoutName(lines[card.last]!), ...added.slice(0, -1), `${added.at(-1)!} ^${id}`), at: card.last + added.length };
}

/** Writes the words of a card of another note behind those of this one, as text of its own. That card stays where it is, and a mark nobody sees links the two. `at` is where the new words end. */
export async function linkInto(from: Place, into: Place): Promise<{ backs: Back[]; at: number }> {
  const name = await linkName(from.note.path);
  const [card, target] = [from.card(), into.card()];
  if (!card || !target) throw new Error("that card is gone");
  const lines = from.note.text.toJSON();
  let words = running(lines, card);
  if (!words.length) throw new Error("that card has no words");
  const backs: Back[] = [];
  // A name that no link can hold only costs the way back, not the words.
  if (name !== null) {
    const end = nameCard(lines, card);
    backs.push(writeSteps(from.note, [end.lines]));
    words = marked(words, sourceMark(`${name}#${end.part}`));
  }
  const { note, view } = into;
  const before = note.text;
  const next = addBehind(before.toJSON(), target, words);
  // In the line of a picture the cursor would bring out its marks.
  while (picturesIn(next.lines[next.at]!).length && next.at > target.last + 1) next.at--;
  let at = next.lines.slice(0, next.at).reduce((sum, line) => sum + line.length + 1, 0);
  at += tailOf(next.lines[next.at]!)?.from ?? next.lines[next.at]!.length;
  if (view) {
    // On screen it is a step of the page, so that the keys take it back too.
    // At the end of the card's last line and not before the next card, so that every step stays in this one.
    const end = before.line(target.last + 1);
    const added = Text.of(["", ...next.lines.slice(target.last + 1, target.last + 1 + next.lines.length - before.lines)]);
    const changes = next.lines[target.last] === end.text ? ChangeSet.of({ from: end.to, insert: added }, before.length) : through([before, Text.of(next.lines)]);
    view.dispatch({ changes, annotations: isolateHistory.of("full"), userEvent: "move" });
    backs.unshift(backOf(note, changes, before));
  } else backs.unshift(writeSteps(note, [next.lines]));
  return { backs, at };
}

/** Text that came from another card opens that card on the right with the command key, as a link does. */
export const live = (path: string): Extension => EditorView.domEventHandlers({
  mousedown: (event, view) => {
    if (!(event.metaKey || event.ctrlKey) || event.button !== 0) return false;
    const at = view.posAtCoords({ x: event.clientX, y: event.clientY });
    const target = at === null ? undefined : sourcesOf(view.state.doc.lineAt(at).text)[0];
    if (!target) return false;
    event.preventDefault();
    void openLink({ kind: "wiki", target }, path, true);
    return true;
  },
});
