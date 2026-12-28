import { openOutside, update, versionNews } from "../engine-link/link.ts";
import { el, iconButton } from "../look/dom.ts";

const OFTEN = 20 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const SHOWN_FOR = 8000;

let shown: HTMLElement | undefined;
let offered: { version: string; until: number } | undefined;

/** Asks at the start and while the app is open. `keep` hands over the last words before the app closes. */
export function watchVersions(keep: () => Promise<unknown>): void {
  const ask = async () => {
    // A version that was put away comes back after a day, a newer one at once.
    const known = offered && Date.now() < offered.until ? offered.version : null;
    // Without internet there is no news, and nothing to tell.
    const news = await versionNews(known).catch(() => null);
    if (!news) return;
    if (!news.changes) return welcome(news.version);
    offered = { version: news.version, until: Date.now() + DAY };
    offer(news.version, news.changes, keep);
  };
  void ask();
  setInterval(() => shown?.classList.contains("loading") || ask(), OFTEN);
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

function welcome(version: string): void {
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
