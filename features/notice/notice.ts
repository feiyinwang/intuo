import { el } from "../look/dom.ts";

const SHOWN_FOR = 8000;
const GAP = 12;
const BOX = ".pane.active .page:not([inert]) > .box";

let shown: HTMLElement | undefined;
let ended: (() => void) | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let sizes: ResizeObserver | undefined;

/** In the middle of the page in use, just above its writing box, also while either of them changes size. */
function place(): void {
  const pane = document.querySelector(".pane.active")?.getBoundingClientRect();
  if (!shown || !pane) return;
  const box = document.querySelector(BOX)?.getBoundingClientRect();
  shown.style.left = `${pane.left + GAP}px`;
  shown.style.right = `${innerWidth - pane.right + GAP}px`;
  shown.style.bottom = box ? `${innerHeight - box.top + GAP}px` : "";
}

/** `gone` hears when the notice goes away, before the action runs. */
export function notice(text: string, action?: { name: string; run: () => void }, gone?: () => void): void {
  clearNotice();
  ended = gone;
  const button = action && el("button", { class: "notice-action", onclick: () => (clearNotice(), action.run()) }, action.name);
  shown = el("div", { class: "notice", role: "status" }, text, ...(button ? [button] : []));
  document.body.append(shown);
  sizes = new ResizeObserver(place);
  for (const part of document.querySelectorAll(`.pane.active, ${BOX}`)) sizes.observe(part);
  timer = setTimeout(clearNotice, SHOWN_FOR);
}

export function clearNotice(): void {
  clearTimeout(timer);
  sizes?.disconnect();
  shown?.remove();
  shown = undefined;
  const tell = ended;
  ended = undefined;
  tell?.();
}
