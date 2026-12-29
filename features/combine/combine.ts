import { type ChangeSet, type Extension, MapMode } from "@codemirror/state";
import { type EditorView, ViewPlugin } from "@codemirror/view";
import { cardEvents, cardShown, combining } from "../cards/card-actions.ts";
import { cardAt } from "../cards/folds.ts";
import type { Card } from "../cards/read-cards.ts";
import { type Back, undoing, writeSteps } from "../cards/steps.ts";
import { periodPath } from "../daily/daily.ts";
import { engine } from "../engine-link/link.ts";
import { linkName } from "../links/link-name.ts";
import { arrive, flyFrom } from "../look/motion.ts";
import { failed, notice } from "../notice/notice.ts";
import { titleOf } from "../page/title.ts";
import { type OpenNote, openNote } from "../saving/open-note.ts";
import { addIdea, addInside, type End, linkTo, nameCard, pointsTo, shownName } from "./link-cards.ts";
import { type Question, question } from "./question.ts";
import { live } from "./live.ts";
import { sources } from "./sources.ts";

/** A card by where it starts in its note. `view` is there when the note's page is. */
export type Spot = { note: OpenNote; from: number; view?: EditorView };
type Found = Spot & { card: Card; lines: string[] };
type Asking = Question & { spots: [Spot, Spot]; names: [string, string]; stop: () => void };

/** What shows the cards: their page, or another view of notes. */
export type Host = {
  /** What the question covers. */
  room: () => HTMLElement | null;
  cardAt: (spot: Spot) => Card | undefined;
  shown: (spot: Spot) => HTMLElement | undefined;
  /** Puts words into the box. */
  say: (words: string) => void;
  /** Where the new card goes. Today's page when it isn't said. */
  home?: () => OpenNote;
  /** The question is gone. */
  closed?: () => void;
  /** A new card was written. `from` is where its words were typed, `cards` where the two lay that it was made from. */
  made?: (note: OpenNote, from: DOMRect, cards: DOMRect[]) => void;
  /** The person took it back. */
  undone?: () => void;
};

export class Combine {
  private readonly host: Host;
  private asking: Asking | undefined;
  private busy = false;

  constructor(host: Host) {
    this.host = host;
  }

  destroy(): void {
    this.close();
  }

  /** The same two cards have the same draft, whichever was dropped on the other. */
  private get draft(): string {
    const { spots, names } = this.asking!;
    return `${spots.map(({ note }) => note.path).sort()[0]}#combine ${[...names].sort().join(" + ")}`;
  }

  private find(spot: Spot): Found | null {
    const card = this.host.cardAt(spot);
    return card ? { ...spot, card, lines: spot.note.text.toJSON() } : null;
  }

  async start(one: Spot, other: Spot): Promise<void> {
    if (this.asking || this.busy) return;
    const apart = one.note !== other.note;
    const links = apart ? await Promise.all([linkName(one.note.path), linkName(other.note.path)]) : ["", ""];
    const [a, b] = [this.find(one), this.find(other)];
    const room = this.host.room();
    if (!a || !b || !room || this.asking) return;
    const text = ({ lines, card }: Found) => lines.slice(card.first, card.last + 1).join("\n");
    const linked = pointsTo(a, b, links[1]!) || pointsTo(b, a, links[0]!);
    const places = [a, b].map((spot) => this.host.shown(spot)?.getBoundingClientRect());
    const asked = question({ cards: [a, b].map((found) => ({ path: found.note.path, text: text(found) })), words: "", linked }, { type: (words) => this.keep(words), end: (words) => void this.end(words), back: () => this.back() });
    const stops = [...new Set([a.note, b.note])].map((note) => note.listen((changes) => this.follow(note, changes)));
    const asking: Asking = { ...asked, spots: [{ ...one }, { ...other }], names: [shownName(a.lines, a.card), shownName(b.lines, b.card)], stop: () => stops.forEach((stop) => stop()) };
    this.asking = asking;
    for (const part of room.children) (part as HTMLElement).inert = true;
    room.append(asked.dom);
    asked.cards.forEach((card, index) => places[index] && arrive(card, places[index]));
    asked.field.focus({ preventScroll: true });
    const kept = await engine("draft", { path: this.draft });
    if (kept && this.asking === asking && !asked.field.value) {
      asked.field.value = kept;
      asked.field.dispatchEvent(new Event("input"));
    }
  }

  private keep(words: string): void {
    void engine("keepDraft", { path: this.draft, text: words }).catch(() => {});
  }

  /** Keeps to the two cards while a note changes in another pane or on the disk. */
  private follow(note: OpenNote, changes: ChangeSet): void {
    const { asking } = this;
    if (!asking) return;
    const places = asking.spots.map((spot) => (spot.note === note ? changes.mapPos(spot.from, 1, MapMode.TrackAfter) : spot.from));
    // The note's own editor hears of the change in the same turn, maybe after this.
    queueMicrotask(() => {
      if (this.asking !== asking) return;
      const gone = places.findIndex((from, index) => from === null || !this.host.cardAt({ ...asking.spots[index]!, from }));
      if (gone < 0) return asking.spots.forEach((spot, index) => (spot.from = places[index]!));
      const words = asking.field.value.trim();
      if (words) this.keep("");
      this.close();
      if (words) this.host.say(words);
      notice(`“${asking.names[gone]}” is gone${words ? ". Your words are in the box" : ""}`);
    });
  }

  private back(): void {
    const spot = this.asking?.spots[0];
    this.close();
    if (spot) this.host.shown(spot)?.focus({ preventScroll: true });
  }

  private close(): void {
    const { asking } = this;
    if (!asking) return;
    this.asking = undefined;
    asking.stop();
    for (const part of asking.dom.parentElement?.children ?? []) (part as HTMLElement).inert = false;
    asking.dom.remove();
    this.host.closed?.();
  }

  private async end(words: string): Promise<void> {
    if (!this.asking || this.busy) return;
    this.busy = true;
    try {
      await (words ? this.makeCard(words) : this.link());
    } catch (error) {
      failed("Not done", error, "Your words are still here.");
    } finally {
      this.busy = false;
    }
  }

  private async link(): Promise<void> {
    const [one, other] = this.asking!.spots;
    const name = one.note === other.note ? "" : await linkName(other.note.path);
    const [a, b] = this.cards();
    if (!a || !b) return;
    const steps = new Steps([one, other]);
    const end = steps.name(b, name);
    steps.add(a.note, (lines) => addInside(lines, a.card, `Linked to ${linkTo(name, end)}`));
    this.close();
    notice("Linked", ...undoing(steps.write(), this.host.undone));
  }

  private async makeCard(words: string): Promise<void> {
    const { spots, ask, cards: lying } = this.asking!;
    const target = this.host.home?.() ?? await openNote(await periodPath("day", new Date()));
    const names = await Promise.all(spots.map(({ note }) => (note === target ? "" : linkName(note.path))));
    if (!target.writable) throw new Error(`${titleOf(target.path)} can only be read`);
    const cards = this.cards();
    if (!cards[0] || !cards[1]) return;
    const place = ask.getBoundingClientRect();
    const places = lying.map((card) => card.getBoundingClientRect());
    const steps = new Steps(spots);
    const ends = cards.map((found, index) => linkTo(names[index]!, steps.name(found!, names[index]!)));
    steps.add(target, (lines) => addIdea(lines, words, `From ${ends.join(" and ")}`));
    this.keep("");
    this.close();
    const backs = steps.write();
    this.host.made?.(target, place, places);
    notice(spots.every(({ note }) => note === target) ? "New card" : `New card on ${this.host.home ? titleOf(target.path) : "today’s page"}`, ...undoing(backs, this.host.undone));
  }

  /** Both cards as they are now. */
  private cards(): (Found | null)[] {
    return this.asking?.spots.map((spot) => this.find(spot)) ?? [];
  }
}

/** What each of the notes becomes, one change after another, before any is written. */
class Steps {
  private readonly steps = new Map<OpenNote, string[][]>();
  private readonly spots: Spot[];

  constructor(spots: Spot[]) {
    this.spots = spots;
  }

  add(note: OpenNote, change: (lines: string[]) => string[]): void {
    const steps = this.steps.get(note) ?? [];
    this.steps.set(note, [...steps, change(steps.at(-1) ?? note.text.toJSON())]);
  }

  /** Lets links point to a card. A note that no link can name keeps its lines. */
  name({ note, card, lines }: Found, link: string | null): End {
    let end: End = { lines, part: "", shown: shownName(lines, card) };
    if (link !== null) this.add(note, (now) => (end = nameCard(now, card)).lines);
    return end;
  }

  write(): Back[] {
    return [...this.steps].map(([note, steps]) => writeSteps(note, steps, this.spots.find((spot) => spot.note === note)?.view));
  }
}

/** Lets a card be combined with the one it rests on. */
export function combineCards(path: string): Extension {
  const onPage = (view: EditorView): Host => ({
    room: () => view.dom.closest<HTMLElement>(".page"),
    cardAt: ({ from }) => cardAt(view.state, from),
    shown: ({ from }) => cardShown(view, from),
    say: (words) => view.state.facet(cardEvents).forEach(({ say }) => say(words)),
    made: (note, from, places) => {
      if (note.path !== path) return;
      const card = [...view.dom.querySelectorAll<HTMLElement>(".card")].at(-1);
      card?.scrollIntoView({ block: "nearest" });
      if (!card) return;
      const papers = [...card.querySelectorAll(".sheet")];
      const ends = papers.map((paper) => paper.getBoundingClientRect());
      papers.forEach((paper, index) => places[index] && arrive(paper, places[index], ends[index]));
      flyFrom(card.querySelector(".card-front") ?? card, from);
    },
  });
  const plugin = ViewPlugin.define((view) => new Combine(onPage(view)));
  const start = async (view: EditorView, from: number, onto: number) => {
    const note = await openNote(path);
    await view.plugin(plugin)?.start({ note, from, view }, { note, from: onto, view });
  };
  return [plugin, sources, live(path), combining.of((view, from, onto) => void start(view, from, onto))];
}
