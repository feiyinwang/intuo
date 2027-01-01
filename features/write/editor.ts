import { defaultKeymap, deleteLine, history, historyField, historyKeymap } from "@codemirror/commands";
import { Annotation, type ChangeSet, EditorState, type Extension, Prec, type Text, Transaction } from "@codemirror/state";
import { drawSelection, EditorView, keymap } from "@codemirror/view";
import type { OpenNote } from "../saving/open-note.ts";
import { bracketsToDo, continueList, deleteBullet, indent, keepOffMarkers, outdent } from "./keys.ts";
import { liveLook } from "./look.ts";
import { cleanCopies, freshIds, joinBackward, joinForward, keepBeforeId, noLoneSource } from "./place-id.ts";

const fromNote = Annotation.define<true>();

const listKeys = Prec.high(
  keymap.of([
    { key: "Enter", run: continueList },
    { key: "Backspace", run: deleteBullet },
    { key: "Backspace", run: joinBackward },
    { key: "Delete", run: joinForward },
    { key: "Tab", run: indent, shift: outdent },
  ]),
);

/** Undo and cursor of a note no pane shows, for as long as its text stays the same. */
const left = new WeakMap<OpenNote, { text: Text; state: EditorState }>();

/** An editor on an open note. Every change goes to the note, and from there to the other panes. */
export function editor(note: OpenNote, parent: HTMLElement, more: Extension = []): EditorView {
  const receive = (changes: ChangeSet) =>
    view.dispatch({ changes, annotations: [fromNote.of(true), Transaction.addToHistory.of(false)] });
  const before = left.get(note);
  const same = before?.text === note.text ? before.state : undefined;
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: note.text,
      ...(same && { selection: same.selection }),
      extensions: [
        more,
        listKeys,
        bracketsToDo,
        keepOffMarkers,
        keepBeforeId,
        noLoneSource,
        cleanCopies,
        freshIds,
        history(),
        same ? historyField.init(() => same.field(historyField)) : [],
        keymap.of([{ key: "Mod-d", run: deleteLine }, ...historyKeymap, ...defaultKeymap]),
        drawSelection(),
        liveLook,
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ spellcheck: "true", autocorrect: "on", autocapitalize: "sentences", "aria-label": "Note" }),
        EditorState.readOnly.of(!note.writable),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !update.transactions.some((one) => one.annotation(fromNote))) note.change(update.changes, receive);
        }),
      ],
    }),
  });
  const stop = note.listen(receive);
  const destroy = view.destroy.bind(view);
  view.destroy = () => {
    left.set(note, { text: note.text, state: view.state });
    stop();
    destroy();
  };
  return view;
}
