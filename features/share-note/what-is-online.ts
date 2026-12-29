import { type Online, openOutside } from "../engine-link/link.ts";
import { notice } from "../notice/notice.ts";
import { type Choice, pick } from "../picker/picker.ts";
import { settings } from "../settings/settings.ts";
import { takeOffline } from "../share/online.ts";
import { waiting } from "./asked.ts";
import { shareNote } from "./share-note.ts";
import { loadShared, online } from "./shared-note.ts";

/** Everything that others can open, also a note that is not among the notes any more. */
export async function whatIsOnline(): Promise<void> {
  await loadShared();
  pick({
    placeholder: "Notes and cards that are online",
    find: (query) => {
      const wanted = query.trim().toLowerCase();
      const notes: Choice[] = online().map((one) => {
        const many = waiting(one).length;
        return { title: one.title, detail: many ? `People asked for ${many} ${many === 1 ? "card" : "cards"}` : "Note", pick: () => void shareNote(one.note) };
      });
      const cards: Choice[] = settings().online.map((one) => ({ title: one.title || "Picture", detail: "Card", pick: () => pickForCard(one) }));
      const found = [...notes, ...cards].filter(({ title }) => title.toLowerCase().includes(wanted));
      return found.length ? found : [{ title: wanted ? "Nothing like that is online" : "Nothing is online", pick: () => {} }];
    },
  });
}

function pickForCard(one: Online): void {
  const ways: Choice[] = [
    { title: "Open it", pick: () => void openOutside(one.address) },
    { title: "Take it offline", pick: () => void takeAway(one) },
  ];
  pick({ placeholder: one.title || "Picture", find: (query) => ways.filter(({ title }) => title.toLowerCase().includes(query.trim().toLowerCase())) });
}

async function takeAway(one: Online): Promise<void> {
  try {
    await takeOffline(one);
    notice("It is offline. A chat may still show its picture.");
  } catch {
    notice("It is still online. Please check your connection and try again.");
  }
}
