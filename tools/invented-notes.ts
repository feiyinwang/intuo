/** Writes invented notes shaped like a large real folder: `node tools/invented-notes.ts <folder> [count]`. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function invented(lines: number, name = "Writing"): string {
  const text = [];
  for (let line = 0; line < lines; line++) {
    if (line % 40 === 0) text.push(`## Part ${line / 40}`);
    else if (line % 7 === 0) text.push(`A **bold** and *slanted* line, [[${name}]] 想法`);
    else text.push(`${"\t".repeat(line % 4)}- point ${line} on [[Writing]]`);
  }
  return text.join("\n");
}

if (import.meta.url === pathToFileURL(process.argv[1]!).href) {
  const [folder = "", count = "5637"] = process.argv.slice(2);
  mkdirSync(join(folder, "Archive"), { recursive: true });
  writeFileSync(join(folder, "Usual.md"), invented(60));
  writeFileSync(join(folder, "Other.md"), invented(80));
  writeFileSync(join(folder, "Long.md"), invented(9277));
  for (let note = 3; note < Number(count); note++) {
    writeFileSync(join(folder, note % 4 ? "Archive" : "", `Note ${note}.md`), invented(5 + (note * 7) % 60, `Note ${(note * 31) % Number(count)}`));
  }
}
