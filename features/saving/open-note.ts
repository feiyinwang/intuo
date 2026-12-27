import { ChangeSet, Text } from "@codemirror/state";
import { engine, type Change, type Typed } from "../engine-link/link.ts";

const KEEP_AFTER = 50;
const SAVE_AFTER_QUIET = 400;
const SAVE_AT_LATEST = 3000;
const RETRY_AFTER = 1000;

type Listener = (changes: ChangeSet) => void;

const open = new Map<string, Promise<OpenNote>>();

/** The one copy of a note that every pane showing it shares. */
export function openNote(path: string): Promise<OpenNote> {
  let note = open.get(path);
  if (!note) {
    note = engine("open", { path }).then(
      (opened) => new OpenNote(path, Text.of(opened.text.split("\n")), opened.writable),
    );
    note.catch(() => open.delete(path));
    open.set(path, note);
  }
  return note;
}

/** After its file moved, a note is read again when asked for. */
export function forget(path: string): void {
  open.delete(path);
}

export async function openNotes(): Promise<OpenNote[]> {
  const all = await Promise.allSettled(open.values());
  return all.flatMap((one) => (one.status === "fulfilled" ? [one.value] : []));
}

export class OpenNote {
  readonly path: string;
  readonly writable: boolean;
  text: Text;
  /** Why the last save failed, for the notice. */
  onTrouble: (error: unknown) => void = () => {};
  onGone: () => void = () => {};
  /** From the text the engine has to the text here. */
  private unsent: ChangeSet;
  private unsaved = false;
  private leaving = false;
  private firstUnsaved = 0;
  private lastEdit = 0;
  private working: Promise<void> | undefined;
  private listeners = new Set<Listener>();

  constructor(path: string, text: Text, writable: boolean) {
    this.path = path;
    this.text = text;
    this.unsent = ChangeSet.empty(text.length);
    this.writable = writable;
  }

  /** Hears of every change it did not make itself. Returns how to stop. */
  listen(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  change(changes: ChangeSet, by?: Listener): void {
    this.text = changes.apply(this.text);
    this.unsent = this.unsent.compose(changes);
    for (const listener of this.listeners) if (listener !== by) listener(changes);
    this.lastEdit = performance.now();
    if (!this.unsaved) this.firstUnsaved = this.lastEdit;
    this.unsaved = true;
    this.working ??= this.work(this.saveWhenQuiet());
  }

  /** Joins what changed on the disk. */
  refresh(): Promise<void> {
    this.working ??= this.work(this.save());
    return this.working;
  }

  /** Resolves once the engine has every word up to now. */
  async settled(): Promise<void> {
    while (this.unsaved || this.working) await (this.working ?? this.refresh());
  }

  /** Hands the engine every word at once. It writes them even if the window is gone. */
  async keepNow(): Promise<void> {
    this.leaving = true;
    await this.working;
    await this.keep();
  }

  private async work(work: Promise<void>): Promise<void> {
    try {
      await work;
    } finally {
      this.working = undefined;
    }
  }

  /** One request at a time, so the engine gets the text in the order it was typed. */
  private async saveWhenQuiet(): Promise<void> {
    while (this.unsaved && !this.leaving) {
      await pause(KEEP_AFTER);
      const now = performance.now();
      const due = now - this.lastEdit > SAVE_AFTER_QUIET || now - this.firstUnsaved > SAVE_AT_LATEST;
      try {
        if (due) await this.save();
        else await this.keep();
      } catch (error) {
        this.onTrouble(error);
        await pause(RETRY_AFTER);
      }
    }
  }

  private async keep(): Promise<void> {
    if (this.unsent.empty) return;
    await this.send((typed) => engine("keep", { path: this.path, typed }));
  }

  private async save(): Promise<void> {
    this.unsaved = false;
    try {
      const answer = await this.send((typed) => engine("save", { path: this.path, typed }));
      this.firstUnsaved = performance.now();
      if (answer.changes.length) this.receive(answer.changes);
      if (answer.gone) this.onGone();
    } catch (error) {
      this.unsaved = true;
      throw error;
    }
  }

  private async send<Answer>(request: (typed: Typed) => Promise<Answer>): Promise<Answer> {
    const sent = this.unsent;
    this.unsent = ChangeSet.empty(this.text.length);
    try {
      return await request({ changes: listed(sent), length: sent.newLength });
    } catch (error) {
      this.unsent = sent.compose(this.unsent);
      throw error;
    }
  }

  /** What the disk had, put into the text here around the words typed since. */
  private receive(fromDisk: Change[]): void {
    const joined = ChangeSet.of(fromDisk, this.unsent.length);
    const here = joined.map(this.unsent);
    this.unsent = this.unsent.map(joined, true);
    this.text = here.apply(this.text);
    for (const listener of this.listeners) listener(here);
  }
}

function listed(changes: ChangeSet): Change[] {
  const list: Change[] = [];
  changes.iterChanges((from, to, _start, _end, insert) => list.push({ from, to, insert: insert.toString() }));
  return list;
}

function pause(time: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, time));
}
