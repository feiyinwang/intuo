import { Prec } from "@codemirror/state";
import { type EditorView, keymap, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { addDays, dayName } from "../daily/dates.ts";
import { engine } from "../engine-link/link.ts";
import { el } from "../look/dom.ts";
import { popup, putBeside } from "../look/popup.ts";
import { noteName } from "../search/note-name.ts";

/** A new page has no link here: it is called what stands there when it is taken. */
type Offer = { title: string; detail: string; link?: string };
type Asked = { from: number; query: string; sign: string };

const MOST = 8;
const DAYS: [string, number][] = [["Today 今天", 0], ["Tomorrow 明天", 1], ["Yesterday 昨天", -1]];
/** `[[` anywhere, or `@` where a word can start. */
const START = /(\[\[|【【)([^[\]\n]*)$|(?<![\p{Script=Latin}\p{N}.@_-])(@)([^\s@[\]][^@[\]\n]*|)$/u;

export function askedAt(before: string): { sign: string; query: string } | null {
  const found = START.exec(before);
  if (!found) return null;
  const query = found[2] ?? found[4] ?? "";
  return query.includes("#") || query.includes("|") ? null : { sign: found[1] ?? found[3]!, query };
}

async function offers({ query, sign }: Asked): Promise<Offer[]> {
  const words = query.trim().toLowerCase();
  const days = DAYS.filter(([title]) => title.toLowerCase().split(" ").some((name) => name.startsWith(words))).map(([title, days]) => {
    const link = dayName(addDays(new Date(), days));
    return { title, detail: link, link };
  });
  const notes = (await engine("names", { query, limit: MOST })).map(({ path, link }) => ({ title: link.slice(link.lastIndexOf("/") + 1), detail: path.slice(0, Math.max(path.lastIndexOf("/"), 0)), link }));
  const name = noteName(query);
  const known = notes.some(({ title }) => title.toLowerCase() === name.toLowerCase());
  const added = name && !known && sign !== "@" ? [{ title: `New page “${name}”`, detail: "" }] : [];
  return words || sign === "@" ? [...days, ...notes, ...added] : [...notes, ...days];
}

class Menu {
  private readonly view: EditorView;
  private dom: HTMLElement | undefined;
  private found: Offer[] = [];
  private chosen = 0;
  private asked: Asked | undefined;
  /** Where Escape closed the list, so it stays closed there. */
  private shut = -1;

  constructor(view: EditorView) {
    this.view = view;
  }

  update(update: ViewUpdate): void {
    const typed = update.transactions.some((one) => one.isUserEvent("input") || one.isUserEvent("delete"));
    if (typed ? update.docChanged : this.dom && (update.selectionSet || update.docChanged)) void this.look();
    if (update.focusChanged && !update.view.hasFocus) this.close();
  }

  destroy(): void {
    this.close();
  }

  get open(): boolean {
    return this.dom !== undefined;
  }

  close(): void {
    this.asked = undefined;
    this.dom?.remove();
    this.dom = undefined;
  }

  shutHere(): void {
    this.shut = this.asked?.from ?? -1;
    this.close();
  }

  private async look(): Promise<void> {
    const { state } = this.view;
    const { head, empty } = state.selection.main;
    const line = state.doc.lineAt(head);
    const found = empty ? askedAt(line.text.slice(0, head - line.from)) : null;
    if (!found) this.shut = -1;
    const from = found ? head - found.query.length - found.sign.length : -1;
    if (!found || from === this.shut) return this.close();
    const asked = (this.asked = { ...found, from });
    const offered = await offers(asked);
    if (this.asked !== asked) return;
    if (!offered.length) return this.close();
    this.found = offered;
    this.show(from);
  }

  private show(from: number): void {
    const rows = this.found.map(({ title, detail }, index) =>
      el("div", { class: "picker-row", role: "option", onpointermove: () => this.mark(index), onpointerdown: (event) => (event.preventDefault(), this.take(index)) }, el("span", { class: "picker-title" }, title), el("span", { class: "picker-detail" }, detail)),
    );
    const at = this.view.coordsAtPos(from);
    if (!at) return this.close();
    const box = this.view.dom.closest(".box")?.getBoundingClientRect();
    const place = box ?? new DOMRect(at.left, at.top, 0, at.bottom - at.top);
    if (!this.dom) {
      this.dom = popup(place, [], "link-menu", "manual");
      this.dom.role = "listbox";
    }
    this.dom.replaceChildren(...rows);
    putBeside(this.dom, place);
    this.chosen = 0;
    this.mark(0);
  }

  mark(index: number): void {
    this.chosen = (index + this.found.length) % this.found.length;
    for (const [at, row] of [...this.dom!.children].entries()) row.setAttribute("aria-selected", `${at === this.chosen}`);
    this.dom!.children[this.chosen]!.scrollIntoView({ block: "nearest" });
  }

  move(by: number): void {
    this.mark(this.chosen + by);
  }

  take(index = this.chosen): void {
    const { state } = this.view;
    const offer = this.found[index];
    if (!offer || !this.asked) return;
    const { from, query } = this.asked;
    const { head } = state.selection.main;
    const to = state.sliceDoc(head, head + 2) === "]]" ? head + 2 : head;
    const insert = `[[${offer.link ?? noteName(query)}]]`;
    this.view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, userEvent: "input.complete" });
    this.close();
  }
}

const menu = ViewPlugin.fromClass(Menu);

const whenOpen = (run: (menu: Menu) => void) => (view: EditorView) => {
  const shown = view.plugin(menu);
  if (!shown?.open || view.composing) return false;
  run(shown);
  return true;
};

/** Typing `[[` or `@` offers pages to link to. */
export const completeLinks = [
  menu,
  Prec.highest(
    keymap.of([
      { key: "ArrowDown", run: whenOpen((menu) => menu.move(1)) },
      { key: "ArrowUp", run: whenOpen((menu) => menu.move(-1)) },
      { key: "Enter", run: whenOpen((menu) => menu.take()) },
      { key: "Tab", run: whenOpen((menu) => menu.take()) },
      { key: "Escape", run: whenOpen((menu) => menu.shutHere()) },
    ]),
  ),
];
