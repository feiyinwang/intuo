import { wordsOf } from "../cards/behind.ts";
import { sourcesIn } from "../cards/tucked.ts";
import { addressOf, picturesIn } from "../pictures/picture.ts";
import { linkLine } from "../write/link-line.ts";
import { listLine } from "../write/list-line.ts";
import { plainWords } from "../write/plain-words.ts";
import { titleAndRest } from "../write/title-and-rest.ts";

export type Words = { kind: "words"; line: number; text: string; depth: number; heading: boolean };
export type Named = { kind: "picture"; line: number; address: string };

/** What a card says, in the order of its lines. `behind` is how many cards it was made from. */
export type Story = { title: string; parts: (Words | Named)[]; behind: number };

const FENCE = /^\s*(?:`{3,}|~{3,})/;

export async function storyOf(path: string, lines: string[], first: number, last: number): Promise<Story> {
  const { title, rest } = titleAndRest(lines[first]!);
  const parts: Story["parts"] = [];
  const pictures = (line: number, note: string, text: string) => picturesIn(text).map(({ source }): Named => ({ kind: "picture", line, address: addressOf(note, source) }));
  const depths = lines.slice(first + 1, last + 1).filter((line) => line.trim()).map((line) => listLine(line)?.depth ?? 0);
  const least = Math.min(...depths);

  parts.push(...pictures(first, path, lines[first]!), ...rest.map((text): Words => ({ kind: "words", line: first, text, depth: 0, heading: false })));
  for (let at = first + 1; at <= last; at++) {
    const line = lines[at]!;
    if (linkLine(line) || FENCE.test(line)) continue;
    const item = listLine(line);
    const text = plainWords(line);
    const sign = item?.task ? (item.task === "x" ? "☑ " : "☐ ") : /^\d/.test(item?.marker ?? "") ? `${item!.marker} ` : "";
    if (text) parts.push({ kind: "words", line: at, text: sign + text, depth: Math.max(0, (item?.depth ?? 0) - least), heading: /^\s*(?:[-*+] )?#{1,6} /.test(line) });
    parts.push(...pictures(at, path, line));
  }

  const behind = sourcesIn(lines, first, last);
  if (!parts.some(({ kind }) => kind === "picture")) {
    for (const one of await Promise.all(behind.map((one) => wordsOf(path, one)))) parts.push(...one.text.split("\n").flatMap((line) => pictures(first, one.path, line)).slice(0, 1));
  }
  return { title, parts, behind: behind.length };
}
