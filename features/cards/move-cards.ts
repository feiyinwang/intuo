import { itemTitle, listLine, nextMarker } from "../write/list-line.ts";
import { placeId, withoutName } from "../write/place-id.ts";
import { type Card, headingLevel, headingLevels, isBlank } from "./read-cards.ts";

export type Drop = "into" | "before" | "after";

const SMALLEST = 6;

/** How a note writes one level: a tab, or spaces. */
export function stepOf(lines: string[], other = "  "): string {
  const indent = lines.map((line) => listLine(line)?.indent).find(Boolean);
  if (!indent) return other;
  return indent.startsWith("\t") ? "\t" : "  ".padEnd(Math.min(indent.length, 4));
}

/** Whether `card` stays a card of its own at that place. A heading would take in what follows it. */
export function canMove(card: Card, target: Card, drop: Drop): boolean {
  if (drop === "into") return true;
  if (card.form === "heading") return target.form === "heading" && target.level === card.level;
  return target.form !== "heading";
}

/** The lines of the note after dropping `card` on, before or after `target`. */
export function moveCard(lines: string[], card: Card, target: Card, drop: Drop): string[] {
  const words = lines.slice(card.first, card.last + 1);
  const spot = drop === "before" ? target.first : target.last + 1;
  const joined = drop === "into" ? joinInto(lines, words, card, target) : null;
  const pieces: { first: number; until: number; now: string[] }[] = [
    joined ? { first: target.first, until: target.last + 1, now: joined } : { first: spot, until: spot, now: words },
    { ...gap(lines, card), now: [] },
  ];
  const result = [...lines];
  for (const { first, until, now } of pieces.sort((a, b) => b.first - a.first || b.until - a.until)) {
    result.splice(first, until - first, ...now);
  }
  if (joined) return result;
  const at = spot > card.first ? spot - (gap(lines, card).until - card.first) : spot;
  return spaced(spaced(result, Math.max(at, 0) + words.length), Math.max(at, 0));
}

/** What goes when a card leaves: its lines and the blank ones after it, or before it at the end of the note. */
export function gap(lines: string[], card: Card): { first: number; until: number } {
  let until = card.last + 1;
  while (until < lines.length && isBlank(lines[until]!)) until++;
  if (until < lines.length) {
    const above = lines[card.first - 1];
    const keepsBlank = until > card.last + 1 && above !== undefined && !isBlank(above) && !(isInList(above) && listLine(lines[until]!));
    return { first: card.first, until: keepsBlank ? until - 1 : until };
  }
  let first = card.first;
  while (first > 0 && isBlank(lines[first - 1]!)) first--;
  return { first, until: card.last + 1 };
}

/** Whether a line is a list item or goes on under one. */
function isInList(line: string): boolean {
  return listLine(line) !== null || /^\s/.test(line);
}

/** Puts a blank line before line `at`, unless both sides are items of a list. */
function spaced(lines: string[], at: number): string[] {
  const [above, below] = [lines[at - 1], lines[at]];
  if (above === undefined || below === undefined || isBlank(above) || isBlank(below)) return lines;
  if (listLine(below) && isInList(above)) return lines;
  return lines.toSpliced(at, 0, "");
}

/** The lines of a note after a card of another one went into one of its cards. `own` are that card's lines. */
export function putInto(lines: string[], own: string[], card: Card, target: Card): string[] {
  return lines.toSpliced(target.first, target.last + 1 - target.first, ...joinInto(lines, own, card, target));
}

function joinInto(lines: string[], own: string[], card: Card, target: Card): string[] {
  const indent = ownIndent(own);
  const words = indent ? own.map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line.trimStart())) : own;
  const into = lines.slice(target.first, target.last + 1);
  const step = stepOf([...into, ...lines, ...own]);
  switch (target.form) {
    case "heading":
      return card.form === "heading" ? addPart(into, words) : addToSection(into, words);
    case "bullet":
      return [...into, ...asItem(words, card, childIndent(into, step), step)];
    case "numbers": {
      const last = into.findLast((line) => listLine(line)?.depth === 0)!;
      const number = nextMarker(listLine(last)!.marker);
      const [first, ...rest] = bare(words, card);
      return [...into, `${number} ${first}`, ...(card.form === "bullet" ? rest : inList(rest, "   ", step))];
    }
    case "paragraph":
      if (card.form === "paragraph") return idLast(into, words);
      return [`- ${into[0]}`, ...into.slice(1).map((line) => indented(line, "  ")), ...asItem(words, card, step, step)];
  }
}

/** Puts a heading with its lines at the end of a section, as a part of it. */
export function addPart(section: string[], words: string[]): string[] {
  const by = headingLevel(section[0]!) + 1 - headingLevel(words[0]!);
  const levels = headingLevels(words);
  return [...section, "", ...words.map((line, index) => (levels[index]! > 0 ? smaller(levels[index]!, by) + line : line))];
}

/** What makes a heading so much smaller when it is put in front. One that would get too small becomes an item, which can't end a section. */
export function smaller(level: number, by: number): string {
  if (by <= 0) return "";
  return level + by > SMALLEST ? "- " : "#".repeat(by);
}

/** What goes in front of each line to put it inside an item. A heading only counts there as an item of its own, and the lines after it go under it. */
export function fronts(lines: string[], indent: string, step: string): string[] {
  let under = "";
  return headingLevels(lines).map((level) => {
    if (level <= 0) return indent + under;
    under = step;
    return `${indent}- `;
  });
}

function inList(lines: string[], indent: string, step: string): string[] {
  const front = fronts(lines, indent, step);
  return lines.map((line, index) => indented(line, front[index]!));
}

/** Puts lines at the end of a heading's own text, before its first smaller heading. */
export function addToSection(section: string[], words: string[]): string[] {
  const below = section.findIndex((line, index) => index > 0 && headingLevel(line) > 0);
  const own = section.slice(0, below < 0 ? section.length : below);
  while (own.length > 1 && isBlank(own.at(-1)!)) own.pop();
  const rest = below < 0 ? [] : ["", ...section.slice(below)];
  const listGoesOn = listLine(words[0]!) && (listLine(own.at(-1)!) || /^\s/.test(own.at(-1)!));
  return [...own, ...(own.length === 1 || listGoesOn ? [] : [""]), ...words, ...rest];
}

/** How a line right inside a card starts. `step` is one level in this note. */
export function childIndent(card: string[], step: string): string {
  const under = itemTitle(card[0]!) && card.slice(1).map(listLine).find(Boolean);
  if (under) return under.indent;
  return card.slice(1).map((line) => listLine(line)?.indent).find(Boolean) ?? ownIndent(card) + (/\d/.test(listLine(card[0]!)?.marker ?? "") ? "   " : step);
}

const ownIndent = (card: string[]) => listLine(card[0]!)?.indent ?? "";

function asItem(words: string[], card: Card, indent: string, step: string): string[] {
  if (card.form !== "paragraph") return inList(words, indent, step);
  return [`${indent}- ${words[0]}`, ...words.slice(1).map((line) => indented(line, `${indent}  `))];
}

/** Two paragraphs as one. A name only counts at the end of a paragraph, so it goes there, and two names stay apart. */
function idLast(into: string[], words: string[]): string[] {
  const [own, theirs] = [placeId(into.at(-1)!), placeId(words.at(-1)!)];
  if (!own) return [...into, ...words];
  if (theirs) return [...into, "", ...words];
  return [...into.slice(0, -1), withoutName(into.at(-1)!), ...words.slice(0, -1), `${words.at(-1)!} ^${own.id}`];
}

function indented(line: string, indent: string): string {
  return isBlank(line) ? line : indent + line;
}

function bare(words: string[], card: Card): string[] {
  const item = card.form === "bullet" ? listLine(words[0]!) : null;
  return [words[0]!.slice(item?.start ?? 0), ...words.slice(1)];
}
