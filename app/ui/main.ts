import { calendar } from "../../features/calendar/calendar.ts";
import { leaveCard, toggleAlone, toggleText } from "../../features/cards/card-actions.ts";
import { changeLine } from "../../features/cards/line-controls.ts";
import { cardWithKeys, moveToDo, type Where } from "../../features/cards/move-to-do.ts";
import { addCommands, commandButton, pickCommand, runCommand } from "../../features/commands/commands.ts";
import { combineCards } from "../../features/combine/combine.ts";
import { showToday } from "../../features/daily/daily.ts";
import { chooseFiles, chooseFolder, onChangedOutside, onFullScreen, onLeaving, onMenu, onWanted } from "../../features/engine-link/link.ts";
import { links } from "../../features/links/links.ts";
import { find, findInNote } from "../../features/find/find.ts";
import { el, icon, windowHandle } from "../../features/look/dom.ts";
import { openFiles } from "../../features/open-file/open-file.ts";
import { extendPages } from "../../features/page/page.ts";
import { isElsewhere } from "../../features/page/title.ts";
import { activePage, addPaneTool, closePane, goBack, goForward, onPanes, panesElement, show } from "../../features/panes/panes.ts";
import { openNotes } from "../../features/saving/open-note.ts";
import { watchFolder } from "../../features/missing-folder/missing-folder.ts";
import { newNote, searchNotes } from "../../features/search/search.ts";
import { deleteNote, renameNote } from "../../features/moving/moving.ts";
import { choosePictures, refuseOtherDrops } from "../../features/pictures/add-pictures.ts";
import { pictures } from "../../features/pictures/pictures.ts";
import { lookForChanges, noteTyped, shareButton, watchAsks } from "../../features/share-note/asked.ts";
import { keepCard } from "../../features/share-note/keep-card.ts";
import { whatIsOnline } from "../../features/share-note/what-is-online.ts";
import { shareNote } from "../../features/share-note/share-note.ts";
import { changeSettings, loadSettings } from "../../features/settings/settings.ts";
import { sidebar, togglePin } from "../../features/sidebar/sidebar.ts";
import { showSoftwareMap } from "../../features/software-map/software-map.ts";
import { showTips } from "../../features/tooltip/tooltip.ts";
import { watchVersions } from "../../features/update/update.ts";
import { bullets, heading, mark, numbers, plain, quote, toDo, webLink } from "../../features/write/format.ts";
import { addMap, mapInvite, mapLinks } from "../../plugins/map/plugin.ts";
import { redo, undo } from "@codemirror/commands";
import type { StateCommand } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

refuseOtherDrops();
extendPages((path) => [links(path), pictures(path, "with its text"), find, combineCards(path), mapLinks(path), mapInvite(path), EditorView.updateListener.of(({ docChanged }) => void (docChanged && noteTyped(path)))]);
addMap();
addPaneTool(() => shareButton(() => activePage() && void shareNote(activePage()!.path)));
const keepAll = async () => Promise.all((await openNotes()).map((note) => note.keepNow()));
await watchFolder(keepAll, () => activePage()?.focus());
const settings = await loadSettings();

/** On a phone both lie over the page, so only one is open there. */
function toggleSide(side: typeof left | typeof right, other: typeof left | typeof right): void {
  side.dom.hidden = !side.dom.hidden;
  if (matchMedia("(max-width: 700px)").matches) other.dom.hidden = true;
  changeSettings({ sidebar: !left.dom.hidden, calendar: !right.dom.hidden });
  refreshSides();
}
const toggleSidebar = () => toggleSide(left, right);
const toggleCalendar = () => toggleSide(right, left);
function refreshSides(): void {
  const open = activePage()?.path;
  if (!left.dom.hidden) void left.update(open);
  if (!right.dom.hidden) right.update(open);
}

const onMac = "__TAURI_INTERNALS__" in window && /Mac/.test(navigator.platform);
const roomForWindowButtons = (room: boolean) => document.documentElement.classList.toggle("window-buttons", room);
roomForWindowButtons(onMac);
if (onMac) onFullScreen((full) => roomForWindowButtons(!full));
const write = (name: string, key: string, command: StateCommand) => ({ name, keys: [key], run: onPage((page) => command(page.writing())) });
const move = (name: string, key: string, where: Where) => ({
  name,
  keys: [key],
  run: onPage((page) => {
    const card = cardWithKeys(page.view);
    return moveToDo(card === null ? page.writing() : page.view, where, card);
  }),
});
const onPage = (run: (page: NonNullable<ReturnType<typeof activePage>>) => unknown) => () => activePage() && run(activePage()!);

addCommands(
  { name: "Search notes", keys: ["Mod-o", "Mod-Shift-f"], run: searchNotes },
  { name: "Open today", keys: ["Mod-t"], run: () => void showToday() },
  { name: "New note", keys: ["Mod-n"], run: newNote },
  { name: "Show or hide the side panel with the calendar", keys: ["Mod-]"], run: toggleCalendar },
  { name: "Show or hide the sidebar", keys: ["Mod-[", "Mod-\\"], run: toggleSidebar },
  { name: "Pin or unpin this note", run: () => (activePage() && togglePin(activePage()!.path), refreshSides()) },
  { name: "Open this note beside", run: () => activePage() && void show(activePage()!.path, true) },
  { name: "Show cards as text, or fold them again", keys: ["Mod-Shift-t"], run: onPage((page) => toggleText(page.view)) },
  { name: "Close the open card", run: onPage((page) => leaveCard(page.view)) },
  { name: "Fill the page with the open card", run: onPage((page) => toggleAlone(page.view)) },
  { name: "Add pictures from this device", run: onPage((page) => choosePictures(page.writing())) },
  { name: "Close pane", keys: ["Mod-w"], run: () => closePane() },
  { name: "Back", keys: ["Mod-Alt-ArrowLeft"], run: goBack },
  { name: "Forward", keys: ["Mod-Alt-ArrowRight"], run: goForward },
  { name: "Undo in this note", run: onPage(({ view }) => undo(view)) },
  { name: "Redo in this note", run: onPage(({ view }) => redo(view)) },
  { name: "Find in this note", keys: ["Mod-f", "Mod-Alt-f"], run: onPage(({ view }) => findInNote(view)) },
  { name: "Share this note", run: onPage((page) => void shareNote(page.path)) },
  { name: "Notes and cards that are online", run: () => void whatIsOnline() },
  { name: "Rename this note", run: renameNote },
  { name: "Delete this note", run: () => void deleteNote() },
  write("Bold", "Mod-b", mark("**")),
  write("Italic", "Mod-i", mark("*")),
  write("Strikethrough", "Mod-Shift-x", mark("~~")),
  write("Web link", "Mod-k", webLink),
  write("Bullet list", "Mod-Shift-8", bullets),
  write("Numbered list", "Mod-Shift-7", numbers),
  write("To-do", "Mod-l", toDo),
  { name: "Change or move this line", run: onPage((page) => changeLine(page.view)) },
  move("Move to-do up", "Mod-ArrowUp", "up"),
  move("Move to-do down", "Mod-ArrowDown", "down"),
  move("Move to-do to the top", "Mod-Alt-ArrowUp", "top"),
  move("Move to-do to the bottom", "Mod-Alt-ArrowDown", "bottom"),
  write("Quote", "Mod-Shift-.", quote),
  ...[1, 2, 3, 4, 5, 6].map((level) => write(`Heading ${level}`, `Mod-Alt-${level}`, heading(level))),
  write("Plain text", "Mod-Alt-0", plain),
  ...(chooseFiles ? [{ name: "Open a markdown file", run: () => void chooseFiles!().then(openFiles) }] : []),
  ...(chooseFolder ? [{ name: "Choose the notes folder", run: () => void openNotes().then((notes) => Promise.all(notes.map((note) => note.settled()))).then(chooseFolder) }] : []),
  { name: "Software map", run: () => void showSoftwareMap() },
  { name: "All commands", keys: ["Mod-p"], run: pickCommand },
);

const left = sidebar();
// ⌘P opens this list, so only a device without a keyboard shows a button for it.
left.dom.append(el("button", { class: "sidebar-row touch-only", onclick: pickCommand }, icon("more"), "All commands"));
const right = calendar();
left.dom.hidden = !settings.sidebar;
right.dom.hidden = !settings.calendar;

document.body.append(
  el(
    "div",
    { class: "top" },
    commandButton("sidebar", "Sidebar", "Show or hide the sidebar"),
    commandButton("search", "Search", "Search notes"),
    el("div", { class: "top-space" }),
    commandButton("panel", "Side panel", "Show or hide the side panel with the calendar"),
  ),
  windowHandle(el("div", { class: "middle" }, left.dom, panesElement(), right.dom)),
);
showTips();

panesElement().addEventListener("click", (event) => event.target instanceof Element && event.target.matches(".page-title") && renameNote());

// A card or an empty spot has no undo of its own, so there the keys mean the note.
addEventListener("keydown", (event) => {
  if (event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.altKey || event.code !== "KeyZ" || document.activeElement?.matches("input, textarea, [contenteditable]")) return;
  event.preventDefault();
  onPage(({ view }) => (event.shiftKey ? redo : undo)(view))();
});

onPanes((paths) => {
  changeSettings({ open: paths });
  refreshSides();
  for (const path of paths) void lookForChanges(path).catch(() => {});
});
onChangedOutside(async (paths) => {
  for (const note of await openNotes()) if (paths.includes(note.path)) void note.refresh();
  refreshSides();
});
onLeaving(keepAll);
onMenu(runCommand);
watchVersions(keepAll);
// Nothing watches the folders of files from elsewhere, so they are read again when the person comes back.
addEventListener("focus", async () => {
  for (const note of await openNotes()) if (isElsewhere(note.path)) note.refresh().catch(() => {});
});
watchAsks((path) => void shareNote(path));

if (import.meta.env.MODE === "measure") Object.assign(window, { intuo: { show, active: () => activePage()?.view } });
const asked = new URLSearchParams(location.search).getAll("note");
const [first, ...rest] = asked.length ? asked : settings.open;
await (first ? show(first) : showToday());
for (const path of rest) await show(path, true);
// After the notes of last time, so that what was asked for is what shows.
onWanted((wanted) => {
  const [cards, files] = [true, false].map((ours) => wanted.filter((one) => one.startsWith("intuo:") === ours));
  for (const address of cards!) void keepCard(address);
  void openFiles(files!);
});
dispatchEvent(new Event("intuo-ready"));
