/**
 * Holds the interface against DESIGN.md and `components.ts`: `node tools/rules.ts`.
 * `known.json` has what was there before the rules. It only gets shorter, and this does that.
 * Ends with 2 when something is wrong, which an agent hears right after its edit.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type Component, COMPONENTS, FRAMELESS, LONGEST_LABEL, MAINS, OTHER_BUTTONS } from "./components.ts";
import { repositoryFiles } from "./map.ts";

const ROOT = join(import.meta.dirname, "..");
const KNOWN = join(ROOT, "tools/known.json");
const THEME = "features/look/theme.css";
/** Marks smaller than a button may have a corner of up to so many pixels. */
const SMALL_CORNER = 6;

type Found = { path: string; line: number; text: string; rule: string; fix: string };
const no = ({ name, not }: Component, index = 0) => ({ rule: `${name}: ${not[index]!.when}. ${not[index]!.why.replace(/\.$/, "")}`, fix: `Use ${not[index]!.instead}.` });

export function broken(path: string, source: string, defined: Set<string>): Found[] {
  const found: Found[] = [];
  const all = (pattern: RegExp, { rule, fix }: { rule: string; fix: string }, wrong: (match: RegExpExecArray) => boolean = () => true) => {
    for (const match of source.matchAll(pattern)) if (wrong(match)) found.push({ path, line: source.slice(0, match.index).split("\n").length, text: match[0].replace(/\s+/g, " ").slice(0, 90), rule, fix });
  };
  const over = (pattern: RegExp, most: number, said: { rule: string; fix: string }) => {
    if ([...source.matchAll(pattern)].length > most) all(pattern, said);
  };
  if (path.endsWith(".ts")) {
    if (path !== COMPONENTS.wordButton.made) over(/\bel\(\s*"button"/g, OTHER_BUTTONS[path]?.count ?? 0, no(COMPONENTS.wordButton));
    if (![COMPONENTS.dialog.made, FRAMELESS].includes(path)) all(/\bel\(\s*"dialog"/g, no(COMPONENTS.dialog));
    over(/look: "main"/g, MAINS[path] ?? 1, no(COMPONENTS.wordButton, 1));
    all(/\bwordButton\("([^"]*)"/g, { rule: `A label has at most ${LONGEST_LABEL} characters`, fix: "Say it shorter." }, ([, label]) => label!.length > LONGEST_LABEL);
    all(/\bnotice\([^\n]*\berror\b/g, no(COMPONENTS.notice));
    return found;
  }
  if (path === THEME) return found;
  if (path !== COMPONENTS.iconButton.look) {
    all(/(?<!not\()\.icon-button[^{};,]*\{[^{}]*?(?<![\w-])(width|height|border-radius):/g, no(COMPONENTS.iconButton));
    all(/\.button[^{};,]*\{[^{}]*?(?<![\w-])(height|min-height|border-radius|font-size|background):/g, no(COMPONENTS.wordButton));
  }
  if (path !== COMPONENTS.card.look) all(/var\(--rest\)/g, no(COMPONENTS.card));
  if (path !== COMPONENTS.tickBox.look) all(/\.tick-box[^{};,]*\{[^{}]*?(?<![\w-])(width|height|border-radius):/g, no(COMPONENTS.tickBox));
  all(/box-shadow:[^;]*var\(--edge\)[^;]*var\(--shade\)/g, no(COMPONENTS.card));
  // A mask has no colour, and a feature may name one of its own.
  all(/(?<!(?:--[\w-]+|mask-image|mask):[^;]*)(?:#[0-9a-f]{3,8}\b|\brgba?\([^)]*\))/gi, { rule: "A colour is written by hand", fix: "Use one of DESIGN.md by its job, or add it there." });
  all(/border-radius: *([\d.]+)px/g, { rule: "A corner is written by hand", fix: "Use one of the corners of DESIGN.md." }, ([, size]) => Number(size) > SMALL_CORNER);
  all(/var\((--[\w-]+)\)/g, { rule: "Nothing gives this variable a value", fix: "Use a name from DESIGN.md." }, ([, name]) => !defined.has(name!));
  return found;
}

export function ruleProblems(write = false): string[] {
  const paths = repositoryFiles().filter((path) => /^(app\/ui|features|plugins)\/.*\.(ts|css)$/.test(path) && !/\.(test|stories)\.ts$/.test(path) && !path.startsWith("app/dist/"));
  const sources = new Map(paths.map((path) => [path, readFileSync(join(ROOT, path), "utf8")]));
  const defined = new Set([...sources.values()].flatMap((source) => [...source.matchAll(/(--[\w-]+)(?=:|", )/g)].map(([name]) => name)));
  const known = (existsSync(KNOWN) ? JSON.parse(readFileSync(KNOWN, "utf8")) : {}) as Record<string, number>;
  const count: Record<string, number> = {};
  const problems: string[] = [];
  for (const [path, source] of sources) {
    for (const { line, text, rule, fix } of broken(path, source, defined)) {
      const key = `${path} | ${text}`;
      count[key] = (count[key] ?? 0) + 1;
      if (count[key] > (known[key] ?? 0)) problems.push(`${path}:${line} ${text}\n  ${rule}. ${fix}`);
    }
  }
  const storyPaths = repositoryFiles().filter((path) => path.endsWith(".stories.ts"));
  const stories = storyPaths.map((path) => readFileSync(join(ROOT, path), "utf8"));
  for (const { name } of Object.values(COMPONENTS)) if (!stories.some((story) => story.includes(`title: "Components/${name}"`))) problems.push(`${name} has no story. Add one beside it with the title "Components/${name}".`);
  // What has no story is never seen beside the rest.
  for (const folder of new Set(paths.filter((path) => path.endsWith(".css") && !path.startsWith("app/ui/")).map((path) => dirname(path)))) {
    if (!storyPaths.some((path) => dirname(path) === folder)) problems.push(`${folder} has a look but no story. Add one beside it, with each state a person can see.`);
  }
  const left = Object.fromEntries(Object.entries(known).flatMap(([key, most]) => (count[key] ? [[key, Math.min(most, count[key])]] : [])));
  const shorter = JSON.stringify(left) !== JSON.stringify(known);
  if (shorter && write) writeFileSync(KNOWN, `${JSON.stringify(left, null, 2)}\n`);
  else if (shorter) problems.push("tools/known.json names something that is gone, run: node tools/rules.ts");
  return problems;
}

if (import.meta.main) {
  const problems = ruleProblems(true);
  for (const problem of problems) console.error(problem);
  process.exitCode = problems.length ? 2 : 0;
}
