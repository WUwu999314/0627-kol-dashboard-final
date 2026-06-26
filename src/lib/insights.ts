import { formatCnCompact, formatCompact, formatNumber, formatPercent } from "@/lib/format";
import { getMetricValue, groupSummaries, type ShareMetric } from "@/lib/metrics";
import type { GroupSummary, KOLRecord, KpiComparison, KpiSnapshot } from "@/lib/types";

export type LeadershipMetric = "views" | "engagement" | "content" | "impact";

export type GrowthCollection = Record<LeadershipMetric, GroupSummary[]>;

export interface GrowthModel {
  product: GrowthCollection;
  platform: GrowthCollection;
  format: GrowthCollection;
}

export interface LeadershipCallout {
  label: "Biggest Win" | "Biggest Risk" | "Biggest Opportunity";
  text: string;
  tone: "good" | "risk" | "opportunity";
}

interface ChangeCandidate {
  dimension: "platform" | "product" | "format";
  metric: LeadershipMetric;
  group: GroupSummary;
}

function findComparison(comparisons: KpiComparison[], key: string): KpiComparison | undefined {
  return comparisons.find((comparison) => comparison.key === key);
}

function signedCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  return `${value > 0 ? "+" : ""}${formatCompact(value)}`;
}

function signedPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "N/A";
  return `${value > 0 ? "+" : ""}${formatPercent(value)}`;
}

function formatMetricValue(value: number | null | undefined, metric: LeadershipMetric): string {
  if (metric === "content") return formatNumber(value);
  return formatCompact(value);
}

function metricName(metric: LeadershipMetric): string {
  if (metric === "views") return "Views";
  if (metric === "engagement") return "Engagement";
  if (metric === "content") return "Content Count";
  return "Impact Score";
}

function metricNameLower(metric: LeadershipMetric): string {
  if (metric === "content") return "content count";
  return metricName(metric).toLowerCase();
}

function dimensionName(dimension: ChangeCandidate["dimension"]): string {
  if (dimension === "platform") return "platform";
  if (dimension === "product") return "product";
  return "content format";
}

function topBy(groups: GroupSummary[], metric: LeadershipMetric): GroupSummary | undefined {
  return [...groups].sort((a, b) => (getMetricValue(b, metric) ?? -1) - (getMetricValue(a, metric) ?? -1))[0];
}

function fastestGrowth(groups: GroupSummary[]): GroupSummary | undefined {
  return groups
    .filter((group) => (group.change ?? 0) > 0 && group.changePct !== null && group.changePct !== undefined)
    .sort((a, b) => (b.changePct ?? 0) - (a.changePct ?? 0))[0];
}

function biggestIncrease(groups: GroupSummary[]): GroupSummary | undefined {
  return groups
    .filter((group) => (group.change ?? 0) > 0)
    .sort((a, b) => (b.change ?? 0) - (a.change ?? 0))[0];
}

function biggestDecline(groups: GroupSummary[]): GroupSummary | undefined {
  return groups
    .filter((group) => (group.change ?? 0) < 0)
    .sort((a, b) => (a.change ?? 0) - (b.change ?? 0))[0];
}

function candidateList(growth: GrowthModel, metric: LeadershipMetric): ChangeCandidate[] {
  return [
    ...growth.platform[metric].map((group) => ({ dimension: "platform" as const, metric, group })),
    ...growth.product[metric].map((group) => ({ dimension: "product" as const, metric, group })),
    ...growth.format[metric].map((group) => ({ dimension: "format" as const, metric, group })),
  ];
}

function biggestCandidateIncrease(growth: GrowthModel, metric: LeadershipMetric): ChangeCandidate | undefined {
  return candidateList(growth, metric)
    .filter((candidate) => (candidate.group.change ?? 0) > 0)
    .sort((a, b) => (b.group.change ?? 0) - (a.group.change ?? 0))[0];
}

function biggestCandidateDecline(growth: GrowthModel, metric: LeadershipMetric): ChangeCandidate | undefined {
  return candidateList(growth, metric)
    .filter((candidate) => (candidate.group.change ?? 0) < 0)
    .sort((a, b) => (a.group.change ?? 0) - (b.group.change ?? 0))[0];
}

function describeContributor(group: GroupSummary | undefined, metric: LeadershipMetric): string {
  if (!group) return "No data";
  return `${group.name}: ${formatMetricValue(getMetricValue(group, metric), metric)} (${formatPercent(group.share, 0)} share)`;
}

function describeFastest(group: GroupSummary | undefined, metric: LeadershipMetric): string {
  if (!group) return `No comparable positive ${metricName(metric)} growth`;
  return `${group.name}: ${signedPercent(group.changePct)} (${signedCompact(group.change)} ${metricName(metric)})`;
}

function describeCandidate(candidate: ChangeCandidate | undefined): string {
  if (!candidate) return "No comparable change";
  return `${candidate.group.name} ${dimensionName(candidate.dimension)} ${metricName(candidate.metric)} ${signedCompact(
    candidate.group.change,
  )} (${signedPercent(candidate.group.changePct)})`;
}

function formatPreviousCurrent(group: GroupSummary, metric: LeadershipMetric): string {
  const current = getMetricValue(group, metric);
  return `${formatMetricValue(group.previousValue ?? null, metric)} to ${formatMetricValue(current, metric)}`;
}

export function generateLeadershipCallouts({ growth }: { growth: GrowthModel }): LeadershipCallout[] {
  const win = biggestCandidateIncrease(growth, "views") ?? biggestCandidateIncrease(growth, "engagement");
  const risk =
    biggestCandidateDecline(growth, "engagement") ??
    biggestCandidateDecline(growth, "views") ??
    biggestCandidateDecline(growth, "content");

  const contentOpportunity = growth.format.content
    .filter((group) => (group.change ?? 0) > 0)
    .map((group) => ({
      content: group,
      views: growth.format.views.find((item) => item.name === group.name),
    }))
    .filter(({ views }) => (views?.change ?? 0) > 0)
    .sort((a, b) => (b.views?.change ?? 0) - (a.views?.change ?? 0))[0];

  const fallbackOpportunity = fastestGrowth(growth.format.views) ?? biggestIncrease(growth.format.views);
  const opportunityViews = contentOpportunity
    ? growth.format.views.find((group) => group.name === contentOpportunity.content.name)
    : undefined;

  return [
    {
      label: "Biggest Win",
      tone: "good",
      text: win
        ? `${win.group.name} ${dimensionName(win.dimension)} generated the largest ${metricNameLower(win.metric)} increase (${signedCompact(
            win.group.change,
          )}, ${signedPercent(win.group.changePct)}).`
        : "No product, platform, or format increased views or engagement versus the comparison period.",
    },
    {
      label: "Biggest Risk",
      tone: "risk",
      text: risk
        ? `${risk.group.name} ${dimensionName(risk.dimension)} had the largest ${metricNameLower(risk.metric)} decline (${signedCompact(
            risk.group.change,
          )}, ${signedPercent(risk.group.changePct)}).`
        : "No product, platform, or format declined versus the comparison period.",
    },
    {
      label: "Biggest Opportunity",
      tone: "opportunity",
      text:
        contentOpportunity && opportunityViews
          ? `${contentOpportunity.content.name} volume increased from ${formatNumber(
              contentOpportunity.content.previousValue ?? 0,
            )} to ${formatNumber(getMetricValue(contentOpportunity.content, "content"))} posts and added ${signedCompact(
              opportunityViews.change,
            )} views.`
          : fallbackOpportunity
            ? `${fallbackOpportunity.name} has the fastest comparable format view growth (${signedPercent(
                fallbackOpportunity.changePct,
              )}, ${signedCompact(fallbackOpportunity.change)} views).`
            : "No content format has a positive comparable growth signal in the selected period.",
    },
  ];
}

export function generateChineseInsights({
  currentRecords,
  currentSnapshot,
  comparisons,
  growth,
}: {
  currentRecords: KOLRecord[];
  currentSnapshot: KpiSnapshot;
  comparisons: KpiComparison[];
  growth: GrowthModel;
}): string[] {
  const platformByViews = groupSummaries(currentRecords, (record) => record.platform, "views");
  const platformByEngagement = groupSummaries(currentRecords, (record) => record.platform, "engagement");
  const productByViews = groupSummaries(currentRecords, (record) => record.product, "views");
  const productByEngagement = groupSummaries(currentRecords, (record) => record.product, "engagement");

  const topPlatformViews = topBy(platformByViews, "views");
  const topPlatformEngagement = topBy(platformByEngagement, "engagement");
  const topProductViews = topBy(productByViews, "views");
  const topProductEngagement = topBy(productByEngagement, "engagement");

  const fastestPlatform = fastestGrowth(growth.platform.views);
  const fastestProduct = fastestGrowth(growth.product.views);
  const fastestFormat = fastestGrowth(growth.format.views);

  const viewComparison = findComparison(comparisons, "totalViews");
  const engagementComparison = findComparison(comparisons, "totalEngagement");
  const outputComparison = findComparison(comparisons, "contentCount");
  const biggestViewIncrease = biggestCandidateIncrease(growth, "views");
  const biggestEngagementIncrease = biggestCandidateIncrease(growth, "engagement");
  const biggestViewDecline = biggestCandidateDecline(growth, "views");
  const biggestEngagementDecline = biggestCandidateDecline(growth, "engagement");
  const scaleProduct = topProductViews;
  const priorityFormat = topBy(groupSummaries(currentRecords, (record) => record.contentFormat, "views"), "views");
  const risk = biggestEngagementDecline ?? biggestViewDecline;

  return [
    `Overall Performance: 本期上线 ${formatCnCompact(currentSnapshot.contentCount)} 条内容（${signedPercent(
      outputComparison?.changePct,
    )}），总 Views 为 ${formatCnCompact(currentSnapshot.totalViews)}（${signedPercent(
      viewComparison?.changePct,
    )}），总 Engagement 为 ${formatCnCompact(currentSnapshot.totalEngagement)}（${signedPercent(
      engagementComparison?.changePct,
    )}）。`,
    `Largest Contributors: Views 最大平台是 ${describeContributor(
      topPlatformViews,
      "views",
    )}；Engagement 最大平台是 ${describeContributor(topPlatformEngagement, "engagement")}。Views 最大产品是 ${describeContributor(
      topProductViews,
      "views",
    )}；Engagement 最大产品是 ${describeContributor(topProductEngagement, "engagement")}。`,
    `Fastest Growth: Views 增长率最高的平台是 ${describeFastest(
      fastestPlatform,
      "views",
    )}；增长率最高的产品是 ${describeFastest(fastestProduct, "views")}；增长率最高的内容形式是 ${describeFastest(
      fastestFormat,
      "views",
    )}。`,
    `Key Changes vs Previous Period: 最大 Views 增量来自 ${describeCandidate(
      biggestViewIncrease,
    )}；最大 Engagement 增量来自 ${describeCandidate(biggestEngagementIncrease)}。`,
    `Key Changes vs Previous Period: 最大 Views 下滑来自 ${describeCandidate(
      biggestViewDecline,
    )}；最大 Engagement 下滑来自 ${describeCandidate(biggestEngagementDecline)}。`,
    scaleProduct
      ? `Recommendations - Products to Scale: ${scaleProduct.name} 当前贡献 ${formatMetricValue(
          getMetricValue(scaleProduct, "views"),
          "views",
        )} Views，占总 Views ${formatPercent(scaleProduct.share, 0)}，是当前最值得放大的产品。`
      : "Recommendations - Products to Scale: 当前筛选条件下没有可用产品贡献数据。",
    priorityFormat
      ? `Recommendations - Formats to Prioritize: ${priorityFormat.name} 当前贡献 ${formatMetricValue(
          getMetricValue(priorityFormat, "views"),
          "views",
        )} Views，占总 Views ${formatPercent(priorityFormat.share, 0)}，是当前最值得优先排期的内容形式。`
      : "Recommendations - Formats to Prioritize: 当前筛选条件下没有可用内容形式数据。",
    risk
      ? `Recommendations - Risks to Monitor: 重点监控 ${risk.group.name} ${dimensionName(
          risk.dimension,
        )}，其 ${metricName(risk.metric)} 从 ${formatPreviousCurrent(risk.group, risk.metric)}，变化为 ${signedPercent(
          risk.group.changePct,
        )}。`
      : "Recommendations - Risks to Monitor: 当前筛选条件下没有明显下滑项。",
  ];
}

export function metricLabel(metric: ShareMetric): string {
  if (metric === "engagement") return "Engagement";
  if (metric === "interaction") return "Total Interaction";
  if (metric === "content") return "Content Count";
  if (metric === "impact") return "Impact Score";
  return "Views";
}
