import { el, iconButton } from "./dom.ts";

/** A window over everything, until it is closed: with its button, Escape, or a click beside it. It takes the keys itself, so Enter doesn’t press Close. */
export function openDialog(name: string, look: string, ...parts: Node[]): HTMLDialogElement {
  const dialog = el("dialog", { class: `dialog ${look}`, ariaLabel: name, tabIndex: -1, onclose: () => dialog.remove() }, ...parts, iconButton("close", "Close", () => dialog.close(), { size: "middle" }));
  dialog.onclick = (event) => event.target === dialog && dialog.close();
  document.body.append(dialog);
  dialog.showModal();
  dialog.focus();
  return dialog;
}
