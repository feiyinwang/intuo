import { el } from "../../features/look/dom.ts";

/** Cards of other notes that share a word, as one card of the Map with the others behind it. A click spreads them out. */
export function pileOf(word: string, count: number, notes: string[], spread: () => void): HTMLElement {
  const [cards, from] = [`${count} card${count === 1 ? "" : "s"}`, notes.join(", ")];
  return el("button", { class: "idea map-pile", ariaLabel: `Show ${cards} with ${word} from ${from}`, onclick: spread },
    ...(count > 1 ? [el("span", { class: "idea-sheet" })] : []),
    el("span", { class: "idea-front card-frame" }, el("span", { class: "idea-title" }, el("mark", {}, word)), el("span", { class: "idea-words" }, cards), el("span", { class: "idea-tag" }, from)));
}
