import { el, type Icon, iconButton } from "../look/dom.ts";
import { pick } from "../picker/picker.ts";

/** `keys` like "Mod-Shift-o". Mod is ⌘ on a Mac and Ctrl elsewhere. */
export type Command = { name: string; keys?: string[]; run: () => void };

const commands: Command[] = [];
const byKey = new Map<string, Command>();
const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
const SIGNS: Record<string, string> = { ArrowLeft: "←", ArrowRight: "→", Enter: "↵", Escape: "Esc", ...(MAC ? { Mod: "⌘", Shift: "⇧", Alt: "⌥" } : { Mod: "Ctrl ", Shift: "Shift ", Alt: "Alt " }) };

export function addCommands(...more: Command[]): void {
  commands.push(...more);
  for (const command of more) for (const keys of command.keys ?? []) byKey.set(keys, command);
}

export function runCommand(name: string): void {
  commands.find((command) => command.name === name)?.run();
}

function commandCalled(name: string): Command {
  const command = commands.find((command) => command.name === name);
  if (!command) throw new Error(`no command called ${name}`);
  return command;
}

/** An icon that runs a command, and reminds of its shortcut. */
export function commandButton(icon: Icon, label: string, name: string): HTMLButtonElement {
  const { run, keys } = commandCalled(name);
  return iconButton(icon, label, run, keys?.[0]);
}

/** The shortcut of a command, for the end of a row. */
export function keysOf(name: string): HTMLElement {
  return el("kbd", {}, shownKeys(commandCalled(name).keys![0]!));
}

export function shownKeys(keys: string): string {
  return keys.split("-").map((part) => SIGNS[part] ?? part.toUpperCase()).join("");
}

export function pickCommand(): void {
  pick({
    placeholder: "What do you want to do?",
    find: (query) =>
      commands
        .filter((command) => command.name.toLowerCase().includes(query.trim().toLowerCase()))
        .map(({ name, keys, run }) => ({ title: name, ...(keys?.[0] && { keys: shownKeys(keys[0]) }), pick: run })),
  });
}

addEventListener(
  "keydown",
  (event) => {
    if (event.isComposing || !(MAC ? event.metaKey : event.ctrlKey)) return;
    const key = /^(?:Key|Digit)/.test(event.code) ? event.code.replace(/^(?:Key|Digit)/, "").toLowerCase() : event.code === "Period" ? "." : event.key;
    const command = byKey.get(`Mod-${event.shiftKey ? "Shift-" : ""}${event.altKey ? "Alt-" : ""}${key}`);
    if (!command) return;
    event.preventDefault();
    event.stopPropagation();
    command.run();
  },
  true,
);
