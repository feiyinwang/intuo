import { isolateHistory } from "@codemirror/commands";
import { ChangeSet, type Extension, Text } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { Card } from "../cards/read-cards.ts";
import { type Back, backOf, through, writeSteps } from "../cards/steps.ts";
import { openLink } from "../links/follow.ts";
import { linkName } from "../links/link-name.ts";
import { picturesIn } from "../pictures/picture.ts";
import type { OpenNote } from "../saving/open-note.ts";
import { sourceMark, sourcesOf, tailOf } from "../write/place-id.ts";
import { nameCard } from "./link-cards.ts";
import { addBehind, type Line, marked, running } from "./quote.ts";

type Place = { note: OpenNote; card: () => Card | undefined; view?: EditorView };
/** Writes the words of a card of another note behind those of this one, as text of its own. That card stays where it is, and a mark nobody sees links the two. `at` is where the new words end. */
export async function linkInto(from: Place, into: Place): Promise<{ backs: Back[]; at: number }> {
  const name = await linkName(from.note.path);
  const [card, target] = [from.card(), into.card()];
  if (!card || !target) throw new Error("that card is gone");
  const lines = from.note.text.toJSON();
  // A thing to do stays in sight over there, so it isn't written down twice.
  let words = running(lines, card).map(({ lead, text, prose }): Line => ({ lead, text, prose }));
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
