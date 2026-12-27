import { el } from "../look/dom.ts";
import { addressOf, picturesIn } from "../pictures/picture.ts";
import { titleAndRest } from "../write/title-and-rest.ts";

const LINES = 2;
const ASK = "What connects them?";

type Asked = { cards: { path: string; text: string }[]; words: string; linked: boolean };
type On = { type: (words: string) => void; end: (words: string) => void; back: () => void };
export type Question = { dom: HTMLElement; cards: HTMLElement[]; ask: HTMLElement; field: HTMLTextAreaElement };

/** A card that lies still while the question is open. */
function lying(path: string, text: string): HTMLElement {
  const { title, rest } = titleAndRest(text);
  const picture = text.split("\n").flatMap(picturesIn)[0];
  const image = picture && el("img", { src: addressOf(path, picture.source), alt: "" });
  if (image) image.onerror = () => image.remove();
  return el("div", { class: "meet-card" }, ...(image ? [image] : []), el("div", { class: "meet-title" }, title), ...rest.slice(0, LINES).map((words) => el("p", {}, words.slice(0, 200))));
}

/** The two cards, and below them the one question with one field and one button. */
export function question({ cards, words, linked }: Asked, on: On): Question {
  const lie = cards.map(({ path, text }) => lying(path, text));
  const done = el("button", { class: "meet-done", onclick: () => on.end(field.value.trim()) });
  const fit = () => {
    done.textContent = field.value.trim() || linked ? "Make a card" : "Just link them";
    done.disabled = linked && !field.value.trim();
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  };
  const field = el("textarea", { rows: 3, value: words, placeholder: "In your own words", ariaLabel: ASK, oninput: () => (on.type(field.value), fit()) });
  const ask = el(
    "div",
    { class: "meet-ask", role: "dialog", ariaLabel: ASK },
    el("h2", {}, ASK),
    field,
    el("div", { class: "meet-row" }, el("button", { class: "meet-back", onclick: on.back }, "Put them back"), done),
  );
  const dom = el("div", { class: "meet" }, el("div", { class: "meet-cards" }, ...lie), ask);
  dom.onkeydown = (event) => {
    // While Chinese is typed with letters, these keys belong to the list of words. Safari says so only by 229.
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") on.back();
    else if (event.key === "Enter" && event.target === field && !event.shiftKey && !done.disabled) on.end(field.value.trim());
    else if (event.key !== "Enter" || event.target !== field || event.shiftKey) return;
    event.preventDefault();
    event.stopPropagation();
  };
  dom.onpointerdown = (event) => {
    if (ask.contains(event.target as Node)) return;
    event.preventDefault();
    if (!field.value.trim()) on.back();
  };
  requestAnimationFrame(fit);
  fit();
  return { dom, cards: lie, ask, field };
}
