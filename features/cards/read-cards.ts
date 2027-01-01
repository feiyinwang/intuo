import { itemTitle, listLine } from "../write/list-line.ts";

export type Form = "bullet" | "numbers" | "heading" | "paragraph";

/** A stretch of lines that belongs together. `first` and `last` are line numbers from 0. */
export type Card = { first: number; last: number; form: Form; level: number };

const HEADING = /^(#{1,6})(?:\s|$)/;
const FENCE = /^\s*(`{3,}|~{3,})/;
const APART = /^(>|\|)/;
const PICTURE = /^!\[/;

export const headingLevel = (line: string) => HEADING.exec(line)?.[1]!.length ?? 0;

/** The size of the heading on each line: 0 on other lines, and -1 in code, where a # is no heading. */
export function headingLevels(lines: string[]): number[] {
  let fence: string | undefined;
  return lines.map((line) => {
    if (fence) {
      if (line.trim().startsWith(fence)) fence = undefined;
      return -1;
    }
    fence = FENCE.exec(line)?.[1];
    return fence ? -1 : headingLevel(line);
  });
}

export const isBlank = (line: string) => !line.trim();
const isIndented = (line: string) => /^[ \t]/.test(line) && !isBlank(line);

function formOf(line: string): Form | "apart" {
  if (headingLevel(line)) return "heading";
  if (FENCE.test(line) || APART.test(line)) return "apart";
  const item = listLine(line);
  if (!item || item.indent) return "paragraph";
  return /\d/.test(item.marker) ? "numbers" : "bullet";
}

/** Whether a line goes on with the paragraph above it. */
export const goesOn = (line: string) => !isBlank(line) && formOf(line) === "paragraph";

/** The cards of a whole note. None when it is only paragraphs. One heading over everything is the page's title. */
export function readCards(lines: string[]): Card[] {
  const start = properties(lines);
  const cards = readPart(lines, start, lines.length);
  if (cards.every((card) => card.form === "paragraph")) return [];
  const firstWords = lines.findIndex((line, index) => index >= start && !isBlank(line));
  if (cards.length !== 1 || cards[0]!.form !== "heading" || cards[0]!.first !== firstWords) return cards;
  const under = readPart(lines, firstWords + 1, lines.length);
  return under.every((card) => card.form === "paragraph") ? [] : under;
}

/** Whether these lines are one card and nothing else, wherever they stand in a note. */
export function isOneCard(lines: string[]): boolean {
  const first = lines.findIndex((line) => !isBlank(line));
  if (first < 0) return true;
  const form = formOf(lines[first]!);
  return form !== "apart" && !isIndented(lines[first]!) && lines.slice(AFTER[form](lines, first, lines.length)).every(isBlank);
}

/** The last line of a card's own words, before what is inside it. */
export function lastOwnLine(lines: string[], card: Card): number {
  if (card.form === "paragraph") return card.last;
  let at = card.first;
  if (card.form === "heading") return at;
  while (at < card.last && !isBlank(lines[at + 1]!) && !listLine(lines[at + 1]!) && !/^\s*(?:`{3}|~{3}|>|\|)/.test(lines[at + 1]!)) at++;
  return at;
}

/** The parts of a card that have something under them, for small cards inside an open one. */
export function innerCards(lines: string[], card: Card): Card[] {
  const { first, last, form } = card;
  if (form === "heading") return gathered(lines, readPart(lines, first + 1, last + 1)).filter((one) => one.last > one.first && one.form !== "paragraph");
  if (form === "paragraph") return [];
  const inner: Card[] = [];
  let depth = -1;
  for (let at = form === "bullet" ? first + 1 : first; at <= last; at++) {
    const item = listLine(lines[at]!);
    if (!item) continue;
    if (depth < 0) depth = item.depth;
    if (item.depth !== depth) continue;
    const end = trimmed(lines, at, afterTitle(lines, at, last + 1) ?? untilOutdent(lines, at, last + 1));
    if (end > at) inner.push({ first: at, last: end, form: "bullet", level: item.depth });
    at = end;
  }
  return inner;
}

/** Where the part under a heading that is written as a list item ends. The items beside it belong to it too. */
export function afterTitle(lines: string[], at: number, end: number): number | null {
  const level = itemTitle(lines[at]!)?.level;
  if (!level) return null;
  const depth = listLine(lines[at]!)!.depth;
  let next = at + 1;
  for (; next < end; next++) {
    const item = listLine(lines[next]!);
    if (item && (item.depth < depth || (item.depth === depth && (itemTitle(lines[next]!)?.level ?? 7) <= level))) break;
    if (!item && headingLevel(lines[next]!)) break;
  }
  return next;
}

/** Puts the items after such a heading into its card. */
function gathered(lines: string[], cards: Card[]): Card[] {
  const kept: Card[] = [];
  let until = 0;
  for (const card of cards) {
    if (card.first < until) continue;
    until = (card.form === "bullet" && afterTitle(lines, card.first, cards.at(-1)!.last + 1)) || 0;
    kept.push(until ? { ...card, last: trimmed(lines, card.first, until) } : card);
  }
  return kept;
}

/** Where each kind of card ends. */
const AFTER = { heading: afterHeading, bullet: afterItem, numbers: afterNumbers, paragraph: afterParagraph };

function readPart(lines: string[], start: number, end: number): Card[] {
  const cards: Card[] = [];
  for (let at = start; at < end; ) {
    const line = lines[at]!;
    if (isBlank(line)) {
      at++;
      continue;
    }
    const form = formOf(line);
    if (form === "apart") {
      at = afterApart(lines, at, end);
      continue;
    }
    const next = AFTER[form](lines, at, end);
    if (form !== "paragraph" || cards.length) cards.push({ first: at, last: trimmed(lines, at, next), form, level: headingLevel(line) });
    at = next;
  }
  return cards;
}

function properties(lines: string[]): number {
  if (!/^---\s*$/.test(lines[0] ?? "")) return 0;
  const end = lines.findIndex((line, index) => index > 0 && /^---\s*$/.test(line));
  return end < 0 ? 0 : end + 1;
}

function afterApart(lines: string[], at: number, end: number): number {
  const fence = FENCE.exec(lines[at]!)?.[1];
  if (!fence) return at + 1;
  const closing = lines.findIndex((line, index) => index > at && line.trim().startsWith(fence));
  return closing < 0 || closing >= end ? end : closing + 1;
}

function afterHeading(lines: string[], at: number, end: number): number {
  const level = headingLevel(lines[at]!);
  for (let next = at + 1; next < end; ) {
    if (FENCE.test(lines[next]!)) next = afterApart(lines, next, end);
    else if (headingLevel(lines[next]!) && headingLevel(lines[next]!) <= level) return next;
    else next++;
  }
  return end;
}

function afterItem(lines: string[], at: number, end: number): number {
  let next = at + 1;
  while (next < end && (isBlank(lines[next]!) || isIndented(lines[next]!) || PICTURE.test(lines[next]!))) next++;
  return next;
}

/** The last line of an item of a list, with what is inside it. */
export function itemEnd(lines: string[], at: number, end: number): number {
  return trimmed(lines, at, (/^\s/.test(lines[at]!) ? untilOutdent : afterItem)(lines, at, end));
}

function afterNumbers(lines: string[], at: number, end: number): number {
  let next = afterItem(lines, at, end);
  while (next < end && formOf(lines[next]!) === "numbers") next = afterItem(lines, next, end);
  return next;
}

function afterParagraph(lines: string[], at: number, end: number): number {
  let next = at + 1;
  while (next < end && goesOn(lines[next]!)) next++;
  return next;
}

function untilOutdent(lines: string[], at: number, end: number): number {
  const width = /^[ \t]*/.exec(lines[at]!)![0].length;
  let next = at + 1;
  while (next < end && (isBlank(lines[next]!) || /^[ \t]*/.exec(lines[next]!)![0].length > width)) next++;
  return next;
}

/** The last line with words before `end`. */
function trimmed(lines: string[], first: number, end: number): number {
  let last = end - 1;
  while (last > first && isBlank(lines[last]!)) last--;
  return last;
}
