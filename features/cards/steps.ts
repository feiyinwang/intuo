import { isolateHistory } from "@codemirror/commands";
import { ChangeSet, Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { OpenNote } from "../saving/open-note.ts";
import { difference } from "./card-actions.ts";
import { foldAfter } from "./folds.ts";
import { glide } from "./glide.ts";

/** How to take a change back later, whatever else happens to the note until then. */
export type Back = { undo: () => void; stop: () => void };

/** One change that goes through these texts, so that each place stays a change of its own. */
export function through(texts: Text[]): ChangeSet {
  return texts.slice(1).reduce((all, text, index) => all.compose(ChangeSet.of(difference(texts[index]!, text), texts[index]!.length)), ChangeSet.empty(texts[0]!.length));
}

export function backOf(note: OpenNote, changes: ChangeSet, before: Text): Back {
  let back = changes.invert(before);
  const stop = note.listen((more) => (back = back.map(more)));
  return { stop, undo: () => note.change(back) };
}

/** Brings a note through these texts, as one step to undo when it is on screen. */
export function writeSteps(note: OpenNote, steps: string[][], view?: EditorView): Back {
  const before = note.text;
  const texts = [before, ...steps.map((lines) => Text.of(lines.length ? lines : [""]))];
  const changes = through(texts);
  if (view && !changes.empty) glide(view, { changes, effects: foldAfter(texts.at(-1)!, null), annotations: isolateHistory.of("full"), userEvent: "move" });
  else if (!changes.empty) note.change(changes);
  return backOf(note, changes, before);
}

/** What the button of a notice does: takes all of it back, or lets go of it when the notice leaves. */
export function undoing(backs: Back[], after = () => {}): [{ name: string; run: () => void }, () => void] {
  return [{ name: "Undo", run: () => (backs.forEach(({ undo }) => undo()), after()) }, () => backs.forEach(({ stop }) => stop())];
}
