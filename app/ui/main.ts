import { calendar } from "../../features/calendar/calendar.ts";
import { leaveCard, toggleAlone, toggleText } from "../../features/cards/card-actions.ts";
import { addCommands, pickCommand } from "../../features/commands/commands.ts";
import { combineCards } from "../../features/combine/combine.ts";
import { showToday } from "../../features/daily/daily.ts";
import { chooseFolder, onChangedOutside, onLeaving } from "../../features/engine-link/link.ts";
import { links } from "../../features/links/links.ts";
import { find, findInNote } from "../../features/find/find.ts";
import { el, icon, iconButton } from "../../features/look/dom.ts";
import { extendPages } from "../../features/page/page.ts";
import { activePage, closePane, goBack, goForward, onPanes, panesElement, show } from "../../features/panes/panes.ts";
import { openNotes } from "../../features/saving/open-note.ts";
import { newNote, searchNotes } from "../../features/search/search.ts";
import { deleteNote, renameNote } from "../../features/moving/moving.ts";
import { choosePictures } from "../../features/pictures/add-pictures.ts";
import { pictures } from "../../features/pictures/pictures.ts";
import { changeSettings, loadSettings } from "../../features/settings/settings.ts";
import { sidebar, togglePin } from "../../features/sidebar/sidebar.ts";
import { showSoftwareMap } from "../../features/software-map/software-map.ts";
import { bullets, heading, mark, numbers, plain, quote, toDo, webLink } from "../../features/write/format.ts";
import { addMap, mapLinks } from "../../plugins/map/plugin.ts";
import { redo, undo } from "@codemirror/commands";
import type { StateCommand } from "@codemirror/state";

extendPages((path) => [links(path), pictures(path), find, combineCards(path), mapLinks(path)]);
addMap();
const settings = await loadSettings();
const left = sidebar();
const days = calendar();
const right = el(
  "aside",
  { class: "side", ariaLabel: "Side panel" },
  days.dom,
  el("button", { class: "sidebar-row", onclick: (event) => void showToday(event.metaKey) }, icon("today"), "Today", el("kbd", {}, "⌘T")),
  el("button", { class: "sidebar-row", onclick: pickCommand }, icon("more"), "All commands", el("kbd", {}, "⌘P")),
);
left.dom.hidden = !settings.sidebar;
right.hidden = !settings.calendar;

function toggleSidebar(): void {
  left.dom.hidden = !left.dom.hidden;
  changeSettings({ sidebar: !left.dom.hidden });
  refreshSides();
}
function toggleSide(): void {
  right.hidden = !right.hidden;
  changeSettings({ calendar: !right.hidden });
  refreshSides();
}
function refreshSides(): void {
  const open = activePage()?.path;
  if (!left.dom.hidden) void left.update(open);
  if (!right.hidden) days.update(open);
}

document.documentElement.classList.toggle("mac", "__TAURI_INTERNALS__" in window && /Mac/.test(navigator.platform));
document.body.append(
  el(
    "div",
    { class: "top" },
    iconButton("sidebar", "Sidebar ⌘\\", toggleSidebar),
    iconButton("search", "Search ⌘O", searchNotes),
    iconButton("add", "New note ⌘N", newNote),
    el("div", { class: "top-space" }),
    iconButton("panel", "Side panel ⌘]", toggleSide),
  ),
  el("div", { class: "middle" }, left.dom, panesElement(), right),
);

const keepAll = async () => Promise.all((await openNotes()).map((note) => note.keepNow()));
const write = (name: string, key: string, command: StateCommand) => ({ name, keys: [key], run: onPage((page) => command(page.writing())) });
const onPage = (run: (page: NonNullable<ReturnType<typeof activePage>>) => unknown) => () => activePage() && run(activePage()!);

addCommands(
  { name: "Search notes", keys: ["Mod-o", "Mod-Shift-f"], run: searchNotes },
  { name: "Open today", keys: ["Mod-t"], run: () => void showToday() },
  { name: "New note", keys: ["Mod-n"], run: newNote },
  { name: "Show or hide the side panel with the calendar", keys: ["Mod-]"], run: toggleSide },
  { name: "Show or hide the sidebar", keys: ["Mod-\\", "Mod-["], run: toggleSidebar },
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
  { name: "Rename this note", run: renameNote },
  { name: "Delete this note", run: () => void deleteNote() },
  write("Bold", "Mod-b", mark("**")),
  write("Italic", "Mod-i", mark("*")),
  write("Strikethrough", "Mod-Shift-x", mark("~~")),
  write("Web link", "Mod-k", webLink),
  write("Bullet list", "Mod-Shift-8", bullets),
  write("Numbered list", "Mod-Shift-7", numbers),
  write("To-do", "Mod-l", toDo),
  write("Quote", "Mod-Shift-.", quote),
  ...[1, 2, 3, 4, 5, 6].map((level) => write(`Heading ${level}`, `Mod-Alt-${level}`, heading(level))),
  write("Plain text", "Mod-Alt-0", plain),
  ...(chooseFolder ? [{ name: "Choose the notes folder", run: () => void openNotes().then((notes) => Promise.all(notes.map((note) => note.settled()))).then(chooseFolder) }] : []),
  { name: "Software map", run: () => void showSoftwareMap() },
  { name: "All commands", keys: ["Mod-p"], run: pickCommand },
);

panesElement().addEventListener("click", (event) => event.target instanceof Element && event.target.matches(".page-title") && renameNote());

// A card or an empty spot has no undo of its own, so there the keys mean the note.
addEventListener("keydown", (event) => {
  if (event.defaultPrevented || !(event.metaKey || event.ctrlKey) || event.altKey || event.code !== "KeyZ" || document.activeElement?.matches("input, textarea, .cm-content")) return;
  event.preventDefault();
  onPage(({ view }) => (event.shiftKey ? redo : undo)(view))();
});

onPanes((paths) => {
  changeSettings({ open: paths });
  refreshSides();
});
onChangedOutside(async (paths) => {
  for (const note of await openNotes()) if (paths.includes(note.path)) void note.refresh();
  refreshSides();
});
onLeaving(keepAll);

if (import.meta.env.MODE === "measure") Object.assign(window, { intuo: { show, active: () => activePage()?.view } });
const asked = new URLSearchParams(location.search).getAll("note");
const [first, ...rest] = asked.length ? asked : settings.open;
await (first ? show(first) : showToday());
for (const path of rest) await show(path, true);
dispatchEvent(new Event("intuo-ready"));
