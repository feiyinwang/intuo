import { type EditorState, type Extension, type Range, StateEffect, StateField, type Text } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, type Panel, showPanel, WidgetType } from "@codemirror/view";
import { engine, openOutside, type WebPage } from "../engine-link/link.ts";
import { el, icon, iconButton, withTip } from "../look/dom.ts";
import { inline } from "../write/inline.ts";

const WEB = /^https?:\/\/\S+$/i;

/** A page is asked for once. What it said is shown below the words, or folded into its chip. */
type Found = { page: WebPage; shown: boolean };
type Known = "asked" | Found;
type Chip = { from: number; to: number; address: string; title: string; known: Known | undefined };
type Chips = { known: ReadonlyMap<string, Known>; all: Chip[]; looks: DecorationSet };

const learn = StateEffect.define<{ address: string; known: Known | undefined }>();

/** The links with a name of their own, and the addresses whose name is on its way. */
function read(doc: Text, known: Chips["known"]): Chips {
  const all: Chip[] = [];
  for (let number = 1; number <= doc.lines; number++) {
    const { from, text } = doc.line(number);
    for (const { kind, from: start, to, marks, target } of inline(text)) {
      const about = known.get(target);
      const title = kind === "link" ? text.slice(marks[0]![1], marks[1]![0]) : target.replace(/^https?:\/\/(?:www\.)?/i, "");
      if (WEB.test(target) && (kind === "link" || (kind === "url" && about === "asked"))) all.push({ from: from + start, to: from + to, address: target, title, known: about });
    }
  }
  return { known, all, looks: Decoration.set(all.map((chip) => Decoration.replace({ widget: new ChipLook(chip) }).range(chip.from, chip.to) as Range<Decoration>)) };
}

const chips = StateField.define<Chips>({
  create: ({ doc }) => read(doc, new Map()),
  update(chips, { effects, docChanged, newDoc }) {
    const news = effects.filter((effect) => effect.is(learn));
    if (!docChanged && !news.length) return chips;
    const known = new Map(chips.known);
    for (const { value } of news) value.known ? known.set(value.address, value.known) : known.delete(value.address);
    return read(newDoc, known);
  },
  provide: (field) => [EditorView.decorations.from(field, ({ looks }) => looks), EditorView.atomicRanges.of((view) => view.state.field(field).looks)],
});

/** Where something a page names is. A page can name nonsense. */
function onPage(path: string, address: string): string {
  try {
    return new URL(path, address).href;
  } catch {
    return "";
  }
}

function signOf(address: string, known: Known | undefined): Element {
  const globe = icon("web");
  if (typeof known !== "object") return globe;
  const src = onPage(known.page.icon || "/favicon.ico", address);
  if (!src) return globe;
  const image = el("img", { class: "link-sign", src, alt: "" });
  image.onerror = () => image.replaceWith(globe);
  return image;
}

class ChipLook extends WidgetType {
  readonly chip: Chip;
  constructor(chip: Chip) {
    super();
    this.chip = chip;
  }
  override eq({ chip }: ChipLook): boolean {
    return chip.address === this.chip.address && chip.title === this.chip.title && chip.known === this.chip.known;
  }
  toDOM(view: EditorView): HTMLElement {
    const { address, title, known } = this.chip;
    const chip = el("button", { class: "link-chip", tabIndex: -1 }, signOf(address, known), el("span", {}, title));
    if (known === "asked") chip.classList.add("asked");
    const shown = typeof known === "object" && known.shown;
    chip.ariaExpanded = `${shown}`;
    chip.onclick = () => {
      if (typeof known === "object") view.dispatch({ effects: learn.of({ address, known: { ...known, shown: !shown } }) });
      else if (!known) void ask(view, address);
      view.focus();
    };
    return withTip(chip, shown ? "Hide the preview" : "Show the preview");
  }
  override ignoreEvent(): boolean {
    return true;
  }
}

function preview(view: EditorView, address: string, found: Found): HTMLElement {
  const { title, about, site, picture } = found.page;
  const remove = () => {
    const changes = view.state.field(chips).all.filter((chip) => chip.address === address).map(({ from, to }) => ({ from, to }));
    view.dispatch({ changes, userEvent: "delete" });
    view.focus();
  };
  const words = el("span", { class: "link-words" }, el("span", { class: "link-site" }, signOf(address, found), site || new URL(address).hostname.replace(/^www\./, "")), el("strong", {}, title), el("span", {}, about));
  const open = withTip(el("button", { class: "link-open", onclick: () => void openOutside(address) }, words), "Open in the browser");
  const src = picture && onPage(picture, address);
  if (src) {
    const image = el("img", { class: "link-picture", src, alt: "" });
    image.onerror = () => image.remove();
    open.append(image);
  }
  return el("div", { class: "link-preview" }, open, iconButton("close", "Delete link", remove));
}

/** One preview for each page linked to. The ones that stay are left alone while words are typed. */
function previews(view: EditorView): Panel {
  const dom = el("div", { class: "link-previews" });
  let there = new Map<string, HTMLElement>();
  const show = () => {
    const shown = view.state.field(chips).all.flatMap(({ address, known }) => (typeof known === "object" && known.shown ? [[address, known] as const] : []));
    const next = new Map(shown.map(([address, found]) => [address, there.get(address) ?? preview(view, address, found)]));
    for (const [address, gone] of there) if (!next.has(address)) gone.remove();
    for (const [address, one] of next) if (!there.has(address)) dom.append(one);
    there = next;
  };
  return { dom, mount: show, update: ({ state, startState }) => void (state.field(chips) !== startState.field(chips) && show()) };
}

/** The address that ends where these words do. */
function addressBefore(state: EditorState, at: number): string | undefined {
  const line = state.doc.lineAt(at);
  return inline(line.text).find(({ kind, to }) => kind === "url" && line.from + to === at)?.target;
}

/** Puts the page's own name where its address stands. Words typed meanwhile stay. */
async function ask(view: EditorView, address: string): Promise<void> {
  const before = view.state.field(chips).known.get(address);
  view.dispatch({ effects: learn.of({ address, known: "asked" }) });
  const page = typeof before === "object" ? before.page : await engine("webPage", { address }).catch(() => null);
  const named = page && `[${page.title.replace(/[[\]\\\s]+/g, " ").trim()}](${/[()]/.test(address) ? `<${address}>` : address})`;
  const changes = named ? view.state.field(chips).all.filter((chip) => chip.known === "asked" && chip.address === address).map(({ from, to }) => ({ from, to, insert: named })) : [];
  view.dispatch({ changes, effects: learn.of({ address, known: page ? { page, shown: true } : undefined }) });
}

/** A web address becomes a chip when it is pasted, or typed and followed by a space. */
export const linkChips: Extension = [
  chips,
  showPanel.of(previews),
  EditorView.domEventHandlers({
    paste(event, view) {
      const address = event.clipboardData?.getData("text/plain").trim() ?? "";
      if (!WEB.test(address)) return false;
      event.preventDefault();
      view.dispatch(view.state.replaceSelection(`${address} `), { userEvent: "input", scrollIntoView: true });
      return true;
    },
  }),
  EditorView.updateListener.of(({ transactions, changes, state, view }) => {
    if (!transactions.some((one) => one.isUserEvent("input"))) return;
    changes.iterChanges((_from, _to, _start, end, inserted) => {
      const words = inserted.toString();
      const address = /\s$/.test(words) && addressBefore(state, end - (words.length - words.trimEnd().length));
      if (address) void ask(view, address);
    });
  }),
];
