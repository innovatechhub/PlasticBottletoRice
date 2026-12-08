import { activitySeries, dayKey, parseDay, resolveRange } from "./activity";

const NOW = new Date("2026-12-08T15:00:00").getTime();
const params = (query) => new URLSearchParams(query);
const days = (range) => Math.round((range.to - range.from) / 86400000) + 1;

describe("resolveRange", () => {
  test("defaults to the last 14 days ending today", () => {
    const range = resolveRange(params(""), NOW);
    expect(range.key).toBe("14d");
    expect(dayKey(range.to)).toBe("2026-12-08");
    expect(dayKey(range.from)).toBe("2026-11-25");
    expect(days(range)).toBe(14);
  });

  test("uses a preset from the URL", () => {
    const range = resolveRange(params("range=30d"), NOW);
    expect(range.key).toBe("30d");
    expect(days(range)).toBe(30);
  });

  test("custom ranges swap reversed dates and never end after today", () => {
    const range = resolveRange(params("range=custom&from=2026-12-20&to=2026-11-01"), NOW);
    expect(dayKey(range.from)).toBe("2026-11-01");
    expect(dayKey(range.to)).toBe("2026-12-08");
  });

  test("ignores dates that don't exist", () => {
    expect(parseDay("2026-02-30")).toBeNull();
    expect(parseDay("yesterday")).toBeNull();
    const range = resolveRange(params("range=custom&from=nope&to=2026-12-01"), NOW);
    expect(dayKey(range.to)).toBe("2026-12-01");
  });
});

describe("activitySeries", () => {
  const tx = (timestamp, extra) => ({ timestamp, type: "bottle", bottleDelta: 2, ...extra });

  test("counts bottles and non-refunded rice per day inside the range only", () => {
    const { buckets, weekly, totals } = activitySeries(
      [
        tx("2026-12-07T09:00:00"),
        tx("2026-12-07T18:00:00", { bottleDelta: 3 }),
        tx("2026-12-08T08:00:00", { type: "redeem", riceDeltaKg: -0.5 }),
        tx("2026-12-08T09:00:00", { type: "redeem", riceDeltaKg: -1, status: "declined" }),
        tx("2026-11-01T09:00:00"),
      ],
      new Date("2026-12-06T00:00:00"),
      new Date("2026-12-08T00:00:00")
    );
    expect(weekly).toBe(false);
    expect(buckets.map((b) => b.bottles)).toEqual([0, 5, 0]);
    expect(buckets.map((b) => b.riceKg)).toEqual([0, 0, 0.5]);
    expect(totals).toEqual({ bottles: 5, riceKg: 0.5 });
  });

  test("groups long ranges by week", () => {
    const { buckets, weekly } = activitySeries(
      [tx("2026-06-03T09:00:00"), tx("2026-06-05T09:00:00")],
      new Date("2026-06-01T00:00:00"),
      new Date("2026-12-08T00:00:00")
    );
    expect(weekly).toBe(true);
    expect(buckets[0].longLabel).toBe("Week of Jun 1, 2026");
    expect(buckets[0].bottles).toBe(4);
    expect(buckets.length).toBeLessThan(30);
  });
});
