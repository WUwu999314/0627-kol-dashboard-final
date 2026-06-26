import { format } from "date-fns";
import type { KpiComparison } from "@/lib/types";

export function formatNumber(value: number | null | undefined, maximumFractionDigits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits,
  }).format(value);
}

export function formatCompact(value: number | null | undefined, maximumFractionDigits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits,
  }).format(value);
}

export function formatCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatMetricValue(
  value: number | null | undefined,
  kind: KpiComparison["format"] = "number",
): string {
  if (kind === "compact") return formatCompact(value);
  if (kind === "percent") return formatPercent(value);
  if (kind === "currency") return formatCurrency(value);
  if (kind === "score") return formatCompact(value);
  return formatNumber(value);
}

export function formatChange(value: number | null | undefined, kind: KpiComparison["format"]): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : "";
  if (kind === "percent") return `${sign}${formatPercent(value)}`;
  if (kind === "currency") return `${sign}${formatCurrency(value)}`;
  if (kind === "compact" || kind === "score") return `${sign}${formatCompact(value)}`;
  return `${sign}${formatNumber(value)}`;
}

export function changeTone(comparison: Pick<KpiComparison, "direction" | "positiveIsGood">): string {
  if (comparison.direction === "na" || comparison.direction === "flat") {
    return "text-slate-500 dark:text-slate-400";
  }
  const good =
    (comparison.direction === "up" && comparison.positiveIsGood) ||
    (comparison.direction === "down" && !comparison.positiveIsGood);
  return good ? "text-emerald-600 dark:text-emerald-300" : "text-rose-600 dark:text-rose-300";
}

export function formatDateTime(date: Date | null | undefined): string {
  if (!date) return "N/A";
  return format(date, "MMM d, yyyy HH:mm");
}

export function formatDateOnly(date: Date | null | undefined): string {
  if (!date) return "N/A";
  return format(date, "yyyy-MM-dd");
}

export function formatCnCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "暂无数据";
  if (Math.abs(value) >= 100_000_000) return `${(value / 100_000_000).toFixed(1)}亿`;
  if (Math.abs(value) >= 10_000) return `${(value / 10_000).toFixed(1)}万`;
  return formatNumber(value);
}

export function safeTitle(title: string, fallback = "Untitled content"): string {
  return title.trim() || fallback;
}
