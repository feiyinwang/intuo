import { leaveCard } from "../cards/card-actions.ts";
import { engine } from "../engine-link/link.ts";
import { showToday } from "../daily/daily.ts";
import { el } from "../look/dom.ts";
import { failed, notice } from "../notice/notice.ts";
import { isElsewhere, titleOf } from "../page/title.ts";
import { activePage, movePanes, show } from "../panes/panes.ts";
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

/** Lets the title itself be typed in. Enter renames, anything else leaves the name as it was. */
export function renameNote(): void {
  const page = activePage();
  if (!page) return;
  leaveCard(page.view);
  const from = page.path;
  // Another way to look at the note has a title of its own over that of the page.
  const title = [...document.querySelectorAll<HTMLElement>(".pane.active h1")].findLast((one) => one.checkVisibility({ visibilityProperty: true }));
  if (!title || title.isContentEditable) return;
  const shown = title.textContent;
  const hint = el("p", { class: "title-hint", role: "status" });
  let asked = 0;
  /** The path for what is typed, once nothing is in its way. */
  const free = async (): Promise<string | undefined> => {
    const ask = ++asked;
    const name = noteName(title.textContent!);
    const to = `${from.slice(0, from.lastIndexOf("/") + 1)}${name}${from.slice(from.lastIndexOf("."))}`;
    const [taken] = name && to !== from ? await engine("find", { names: [to] }) : [];
    if (ask !== asked) return undefined;
    hint.textContent = !name ? "A note needs a name." : taken === to ? `“${name}” exists already.` : "Enter to rename. Links to it change too.";
    return name && taken !== to ? to : undefined;
  };
  const end = () => {
    asked++;
    title.onblur = title.oninput = title.onkeydown = null;
    title.contentEditable = "inherit";
    title.textContent = shown;
    title.scrollLeft = 0;
    hint.remove();
  };
  title.oninput = () => void free();
  title.onblur = end;
  title.onkeydown = async (event) => {
    event.stopPropagation();
    // While Chinese is typed with letters, these keys belong to the list of words. Safari says so only by 229.
    if (event.isComposing || event.keyCode === 229 || (event.key !== "Enter" && event.key !== "Escape")) return;
    event.preventDefault();
    const to = event.key === "Enter" ? await free() : from;
    if (!to) return;
    end();
    if (to === from) page.focus();
    else await rename(from, to);
  };
  title.textContent = titleOf(from);
  title.contentEditable = "plaintext-only";
  title.after(hint);
  hint.style.left = `${title.offsetLeft}px`;
  title.focus();
  getSelection()!.selectAllChildren(title);
  void free();
}

async function rename(from: string, to: string): Promise<void> {
  try {
    await move(from, to);
    await movePanes(from, to);
    notice(`Renamed to “${titleOf(to)}”`, { name: "Undo", run: () => void rename(to, from) });
  } catch (error) {
    failed("Not renamed", error);
  }
}

export async function deleteNote(): Promise<void> {
  const from = activePage()?.path;
  if (!from) return;
  if (isElsewhere(from)) return notice(`“${titleOf(from)}” is outside your notes folder. You can delete it where it is.`);
  try {
    const trash = await move(from, null);
    if (!(await movePanes(from, null))) await showToday();
    notice(`“${titleOf(from)}” deleted`, { name: "Undo", run: () => void move(trash, from).then(() => show(from)) });
  } catch (error) {
    failed("Not deleted", error);
  }
}
