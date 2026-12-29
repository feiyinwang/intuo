import { shownKeys } from "../commands/commands.ts";
import { el } from "../look/dom.ts";

const WAIT = 250;
/** Moving on to the next icon this soon shows its words at once. */
const STILL_READING = 300;
const GAP = 8;

let over: HTMLElement | undefined;
let shown: HTMLElement | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let hidden = -STILL_READING;

/** Words for everything made with `withTip`. A finger has no resting, so touch shows none. */
export function showTips(): void {
  // Not `pointerover`: that also fires when an icon slides under a pointer that rests.
  addEventListener("pointermove", (event) => event.pointerType === "mouse" && turnTo(tipped(event)));
  document.documentElement.addEventListener("pointerleave", () => turnTo(undefined));
  addEventListener("focusin", (event) => turnTo(event.target instanceof Element && event.target.matches(":focus-visible") ? tipped(event) : undefined));
  for (const event of ["pointerdown", "keydown", "wheel", "blur"]) addEventListener(event, hide, { capture: true, passive: true });
}

function tipped({ target }: Event): HTMLElement | undefined {
  return (target instanceof Element && target.closest<HTMLElement>("[data-tip]")) || undefined;
}

function turnTo(part: HTMLElement | undefined): void {
  if (part === over) return;
  if (shown) hidden = performance.now();
  hide();
  over = part;
  if (part) timer = setTimeout(show, performance.now() - hidden < STILL_READING ? 0 : WAIT, part);
}

function hide(): void {
  clearTimeout(timer);
  shown?.remove();
  shown = undefined;
}

function show(part: HTMLElement): void {
  const { tip, keys } = part.dataset;
  if (!part.isConnected) return;
  shown = el("div", { class: performance.now() - hidden < STILL_READING ? "tip next" : "tip", role: "tooltip" }, ...(tip ? [tip] : []), ...(keys ? [el("kbd", {}, shownKeys(keys))] : []));
  // Above everything, also above an open dialog.
  shown.popover = "manual";
  document.body.append(shown);
  shown.showPopover();
  const [at, { offsetWidth: width, offsetHeight: height }] = [part.getBoundingClientRect(), shown];
  const above = at.top - GAP - height;
  const left = at.left + (at.width - width) / 2;
  shown.style.left = `${Math.max(GAP, Math.min(left, innerWidth - width - GAP))}px`;
  shown.style.top = `${above < GAP ? at.bottom + GAP : above}px`;
}
