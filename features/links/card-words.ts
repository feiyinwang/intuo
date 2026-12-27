import { noteName } from "../search/note-name.ts";
import { plainWords } from "../write/plain-words.ts";

const LONGEST = 60;

/** A name for a card made from these words, cut between words when they are many. */
export function cardName(words: string): string {
  const name = noteName(plainWords(words));
  if (name.length <= LONGEST) return name;
  const cut = name.slice(0, LONGEST + 1);
  const space = cut.lastIndexOf(" ");
  return (space > LONGEST / 2 ? cut.slice(0, space) : [...name.slice(0, LONGEST)].join("")).trim();
}

/** The link that stands where the words were. They read the same as before. */
export function cardLink(words: string): string {
  const [name, shown] = [cardName(words), plainWords(words)];
  return name === shown ? `[[${name}]]` : `[[${name}|${shown.replace(/[[\]|]/g, " ")}]]`;
}

/** Several lines, as the first one's name and what goes inside. */
export function cardLines(text: string): { name: string; body: string } {
  const [first = "", ...rest] = text.split("\n");
  const name = cardName(first);
  const inner = rest.filter((line) => line.trim()).map((line) => /^\s*/.exec(line)![0]);
  const step = inner.reduce((least, one) => (one.length < least.length ? one : least), inner[0] ?? "");
  const lines = rest.map((line) => (line.startsWith(step) ? line.slice(step.length) : line));
  const whole = name === plainWords(first) && lines.some((line) => line.trim());
  return { name, body: (whole ? lines : [first, ...lines]).join("\n").replace(/^\n+|\s+$/g, "") };
}
