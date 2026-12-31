import { addPart, addToSection, childIndent, stepOf } from "../cards/move-cards.ts";
import { type Card, goesOn, headingLevel, isBlank } from "../cards/read-cards.ts";
import { listLine, nextMarker } from "../write/list-line.ts";

/** What the note's lines become, and which line the sent words start on. */
export type Composed = { lines: string[]; first: number };

type Row = { level: number; text: string };

/** Nothing, or a bullet without words. */
const isEmpty = (line: string) => /^\s*[-*+]?\s*$/.test(line);

/** The level of the first bullets in the box: they go under a plain title, but beside a bullet or a heading. */
export function firstLevel(lines: string[]): 0 | 1 {
  const title = lines.find((line) => !isEmpty(line)) ?? "";
  return listLine(title) || headingLevel(title) ? 0 : 1;
}

/** How deep each line in the box is. A tab in front is one level. */
export function levelsOf(lines: string[]): number[] {
  const first = firstLevel(lines);
  return lines.map((line) => /^\t*/.exec(line)![0].length + (listLine(line) ? first : 0));
}

/** Lines from the box. Empty ones are dropped. */
function rows(sent: string): Row[] {
  const lines = sent.split("\n").filter((line) => !isEmpty(line));
  const levels = levelsOf(lines);
  return lines.map((line, index) => ({ level: levels[index]!, text: line.trim() }));
}

export const hasWords = (sent: string) => !sent.split("\n").every(isEmpty);

/** Puts what was sent at the end of the note, as a card of its own. The file keeps its last line break. */
export function addToNote(note: string[], sent: string): Composed {
  const words = rows(sent);
  const [title, ...rest] = words;
  if (!title) return { lines: note, first: 0 };
  const own = [...note];
  const ending = own.length > 1 && own.at(-1) === "" ? [""] : [];
  while (own.length && isBlank(own.at(-1)!)) own.pop();
  if (own.length && isEmptyItem(own.at(-1)!)) own.pop();
  const step = stepOf(note);
  const last = own.at(-1);
  const lastItem = own.findLast((line) => listLine(line)?.indent === "");
  const endsInList = last !== undefined && (listLine(last) !== null || (/^\s/.test(last) && lastItem !== undefined));
  const marker = endsInList && lastItem && !/\d/.test(listLine(lastItem)!.marker) ? listLine(lastItem)!.marker : "-";
  const add = (lines: string[], close: boolean): Composed => {
    const before = own.length && !close ? [...own, ""] : own;
    return { lines: [...before, ...lines, ...ending], first: before.length };
  };

  if (headingLevel(title.text)) return add([title.text, ...rest.map(({ level, text }) => asItem(text, step.repeat(level)))], false);
  if (title.level > 0 && endsInList) return add(words.map(({ level, text }) => asItem(text, step.repeat(level))), true);
  if (!rest.length && !endsInList && own.some((line) => headingLevel(line))) return add([title.text], false);
  const flat = rest.every((row) => row.level === 0);
  const under = rest.map(({ level, text }) => (flat && !listLine(text) ? `  ${text}` : asItem(text, step.repeat(level), level ? "-" : marker)));
  return add([asItem(title.text, "", marker), ...under], endsInList);
}

/** Puts what was sent at the end of a card. */
export function addToCard(note: string[], card: Card, sent: string): Composed {
  const words = rows(sent);
  const own = note.slice(card.first, card.last + 1);
  const step = stepOf([...own, ...note]);
  const items = (indent: string, from = words) => from.map(({ level, text }) => asItem(text, indent + step.repeat(level)));
  const put = (lines: string[], added: string) => ({
    lines: note.toSpliced(card.first, own.length, ...lines),
    first: card.first + Math.max(lines.lastIndexOf(added), 0),
  });
  if (!words.length) return { lines: note, first: card.first };
  switch (card.form) {
    case "bullet": {
      const added = items(childIndent(own, step));
      return put([...own, ...added], added[0]!);
    }
    case "numbers": {
      const last = listLine(own.findLast((line) => listLine(line)?.indent === "")!)!;
      const added = [`${nextMarker(last.marker)} ${words[0]!.text.slice(listLine(words[0]!.text)?.start ?? 0)}`, ...items("   ", words.slice(1).map((row) => ({ ...row, level: Math.max(row.level - 1, 0) })))];
      return put([...own, ...added], added[0]!);
    }
    case "heading": {
      if (headingLevel(words[0]!.text)) {
        const part = addPart(own, [words[0]!.text, ...items("", words.slice(1))]);
        return { lines: note.toSpliced(card.first, own.length, ...part), first: card.first + own.length + 1 };
      }
      const below = own.findIndex((line, index) => index > 0 && headingLevel(line) > 0);
      const part = own.slice(1, below < 0 ? undefined : below).findLast((line) => !isBlank(line));
      const inList = part !== undefined && (listLine(part) !== null || /^\s/.test(part));
      const added = words.length === 1 && !inList ? [words[0]!.text] : items("");
      return put(addToSection(own, added), added[0]!);
    }
    case "paragraph": {
      if (words.every((row) => row.level === 0 && goesOn(row.text))) return put([...own, ...words.map((row) => row.text)], words[0]!.text);
      const added = items("", words.map((row) => ({ ...row, level: Math.max(row.level, 1) })));
      return put([`- ${own[0]}`, ...own.slice(1).map((line) => `  ${line}`), ...added], added[0]!);
    }
  }
}

function asItem(text: string, indent: string, marker = "-"): string {
  return listLine(text) ? indent + text : `${indent}${marker} ${text}`;
}

function isEmptyItem(line: string): boolean {
  const item = listLine(line);
  return item !== null && item.start >= line.trimEnd().length && !item.task;
}
