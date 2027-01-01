import { el } from "./dom.ts";

export type Choice = {
  name: string;
  on: boolean;
  off?: boolean;
  /** What it means, below its name. */
  words?: string;
  /** A small picture of what it does. */
  looks?: HTMLElement;
  pick: () => void;
};

/** One of a few, all in sight. Those with words stand below each other, the others side by side. */
export function choices(label: string, all: Choice[]): HTMLElement {
  const buttons = all.map(({ name, on, off = false, words, looks, pick }) => {
    const inside = words ? [el("i", {}), el("span", {}, name, el("small", {}, words))] : [...(looks ? [looks] : []), name];
    const one = el("button", { role: "radio", ariaChecked: `${on}`, disabled: off, onclick: pick }, ...inside);
    one.dataset.name = name;
    return one;
  });
  return el("div", { class: "choices", role: "radiogroup", ariaLabel: label }, ...buttons);
}
