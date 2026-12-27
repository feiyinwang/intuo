import { addToSection, childIndent, stepOf } from "../cards/move-cards.ts";
import { type Card, headingLevel, isBlank } from "../cards/read-cards.ts";
import { listLine, nextMarker } from "../write/list-line.ts";

/** What the note's lines become, and which line the sent words start on. */
export type Composed = { lines: string[]; first: number };

type Row = { level: number; text: string };

/** Lines from the box: a tab in front is one level. Empty ones are dropped. */
function rows(sent: string): Row[] {
  return sent.split("\n").filter((line) => !isBlank(line)).map((line) => {
    const tabs = /^\t*/.exec(line)![0].length;
    return { level: tabs, text: line.trim() };
  });
}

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
  const under = rest.map(({ level, text }) => (flat ? `  ${text}` : asItem(text, step.repeat(level), level ? "-" : marker)));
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
      const added = [`${nextMarker(last.marker)} ${words[0]!.text}`, ...items("   ", words.slice(1).map((row) => ({ ...row, level: Math.max(row.level - 1, 0) })))];
      return put([...own, ...added], added[0]!);
    }
    case "heading": {
      const below = own.findIndex((line, index) => index > 0 && headingLevel(line) > 0);
      const part = own.slice(1, below < 0 ? undefined : below).findLast((line) => !isBlank(line));
      const inList = part !== undefined && (listLine(part) !== null || /^\s/.test(part));
      const added = words.length === 1 && !inList ? [words[0]!.text] : items("");
      return put(addToSection(own, added), added[0]!);
    }
    case "paragraph": {
      if (words.every((row) => row.level === 0)) return put([...own, ...words.map((row) => row.text)], words[0]!.text);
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
