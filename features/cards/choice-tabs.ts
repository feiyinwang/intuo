import { el } from "../look/dom.ts";

/** What two cards that meet can do. */
export const CHOICES = { into: "Drop in", combine: "Combine" };
export type Choice = keyof typeof CHOICES;

const WIDE = 192;
/** How far the tabs stand above the edge they sit on. */
const RISE = 32;
const MARGIN = 8;
/** A card held still this long over another opens the tabs. */
const HOLD = 140;
const STILL = 5;
/** So little to the side, from wherever the pointer is, picks the other tab. */
const SWITCH = 14;
/** This far from where they opened, the tabs close, so the sides of a card still put the held one beside it. */
const FAR = 130;
/** On the Map a card can be over another while the pointer is not, so the tabs stay open this far around it too. */
const AROUND = 40;

/** The tabs of the two choices. `lean` is how far the dark part follows the pointer before it switches. */
export function choiceTabs(): { dom: HTMLElement; show: (choice: Choice, lean?: number) => void } {
  const dom = el("div", { class: "choice-tabs", ariaHidden: "true" }, el("i", {}), ...Object.values(CHOICES).map((words) => el("span", { class: "button small" }, words)));
  const show = (choice: Choice, lean = 0) => {
    dom.dataset.choice = choice;
    dom.style.setProperty("--lean", `${lean}px`);
  };
  show("into");
  return { dom, show };
}

type Open = { tabs: ReturnType<typeof choiceTabs>; below: DOMRect; x: number; y: number; turn: number };
const within = (at: number, from: number, to: number, start: number) => at >= Math.min(from, start - AROUND) && at <= Math.max(to, start + AROUND);

/** Opens the tabs once a held card rests over another, and keeps which one a small move to the side picked. */
export class Rest {
  choice: Choice = "into";
  private open: Open | undefined;
  private spot: { x: number; y: number; timer: ReturnType<typeof setTimeout> } | undefined;
  private readonly shrink: (small: boolean) => void;

  /** `shrink` makes the held card small while the tabs are there. */
  constructor(shrink: (small: boolean) => void) {
    this.shrink = shrink;
  }

  /** Whether the tabs are open and the pointer picks one. Off the card, or far from where they opened, they close. */
  chosen(x: number, y: number): boolean {
    const { open } = this;
    if (!open) return false;
    const { below } = open;
    if (Math.hypot(x - open.x, y - open.y) > FAR || !within(x, below.left, below.right, open.x) || !within(y, below.top - RISE, below.bottom, open.y)) {
      this.end();
      return false;
    }
    open.turn = this.choice === "into" ? Math.min(open.turn, x) : Math.max(open.turn, x);
    if (Math.abs(x - open.turn) >= SWITCH) {
      this.choice = this.choice === "into" ? "combine" : "into";
      open.turn = x;
    }
    open.tabs.show(this.choice, x - open.turn);
    return true;
  }

  /** The held card is over one that it can be combined with. The tabs sit on the upper edge of `below`. */
  over(x: number, y: number, below: DOMRect): void {
    if (this.spot && Math.hypot(x - this.spot.x, y - this.spot.y) <= STILL) return;
    this.end();
    const open = () => {
      const tabs = choiceTabs();
      const left = Math.min(Math.max(below.left + below.width / 2 - WIDE / 2, MARGIN), innerWidth - WIDE - MARGIN);
      tabs.dom.style.cssText += `left:${left}px;top:${Math.max(below.top - RISE, MARGIN)}px`;
      document.body.append(tabs.dom);
      this.open = { tabs, below, x, y, turn: x };
      this.shrink(true);
    };
    this.spot = { x, y, timer: setTimeout(open, HOLD) };
  }

  end(): void {
    clearTimeout(this.spot?.timer);
    this.open?.tabs.dom.remove();
    this.open = this.spot = undefined;
    this.choice = "into";
    this.shrink(false);
  }
}
