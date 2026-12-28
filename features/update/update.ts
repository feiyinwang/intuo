import { type News, openOutside, update, versionNews } from "../engine-link/link.ts";
import { el, iconButton } from "../look/dom.ts";

const DAY = 24 * 60 * 60 * 1000;
const SHOWN_FOR = 8000;

let shown: HTMLElement | undefined;

/** Asks at the start and once a day. `keep` hands over the last words before the app closes. */
export function watchVersions(keep: () => Promise<unknown>): void {
  const ask = async () => {
    // Without internet there is no news, and nothing to tell.
    const news = await versionNews().catch(() => null);
    if (news?.changes) offer(news.version, news.changes, keep);
    else if (news) welcome(news);
  };
  void ask();
  setInterval(ask, DAY);
}

function offer(version: string, changes: string[], keep: () => Promise<unknown>): void {
  const get = async () => {
    card("loading", `Getting Intuo ${version}`, el("p", {}, "Your words are saved. Intuo closes for a second and opens on this page again."));
    try {
      await keep();
      await update();
    } catch {
      const download = el("button", { class: "update-go", onclick: () => (close(), openOutside("https://github.com/feiyinwang/intuo/releases/latest")) }, "Download");
      card("", "The update didn’t work", el("p", {}, "Nothing changed. You can download it instead."), el("div", { class: "update-row" }, download));
    }
  };
  const row = el("div", { class: "update-row" }, el("button", { class: "update-go", onclick: get }, "Update"), el("button", { class: "update-later", onclick: close }, "Later"));
  card("", `Intuo ${version} is ready`, el("ul", {}, ...changes.map((change) => el("li", {}, change))), row);
}

function welcome({ version }: News): void {
  card("", `You’re on Intuo ${version}`, el("p", {}, "It opened where you left off."));
  const own = shown;
  setTimeout(() => own === shown && close(), SHOWN_FOR);
}

function card(state: "" | "loading", title: string, ...parts: HTMLElement[]): void {
  const bars = el("div", { class: "update-bars" }, ...Array.from({ length: 4 }, () => el("i")));
  const next = el("aside", { class: `update ${state}`, role: "status" }, el("div", { class: "update-front" }, bars, el("h2", {}, title), ...parts, ...(state ? [] : [iconButton("close", "Close", close)])));
  if (shown) {
    next.classList.add("next");
    shown.replaceWith(next);
  } else document.body.append(next);
  shown = next;
}

function close(): void {
  shown?.remove();
  shown = undefined;
}
