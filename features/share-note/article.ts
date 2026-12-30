import { type Card, headingLevel, innerCards, readCards } from "../cards/read-cards.ts";
import { findPart } from "../links/find-part.ts";
import { picturesIn } from "../pictures/picture.ts";
import { inline, type Span } from "../write/inline.ts";
import { linkLine } from "../write/link-line.ts";
import { itemTitle, listLine } from "../write/list-line.ts";
import { placeId, sourcesOf, withoutId } from "../write/place-id.ts";
import { plainWords } from "../write/plain-words.ts";
import { titleAndRest } from "../write/title-and-rest.ts";
import type { Block, Run } from "./reader-page.ts";

/** A note as an article. Its `cards` are still what the links to them say, and its pictures what the note calls them. `inside` are the cards that lie in its own ones, by what `cards` says for them. */
export type Draft = { title: string; blocks: Block[]; inside: Map<string, Behind> };

/** What lies behind a link to a card. */
export type Behind = { title: string; size: string; whole: boolean; body: Block[] };

const FENCE = /^\s*(`{3,}|~{3,})/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const LOOKS: Partial<Record<Span["kind"], string>> = { strong: "b", emphasis: "i", struck: "s", code: "c" };
const LONGEST_TITLE = 160;

/** Readers get no properties and no comments. The lines keep their places. */
export function shownLines(lines: string[]): string[] {
  const end = /^---\s*$/.test(lines[0] ?? "") ? lines.findIndex((line, at) => at > 0 && /^---\s*$/.test(line)) : -1;
  const shown: string[] = [];
  let fence = "";
  let until = "";
  for (const [at, whole] of lines.entries()) {
    if (at <= end) {
      shown.push("");
      continue;
    }
    const mark = until ? undefined : FENCE.exec(whole)?.[1];
    if (mark && (!fence || whole.trim().startsWith(fence))) fence = fence ? "" : mark;
    if (fence || mark) {
      shown.push(whole);
      continue;
    }
    let rest = whole;
    let line = "";
    while (rest) {
      if (until) {
        const close = rest.indexOf(until);
        if (close < 0) break;
        rest = rest.slice(close + until.length);
        until = "";
        continue;
      }
      const open = /%%|<!--/.exec(rest);
      if (!open || insideCode(rest, open.index)) {
        line += rest;
        break;
      }
      line += rest.slice(0, open.index);
      rest = rest.slice(open.index + open[0].length);
      until = open[0] === "%%" ? "%%" : "-->";
    }
    shown.push(line);
  }
  return shown;
}

const insideCode = (line: string, at: number) => inline(line).some(({ kind, from, to }) => kind === "code" && from < at && at < to);

/** The words of a line with how they look. A link to a note only leaves its words. */
export function runsOf(text: string): Run[] {
  const looks = new Array<string>(text.length).fill("");
  const links = new Array<string>(text.length).fill("");
  const gone = new Array<boolean>(text.length).fill(false);
  const hide = (from: number, to: number) => gone.fill(true, from, to);
  const spans = inline(text);
  for (const { kind, from, to, marks, target } of spans) {
    if (kind === "image" || kind === "embed") {
      hide(from, to);
      continue;
    }
    for (const [start, end] of marks) hide(start, end);
    const look = LOOKS[kind];
    if (look) for (let at = from; at < to; at++) looks[at] += look;
    if (kind === "link" || kind === "url") links.fill(target, from, to);
    if (kind === "wiki") {
      const [start, end] = [marks[0]![1], marks[1]![0]];
      // Without words of its own a link says where in the note it goes, which nobody wants to read.
      const place = text.slice(start, end).search(/#\^/);
      if (place >= 0) hide(start + place, end);
    }
  }
  for (let at = 0; at < text.length - 1; at++) {
    if (text[at] !== "\\" || looks[at]!.includes("c") || !/[!-/:-@[-`{-~]/.test(text[at + 1]!)) continue;
    gone[at] = true;
    at++;
  }
  const runs: Run[] = [];
  let [last, lastLook, lastLink] = ["", "", ""];
  const end = () => last && runs.push(lastLink ? [last, lastLook, lastLink] : lastLook ? [last, lastLook] : [last]);
  for (let at = 0; at < text.length; at++) {
    if (gone[at]) continue;
    if (looks[at] !== lastLook || links[at] !== lastLink) {
      end();
      [last, lastLook, lastLink] = ["", looks[at]!, links[at]!];
    }
    last += text[at];
  }
  end();
  return trimmed(runs);
}

function trimmed(runs: Run[]): Run[] {
  const all = runs.map((run) => [...run] as Run);
  if (all[0]) all[0][0] = all[0][0].trimStart();
  const last = all.at(-1);
  if (last) last[0] = last[0].trimEnd();
  return all.filter(([text]) => text);
}

const wide = (line: string) => /^[ \t]*/.exec(line)![0].length;

/** Lines as blocks. What stands furthest to the left reads as a paragraph, and what is inside it as a list. */
export function blocksOf(lines: string[], base = 0): Block[] {
  const blocks: Block[] = [];
  /** The items that the next line can be inside of. */
  const above: { depth: number; block: number }[] = [];
  let goesOn = false;
  const cards = (block: Block | undefined, targets: string[]) => {
    if (block && "runs" in block && block.kind !== "heading" && targets.length) block.cards = [...new Set([...(block.cards ?? []), ...targets])];
  };
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at]!;
    const fence = FENCE.exec(line)?.[1];
    if (fence) {
      const inside: string[] = [];
      while (++at < lines.length && !lines[at]!.trim().startsWith(fence)) inside.push(lines[at]!);
      const least = Math.min(...inside.filter((one) => one.trim()).map(wide));
      blocks.push({ kind: "code", text: inside.map((one) => one.slice(least)).join("\n") });
      goesOn = false;
      continue;
    }
    if (!line.trim()) {
      goesOn = false;
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const rows = [line.trim()];
      while (/^\s*\|.*\|\s*$/.test(lines[at + 1] ?? "")) rows.push(lines[++at]!.trim());
      blocks.push({ kind: "code", text: rows.join("\n") });
      goesOn = false;
      continue;
    }
    if (RULE.test(line)) {
      blocks.push({ kind: "line" });
      goesOn = false;
      continue;
    }
    const item = listLine(line);
    const depth = item ? Math.max(0, item.depth - base) : 0;
    const link = linkLine(line);
    if (link) {
      const targets = link === "From" ? inline(line).filter(({ kind }) => kind === "wiki").map(({ target }) => target) : [];
      const holder = item ? above.findLast((one) => one.depth < depth) ?? above.at(-1) : above.at(-1);
      cards(holder ? blocks[holder.block] : blocks.findLast((one) => "runs" in one && one.kind !== "heading"), targets);
      continue;
    }
    const own = withoutId(line);
    const pictures = picturesIn(own).map(({ source }): Block => ({ kind: "picture", picture: source }));
    const level = headingLevel(own) || itemTitle(own)?.level || 0;
    const start = itemTitle(own)?.start ?? item?.start ?? /^\s*(?:#{1,6}\s+|>\s?)?/.exec(own)![0].length;
    const runs = runsOf(own.slice(start));
    const last = blocks.at(-1);
    if (!item && !level && goesOn && /^[ \t]/.test(line) && last && "runs" in last && last.kind !== "heading") {
      if (runs.length) last.runs.push([" "], ...runs);
      cards(last, sourcesOf(line));
      blocks.push(...pictures);
      continue;
    }
    if (item) while (above.length && above.at(-1)!.depth >= depth) above.pop();
    else above.length = 0;
    if (runs.length) {
      const sign = item?.task ? (item.task === "x" ? "☑" : "☐") : /^\d/.test(item?.marker ?? "") ? item!.marker : "";
      const block: Block = level ? { kind: "heading", level, runs }
        : /^\s*>/.test(own) ? { kind: "quote", runs }
        : item && (depth > 0 || sign) ? { kind: "item", depth, sign, runs }
        : { kind: "text", runs };
      cards(block, sourcesOf(line));
      above.push({ depth, block: blocks.push(block) - 1 });
    }
    blocks.push(...pictures);
    goesOn = true;
  }
  return blocks;
}

/** A single heading of the highest level at the top is the title. Else the note's name is. */
export function draftOf(name: string, lines: string[]): Draft {
  const shown = shownLines(lines);
  const first = shown.findIndex((line) => line.trim());
  if (first >= 0 && headingLevel(shown[first]!) === 1 && plainWords(shown[first]!) && !shown.some((line, at) => at > first && headingLevel(line) === 1)) {
    return { title: plainWords(shown[first]!), ...articleIn(shown, first) };
  }
  return { title: name, ...articleIn(shown) };
}

/** The small cards inside a card, as the open card in the app has them. Headings and numbers are the order of a text, so they stay in it. */
export function smallCards(lines: string[], card: Card): Card[] {
  if (card.form === "numbers") return [];
  return innerCards(lines, card).flatMap((one) => (one.form === "heading" ? smallCards(lines, one) : one.form === "bullet" ? [one] : []));
}

/** The cards of a note's text. Its headings only divide it, so what is under them counts as its own. */
const ownCards = (lines: string[], cards: Card[]): Card[] => cards.flatMap((one) => (one.form === "heading" ? ownCards(lines, innerCards(lines, one)) : [one]));

/** Takes the small cards out of the text and puts them behind it, where a line now says so. */
function articleIn(shown: string[], title = -1): Omit<Draft, "title"> {
  const inside: Draft["inside"] = new Map();
  const text = shown.map((line, at) => (at === title ? "" : line));
  for (const { first, last } of ownCards(shown, readCards(shown)).flatMap((card) => smallCards(shown, card))) {
    const id = placeId(shown[first]!)?.id;
    const target = id ? `#^${id}` : `#>${inside.size}`;
    const its = blocksOf(shown.slice(first, last + 1)).flatMap((one) => ("cards" in one && one.cards) || []);
    inside.set(target, cardOf(shown, first, last));
    text.fill("", first, last + 1);
    text[first] = `${/^\s*/.exec(shown[first]!)![0]}- From ${[target, ...its].map((one) => `[[${one}]]`).join(" and ")}`;
  }
  return { blocks: blocksOf(text), inside };
}

/** The card that a part of a link names, or null when it is gone. */
export function cardAt(whole: string[], part: string): Behind | null {
  const at = part ? findPart(whole, part) : null;
  if (at === null) return null;
  const lines = shownLines(whole);
  let first = at;
  // A name stands at the end of a card's own words, which can be some lines below its start.
  while (first > 0 && !listLine(lines[first]!) && !headingLevel(lines[first]!) && lines[first - 1]!.trim() && !headingLevel(lines[first - 1]!)) first--;
  return cardOf(lines, first, lastOf(lines, first));
}

/** What readers get of a card between two lines, or of those of its lines that were `chosen`. The cards in `inner` stay cards inside it. The lines are as `shownLines` leaves them. */
export function cardOf(lines: string[], first: number, last: number, chosen: ReadonlySet<number> | null = null, inner: Card[] = []): Behind {
  const { title, rest } = titleAndRest(lines[first]!);
  const own = !chosen || chosen.has(first);
  const under = lines.slice(first + 1, last + 1).map((line, at) => (!chosen || chosen.has(first + 1 + at) || FENCE.test(line) ? line : ""));
  const depths = under.filter((line) => listLine(line)).map((line) => listLine(line)!.depth);
  const parts: { from: number; to: number; small: boolean }[] = [];
  let from = 0;
  for (const card of inner) {
    // Without its first line it has no name, so what is left of it are only lines.
    if (card.first <= first || (chosen && !chosen.has(card.first))) continue;
    const to = card.last - first;
    parts.push({ from, to: card.first - first - 1, small: false }, { from: card.first - first - 1, to, small: true });
    from = to;
  }
  parts.push({ from, to: under.length, small: false });
  const long = title.length > LONGEST_TITLE;
  const body: Block[] = [
    ...(long ? [{ kind: "text" as const, runs: [[title]] as Run[] }] : []),
    ...(own ? rest : []).map((words): Block => ({ kind: "text", runs: [[words]] })),
    ...(own ? picturesIn(lines[first]!) : []).map(({ source }): Block => ({ kind: "picture", picture: source })),
    ...parts.flatMap(({ from, to, small }) => blocksOf(under.slice(from, to), Math.min(...depths, 99)).map((one) => (small ? { ...one, small: from } : one))).filter((one) => one.kind !== "code" || one.text.trim()),
  ];
  for (const block of body) if ("cards" in block) delete block.cards;
  return { title: long ? `${cut(title)}…` : title, size: sizeOf(body), whole: !body.length, body };
}

function lastOf(lines: string[], first: number): number {
  const level = headingLevel(lines[first]!);
  let last = first;
  for (let at = first + 1; at < lines.length; at++) {
    const line = lines[at]!;
    if (level) {
      if (headingLevel(line) && headingLevel(line) <= level) break;
    } else if (listLine(lines[first]!)) {
      if (line.trim() && wide(line) <= wide(lines[first]!)) break;
    } else if (!line.trim() || headingLevel(line) || listLine(line)) break;
    if (line.trim()) last = at;
  }
  return last;
}

function cut(words: string): string {
  const start = words.slice(0, LONGEST_TITLE - 40);
  const space = start.lastIndexOf(" ");
  return (space > 40 ? start.slice(0, space) : start).trim();
}

/** What waits inside: “6 lines and a picture”. */
function sizeOf(body: Block[]): string {
  const pictures = body.filter(({ kind }) => kind === "picture").length;
  const lines = body.reduce((sum, one) => sum + (one.kind === "code" ? one.text.split("\n").length : "runs" in one ? 1 : 0), 0);
  const said = [lines && `${lines} ${lines === 1 ? "line" : "lines"}`, pictures && (pictures === 1 ? "a picture" : `${pictures} pictures`)];
  return said.filter(Boolean).join(" and ");
}
