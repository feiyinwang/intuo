/**
 * Opens every note of a COPY of someone's notes and checks that nothing goes
 * wrong: `node tools/try-folder.ts <copy>`. It prints numbers and places,
 * never a word or a name from the notes.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { moveCard } from "../features/cards/move-cards.ts";
import { readCards } from "../features/cards/read-cards.ts";
import { addToNote } from "../features/box/compose.ts";
import { launch } from "./page.ts";

const [folder] = process.argv.slice(2);
if (!folder) throw new Error("say which folder");
const MOST_TOLD = 10;
const BATCH = 100;

const files = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((path) => /\.md$/i.test(path) && !path.split("/").some((part) => part.startsWith("."))).sort();
const bytes = (path: string) => readFileSync(join(folder, path));
const sum = () => files.map((path) => createHash("sha256").update(bytes(path)).digest("hex"));
const signs = (lines: string[]) => lines.join("").replace(/[\s#>\-*+\d.)]/g, "").length;

const problems = new Map<string, string[]>();
const problem = (kind: string, number: number, more = "") => problems.set(kind, [...(problems.get(kind) ?? []), `note ${number}${more}`]);

const before = sum();
let cards = 0;
for (const [number, path] of files.entries()) {
  const lines = bytes(path).toString("utf8").replace(/^\uFEFF/, "").split(/\r\n|\r|\n/);
  const found = readCards(lines);
  cards += found.length;
  let last = -1;
  for (const card of found) {
    if (card.first <= last || card.last < card.first || card.last >= lines.length) problem("cards overlap", number, `, line ${card.first + 1}`);
    last = card.last;
  }
  const sent = addToNote(lines, "neu").lines;
  if (signs(sent) < signs(lines)) problem("words lost when adding", number);
  for (const drop of ["into", "before", "after"] as const) {
    if (found.length > 1 && signs(moveCard(lines, found[0]!, found.at(-1)!, drop)) < signs(lines)) problem(`words lost when moving a card ${drop}`, number);
  }
}

const app = await launch(folder);
const { page } = app;
page.on("pageerror", (error) => problem(`page error ${error.name}`, -1));
await app.start(`/?note=${encodeURIComponent(files[0]!)}`);
await page.waitForFunction(() => "intuo" in window && document.querySelector(".cm-content"));
const slow: { number: number; time: number; lines: number }[] = [];
let pictures = 0;
for (let from = 0; from < files.length; from += BATCH) {
  const opened = await page.evaluate(async (paths) => {
    const { show, active } = (window as unknown as { intuo: { show(path: string): Promise<void>; active(): import("@codemirror/view").EditorView } }).intuo;
    const done = [];
    for (const path of paths) {
      const start = performance.now();
      await show(path);
      const time = performance.now() - start;
      done.push({ time, text: active().state.doc.toString(), pictures: active().dom.querySelectorAll(".picture, .card-picture").length });
      await new Promise((resolve) => setTimeout(resolve));
    }
    return done;
  }, files.slice(from, from + BATCH));
  for (const [index, { time, text, pictures: shown }] of opened.entries()) {
    const number = from + index;
    pictures += shown;
    slow.push({ number, time, lines: text.split("\n").length });
    if (text !== bytes(files[number]!).toString("utf8").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")) problem("shown text differs", number);
  }
}
const slowest = slow.toSorted((a, b) => b.time - a.time).slice(0, 5);
// A pause of the browser hits any note once; a note that is slow by itself is slow again.
const again = await page.evaluate(async ({ paths, between }) => {
  const { show } = (window as unknown as { intuo: { show(path: string): Promise<void> } }).intuo;
  const middles = [];
  for (const path of paths) {
    const runs = [];
    for (let run = 0; run < 5; run++) {
      await show(between);
      await new Promise((resolve) => setTimeout(resolve, 50));
      const start = performance.now();
      await show(path);
      runs.push(performance.now() - start);
    }
    middles.push(runs.sort((a, b) => a - b)[2]!);
  }
  return middles;
}, { paths: slowest.map((one) => files[one.number]!), between: files[0]! });
await page.waitForTimeout(1500);
await app.close();
for (const [number, one] of sum().entries()) if (one !== before[number]) problem("file changed by opening", number);

const times = slow.map((one) => one.time).sort((a, b) => a - b);
const at = (part: number) => times[Math.min(times.length - 1, Math.floor(times.length * part))]!.toFixed(1);
console.log(`${files.length} notes, ${cards} cards, ${pictures} pictures on the first screens`);
console.log(`open: middle ${at(0.5)} ms, 95% under ${at(0.95)} ms, slowest ${at(1)} ms`);
for (const [place, { number, time, lines }] of slowest.entries()) console.log(`  slow: note ${number}, ${lines} lines, ${time.toFixed(1)} ms, opened again ${again[place]!.toFixed(1)} ms`);
for (const [kind, where] of problems) console.log(`PROBLEM ${kind}: ${where.length} times, ${where.slice(0, MOST_TOLD).join("; ")}`);
console.log(problems.size ? "not good yet" : "no problem found");
process.exitCode = problems.size ? 1 : 0;
