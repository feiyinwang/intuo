/**
 * Reads every note of a COPY of someone's notes as a map, and tries each edit
 * without writing: `node plugins/map/try-folder.ts <copy>`. It prints numbers
 * and places, never a word or a name from the notes.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readCards } from "../../features/cards/read-cards.ts";
import { listLine } from "../../features/write/list-line.ts";
import { moveCard } from "../../features/cards/move-cards.ts";
import { addIdea, addInside, linkTo, nameCard } from "../../features/combine/link-cards.ts";
import { cardsFromParagraphs } from "./edits.ts";
import { Tree } from "./tree.ts";

const [folder] = process.argv.slice(2);
if (!folder) throw new Error("say which folder");
const files = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((path) => /\.md$/i.test(path) && !path.split("/").some((part) => part.startsWith("."))).sort();
const signs = (lines: readonly string[]) => lines.join("").replace(/[\s#>\-*+\d.)]/g, "").length;

const problems = new Map<string, string[]>();
const problem = (kind: string, place: string) => problems.set(kind, [...(problems.get(kind) ?? []), place]);
let dots = 0;
/** Cards without a dot: a bullet with no words has nothing to show, and other words can stand in the idea before them. */
let empty = 0;
let elsewhere = 0;
/** Notes with a quote, a table or code between two cards. The map leaves those out. */
let between = 0;
let slowest = 0;
for (const [number, path] of files.entries()) {
  const lines = readFileSync(join(folder, path), "utf8").replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  const start = performance.now();
  const tree = new Tree(lines);
  slowest = Math.max(slowest, performance.now() - start);
  dots += tree.dots.length - 1;
  const shown = new Set([...tree.lead, ...tree.ties.map((tie) => tie.line), ...tree.dots.flatMap((dot) => dot.own)]);
  for (const card of readCards(lines)) {
    if (tree.startingAt(card.first) !== null) continue;
    const line = lines[card.first]!;
    if (!line.slice(listLine(line)?.start ?? 0).trim()) empty++;
    else if (!shown.has(card.first)) problem("the words of a card are not on the map", `note ${number}, line ${card.first + 1}`);
    else elsewhere++;
  }
  if (lines.some((line, at) => /^(?:>|\||`{3}|~{3})/.test(line) && !shown.has(at) && at > (tree.dots[1]?.first ?? Infinity))) between++;
  const [a, b] = readCards(lines);
  const edits: Record<string, () => string[]> = { paragraphs: () => cardsFromParagraphs(tree) };
  if (a && b) {
    edits["drop in"] = () => moveCard(lines, a, b, "into");
    edits["drop in, turned"] = () => moveCard(lines, b, a, "into");
    edits.link = () => {
      const end = nameCard(lines, b);
      return addInside(end.lines, a, `Linked to ${linkTo("", end)}`);
    };
    edits["new card"] = () => {
      const [one, two] = [nameCard(lines, a), nameCard(nameCard(lines, a).lines, b)];
      return addIdea(two.lines, "neu", `From ${linkTo("", one)} and ${linkTo("", two)}`);
    };
  }
  for (const [name, edit] of Object.entries(edits)) if (signs(edit()) < signs(lines)) problem(`words lost: ${name}`, `note ${number}`);
}
console.log(`${files.length} notes, ${dots} dots, slowest to read ${slowest.toFixed(1)} ms`);
console.log(`cards without a dot: ${empty} with no words, ${elsewhere} shown in another idea or before the first`);
console.log(`${between} notes have a quote, a table or code between cards, which the map leaves out`);
for (const [kind, where] of problems) console.log(`PROBLEM ${kind}: ${where.length} times, ${where.slice(0, 10).join("; ")}`);
console.log(problems.size ? "not good yet" : "no problem found");
process.exitCode = problems.size ? 1 : 0;
