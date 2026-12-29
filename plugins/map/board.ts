import { CHOICES, type Choice, Rest } from "../../features/cards/choice-tabs.ts";
import { el, iconButton, wordButton } from "../../features/look/dom.ts";
import { appear, arrive, calm, comeFrom } from "../../features/look/motion.ts";
import { pileOf } from "./pile.ts";
import { type Face, pieces, stem as stemOf } from "./tree.ts";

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
  /** Words of the held card that cards of other notes have too, and how many. */
  words: { stem: string; word: string; count: number; notes: string[]; on: boolean }[];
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
  follow: (word: string) => void;
  /** Whether a carried card is over a level that it can go up to. */
  above: (id: number, event: PointerEvent | null) => boolean;
  raise: (id: number) => void;
  /** Put inside another card, or combined with it. */
  join: (id: number, onto: number, how: Choice) => void;
  /** Dropped on nothing: it stays there. */
  lay: (id: number, moved: [number, number]) => void;
};

/** About what fits on a screen. More come right after. */
const FIRST_SHOWN = 12;
/** More cards than this lie in straight rows. */
const SWAY_UP_TO = 9;
/** So many cards of the page fit beside each other. */
const ROW_HOLDS = 3;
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
  private words = el("section", { class: "map-others", ariaLabel: "In your other notes" });
  /** The page's own cards in one line, so that what lies under them stays in sight however many they are. */
  private here = el("div", { class: "map-own" });
  private row = el("div", { class: "map-shelf" });
  private all = false;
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
    this.dom.append(this.desk, this.finder, this.here, this.row, this.words, this.hint, this.queue, this.paragraphs);
    this.queue.onscroll = () => this.grow();
    this.row.onscroll = () => this.growRow();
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
    if (elsewhere || before?.held?.id !== scene.held?.id) this.all = false;
    const along = before?.words.length && !elsewhere && before.held?.id === scene.held?.id ? [this.row.scrollLeft, this.row.scrollTop] as const : [0, 0] as const;
    this.scene = scene;
    this.dom.classList.toggle("holds", Boolean(scene.held));

    this.cards = new Map();
    this.showSlot(scene);
    this.desk.replaceChildren(...[scene.held && this.card(scene.held, "core"), scene.slot && this.slot].filter((one) => one !== null));
    this.desk.hidden = !scene.held && !scene.slot;
    this.finder.hidden = !scene.finder;
    this.count.textContent = scene.finder?.count ?? "";
    if (scene.finder && this.search.value.trim() !== scene.finder.words) this.search.value = scene.finder.words;
    this.words.hidden = !scene.words.length;
    this.showPiles(scene);
    this.hint.textContent = scene.hint;
    this.showParagraphs(scene);
    this.queue.className = `map-queue ${scene.lie}${(scene.words.length ? scene.ideas.filter((one) => one.outside) : scene.ideas).length > SWAY_UP_TO ? " tidy" : ""}`;
    this.queue.replaceChildren();
    this.drawn = 0;
    this.fill();
    this.showHere();
    [this.row.scrollLeft, this.row.scrollTop] = along;
    this.queue.scrollTop = top;
    requestAnimationFrame(() => this.grow());
    if (scene.second) this.slot.querySelector<HTMLElement>(".map-choices .main")!.focus({ preventScroll: true });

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

  /** The cards of other notes lie in piles, one for each word they share with the held card. An open pile lies on the table. */
  private showPiles({ words }: Scene): void {
    const open = words.find((one) => one.on);
    if (open) {
      this.words.replaceChildren(el("div", { class: "map-open" }, el("h2", { class: "map-apart" }, el("mark", {}, open.word), " in your other notes"), wordButton("Put them back", () => this.on.follow(open.stem), { look: "plain", small: true })));
      return;
    }
    this.words.replaceChildren(el("h2", { class: "map-apart" }, "In your other notes"), el("div", { class: "map-piles" }, ...words.map(({ stem, word, count, notes }) => pileOf(word, count, notes, () => {
      this.all = false;
      this.on.follow(stem);
    }))));
  }

  /** Text with the words marked that brought the piles, or the open one. */
  private marked(text: string, core: boolean, outside: boolean): (string | HTMLElement)[] {
    const { words } = this.scene!;
    const open = words.filter((one) => one.on);
    const stems = new Set((open.length || !core ? open : words).map((one) => one.stem));
    if (!stems.size || !(core || outside)) return [text];
    return pieces(text).map((part) => (stems.has(stemOf(part.toLowerCase())) ? el("mark", {}, part) : part));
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

  private ownCards(): Scene["ideas"] {
    return this.scene!.words.length ? this.scene!.ideas.filter((one) => !one.outside) : [];
  }

  private showHere(): void {
    const own = this.ownCards();
    this.here.hidden = this.row.hidden = !own.length;
    this.row.className = `map-shelf${own.length > ROW_HOLDS ? " more" : ""}${this.all ? " all" : ""}`;
    this.dom.classList.toggle("lays-all", this.all && own.length > 0);
    const all = wordButton(this.all ? "Back to one row" : `See all ${own.length}`, () => {
      this.all = !this.all;
      this.showHere();
      this.row.scrollTo(0, 0);
      this.growRow();
    }, { look: "plain", small: true });
    all.ariaExpanded = `${this.all}`;
    this.here.replaceChildren(el("h2", { class: "map-apart" }, "On this page"), ...(own.length > ROW_HOLDS ? [all] : []));
    this.row.replaceChildren();
    this.fillRow(own.slice(0, this.shown), 0);
  }

  private fillRow(more: Scene["ideas"], from: number): void {
    const tidy = this.ownCards().length > ROW_HOLDS;
    for (const [index, { id, tag }] of more.entries()) {
      const card = this.card(this.scene!.idea(id, tag), "card");
      const turn = (((from + index) * 37 + id) % 11 - 5) / 5;
      card.style.translate = tidy ? "0px 0px" : `0px ${turn * 3}px`;
      card.style.rotate = `${tidy ? 0 : turn * 1.4}deg`;
      this.row.append(card);
    }
  }

  private growRow(): void {
    const own = this.ownCards();
    const { row } = this;
    if (row.childElementCount >= own.length || (row.scrollLeft + row.clientWidth * 2 < row.scrollWidth || row.scrollTop + row.clientHeight * 2 < row.scrollHeight)) return;
    this.shown = Math.max(this.shown, row.childElementCount) * 2;
    this.fillRow(own.slice(row.childElementCount, this.shown), row.childElementCount);
    requestAnimationFrame(() => this.growRow());
  }

  /** Draws more cards before the end of those there comes in sight. */
  private grow(): void {
    if (!this.scene || this.shown >= this.scene.ideas.length || this.queue.scrollTop + this.queue.clientHeight * 2 < this.queue.scrollHeight) return;
    this.shown *= 2;
    this.fill();
    requestAnimationFrame(() => this.grow());
  }

  private fill(): void {
    const { idea, lie, dropped, words } = this.scene!;
    const ideas = words.length ? this.scene!.ideas.filter((one) => one.outside) : this.scene!.ideas;
    const more = ideas.slice(this.drawn, this.shown);
    const tidy = ideas.length > SWAY_UP_TO;
    for (const [index, { id, tag, outside }] of more.entries()) {
      if (lie === "table" && outside && !(this.drawn === 0 && this.scene!.words.some((one) => one.on)) && !ideas[this.drawn - 1]?.outside) this.queue.append(el("h2", { class: "map-apart" }, "From other pages"));
      if (lie === "table" && !outside && ideas[this.drawn - 1]?.outside) this.queue.append(el("h2", { class: "map-apart" }, "On this page"));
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
    const away = !core && this.scene!.ideas.some((one) => one.id === id && one.outside);
    const long = face.title.length > 60;
    const title = el("div", { class: `idea-title${long ? " long" : ""}${face.page ? " own-page" : ""}` }, ...(face.mark ? [el("span", { class: "idea-mark" }, face.mark)] : []), ...(face.title ? this.marked(face.title, core, away) : [picture.length ? "" : "Picture"]));
    const words = !face.words ? [] : [el("div", { class: `idea-words${face.code ? " code" : ""}` }, ...this.marked(face.words, core, away))];
    const steps = core
      ? [...(inside ? [el("button", { class: "idea-step", onclick: () => on.enter(id) }, `${inside} inside ›`)] : []), ...(face.page ? [el("button", { class: "idea-step", onclick: () => on.openPage(face.page) }, "Open its page ›")] : [])]
      : [];
    const tag = !core && idea.tag ? [el("div", { class: "idea-tag" }, idea.tag)] : [];
    const front = el("div", { class: "idea-front card-frame" }, ...picture, ...(title.textContent ? [title] : []), ...words, ...(steps.length ? [el("div", { class: "idea-steps" }, ...steps)] : []), ...tag);
    const card = el("div", { class: how === "card" ? "idea" : `idea ${how}`, role: core ? "group" : "button", tabIndex: core ? -1 : 0, ariaLabel: face.title || "Picture" }, ...(inside ? [el("span", { class: "idea-sheet" })] : []), front);
    card.dataset.idea = `${id}`;
    if (id === this.scene!.second?.id) card.classList.add("near");
    if (core && this.scene!.canClose) card.append(iconButton("close", "Put it back", on.close, { size: "roomy" }));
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
      const choose = (how: Choice) => wordButton(CHOICES[how], () => this.on.join(second.id, held.id, how), { look: how === "combine" ? "main" : "quiet" });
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
      this.slot.replaceChildren(field, wordButton("Add", add, { small: true }));
    }
    if (focused) this.slot.querySelector<HTMLElement>(".map-choose")?.focus({ preventScroll: true });
  }

  private showParagraphs({ paragraphs }: Scene): void {
    this.paragraphs.hidden = !paragraphs;
    this.paragraphs.replaceChildren(...(paragraphs?.text ?? []).map((text) => el("p", {}, text)));
    if (paragraphs?.change) this.paragraphs.append(el("div", { class: "map-split" }, wordButton("Make each paragraph a card", this.on.split, { look: "main" }), "Your words stay the same."));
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
    let raising = false;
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
      const raised = raising;
      raising = this.on.above(id, event);
      if (raised && !raising) card.classList.remove("small");
      if (raising) {
        rest.end();
        card.classList.add("small");
        near = null;
        return;
      }
      if (rest.chosen(event.clientX, event.clientY)) return;
      const before = near;
      near = this.under(card, id);
      if (near?.how !== "card" || near.id !== before?.id) rest.end();
      if (near?.how === "card") rest.over(event.clientX, event.clientY, this.cards.get(near.id)!.querySelector(".idea-front")!.getBoundingClientRect());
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
      this.on.above(id, null);
      if (raising && event.type === "pointerup") this.on.raise(id);
      else if (near && event.type === "pointerup") this.on.join(id, near.id, near.how === "slot" ? "combine" : choice);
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
