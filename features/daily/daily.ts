import { engine } from "../engine-link/link.ts";
import { show } from "../panes/panes.ts";
import { settings } from "../settings/settings.ts";
import { dayName, type Period, periodName } from "./dates.ts";

/** Where the note of a period is, in any folder, or where it will be. */
export async function periodPath(period: Period, date: Date): Promise<string> {
  const name = periodName(period, date);
  const [found] = await engine("find", { names: [name] });
  const folder = settings().dailyFolder;
  return found ?? `${folder && `${folder}/`}${name}.md`;
}

/** Opens the note of a period. A new one is written with its first word. */
export async function showPeriod(period: Period, date: Date, beside = false): Promise<void> {
  await show(await periodPath(period, date), beside);
}

export function showToday(beside = false): Promise<void> {
  return showPeriod("day", new Date(), beside);
}

/** Which of these days have a note. */
export async function daysWithNotes(days: Date[]): Promise<boolean[]> {
  return (await engine("find", { names: days.map(dayName) })).map((path) => path !== null);
}
