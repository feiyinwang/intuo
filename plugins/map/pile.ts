import { el } from "../../features/look/dom.ts";

/** Cards of other notes that share a word, as a stack to spread out. */
export function pileOf(word: string, count: number, notes: string[], spread: () => void): HTMLElement {
  const [cards, from] = [`${count} card${count === 1 ? "" : "s"}`, notes.join(", ")];
  return el("button", { class: "map-pile", ariaLabel: `Show ${cards} with ${word} from ${from}`, onclick: spread },
    ...Array.from({ length: Math.min(2, count - 1) }, () => el("span", { class: "idea-sheet" })),
    el("span", { class: "map-pile-front card-frame" }, el("b", {}, word), el("span", { class: "map-pile-cards" }, cards), el("span", { class: "map-pile-notes" }, from)));
}
