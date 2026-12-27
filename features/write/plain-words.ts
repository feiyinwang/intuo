import { inline } from "./inline.ts";
import { itemTitle, listLine } from "./list-line.ts";
import { withoutId } from "./place-id.ts";

/** The words of a line without its marks. */
export function plainWords(whole: string): string {
  const line = withoutId(whole);
  const start = itemTitle(line)?.start ?? listLine(line)?.start ?? /^\s*(?:#{1,6}\s+|>\s?)?/.exec(line)![0].length;
  const text = line.slice(start);
  let words = "";
  let at = 0;
  const marks = inline(text)
    .flatMap((span) => (span.kind === "embed" || span.kind === "image" ? [[span.from, span.to] as const] : span.marks))
    .sort((a, b) => a[0] - b[0]);
  for (const [from, to] of marks) {
    if (from > at) words += text.slice(at, from);
    at = Math.max(at, to);
  }
  return (words + text.slice(at)).trim();
}
