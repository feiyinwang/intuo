import { depthOf, itemTitle, listLine, nextMarker } from "../write/list-line.ts";
import { withoutName } from "../write/place-id.ts";
import { itemsBeside, type Order, orderAfter, type Stretch } from "./move-to-do.ts";
import { childIndent, stepOf } from "./move-cards.ts";
import { afterTitle, headingLevel, isBlank, itemEnd, readCards } from "./read-cards.ts";

/** What a line can be changed to. */
export const KINDS = ["text", "h1", "h2", "h3", "bullet", "numbers", "toDo", "quote"] as const;
export type Kind = (typeof KINDS)[number];
/** `fixed` is code, a table or a picture, and a small heading has its own number. */
export type Shown = Kind | "h4" | "h5" | "h6" | "fixed";

/** A line with what is inside it. */
export type Block = Stretch & { kind: Shown };

/** The lines that can be seen and changed: the whole note, or the open card. `title` is the first line of one that has other lines inside it. */
export type Part = { lines: string[]; raw: Stretch[]; within: Stretch; title: number | null; open: boolean };

const QUOTE = /^\s*> ?/;
const PICTURE = /^\s*!\[\[?[^\]]*\]\]?(?:\([^)]*\))?\s*$/;
const isTable = (line: string | undefined) => line !== undefined && /^\s*\|/.test(line);
export const indentOf = (line: string) => /^[ \t]*/.exec(line)![0];
const isInList = (line: string | undefined) => line !== undefined && !isBlank(line) && (listLine(line) !== null || indentOf(line) !== "");
const isNumber = (line: string) => /\d/.test(listLine(line)?.marker ?? "");

export function kindOf(line: string): Shown {
  const level = itemTitle(line)?.level ?? headingLevel(line);
  if (level) return `h${level}` as Shown;
  if (PICTURE.test(line) || isTable(line)) return "fixed";
  const item = listLine(line);
  if (item) return item.task ? "toDo" : isNumber(line) ? "numbers" : "bullet";
  return QUOTE.test(line) ? "quote" : "text";
}

const rawAt = (raw: Stretch[], line: number) => raw.find(({ first, last }) => first <= line && line <= last);

/** What stands at a line. Null for an empty one. */
export function blockAt({ lines, raw, within }: Part, at: number): Block | null {
  const own = rawAt(raw, at);
  if (own) return { ...own, kind: "fixed" };
  const line = lines[at]!;
  if (isBlank(line)) return null;
  const kind = kindOf(line);
  const end = within.last + 1;
  if (isTable(line)) {
    let [first, last] = [at, at];
    while (first > within.first && isTable(lines[first - 1])) first--;
    while (last < within.last && isTable(lines[last + 1])) last++;
    return { first, last, kind };
  }
  let last = at;
  const level = headingLevel(line);
  if (level) {
    while (last + 1 < end && !(headingLevel(lines[last + 1]!) && headingLevel(lines[last + 1]!) <= level && !rawAt(raw, last + 1))) last++;
  } else if (isInList(line)) last = (afterTitle(lines, at, end) ?? itemEnd(lines, at, end) + 1) - 1;
  last = Math.max(last, rawAt(raw, last)?.last ?? 0);
  while (last > at && isBlank(lines[last]!)) last--;
  return { first: at, last, kind };
}

/** A heading holds what follows it, so it only goes where another one of its size starts or ends. */
const sizeOf = (line: string) => headingLevel(line) || (itemTitle(line)?.level ?? 0) * 10;

/** The blocks that stand beside one: right inside the same one, and next to each other. */
function beside(part: Part, block: Block): Block[] {
  const { lines, within, title } = part;
  const all: Block[] = [];
  let last = -1;
  const holders = [within.last];
  const levels: Block[][] = [[]];
  for (let at = title === null ? within.first : title + 1; at <= within.last; at++) {
    const one = last < at ? blockAt(part, at) : null;
    if (!one) continue;
    while (at > holders.at(-1)!) holders.pop(), levels.pop();
    levels.at(-1)!.push(one);
    if (one.first === block.first) all.push(...levels.at(-1)!);
    else if (all.length && levels.at(-1)!.includes(all[0]!)) all.push(one);
    if (one.kind === "fixed") last = one.last;
    else if (one.last > at) holders.push(one.last), levels.push([]);
  }
  const mine = all.findIndex(({ first }) => first === block.first);
  const alike = ({ first }: Block) => sizeOf(lines[first]!) === sizeOf(lines[block.first]!);
  let [from, to] = [mine, mine];
  while (from > 0 && alike(all[from - 1]!)) from--;
  while (to < all.length - 1 && alike(all[to + 1]!)) to++;
  return all.slice(from, to + 1);
}

/** The note after a block went one place up or down. Null when there is no place. */
export function stepped(part: Part, block: Block, where: "up" | "down"): Order | null {
  const { lines, within } = part;
  if (block.first === part.title) return null;
  if (listLine(lines[block.first]!) && !sizeOf(lines[block.first]!)) {
    const order = orderAfter(lines, { first: block.first, last: block.first }, within, where);
    if (order.some(({ line }, index) => line !== index)) return order;
  }
  const all = beside(part, block);
  const next = all[all.findIndex(({ first }) => first === block.first) + (where === "up" ? -1 : 1)];
  return next ? moved(part, block, where === "up" ? next.first : next.last + 1, indentOf(lines[block.first]!)) : null;
}

/** Where a block can land when it is let go before line `gap`, and how far in, from the edge inwards. Null when that is no place. */
export function placeAt(part: Part, block: Block, gap: number): { gap: number; indents: string[] } | null {
  const { lines, raw, within, title } = part;
  const own = indentOf(lines[block.first]!);
  if (block.first === title) return null;
  if (sizeOf(lines[block.first]!)) {
    const near = beside(part, block).find(({ first, last }) => first <= gap && gap <= last + 1);
    if (!near || near.first === block.first) return null;
    return { gap: gap - near.first <= near.last + 1 - gap ? near.first : near.last + 1, indents: [own] };
  }
  let at = Math.max(title === null ? within.first : title + 1, Math.min(gap, within.last + 1));
  const cut = rawAt(raw, at) ?? (isTable(lines[at - 1]) && isTable(lines[at]) ? blockAt(part, at) : undefined);
  if (cut && cut.first < at) at = cut.last + 1;
  const upToWords = () => {
    while (at > within.first && isBlank(lines[at - 1]!)) at--;
  };
  upToWords();
  if (at > block.first && at <= block.last + 1) at = block.first;
  upToWords();
  const above = at > within.first ? lines[at - 1] : undefined;
  let under = at;
  while (under <= within.last && (isBlank(lines[under]!) || (under >= block.first && under <= block.last))) under++;
  const below = under <= within.last ? lines[under]! : "";
  const item = listLine(lines[block.first]!) !== null;
  const least = isInList(below) ? indentOf(below).length : 0;
  const deep = [""];
  if (isInList(above)) {
    for (let line = at - 1, width = Number.POSITIVE_INFINITY; line >= within.first && width > 0; line--) {
      const text = lines[line]!;
      if (isBlank(text) || rawAt(raw, line)) continue;
      if (!isInList(text)) break;
      const indent = indentOf(text);
      if (indent.length < width && listLine(text)) deep.push(indent), (width = indent.length);
    }
    const parent = lines.slice(within.first, at).findLast((text) => listLine(text));
    if (parent && listLine(above!)) deep.push(least > indentOf(parent).length ? indentOf(below) : childIndent([parent], stepOf(lines)));
  }
  // At the edge of an open card a line would become a card of its own.
  const atEdge = part.open && title !== null ? isInList(lines[title]!) : part.open && isNumber(lines[within.first]!) && !item;
  const indents = [...new Set(deep)].filter((indent) => indent.length >= least && !(atEdge && !indent)).sort((a, b) => a.length - b.length);
  return indents.length ? { gap: at, indents } : null;
}

/** The note after a block went before line `gap`, as far in as `indent`. */
export function moved(part: Part, block: Block, gap: number, indent: string): Order {
  const { lines, within } = part;
  const own = indentOf(lines[block.first]!);
  const order: Order = lines.map((text, line) => ({ line, text }));
  const carried = order.slice(block.first, block.last + 1).map(({ line, text }) => ({ line, text: isBlank(text) ? text : indent + (text.startsWith(own) ? text.slice(own.length) : text.trimStart()) }));
  let [from, to] = [block.first, block.last + 1];
  while (from > within.first && isBlank(lines[from - 1]!)) from--;
  while (to <= within.last && isBlank(lines[to]!)) to++;
  const stays = gap >= from && gap <= to;
  if (stays && indent === own) return order;
  const mark = listLine(carried[0]!.text);
  if (mark) {
    // It counts along in the list where it lands, and has the same sign.
    const near = ([[gap - 1, -1], [gap, 1]] as const).map(([line, by]) => neighbour(part, line, by, indent, block)).find((line) => line !== null);
    if (near !== undefined) carried[0]!.text = carried[0]!.text.replace(mark.marker, listLine(lines[near!]!)!.marker);
  }
  if (stays) {
    order.splice(block.first, carried.length, ...carried);
    return recounted(order, lines, within, [block.first, gap - 1, block.last + 1]);
  }
  const rest = without(order, block, within);
  const at = rest.findIndex(({ line }) => line !== null && line >= gap);
  // Items stand close, unless these don't. Other parts keep their distance.
  const [above, below] = [from < block.first, to > block.last + 1];
  put(rest, at < 0 ? rest.length : at, carried, within, mark ? above && below : above || below);
  return recounted(rest, lines, within, [block.first, gap - 1, gap]);
}

/** The closest item that is as deep, before one that is less deep. */
function neighbour({ lines, within }: Part, from: number, by: 1 | -1, indent: string, skip: Stretch): number | null {
  for (let line = from; line >= within.first && line <= within.last; line += by) {
    if (isBlank(lines[line]!) || (line >= skip.first && line <= skip.last)) continue;
    const item = listLine(lines[line]!);
    if (item?.indent === indent && !itemTitle(lines[line]!)) return line;
    if (indentOf(lines[line]!).length <= indent.length) return null;
  }
  return null;
}

/** Takes a block out, and one of the two empty lines that would meet. */
function without(order: Order, { first, last }: Stretch, within: Stretch): Order {
  const empty = (line: number) => line < within.first || line > within.last || isBlank(order[line]!.text);
  if (!empty(first - 1) || !empty(last + 1)) return order.toSpliced(first, last + 1 - first);
  if (last >= within.last && first > within.first) return order.toSpliced(first - 1, last + 2 - first);
  let end = Math.min(last + 1, within.last);
  // Nothing stands above the first one.
  while (first <= within.first && end < within.last && empty(end + 1)) end++;
  return order.toSpliced(first, end + 1 - first);
}

/** Puts lines in, with an empty one where two parts would read as one, or on both sides. */
function put(order: Order, at: number, lines: Order, { first, last }: Stretch, apart: boolean): void {
  const space = [{ line: null, text: "" }];
  // What is next to an open card is not its business.
  const inside = (one: Order[number] | undefined) => (one && (one.line === null || (one.line >= first && one.line <= last)) ? one.text : undefined);
  const between = (above: string | undefined, below: string | undefined) => (above && below && !isBlank(above) && !isBlank(below) && (apart || meets(above, below)) ? space : []);
  order.splice(at, 0, ...between(inside(order[at - 1]), lines[0]!.text), ...lines, ...between(lines.at(-1)!.text, inside(order[at])));
}

function meets(above: string, below: string): boolean {
  if (kindOf(below) === "text" && !indentOf(below)) return isInList(above) || kindOf(above) === "quote" || isTable(above);
  return isTable(below) && (isTable(above) || kindOf(above) === "text");
}

/** Numbers of the lists at these old lines count on from where they started. One that has the same number everywhere keeps it. */
export function recounted(order: Order, lines: string[], within: Stretch, touched: number[]): Order {
  const now = order.map(({ text }) => text);
  const longer = { first: within.first, last: within.last + now.length - lines.length };
  for (const old of touched) {
    if (old < within.first || old > within.last || !isNumber(lines[old]!)) continue;
    const before = itemsBeside(lines, old, within);
    const start = Number.parseInt(listLine(lines[before[0]!.first]!)!.marker, 10);
    if (before.length > 1 && before.every(({ first }) => Number.parseInt(listLine(lines[first]!)!.marker, 10) === start)) continue;
    const numbers = new Set(before.map(({ first }) => first));
    const at = order.findIndex(({ line }, index) => line !== null && numbers.has(line) && isNumber(now[index]!) && listLine(now[index]!)!.indent === listLine(lines[before[0]!.first]!)!.indent);
    if (at < 0) continue;
    let marker = `${start}${listLine(now[at]!)!.marker.at(-1)}`;
    for (const { first } of itemsBeside(now, at, longer)) {
      now[first] = now[first]!.replace(listLine(now[first]!)!.marker, marker);
      marker = nextMarker(marker);
    }
  }
  return order.map(({ line }, index) => ({ line, text: now[index]! }));
}

/** The note with the block twice. The copy has no name, since a link to it must lead to one place. */
export function doubled({ lines, within }: Part, block: Block): Order {
  const order: Order = lines.map((text, line) => ({ line, text }));
  put(order, block.last + 1, lines.slice(block.first, block.last + 1).map((text) => ({ line: null, text: block.kind === "fixed" ? text : withoutName(text) })), within, !isInList(lines[block.first]) && isBlank(lines[block.first - 1] ?? "") && isBlank(lines[block.last + 1] ?? ""));
  return recounted(order, lines, within, [block.first]);
}

export function removed({ lines, within }: Part, block: Block): Order {
  const order = without(lines.map((text, line) => ({ line, text })), block, within);
  return order.length ? recounted(order, lines, within, [block.first]) : [{ line: null, text: "" }];
}

/** The line changed to another kind. What is inside stays inside. Null when it can't be that. */
export function changed({ lines, within, open }: Part, block: Block, kind: Kind): string | null {
  const line = lines[block.first]!;
  const item = listLine(line);
  const indent = indentOf(line);
  const nested = indent !== "" || (item !== null && (block.last > block.first || (open && isInList(lines[within.first]))));
  const words = line.slice(itemTitle(line)?.start ?? item?.start ?? (/^(#{1,6})(?: +|$)/.exec(line) ?? QUOTE.exec(line))?.[0].length ?? indent.length);
  const mark = item?.marker ?? "-";
  switch (kind) {
    case "text":
      // In a numbered card it goes as far in as the words of the numbers. One with lines inside has to hold them.
      if (indent || !nested) return indent + words;
      return block.last > block.first ? null : " ".repeat(mark.length + 1) + words;
    case "quote":
      return nested ? null : `> ${words}`;
    case "bullet":
      return `${indent}${isNumber(line) ? "-" : mark} ${words}`;
    case "toDo":
      return `${indent}${mark} [ ] ${words}`;
    case "numbers": {
      const above = item && isNumber(line) ? null : itemAbove(lines, block.first, indent, within.first);
      return `${indent}${above && /\d/.test(above) ? nextMarker(above) : isNumber(line) ? mark : "1."} ${words}`;
    }
    default: {
      const signs = "#".repeat(Number(kind[1]));
      return nested ? `${indent}${mark} ${signs} ${words}` : `${signs} ${words}`;
    }
  }
}

/** The sign of the item right above that is as deep. */
function itemAbove(lines: string[], at: number, indent: string, from: number): string | null {
  for (let line = at - 1; line >= from && !isBlank(lines[line]!); line--) {
    const item = listLine(lines[line]!);
    if (item?.indent === indent) return item.marker;
    if (indentOf(lines[line]!).length <= indent.length) return null;
  }
  return null;
}

/** A new line below a block: after which line it comes, and how it starts. Below a title it is the first one inside. */
export function lineBelow({ lines, within, title }: Part, block: Block): { after: number; text: string } {
  const line = lines[block.first]!;
  const item = listLine(line);
  const inside = lines.slice(block.first, block.last + 1);
  if (headingLevel(line)) return { after: block.first, text: "" };
  if (block.first === title || itemTitle(line)) return { after: block.first, text: `${itemTitle(line) && block.first !== title ? childIndent(inside, stepOf(lines)) : childIndent(lines.slice(within.first, within.last + 1), stepOf(lines))}- ` };
  if (item) return { after: block.last, text: `${item.indent}${nextMarker(item.marker)} ${item.task && "[ ] "}` };
  return { after: block.last, text: indentOf(line) ? `${indentOf(line)}- ` : block.kind === "quote" ? "> " : isTable(line) ? "\n" : "" };
}

/** The words as they would stand on their own. */
export function copied({ lines }: Part, block: Block): string[] {
  const own = indentOf(lines[block.first]!);
  return lines.slice(block.first, block.last + 1).map((line) => (line.startsWith(own) ? line.slice(own.length) : line));
}

/** Whether the open card is still one card, and the others are as they were. What lies beyond it is out of sight. */
export function staysWhole(before: string[], after: string[], open: Stretch): boolean {
  const [old, now] = [readCards(before), readCards(after)];
  const longer = after.length - before.length;
  if (old.length !== now.length) return false;
  return now.every((card, index) => {
    const was = old[index]!;
    if (was.first < open.first) return card.first === was.first && card.last === was.last;
    if (was.first > open.first) return card.first === was.first + longer && card.last === was.last + longer;
    return card.first === was.first && after.slice(card.last + 1, was.last + longer + 1).every(isBlank);
  });
}

/** How far in a line is drawn, in steps. */
export const stepsIn = (indent: string) => depthOf(indent);
