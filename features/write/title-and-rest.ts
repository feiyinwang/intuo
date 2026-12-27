import { inline } from "./inline.ts";
import { itemTitle, listLine } from "./list-line.ts";
import { plainWords } from "./plain-words.ts";

const STARTS_WITH_TITLE = new Set(["strong", "link", "wiki"]);

/** What a card is called, and its other words. A first line that starts bold or with a link is called by that part. */
export function titleAndRest(text: string): { title: string; rest: string[] } {
  const [first = "", ...others] = text.split("\n");
  const start = itemTitle(first)?.start ?? listLine(first)?.start ?? 0;
  const lead = inline(first.slice(start))[0];
  const rest = others.map(plainWords).filter(Boolean);
  if (lead?.from === 0 && STARTS_WITH_TITLE.has(lead.kind) && first.length > start + lead.to) {
    const more = plainWords(first.slice(start + lead.to)).replace(/^[\s:：,，.。–-]+/, "");
    return { title: plainWords(first.slice(start, start + lead.to)), rest: more ? [more, ...rest] : rest };
  }
  return { title: plainWords(first), rest };
}
