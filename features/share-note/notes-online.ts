import { pick } from "../picker/picker.ts";
import { waiting } from "./asked.ts";
import { shareNote } from "./share-note.ts";
import { loadShared, online } from "./shared-note.ts";

/** Every note that readers can open, also one that is not among the notes any more. */
export async function notesOnline(): Promise<void> {
  await loadShared();
  pick({
    placeholder: "Notes that are online",
    find: (query) => {
      const found = online().filter(({ title }) => title.toLowerCase().includes(query.trim().toLowerCase()));
      if (!found.length) return [{ title: query.trim() ? "No note like that is online" : "No note is online", pick: () => {} }];
      return found.map((one) => {
        const many = waiting(one).length;
        return { title: one.title, detail: many ? `People asked for ${many} ${many === 1 ? "card" : "cards"}` : "", pick: () => void shareNote(one.note) };
      });
    },
  });
}
