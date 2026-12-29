import { type ChangeSet, type Extension, type Text, Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { cardsField } from "../../features/cards/folds.ts";
import { addCommands } from "../../features/commands/commands.ts";
import { addFace, type Face, turnFace } from "../../features/panes/panes.ts";

const QUIET = 600;
/** A line of ours that links to an idea of the same note by its words. */
const BY_WORDS = /(?:From|Linked to|↔) .*\[\[#[^^]/;

const KEYS = "Mod-Shift-m";
const map: Face = { name: "Map", keys: KEYS, icon: "levels", open: async (page, back) => (await import("./map.ts")).openMap(page, back, taken()) };
/** The line of the card that the map opens with, when one was asked for. */
let asked: number | null = null;
const taken = () => {
  const line = asked;
  asked = null;
  return line;
};
const REST = 350;

/** Adds the map to every pane. Its code is loaded when it is first opened. */
export function addMap(): void {
  addFace(map);
  addCommands({ name: "Show this note as a map, or as text again", keys: [KEYS], run: () => turnFace(map) });
}

/** Tells under an open card that other notes have its words too. It comes once the card lies still, and goes with it. */
export function mapInvite(path: string): Extension {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return EditorView.updateListener.of(({ docChanged, startState, state, view }) => {
    const [was, now] = [startState.field(cardsField, false)?.open, state.field(cardsField, false)?.open];
    const stage = view.dom.parentElement;
    if (Boolean(was) === Boolean(now) && (was?.from === now?.from || docChanged)) {
      if (now && docChanged && stage?.querySelector(".map-invite")) void import("./invite.ts").then(({ written }) => written(stage));
      return;
    }
    clearTimeout(timer);
    if (stage?.querySelector(".map-invite")) void import("./invite.ts").then(({ endInvite }) => endInvite(stage));
    if (now) timer = setTimeout(async () => (await import("./invite.ts")).invite(view, path, (line) => {
      asked = line;
      turnFace(map);
    }), REST);
  });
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
