import type { EditorView } from "@codemirror/view";
import { gap, putInto } from "../cards/move-cards.ts";
import type { Card } from "../cards/read-cards.ts";
import { type Back, writeSteps } from "../cards/steps.ts";
import { engine } from "../engine-link/link.ts";
import { titleOf } from "../page/title.ts";
import { type OpenNote, openNote } from "../saving/open-note.ts";
import { findPart } from "./find-part.ts";
import { linkName } from "./link-name.ts";

/** A card of a note, looked up when it is needed since the note can change meanwhile. */
type Place = { note: OpenNote; view?: EditorView; card: () => Card | undefined };

const TO_PART = /\[\[([^\]|#]*)#([^\]|]+)/g;

/** Gives the links to parts of a note in this line another note, where `to` names one. */
function pointed(line: string, to: (note: string, part: string) => string | null): string {
  return line.replace(TO_PART, (link, note: string, part: string) => {
    const name = to(note, part);
    return name === null ? link : `[[${name}#${part}`;
  });
}

/** Puts a card inside one of another note. Links to it, and those in it, keep their meaning. It leaves its own note only once the other is saved, so a crash can double it but never lose it. */
export async function moveAcross(from: Place, into: Place): Promise<Back[]> {
  const [here, there, { mentions }] = await Promise.all([linkName(from.note.path), linkName(into.note.path), engine("mentions", { path: from.note.path })]);
  const [card, target] = [from.card(), into.card()];
  if (!card || !target) throw new Error("one of the cards is gone");
  const lines = from.note.text.toJSON();
  const moves = (part: string) => {
    const at = findPart(lines, part);
    return at !== null && card.first <= at && at <= card.last;
  };
  const own = lines.slice(card.first, card.last + 1).map((line) => pointed(line, (note, part) => (note || moves(part) ? null : here)));
  const backs = [writeSteps(into.note, [putInto(into.note.text.toJSON(), own, card, target)], into.view)];

  const named = titleOf(from.note.path).toLowerCase();
  const linking = mentions.filter(({ about }) => about !== null && card.first < about && about <= card.last + 1);
  for (const path of new Set(linking.map((one) => one.path))) {
    const note = await openNote(path);
    const lines = note.text.toJSON().map((line) => pointed(line, (name, part) => (name.split("/").at(-1)!.trim().toLowerCase() === named && moves(part) ? there : null)));
    if (note.writable) backs.push(writeSteps(note, [lines], note === into.note ? into.view : undefined));
  }
  await into.note.settled();
  const left = from.card();
  if (!left) return backs;
  const { first, until } = gap(from.note.text.toJSON(), left);
  const rest = from.note.text.toJSON().toSpliced(first, until - first).map((line) => pointed(line, (note, part) => (!note && moves(part) ? there : null)));
  return [writeSteps(from.note, [rest], from.view), ...backs.reverse()];
}
