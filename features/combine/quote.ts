import { childIndent, putInto, stepOf } from "../cards/move-cards.ts";
import { type Card, headingLevel, isBlank } from "../cards/read-cards.ts";
import { picturesIn } from "../pictures/picture.ts";
import { linkLine } from "../write/link-line.ts";
import { itemTitle, listLine, nextMarker } from "../write/list-line.ts";
import { plainWords } from "../write/plain-words.ts";
import { placeId, sourceMark, withoutId, withoutName } from "../write/place-id.ts";
import { nameCard } from "./link-cards.ts";

/** A line on its way into another card. What isn't prose, like code, a table or a picture, can't hold a mark at its end. `lead` is what stood before the words there: the indent, and a bullet or the # of a heading. */
export type Line = { lead: string; text: string; prose: boolean; task?: string };

const FENCE = /^\s*(`{3,}|~{3,})/;

/** The words of a card as running text: no bullets, no names, nothing about where that card came from itself. Code and tables stay as they are. */
export function running(lines: string[], card: Card): Line[] {
  const found: Line[] = [];
  let fence: { mark: string; indent: number } | undefined;
  for (const line of lines.slice(card.first, card.last + 1)) {
    const mark = FENCE.exec(line)?.[1];
    if (fence || mark) {
      const indent = fence?.indent ?? line.search(/\S/);
      const start = Math.min(indent, line.search(/\S|$/));
      found.push({ lead: line.slice(0, start), text: line.slice(start), prose: false });
      if (!fence) fence = { mark: mark!, indent };
      else if (mark?.startsWith(fence.mark)) fence = undefined;
      continue;
    }
    if (isBlank(line)) {
      if (found.length && found.at(-1)!.text) found.push({ lead: "", text: "", prose: false });
      continue;
    }
    if (linkLine(line)) continue;
    const words = withoutId(line);
    const start = itemTitle(words)?.start ?? listLine(words)?.start ?? (headingLevel(words) ? words.search(/[^#\s]|$/) : 0);
    const text = words.slice(start).trim();
    const task = listLine(words)?.task;
    const lead = words.slice(0, words.length - words.slice(start).trimStart().length);
    if (text) found.push({ lead: task ? lead.replace(/\[.\] $/, "") : lead, text, ...(task && { task }), prose: !/^[|>]/.test(text) && !(picturesIn(text).length && !plainWords(text)) });
  }
  while (found.length && !found.at(-1)!.text) found.pop();
  return found;
}

/** Puts a mark on the last line that can hold one, else on a line of its own. */
export function marked(words: Line[], mark: string): Line[] {
  const at = words.findLastIndex(({ prose }) => prose);
  return at < 0 ? [...words, { lead: /^\s*/.exec(words.at(-1)?.lead ?? "")![0], text: mark, prose: true }] : words.with(at, { ...words[at]!, text: `${words[at]!.text} ${mark}`, prose: true });
}

/** Adds text at the end of a card, the way the card goes on there: in the same paragraph, or as one more line of its list. Words with headings are parts already, and stay as they are. Also tells the last line that was added. */
export function addBehind(lines: string[], card: Card, words: Line[]): { lines: string[]; at: number } {
  const put = (added: string[], before: string[] = []) => ({ lines: lines.toSpliced(card.last + 1, 0, ...before, ...added), at: card.last + before.length + added.length });
  if (words.some(({ lead }) => lead.includes("#"))) {
    const parts = words.map(({ lead, task, text }) => `${lead}${task ? `[${task}] ` : ""}${text}`);
    const level = headingLevel(parts[0]!);
    if (card.form === "heading" && !level) return put(parts, [""]);
    const next = putInto(lines, parts, { first: 0, last: parts.length - 1, form: level ? "heading" : "bullet", level }, card);
    return { lines: next, at: card.last + next.length - lines.length };
  }
  if (card.form === "heading") return put(words.map(({ text }) => text), [""]);
  const own = lines.slice(card.first, card.last + 1);
  const last = card.form === "numbers" ? listLine(own.findLast((line) => listLine(line)?.indent === "")!) : null;
  if (last || (card.form === "bullet" && own.slice(1).some((line) => listLine(line)))) {
    const indent = last ? "" : childIndent(own, stepOf(lines));
    let marker = last?.marker ?? "-";
    let code = false;
    return put(words.filter(({ text }) => text).map(({ text, prose, task }, index) => {
      const goesOn = index > 0 && (code || (!prose && !picturesIn(text).length));
      if (FENCE.test(text)) code = !code;
      if (goesOn) return `${indent}${" ".repeat(marker.length + 1)}${text}`;
      if (last) marker = nextMarker(marker);
      return `${indent}${marker} ${task ? `[${task}] ` : ""}${text}`;
    }));
  }
  const item = card.form === "paragraph" ? null : listLine(own[0]!);
  const indent = item ? item.indent + " ".repeat(item.marker.length + 1) : "";
  // A blank line ends a paragraph, and with it the card.
  const added = words.filter(({ text }) => item || text).map(({ text }) => (text ? indent + text : ""));
  // The name of a paragraph only counts at its very end.
  const id = card.form === "paragraph" ? placeId(lines[card.last]!)?.id : undefined;
  if (!id) return put(added);
  return { lines: lines.toSpliced(card.last, 1, withoutName(lines[card.last]!), ...added.slice(0, -1), `${added.at(-1)!} ^${id}`), at: card.last + added.length };
}

/** The same on one page: the lines once the card has a name, and once its words are in the other one, and the last line of those. The card stays there too, and lies behind the one that has its words now. Null when it has none. */
export function quoteInto(lines: string[], card: Card, target: Card): { named: string[]; quoted: string[]; at: number } | null {
  const words = running(lines, card);
  if (!words.length) return null;
  const end = nameCard(lines, card, card.form === "heading" && target.form === "heading");
  const { lines: quoted, at } = addBehind(end.lines, target, marked(words, sourceMark(`#${end.part}`)));
  return { named: end.lines, quoted, at };
}
