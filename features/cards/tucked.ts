import { findPart } from "../links/find-part.ts";
import { inline } from "../write/inline.ts";
import { linkLine } from "../write/link-line.ts";
import { sourcesOf } from "../write/place-id.ts";
import { titleAndRest } from "../write/title-and-rest.ts";
import { type Card, lastOwnLine } from "./read-cards.ts";

/** A card that another one was made from, or whose words went into it (`quoted`). `text` is null when it is on another page, and empty when it is gone. */
export type Behind = { target: string; shown: string; text: string | null; line: number | null; quoted?: true };

/** What lies behind what, from pairs of one that holds and one that it holds. Something that would end up behind itself stays in sight. */
export function tuck(pairs: Iterable<[holder: number, held: number]>): Map<number, number> {
  const behind = new Map<number, number>();
  for (const [holder, held] of pairs) {
    let at: number | undefined = holder;
    while (at !== undefined && at !== held) at = behind.get(at);
    if (at === undefined && !behind.has(held)) behind.set(held, holder);
  }
  return behind;
}

/** The cards whose words went into these lines, each once. */
export function quotedIn(lines: string[], first: number, last: number): Behind[] {
  const targets = new Set<string>();
  for (let at = first; at <= last; at++) for (const one of sourcesOf(lines[at]!)) targets.add(one);
  return [...targets].map((target) => {
    const here = target.startsWith("#") ? findPart(lines, target.slice(1)) : null;
    const text = here === null ? (target.startsWith("#") ? "" : null) : lines.slice(here, untilOut(lines, here)).join("\n");
    return { target, shown: text ? titleAndRest(text).title : "", text, line: here, quoted: true };
  });
}

/** The cards that these lines say they came from. */
export function sourcesIn(lines: string[], first: number, last: number): Behind[] {
  const found: Behind[] = [];
  for (let at = first; at <= last; at++) {
    const line = lines[at]!;
    if (!line.includes("[[") || linkLine(line) !== "From") continue;
    for (const { kind, target, marks: [open, close] } of inline(line)) {
      if (kind !== "wiki") continue;
      const here = target.startsWith("#") ? findPart(lines, target.slice(1)) : null;
      const text = here === null ? (target.startsWith("#") ? "" : null) : lines.slice(here, untilOut(lines, here)).join("\n");
      found.push({ target, shown: line.slice(open![1], close![0]), text, line: here });
    }
  }
  return [...found, ...quotedIn(lines, first, last)];
}

/** For each card that lies behind another one, by its first line, the first line of that one. A part of a page under a heading holds only those that were dropped into it, since nobody would look for others there. */
export function tuckedCards(lines: string[], cards: Card[]): Map<number, number> {
  const pairs: [number, number][] = [];
  for (const { form, first, last } of cards) {
    for (const { line } of (form === "heading" ? quotedIn : sourcesIn)(lines, first, last)) {
      const source = line === null ? undefined : cards.find((card) => card.first <= line && line <= lastOwnLine(lines, card));
      if (source) pairs.push([first, source.first]);
    }
  }
  return tuck(pairs);
}

function untilOut(lines: string[], at: number): number {
  const width = (line: string) => /^[ \t]*/.exec(line)![0].length;
  let next = at + 1;
  while (next < lines.length && lines[next]!.trim() && width(lines[next]!) > width(lines[at]!)) next++;
  return next;
}
