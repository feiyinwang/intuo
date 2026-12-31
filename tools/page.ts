import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type Browser, chromium, type Locator, type Page } from "playwright-core";

const ROOT = join(import.meta.dirname, "..");

export type App = {
  page: Page;
  browser: Browser;
  /** The text of the open notes, without the box. */
  text: Locator;
  lines: Locator;
  /** Cards that can be used, not the picture of the note behind an open one. */
  cards: Locator;
  read(path: string): string;
  /** Where a note is on the disk. */
  file(path: string): string;
  /** Changes a file like another app would. */
  writeOutside(path: string, text: string): Promise<void>;
  start(address?: string): Promise<void>;
  /** Ends the engine at once, like a crash. */
  crash(): Promise<void>;
  /** Fails when the page had an error of its own. */
  close(): Promise<void>;
};

/** Waits until something is there and has stopped moving, so that a click meets it. */
export async function atRest(one: Locator): Promise<void> {
  await one.evaluate((one) => Promise.all(one.getAnimations().map((moving) => moving.finished)));
}

/** Where something is, once it has stood still for a few pictures. A plain `boundingBox` also answers while it is being laid out or drawn anew. */
export async function placeOf(one: Locator): Promise<DOMRect> {
  for (;;) {
    await one.waitFor();
    const found: DOMRect | null = await one.evaluate(async (one) => {
      let place = one.getBoundingClientRect();
      for (let still = 0; still < 6; ) {
        await new Promise(requestAnimationFrame);
        const now = one.getBoundingClientRect();
        still = now.x === place.x && now.y === place.y ? still + 1 : 0;
        place = now;
      }
      return one.isConnected ? place.toJSON() : null;
    });
    if (found) return found;
  }
}

/** The real interface and engine in a browser of their own, on invented notes or on a folder that is only a copy. */
export async function launch(notes: Record<string, string> | string, size = { width: 1200, height: 800 }): Promise<App> {
  const folder = mkdtempSync(join(tmpdir(), "intuo-page-"));
  const notesFolder = typeof notes === "string" ? notes : join(folder, "notes");
  const file = (path: string) => join(notesFolder, path);
  mkdirSync(notesFolder, { recursive: true });
  let changed = Date.now() / 1000;
  for (const [path, text] of typeof notes === "string" ? [] : Object.entries(notes)) {
    mkdirSync(dirname(file(path)), { recursive: true });
    writeFileSync(file(path), text);
    // Some lists have the newest note first. Here that is the first one, not the one the disk happens to give.
    utimesSync(file(path), changed, changed--);
  }
  let port = 0;
  const serve = async () => {
    const args = [notesFolder, join(folder, "state"), join(ROOT, "app/dist"), `${port}`];
    const engine = spawn(join(ROOT, "target/release/serve"), args, { stdio: ["ignore", "pipe", "inherit"] });
    port = await new Promise<number>((resolve, reject) => {
      engine.stdout.once("data", (line) => resolve(Number(line)));
      engine.once("exit", () => reject(new Error("the engine did not start")));
    });
    return engine;
  };
  let engine = await serve();
  const browser = await chromium.launch(process.platform === "linux" ? { executablePath: "/usr/bin/google-chrome" } : { channel: "chrome" });
  const page = await browser.newPage({ viewport: size });
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  return {
    page,
    browser,
    text: page.locator(".stage:not(.behind) > .cm-editor .cm-content"),
    cards: page.locator(".stage:not(.behind) .card"),
    lines: page.locator(".stage:not(.behind) > .cm-editor .cm-line"),
    file,
    read: (path) => readFileSync(file(path), "utf8"),
    async writeOutside(path, text) {
      writeFileSync(file(path), text);
      const changed = await fetch(`http://127.0.0.1:${port}/changed`, { method: "POST", body: JSON.stringify([path]) });
      const detail = await changed.json();
      await page.evaluate((detail) => dispatchEvent(new CustomEvent("changed-outside", { detail })), detail);
    },
    async start(address = "/") {
      await page.goto(`http://127.0.0.1:${port}${address}`);
    },
    async crash() {
      const ended = new Promise((resolve) => engine.once("exit", resolve));
      engine.kill("SIGKILL");
      await ended;
      engine = await serve();
    },
    async close() {
      await browser.close();
      engine.kill("SIGKILL");
      rmSync(folder, { recursive: true, force: true });
      if (errors.length) throw new AggregateError(errors, `error on the page: ${errors[0]!.stack}`);
    },
  };
}
