import { copyCard, type Online, openOutside, savePictures, showSaved } from "../engine-link/link.ts";
import { el, iconButton, icon } from "../look/dom.ts";
import { clearNotice, notice } from "../notice/notice.ts";
import { settings } from "../settings/settings.ts";
import { plainWords } from "../write/plain-words.ts";
import { draw, ruler, toPng } from "./draw.ts";
import { layOut, type Layout, type Measure, MOST_SHEETS, WIDTH, type Wishes } from "./layout.ts";
import { linkTo, takeOffline, toJpeg } from "./online.ts";
import { load, type Picture } from "./pictures.ts";
import { type Story, storyOf } from "./story.ts";

const SITE = "intuo.site";
/** Where the head of a person mostly is in an upright photo. */
const FROM_TOP = 0.1;
const LONGEST_NAME = 60;

type Choice = { label: string; on: boolean; off?: boolean; looks?: HTMLElement; pick: () => void };

/** Shows what others will get to see, and copies it. */
export async function shareCard(path: string, lines: string[], first: number, last: number): Promise<void> {
  clearNotice();
  const dialog = el("dialog", { class: "share", ariaLabel: "Share card" }, el("div", { class: "share-wait", role: "status" }, "Getting the pictures…"), closeButton());
  dialog.onclick = (event) => event.target === dialog && dialog.close();
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();

  const [measure, story] = await Promise.all([ruler(), storyOf(path, lines, first, last)]);
  const addresses = [...new Set(story.parts.flatMap((part) => (part.kind === "picture" ? [part.address] : [])))];
  const pictures = new Map(await Promise.all(addresses.map(async (address) => [address, await load(address)] as const)));
  if (dialog.open) new Sharing(dialog, story, pictures, measure, (line) => plainWords(lines[line]!) || "Picture");
}

function closeButton(): HTMLButtonElement {
  const button = iconButton("close", "Close", () => button.closest("dialog")!.close());
  return button;
}

class Sharing {
  private readonly dialog: HTMLDialogElement;
  private readonly story: Story;
  private readonly pictures: Map<string, Picture | null>;
  private readonly measure: Measure;
  private readonly nameOf: (line: number) => string;
  private readonly wishes: Wishes = { fill: false, from: FROM_TOP, together: true, lines: null };
  private readonly view = el("div", { class: "share-view" });
  private readonly side = el("div", { class: "share-side" });
  private readonly status = el("p", { class: "share-status", role: "status" });
  private readonly tooLong: boolean;
  private readonly several: boolean;
  private layout: Layout;
  private at = 0;

  constructor(dialog: HTMLDialogElement, story: Story, pictures: Map<string, Picture | null>, measure: Measure, nameOf: (line: number) => string) {
    this.dialog = dialog;
    this.story = story;
    this.pictures = pictures;
    this.measure = measure;
    this.nameOf = nameOf;
    this.layout = this.layOut();
    this.tooLong = this.layout.sheets.length > MOST_SHEETS;
    this.several = this.layout.sheets.length > 1;
    if (this.tooLong) this.wishes.lines = this.firstLines();
    this.view.onpointerdown = (event) => this.move(event);
    dialog.replaceChildren(this.view, this.side, closeButton());
    this.show();
  }

  private layOut(): Layout {
    return layOut(this.story, this.pictures, this.wishes, this.measure);
  }

  /** The lines that fit on one picture. */
  private firstLines(): Set<number> {
    const chosen = new Set<number>();
    for (const line of this.lines()) {
      chosen.add(line);
      if (layOut(this.story, this.pictures, { ...this.wishes, lines: chosen }, this.measure).sheets.length === 1) continue;
      if (chosen.size > 1) chosen.delete(line);
      break;
    }
    return chosen;
  }

  private lines(): number[] {
    return [...new Set(this.story.parts.filter((part) => part.kind === "words" || this.pictures.get(part.address)).map(({ line }) => line))];
  }

  private change(wishes: Partial<Wishes>): void {
    Object.assign(this.wishes, wishes);
    this.show();
  }

  private show(): void {
    this.layout = this.layOut();
    this.at = Math.min(this.at, this.layout.sheets.length - 1);
    this.status.textContent = "";
    this.showSheet();
    const focused = this.side.contains(document.activeElement) ? document.activeElement?.getAttribute("data-name") : undefined;
    const scrolled = this.side.querySelector(".share-lines")?.scrollTop ?? 0;
    this.side.replaceChildren(...this.sideParts());
    this.side.querySelector(".share-lines")?.scrollTo(0, scrolled);
    if (focused) this.side.querySelector<HTMLElement>(`[data-name="${CSS.escape(focused)}"]`)?.focus();
  }

  private showSheet(): void {
    const { sheets } = this.layout;
    const canvas = this.canvas(this.at);
    Object.assign(canvas, { role: "img", ariaLabel: sheets.length > 1 ? `Picture ${this.at + 1} of ${sheets.length}` : "The picture to share" });
    canvas.classList.toggle("movable", this.wishes.fill && this.layout.canFill);
    const turn = (by: number) => ((this.at += by), this.showSheet());
    const [back, forward] = [iconButton("back", "Picture before", () => turn(-1)), iconButton("forward", "Next picture", () => turn(1))];
    back.disabled = this.at === 0;
    forward.disabled = this.at === sheets.length - 1;
    this.view.replaceChildren(canvas, ...(sheets.length > 1 ? [el("div", { class: "share-pages" }, back, `${this.at + 1} of ${sheets.length}`, forward)] : []));
  }

  private canvas(at: number): HTMLCanvasElement {
    const { sheets } = this.layout;
    return draw(sheets[at]!, sheets.length > 1 ? `${at + 1} / ${sheets.length}` : SITE);
  }

  private sideParts(): HTMLElement[] {
    const { wishes, layout } = this;
    const lost = [...this.pictures.values()].filter((picture) => !picture).length;
    const count = layout.sheets.length;
    const nothing = !this.story.title && !this.lines().length;
    const parts: HTMLElement[] = [el("h2", {}, "Share card")];
    const say = (words: string) => parts.push(el("p", {}, words));
    if (nothing) say(lost ? "There is nothing to share. The picture on this card could not be found." : "There is nothing on this card yet.");
    else if (lost) say(lost === 1 ? "One picture could not be found, so it is left out." : `${lost} pictures could not be found, so they are left out.`);
    if (this.tooLong && wishes.lines) say("This card is too long to share whole. Tick what you want to show.");
    else if (count > 1) say(`This ${wishes.lines ? "part" : "card"} is long, so it becomes ${count} pictures.`);

    if (layout.canFill) {
      parts.push(choices("Picture", [
        { label: "Whole", on: !wishes.fill, looks: this.small("contain"), pick: () => this.change({ fill: false }) },
        { label: "Fill the card", on: wishes.fill, looks: this.small("cover"), pick: () => this.change({ fill: true }) },
      ]));
      if (wishes.fill) say("Drag the picture to choose what shows.");
    }
    if (layout.canPart || !wishes.together) {
      parts.push(choices("Pictures", [
        { label: "Together", on: wishes.together, pick: () => this.change({ together: true }) },
        { label: "One by one", on: !wishes.together, pick: () => this.change({ together: false }) },
      ]));
    }
    if (this.several && this.lines().length > 1) {
      parts.push(choices("What to share", [
        { label: "The whole card", on: !wishes.lines, off: this.tooLong, pick: () => this.change({ lines: null }) },
        { label: "Only a part", on: wishes.lines !== null, pick: () => this.change({ lines: wishes.lines ?? this.firstLines() }) },
      ]));
      if (wishes.lines) parts.push(this.ticks(wishes.lines));
    }

    // the clipboard holds one picture, so several are saved
    const main = count > 1 ? button(`Save ${count} pictures`, () => this.save()) : button("Copy", () => this.copy());
    main.classList.add("share-main");
    const link = button("Copy a link instead", () => this.link());
    main.disabled = link.disabled = nothing;
    const about = el("p", { class: "share-about" }, link, "It puts this card online. ");
    if (settings().online.length) about.append(button("See what is online", async () => this.showOnline()));
    parts.push(el("div", { class: "share-go" }, this.status, main, about));
    return parts;
  }

  /** The cards with a link, in the place of the choices. */
  private showOnline(): void {
    const rows = settings().online.map((one) => {
      const name = one.title || "Picture";
      const remove = iconButton("remove", `Take “${name}” offline`, () => void this.takeAway(one, remove));
      return el("div", { class: "share-online" }, el("button", { onclick: () => void openOutside(one.address) }, name), remove);
    });
    const back = button("Back", async () => this.show());
    this.side.replaceChildren(el("h2", {}, "Online now"), el("p", {}, rows.length ? "Whoever has the link can see these cards." : "No card is online."), el("div", { class: "share-lines" }, ...rows), el("div", { class: "share-go" }, this.status, back));
    back.focus();
  }

  private async takeAway(one: Online, remove: HTMLButtonElement): Promise<void> {
    remove.disabled = true;
    this.status.textContent = "";
    try {
      await takeOffline(one);
      this.showOnline();
      this.status.textContent = "It is offline. A chat may still show its picture.";
    } catch {
      remove.disabled = false;
      this.status.textContent = "It is still online. Please check your connection and try again.";
    }
  }

  /** A small card that shows what a choice does to its picture. */
  private small(fits: "contain" | "cover"): HTMLElement {
    const { image } = [...this.pictures.values()].find((picture) => picture !== null)!;
    return el("span", { class: `share-small ${fits}`, ariaHidden: "true" }, el("img", { src: image.src, alt: "", draggable: false }), el("i"), el("i"));
  }

  private ticks(chosen: Set<number>): HTMLElement {
    const tick = (line: number) => {
      const next = new Set(chosen);
      if (!next.delete(line)) next.add(line);
      this.change({ lines: next });
    };
    const rows = this.lines().map((line) => {
      const row = el("button", { class: "share-line", role: "checkbox", ariaChecked: `${chosen.has(line)}`, onclick: () => tick(line) }, el("i", {}, icon("tick")), el("span", {}, this.nameOf(line)));
      row.dataset.name = `${line}`;
      return row;
    });
    return el("div", { class: "share-lines", role: "group", ariaLabel: "Lines to share" }, ...rows);
  }

  /** Follows the pointer while a picture that fills the card is moved up or down. */
  private move(down: PointerEvent): void {
    const canvas = this.view.querySelector("canvas")!;
    if (!canvas.classList.contains("movable") || down.target !== canvas) return;
    down.preventDefault();
    const began = this.wishes.from;
    const larger = WIDTH / canvas.clientWidth;
    const stop = new AbortController();
    addEventListener("pointermove", ({ clientY }) => {
      this.wishes.from = Math.min(1, Math.max(0, began - ((clientY - down.clientY) * larger) / this.layout.spare));
      this.layout = this.layOut();
      this.showSheet();
    }, { signal: stop.signal });
    for (const end of ["pointerup", "pointercancel"]) addEventListener(end, () => stop.abort(), { signal: stop.signal });
  }

  /** What the card says below its title, or only the ticked lines. */
  private words(): string {
    const { lines } = this.wishes;
    return this.story.parts.flatMap((part) => (part.kind === "words" && (!lines || lines.has(part.line)) ? [part.text] : [])).join("\n");
  }

  private link(): Promise<void> {
    const card = async () => linkTo({ title: this.story.title, words: this.words(), pictures: await Promise.all(this.layout.sheets.map((_, at) => toJpeg(this.canvas(at)))) });
    return this.finish("copied", card, (one) => notice("Link copied. This card is online now.", { name: "Open", run: () => void openOutside(one.address) }));
  }

  private copy(): Promise<void> {
    const said = [this.story.title, this.words()].filter(Boolean).join("\n");
    return this.finish("copied", () => copyCard(toPng(this.canvas(this.at)), said), () => notice("Copied. Paste it anywhere.", { name: "Save it too", run: () => void this.save() }));
  }

  private save(): Promise<void> {
    const name = this.story.title.replaceAll(/[/\\:*?"<>|\s]+/g, " ").replace(/^[. ]+/, "").slice(0, LONGEST_NAME).trim() || "Card";
    const { length } = this.layout.sheets;
    const pngs = async () => {
      const all: Blob[] = [];
      for (let at = 0; at < length; at++) all.push(await toPng(this.canvas(at)));
      return all;
    };
    return this.finish("saved", async () => savePictures(name, await pngs()), (path) => notice(length > 1 ? `Saved ${length} pictures in Downloads` : "Saved in Downloads", path === null ? undefined : { name: "Show", run: () => void showSaved(path) }));
  }

  /** Closes once it is done. When it fails, the window stays and says so, or a notice does when it is closed already. */
  private async finish<Answer>(what: string, run: () => Promise<Answer>, tell: (answer: Answer) => void): Promise<void> {
    try {
      const answer = await run();
      this.dialog.close();
      tell(answer);
    } catch {
      const failed = `It was not ${what}. Please try again.`;
      if (this.dialog.open) this.status.textContent = failed;
      else notice(failed);
    }
  }
}

function button(name: string, run: () => Promise<void>): HTMLButtonElement {
  const one = el("button", { onclick: () => {
    one.disabled = true;
    void run().finally(() => (one.disabled = false));
  } }, name);
  one.dataset.name = name;
  return one;
}

function choices(name: string, all: Choice[]): HTMLElement {
  const buttons = all.map(({ label, on, off = false, looks, pick }) => {
    const one = el("button", { role: "radio", ariaChecked: `${on}`, disabled: off, onclick: pick }, ...(looks ? [looks] : []), label);
    one.dataset.name = label;
    return one;
  });
  return el("div", { class: "share-choice", role: "radiogroup", ariaLabel: name }, el("div", { class: "share-label", ariaHidden: "true" }, name), ...buttons);
}
