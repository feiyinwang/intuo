import { addToCard, addToNote } from "../box/compose.ts";
import { type Card, headingLevel, lastOwnLine } from "../cards/read-cards.ts";
import { findPart } from "../links/find-part.ts";
import { picturesIn } from "../pictures/picture.ts";
import { inline } from "../write/inline.ts";
import { linkLine } from "../write/link-line.ts";
import { placeId, withoutId } from "../write/place-id.ts";
import { titleAndRest } from "../write/title-and-rest.ts";

/** A card that a link can point to: what stands after the #, and the words to show. */
export type End = { lines: string[]; part: string; shown: string };

const LONGEST = 60;
const NOT_IN_LINKS = /[[\]|#^]|%%/g;

/** What a card is called in a link. Empty when it has neither words nor a picture. */
export function shownName(lines: readonly string[], card: Card): string {
  const own = lines.slice(card.first, card.last + 1);
  const name = titleAndRest(own.join("\n")).title.replace(NOT_IN_LINKS, " ").replace(/\s+/g, " ").trim();
  if (!name) return own.some((line) => picturesIn(line).length) ? "a picture" : "";
  if (name.length <= LONGEST) return name;
  const cut = name.slice(0, LONGEST);
  const space = cut.lastIndexOf(" ");
  return `${(space > LONGEST / 2 ? cut.slice(0, space) : [...cut].slice(0, -1).join("")).trim()}…`;
}

/** Makes a card one that Obsidian can jump to too. A heading goes by its words, unless those will stand in two places. Anything else goes by a name at the end of its own words. */
export function nameCard(lines: string[], card: Card, twice = false): End {
  const shown = shownName(lines, card);
  if (card.form === "heading" && !twice) return { lines, part: headingPart(lines, card.first), shown };
  const at = lastOwnLine(lines, card);
  const id = placeId(lines[at]!)?.id ?? newId(lines);
  const named = placeId(lines[at]!) ? lines : lines.with(at, `${lines[at]!.trimEnd()} ^${id}`);
  return { lines: named, part: `^${id}`, shown };
}

/** The words of a heading, with those above it in front when an earlier heading reads the same. */
function headingPart(lines: string[], line: number): string {
  let level = headingLevel(lines[line]!);
  let part = headingWords(lines[line]!);
  for (let above = line - 1; above >= 0 && findPart(lines, part) !== line; above--) {
    const higher = headingLevel(lines[above]!);
    if (!higher || higher >= level) continue;
    level = higher;
    part = `${headingWords(lines[above]!)}#${part}`;
  }
  return part;
}

const headingWords = (line: string) => withoutId(line).replace(/^#+/, "").replace(NOT_IN_LINKS, " ").replace(/\s+/g, " ").trim();

function newId(lines: string[]): string {
  const taken = new Set(lines.map((line) => placeId(line)?.id));
  for (;;) {
    const id = Math.random().toString(36).slice(2, 8);
    if (id.length === 6 && !taken.has(id)) return id;
  }
}

/** A link to a card. `note` is how other notes link to its note: empty inside that note, null when no link can hold its name. */
export function linkTo(note: string | null, { part, shown }: End): string {
  return note === null ? shown : `[[${note}#${part}|${shown}]]`;
}

/** Adds a line at the end of a card. */
export function addInside(lines: string[], card: Card, text: string): string[] {
  if (card.form === "numbers") return lines.toSpliced(card.last + 1, 0, `   - ${text}`);
  return addToCard(lines, card, card.form === "paragraph" ? `\t${text}` : text).lines;
}

/** The new idea as a card at the end of a note, with a line under it that says where it came from. */
export function addIdea(lines: string[], words: string, from: string): string[] {
  const [title = "", ...more] = words.split("\n").map((line) => withoutId(line.trim())).filter(Boolean);
  const level = headingLevel(title) ? "" : "\t";
  return addToNote(lines, [title, ...[...more, from].map((line) => level + line)].join("\n")).lines;
}

/** Whether a line in one card already links to the other. `link` is how its note links to the other's. */
export function pointsTo(from: { lines: string[]; card: Card }, { lines, card }: { lines: string[]; card: Card }, link: string | null): boolean {
  return from.lines.slice(from.card.first, from.card.last + 1).some((line) => linkLine(line) === "Linked to" && inline(line).some(({ kind, target }) => {
    const at = kind === "wiki" && target.startsWith(`${link}#`) ? findPart(lines, target.slice(link!.length + 1)) : null;
    return at !== null && at >= card.first && at <= lastOwnLine(lines, card);
  }));
}

/** Takes one of the links out of a line that says where a card came from. Without any the line goes, and other words in it stay. */
export function withoutSource(lines: string[], at: number, index: number): string[] {
  const line = lines[at]!;
  const links = inline(line).filter(({ kind }) => kind === "wiki");
  const out = links[index];
  if (!out) return lines;
  const [start, end] = [/^.*?\bFrom /.exec(line)![0].length, links.at(-1)!.to];
  const onlyLinks = !line.slice(start, end).replace(/\[\[[^\]]*\]\]/g, "").replace(/and|[\s,]/g, "") && !line.slice(end).trim();
  if (!onlyLinks) return lines.with(at, line.slice(0, out.from) + line.slice(out.marks[0]![1], out.marks[1]![0]) + line.slice(out.to));
  const rest = links.filter((one) => one !== out).map(({ from, to }) => line.slice(from, to));
  return rest.length ? lines.with(at, line.slice(0, start) + rest.join(" and ")) : lines.toSpliced(at, 1);
}
