import { el } from "../look/dom.ts";
import { pick } from "../picker/picker.ts";

/** Search by what a feature does, then read its row. */
export async function showSoftwareMap(): Promise<void> {
  const { default: features } = await import("./map.json");
  const name = (folder: string) => features.find((one) => one.folder === folder)?.name ?? folder;
  const names = (folders: string[]) => folders.map(name).join(", ") || "Nothing";
  const card = (folder: string) => {
    const one = features.find((one) => one.folder === folder)!;
    const facts = { "Where": one.where, "Code": one.folder, "Uses": names(one.uses), "Used by": names(one.usedBy), "Checked by": one.tests.join(", ") || "No test of its own", ...(one.limit && { "Speed limit": one.limit }) };
    const dialog = el("dialog", { class: "map-card", onclose: () => dialog.remove() }, el("h2", {}, `${one.name} · ${one.zh}`), el("p", {}, one.does), el("dl", {}, ...Object.entries(facts).flatMap(([key, value]) => [el("dt", {}, key), el("dd", {}, value)])), el("button", { class: "map-close", onclick: () => dialog.close() }, "Close"));
    document.body.append(dialog);
    dialog.showModal();
  };
  pick({
    placeholder: "Software map: search for a feature",
    find(query) {
      const words = query.toLowerCase().split(/\s+/);
      return features
        .filter((one) => words.every((word) => `${one.name} ${one.zh} ${one.does} ${one.where}`.toLowerCase().includes(word)))
        .map((one) => ({ title: `${one.name} · ${one.zh}`, detail: one.does, pick: () => card(one.folder) }));
    },
  });
}
