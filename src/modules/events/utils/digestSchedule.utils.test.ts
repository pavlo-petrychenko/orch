import { describe, expect, test } from "bun:test";

import {
  digestPlan,
  lastStruckDay,
  localDay,
  localTimeOn,
  nextDay,
} from "./digestSchedule.utils.ts";

const HOUR = 3_600_000;
const KYIV_WINTER = 2 * HOUR;

describe("local days and times", () => {
  test("the day follows the local clock, not UTC", () => {
    const lateEvening = Date.UTC(2026, 11, 7, 22, 30);

    expect(localDay(lateEvening, 0)).toBe("2026-12-07");
    expect(localDay(lateEvening, KYIV_WINTER)).toBe("2026-12-08");
    expect(localDay(lateEvening, -5 * HOUR)).toBe("2026-12-07");
  });

  test("09:00 local is 07:00 UTC two hours east of Greenwich", () => {
    expect(localTimeOn("2026-12-08", "09:00", KYIV_WINTER)).toBe(
      Date.UTC(2026, 11, 8, 7, 0),
    );
    expect(localTimeOn("2026-12-08", "00:00", 0)).toBe(Date.UTC(2026, 11, 8, 0, 0));
    expect(localTimeOn("2026-12-08", "23:59", -5 * HOUR)).toBe(
      Date.UTC(2026, 11, 9, 4, 59),
    );
  });

  test("the day after rolls over months and years", () => {
    expect([nextDay("2026-12-31"), nextDay("2026-02-28"), nextDay("2028-02-28")]).toEqual(
      ["2027-01-01", "2026-03-01", "2028-02-29"],
    );
  });
});

describe("which digest is next", () => {
  const morning = Date.UTC(2026, 11, 7, 6, 0);

  test("before the time, today's is next and not yet due", () => {
    const plan = digestPlan(morning, 0, "09:00", "2026-12-06");

    expect(plan).toEqual({ day: "2026-12-07", dueAt: Date.UTC(2026, 11, 7, 9, 0) });
    expect(plan.dueAt > morning).toBe(true);
  });

  test("after the time and not yet sent, today's is due now: a daemon that was down catches up once", () => {
    const afternoon = Date.UTC(2026, 11, 7, 14, 0);

    const plan = digestPlan(afternoon, 0, "09:00", "2026-12-06");

    expect(plan.day).toBe("2026-12-07");
    expect(plan.dueAt <= afternoon).toBe(true);
  });

  test("once today's went out, the next is tomorrow's", () => {
    const afternoon = Date.UTC(2026, 11, 7, 14, 0);

    expect(digestPlan(afternoon, 0, "09:00", "2026-12-07")).toEqual({
      day: "2026-12-08",
      dueAt: Date.UTC(2026, 11, 8, 9, 0),
    });
  });
});

describe("the start of a daemon with no digest on record", () => {
  test("it counts today as done when 09:00 has struck, yesterday when it has not", () => {
    expect(lastStruckDay(Date.UTC(2026, 11, 7, 22, 0), 0, "09:00")).toBe("2026-12-07");
    expect(lastStruckDay(Date.UTC(2026, 11, 7, 6, 0), 0, "09:00")).toBe("2026-12-06");
    expect(lastStruckDay(Date.UTC(2026, 11, 1, 6, 0), 0, "09:00")).toBe("2026-11-30");
  });
});
