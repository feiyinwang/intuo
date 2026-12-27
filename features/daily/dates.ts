export type Period = "day" | "week" | "month" | "quarter" | "year";

const two = (number: number) => String(number).padStart(2, "0");

/** Dates are the ones on the wall where the person is, never UTC. */
export function dayName(date: Date): string {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

export function monday(date: Date): Date {
  return addDays(date, -((date.getDay() + 6) % 7));
}

/** The ISO week: it belongs to the year its Thursday is in. */
export function week(date: Date): { year: number; number: number } {
  const thursday = addDays(monday(date), 3);
  const year = thursday.getFullYear();
  const day = Date.UTC(year, thursday.getMonth(), thursday.getDate()) - Date.UTC(year, 0, 1);
  return { year, number: Math.floor(day / 86_400_000 / 7) + 1 };
}

export function periodName(period: Period, date: Date): string {
  const year = date.getFullYear();
  switch (period) {
    case "day":
      return dayName(date);
    case "week":
      return `${week(date).year}-W${two(week(date).number)}`;
    case "month":
      return `${year}-${two(date.getMonth() + 1)}`;
    case "quarter":
      return `${year}-Q${Math.floor(date.getMonth() / 3) + 1}`;
    case "year":
      return `${year}`;
  }
}

/** The day a daily note is about. */
export function dayOf(title: string): Date | undefined {
  const found = /^(\d{4})-(\d\d)-(\d\d)$/.exec(title);
  if (!found) return undefined;
  const date = new Date(Number(found[1]), Number(found[2]) - 1, Number(found[3]));
  return dayName(date) === title ? date : undefined;
}
