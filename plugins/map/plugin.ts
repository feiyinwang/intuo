import { type ChangeSet, type Extension, type Text, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { addCommands } from "../../features/commands/commands.ts";
import { addFace, type Face, turnFace } from "../../features/panes/panes.ts";

const QUIET = 600;
/** A line of ours that links to an idea of the same note by its words. */
const BY_WORDS = /(?:From|Linked to|↔) .*\[\[#[^^]/;

const KEYS = "Mod-Shift-m";
const map: Face = { name: "Map", keys: KEYS, icon: "levels", open: async (page, back) => (await import("./map.ts")).openMap(page, back) };

/** Adds the map to every pane. Its code is loaded when it is first opened. */
export function addMap(): void {
  addFace(map);
  addCommands({ name: "Show this note as a map, or as text again", keys: [KEYS], run: () => turnFace(map) });
}

/** Links between the cards of a note keep up when a card gets another name. */
export function mapLinks(path: string): Extension {
  let before: Text | undefined;
  let changes: ChangeSet | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const quiet = async () => {
    const [text, since] = [before!, changes!];
    [before, changes] = [undefined, undefined];
    for (const line of text.iterLines()) if (BY_WORDS.test(line)) return (await import("./edits.ts")).keepNames(path, text, since);
  };
  return EditorView.updateListener.of((update) => {
    if (!update.docChanged) return;
    const typed = update.transactions.some((one) => one.docChanged && one.annotation(Transaction.addToHistory) !== false);
    if (!typed && !changes) return;
    before ??= update.startState.doc;
    changes = changes?.compose(update.changes) ?? update.changes;
    clearTimeout(timer);
    timer = setTimeout(quiet, QUIET);
  });
}
