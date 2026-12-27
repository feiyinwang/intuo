import assert from "node:assert/strict";
import { test } from "node:test";
import { dayOf, monday, dayName, periodName } from "./dates.ts";

test("names every period", () => {
  const date = new Date(2026, 11, 27);
  assert.equal(periodName("day", date), "2026-12-27");
  assert.equal(periodName("week", date), "2026-W52");
  assert.equal(periodName("month", date), "2026-12");
  assert.equal(periodName("quarter", date), "2026-Q4");
  assert.equal(periodName("year", date), "2026");
});

test("a week at the turn of the year belongs to the year of its Thursday", () => {
  assert.equal(periodName("week", new Date(2027, 0, 3)), "2026-W53");
  assert.equal(periodName("week", new Date(2027, 0, 4)), "2027-W01");
  assert.equal(periodName("week", new Date(2024, 11, 30)), "2025-W01");
});

test("a day is the local one, also just after midnight", () => {
  assert.equal(dayName(new Date(2026, 11, 27, 0, 1)), "2026-12-27");
  assert.equal(dayName(monday(new Date(2026, 11, 27, 23, 59))), "2026-12-21");
});

test("reads a day from a title", () => {
  assert.equal(dayName(dayOf("2026-02-28")!), "2026-02-28");
  assert.equal(dayOf("2026-02-30"), undefined);
  assert.equal(dayOf("2026-02"), undefined);
});
