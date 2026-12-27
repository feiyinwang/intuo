import { el } from "../look/dom.ts";

const SHOWN_FOR = 8000;

let shown: HTMLElement | undefined;
let ended: (() => void) | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

/** `gone` hears when the notice goes away, before the action runs. */
export function notice(text: string, action?: { name: string; run: () => void }, gone?: () => void): void {
  clearNotice();
  ended = gone;
  const button = action && el("button", { class: "notice-action", onclick: () => (clearNotice(), action.run()) }, action.name);
  shown = el("div", { class: "notice", role: "status" }, text, ...(button ? [button] : []));
  document.body.append(shown);
  timer = setTimeout(clearNotice, SHOWN_FOR);
}

export function clearNotice(): void {
  clearTimeout(timer);
  shown?.remove();
  shown = undefined;
  const tell = ended;
  ended = undefined;
  tell?.();
}
