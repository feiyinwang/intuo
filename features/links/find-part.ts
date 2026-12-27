import { headingLevel } from "../cards/read-cards.ts";
import { listLine } from "../write/list-line.ts";
import { placeId, withoutId } from "../write/place-id.ts";
import { plainWords } from "../write/plain-words.ts";

/** Headings are compared by their words only, since a link can't hold every sign. */
const bare = (words: string) => words.replace(/[!"#$%&()*+,.:;<=>?@^`{|}~/[\]\\]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();

/** The line, from 0, that the part of a link after its first # names: `^name`, a heading, or a heading under others. */
export function findPart(lines: string[], part: string): number | null {
  const wanted = part.trim();
  if (wanted.startsWith("^")) return found(lines.findIndex((line) => placeId(line)?.id.toLowerCase() === wanted.slice(1).toLowerCase()));
  const names = wanted.split("#").map(bare).filter(Boolean);
  if (!names.length) return null;
  let at = -1;
  let level = 0;
  for (const name of names) {
    const from = at + 1;
    const until = level ? lines.findIndex((line, index) => index >= from && headingLevel(line) > 0 && headingLevel(line) <= level) : -1;
    at = lines.findIndex((line, index) => index >= from && (until < 0 || index < until) && headingLevel(line) > 0 && (bare(withoutId(line)) === name || bare(plainWords(line)) === name));
    // Links that this app wrote before had the words of a list item here.
    if (at < 0) return found(names.length > 1 ? -1 : lines.findIndex((line) => listLine(line) !== null && bare(plainWords(line)) === name));
    level = headingLevel(lines[at]!);
  }
  return at;
}

const found = (at: number) => (at < 0 ? null : at);
