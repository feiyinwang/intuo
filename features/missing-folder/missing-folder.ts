import { chooseFolder, engine, onChangedOutside, onTrouble } from "../engine-link/link.ts";
import { el, windowHandle, wordButton } from "../look/dom.ts";
import { clearNotice } from "../notice/notice.ts";
import { folderName } from "../page/title.ts";

const LOOK_EVERY = 1000;

/** The folder Intuo Notes found missing when it started. It starts again once that is back. */
const atStart = (globalThis as { missingFolder?: string }).missingFolder;

/**
 * Looks every second, as nothing tells of an ejected disk, and at once when something fails or changes.
 * `keep` makes unsaved words safe, `after` goes on.
 */
export async function watchFolder(keep: () => Promise<unknown>, after: () => void): Promise<void> {
  const choose = chooseFolder && (() => void keep().then(chooseFolder));
  if (atStart !== undefined) {
    document.body.append(screen(atStart, choose));
    return new Promise(() => {});
  }
  let shown: HTMLElement | undefined;
  let again = setTimeout(() => look(), LOOK_EVERY);
  const cover = (covered: boolean) => document.querySelectorAll<HTMLElement>(".top, .middle").forEach((part) => (part.inert = covered));

  const look = async () => {
    const missing = await engine("missingFolder", {});
    clearTimeout(again);
    again = setTimeout(look, LOOK_EVERY);
    if (missing !== null) {
      if (shown) return;
      shown = screen(missing, choose);
      document.body.append(shown);
      cover(true);
    } else if (shown) {
      shown.remove();
      shown = undefined;
      clearNotice();
      cover(false);
      after();
    }
  };
  onTrouble(look);
  onChangedOutside(look);
}

function screen(folder: string, choose: (() => void) | undefined): HTMLElement {
  return windowHandle(
    el(
      "div",
      { class: "missing", role: "alert" },
      el("div", { class: "missing-cards", ariaHidden: "true" }, el("i"), el("i"), el("i", {}, "?")),
      el("h1", {}, "Your notes folder is missing"),
      el("p", {}, "Intuo Notes can’t find ", el("strong", {}, folderName(folder)), ". It may have been moved, renamed or deleted, or its disk isn’t connected."),
      el("p", {}, "Your notes open again by themselves once the folder is back. Words that weren’t saved yet are kept."),
      ...(choose ? [wordButton("Choose another folder…", choose, { look: "main" })] : []),
    ),
  );
}
