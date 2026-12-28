import { el } from "../look/dom.ts";

export type Choice = { title: string; detail?: string; keys?: string; pick: (beside: boolean) => void };

type Options = {
  placeholder: string;
  /** What is typed already. */
  value?: string;
  /** Called on every key. A slow answer to old text is thrown away. */
  find: (query: string) => Choice[] | Promise<Choice[]>;
};

let close: (() => void) | undefined;

export function pick({ placeholder, value = "", find }: Options): void {
  close?.();
  const before = document.activeElement as HTMLElement | null;
  const input = el("input", { class: "picker-input", placeholder, value, ariaLabel: placeholder, spellcheck: false, autocomplete: "off" });
  const list = el("div", { class: "picker-list", role: "listbox" });
  const box = el("div", { class: "picker", role: "dialog", ariaModal: "true", ariaLabel: placeholder }, input, list);
  const shade = el("div", { class: "picker-shade" }, box);
  let choices: Choice[] = [];
  let chosen = 0;
  let asked = 0;

  const leave = () => {
    shade.remove();
    close = undefined;
    before?.focus();
  };
  const take = (index: number, beside: boolean) => {
    const choice = choices[index];
    if (!choice) return;
    leave();
    choice.pick(beside);
  };
  const mark = (index: number) => {
    list.children[chosen]?.setAttribute("aria-selected", "false");
    chosen = index;
    list.children[chosen]?.setAttribute("aria-selected", "true");
    list.children[chosen]?.scrollIntoView({ block: "nearest" });
  };
  const show = async () => {
    const ask = ++asked;
    const found = await find(input.value);
    if (ask !== asked) return;
    choices = found;
    list.replaceChildren(
      ...choices.map((choice, index) =>
        el(
          "div",
          { class: "picker-row pressable", role: "option", onpointermove: () => index !== chosen && mark(index), onclick: (event) => take(index, event.metaKey || event.ctrlKey) },
          el("span", { class: "picker-title" }, choice.title),
          el("span", { class: "picker-detail" }, choice.detail ?? ""),
          ...(choice.keys ? [el("kbd", {}, choice.keys)] : []),
        ),
      ),
    );
    mark(0);
  };
  input.oninput = () => void show();
  shade.onpointerdown = (event) => event.target === shade && leave();
  shade.onkeydown = (event) => {
    if (event.isComposing) return;
    if (event.key === "ArrowDown") mark(Math.min(chosen + 1, choices.length - 1));
    else if (event.key === "ArrowUp") mark(Math.max(chosen - 1, 0));
    else if (event.key === "Enter") take(chosen, event.metaKey || event.ctrlKey);
    else if (event.key === "Escape") leave();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  close = leave;
  document.body.append(shade);
  input.focus();
  input.select();
  void show();
}
