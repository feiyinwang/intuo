import { engine, type Settings } from "../engine-link/link.ts";

let current: Settings;
let keeping: Promise<void> | undefined;

export async function loadSettings(): Promise<Settings> {
  current = await engine("settings", {});
  return current;
}

export function settings(): Readonly<Settings> {
  return current;
}

export function changeSettings(change: Partial<Settings>): void {
  current = { ...current, ...change };
  keeping ??= keep();
}

/** One at a time, so the last change is the one that stays. */
async function keep(): Promise<void> {
  try {
    for (let kept: Settings | undefined; kept !== current; ) {
      kept = current;
      await engine("changeSettings", { settings: kept });
    }
  } finally {
    keeping = undefined;
  }
}
