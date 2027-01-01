import { defaultKeymap, history, historyKeymap, isolateHistory, redo, undo } from "@codemirror/commands";
import { Compartment, EditorSelection, EditorState, type StateCommand } from "@codemirror/state";
import { Decoration, EditorView, keymap, placeholder, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { cardShown, leaveCard, rewrite } from "../cards/card-actions.ts";
import { aimAt, cardAt, cardsField, linesOf } from "../cards/folds.ts";
import { engine } from "../engine-link/link.ts";
import { completeLinks } from "../links/complete.ts";
import { linkChips } from "../link-chips/link-chips.ts";
import { toCard } from "../links/to-card.ts";
import { flyFrom, rise, slipBehind } from "../look/motion.ts";
import { el, iconButton } from "../look/dom.ts";
import { choosePictures } from "../pictures/add-pictures.ts";
import { pictures } from "../pictures/pictures.ts";
import type { OpenNote } from "../saving/open-note.ts";
import { bracketsToDo, continueList, deleteBullet } from "../write/keys.ts";
import { listLine } from "../write/list-line.ts";
import { markerOf } from "../write/look.ts";
import { titleAndRest } from "../write/title-and-rest.ts";
import { addToCard, addToNote, firstLevel, hasWords, levelsOf } from "./compose.ts";

const tabsOf = (line: string) => /^\t*/.exec(line)![0].length;

const newLine: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection;
  const line = state.doc.lineAt(main.from).text;
  dispatch(state.update(state.replaceSelection(`\n${"\t".repeat(tabsOf(line))}`), { scrollIntoView: true, userEvent: "input" }));
  return true;
};

/** Changes the level of every selected line. A line goes at most one deeper than the one above. */
const level = (by: 1 | -1): StateCommand => ({ state, dispatch }) => {
  const [first, last] = [state.selection.main.from, state.selection.main.to].map((at) => state.doc.lineAt(at).number);
  const levels = levelsOf(linesOf(state.doc));
  const changes = [];
  for (let number = first!; number <= last!; number++) {
    const line = state.doc.line(number);
    const most = number > 1 ? levels[number - 2]! + 1 : 1;
    if (by > 0 && levels[number - 1]! < most) changes.push({ from: line.from, insert: "\t" });
    if (by < 0 && tabsOf(line.text)) changes.push({ from: line.from, to: line.from + 1 });
  }
  const change = state.changes(changes);
  dispatch(state.update({ changes: change, selection: state.selection.map(change, 1), userEvent: "input.indent" }));
  return true;
};

const backspace: StateCommand = ({ state, dispatch }) => {
  const { main } = state.selection;
  const line = state.doc.lineAt(main.head);
  const tabs = tabsOf(line.text);
  return main.empty && tabs > 0 && main.head <= line.from + tabs ? level(-1)({ state, dispatch }) : false;
};

function looks(view: EditorView) {
  const lines = linesOf(view.state.doc);
  const levels = levelsOf(lines);
  const first = firstLevel(lines);
  const found = lines.flatMap((text, index) => {
    const { from } = view.state.doc.line(index + 1);
    const item = listLine(text);
    // A sign without a space after it can still become something else.
    const marked = item && item.start > item.indent.length + item.marker.length ? item : null;
    const start = marked?.start ?? tabsOf(text);
    if (!start) return [];
    const look = Decoration.line({ class: levels[index] ? "item deeper" : "item", attributes: { style: `--depth:${Math.max(levels[index]! - first, 0)}` } });
    return [look.range(from), markerOf(marked?.marker ?? "-", marked?.task ?? "").range(from, from + start)];
  });
  return Decoration.set(found);
}

const levels = ViewPlugin.fromClass(
  class {
    looks;
    constructor(view: EditorView) {
      this.looks = looks(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged) this.looks = looks(update.view);
    }
  },
  { decorations: (plugin) => plugin.looks, provide: (own) => EditorView.atomicRanges.of((view) => view.plugin(own)?.looks ?? Decoration.none) },
);

/** Where ideas are written before they go into the note. */
export class Box {
  readonly dom: HTMLElement;
  private readonly page: EditorView;
  private readonly note: OpenNote;
  readonly view: EditorView;
  private readonly sender = iconButton("send", "Send", () => (this.send(), this.focus()), { keys: "Mod-Enter", size: "large", main: true });
  private readonly target = el("div", { class: "box-target" });
  /** The open card keeps getting new words until the person lets it go. */
  private letGo = false;
  private readonly hint = new Compartment();
  private lastSent: { words: string; doc: EditorState["doc"] } | undefined;
  private keeping: Promise<void> | undefined;
  private kept: string;

  constructor(page: EditorView, note: OpenNote, draft: string) {
    this.page = page;
    this.note = note;
    this.kept = draft;
    this.view = new EditorView({
      state: EditorState.create({
        doc: draft,
        selection: { anchor: draft.length },
        extensions: [
          keymap.of([
            { key: "Mod-Enter", run: () => this.send() },
            { key: "Shift-Enter", run: newLine },
            { key: "Enter", run: () => this.enter() },
            { key: "Tab", run: level(1), shift: level(-1) },
            { key: "Backspace", run: deleteBullet },
            { key: "Backspace", run: backspace },
            { key: "Mod-z", run: () => this.takeBack() },
            { key: "Mod-Shift-z", run: () => redo(this.view) || redo(page) },
            { key: "Escape", run: () => this.escape() },
          ]),
          history(),
          keymap.of([...historyKeymap, ...defaultKeymap]),
          this.hint.of(placeholder("Write an idea, or drop a picture")),
          levels,
          bracketsToDo,
          completeLinks,
          toCard(note.path),
          linkChips,
          pictures(note.path, "as a thing"),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ spellcheck: "true", autocorrect: "on", autocapitalize: "sentences", "aria-label": "Write an idea" }),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            this.showSender();
            this.keeping ??= this.keep();
          }),
        ],
      }),
    });
    this.sender.classList.add("send");
    this.showSender();
    this.dom = el("div", { class: "box" }, this.target, iconButton("add", "Add pictures", () => choosePictures(this.view), { size: "large" }), this.view.dom, this.sender);
    this.dom.onpointerdown = (event) => {
      if (event.target !== this.dom) return;
      event.preventDefault();
      this.focus();
    };
  }

  private get words(): string {
    return this.view.state.doc.toString();
  }

  /** There is nothing to send in an empty box. */
  private showSender(): void {
    this.sender.disabled = !hasWords(this.words);
  }

  private get openFrom(): number | null {
    return this.page.state.field(cardsField).open?.from ?? null;
  }

  /** The card that gets the next words: the one whose plus was pressed, else the open one. */
  private get goal(): number | null {
    return this.page.state.field(cardsField).aimed?.from ?? (this.letGo ? null : this.openFrom);
  }

  focus(): void {
    this.view.focus();
  }

  /** Puts words after what is in the box. */
  say(words: string): void {
    this.put(this.words.trim() ? `${this.words.trimEnd()}\n${words}` : words);
    this.focus();
  }

  close(): void {
    this.view.destroy();
  }

  /** Shows which card the words will go into. */
  aim(write: boolean): void {
    this.letGo = false;
    this.showTarget();
    if (write) this.focus();
  }

  private showTarget(): void {
    const from = this.goal;
    this.view.dispatch({ effects: this.hint.reconfigure(placeholder(from === null ? "Write an idea, or drop a picture" : "Write a line in it")) });
    const line = from === null ? "" : this.page.state.doc.lineAt(from).text;
    this.target.replaceChildren(...(from === null ? [] : [el("span", {}, `Add to ${titleAndRest(line).title}`), iconButton("close", "Write a new card instead", () => this.release())]));
  }

  /** Lets go of the card the plus chose first, then of the open one. */
  private release(): void {
    if (this.page.state.field(cardsField).aimed) this.page.dispatch({ effects: aimAt(this.page.state, null) });
    else this.letGo = true;
    this.showTarget();
    this.focus();
  }

  private enter(): boolean {
    const { state } = this.view;
    const line = state.doc.lineAt(state.selection.main.head);
    if (line.text.trim()) return continueList(this.view) || newLine(this.view);
    if (tabsOf(line.text)) return level(-1)(this.view);
    return this.send();
  }

  private escape(): boolean {
    if (this.goal !== null) this.release();
    else if (!leaveCard(this.page)) this.page.focus();
    return true;
  }

  private send(): boolean {
    const { words, page } = this;
    if (!hasWords(words) || !this.note.writable) return true;
    const lines = linesOf(page.state.doc);
    const { goal } = this;
    const place = this.dom.getBoundingClientRect();
    const card = goal === null ? undefined : cardAt(page.state, goal);
    const composed = card ? addToCard(lines, card, words) : addToNote(lines, words);
    const before = new Set(page.contentDOM.children);
    rewrite(page, composed.lines, this.openFrom);
    this.showTarget();
    this.lastSent = { words, doc: page.state.doc };
    this.put("");
    const at = page.state.doc.line(composed.first + 1).from;
    page.dispatch({ effects: EditorView.scrollIntoView(at, { y: "nearest", yMargin: 24 }) });
    requestAnimationFrame(() => {
      if (this.openFrom !== null) {
        if (card) rise([...page.contentDOM.children].filter((line) => !before.has(line)), place);
        return;
      }
      const shown = card ? cardShown(page, goal!) : [...page.dom.querySelectorAll<HTMLElement>(".card")].at(-1);
      if (shown) card ? void slipBehind(shown, words, place) : flyFrom(shown, place);
    });
    return true;
  }

  private takeBack(): boolean {
    if (this.words) return undo(this.view);
    const sent = this.lastSent?.doc === this.page.state.doc ? this.lastSent.words : "";
    undo(this.page);
    if (sent) this.put(sent);
    this.showTarget();
    return true;
  }

  private put(words: string): void {
    this.view.dispatch({ changes: { from: 0, to: this.view.state.doc.length, insert: words }, selection: EditorSelection.cursor(words.length), annotations: isolateHistory.of("full") });
  }

  /** Keeps unsent words with the engine. Sent ones are forgotten only once the note has them. */
  private async keep(): Promise<void> {
    try {
      while (this.words !== this.kept) {
        const { words } = this;
        if (!words) await this.note.settled();
        if (words !== this.words) continue;
        await engine("keepDraft", { path: this.note.path, text: words });
        this.kept = words;
      }
    } finally {
      this.keeping = undefined;
    }
  }
}

