import { commandButton } from "../commands/commands.ts";
import { el, type Icon, windowHandle, withTip, wordButton } from "../look/dom.ts";
import { failed } from "../notice/notice.ts";
import { openPage, type Page } from "../page/page.ts";
import { titleOf } from "../page/title.ts";

type Place = { path: string; top: number };
/** Another way to look at a note, over its text. */
export type Face = { name: string; icon: Icon; keys: string; open: (page: Page, back: () => void) => Promise<OpenFace> };
export type OpenFace = { dom: HTMLElement; focus: () => void; close: () => void };
type Listener = (paths: string[], active: string | undefined) => void;

const row = el("main", { class: "panes" });
const panes: Pane[] = [];
const listeners: Listener[] = [];
const faces: Face[] = [];
const tools: (() => HTMLElement)[] = [];
let active: Pane | undefined;

class Pane {
  page: Page | undefined;
  private past: Place[] = [];
  private future: Place[] = [];
  private asked = 0;
  private title = windowHandle(el("span", { class: "pane-title" }));
  private back = commandButton("back", "Back", "Back");
  private forward = commandButton("forward", "Forward", "Forward");
  private body = el("div", { class: "pane-body" });
  private face: { of: Face; open: OpenFace } | undefined;
  readonly dom = el(
    "section",
    { class: "pane" },
    windowHandle(el("header", { class: "pane-head" }, this.back, this.forward, this.title, ...tools.map((make) => make()), commandButton("close", "Close pane", "Close pane"))),
    this.body,
  );

  constructor() {
    for (const event of ["pointerdown", "focusin"]) this.dom.addEventListener(event, () => this.activate());
  }

  get path(): string | undefined {
    return this.page?.path;
  }

  async go(path: string): Promise<void> {
    if (path === this.path) return this.page!.focus();
    const left = this.place();
    if (!(await this.show({ path, top: 0 }))) return;
    if (left) this.past.push(left);
    this.future.length = 0;
    this.update();
  }

  step(from = this.past, to = this.future): void {
    const place = from.pop();
    const here = this.place();
    if (!place) return;
    if (here) to.push(here);
    void this.show(place);
  }

  /** The file of a note moved, or is gone. False when nothing is left to show. */
  async moved(from: string, to: string | null): Promise<boolean> {
    const follow = (places: Place[]) => places.flatMap((place) => (place.path !== from ? [place] : to ? [{ ...place, path: to }] : []));
    [this.past, this.future] = [follow(this.past), follow(this.future)];
    if (this.path !== from) return true;
    const place = to ? { path: to, top: this.place()!.top } : this.past.pop();
    if (!place) return false;
    const face = to && this.face?.of;
    const shown = await this.show(place);
    if (face && shown) await this.turn(face);
    return shown;
  }

  /** Shows the note this way, or its text again. */
  async turn(face: Face): Promise<void> {
    const { page } = this;
    if (!page) return;
    if (this.face) {
      this.turnBack();
      return page.focus();
    }
    const open = await face.open(page, () => void this.turn(face));
    if (page !== this.page || this.face) return open.close();
    this.face = { of: face, open };
    page.dom.inert = true;
    this.body.append(open.dom);
    open.focus();
  }

  turnBack(): void {
    if (!this.face) return;
    this.face.open.close();
    this.face.open.dom.remove();
    this.face = undefined;
    if (this.page) this.page.dom.inert = false;
  }

  stepForward(): void {
    this.step(this.future, this.past);
  }

  activate(): void {
    if (active === this) return;
    active = this;
    tell();
  }

  private place(): Place | undefined {
    return this.page && { path: this.page.path, top: this.page.view.scrollDOM.scrollTop };
  }

  /** False when something newer was asked for meanwhile. */
  private async show({ path, top }: Place): Promise<boolean> {
    const ask = ++this.asked;
    const page = await openPage(path).catch((error) => failed(`“${titleOf(path)}” can’t be opened`, error));
    if (!page) return false;
    if (ask !== this.asked || !panes.includes(this)) {
      page.close();
      return false;
    }
    this.turnBack();
    this.page?.close();
    this.page = page;
    page.head.append(...faces.map((face) => faceButton(face.icon, face.name, () => void this.turn(face), face.keys)));
    this.body.replaceChildren(page.dom);
    page.view.scrollDOM.scrollTop = top;
    page.focus();
    this.update();
    tell();
    return true;
  }

  private update(): void {
    this.title.textContent = this.path ? titleOf(this.path) : "";
    this.dom.dataset.path = this.path ?? "";
    this.back.disabled = !this.past.length;
    this.forward.disabled = !this.future.length;
  }
}

/** The button beside a title that goes to another way to look at the note, or back. */
export function faceButton(name: Icon, words: string, onclick: () => void, keys = ""): HTMLButtonElement {
  return withTip(wordButton(words, onclick, { icon: name }), "", keys);
}

export function panesElement(): HTMLElement {
  return row;
}

/** To be called before the first pane is there. */
export function addFace(face: Face): void {
  faces.push(face);
}

/** A button at the top right of every pane. To be called before the first pane is there. The pane says in `data-path` which note it shows. */
export function addPaneTool(make: () => HTMLElement): void {
  tools.push(make);
}

export function turnFace(face: Face): void {
  void active?.turn(face);
}

/** Hears which notes are on screen whenever that changes. */
export function onPanes(listener: Listener): void {
  listeners.push(listener);
}

function tell(): void {
  const paths = panes.flatMap((pane) => pane.path ?? []);
  for (const pane of panes) pane.dom.classList.toggle("active", pane === active);
  for (const listener of listeners) listener(paths, active?.path);
}

/** Shows a note, in a new pane on the right when `beside` is set. */
export async function show(path: string, beside = false): Promise<void> {
  if (beside || !active) {
    const pane = new Pane();
    panes.splice(active ? panes.indexOf(active) + 1 : 0, 0, pane);
    if (active) active.dom.after(pane.dom);
    else row.append(pane.dom);
    active = pane;
  }
  await active.go(path);
  if (!active.page) closePane();
}

export function closePane(pane = active): void {
  if (!pane || panes.length < 2) return;
  const index = panes.indexOf(pane);
  panes.splice(index, 1);
  pane.dom.remove();
  pane.turnBack();
  pane.page?.close();
  if (pane === active) {
    active = panes[Math.max(index - 1, 0)];
    active?.page?.focus();
  }
  tell();
}

/** Every pane follows a note that moved. Without `to` it goes back, or closes. False when the last pane has nothing to show. */
export async function movePanes(from: string, to: string | null): Promise<boolean> {
  let shown = true;
  for (const pane of [...panes]) {
    if (await pane.moved(from, to)) continue;
    if (panes.length > 1) closePane(pane);
    else shown = false;
  }
  return shown;
}

export function activePage(): Page | undefined {
  return active?.page;
}

export function goBack(): void {
  active?.step();
}

export function goForward(): void {
  active?.stepForward();
}
