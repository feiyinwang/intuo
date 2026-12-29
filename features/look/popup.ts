import { el } from "./dom.ts";

const GAP = 6;
const EDGE = 8;

/** Shows something small next to a place on the page. A click elsewhere or Escape closes it, unless it is "manual". */
export function popup(place: DOMRect, content: Node[], look: string, closes: "auto" | "manual" = "auto"): HTMLElement {
  const dom = el("div", { class: `popup ${look}` }, ...content);
  dom.popover = closes;
  dom.addEventListener("toggle", (event) => (event as ToggleEvent).newState === "closed" && dom.remove());
  // Beside an open window everything is out of reach.
  ([...document.querySelectorAll("dialog:modal")].at(-1) ?? document.body).append(dom);
  dom.showPopover();
  putBeside(dom, place);
  return dom;
}

/** Below the place, or above it when there is no room. */
export function putBeside(dom: HTMLElement, place: DOMRect): void {
  const { offsetWidth: width, offsetHeight: height } = dom;
  const fits = place.bottom + GAP + height < innerHeight - EDGE;
  dom.style.left = `${Math.max(EDGE, Math.min(place.left, innerWidth - width - EDGE))}px`;
  dom.style.top = `${fits ? place.bottom + GAP : Math.max(EDGE, place.top - GAP - height)}px`;
}
