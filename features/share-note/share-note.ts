import { copyLink, openOutside } from "../engine-link/link.ts";
import { openDialog } from "../look/dialog.ts";
import { el, wordButton } from "../look/dom.ts";
import { popup } from "../look/popup.ts";
import { notice } from "../notice/notice.ts";
import { titleOf } from "../page/title.ts";
import { askedOf, lookForAsks, lookForChanges, tellBadges } from "./asked.ts";
import readerLook from "./reader-page.css?inline";
import { type Block, nameOf, readerPage, said, START, type View } from "./reader-page.ts";
import { articleOf, cardsOf, changeCards, type Choice, forget, isChanged, isGone, type Kept, loadShared, putOnline, type Reading, readNote, type Shared, sharedOf, takeOffline } from "./shared-note.ts";

const LEVELS: [Choice, string, string][] = [
  ["open", "Share everything", "Readers can open every card."],
  ["title", "Show only the titles", "Readers can ask to see a card."],
  ["hidden", "Hide the titles", "Readers see only the article."],
];
const IN_MENU: [Choice, string][] = [["open", "Show it"], ["title", "Only the title"], ["hidden", "Hide it"]];

type Head = { title: string; words?: string; button?: string; run?: () => void };

/** Shows the note as readers get it, and lets the writer choose how much of what is behind it they see. */
export async function shareNote(path: string): Promise<void> {
  const wait = el("div", { class: "share-wait", role: "status" }, "Looking at your note…");
  const dialog = openDialog("Share note", "share share-note", wait);
  const asked = lookForAsks().catch(() => {});
  try {
    const [reading] = await Promise.all([readNote(path), loadShared()]);
    if (!dialog.open) return;
    const window = new Window(dialog, path, reading);
    wait.replaceWith(...window.parts);
    void asked.then(() => dialog.open && window.show());
  } catch (error) {
    console.error(error);
    wait.textContent = "This note could not be read. Please try again.";
  }
}

const count = (many: number, one: string) => `${many} ${one}${many === 1 ? "" : "s"}`;

class Window {
  private readonly dialog: HTMLDialogElement;
  private readonly path: string;
  private readonly reading: Reading | null;
  private readonly page = el("div", { class: "reader" });
  private readonly side = el("div", { class: "share-side" });
  private readonly status = el("p", { class: "share-status", role: "status" });
  private readonly label = el("p", { class: "note-label" });
  readonly parts: HTMLElement[];
  private cards: Kept[] = [];
  private level: Choice = "title";
  private view: View = START;
  private changed = false;
  private sure = false;
  private busy = false;
  /** What was done last, in the place of what could be done. */
  private did: Head | undefined;

  constructor(dialog: HTMLDialogElement, path: string, reading: Reading | null) {
    this.dialog = dialog;
    this.path = path;
    this.reading = reading;
    const host = el("div", { class: "note-page" });
    const root = host.attachShadow({ mode: "open" });
    root.append(el("style", {}, readerLook), this.page);
    this.page.onclick = (event) => this.click(event);
    this.page.onkeydown = (event) => {
      const card = event.target as HTMLElement;
      if (!card.matches(".mine") || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      card.click();
    };
    const preview = el("div", { class: "note-preview" }, this.label, host);
    this.parts = reading ? [preview, this.side] : [this.side];
    if (!reading) dialog.classList.add("alone");
    this.read();
    this.view = { ...START, chosen: this.first() };
    this.show();
  }

  private get shared(): Shared | undefined {
    return sharedOf(this.path);
  }
  private get live(): boolean {
    return Boolean(this.shared?.address);
  }

  /** Takes over what is kept about the note. */
  private read(): void {
    const { reading, shared } = this;
    this.level = shared?.level ?? this.level;
    if (!reading) return;
    this.cards = cardsOf(reading, shared, this.level);
    this.changed = Boolean(shared?.address) && isChanged(reading, shared!);
  }

  /** Those that readers want to see and can't yet, most wanted first. */
  private wanted(): Kept[] {
    const asked = askedOf(this.shared);
    return this.cards.filter(({ id, choice }) => choice === "title" && asked[id]).sort((a, b) => asked[b.id]! - asked[a.id]!);
  }

  /** The paragraph with the card that most people asked for, else the first with any. */
  private first(): number | null {
    const [most] = this.wanted();
    const has = (block: Block, place?: string) => "cards" in block && Boolean(place ? block.cards?.includes(place) : block.cards?.length);
    const blocks = this.reading?.blocks ?? [];
    const at = most ? blocks.findIndex((block) => has(block, most.place)) : -1;
    const any = at < 0 ? blocks.findIndex((block) => has(block)) : at;
    return any < 0 ? null : any;
  }

  show(): void {
    this.showPage();
    this.showSide();
    tellBadges();
  }

  private showPage(): void {
    if (!this.reading) return;
    this.label.textContent = this.changed ? "What readers will see" : "What readers see";
    const before = ["article", "aside"].map((part) => this.page.querySelector(part)?.scrollTop ?? 0);
    this.page.innerHTML = readerPage(articleOf(this.reading, this.cards), this.view, { asked: askedOf(this.shared), pictureOf: (address) => address });
    for (const [index, part] of ["article", "aside"].entries()) this.page.querySelector(part)?.scrollTo(0, before[index]!);
  }

  private showSide(): void {
    const root = this.side.getRootNode() as Document;
    const focused = this.side.contains(root.activeElement) ? root.activeElement?.textContent : undefined;
    this.side.replaceChildren(...this.sideParts());
    if (focused) [...this.side.querySelectorAll("button")].find((one) => one.textContent === focused)?.focus();
  }

  private sideParts(): HTMLElement[] {
    const { shared, cards, reading } = this;
    const parts: HTMLElement[] = [el("h2", {}, "Share note")];
    const behind = cards.length;
    parts.push(el("p", {}, !reading ? `“${titleOf(shared?.title ?? this.path)}” is not among your notes any more, but readers can still open it.`
      : this.live ? `Online since ${said(shared!.since)}${behind ? `, with ${count(behind, "card")} behind it` : ""}.`
      : behind ? `${behind === 1 ? "One of your cards is" : `${behind} of your cards are`} behind this note.`
      : "Readers see only the article. Cards that you drop in or combine show here as what is behind it."));
    parts.push(...this.heads().map((one) => head(one, this.busy)));
    if (behind) {
      const levels = LEVELS.map(([choice, name, words]) => el("button", { role: "radio", ariaChecked: `${this.level === choice}`, disabled: this.busy, onclick: () => void this.setLevel(choice) }, el("i", {}), el("span", {}, el("b", {}, name), el("small", {}, words))));
      parts.push(el("div", { class: "note-levels", role: "radiogroup", ariaLabel: "What readers see of your cards" }, ...levels));
      if (this.level !== "hidden") parts.push(el("p", { class: "note-hint" }, "Click a card in the preview to change only that one."));
    }
    parts.push(this.sure || !reading ? this.goodbye() : this.go());
    return parts;
  }

  private go(): HTMLElement {
    const copy = button("Copy link", () => this.copy(), "main", this.busy);
    const parts: HTMLElement[] = [this.status, copy];
    if (this.live) parts.push(el("div", { class: "note-ways" }, button("Open it", async () => void openOutside(this.shared!.address), "plain"), button("Take offline", async () => this.ask(true), "plain", this.busy)));
    else parts.push(el("p", { class: "note-hint" }, "It puts this note online."));
    return el("div", { class: "share-go" }, ...parts);
  }

  private goodbye(): HTMLElement {
    const words = el("p", {}, "Readers will not see it any more. What they asked for goes too.");
    return el("div", { class: "share-go" }, this.status, words, button("Take it offline", () => this.end(), "main", this.busy), button("Keep it online", async () => (this.reading ? this.ask(false) : this.dialog.close()), "plain"));
  }

  private ask(sure: boolean): void {
    this.sure = sure;
    this.status.textContent = "";
    this.show();
  }

  /** What needs the writer, or what was just done. */
  private heads(): Head[] {
    const { reading } = this;
    if (!reading || !this.live) return this.did ? [this.did] : [];
    const heads: Head[] = [];
    const asked = askedOf(this.shared);
    const gone = this.wanted().filter((one) => isGone(reading, one));
    if (gone.length) {
      const [one] = gone;
      heads.push({
        title: gone.length === 1 ? "One card is not in your notes any more" : `${gone.length} cards are not in your notes any more`,
        words: gone.length === 1 ? `“${one!.title}”, ${asked[one!.id]} asked` : "People asked for them.",
        button: gone.length === 1 ? "Remove its title too" : "Remove their titles too",
        run: () => void this.change(new Map(gone.map(({ id }) => [id, "hidden"]))),
      });
    }
    if (this.changed) heads.push({ title: "You changed this note since", words: "Readers still see the old one.", button: "Put the new one online", run: () => void this.renew() });
    const wanted = this.wanted().filter((one) => !isGone(reading, one));
    if (this.did) heads.push(this.did);
    else if (wanted.length) heads.push({ title: wanted.length === 1 ? "People asked for one card" : `${wanted.length} cards people asked for`, button: wanted.length === 1 ? "Show it" : `Show all ${wanted.length}`, run: () => void this.openAll(wanted) });
    return heads;
  }

  private async setLevel(level: Choice): Promise<void> {
    const before = new Map(this.cards.map(({ id, choice }) => [id, choice]));
    const old = this.level;
    this.level = level;
    const failed = await this.change(new Map(this.cards.map(({ id }) => [id, level])), level);
    if (failed) this.level = old;
    else if (this.live) this.did = { title: { open: "Readers can open every card now", title: "Readers see only the titles now", hidden: "Readers see only the article now" }[level], button: "Undo", run: () => void this.undo(before, old) };
    this.show();
  }

  private async openAll(wanted: Kept[]): Promise<void> {
    const before = new Map(wanted.map(({ id }) => [id, "title" as const]));
    const many = wanted.length;
    this.did = { title: many === 1 ? "Opening it…" : `Opening ${many} cards…` };
    const failed = await this.change(new Map(wanted.map(({ id }) => [id, "open"])));
    const again = wanted.filter(({ id }) => this.cards.find((one) => one.id === id)?.choice !== "open");
    this.did = !failed ? { title: many === 1 ? "It is open now" : `${many} cards are open now`, button: "Undo", run: () => void this.undo(before) }
      : again.length === many ? { title: many === 1 ? "It is not open yet" : "They are not open yet", words: "That didn’t go through.", button: "Try again", run: () => void this.openAll(again) }
      : { title: `${many - again.length} of ${many} are open`, words: `${again.length} didn’t go through.`, button: `Try the other ${again.length === 1 ? "one" : again.length}`, run: () => void this.openAll(again) };
    this.show();
  }

  private async undo(before: Map<string, Choice>, level?: Choice): Promise<void> {
    if (level) this.level = level;
    this.did = undefined;
    await this.change(before, level);
  }

  private async one(card: Kept, choice: Choice): Promise<void> {
    const before = new Map([[card.id, card.choice]]);
    if (await this.change(new Map([[card.id, choice]]))) return;
    const name = card.title ? `“${card.title.length > 40 ? `${card.title.slice(0, 40).trim()}…` : card.title}”` : "The card";
    this.did = { title: `${name} ${{ open: "is open", title: "shows only its title", hidden: "is hidden" }[choice]}`, button: "Undo", run: () => void this.undo(before) };
    this.show();
  }

  /** Shows it at once, and takes back what did not get through. Answers how many did not. */
  private async change(changes: Map<string, Choice>, level?: Choice): Promise<number> {
    const before = new Map(this.cards.map(({ id, choice }) => [id, choice]));
    const set = (choices: ReadonlyMap<string, Choice>) => (this.cards = this.cards.map((card) => ({ ...card, choice: choices.get(card.id) ?? card.choice })));
    set(changes);
    this.status.textContent = "";
    if (!this.live || !this.reading) {
      this.did = undefined;
      this.show();
      return 0;
    }
    this.busy = true;
    this.show();
    const failed = await changeCards(this.path, this.reading, changes, level).catch(() => [...changes.keys()]);
    this.busy = false;
    set(new Map(failed.map((id) => [id, before.get(id)!])));
    if (failed.length) this.status.textContent = failed.length === changes.size ? "That didn’t go through. Please try again." : `${count(failed.length, "card")} didn’t change. Please try again.`;
    this.changed = Boolean(this.shared) && isChanged(this.reading, this.shared!);
    this.show();
    void lookForChanges(this.path);
    return failed.length;
  }

  private async put(): Promise<number | null> {
    this.busy = true;
    this.status.textContent = "Putting it online…";
    this.show();
    try {
      const { lost } = await putOnline(this.path, this.reading!, this.cards, this.level);
      this.status.textContent = "";
      return lost;
    } catch (error) {
      console.error(error);
      this.status.textContent = "It didn’t go through. Please check your connection and try again.";
      return null;
    } finally {
      this.busy = false;
      this.read();
      this.show();
      void lookForChanges(this.path);
    }
  }

  private async renew(): Promise<void> {
    const lost = await this.put();
    if (lost !== null) this.did = { title: "The new one is online", words: lost ? leftOut(lost) : "The link is the same." };
    this.show();
  }

  private async copy(): Promise<void> {
    const first = !this.live;
    const lost = first ? await this.put() : 0;
    if (lost === null) return;
    const { address } = this.shared!;
    try {
      await copyLink(address);
    } catch {
      this.status.textContent = "It is online, but the link was not copied. Please try again.";
      return;
    }
    this.dialog.close();
    notice(["Link copied.", first ? "This note is online now." : "", lost ? leftOut(lost) : ""].filter(Boolean).join(" "), { name: "Open", run: () => void openOutside(address) });
  }

  private async end(): Promise<void> {
    const { shared } = this;
    if (!shared) return this.dialog.close();
    this.busy = true;
    this.status.textContent = "";
    this.show();
    try {
      if (shared.address) await takeOffline(shared);
      else await forget(shared);
      this.dialog.close();
      tellBadges();
      notice("It is offline. The link says that you took it away.");
    } catch {
      this.status.textContent = "It is still online. Please check your connection and try again.";
    } finally {
      this.busy = false;
      if (this.dialog.open) this.show();
    }
  }

  private click(event: MouseEvent): void {
    event.preventDefault();
    const one = (event.target as Element).closest<HTMLElement>("[data-do]");
    if (one?.dataset.do === "choose") {
      this.view = { ...this.view, chosen: Number(one.dataset.at) };
      this.showPage();
    }
    const card = one?.dataset.do === "change" && !this.busy && this.cards.find(({ id }) => id === one.dataset.card);
    if (card) this.menu(one!, card);
  }

  private menu(place: HTMLElement, card: Kept): void {
    const behind = this.reading!.behind.get(card.place);
    // A card with nothing more inside is shown whole by its title.
    const rows = IN_MENU.filter(([choice]) => (behind ? !(behind.whole && choice === "title") : choice !== "open"));
    const now = behind?.whole && card.choice === "title" ? "open" : card.choice;
    const list = popup(place.getBoundingClientRect(), rows.map(([choice, words]) => el("button", { role: "menuitemradio", ariaChecked: `${now === choice}`, onclick: () => (list.hidePopover(), now !== choice && void this.one(card, choice)) }, words)), "note-menu");
    list.role = "menu";
    list.ariaLabel = nameOf({ title: card.title, date: behind?.date ?? "" });
    list.querySelector("button")?.focus();
    list.onkeydown = ({ key }) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[key];
      const all = [...list.querySelectorAll("button")];
      if (step) all[(all.indexOf(document.activeElement as HTMLButtonElement) + step + all.length) % all.length]!.focus();
    };
  }
}

const leftOut = (lost: number) => (lost === 1 ? "One picture was left out." : `${lost} pictures were left out.`);

function head({ title, words, button: name, run }: Head, off: boolean): HTMLElement {
  const act = name && run ? [Object.assign(wordButton(name, run, { small: true }), { disabled: off })] : [];
  return el("div", { class: "note-head", role: "status" }, el("div", {}, el("b", {}, title), ...(words ? [el("small", {}, words)] : [])), ...act);
}

function button(name: string, run: () => Promise<void>, look: "main" | "plain", off = false): HTMLButtonElement {
  const one = wordButton(name, () => void run(), { look });
  one.disabled = off;
  return one;
}
