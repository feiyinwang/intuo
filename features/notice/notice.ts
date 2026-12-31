import { el, wordButton } from "../look/dom.ts";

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
  const button = action && wordButton(action.name, () => (clearNotice(), action.run()), { small: true });
  shown = el("div", { class: "notice", role: "status" }, text, ...(button ? [button] : []));
  document.body.append(shown);
  sizes = new ResizeObserver(place);
  for (const part of document.querySelectorAll(`.pane.active, ${BOX}`)) sizes.observe(part);
  timer = setTimeout(clearNotice, SHOWN_FOR);
}

/** What a person can do about an error, by a part of what the system says. */
const REASONS: [RegExp, string][] = [
  [/os error (28|69|122)\b/, "The disk is full."],
  [/os error (1|13|30)\b/, "Intuo Notes isn’t allowed to change files there."],
  [/is there already/, "A file with that name is there already."],
  [/can only be read/, "That note can only be read."],
  [/is not UTF-8/, "The file isn’t plain text."],
  [/one of the cards is gone/, "One of the two cards is gone."],
];

/** Says what did not happen, why if that is known, and what comes next. The system's own words go to the log. */
export function failed(what: string, error: unknown, next = "Please try again."): void {
  console.error(error);
  const why = REASONS.find(([words]) => words.test(String(error)))?.[1];
  notice([`${what}.`, why, next].filter(Boolean).join(" "));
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
