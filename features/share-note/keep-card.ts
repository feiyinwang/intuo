import { ChangeSet } from "@codemirror/state";
import { engine } from "../engine-link/link.ts";
import { failed, notice } from "../notice/notice.ts";
import { titleOf } from "../page/title.ts";
import { show } from "../panes/panes.ts";
import { placeFor } from "../pictures/add-pictures.ts";
import { openNote } from "../saving/open-note.ts";
import { type Card, markdownOf } from "./reader-page.ts";

const NOTE = "Kept from the web.md";
const ADDRESS = /^intuo:\/\/keep\/([a-z2-7]{12})\/([a-z0-9]{8})\/?$/;

type Found = { card: Card; title: string; address: string; pictures: Record<string, string> };

/** Puts an open card of someone else's page at the end of a note for such cards, with where it came from. */
export async function keepCard(wanted: string): Promise<void> {
  const [, page, card] = ADDRESS.exec(wanted) ?? [];
  if (!page) return;
  try {
    const found = (await engine("askSite", { method: "POST", place: `/n/${page}/keep`, body: { card } })) as Found;
    const note = await openNote(NOTE);
    const [title] = markdownOf(found.card, found, () => "").split("\n");
    const before = note.text.toString();
    if (before.includes(`${title}\n`) && before.includes(`(${found.address})`)) return notice("You have this card already", { name: "Open", run: () => void show(NOTE) });
    const links = new Map<string, string>();
    for (const [name, data] of Object.entries(found.pictures)) {
      const { path, link } = placeFor(NOTE, "image/jpeg", new Date(), Math.random());
      await engine("addPicture", { path, data });
      links.set(name, `![](${link})`);
    }
    const text = markdownOf(found.card, found, (name) => links.get(name) ?? "A picture that could not be kept");
    const { length } = note.text;
    const gap = !length ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
    note.change(ChangeSet.of({ from: length, insert: `${gap}${text}\n` }, length));
    await note.settled();
    notice(`Kept in “${titleOf(NOTE)}”`, { name: "Open", run: () => void show(NOTE) });
  } catch (error) {
    failed("The card was not kept", error, "The writer may have closed it. Please try again.");
  }
}
