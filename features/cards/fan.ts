import { el } from "../look/dom.ts";

const SIDE = 40;
const RISE = 48;
const HALF = 32;
const REACH = 38;
const REST = 44;
const FAR = 110;
const EDGE = 8;
const SIGNS = { into: "M5 9v5h18V9M14 2v8M10.5 7l3.5 3.5L17.5 7", combine: "M2 5h8v8H2zM18 5h8v8h-8zM12 9h4" };
export type Choice = keyof typeof SIGNS;
const CHOICES: Record<Choice, string> = { into: "Drop in", combine: "Combine" };
/** A card held still this long over another opens the buttons. */
const HOLD = 140;
const STILL = 5;

/** Two round buttons beside the place where a held card came to rest. */
type Fan = {
  /** What letting go here means. Null when the pointer is on neither, or far away. */
  at: (x: number, y: number) => Choice | "near" | null;
  aim: (choice: Choice) => void;
  close: () => void;
};

function choiceSign(choice: Choice): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 28 18");
  svg.setAttribute("aria-hidden", "true");
  svg.appendChild(document.createElementNS(svg.namespaceURI!, "path")).setAttribute("d", SIGNS[choice]);
  return svg;
}

/** The round button of a choice, the same on the page and on the Map. */
export function choiceButton(choice: Choice, onclick: (() => void) | null = null): HTMLButtonElement {
  return el("button", { class: `choice-button choose-${choice}`, onclick }, choiceSign(choice), CHOICES[choice]);
}

function round(choice: Choice, x: number, y: number, from: [number, number]): HTMLElement {
  const button = choiceButton(choice);
  button.classList.add("fan-button");
  button.tabIndex = -1;
  button.style.cssText = `left:${x - HALF}px;top:${y - HALF}px;--from-x:${from[0] - x}px;--from-y:${from[1] - y}px`;
  return button;
}

/** Above the pointer, or below it when there is no room, and never over the side of the window. */
function fanOut(x: number, y: number): Fan {
  const middle = Math.min(Math.max(x, SIDE + HALF + EDGE), innerWidth - SIDE - HALF - EDGE);
  const height = y - RISE - HALF < EDGE ? y + RISE : y - RISE;
  const spots = { into: middle - SIDE, combine: middle + SIDE };
  const buttons = { into: round("into", spots.into, height, [x, y]), combine: round("combine", spots.combine, height, [x, y]) };
  document.body.append(...Object.values(buttons));
  const aim = (choice: Choice) => {
    for (const [name, button] of Object.entries(buttons)) button.classList.toggle("aimed", name === choice);
  };
  aim("into");
  return {
    aim,
    at(px, py) {
      for (const choice of ["combine", "into"] as const) if (Math.hypot(px - spots[choice], py - height) < REACH) return choice;
      const away = Math.hypot(px - x, py - y);
      return away < REST ? "into" : away < FAR ? "near" : null;
    },
    close: () => Object.values(buttons).forEach((button) => button.remove()),
  };
}

/** Opens the buttons once a held card rests over another, and keeps what the pointer chose. */
export class Rest {
  choice: Choice = "into";
  private fan: Fan | undefined;
  private spot: { x: number; y: number; timer: ReturnType<typeof setTimeout> } | undefined;
  private readonly shrink: (small: boolean) => void;

  /** `shrink` makes the held card small while the buttons are there. */
  constructor(shrink: (small: boolean) => void) {
    this.shrink = shrink;
  }

  /** Whether the pointer is at one of the buttons. Far away from both they close. */
  chosen(x: number, y: number): boolean {
    const at = this.fan?.at(x, y);
    if (at === null) this.end();
    if (at !== "into" && at !== "combine") return false;
    this.fan!.aim((this.choice = at));
    return true;
  }

  /** The held card is over one that it can be combined with. */
  over(x: number, y: number): void {
    if (this.fan) return this.fan.aim((this.choice = "into"));
    if (this.spot && Math.hypot(x - this.spot.x, y - this.spot.y) <= STILL) return;
    this.end();
    const open = () => {
      this.fan = fanOut(x, y);
      this.shrink(true);
    };
    this.spot = { x, y, timer: setTimeout(open, HOLD) };
  }

  end(): void {
    clearTimeout(this.spot?.timer);
    this.fan?.close();
    this.fan = this.spot = undefined;
    this.choice = "into";
    this.shrink(false);
  }
}
