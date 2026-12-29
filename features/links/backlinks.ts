import { StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, ViewPlugin, WidgetType } from "@codemirror/view";
import { engine, type Mention, onChangedOutside } from "../engine-link/link.ts";
import { el, withTip, wordButton } from "../look/dom.ts";
import { popup } from "../look/popup.ts";
import { titleOf } from "../page/title.ts";
import { show } from "../panes/panes.ts";
import { withoutId } from "../write/place-id.ts";
import { plainWords } from "../write/plain-words.ts";

const setNumbers = StateEffect.define<DecorationSet>();

const numbers = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(shown, transaction) {
    const set = transaction.effects.find((effect) => effect.is(setNumbers));
    return set ? set.value : shown.map(transaction.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});

class Count extends WidgetType {
  readonly mentions: Mention[];
  constructor(mentions: Mention[]) {
    super();
    this.mentions = mentions;
  }
  override eq(other: Count): boolean {
    return other.mentions === this.mentions;
  }
  override ignoreEvent(): boolean {
    return true;
  }
  toDOM(view: EditorView): HTMLElement {
    const button = countButton(view, this.mentions, () => {
      const line = view.state.doc.lineAt(view.posAtDOM(button));
      return line.from + withoutId(line.text).length;
    });
    return button;
  }
}

function countButton(view: EditorView, mentions: Mention[], end?: () => number): HTMLButtonElement {
  const label = `${mentions.length} ${mentions.length === 1 ? "note mentions" : "notes mention"} this`;
  const button = withTip(el("button", { class: "link-count", ariaLabel: label, onpointerdown: (event) => event.preventDefault(), onmousedown: (event) => event.preventDefault() }, `${mentions.length}`), label);
  button.onclick = () => showMentions(view, button, mentions, end);
  return button;
}

/** The sentences that link here. Insert puts a link back, at the cursor or after the paragraph. */
function showMentions(view: EditorView, button: HTMLElement, mentions: Mention[], end?: () => number): void {
  const insert = ({ link }: Mention) => {
    const { main } = view.state.selection;
    const at = view.hasFocus ? main.head : end!();
    const before = at > 0 ? view.state.sliceDoc(at - 1, at) : "";
    const text = `${before && !/[\s(（“"]/.test(before) ? " " : ""}[[${link}]]`;
    view.dispatch({ changes: { from: at, insert: text }, ...(view.hasFocus && { selection: { anchor: at + text.length } }), userEvent: "input" });
    list.hidePopover();
  };
  const rows = mentions.map((mention) =>
    el(
      "div",
      { class: "mention" },
      el(
        "button",
        { class: "mention-words", onclick: (event) => (list.hidePopover(), void show(mention.path, event.metaKey || event.ctrlKey)) },
        el("span", { class: "mention-title" }, titleOf(mention.path)),
        el("span", {}, plainWords(mention.line)),
      ),
      ...(end || view.hasFocus ? [Object.assign(wordButton("Insert", () => insert(mention), { small: true }), { onmousedown: (event: MouseEvent) => event.preventDefault() })] : []),
    ),
  );
  const { left } = view.contentDOM.getBoundingClientRect();
  const { top, height } = button.getBoundingClientRect();
  const list = popup(new DOMRect(left, top, 0, height), rows, "mentions");
}

/** The numbers on the right: beside the title for the whole note, beside a line for that line. */
export function backlinks(path: string) {
  return [
    numbers,
    ViewPlugin.define((view) => {
      let gone = false;
      const load = async () => {
        const { doc } = view.state;
        const { mentions, lines } = await engine("mentions", { path });
        if (gone || view.state.doc !== doc || doc.lines !== lines) return;
        const byLine = Map.groupBy(mentions.filter((one) => one.about !== null), (one) => one.about!);
        const shown = [...byLine].map(([line, some]) => Decoration.widget({ widget: new Count(some), side: 1 }).range(doc.line(line).to));
        view.dispatch({ effects: setNumbers.of(Decoration.set(shown, true)) });
        const title = view.scrollDOM.querySelector(".page-title");
        title?.parentElement!.querySelector(".link-count")?.remove();
        // Beside the title and not in it, so that the title is only the name.
        if (mentions.length) title?.after(countButton(view, mentions));
      };
      const stop = onChangedOutside(() => void load());
      setTimeout(load);
      return {
        destroy() {
          gone = true;
          stop();
        },
      };
    }),
  ];
}
