/** Writes the values of DESIGN.md as styles: `node tools/theme.ts`. The check compares the two. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const OUTPUT = "features/look/theme.css";
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

export function themeProblems(write: boolean): string[] {
  const groups = new Map<string, Map<string, string>>();
  let group = new Map<string, string>();
  const [, front = ""] = read("DESIGN.md").split(/^---$/m);
  for (const line of front.split("\n")) {
    const head = /^([\w-]+):$/.exec(line)?.[1];
    const [, name, value] = /^ {2}([\w-]+): "(.+)"$/.exec(line) ?? [];
    if (head) groups.set(head, (group = new Map()));
    else if (name && value) group.set(name, value);
    else if (line && !line.startsWith("name: ")) return [`DESIGN.md: this line can't be read: ${line}`];
  }
  const { light, dark, ...others } = Object.fromEntries(groups);
  if (!light || !dark) return ["DESIGN.md needs both light and dark"];
  const alone = [...new Set([...light.keys(), ...dark.keys()])].filter((name) => !light.has(name) || !dark.has(name));
  if (alone.length) return [`DESIGN.md: only light or only dark: ${alone.join(", ")}`];
  const values = [...[...light].map(([name, value]) => [name, value === dark.get(name) ? value : `light-dark(${value}, ${dark.get(name)})`]), ...Object.values(others).flatMap((one) => [...one])];
  const theme = `/* Written by tools/theme.ts from DESIGN.md. Change it there. */\n:root {\n${values.map(([name, value]) => `  --${name}: ${value};\n`).join("")}}\n`;
  if (write) writeFileSync(join(ROOT, OUTPUT), theme);
  return write || read(OUTPUT) === theme ? [] : [`${OUTPUT} is not what DESIGN.md says, run: node tools/theme.ts`];
}

if (import.meta.main) {
  const problems = themeProblems(true);
  for (const problem of problems) console.error(problem);
  process.exitCode = problems.length ? 1 : 0;
}
