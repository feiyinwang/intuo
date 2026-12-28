import { commandButton, commandCalled } from "../commands/commands.ts";
import { engine } from "../engine-link/link.ts";
import { showToday } from "../daily/daily.ts";
import { el, icon, iconButton, windowHandle } from "../look/dom.ts";
import { titleOf } from "../page/title.ts";
import { show } from "../panes/panes.ts";
import { changeSettings, settings } from "../settings/settings.ts";

const RECENT = 12;

export type Sidebar = { dom: HTMLElement; update: (open?: string) => Promise<void> };

export function sidebar(): Sidebar {
  const lists = el("div", { class: "sidebar-lists" });
  const dom = el(
    "nav",
    { class: "sidebar", ariaLabel: "Notes" },
    windowHandle(
      el(
        "header",
        { class: "sidebar-head" },
        "Intuo",
        commandButton("search", "Search", "Search notes"),
        iconButton("today", "Today", (event) => void showToday(event.metaKey), commandCalled("Open today").keys![0]),
      ),
    ),
    lists,
  );
  let asked = 0;

  const row = (path: string, open: string | undefined) => {
    const pinned = settings().pinned.includes(path);
    const button = el("button", { class: "sidebar-row", onclick: (event) => void show(path, event.metaKey) }, icon("note"), el("span", { class: "sidebar-name" }, titleOf(path)));
    if (path === open) button.ariaCurrent = "page";
    return el("div", { class: "sidebar-item" }, button, iconButton(pinned ? "close" : "pin", pinned ? "Unpin" : "Pin", () => (togglePin(path), void update(open))));
  };

  async function update(open?: string): Promise<void> {
    const ask = ++asked;
    const recent = await engine("search", { query: "", limit: RECENT });
    if (ask !== asked) return;
    const { pinned } = settings();
    const others = recent.map((hit) => hit.path).filter((path) => !pinned.includes(path));
    const section = (name: string, paths: string[]) => (paths.length ? [el("h2", {}, name), ...paths.map((path) => row(path, open))] : []);
    lists.replaceChildren(...section("Pinned", pinned), ...section("Recent", others));
  }
  return { dom, update };
}

export function togglePin(path: string): void {
  const { pinned } = settings();
  changeSettings({ pinned: pinned.includes(path) ? pinned.filter((one) => one !== path) : [...pinned, path] });
}
