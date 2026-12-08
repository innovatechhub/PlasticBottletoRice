// Date ranges and buckets for the dashboard's Activity charts. Pure functions: no data writes.
import { formatDate, toDate } from "../utils/format";

const DAY_MS = 24 * 60 * 60 * 1000;
// Longer than this, bars are grouped by week so a long range stays readable.
export const MAX_DAILY_DAYS = 92;
export const DEFAULT_RANGE = "14d";

export const RANGES = [
  { value: "7d", label: "7 days", days: 7 },
  { value: "14d", label: "14 days", days: 14 },
  { value: "30d", label: "30 days", days: 30 },
  { value: "90d", label: "90 days", days: 90 },
  { value: "custom", label: "Custom" },
];

export const dayKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export const startOfDay = (value) => {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
};

const addDays = (date, days) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

// "2026-11-03" as local midnight; null when it isn't a real date.
export function parseDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return null;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) || dayKey(date) !== value ? null : date;
}

// The range the URL asks for, as inclusive local days ending no later than today.
export function resolveRange(params, now = Date.now()) {
  const today = startOfDay(now);
  const requested = params.get("range");
  const preset = RANGES.find((range) => range.value === requested) || RANGES.find((r) => r.value === DEFAULT_RANGE);

  if (preset.value !== "custom") {
    return { key: preset.value, from: addDays(today, -(preset.days - 1)), to: today };
  }

  let from = parseDay(params.get("from")) || addDays(today, -13);
  let to = parseDay(params.get("to")) || today;
  if (from > to) [from, to] = [to, from];
  // Nothing has happened after today.
  if (to > today) to = today;
  if (from > to) from = to;
  return { key: "custom", from, to };
}

export const rangeLength = (from, to) => Math.round((startOfDay(to) - startOfDay(from)) / DAY_MS) + 1;

// Monday of the date's week.
const weekStart = (date) => addDays(startOfDay(date), -((date.getDay() + 6) % 7));

// Bottles saved and rice redeemed per day (or per week for long ranges) from the log.
export function activitySeries(transactions, from, to) {
  const weekly = rangeLength(from, to) > MAX_DAILY_DAYS;
  const first = startOfDay(from);
  const last = startOfDay(to);
  const buckets = [];
  const index = new Map();

  for (let cursor = weekly ? weekStart(first) : first; cursor <= last; cursor = addDays(cursor, weekly ? 7 : 1)) {
    index.set(dayKey(cursor), buckets.length);
    buckets.push({
      key: dayKey(cursor),
      label: cursor.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      longLabel: weekly ? `Week of ${formatDate(cursor)}` : formatDate(cursor),
      bottles: 0,
      riceKg: 0,
    });
  }

  transactions.forEach((tx) => {
    const date = toDate(tx.timestamp);
    if (!date) return;
    const day = startOfDay(date);
    if (day < first || day > last) return;
    const slot = index.get(dayKey(weekly ? weekStart(day) : day));
    if (slot === undefined) return;
    if (tx.type === "bottle") buckets[slot].bottles += Number(tx.bottleDelta ?? tx.amount) || 0;
    if (tx.type === "redeem" && tx.status !== "declined") {
      buckets[slot].riceKg += Math.abs(Number(tx.riceDeltaKg) || 0);
    }
  });

  const totals = buckets.reduce(
    (sum, bucket) => ({ bottles: sum.bottles + bucket.bottles, riceKg: sum.riceKg + bucket.riceKg }),
    { bottles: 0, riceKg: 0 }
  );
  return { buckets, weekly, totals };
}
