import { convertFileSrc, invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

export type Opened = { text: string; exists: boolean; writable: boolean };
export type Change = { from: number; to: number; insert: string };
export type Typed = { changes: Change[]; length: number };
export type Saved = { changes: Change[]; gone: boolean };
export type Hit = { path: string; line: string; number: number };
export type Settings = { dailyFolder: string; pinned: string[]; open: string[]; sidebar: boolean; calendar: boolean; online: Online[]; askedOn: string; askedFor: string[] };
/** A card with a link. `key` takes it away again, and the same card has the same `mark`. */
export type Online = { address: string; key: string; title: string; mark: string };

/** A line in another note that links here, and the line of this note it is about, from 1. */
export type Mention = { path: string; link: string; line: string; about: number | null };

/** What a page on the web says about itself. Any part but the title can be empty. */
export type WebPage = { title: string; about: string; site: string; picture: string; icon: string };

type Calls = {
  openFile: [{ file: string }, string];
  open: [{ path: string }, Opened];
  draft: [{ path: string }, string];
  keepDraft: [{ path: string; text: string }, null];
  keep: [{ path: string; typed: Typed }, null];
  save: [{ path: string; typed: Typed }, Saved];
  close: [{ path: string }, null];
  search: [{ query: string; limit: number }, Hit[]];
  alike: [{ words: string[]; limit: number }, { paths: string[]; weights: Record<string, number> }];
  find: [{ names: string[] }, (string | null)[]];
  names: [{ query: string; limit: number }, { path: string; link: string }[]];
  mentions: [{ path: string }, { mentions: Mention[]; lines: number }];
  peek: [{ link: string }, { path: string; text: string; linked: number } | null];
  move: [{ from: string; to: string | null }, { path: string; changed: string[] }];
  addPicture: [{ path: string; data: string }, null];
  missingFolder: [Record<never, never>, string | null];
  webPage: [{ address: string }, WebPage | null];
  putOnline: [{ card: { key: string; title: string; blocks: object[]; cover: string } }, string];
  takeOffline: [{ address: string; key: string }, null];
  askSite: [{ method: "PUT" | "POST" | "DELETE"; place: string; body: object }, unknown];
  shared: [Record<never, never>, unknown[]];
  keepShared: [{ id: string; shared: object }, null];
  forgetShared: [{ id: string }, null];
  settings: [Record<never, never>, Settings];
  changeSettings: [{ settings: Settings }, null];
};

/** What the window knew before it asked, by the call's name and path. Each answer is used once. */
const first = (globalThis as { firstAnswers?: Record<string, unknown> }).firstAnswers ?? {};

const troubled: (() => void)[] = [];

/** Hears when the engine could not do something. */
export function onTrouble(listener: () => void): void {
  troubled.push(listener);
}

/** Asks the engine. */
export async function engine<Name extends keyof Calls>(name: Name, args: Calls[Name][0]): Promise<Calls[Name][1]> {
  const known = "path" in args ? `${name} ${args.path}` : name;
  if (known in first) {
    const answer = first[known];
    delete first[known];
    return answer as Calls[Name][1];
  }
  try {
    return await ask({ call: name, ...args });
  } catch (error) {
    for (const listener of troubled) listener();
    throw error;
  }
}

/** In a plain browser the call goes to `tools/serve.rs`. */
async function ask<Answer>(call: object): Promise<Answer> {
  if (isTauri()) return invoke("call", { call });
  const response = await fetch("/call", { method: "POST", body: JSON.stringify(call) });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

/** Where the window gets the bytes of a picture. */
export function pictureAddress(wanted: string): string {
  return isTauri() ? convertFileSrc(wanted, "note") : `/picture/${encodeURIComponent(wanted)}`;
}

/** Opens a web address in the person's browser. */
export async function openOutside(address: string): Promise<void> {
  if (isTauri()) await invoke("open_outside", { address });
  else open(address, "_blank", "noopener");
}

const onComputer = isTauri() && !/iPhone|iPad|Android/.test(navigator.userAgent);

/** Lets the person pick markdown files, wherever they are. */
export const chooseFiles = onComputer ? () => invoke<string[]>("choose_files") : undefined;

/** Only a computer lets the person choose where notes are. The app starts again with the new folder. */
export const chooseFolder = onComputer ? () => invoke("choose_folder") : undefined;

/** A version to get, with what is new in it. Without `changes` this app is the new one. */
export type News = { version: string; changes: string[] | null };

/** Only the Mac app gets new versions by itself. The one that is `known` is no news. */
export async function versionNews(known: string | null): Promise<News | null> {
  if (isTauri()) return /Mac/.test(navigator.platform) ? invoke("version_news", { known }) : null;
  const response = await fetch(`/version-news?known=${known}`);
  return response.ok ? response.json() : null;
}

/** Puts the newest version in the place of this one, and starts it. */
export async function update(): Promise<void> {
  if (isTauri()) return invoke("update");
  if (!(await fetch("/update", { method: "POST" })).ok) throw new Error("no update");
}

/** On a Mac the system's own tools copy and save. Elsewhere the browser does. */
const onMac = isTauri() && /Mac/.test(navigator.platform);

/** Puts a card where Paste finds it: its picture, and its words for a place that takes only words. */
export async function copyCard(png: Promise<Blob>, words: string): Promise<void> {
  const said = new Blob([words], { type: "text/plain" });
  // the size of the words tells where the picture begins
  if (onMac) await invoke("copy_card", await new Blob([said, await png]).arrayBuffer(), { headers: { words: `${said.size}` } });
  else await navigator.clipboard.write([new ClipboardItem({ "image/png": png, ...(words && { "text/plain": said }) })]);
}

/** Puts the address of a card where Paste finds it. */
export async function copyLink(address: string): Promise<void> {
  if (onMac) await invoke("copy_link", { address });
  else await navigator.clipboard.writeText(address);
}

/** Saves pictures among the downloads and never over another file. Returns where the first one is, if that can be shown. */
export async function savePictures(name: string, pngs: Blob[]): Promise<string | null> {
  let first: string | null = null;
  for (const [index, png] of pngs.entries()) {
    const own = pngs.length > 1 ? `${name} ${index + 1}` : name;
    if (onMac) {
      const path = await invoke<string>("save_picture", await png.arrayBuffer(), { headers: { name: encodeURIComponent(own) } });
      first ??= path;
      continue;
    }
    const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(png), download: `${own}.png` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }
  return first;
}

/** Shows a saved picture in its folder. */
export async function showSaved(path: string): Promise<void> {
  await invoke("show_saved", { path });
}

/** Tells which notes changed on the disk without us. Returns how to stop. */
export function onChangedOutside(tell: (paths: string[]) => void): () => void {
  if (isTauri()) {
    const listening = listen<string[]>("changed", (event) => tell(event.payload));
    return () => void listening.then((stop) => stop());
  }
  const hear = (event: Event) => tell((event as CustomEvent<string[]>).detail);
  addEventListener("changed-outside", hear);
  return () => removeEventListener("changed-outside", hear);
}

/** Someone opened files with this app, or clicked on a shared page to keep a card. Tells their paths and its address, also when that is what started the app. */
export function onWanted(tell: (wanted: string[]) => void): void {
  if (!onMac) return void addEventListener("wanted", (event) => tell((event as CustomEvent<string[]>).detail));
  const ask = async () => tell(await invoke<string[]>("wanted"));
  void listen("wanted", ask).then(ask);
}

/** Someone picked a command in the menu of the computer. */
export function onMenu(run: (command: string) => void): void {
  if (isTauri()) void listen<string>("command", (event) => run(event.payload));
}

/** Tells whether the window of the app fills the screen, now and each time that changes. */
export function onFullScreen(tell: (full: boolean) => void): void {
  const ask = async () => tell(await getCurrentWindow().isFullscreen());
  void ask();
  void getCurrentWindow().onResized(ask);
}

/** The app is about to close: send what is not sent yet, then answer. */
export function onLeaving(prepare: () => Promise<unknown>): void {
  if (isTauri()) void listen("leaving", () => void prepare().finally(() => invoke("leave")));
}
