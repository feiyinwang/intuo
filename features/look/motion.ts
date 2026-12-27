/** Every movement of the app, in one place. */

/** A soft spring that goes 2% too far and comes back. Time runs from 0 to 1. */
export function spring(time: number): number {
  return time >= 1 ? 1 : 1 - Math.exp(-6.85 * time) * (Math.cos(5.5 * time) + 1.245 * Math.sin(5.5 * time));
}
const SPRING = `linear(${Array.from({ length: 41 }, (_, index) => spring(index / 40).toFixed(4)).join(", ")})`;
const QUICK_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
document.documentElement.style.setProperty("--spring", SPRING);

const SLIDE = { duration: 420, easing: SPRING };
const GROW = { duration: 460, easing: SPRING };
const FLY = { duration: 520, easing: SPRING };

export const calm = matchMedia("(prefers-reduced-motion: reduce)");

/** Lets an element slide from where it was to where it is now. For many at once, read every `now` first. */
export function comeFrom(element: Element, before: DOMRect, now = element.getBoundingClientRect()): void {
  if (calm.matches) return;
  const [x, y] = [before.left - now.left, before.top - now.top];
  if (Math.abs(x) + Math.abs(y) < 1) return;
  element.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], SLIDE);
}

/** Lets a sheet of paper grow or shrink from another place to its own. */
export function arrive(element: Element, before: DOMRect, now = element.getBoundingClientRect()): void {
  if (calm.matches) return;
  element.animate([{ transform: `translate(${before.left - now.left}px, ${before.top - now.top}px)`, width: `${before.width}px`, height: `${before.height}px` }, { transform: "none", width: `${now.width}px`, height: `${now.height}px` }], GROW);
}

/** Fades something in that is already in its place. */
export function appear(element: Element, delay = 0): void {
  element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay, easing: QUICK_OUT, fill: "backwards" });
}

/** Lets a sheet of paper shrink from one place to another, and fades it halfway. */
export function leave(sheet: HTMLElement, from: DOMRect, to: DOMRect): void {
  if (calm.matches) return;
  document.body.append(sheet);
  const at = (place: DOMRect) => ({ left: `${place.left}px`, top: `${place.top}px`, width: `${place.width}px`, height: `${place.height}px` });
  const middle = new DOMRect((from.x + to.x) / 2, (from.y + to.y) / 2, (from.width + to.width) / 2, (from.height + to.height) / 2);
  sheet.animate([{ ...at(from), opacity: 1 }, { ...at(middle), opacity: 1 }, { ...at(to), opacity: 0 }], { duration: 220, easing: QUICK_OUT }).onfinish = () => sheet.remove();
}

/** Lets new lines rise from the box, one after another. */
export function rise(elements: Element[], box: DOMRect): void {
  if (calm.matches) return;
  elements.forEach((element, index) => {
    const away = box.top - element.getBoundingClientRect().top;
    element.animate([{ transform: `translateY(${away}px)`, opacity: 0.6 }, { transform: "none", opacity: 1 }], { ...GROW, delay: index * 40, fill: "backwards" });
  });
}

/** Lets a new card fly up from the box, as wide as the box at first. */
export function flyFrom(element: Element, box: DOMRect): void {
  if (calm.matches) return;
  const now = element.getBoundingClientRect();
  element.animate([{ transform: `translate(${box.left - now.left}px, ${box.top - now.top}px)`, minWidth: `${box.width}px`, rotate: "0deg", zIndex: 3 }, { transform: "none", minWidth: `${now.width}px`, zIndex: 3 }], FLY);
}

/** A sheet flies from the box onto a card and slides in behind it. */
export async function slipBehind(card: HTMLElement, words: string, box: DOMRect): Promise<void> {
  if (calm.matches) return;
  const sheet = document.createElement("div");
  sheet.className = "sheet flying above";
  sheet.textContent = words;
  card.append(sheet);
  const at = card.getBoundingClientRect();
  const over = `translate(14px, -112px) rotate(4deg)`;
  await sheet.animate([{ transform: `translate(${box.left - at.left}px, ${box.top - at.top}px)`, width: `${box.width}px`, height: `${box.height}px` }, { transform: over, width: "318px", maxWidth: `${at.width - 20}px`, height: "130px" }], { duration: 430, easing: "cubic-bezier(0.3, 0.9, 0.3, 1)", fill: "forwards" }).finished;
  card.prepend(sheet);
  sheet.classList.remove("above");
  await sheet.animate([{ transform: over, width: "318px", maxWidth: `${at.width - 20}px`, height: "130px" }, { transform: "translate(10px, 10px) rotate(1deg)", width: "318px", maxWidth: `${at.width - 20}px`, height: "130px" }], { duration: 300, easing: "cubic-bezier(0.5, 0, 0.2, 1)" }).finished;
  sheet.remove();
  card.animate([{ scale: 1 }, { scale: 1.025 }, { scale: 1 }], { duration: 260, easing: "ease-out" });
}
