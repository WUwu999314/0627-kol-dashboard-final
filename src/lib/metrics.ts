import {
  addDays,
  differenceInCalendarDays,
  endOfDay,
  format,
  startOfDay,
  startOfWeek,
} from "date-fns";
import type {
  FilterState,
  GroupSummary,
  KOLRecord,
  KpiComparison,
  KpiSnapshot,
  PeriodRange,
  TrendPoint,
} from "@/lib/types";

const KPI_DEFINITIONS: Array<{
  key: keyof KpiSnapshot;
  label: string;
  format: KpiComparison["format"];
  positiveIsGood?: boolean;
}> = [
  { key: "contentCount", label: "Published Videos / Posts", format: "number" },
  { key: "uniqueContentCount", label: "Unique Content", format: "number" },
  { key: "totalViews", label: "Total Views", format: "compact" },
  { key: "totalPlayCount", label: "Total Play Count", format: "compact" },
  { key: "averageViews", label: "Avg Views / Content", format: "compact" },
  { key: "medianViews", label: "Median Views / Content", format: "compact" },
  { key: "totalLikes", label: "Total Likes", format: "compact" },
  { key: "totalComments", label: "Total Comments", format: "compact" },
  { key: "totalSaves", label: "Total Saves", format: "compact" },
  { key: "totalEngagement", label: "Total Engagement", format: "compact" },
  { key: "totalInteraction", label: "Total Interaction", format: "compact" },
  { key: "averageEr", label: "Average Engagement Rate", format: "percent" },
  { key: "averageCpm", label: "Average CPM", format: "currency", positiveIsGood: false },
  { key: "activeCreators", label: "Active Creators", format: "number" },
  { key: "productsCovered", label: "Products Covered", format: "number" },
  { key: "platformsCovered", label: "Platforms Covered", format: "number" },
  { key: "formatsCovered", label: "Formats Covered", format: "number" },
  { key: "impactScore", label: "Content Impact Score", format: "score" },
];

export function isInPeriod(record: KOLRecord, period: PeriodRange): boolean {
  if (!record.publishedAt) return false;
  const timestamp = record.publishedAt.getTime();
  return timestamp >= startOfDay(period.start).getTime() && timestamp <= endOfDay(period.end).getTime();
}

export function applyFilters(
  records: KOLRecord[],
  filters: FilterState,
  period?: PeriodRange,
): KOLRecord[] {
  return records.filter((record) => {
    if (period && !isInPeriod(record, period)) return false;
    if (filters.platform !== "all" && record.platform !== filters.platform) return false;
    if (filters.product !== "all" && record.product !== filters.product) return false;
    if (filters.format !== "all" && record.contentFormat !== filters.format) return false;
    if (filters.owner !== "all" && record.owner !== filters.owner) return false;
    if (filters.authorizedStatus !== "all" && record.authorizedStatus !== filters.authorizedStatus) {
      return false;
    }
    if (filters.updatedStatus !== "all" && record.updatedStatus !== filters.updatedStatus) return false;
    if (filters.creator !== "all" && record.creatorName !== filters.creator) return false;
    if (filters.viewData === "has" && !record.hasViewData) return false;
    if (filters.viewData === "missing" && record.hasViewData) return false;
    return true;
  });
}

function uniqueCount(values: string[]): number {
  return new Set(values.filter((value) => value && value !== "Unknown")).size;
}

function nullableSum(values: Array<number | null>): number | null {
  const valid = values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (!valid.length) return null;
  return valid.reduce((sum, value) => sum + value, 0);
}

function average(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

export function summarize(records: KOLRecord[]): KpiSnapshot {
  const viewRecords = records.filter((record) => record.resolvedViews !== null && record.resolvedViews > 0);
  const resolvedViews = viewRecords.map((record) => record.resolvedViews ?? 0);
  const totalViews = nullableSum(records.map((record) => record.resolvedViews));
  const totalPlayCount = nullableSum(records.map((record) => record.playCount));
  const engagementWithViews = viewRecords.reduce((sum, record) => sum + record.engagement, 0);
  const viewsForEr = viewRecords.reduce((sum, record) => sum + (record.resolvedViews ?? 0), 0);
  const cpmValues = records
    .map((record) => record.cpm)
    .filter((value): value is number => value !== null && Number.isFinite(value));

  return {
    contentCount: records.length,
    uniqueContentCount: uniqueCount(records.map((record) => record.contentKey)),
    activeCreators: uniqueCount(records.map((record) => record.creatorName)),
    productsCovered: uniqueCount(records.map((record) => record.product)),
    platformsCovered: uniqueCount(records.map((record) => record.platform)),
    formatsCovered: uniqueCount(records.map((record) => record.contentFormat)),
    totalViews,
    totalPlayCount,
    averageViews: average(resolvedViews),
    medianViews: median(resolvedViews),
    totalLikes: records.reduce((sum, record) => sum + record.likes, 0),
    totalComments: records.reduce((sum, record) => sum + record.comments, 0),
    totalSaves: records.reduce((sum, record) => sum + record.saves, 0),
    totalEngagement: records.reduce((sum, record) => sum + record.engagement, 0),
    totalInteraction: records.reduce((sum, record) => sum + record.totalInteraction, 0),
    averageEr: viewsForEr > 0 ? engagementWithViews / viewsForEr : null,
    averageCpm: average(cpmValues),
    impactScore: records.reduce((sum, record) => sum + record.impactScore, 0),
    noViewDataCount: records.filter((record) => !record.hasViewData).length,
  };
}

function compareValue(
  current: number | null,
  previous: number | null,
): Pick<KpiComparison, "change" | "changePct" | "direction"> {
  if (current === null || previous === null) {
    return { change: null, changePct: null, direction: "na" };
  }
  const change = current - previous;
  const direction = Math.abs(change) < 0.000001 ? "flat" : change > 0 ? "up" : "down";
  return {
    change,
    changePct: previous === 0 ? null : change / previous,
    direction,
  };
}

export function compareSnapshots(current: KpiSnapshot, previous: KpiSnapshot): KpiComparison[] {
  return KPI_DEFINITIONS.map((definition) => {
    const currentValue = current[definition.key] as number | null;
    const previousValue = previous[definition.key] as number | null;
    return {
      ...definition,
      current: currentValue,
      previous: previousValue,
      positiveIsGood: definition.positiveIsGood ?? true,
      ...compareValue(currentValue, previousValue),
    };
  });
}

function metricForShare(summaryValue: KpiSnapshot, shareMetric: ShareMetric): number | null {
  if (shareMetric === "engagement") return summaryValue.totalEngagement;
  if (shareMetric === "interaction") return summaryValue.totalInteraction;
  if (shareMetric === "content") return summaryValue.contentCount;
  if (shareMetric === "impact") return summaryValue.impactScore;
  return summaryValue.totalViews;
}

export type ShareMetric = "views" | "engagement" | "interaction" | "content" | "impact";

export function getMetricValue(summaryValue: GroupSummary, metric: ShareMetric): number | null {
  if (metric === "engagement") return summaryValue.engagement;
  if (metric === "interaction") return summaryValue.totalInteraction;
  if (metric === "content") return summaryValue.contentCount;
  if (metric === "impact") return summaryValue.impactScore;
  return summaryValue.totalViews;
}

export function groupSummaries(
  records: KOLRecord[],
  getName: (record: KOLRecord) => string,
  shareMetric: ShareMetric = "views",
): GroupSummary[] {
  const groups = new Map<string, KOLRecord[]>();
  for (const record of records) {
    const name = getName(record) || "Unknown";
    groups.set(name, [...(groups.get(name) ?? []), record]);
  }

  const total = metricForShare(summarize(records), shareMetric);
  return Array.from(groups.entries())
    .map(([name, groupRecords]) => {
      const snapshot = summarize(groupRecords);
      const value = metricForShare(snapshot, shareMetric);
      return {
        name,
        contentCount: snapshot.contentCount,
        totalViews: snapshot.totalViews,
        totalPlayCount: snapshot.totalPlayCount,
        likes: snapshot.totalLikes,
        comments: snapshot.totalComments,
        saves: snapshot.totalSaves,
        engagement: snapshot.totalEngagement,
        totalInteraction: snapshot.totalInteraction,
        averageViews: snapshot.averageViews,
        averageEr: snapshot.averageEr,
        averageCpm: snapshot.averageCpm,
        impactScore: snapshot.impactScore,
        share: total && value !== null ? value / total : null,
      };
    })
    .sort((a, b) => (getMetricValue(b, shareMetric) ?? -1) - (getMetricValue(a, shareMetric) ?? -1));
}

export function compareGroups(
  current: GroupSummary[],
  previous: GroupSummary[],
  metric: ShareMetric,
): GroupSummary[] {
  const previousByName = new Map(previous.map((summaryValue) => [summaryValue.name, summaryValue]));
  return current
    .map((summaryValue) => {
      const currentValue = getMetricValue(summaryValue, metric);
      const previousValue = previousByName.has(summaryValue.name)
        ? getMetricValue(previousByName.get(summaryValue.name) as GroupSummary, metric)
        : null;
      const comparison = compareValue(currentValue, previousValue);
      return {
        ...summaryValue,
        previousValue,
        change: comparison.change,
        changePct: comparison.changePct,
      };
    })
    .sort((a, b) => (b.change ?? Number.NEGATIVE_INFINITY) - (a.change ?? Number.NEGATIVE_INFINITY));
}

function bucketDate(date: Date, useWeek: boolean): Date {
  return useWeek ? startOfWeek(date, { weekStartsOn: 1 }) : startOfDay(date);
}

export function buildTrend(records: KOLRecord[], period: PeriodRange): TrendPoint[] {
  const days = Math.max(0, differenceInCalendarDays(period.end, period.start));
  const useWeek = days > 45;
  const buckets = new Map<string, KOLRecord[]>();

  if (!useWeek) {
    for (let date = startOfDay(period.start); date <= period.end; date = addDays(date, 1)) {
      const key = format(date, "yyyy-MM-dd");
      buckets.set(key, []);
    }
  }

  for (const record of records) {
    if (!record.publishedAt) continue;
    const date = bucketDate(record.publishedAt, useWeek);
    const key = format(date, "yyyy-MM-dd");
    buckets.set(key, [...(buckets.get(key) ?? []), record]);
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, bucketRecords]) => {
      const snapshot = summarize(bucketRecords);
      return {
        date,
        label: useWeek ? `Wk ${format(new Date(`${date}T00:00:00`), "MMM d")}` : format(new Date(`${date}T00:00:00`), "MMM d"),
        views: snapshot.totalViews ?? 0,
        engagement: snapshot.totalEngagement,
        interaction: snapshot.totalInteraction,
        contentCount: snapshot.contentCount,
        er: snapshot.averageEr,
      };
    });
}

export function topContent(records: KOLRecord[], metric: keyof KOLRecord, limit: number): KOLRecord[] {
  return [...records]
    .sort((a, b) => {
      const bValue = typeof b[metric] === "number" ? (b[metric] as number) : -1;
      const aValue = typeof a[metric] === "number" ? (a[metric] as number) : -1;
      return bValue - aValue;
    })
    .slice(0, limit);
}
