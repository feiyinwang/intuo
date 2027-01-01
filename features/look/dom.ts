type Props<Tag extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[Tag], "style" | "dataset">> & { class?: string };

/** Makes an element with its properties and children. */
export function el<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, props: Props<Tag> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[Tag] {
  const { class: name, ...rest } = props;
  const element = Object.assign(document.createElement(tag), rest);
  if (name) element.className = name;
  element.append(...children);
  return element;
}

export const ICONS = {
  back: "M10 3 5 8l5 5",
  forward: "m6 3 5 5-5 5",
  previous: "m3.5 10 4.5-4.5 4.5 4.5",
  next: "m3.5 6 4.5 4.5 4.5-4.5",
  close: "m4 4 8 8m0-8-8 8",
  sidebar: "M2.5 3.5h11v9h-11zM6 3.5v9",
  panel: "M2.5 3.5h11v9h-11zM10 3.5v9",
  search: "M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm3.5-1L14 14",
  today: "M3 3.5h10v10H3zM3 6.5h10M5.5 2v2.5M10.5 2v2.5M8.8 9.2h1.7v1.7H8.8z",
  note: "M4 2.5h5.5L12.5 5.5v8h-8.5zM6.5 7.5h3.5M6.5 10h3.5",
  pin: "M6 2.5h4L9.5 7l2 2h-7l2-2zM8 9v4.5",
  send: "M8 13V3M3.5 7.5 8 3l4.5 4.5",
  more: "M2.9 8a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0M7.4 8a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0M11.9 8a.6.6 0 1 0 1.2 0 .6.6 0 1 0-1.2 0",
  remove: "M3 4.5h10M6.5 4.5v-2h3v2M4.5 4.5l.5 9h6l.5-9M6.7 7v4M9.3 7v4",
  add: "M8 3v10M3 8h10",
  web: "M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zM2 8h12M8 2c-3.6 3.5-3.6 8.5 0 12 3.6-3.5 3.6-8.5 0-12z",
  share: "M8 9.8V2.3M5.2 5 8 2.2 10.8 5M5 7.2H3.5v6.3h9V7.2H11",
  bullets: "M6.5 4h7M6.5 8h7M6.5 12h7M2.6 4h.01M2.6 8h.01M2.6 12h.01",
  numbers: "M6.5 4h7M6.5 8h7M6.5 12h7M2 3l1-.6v3.2M1.9 10.4h1.7L1.9 13h1.8",
  toDo: "M5 2.8h6A2.2 2.2 0 0 1 13.2 5v6a2.2 2.2 0 0 1-2.2 2.2H5A2.2 2.2 0 0 1 2.8 11V5A2.2 2.2 0 0 1 5 2.8zm.6 5.4 1.7 1.7 3.2-3.6",
  quote: "M3 3v10M6.5 5h7M6.5 8h7M6.5 11h4",
  down: "M8 3v10M3.5 8.5 8 13l4.5-4.5",
  twice: "M3 3h7v7H3zM6 13h5.5a1.5 1.5 0 0 0 1.5-1.5V6",
  copy: "M6 6h7v7H6zM10 3H4.5A1.5 1.5 0 0 0 3 4.5V10",
  tick: "m4 8.5 2.7 2.7L12 5.5",
  levels: "M8 2.5 14 5.5 8 8.5 2 5.5zM2 8l6 3 6-3M2 10.5l6 3 6-3",
} as const;
export type Icon = keyof typeof ICONS;

export function icon(name: Icon): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  svg.appendChild(document.createElementNS(svg.namespaceURI!, "path")).setAttribute("d", ICONS[name]);
  return svg;
}

/** Shows these words when the pointer rests on it, with `keys` like "Mod-Shift-o". */
export function withTip<T extends HTMLElement>(part: T, words: string, keys = ""): T {
  Object.assign(part.dataset, { tip: words, keys });
  return part;
}

/** `middle` stands on a card or a panel, `large` in the writing box. `roomy` is large on a phone. */
type IconSize = "small" | "middle" | "large" | "roomy";

/** A button that shows only an icon, and says its name to everyone else. */
export function iconButton(name: Icon, label: string, onclick: (event: MouseEvent) => void, { keys, size = "small", main = false }: { keys?: string | undefined; size?: IconSize; main?: boolean } = {}): HTMLButtonElement {
  return withTip(el("button", { class: `icon-button size-${size}${main ? " main" : ""}`, ariaLabel: label, onclick }, icon(name)), label, keys);
}

type WordLook = {
  /** One in a view is `main`. `plain` is only words, for the way back. */
  look?: "main" | "quiet" | "plain";
  /** Inside a notice, a card or a slot. */
  small?: boolean;
  icon?: Icon;
};

/** A button with words. */
export function wordButton(words: string, onclick: (event: MouseEvent) => void, { look = "quiet", small = false, icon: sign }: WordLook = {}): HTMLButtonElement {
  return el("button", { class: `button ${look}${small ? " small" : ""}`, onclick }, ...(sign ? [icon(sign)] : []), words);
}

/** Dragging this moves the window. */
export function windowHandle<T extends HTMLElement>(part: T): T {
  part.dataset.tauriDragRegion = "";
  return part;
}
