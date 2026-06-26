import {
  addDays,
  differenceInCalendarDays,
  endOfDay,
  endOfMonth,
  format,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
} from "date-fns";
import type { PeriodPreset, PeriodRange } from "@/lib/types";

export function toDateInputValue(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

export function parseDateInput(value: string, fallback: Date): Date {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return fallback;
  const [, year, month, day] = match;
  const parsed = new Date(Number(year), Number(month) - 1, Number(day));
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function range(label: string, start: Date, end: Date): PeriodRange {
  return {
    label,
    start: startOfDay(start),
    end: endOfDay(end),
  };
}

function sameLengthPrevious(current: PeriodRange, label: string): PeriodRange {
  const days = differenceInCalendarDays(current.end, current.start);
  const previousEnd = subDays(current.start, 1);
  const previousStart = subDays(previousEnd, days);
  return range(label, previousStart, previousEnd);
}

export function makePresetPeriods(
  preset: PeriodPreset,
  latestDate: Date | null,
): { current: PeriodRange; previous: PeriodRange } {
  const latest = latestDate ?? new Date();

  if (preset === "week") {
    const current = range("Current week", startOfWeek(latest, { weekStartsOn: 1 }), latest);
    return {
      current,
      previous: sameLengthPrevious(current, "Previous week"),
    };
  }

  if (preset === "month") {
    const current = range("Current month", startOfMonth(latest), latest);
    const days = differenceInCalendarDays(current.end, current.start);
    const previousStart = startOfMonth(subMonths(latest, 1));
    const previousEnd = new Date(
      Math.min(addDays(previousStart, days).getTime(), endOfMonth(previousStart).getTime()),
    );
    return {
      current,
      previous: range("Previous month", previousStart, previousEnd),
    };
  }

  const current = range("Current bi-week", subDays(latest, 13), latest);
  return {
    current,
    previous: sameLengthPrevious(current, "Previous bi-week"),
  };
}

export function setRangeDates(label: string, startValue: string, endValue: string, fallback: PeriodRange) {
  const start = parseDateInput(startValue, fallback.start);
  const end = parseDateInput(endValue, fallback.end);
  return range(label, start <= end ? start : end, start <= end ? end : start);
}

export function formatPeriod(rangeValue: PeriodRange): string {
  return `${format(rangeValue.start, "MMM d, yyyy")} - ${format(rangeValue.end, "MMM d, yyyy")}`;
}
