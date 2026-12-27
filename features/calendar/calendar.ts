import { addDays, dayName, dayOf, monday, type Period, week } from "../daily/dates.ts";
import { daysWithNotes, showPeriod } from "../daily/daily.ts";
import { el, iconButton } from "../look/dom.ts";
import { titleOf } from "../page/title.ts";

const WEEKS = 6;
const DAYS = 7;

export type Calendar = {
  dom: HTMLElement;
  /** Marks the open day, and looks again at which days have notes. */
  update: (path?: string) => void;
};

export function calendar(): Calendar {
  const dom = el("section", { class: "calendar", ariaLabel: "Calendar" });
  let month = new Date();
  let open: Date | undefined;
  let drawn = 0;

  const opener = (period: Period, date: Date, label: string, name: string) =>
    el("button", { class: name, onclick: (event) => void showPeriod(period, date, event.metaKey || event.ctrlKey) }, label);
  const turn = (months: number) => {
    month = new Date(month.getFullYear(), month.getMonth() + months, 1);
    void draw();
  };

  async function draw(): Promise<void> {
    const draw = ++drawn;
    const first = monday(new Date(month.getFullYear(), month.getMonth(), 1));
    const days = Array.from({ length: WEEKS * DAYS }, (_, index) => addDays(first, index));
    const noted = await daysWithNotes(days);
    if (draw !== drawn) return;
    const today = dayName(new Date());
    const grid = el("div", { class: "calendar-grid" }, el("span"), ...["M", "T", "W", "T", "F", "S", "S"].map((day) => el("span", { class: "calendar-weekday" }, day)));
    days.forEach((day, index) => {
      if (index % DAYS === 0) grid.append(opener("week", day, `${week(day).number}`, "calendar-week"));
      const name = dayName(day);
      const button = opener("day", day, `${day.getDate()}`, "calendar-day");
      button.ariaLabel = day.toLocaleDateString(undefined, { dateStyle: "full" }) + (noted[index] ? ", has a note" : "");
      button.classList.toggle("other-month", day.getMonth() !== month.getMonth());
      button.classList.toggle("has-note", noted[index]);
      button.classList.toggle("today", name === today);
      if (open && name === dayName(open)) button.ariaCurrent = "date";
      grid.append(button);
    });
    const quarter = Math.floor(month.getMonth() / 3) + 1;
    dom.replaceChildren(
      el(
        "header",
        { class: "calendar-head" },
        opener("month", month, month.toLocaleDateString(undefined, { month: "long" }), "calendar-month"),
        opener("quarter", month, `Q${quarter}`, "calendar-part"),
        opener("year", month, `${month.getFullYear()}`, "calendar-part"),
        el("span", { class: "calendar-space" }),
        iconButton("back", "Month before", () => turn(-1)),
        iconButton("forward", "Month after", () => turn(1)),
      ),
      grid,
    );
  }

  return {
    dom,
    update(path) {
      const day = path ? dayOf(titleOf(path)) : undefined;
      if (day && dayName(day) !== (open && dayName(open))) month = day;
      open = day;
      void draw();
    },
  };
}
