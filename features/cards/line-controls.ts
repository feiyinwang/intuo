import { isolateHistory } from "@codemirror/commands";
import type { TransactionSpec } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { shownKeys } from "../commands/commands.ts";
import { copyLink } from "../engine-link/link.ts";
import { el, type Icon, icon, iconButton } from "../look/dom.ts";
import { popup } from "../look/popup.ts";
import { listLine } from "../write/list-line.ts";
import { withoutId } from "../write/place-id.ts";
import { plainWords } from "../write/plain-words.ts";
import { rawBlockAt, rawBlocks } from "../write/raw-blocks.ts";
import { type Block, blockAt, changed, copied, doubled, indentOf, type Kind, KINDS, kindOf, lineBelow, moved, type Part, placeAt, recounted, removed, type Shown, staysWhole, stepped, stepsIn } from "./blocks.ts";
import { cardEvents, deleteCard, deletedWords } from "./card-actions.ts";
import { cardAt, cardsField, linesOf } from "./folds.ts";
import { type Order, putInOrder } from "./move-to-do.ts";

const SIZE = 28;
const GAP = 4;
/** A taller line holds a picture, and the chip stays at its top. */
const TALL = 60;
const DRAG_AFTER = 6;
const SCROLL_EDGE = 40;
/** A pointer that only passes by opens nothing, and one that crosses to the menu has time for it. */
const OPEN_AFTER = 120;
const CLOSE_AFTER = 250;

const SIGNS: Record<Shown, Icon | "T" | "H1" | "H2" | "H3" | "H4" | "H5" | "H6"> = { text: "T", h1: "H1", h2: "H2", h3: "H3", h4: "H4", h5: "H5", h6: "H6", bullet: "bullets", numbers: "numbers", toDo: "toDo", quote: "quote", fixed: "more" };
const NAMES: Record<Kind, string> = { text: "Text", h1: "Heading 1", h2: "Heading 2", h3: "Heading 3", bullet: "Bullets", numbers: "Numbers", toDo: "To-do", quote: "Quote" };
const signOf = (kind: Shown): Node => (/^(T|H\d)$/.test(SIGNS[kind]) ? document.createTextNode(SIGNS[kind]) : icon(SIGNS[kind] as Icon));

/** What can be seen and changed now. Null while the page shows closed cards, which have buttons of their own. */
function partOf({ state }: EditorView): Part | null {
  const { open, folds } = state.field(cardsField);
  if (!open && folds.length) return null;
  const lineOf = (at: number) => state.doc.lineAt(at).number - 1;
  const raw = state.field(rawBlocks).map(({ from, to, kind }) => ({ first: lineOf(from), last: lineOf(to), kind }));
  const properties = raw[0]?.kind === "properties" ? raw[0].last + 1 : 0;
  const form = open && cardAt(state, open.from)?.form;
  const within = open ? { first: lineOf(open.from), last: lineOf(open.to) } : { first: properties, last: state.doc.lines - 1 };
  return { lines: linesOf(state.doc), raw, within, title: form === "bullet" || form === "heading" ? within.first : null, open: open !== null };
}

/** Line for line what is new, so that the rest keeps its place. */
function changesOf({ state: { doc } }: EditorView, order: Order): { from: number; to?: number; insert: string }[] {
  let after = -1;
  return order.flatMap(({ line, text }) => {
    if (line === null) return [{ from: after, insert: `\n${text}` }];
    const old = doc.line(line + 1);
    after = old.to;
    if (old.text === text) return [];
    let same = 0;
    while (same < Math.min(old.length, text.length) && old.text.at(-1 - same) === text.at(-1 - same)) same++;
    return [{ from: old.from, to: old.to - same, insert: text.slice(0, text.length - same) }];
  });
}

/** What a line becomes when it changes its kind. Null when it can't, when that would cut its card in two, or when the card makes something else of it. */
function asKind(view: EditorView, part: Part, block: Block, kind: Kind): TransactionSpec | null {
  const text = block.kind === "fixed" ? null : changed(part, block, kind);
  if (text === null) return null;
  const lines = part.lines.with(block.first, text);
  // It may have left one numbered list and come into another.
  const order = [part.lines, lines].reduce((order, lines) => recounted(order, lines, part.within, [block.first]), lines.map((text, line): Order[number] => ({ line, text })));
  const change = { changes: changesOf(view, order), annotations: isolateHistory.of("full"), userEvent: "input" };
  const after = linesOf(view.state.update(change).newDoc);
  const line = after[block.first]!;
  return kindOf(line) === kind && indentOf(line) === indentOf(text) && (!part.open || staysWhole(part.lines, after, part.within)) ? change : null;
}

/** The chip beside a line: what the line is, to hold for moving it, and with a menu. It shows under the pointer, or where a finger tapped, and the menu opens when the pointer rests on it. */
export const lineControls = ViewPlugin.fromClass(
  class {
    readonly view: EditorView;
    readonly chip = iconButton("more", "Change or move this line", () => this.press(), {});
    private readonly mark = el("div", { class: "drop-line", hidden: true });
    private line = 0;
    /** `stays` once it was clicked or has the keys. Before that it goes when the pointer does. */
    private menu: { dom: HTMLElement; stays: boolean; end: AbortController } | undefined;
    private resting: ReturnType<typeof setTimeout> | undefined;
    /** Ends a drag and leaves everything as it was. */
    private letGo: (() => void) | undefined;
    private dragged = false;
    held = Decoration.none;

    constructor(view: EditorView) {
      this.view = view;
      this.chip.classList.add("line-chip");
      this.chip.hidden = true;
      this.chip.tabIndex = -1;
      // Its menu says it.
      delete this.chip.dataset.tip;
      this.chip.ariaHasPopup = "menu";
      this.chip.onmousedown = (event) => event.preventDefault();
      this.chip.onpointerdown = (event) => this.hold(event);
      this.chip.onpointerenter = ({ pointerType, buttons }) => pointerType === "mouse" && !buttons && this.rest(true);
      this.chip.onpointerleave = () => this.rest(false);
      view.scrollDOM.append(this.chip, this.mark);
      view.scrollDOM.addEventListener("mousemove", (event) => this.follow(event.target as Element, event.clientY, event.buttons));
      view.scrollDOM.addEventListener("mouseleave", () => this.hide());
      view.scrollDOM.addEventListener("scroll", () => this.close());
      // A finger has no hover, so the line it tapped gets the chip.
      view.scrollDOM.addEventListener("pointerup", ({ pointerType, target, clientY }) => pointerType === "touch" && setTimeout(() => this.follow(target as Element, clientY, 0)));
    }

    update({ docChanged, geometryChanged, startState, state }: ViewUpdate): void {
      const sameCards = startState.field(cardsField) === state.field(cardsField);
      // A phone's keyboard moves the page right after the tap, and the chip goes along with its line.
      if (!docChanged && sameCards) return geometryChanged && !this.chip.hidden ? this.view.requestMeasure({ key: this, read: () => null, write: () => this.show(this.line + 1) }) : undefined;
      if (docChanged) this.letGo?.();
      if (docChanged) this.close();
      if (!this.letGo) this.hide();
    }

    destroy(): void {
      this.letGo?.();
      this.close();
      this.chip.remove();
      this.mark.remove();
    }

    private hide(): void {
      if (!this.menu) this.chip.hidden = true;
    }

    private follow(target: Element, y: number, buttons: number): void {
      if (this.menu || this.letGo || this.chip.contains(target)) return;
      const height = y - this.view.documentTop;
      if (buttons || this.view.composing || target.closest(".card-row, .page-head") || height < 0 || height > this.view.contentHeight) return this.hide();
      this.show(this.view.state.doc.lineAt(this.view.lineBlockAtHeight(height).from).number - 1);
    }

    /** Puts the chip beside a line, level with its first words. False when that line has none. */
    private show(number: number): boolean {
      const { view } = this;
      const { state } = view;
      const { open, folds } = state.field(cardsField);
      const raw = rawBlockAt(state, state.doc.line(number + 1).from);
      const line = raw ? state.doc.lineAt(raw.from) : state.doc.line(number + 1);
      const dom = view.domAtPos(line.from).node;
      const shown = (dom instanceof Element ? dom : dom.parentElement)?.closest<HTMLElement>(".cm-line");
      const words = view.coordsAtPos(line.from + (raw ? 0 : (listLine(line.text)?.start ?? 0)), 1);
      this.chip.hidden = true;
      if (!shown || !words || !line.text.trim() || raw?.kind === "properties" || (!open && folds.length)) return false;
      this.line = line.number - 1;
      this.chip.replaceChildren(signOf(raw ? "fixed" : kindOf(line.text)));
      const area = view.scrollDOM.getBoundingClientRect();
      const { top, left } = shown.getBoundingClientRect();
      const middle = words.bottom - words.top > TALL ? top + SIZE / 2 + GAP : (words.top + words.bottom) / 2;
      const start = shown.querySelector(".marker")?.getBoundingClientRect();
      this.chip.style.left = `${Math.max((start?.width ? start.left : raw ? left : words.left) - area.left - SIZE - GAP, 0)}px`;
      this.chip.style.top = `${middle - area.top + view.scrollDOM.scrollTop - SIZE / 2}px`;
      this.chip.hidden = false;
      return true;
    }

    /** For those who have no pointer: the menu of the line with the cursor. */
    atCursor(): void {
      this.close();
      if (this.show(this.view.state.doc.lineAt(this.view.state.selection.main.head).number - 1)) this.press();
    }

    /** A click keeps the menu open and gives it the keys, and another one closes it. */
    private press(): void {
      if (this.dragged) return;
      if (this.menu?.stays) return this.close();
      if (!this.menu) this.open();
      if (!this.menu) return;
      const { dom, end } = this.menu;
      this.menu.stays = true;
      const before = document.activeElement as HTMLElement | null;
      end.signal.addEventListener("abort", () => dom.contains(document.activeElement) && before?.focus({ preventScroll: true }));
      (dom.querySelector<HTMLElement>('[aria-checked="true"]') ?? dom.querySelector("button"))?.focus({ preventScroll: true });
    }

    /** The pointer came to the chip or its menu, or left them. */
    private rest(here: boolean): void {
      clearTimeout(this.resting);
      if (here && !this.menu) this.resting = setTimeout(() => !this.chip.hidden && !this.letGo && !this.view.composing && this.open(), OPEN_AFTER);
      if (!here && this.menu && !this.menu.stays) this.resting = setTimeout(() => this.close(), CLOSE_AFTER);
    }

    private open(): void {
      const part = partOf(this.view);
      const block = part && blockAt(part, this.line);
      if (!block) return;
      const dom = popup(this.chip.getBoundingClientRect(), this.rows(part, block), "line-menu", "manual");
      const end = new AbortController();
      this.menu = { dom, stays: false, end };
      this.chip.ariaExpanded = "true";
      dom.role = "menu";
      dom.ariaLabel = this.chip.ariaLabel;
      dom.onpointerenter = () => this.rest(true);
      dom.onpointerleave = () => this.rest(false);
      const all = [...dom.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
      const options = { signal: end.signal, capture: true };
      addEventListener("pointerdown", ({ target }) => !dom.contains(target as Node) && !this.chip.contains(target as Node) && this.close(), options);
      addEventListener("keydown", (event) => {
        const at = all.indexOf(document.activeElement as HTMLButtonElement);
        const inKinds = all[at]?.role === "menuitemradio";
        const rows = all.findIndex(({ role }) => role === "menuitem");
        const to = at < 0 ? undefined : { ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: inKinds ? rows : at + 1, ArrowUp: at - 1 }[event.key];
        if (event.key === "Escape") this.close();
        else if (to === undefined) return;
        else all[(to + all.length) % all.length]!.focus();
        event.preventDefault();
        event.stopPropagation();
      }, options);
    }

    private close(): void {
      clearTimeout(this.resting);
      if (!this.menu) return;
      const { dom, end } = this.menu;
      this.menu = undefined;
      end.abort();
      dom.hidePopover();
      this.chip.ariaExpanded = null;
      // Under the pointer it stays, or coming back would open the menu that was just closed.
      if (!this.chip.matches(":hover")) this.hide();
    }

    private rows(part: Part, block: Block): HTMLElement[] {
      const { view } = this;
      const { lines, open, within, title } = part;
      const copy = this.row("copy", "Copy", () => void copyLink(copied(part, block).map((line) => (block.kind === "fixed" ? line : withoutId(line))).join("\n")));
      if (view.state.readOnly) return [copy];
      const kinds = KINDS.map((kind) => {
        const change = kind === block.kind ? {} : asKind(view, part, block, kind);
        const words = NAMES[kind];
        return Object.assign(el("button", { role: "menuitemradio", ariaLabel: words, title: words, ariaChecked: `${kind === block.kind}`, disabled: !change, onclick: () => this.run(() => change && "changes" in change && view.dispatch(change)) }, signOf(kind)));
      });
      const keys = listLine(lines[block.first]!)?.task ? { up: "Mod-ArrowUp", down: "Mod-ArrowDown" } : { up: "", down: "" };
      const reorder = (sign: Icon, words: string, order: Order | null, key = "") => (order && this.fits(part, order) ? [this.row(sign, words, () => this.put(order, block), key)] : []);
      const whole = open && (block.first === title || (block.first === within.first && block.last === within.last));
      const gone = whole ? null : removed(part, block);
      const remove = () => {
        if (!gone) return deleteCard(view, view.state.field(cardsField).open!.from);
        putInOrder(view, gone, "keep");
        for (const { did } of view.state.facet(cardEvents)) did(deletedWords(lines.slice(block.first, block.last + 1), "the line"));
      };
      return [
        ...(block.kind === "fixed" ? [] : [el("div", { class: "kinds" }, ...kinds)]),
        ...reorder("send", "Move up", stepped(part, block, "up"), keys.up),
        ...reorder("down", "Move down", stepped(part, block, "down"), keys.down),
        this.row("add", "Add a line below", () => this.add(part, block)),
        ...(whole ? [] : reorder("twice", "Duplicate", doubled(part, block))),
        copy,
        ...(!gone || this.fits(part, gone) ? [this.row("remove", whole ? "Delete card" : "Delete", remove)] : []),
      ];
    }

    private row(sign: Icon, words: string, run: () => void, keys = ""): HTMLElement {
      return el("button", { class: "menu-row", role: "menuitem", onclick: () => this.run(run) }, icon(sign), words, ...(keys ? [el("kbd", {}, shownKeys(keys))] : []));
    }

    private run(act: () => void): void {
      this.close();
      act();
    }

    private fits({ open, lines, within }: Part, order: Order): boolean {
      return !open || staysWhole(lines, order.map(({ text }) => text), within);
    }

    private put(order: Order, { first, last }: Block): void {
      const { doc, selection } = this.view.state;
      const cursor = doc.lineAt(selection.main.head).number - 1;
      putInOrder(this.view, order, first <= cursor && cursor <= last ? "follow" : "keep");
    }

    private add(part: Part, block: Block): void {
      const { after, text } = lineBelow(part, block);
      const lines = part.lines.toSpliced(after + 1, 0, ...text.split("\n"));
      const at = after + text.split("\n").length;
      const order = recounted(lines.map((text, line) => ({ line: line <= after ? line : line <= at ? null : line - at + after, text })), lines, { first: part.within.first, last: part.within.last + at - after }, [at]);
      const anchor = order.slice(0, at + 1).reduce((sum, { text }) => sum + text.length + 1, -1);
      this.view.dispatch({ changes: changesOf(this.view, order), selection: { anchor }, annotations: isolateHistory.of("full"), userEvent: "input", scrollIntoView: true });
      this.view.focus();
    }

    /** Follows the pointer with the line in the hand, and shows where it would land. To the side it goes in or out. */
    private hold(down: PointerEvent): void {
      const { view } = this;
      this.dragged = false;
      if (!this.menu) clearTimeout(this.resting);
      if (down.button || view.state.readOnly) return;
      const part = partOf(view);
      const block = part && blockAt(part, this.line);
      if (!block) return;
      const own = indentOf(part.lines[block.first]!);
      const step = Number.parseFloat(getComputedStyle(view.contentDOM).getPropertyValue("--step"));
      const { scrollDOM, state } = view;
      const edge = this.chip.getBoundingClientRect().right + GAP - stepsIn(own) * step;
      const hand = el("div", { class: "line-held" }, plainWords(part.lines[block.first]!) || "…");
      let place: { gap: number; indent: string } | null = null;
      let last = down;
      let scrolling = 0;

      const look = () => {
        const area = scrollDOM.getBoundingClientRect();
        const [x, y] = [last.clientX, last.clientY];
        hand.style.left = `${x + 12}px`;
        hand.style.top = `${y + 8}px`;
        place = null;
        if (x > area.left - SCROLL_EDGE && x < area.right + SCROLL_EDGE && y > area.top - SCROLL_EDGE && y < area.bottom + SCROLL_EDGE) {
          const over = view.lineBlockAtHeight(y - view.documentTop);
          const above = y - view.documentTop > (over.top + over.bottom) / 2;
          const found = placeAt(part, block, state.doc.lineAt(above ? over.to : over.from).number - (above ? 0 : 1));
          const wanted = stepsIn(own) + (x - down.clientX) / step;
          const indent = found?.indents.reduce((best, one) => (Math.abs(stepsIn(one) - wanted) < Math.abs(stepsIn(best) - wanted) ? one : best));
          if (found && indent !== undefined) place = { gap: found.gap, indent };
        }
        this.mark.hidden = !place;
        if (!place) return;
        const beside = place.gap > part.within.first ? view.lineBlockAt(state.doc.line(place.gap).to).bottom : view.lineBlockAt(state.doc.line(place.gap + 1).from).top;
        const left = edge + stepsIn(place.indent) * step;
        this.mark.style.top = `${beside + view.documentTop - area.top + scrollDOM.scrollTop}px`;
        this.mark.style.left = `${left - area.left}px`;
        this.mark.style.width = `${Math.max(view.contentDOM.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(view.contentDOM).paddingRight) - left, step)}px`;
      };
      const scroll = () => {
        const area = scrollDOM.getBoundingClientRect();
        const by = last.clientY < area.top + SCROLL_EDGE ? -1 : last.clientY > area.bottom - SCROLL_EDGE ? 1 : 0;
        const before = scrollDOM.scrollTop;
        scrollDOM.scrollTop += by * 8;
        if (scrollDOM.scrollTop !== before) look();
        scrolling = requestAnimationFrame(scroll);
      };
      const stop = new AbortController();
      const options = { signal: stop.signal };
      const end = () => {
        stop.abort();
        cancelAnimationFrame(scrolling);
        hand.remove();
        this.mark.hidden = true;
        this.letGo = undefined;
        this.held = Decoration.none;
        setTimeout(() => (this.dragged = false));
      };
      this.letGo = end;
      addEventListener("pointermove", (move) => {
        if (move.pointerId !== down.pointerId) return;
        last = move;
        if (!this.dragged) {
          if (Math.hypot(move.clientX - down.clientX, move.clientY - down.clientY) < DRAG_AFTER) return;
          this.dragged = true;
          this.close();
          this.chip.hidden = true;
          document.body.append(hand);
          this.held = Decoration.set(Array.from({ length: block.last + 1 - block.first }, (_, index) => heldLine.range(state.doc.line(block.first + index + 1).from)));
          view.dispatch({});
          scroll();
        }
        look();
      }, options);
      addEventListener("pointerup", ({ pointerId }) => {
        if (pointerId !== down.pointerId) return;
        const moving = this.dragged;
        const at = place;
        end();
        if (!moving) return;
        view.dispatch({});
        const order = at && moved(part, block, at.gap, at.indent);
        if (order?.some(({ line, text }, index) => line !== index || text !== part.lines[index]) && this.fits(part, order)) this.put(order, block);
      }, options);
      const cancel = () => {
        end();
        view.dispatch({});
      };
      addEventListener("pointercancel", cancel, options);
      addEventListener("blur", cancel, options);
      addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || !this.dragged) return;
        event.stopPropagation();
        event.preventDefault();
        cancel();
      }, { ...options, capture: true });
    }
  },
  { decorations: ({ held }) => held },
);

const heldLine = Decoration.line({ class: "held" });

/** Opens the menu of the line with the cursor. */
export function changeLine(view: EditorView): void {
  view.plugin(lineControls)?.atCursor();
}
