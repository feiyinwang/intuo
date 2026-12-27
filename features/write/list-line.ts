/** A line of a list: its indent, its marker with the space after it, and where the words start. */
export type ListLine = { indent: string; marker: string; depth: number; task: "" | " " | "x"; start: number };

const LIST = /^([ \t]*)([-*+]|\d{1,9}[.)])( +|$)(?:\[([ xX])\] )?/;
const SPACES_PER_LEVEL = 2;

export function listLine(text: string): ListLine | null {
  let at = 0;
  while (text[at] === "\t" || text[at] === " ") at++;
  const sign = text[at];
  // Most items are plain bullets, and a long note has thousands.
  if ((sign === "-" || sign === "*" || sign === "+") && text[at + 1] === " " && at + 2 < text.length && !" \t[".includes(text[at + 2]!)) {
    const indent = text.slice(0, at);
    return { indent, marker: sign, depth: depthOf(indent), task: "", start: at + 2 };
  }
  const found = LIST.exec(text);
  if (!found) return null;
  const [all, indent = "", marker = "", , task] = found;
  return { indent, marker, depth: depthOf(indent), task: task ? (task === " " ? " " : "x") : "", start: all.length };
}

const TITLE = /^(#{1,6})(?: +|$)/;

/** The heading that an item of a list starts with, as in `- # Plan`, and where its words start. */
export function itemTitle(text: string): { level: number; start: number } | null {
  const item = listLine(text);
  const found = item && TITLE.exec(text.slice(item.start));
  return found ? { level: found[1]!.length, start: item.start + found[0].length } : null;
}

/** A tab is one level, and so are two spaces. */
export function depthOf(indent: string): number {
  let tabs = 0;
  for (const sign of indent) if (sign === "\t") tabs++;
  return tabs + Math.floor((indent.length - tabs) / SPACES_PER_LEVEL);
}

/** One step deeper, written the way the note already does it. */
export function indentStep(sample: Iterable<string>): string {
  for (const line of sample) {
    const indent = listLine(line)?.indent;
    if (indent) return indent.startsWith("\t") ? "\t" : "  ".slice(0, Math.max(2, indent.length));
  }
  return "\t";
}

export function nextMarker(marker: string): string {
  const number = Number.parseInt(marker, 10);
  return Number.isNaN(number) ? marker : `${number + 1}${marker.at(-1)}`;
}
