import { dayName } from "../daily/dates.ts";
import { iconButton } from "../look/dom.ts";
import { notice } from "../notice/notice.ts";
import { show } from "../panes/panes.ts";
import { changeSettings, settings } from "../settings/settings.ts";
import { atMost } from "./reader-page.ts";
import { isChanged, loadShared, online, readNote, type Shared, sharedOf, whoAsked } from "./shared-note.ts";

const EVERY = 60 * 60 * 1000;
const NOT_AGAIN_WITHIN = 5 * 60 * 1000;
const AFTER_TYPING = 1500;

let counts = new Map<string, Record<string, number>>();
/** Notes that say something else now than what readers see. */
const changed = new Set<string>();
let looked = -Infinity;

/** How many people asked for each card of a note. */
export const askedOf = (shared: Shared | undefined) => (shared && counts.get(shared.id)) ?? {};

/** Cards that people asked for and can't see yet. */
export const waiting = (shared: Shared | undefined) => shared?.cards.filter(({ id, choice }) => choice === "title" && askedOf(shared)[id]) ?? [];

export async function lookForAsks(): Promise<void> {
  looked = performance.now();
  counts = await whoAsked();
  tellBadges();
}

/** The number on the share button of each pane, or a dot when readers still see an older note. */
export function tellBadges(): void {
  for (const pane of document.querySelectorAll<HTMLElement>(".pane")) {
    const button = pane.querySelector(".share-note-button");
    const shared = sharedOf(pane.dataset.path ?? "");
    const many = waiting(shared).length;
    const old = !many && shared?.address && changed.has(shared.note);
    button?.querySelector("b")?.remove();
    if (button) button.ariaLabel = many ? `Share note, people asked for ${many} ${many === 1 ? "card" : "cards"}` : old ? "Share note, readers still see an older one" : "Share note";
    if (many || old) button?.append(Object.assign(document.createElement("b"), { textContent: many ? atMost(many) : "" }));
  }
}

export function shareButton(run: () => void): HTMLElement {
  const button = iconButton("share", "Share note", run, { size: "middle" });
  button.classList.add("share-note-button");
  return button;
}

/** Looks whether a note that is online was changed since. */
export async function lookForChanges(path: string): Promise<void> {
  const shared = sharedOf(path);
  const reading = shared?.address ? await readNote(path) : null;
  if (reading && isChanged(reading, shared!)) changed.add(path);
  else changed.delete(path);
  tellBadges();
}

const typing = new Map<string, ReturnType<typeof setTimeout>>();
export function noteTyped(path: string): void {
  if (!sharedOf(path)?.address) return;
  clearTimeout(typing.get(path));
  typing.set(path, setTimeout(() => void lookForChanges(path).catch(() => {}), AFTER_TYPING));
}

/** Once a day at most, and only for cards it did not name before. */
function remind(open: (path: string) => void): void {
  const today = dayName(new Date());
  const all = online().map((shared) => ({ shared, cards: waiting(shared) })).filter(({ cards }) => cards.length);
  const names = all.flatMap(({ shared, cards }) => cards.map(({ id }) => `${shared.id}/${id}`));
  const told = new Set(settings().askedFor);
  if (settings().askedOn === today || !names.some((name) => !told.has(name))) return;
  // Another window over the page would hide it. It comes with the next look.
  if (document.querySelector("dialog[open]")) return;
  changeSettings({ askedOn: today, askedFor: names });
  const most = all.toSorted((a, b) => b.cards.length - a.cards.length)[0]!;
  notice(`People want to see ${names.length === 1 ? "a card" : `${names.length} cards`} behind ${all.length === 1 ? `“${most.shared.title}”` : `${all.length} of your notes`}`, { name: "See them", run: () => open(most.shared.note) });
}

/** Asks the site now, every hour, and when the person comes back to the window. Nothing is asked while nothing is online. */
export function watchAsks(share: (path: string) => void): void {
  const look = async () => {
    try {
      await lookForAsks();
      remind((path) => void show(path).then(() => share(path)));
    } catch {
      // Without a connection there is nothing new to say.
    }
  };
  void loadShared().then(() => document.querySelectorAll<HTMLElement>(".pane").forEach(({ dataset }) => void lookForChanges(dataset.path ?? "").catch(() => {})), () => {});
  void look();
  setInterval(look, EVERY);
  addEventListener("focus", () => performance.now() - looked > NOT_AGAIN_WITHIN && void look());
}
