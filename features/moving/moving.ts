import { engine } from "../engine-link/link.ts";
import { showToday } from "../daily/daily.ts";
import { notice } from "../notice/notice.ts";
import { titleOf } from "../page/title.ts";
import { activePage, movePanes, show } from "../panes/panes.ts";
import { pick } from "../picker/picker.ts";
import { forget, openNote, openNotes } from "../saving/open-note.ts";
import { noteName } from "../search/note-name.ts";
import { changeSettings, settings } from "../settings/settings.ts";

/** Moves the file once every word is in it. */
async function move(from: string, to: string | null): Promise<string> {
  await (await openNote(from)).settled();
  const { path, changed } = await engine("move", { from, to });
  forget(from);
  const pinned = settings().pinned.flatMap((one) => (one !== from ? [one] : to ? [path] : []));
  changeSettings({ pinned });
  for (const note of await openNotes()) if (changed.includes(note.path)) void note.refresh();
  return path;
}

export function renameNote(): void {
  const from = activePage()?.path;
  if (!from) return;
  const folder = from.slice(0, from.lastIndexOf("/") + 1);
  pick({
    placeholder: "New name",
    value: titleOf(from),
    async find(query) {
      const name = noteName(query);
      const to = `${folder}${name}.md`;
      if (!name || to === from) return [];
      const [taken] = await engine("find", { names: [to] });
      if (taken === to) return [{ title: `“${name}” exists already`, pick: () => void show(to) }];
      return [{ title: `Rename to “${name}”`, detail: "Links to it change too", pick: () => void rename(from, to) }];
    },
  });
}

async function rename(from: string, to: string): Promise<void> {
  try {
    await move(from, to);
    await movePanes(from, to);
    notice(`Renamed to “${titleOf(to)}”`, { name: "Undo", run: () => void rename(to, from) });
  } catch (error) {
    notice(`Not renamed: ${error instanceof Error ? error.message : error}`);
  }
}

export async function deleteNote(): Promise<void> {
  const from = activePage()?.path;
  if (!from) return;
  try {
    const trash = await move(from, null);
    if (!(await movePanes(from, null))) await showToday();
    notice(`“${titleOf(from)}” deleted`, { name: "Undo", run: () => void move(trash, from).then(() => show(from)) });
  } catch (error) {
    notice(`Not deleted: ${error instanceof Error ? error.message : error}`);
  }
}
