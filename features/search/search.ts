import { engine } from "../engine-link/link.ts";
import { titleOf } from "../page/title.ts";
import { show } from "../panes/panes.ts";
import { type Choice, pick } from "../picker/picker.ts";
import { withoutId } from "../write/place-id.ts";
import { noteName } from "./note-name.ts";

const MOST = 50;

export function searchNotes(): void {
  pick({
    placeholder: "Search notes",
    async find(query) {
      const hits = await engine("search", { query, limit: MOST });
      const name = noteName(query);
      const choices: Choice[] = hits.map(({ path, line }) => ({
        title: titleOf(path),
        detail: withoutMarks(line) || path.slice(0, Math.max(path.lastIndexOf("/"), 0)),
        pick: (beside) => void show(path, beside),
      }));
      const known = hits.some(({ path }) => titleOf(path).toLowerCase() === name.toLowerCase());
      if (name && !known) choices.push({ title: `New note “${name}”`, pick: (beside) => void show(`${name}.md`, beside) });
      return choices;
    },
  });
}

export function newNote(): void {
  pick({
    placeholder: "Name of the new note",
    async find(query) {
      const name = noteName(query);
      if (!name) return [];
      const [taken] = await engine("find", { names: [name] });
      const path = taken ?? `${name}.md`;
      return [{ title: taken ? `Open “${titleOf(taken)}”, it exists` : `Create “${name}”`, pick: (beside) => void show(path, beside) }];
    },
  });
}

function withoutMarks(line: string): string {
  return withoutId(line).replace(/^(?:#+|[-*+]|\d+[.)]|>)\s+(?:\[.\] )?/, "").replace(/\*\*|\[\[|\]\]|`/g, "");
}
