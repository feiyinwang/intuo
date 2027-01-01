import { type EditorView, WidgetType } from "@codemirror/view";
import { el, iconButton } from "../look/dom.ts";
import { addressOf, notePath, picturesIn } from "../pictures/picture.ts";
import { linkLine } from "../write/link-line.ts";
import { listLine } from "../write/list-line.ts";
import { tickBox } from "../write/look.ts";
import { plainWords } from "../write/plain-words.ts";
import { titleAndRest } from "../write/title-and-rest.ts";
import { picturesBehind } from "./behind.ts";
import { cardAt, linesOf } from "./folds.ts";
import type { Behind } from "./tucked.ts";
import { shareCard } from "../share/share.ts";
import { addInside, aim, deleteCard, dragCard, enterCard, enterInner, keyOnCard } from "./card-actions.ts";

/** A card in a row: where it starts, counted from the row, and its markdown. */
export type Shown = { at: number; text: string; behind: Behind[] };

const PREVIEW_LINES = 6;
const PREVIEW_LETTERS = 200;
/** From here a title is a sentence, and set lighter. */
const SENTENCE = 60;
const ROW = 242;
const SLIP_ROW = 125;
/** Cards lie a little askew, like paper. */
const TILTS = [-0.9, 0.7, -0.5, 0.9, 0.6, -0.8];

/** The paper that shows behind a card, more of it the more there is inside. A card made from two others has at least theirs. */
function sheets(lines: number, cards: number): HTMLElement[] {
  return Array.from({ length: Math.max(lines > 12 ? 3 : lines > 3 ? 2 : lines ? 1 : 0, Math.min(cards, 3)) }, () => el("div", { class: "sheet" }));
}

/** Shown while the pointer or the keyboard is on the card. */
function cardButtons(view: EditorView, title: string, from: () => number, add: (view: EditorView, from: number) => void): HTMLElement {
  return el(
    "div",
    { class: "card-tools" },
    iconButton("remove", "Delete card", (event) => (event.stopPropagation(), deleteCard(view, from())), { size: "middle", main: true }),
    iconButton("share", "Share card", (event) => (event.stopPropagation(), share(view, from())), { size: "middle", main: true }),
    iconButton("add", `Add to ${title}`, (event) => (event.stopPropagation(), add(view, from())), { size: "middle", main: true }),
  );
}

/** Shows how a card looks to others, before it is copied or saved. */
export function share(view: EditorView, from: number): void {
  const card = cardAt(view.state, from);
  if (card) void shareCard(view.state.facet(notePath), linesOf(view.state.doc), card.first, card.last);
}

/** A low card: nothing inside to look into. */
export function isSlip(text: string): boolean {
  return !text.trimEnd().includes("\n") && !picturesIn(text).length;
}

const sameBehind = (mine: Behind[], others: Behind[]) => mine.length === others.length && mine.every((one, index) => one.target === others[index]!.target && one.shown === others[index]!.shown && one.text === others[index]!.text);

/** The same card always lies the same way. */
function tiltOf(text: string): number {
  let sum = 0;
  for (let index = 0; index < text.length; index++) sum = (sum * 31 + text.charCodeAt(index)) % 9973;
  return TILTS[sum % TILTS.length]!;
}

export class CardRow extends WidgetType {
  readonly cells: Shown[][];
  /** Whether these cards are inside the open one. */
  readonly inner: boolean;
  /** Where the card starts that the box points at, counted from the row. */
  readonly aimed: number;
  constructor(cells: Shown[][], inner: boolean, aimed: number) {
    super();
    this.cells = cells;
    this.inner = inner;
    this.aimed = cells.flat().some((card) => card.at === aimed) ? aimed : -1;
  }
  override eq(other: CardRow): boolean {
    const [mine, others] = [this.cells.flat(), other.cells.flat()];
    return other.inner === this.inner && other.aimed === this.aimed && others.length === mine.length && other.cells[0]!.length === this.cells[0]!.length && mine.every((card, index) => card.text === others[index]!.text && card.at === others[index]!.at && sameBehind(card.behind, others[index]!.behind));
  }
  override get estimatedHeight(): number {
    return this.cells.flat().every((card) => isSlip(card.text)) ? SLIP_ROW : ROW;
  }
  override ignoreEvent(): boolean {
    return true;
  }
  toDOM(view: EditorView): HTMLElement {
    const row = el("div", { class: `card-row${this.inner ? " inner-row" : ""}` });
    for (const cell of this.cells) row.append(el("div", { class: "card-cell" }, ...cell.map((card) => this.card(view, row, card))));
    return row;
  }

  private card(view: EditorView, row: HTMLElement, { at, text, behind }: Shown): HTMLElement {
    const from = () => view.posAtDOM(row) + at;
    const enter = this.inner ? enterInner : enterCard;
    const [first = "", ...others] = text.split("\n");
    const { title, rest } = titleAndRest(first);
    const preview = [...rest.map((words) => ({ words, line: 0 })), ...others.flatMap((line, index) => (behind.length && linkLine(line) === "From" ? [] : { words: plainWords(line), line: index + 1 }))].filter(({ words }) => words);
    /** Words of a line, with the box to tick in front when the line is a to-do. */
    const shown = (words: string, line: number) => {
      const task = listLine(line ? others[line - 1]! : first)?.task;
      return task ? [tickBox(view, task === "x", () => view.state.doc.line(view.state.doc.lineAt(from()).number + line).from), words] : [words];
    };
    const lines = others.filter((line) => line.trim() && !linkLine(line));
    const path = view.state.facet(notePath);
    const picture = text.split("\n").flatMap(picturesIn)[0];
    const image = picture && el("img", { class: "card-picture", src: addressOf(path, picture.source), alt: "", draggable: false });
    if (image) image.onerror = () => image.remove();
    const looks = ["card", isSlip(text) ? "slip" : "", !preview.length && title.length > SENTENCE ? "sentence" : "", at === this.aimed ? "aimed" : ""];
    const card = el(
      "div",
      { class: looks.filter(Boolean).join(" "), tabIndex: 0, role: "button", ariaLabel: `Open card: ${title}`, onclick: () => enter(view, from()), onkeydown: (event) => keyOnCard(view, card, from(), event, enter) },
      ...sheets(lines.length, behind.length),
      el(
        "div",
        { class: "card-front card-frame" },
        ...(image ? [image] : behind.length ? [picturesBehind(path, behind)] : []),
        el("div", { class: "card-title" }, el("span", {}, ...shown(title, 0))),
        ...(preview.length ? [el("div", { class: "card-preview" }, ...preview.slice(0, PREVIEW_LINES).map(({ words, line }) => el("p", {}, ...(line ? shown(words.slice(0, PREVIEW_LETTERS), line) : [words.slice(0, PREVIEW_LETTERS)]))))] : []),
        ...(lines.length || behind.length ? [el("div", { class: "card-count" }, [...(lines.length ? [countOf(lines)] : []), ...(behind.length ? [behind.length === 1 ? "1 card" : `${behind.length} cards`] : [])].join(", "))] : []),
      ),
      cardButtons(view, title, from, this.inner ? addInside : aim),
    );
    card.style.setProperty("--tilt", `${tiltOf(text)}deg`);
    card.dataset.at = `${at}`;
    if (!this.inner) card.onpointerdown = (event) => dragCard(view, card, from(), event);
    return card;
  }
}

function countOf(lines: string[]): string {
  const tasks = lines.flatMap((line) => listLine(line)?.task || []);
  if (tasks.length) return `${tasks.filter((task) => task === "x").length} of ${tasks.length} done`;
  return lines.length === 1 ? "1 line" : `${lines.length} lines`;
}
