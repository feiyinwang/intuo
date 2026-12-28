import { type Choice, CHOICES, choiceSign, Rest } from "../../features/cards/fan.ts";
import { el, iconButton } from "../../features/look/dom.ts";
import { appear, arrive, calm, comeFrom } from "../../features/look/motion.ts";
import type { Face } from "./tree.ts";

/** One card as the board draws it. */
export type Idea = {
  id: number;
  name: string;
  face: Face;
  address: string;
  tag: string;
  inside: number;
};
type Near = { id: number; how: "card" | "slot" } | null;

export type Scene = {
  /** Which cards these are: another topic or level begins at its first card. */
  place: string;
  held: Idea | null;
  /** A second card that was picked for the held one. */
  second: Idea | null;
  /** The cards on the table or waiting. What each shows is only read when it is drawn. */
  ideas: { id: number; tag: string; outside: boolean }[];
  idea: (id: number, tag: string) => Idea;
  /** How the cards lie: spread out, or in a hand. */
  lie: "table" | "fan";
  /** What stands where the second card goes. */
  slot: "drop" | "choosing" | "write" | "locked" | null;
  canClose: boolean;
  hint: string;
  finder: { count: string; words: string } | null;
  /** The note's own paragraphs, when it has no cards. */
  paragraphs: { text: string[]; change: boolean } | null;
  mayDrag: boolean;
  dropped: Map<number, [number, number]>;
};

export type On = {
  pick: (id: number) => void;
  point: (id: number | null) => void;
  enter: (id: number) => void;
  openPage: (link: string) => void;
  close: () => void;
  /** The next card that is clicked is the second one, or not after all. */
  choose: () => void;
  write: (words: string) => void;
  find: (words: string) => void;
  split: () => void;
  /** Put inside another card, or combined with it. */
  join: (id: number, onto: number, how: Choice) => void;
  /** Dropped on nothing: it stays there. */
  lay: (id: number, moved: [number, number]) => void;
};

/** About what fits on a screen. More come right after. */
const FIRST_SHOWN = 12;
/** More cards than this lie in straight rows. */
const SWAY_UP_TO = 9;
const FAR_ENOUGH = 6;
const COVERS = 0.22;
const LIFTED = 146;

/** The cards beside the map: a table of them, or one that is held, the slot, and the others waiting. */
export class Board {
  readonly dom = el("div", { class: "map-board" });
  private desk = el("div", { class: "map-desk" });
  private queue = el("div", { class: "map-queue" });
  private slot = el("div", { class: "map-slot" });
  private hint = el("p", { class: "map-hint" });
  private paragraphs = el("div", { class: "map-paragraphs" });
  private count = el("span", { class: "map-count" });
  private finder: HTMLElement;
  private search: HTMLInputElement;
  private cards = new Map<number, HTMLElement>();
  private scene: Scene | undefined;
  /** A card is under the finger, so it can't be drawn again now. */
  pressed = false;
  private shown = FIRST_SHOWN;
  private drawn = 0;
  /** How far the table was scrolled before a card was held, and how many cards it had. */
  private left = { top: 0, shown: FIRST_SHOWN };
  private on: On;

  constructor(on: On) {
    this.on = on;
    this.search = el("input", { type: "search", placeholder: "Find cards in all your notes", ariaLabel: "Find cards in all your notes", oninput: () => on.find(this.search.value) });
    this.finder = el("div", { class: "map-finder" }, this.search, this.count);
    this.dom.append(this.desk, this.finder, this.hint, this.queue, this.paragraphs);
    this.queue.onscroll = () => this.grow();
  }

  show(scene: Scene): void {
    const places = calm.matches ? new Map<number, DOMRect>() : new Map([...this.cards].map(([id, card]) => [id, card.getBoundingClientRect()]));
    const focused = document.activeElement?.closest<HTMLElement>("[data-idea]")?.dataset.idea;
    const before = this.scene;
    const elsewhere = before?.place !== scene.place;
    const start = { top: 0, shown: FIRST_SHOWN };
    const now = { top: this.queue.scrollTop, shown: this.shown };
    if (elsewhere) this.left = start;
    else if (!before.held && scene.held) this.left = now;
    const { top, shown } = elsewhere || (!before.held && scene.held) ? start : before.held && !scene.held ? this.left : now;
    this.shown = shown;
    this.scene = scene;
    this.dom.classList.toggle("holds", Boolean(scene.held));

    this.cards = new Map();
    this.showSlot(scene);
    this.desk.replaceChildren(...[scene.held && this.card(scene.held, "core"), scene.slot && this.slot].filter((one) => one !== null));
    this.desk.hidden = !scene.held && !scene.slot;
    this.finder.hidden = !scene.finder;
    this.count.textContent = scene.finder?.count ?? "";
    if (scene.finder && this.search.value.trim() !== scene.finder.words) this.search.value = scene.finder.words;
    this.hint.textContent = scene.hint;
    this.showParagraphs(scene);
    this.queue.className = `map-queue ${scene.lie}${scene.ideas.length > SWAY_UP_TO ? " tidy" : ""}`;
    this.queue.replaceChildren();
    this.drawn = 0;
    this.fill();
    this.queue.scrollTop = top;
    requestAnimationFrame(() => this.grow());
    if (scene.second) this.slot.querySelector<HTMLElement>(".fan-combine")!.focus({ preventScroll: true });

    if (focused && !this.dom.contains(document.activeElement)) this.cards.get(Number(focused))?.focus({ preventScroll: true });
    if (!places.size) return;
    const seen = this.dom.getBoundingClientRect().bottom;
    const moves = [...this.cards].map(([id, card]) => ({ card, before: places.get(id), now: card.getBoundingClientRect() })).filter(({ now }) => now.top < seen);
    for (const { card, before, now } of moves) {
      if (!before) appear(card);
      else if (Math.abs(before.width - now.width) > 24) arrive(card, before, now);
      else comeFrom(card, before, now);
    }
  }

  renumber(next: (id: number) => number | null): void {
    this.cards = new Map([...this.cards].flatMap(([id, card]) => {
      const now = next(id);
      return now === null ? [] : [[now, card] as const];
    }));
  }

  point(id: number | null): void {
    for (const [one, card] of this.cards) card.classList.toggle("near", one === id);
  }

  shownAs(id: number): HTMLElement | undefined {
    return this.cards.get(id);
  }

  /** Draws more cards before the end of those there comes in sight. */
  private grow(): void {
    if (!this.scene || this.shown >= this.scene.ideas.length || this.queue.scrollTop + this.queue.clientHeight * 2 < this.queue.scrollHeight) return;
    this.shown *= 2;
    this.fill();
    requestAnimationFrame(() => this.grow());
  }

  private fill(): void {
    const { ideas, idea, lie, dropped } = this.scene!;
    const more = ideas.slice(this.drawn, this.shown);
    const tidy = ideas.length > SWAY_UP_TO;
    for (const [index, { id, tag, outside }] of more.entries()) {
      if (lie === "table" && outside && !ideas[this.drawn - 1]?.outside) this.queue.append(el("h2", { class: "map-apart" }, "From other pages"));
      this.drawn++;
      const card = this.card(idea(id, tag), "card");
      const off = index - (more.length - 1) / 2;
      const sway = (by: number, turn: number) => ((((id + turn) * 37) % 11) - 5) / 5 * (tidy ? 0 : by);
      const [x, y] = lie === "fan" ? [0, (off * off * 90) / Math.max(1, more.length ** 2)] : (dropped.get(id) ?? [sway(6, 0), sway(8, 3)]);
      card.style.translate = `${x}px ${y}px`;
      card.style.rotate = `${lie === "fan" ? (off * 18) / Math.max(more.length, 1) : sway(1.6, 0)}deg`;
      this.queue.append(card);
    }
  }

  private card(idea: Idea, how: "core" | "card"): HTMLElement {
    const { id, face, inside } = idea;
    const { on } = this;
    const core = how === "core";
    const picture = face.picture ? [el("img", { class: "idea-picture", src: idea.address, alt: "Picture", draggable: false })] : [];
    const long = face.title.length > 60;
    const title = el("div", { class: `idea-title${long ? " long" : ""}${face.page ? " own-page" : ""}` }, ...(face.mark ? [el("span", { class: "idea-mark" }, face.mark)] : []), face.title || (picture.length ? "" : "Picture"));
    const words = !face.words ? [] : [el("div", { class: `idea-words${face.code ? " code" : ""}` }, face.words)];
    const steps = core
      ? [...(inside ? [el("button", { class: "idea-step", onclick: () => on.enter(id) }, `${inside} inside ›`)] : []), ...(face.page ? [el("button", { class: "idea-step", onclick: () => on.openPage(face.page) }, "Open its page ›")] : [])]
      : [];
    const tag = !core && idea.tag ? [el("div", { class: "idea-tag" }, idea.tag)] : [];
    const front = el("div", { class: "idea-front" }, ...picture, ...(title.textContent ? [title] : []), ...words, ...(steps.length ? [el("div", { class: "idea-steps" }, ...steps)] : []), ...tag);
    const card = el("div", { class: how === "card" ? "idea" : `idea ${how}`, role: core ? "group" : "button", tabIndex: core ? -1 : 0, ariaLabel: face.title || "Picture" }, ...(inside ? [el("span", { class: "idea-sheet" })] : []), front);
    card.dataset.idea = `${id}`;
    if (id === this.scene!.second?.id) card.classList.add("near");
    if (core && this.scene!.canClose) card.append(iconButton("close", "Put it back", on.close));
    if (!core) {
      card.onclick = () => on.pick(id);
      card.onkeydown = (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        on.pick(id);
      };
      // The pointer itself must move: a card that comes to lie under it is not pointed at.
      card.onpointermove = (event) => event.pointerType === "mouse" && (event.movementX || event.movementY) && on.point(id);
      card.onpointerleave = () => on.point(null);
      if (this.scene!.mayDrag) card.onpointerdown = (event) => this.lift(id, card, event);
    }
    this.cards.set(id, card);
    return card;
  }

  private showSlot({ slot, held, second }: Scene): void {
    if (held && second) {
      this.slot.dataset.is = "choose";
      const choose = (how: Choice) => el("button", { class: `map-choice fan-${how}`, onclick: () => this.on.join(second.id, held.id, how) }, choiceSign(how), CHOICES[how]);
      return this.slot.replaceChildren(el("b", {}, second.name), el("div", { class: "map-choices" }, choose("into"), choose("combine")));
    }
    if (!slot || this.slot.dataset.is === slot) return;
    const focused = this.slot.contains(document.activeElement);
    this.slot.dataset.is = slot;
    if (slot === "drop") this.slot.replaceChildren(el("button", { class: "map-choose", onclick: this.on.choose }, el("span", { class: "by-drag" }, "Drop a card here"), el("span", { class: "by-click" }, "Add a second card")));
    else if (slot === "choosing") this.slot.replaceChildren(el("button", { class: "map-choose", onclick: this.on.choose }, "Now pick a card below"));
    else if (slot === "locked") this.slot.replaceChildren("This note can only be read");
    else {
      const add = () => {
        const words = field.value.trim();
        field.value = "";
        if (words) this.on.write(words);
      };
      const field = el("textarea", { placeholder: "Write a card", ariaLabel: "Write a card", onkeydown: (event) => {
        if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
        event.preventDefault();
        add();
      } });
      this.slot.replaceChildren(field, el("button", { class: "map-pill", onclick: add }, "Add"));
    }
    if (focused) this.slot.querySelector<HTMLElement>(".map-choose")?.focus({ preventScroll: true });
  }

  private showParagraphs({ paragraphs }: Scene): void {
    this.paragraphs.hidden = !paragraphs;
    this.paragraphs.replaceChildren(...(paragraphs?.text ?? []).map((text) => el("p", {}, text)));
    if (paragraphs?.change) this.paragraphs.append(el("div", { class: "map-split" }, el("button", { class: "map-pill main", onclick: this.on.split }, "Make each paragraph a card"), "Your words stay the same."));
  }

  /** Follows the pointer with a card until it is let go. */
  private lift(id: number, card: HTMLElement, down: PointerEvent): void {
    if (down.button !== 0 || down.pointerType === "touch") return;
    const box = card.getBoundingClientRect();
    const wide = card.querySelector<HTMLElement>(".idea-front")!.offsetWidth;
    const hole = el("div", { class: card.className, inert: true });
    const rest = new Rest((small) => {
      card.style.transformOrigin = `${down.clientX - box.left}px ${down.clientY - box.top}px`;
      card.classList.toggle("small", small);
    });
    let near: Near = null;
    let carried = false;
    this.pressed = true;
    const move = (event: PointerEvent) => {
      const [x, y] = [event.clientX - down.clientX, event.clientY - down.clientY];
      if (!carried && Math.hypot(x, y) < FAR_ENOUGH) return;
      if (!carried) {
        carried = true;
        for (const one of ["rotate", "translate"] as const) hole.style[one] = card.style[one];
        hole.style.height = `${card.offsetHeight}px`;
        hole.style.visibility = "hidden";
        card.before(hole);
        document.body.append(card);
        Object.assign(card.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${wide}px`, height: `${LIFTED}px`, margin: "0" });
        card.classList.add("carried");
        this.dom.classList.add("carrying");
        this.on.point(null);
      }
      card.style.translate = `${x}px ${y}px`;
      card.style.rotate = `${Math.max(-6, Math.min(6, x / 30))}deg`;
      if (rest.chosen(event.clientX, event.clientY)) return;
      const before = near;
      near = this.under(card, id);
      if (near?.how !== "card" || near.id !== before?.id) rest.end();
      if (near?.how === "card") rest.over(event.clientX, event.clientY);
      this.slot.classList.toggle("near", near?.how === "slot");
      for (const [one, other] of this.cards) other.classList.toggle("near", near?.how === "card" && near.id === one);
    };
    const up = (event: PointerEvent) => {
      this.pressed = false;
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      const { choice } = rest;
      rest.end();
      if (!carried) return;
      const swallow = (click: Event) => click.stopPropagation();
      addEventListener("click", swallow, true);
      setTimeout(() => removeEventListener("click", swallow, true));
      const [x, y] = this.scene!.dropped.get(id) ?? (hole.style.translate.split(" ").map(Number.parseFloat) as [number, number]);
      this.slot.classList.remove("near");
      this.dom.classList.remove("carrying");
      if (near && event.type === "pointerup") this.on.join(id, near.id, near.how === "slot" ? "combine" : choice);
      else this.on.lay(id, [x + event.clientX - down.clientX, y + event.clientY - down.clientY]);
      card.remove();
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
  }

  /** What most of a carried card lies on. */
  private under(card: HTMLElement, id: number): Near {
    const box = card.getBoundingClientRect();
    const { held, lie } = this.scene!;
    // In a hand the cards lie over each other, so there only the held one can be meant.
    const targets: [HTMLElement, NonNullable<Near>][] = [...this.cards].filter(([one]) => one !== id && (lie === "table" || one === held?.id)).map(([one, other]) => [other, { id: one, how: "card" }]);
    if (held) targets.push([this.slot, { id: held.id, how: "slot" }]);
    let best: Near = null;
    let most = COVERS;
    for (const [target, near] of targets) {
      const other = target.getBoundingClientRect();
      const wide = Math.min(box.right, other.right) - Math.max(box.left, other.left);
      const high = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top);
      const part = (Math.max(0, wide) * Math.max(0, high)) / (box.width * box.height);
      if (part > most) [best, most] = [near, part];
    }
    return best;
  }
}
