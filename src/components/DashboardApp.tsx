"use client";

import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import clsx from "clsx";
import type { EChartsOption } from "echarts";
import { format, startOfWeek } from "date-fns";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarRange,
  CheckCircle2,
  CircleHelp,
  CircleSlash,
  ExternalLink,
  Filter,
  GitCompareArrows,
  Layers3,
  Moon,
  Package,
  Sparkles,
  Sun,
  Trophy,
  Upload,
  Users,
} from "lucide-react";
import EChart from "@/components/EChart";
import { buildOptions, cleanRows } from "@/lib/cleaning";
import { formatPeriod, makePresetPeriods, setRangeDates, toDateInputValue } from "@/lib/periods";
import {
  applyFilters,
  buildTrend,
  compareGroups,
  compareSnapshots,
  getMetricValue,
  groupSummaries,
  type ShareMetric,
  summarize,
} from "@/lib/metrics";
import {
  generateChineseInsights,
  generateLeadershipCallouts,
  metricLabel,
  type GrowthCollection,
  type GrowthModel,
  type LeadershipCallout,
  type LeadershipMetric,
} from "@/lib/insights";
import {
  changeTone,
  formatChange,
  formatCompact,
  formatDateOnly,
  formatDateTime,
  formatMetricValue,
  formatNumber,
  formatPercent,
  safeTitle,
} from "@/lib/format";
import type {
  CleanDataset,
  FilterState,
  GroupSummary,
  KOLRecord,
  KpiComparison,
  KpiSnapshot,
  PeriodPreset,
  PeriodRange,
  SelectOption,
  SourcePayload,
} from "@/lib/types";

const DEFAULT_FILTERS: FilterState = {
  platform: "all",
  product: "all",
  format: "all",
  owner: "all",
  authorizedStatus: "all",
  updatedStatus: "all",
  creator: "all",
  viewData: "all",
};

const NAV_ITEMS = [
  { id: "overview", label: "Executive Overview", icon: BarChart3 },
  { id: "comparison", label: "Bi-Weekly Comparison", icon: GitCompareArrows },
  { id: "products", label: "Product Performance", icon: Package },
  { id: "platforms", label: "Platform & Format", icon: Layers3 },
  { id: "team", label: "Team Performance", icon: Users },
  { id: "content", label: "Top Content", icon: Trophy },
  { id: "insights", label: "AI Insights", icon: Sparkles },
] as const;

type PageId = (typeof NAV_ITEMS)[number]["id"];

const TOP_CONTENT_SORTS: Array<{ key: SortMetric; label: string }> = [
  { key: "resolvedViews", label: "Views" },
  { key: "playCount", label: "Play Count" },
  { key: "likes", label: "Likes" },
  { key: "comments", label: "Comments" },
  { key: "saves", label: "Saves" },
  { key: "engagement", label: "Engagement" },
  { key: "totalInteraction", label: "Total Interaction" },
  { key: "viewEr", label: "Engagement Rate" },
  { key: "impactScore", label: "Impact Score" },
  { key: "cpm", label: "CPM" },
];

type SortMetric =
  | "resolvedViews"
  | "playCount"
  | "likes"
  | "comments"
  | "saves"
  | "engagement"
  | "totalInteraction"
  | "viewEr"
  | "impactScore"
  | "cpm";

type HeatmapMetric = "views" | "engagement" | "content";

const FORMAT_METRIC_OPTIONS: Array<{ value: LeadershipMetric; label: string }> = [
  { value: "views", label: "Views" },
  { value: "engagement", label: "Engagement" },
  { value: "content", label: "Content Count" },
  { value: "impact", label: "Impact Score" },
];

const HEATMAP_METRIC_OPTIONS: Array<{ value: HeatmapMetric; label: string }> = [
  { value: "views", label: "Views" },
  { value: "engagement", label: "Engagement" },
  { value: "content", label: "Content Count" },
];

interface DashboardModel {
  currentRecords: KOLRecord[];
  previousRecords: KOLRecord[];
  currentSnapshot: ReturnType<typeof summarize>;
  previousSnapshot: ReturnType<typeof summarize>;
  comparisons: KpiComparison[];
  trend: ReturnType<typeof buildTrend>;
  productGroups: GroupSummary[];
  platformGroups: GroupSummary[];
  formatGroups: GroupSummary[];
  teamGroups: GroupSummary[];
  productGrowth: GroupSummary[];
  platformGrowth: GroupSummary[];
  formatGrowth: GroupSummary[];
  growth: GrowthModel;
}

function buildGrowthCollection(
  currentRecords: KOLRecord[],
  previousRecords: KOLRecord[],
  getName: (record: KOLRecord) => string,
): GrowthCollection {
  const current = {
    views: groupSummaries(currentRecords, getName, "views"),
    engagement: groupSummaries(currentRecords, getName, "engagement"),
    content: groupSummaries(currentRecords, getName, "content"),
    impact: groupSummaries(currentRecords, getName, "impact"),
  };
  const previous = {
    views: groupSummaries(previousRecords, getName, "views"),
    engagement: groupSummaries(previousRecords, getName, "engagement"),
    content: groupSummaries(previousRecords, getName, "content"),
    impact: groupSummaries(previousRecords, getName, "impact"),
  };

  return {
    views: compareGroups(current.views, previous.views, "views"),
    engagement: compareGroups(current.engagement, previous.engagement, "engagement"),
    content: compareGroups(current.content, previous.content, "content"),
    impact: compareGroups(current.impact, previous.impact, "impact"),
  };
}

export default function DashboardApp() {
  const [payload, setPayload] = useState<SourcePayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [page, setPage] = useState<PageId>("overview");
  const [darkMode, setDarkMode] = useState(false);
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [preset, setPreset] = useState<PeriodPreset>("biweek");
  const [periods, setPeriods] = useState<{ current: PeriodRange; previous: PeriodRange } | null>(null);
  const [sortMetric, setSortMetric] = useState<SortMetric>("impactScore");
  const [topLimit, setTopLimit] = useState(20);
  const [heatmapMetric, setHeatmapMetric] = useState<HeatmapMetric>("views");
  const [formatMetric, setFormatMetric] = useState<LeadershipMetric>("views");

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  useEffect(() => {
    let cancelled = false;
    fetch("/data/kol-source.json")
      .then((response) => {
        if (!response.ok) throw new Error("Unable to load default KOL dataset.");
        return response.json() as Promise<SourcePayload>;
      })
      .then((data) => {
        if (!cancelled) setPayload(data);
      })
      .catch((error: Error) => {
        if (!cancelled) setLoadError(error.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const dataset = useMemo<CleanDataset | null>(() => {
    if (!payload) return null;
    return cleanRows(payload.rows);
  }, [payload]);

  useEffect(() => {
    if (!dataset) return;
    setPeriods((existing) => {
      if (preset === "custom" && existing) return existing;
      return makePresetPeriods(preset, dataset.quality.latestPublishedAt);
    });
  }, [dataset, preset]);

  const options = useMemo(() => {
    const records = dataset?.records ?? [];
    return {
      platforms: buildOptions(records, (record) => record.platform),
      products: buildOptions(records, (record) => record.product),
      formats: buildOptions(records, (record) => record.contentFormat),
      owners: buildOptions(records, (record) => record.owner),
      authorized: buildOptions(records, (record) => record.authorizedStatus),
      updated: buildOptions(records, (record) => record.updatedStatus),
      creators: buildOptions(records, (record) => record.creatorName),
    };
  }, [dataset]);

  const model = useMemo<DashboardModel | null>(() => {
    if (!dataset || !periods) return null;
    const currentRecords = applyFilters(dataset.records, filters, periods.current);
    const previousRecords = applyFilters(dataset.records, filters, periods.previous);
    const currentSnapshot = summarize(currentRecords);
    const previousSnapshot = summarize(previousRecords);
    const comparisons = compareSnapshots(currentSnapshot, previousSnapshot);
    const trend = buildTrend(currentRecords, periods.current);
    const productGroups = groupSummaries(currentRecords, (record) => record.product, "views");
    const previousProductGroups = groupSummaries(previousRecords, (record) => record.product, "views");
    const platformGroups = groupSummaries(currentRecords, (record) => record.platform, "views");
    const previousPlatformGroups = groupSummaries(previousRecords, (record) => record.platform, "views");
    const formatGroups = groupSummaries(currentRecords, (record) => record.contentFormat, "views");
    const previousFormatGroups = groupSummaries(previousRecords, (record) => record.contentFormat, "views");
    const teamGroups = groupSummaries(currentRecords, (record) => record.owner, "engagement");
    const growth: GrowthModel = {
      product: buildGrowthCollection(currentRecords, previousRecords, (record) => record.product),
      platform: buildGrowthCollection(currentRecords, previousRecords, (record) => record.platform),
      format: buildGrowthCollection(currentRecords, previousRecords, (record) => record.contentFormat),
    };

    return {
      currentRecords,
      previousRecords,
      currentSnapshot,
      previousSnapshot,
      comparisons,
      trend,
      productGroups,
      platformGroups,
      formatGroups,
      teamGroups,
      productGrowth: compareGroups(productGroups, previousProductGroups, "views"),
      platformGrowth: compareGroups(platformGroups, previousPlatformGroups, "views"),
      formatGrowth: compareGroups(formatGroups, previousFormatGroups, "views"),
      growth,
    };
  }, [dataset, filters, periods]);

  const insights = useMemo(() => {
    if (!model) return [];
    return generateChineseInsights({
      currentRecords: model.currentRecords,
      currentSnapshot: model.currentSnapshot,
      comparisons: model.comparisons,
      growth: model.growth,
    });
  }, [model]);

  const leadershipCallouts = useMemo<LeadershipCallout[]>(() => {
    if (!model) return [];
    return generateLeadershipCallouts({ growth: model.growth });
  }, [model]);

  async function handleFileUpload(file: File) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, {
      type: "array",
      cellDates: false,
      cellFormula: false,
      cellNF: false,
      cellText: false,
    });
    const sheets = workbook.SheetNames.map((name) => {
      const rows = XLSX.utils.sheet_to_json(workbook.Sheets[name], {
        defval: null,
        raw: true,
      }) as SourcePayload["rows"];
      return {
        name,
        rowCount: rows.length,
        columnCount: rows.length > 0 ? Object.keys(rows[0]).length : 0,
        rows,
      };
    });
    const active = sheets
      .filter((sheet) => sheet.rowCount > 0)
      .sort((a, b) => b.rowCount - a.rowCount)[0];
    if (!active) {
      setLoadError("No populated worksheet found.");
      return;
    }
    setLoadError(null);
    setPayload({
      sourceFile: file.name,
      generatedAt: new Date().toISOString(),
      activeSheet: active.name,
      sheets: sheets.map(({ name, rowCount, columnCount }) => ({ name, rowCount, columnCount })),
      rows: active.rows,
    });
    setFilters(DEFAULT_FILTERS);
  }

  if (!payload || !dataset || !model || !periods) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-mist px-6 dark:bg-slate-950">
        <div className="rounded-lg border border-slate-200 bg-white p-8 shadow-soft dark:border-slate-800 dark:bg-slate-900">
          <div className="text-lg font-semibold text-ink dark:text-white">Keychron KOL Analytics</div>
          <div className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {loadError ?? "Loading dataset..."}
          </div>
        </div>
      </main>
    );
  }

  const kpiCards = model.comparisons.filter((comparison) =>
    [
      "contentCount",
      "totalViews",
      "totalPlayCount",
      "totalLikes",
      "totalComments",
      "totalSaves",
      "totalEngagement",
      "totalInteraction",
      "averageEr",
      "averageCpm",
      "activeCreators",
      "productsCovered",
    ].includes(comparison.key),
  );

  return (
    <div className="min-h-screen bg-mist text-ink dark:bg-slate-950 dark:text-slate-100">
      <div className="flex min-h-screen">
        <aside className="hidden w-72 shrink-0 border-r border-slate-200 bg-white px-4 py-5 dark:border-slate-800 dark:bg-slate-900 xl:block">
          <div className="px-2">
            <div className="text-lg font-semibold">Keychron KOL</div>
            <div className="mt-1 text-xs uppercase text-slate-500 dark:text-slate-400">
              Performance Analytics
            </div>
          </div>
          <nav className="mt-8 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPage(item.id)}
                  className={clsx(
                    "flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm transition",
                    page === item.id
                      ? "bg-teal-50 text-sea dark:bg-teal-500/15 dark:text-teal-200"
                      : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
          <DataHealth dataset={dataset} />
        </aside>

        <main className="min-w-0 flex-1 px-4 py-4 sm:px-6 lg:px-8">
          <TopBar
            payload={payload}
            dataset={dataset}
            darkMode={darkMode}
            onDarkMode={setDarkMode}
            onUpload={handleFileUpload}
          />

          <div className="xl:hidden">
            <MobileNav page={page} onPage={setPage} />
          </div>

          <FilterBar
            filters={filters}
            onFilters={setFilters}
            options={options}
            preset={preset}
            onPreset={setPreset}
            periods={periods}
            onPeriods={setPeriods}
          />

          {page === "overview" && (
            <OverviewPage
              cards={kpiCards}
              model={model}
              periods={periods}
              insights={insights}
              callouts={leadershipCallouts}
              formatMetric={formatMetric}
              onFormatMetric={setFormatMetric}
              darkMode={darkMode}
            />
          )}
          {page === "comparison" && (
            <ComparisonPage model={model} periods={periods} darkMode={darkMode} />
          )}
          {page === "products" && (
            <ProductPage
              model={model}
              periods={periods}
              heatmapMetric={heatmapMetric}
              onHeatmapMetric={setHeatmapMetric}
              darkMode={darkMode}
            />
          )}
          {page === "platforms" && (
            <PlatformFormatPage
              model={model}
              periods={periods}
              formatMetric={formatMetric}
              onFormatMetric={setFormatMetric}
              darkMode={darkMode}
            />
          )}
          {page === "team" && <TeamPage model={model} periods={periods} darkMode={darkMode} />}
          {page === "content" && (
            <TopContentPage
              records={model.currentRecords}
              sortMetric={sortMetric}
              onSortMetric={setSortMetric}
              limit={topLimit}
              onLimit={setTopLimit}
            />
          )}
          {page === "insights" && (
            <InsightsPage insights={insights} model={model} dataset={dataset} periods={periods} />
          )}
        </main>
      </div>
    </div>
  );
}

function TopBar({
  payload,
  dataset,
  darkMode,
  onDarkMode,
  onUpload,
}: {
  payload: SourcePayload;
  dataset: CleanDataset;
  darkMode: boolean;
  onDarkMode: (value: boolean) => void;
  onUpload: (file: File) => void;
}) {
  return (
    <header className="mb-4 flex flex-col gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-soft dark:border-slate-800 dark:bg-slate-900 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <div className="text-xl font-semibold">KOL Performance Analytics Dashboard</div>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span>Sheet: {payload.activeSheet}</span>
          <span>Rows: {formatNumber(dataset.quality.dedupedRows)}</span>
          <span>Refresh: {formatDateTime(dataset.quality.latestScrapeTime)}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-teal-300 hover:text-sea dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
          <Upload className="h-4 w-4" />
          <span>Upload XLSX / CSV</span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onUpload(file);
              event.currentTarget.value = "";
            }}
          />
        </label>
        <button
          type="button"
          onClick={() => onDarkMode(!darkMode)}
          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 transition hover:border-teal-300 hover:text-sea dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          aria-label="Toggle dark mode"
        >
          {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
    </header>
  );
}

function MobileNav({ page, onPage }: { page: PageId; onPage: (page: PageId) => void }) {
  return (
    <div className="mb-4 overflow-x-auto rounded-lg border border-slate-200 bg-white p-2 shadow-soft dark:border-slate-800 dark:bg-slate-900">
      <div className="flex min-w-max gap-2">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onPage(item.id)}
            className={clsx(
              "rounded-md px-3 py-2 text-sm",
              page === item.id
                ? "bg-teal-50 text-sea dark:bg-teal-500/15 dark:text-teal-200"
                : "text-slate-600 dark:text-slate-300",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function FilterBar({
  filters,
  onFilters,
  options,
  preset,
  onPreset,
  periods,
  onPeriods,
}: {
  filters: FilterState;
  onFilters: (filters: FilterState) => void;
  options: Record<string, SelectOption[]>;
  preset: PeriodPreset;
  onPreset: (preset: PeriodPreset) => void;
  periods: { current: PeriodRange; previous: PeriodRange };
  onPeriods: (periods: { current: PeriodRange; previous: PeriodRange }) => void;
}) {
  return (
    <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4 shadow-soft dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
        <Filter className="h-4 w-4 text-sea" />
        Global Filters
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-6">
        <SelectControl label="Comparison" value={preset} onChange={(value) => onPreset(value as PeriodPreset)}>
          <option value="biweek">Current bi-week</option>
          <option value="week">Current week</option>
          <option value="month">Current month</option>
          <option value="custom">Custom A vs B</option>
        </SelectControl>
        <DateControl
          label="Current start"
          value={toDateInputValue(periods.current.start)}
          onChange={(value) => {
            onPreset("custom");
            onPeriods({
              ...periods,
              current: setRangeDates("Custom period A", value, toDateInputValue(periods.current.end), periods.current),
            });
          }}
        />
        <DateControl
          label="Current end"
          value={toDateInputValue(periods.current.end)}
          onChange={(value) => {
            onPreset("custom");
            onPeriods({
              ...periods,
              current: setRangeDates("Custom period A", toDateInputValue(periods.current.start), value, periods.current),
            });
          }}
        />
        <DateControl
          label="Previous start"
          value={toDateInputValue(periods.previous.start)}
          onChange={(value) => {
            onPreset("custom");
            onPeriods({
              ...periods,
              previous: setRangeDates("Custom period B", value, toDateInputValue(periods.previous.end), periods.previous),
            });
          }}
        />
        <DateControl
          label="Previous end"
          value={toDateInputValue(periods.previous.end)}
          onChange={(value) => {
            onPreset("custom");
            onPeriods({
              ...periods,
              previous: setRangeDates("Custom period B", toDateInputValue(periods.previous.start), value, periods.previous),
            });
          }}
        />
        <SelectControl
          label="Platform"
          value={filters.platform}
          onChange={(platform) => onFilters({ ...filters, platform })}
          options={options.platforms}
        />
        <SelectControl
          label="Product"
          value={filters.product}
          onChange={(product) => onFilters({ ...filters, product })}
          options={options.products}
        />
        <SelectControl
          label="Format"
          value={filters.format}
          onChange={(formatValue) => onFilters({ ...filters, format: formatValue })}
          options={options.formats}
        />
        <SelectControl
          label="Owner"
          value={filters.owner}
          onChange={(owner) => onFilters({ ...filters, owner })}
          options={options.owners}
        />
        <SelectControl
          label="Authorized"
          value={filters.authorizedStatus}
          onChange={(authorizedStatus) => onFilters({ ...filters, authorizedStatus })}
          options={options.authorized}
        />
        <SelectControl
          label="Updated"
          value={filters.updatedStatus}
          onChange={(updatedStatus) => onFilters({ ...filters, updatedStatus })}
          options={options.updated}
        />
        <SelectControl
          label="Creator"
          value={filters.creator}
          onChange={(creator) => onFilters({ ...filters, creator })}
          options={options.creators}
        />
        <SelectControl
          label="View data"
          value={filters.viewData}
          onChange={(viewData) => onFilters({ ...filters, viewData: viewData as FilterState["viewData"] })}
        >
          <option value="all">All</option>
          <option value="has">Has View Data</option>
          <option value="missing">No View Data</option>
        </SelectControl>
      </div>
    </section>
  );
}

function SelectControl({
  label,
  value,
  onChange,
  options,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options?: SelectOption[];
  children?: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-teal-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
      >
        {children ?? (
          <>
            <option value="all">All</option>
            {options?.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label} {option.count ? `(${option.count})` : ""}
              </option>
            ))}
          </>
        )}
      </select>
    </label>
  );
}

function DateControl({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
      <input
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-teal-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
      />
    </label>
  );
}

const KPI_DEFINITION_TEXT: Partial<Record<keyof KpiSnapshot, string>> = {
  totalViews: "Views = Video Play Count / 播放次数. Video View Count is not used as a fallback.",
  averageViews: "Average Views per Content = total Video Play Count / content with available play count.",
  medianViews: "Median Views per Content = median Video Play Count among content with available play count.",
  averageEr: "Average Engagement Rate = (Likes + Comments) / Video Play Count. Calculated only when Video Play Count is greater than zero.",
  totalEngagement: "Engagement = Likes + Comments",
  totalInteraction: "Total Interaction = Likes + Comments + Saves",
  impactScore: "Content Impact Score = Video Play Count x 0.3 + Likes x 1 + Comments x 2 + Saves x 3. If play count is unavailable, the score uses Likes + Comments x 2 + Saves x 3.",
};

function comparisonContext(periods: { current: PeriodRange; previous: PeriodRange }): string {
  return `(${periods.current.label} vs ${periods.previous.label})`;
}

function MetricSelect<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string }>;
}) {
  return (
    <label className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
      <span>Metric</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-800 outline-none focus:border-teal-400 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function KpiDefinitionTooltip({ kpiKey }: { kpiKey: keyof KpiSnapshot }) {
  const definition = KPI_DEFINITION_TEXT[kpiKey];
  if (!definition) return null;
  return (
    <span
      className="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-sea dark:hover:bg-slate-800 dark:hover:text-teal-300"
      title={definition}
      aria-label={definition}
    >
      <CircleHelp className="h-3.5 w-3.5" />
    </span>
  );
}

function LeadershipCallouts({ callouts }: { callouts: LeadershipCallout[] }) {
  const toneClass: Record<LeadershipCallout["tone"], string> = {
    good: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-100",
    risk: "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-100",
    opportunity: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100",
  };

  return (
    <div className="grid gap-3 lg:grid-cols-3">
      {callouts.map((callout) => (
        <article key={callout.label} className={clsx("rounded-lg border p-4 shadow-soft", toneClass[callout.tone])}>
          <div className="text-xs font-semibold uppercase tracking-wide">{callout.label}</div>
          <div className="mt-2 text-sm font-medium leading-6">{callout.text}</div>
        </article>
      ))}
    </div>
  );
}

function formatLeaderboardTitle(metric: LeadershipMetric): string {
  if (metric === "engagement") return "Top Content Formats by Engagement";
  if (metric === "content") return "Top Content Formats by Content Count";
  if (metric === "impact") return "Top Content Formats by Impact Score";
  return "Top Content Formats by Views";
}

function formatLeaderboardMetricLabel(metric: LeadershipMetric): string {
  if (metric === "content") return "posts";
  return metricLabel(metric).toLowerCase();
}

function formatLeaderboardValue(value: number | null, metric: LeadershipMetric): string {
  if (metric === "content") return formatNumber(value);
  return formatCompact(value);
}

function FormatLeaderboard({ groups, metric }: { groups: GroupSummary[]; metric: LeadershipMetric }) {
  return (
    <div className="space-y-3">
      {groups.length === 0 && <EmptyState />}
      {groups.map((group) => {
        const value = getMetricValue(group, metric);
        return (
          <div key={group.name} className="rounded-md border border-slate-100 p-3 dark:border-slate-800">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-slate-900 dark:text-white">{group.name}</div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {formatPercent(group.share, 0)} of total {formatLeaderboardMetricLabel(metric)}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {formatLeaderboardValue(value, metric)}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{metricLabel(metric)}</div>
              </div>
            </div>
            <div className="mt-3 h-2 rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-2 rounded-full bg-sea"
                style={{ width: `${Math.max(3, Math.min(100, (group.share ?? 0) * 100))}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function heatmapTitle(metric: HeatmapMetric): string {
  if (metric === "engagement") return "Product Engagement Heatmap by Week";
  if (metric === "content") return "Product Content Volume Heatmap by Week";
  return "Product Views Heatmap by Week";
}

function heatmapMetricName(metric: HeatmapMetric): string {
  if (metric === "engagement") return "Engagement";
  if (metric === "content") return "Content Count";
  return "Views";
}

function heatmapRecordValue(record: KOLRecord, metric: HeatmapMetric): number {
  if (metric === "engagement") return record.engagement;
  if (metric === "content") return 1;
  return record.resolvedViews ?? 0;
}

function heatmapDisplayValue(value: number, metric: HeatmapMetric): string {
  if (metric === "content") return formatNumber(value);
  return formatCompact(value);
}

function heatmapLegendValues(records: KOLRecord[], metric: HeatmapMetric): number[] {
  const topProducts = groupSummaries(records, (record) => record.product, metric)
    .slice(0, 12)
    .map((group) => group.name);
  const matrix = new Map<string, number>();
  for (const record of records) {
    if (!record.publishedAt || !topProducts.includes(record.product)) continue;
    const week = format(startOfWeek(record.publishedAt, { weekStartsOn: 1 }), "yyyy-MM-dd");
    const key = `${week}__${record.product}`;
    matrix.set(key, (matrix.get(key) ?? 0) + heatmapRecordValue(record, metric));
  }
  const max = Math.max(...Array.from(matrix.values()), 0);
  if (max <= 0) return [0, 0, 0, 0];
  return [0, max * 0.25, max * 0.5, max];
}

function HeatmapLegend({ records, metric }: { records: KOLRecord[]; metric: HeatmapMetric }) {
  const values = heatmapLegendValues(records, metric);
  return (
    <div className="mt-3 rounded-md border border-slate-100 p-3 dark:border-slate-800">
      <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
        <span>Low</span>
        <span>{heatmapMetricName(metric)} color range</span>
        <span>High</span>
      </div>
      <div className="h-3 rounded-full bg-gradient-to-r from-cyan-50 via-teal-400 to-teal-800 dark:from-slate-800 dark:via-teal-500 dark:to-teal-200" />
      <div className="mt-2 grid grid-cols-4 text-xs text-slate-500 dark:text-slate-400">
        {values.map((value, index) => (
          <span key={`${value}-${index}`} className={clsx(index === values.length - 1 && "text-right", index === 1 && "text-center", index === 2 && "text-center")}>
            {heatmapDisplayValue(value, metric)}
          </span>
        ))}
      </div>
    </div>
  );
}

function OverviewPage({
  cards,
  model,
  periods,
  insights,
  callouts,
  formatMetric,
  onFormatMetric,
  darkMode,
}: {
  cards: KpiComparison[];
  model: DashboardModel;
  periods: { current: PeriodRange; previous: PeriodRange };
  insights: string[];
  callouts: LeadershipCallout[];
  formatMetric: LeadershipMetric;
  onFormatMetric: (metric: LeadershipMetric) => void;
  darkMode: boolean;
}) {
  const periodContext = comparisonContext(periods);
  const formatGroups = groupSummaries(model.currentRecords, (record) => record.contentFormat, formatMetric);

  return (
    <div className="space-y-4">
      <PageTitle
        title="Executive Overview"
        subtitle={`${formatPeriod(periods.current)} vs ${formatPeriod(periods.previous)}`}
      />
      <LeadershipCallouts callouts={callouts} />
      <KpiGrid cards={cards} />
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title={`Views, Engagement & Content Output Trend ${periodContext}`} className="xl:col-span-2">
          <EChart option={trendOption(model.trend, darkMode)} height={320} theme={darkMode ? "dark" : "light"} />
        </Panel>
        <Panel title="AI Executive Summary">
          <InsightList insights={insights.slice(0, 4)} compact />
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title={`Top Products by Views ${periodContext}`}>
          <MiniLeaderboard groups={model.productGroups.slice(0, 8)} metric="views" />
        </Panel>
        <Panel title={`Platform View Share ${periodContext}`}>
          <EChart option={shareDonutOption(model.platformGroups, "views", darkMode)} height={260} theme={darkMode ? "dark" : "light"} />
        </Panel>
        <Panel
          title={`${formatLeaderboardTitle(formatMetric)} ${periodContext}`}
          actions={<MetricSelect value={formatMetric} onChange={onFormatMetric} options={FORMAT_METRIC_OPTIONS} />}
        >
          <FormatLeaderboard groups={formatGroups.slice(0, 8)} metric={formatMetric} />
        </Panel>
      </div>
    </div>
  );
}

function ComparisonPage({
  model,
  periods,
  darkMode,
}: {
  model: DashboardModel;
  periods: { current: PeriodRange; previous: PeriodRange };
  darkMode: boolean;
}) {
  const periodContext = comparisonContext(periods);
  const decliningProducts = [...model.productGrowth]
    .filter((group) => (group.change ?? 0) < 0)
    .sort((a, b) => (a.change ?? 0) - (b.change ?? 0));
  const growingPlatforms = model.platformGrowth.filter((group) => (group.change ?? 0) > 0).slice(0, 6);
  const growingFormats = model.formatGrowth.filter((group) => (group.change ?? 0) > 0).slice(0, 6);

  return (
    <div className="space-y-4">
      <PageTitle
        title="Bi-Weekly Comparison"
        subtitle={`${formatPeriod(periods.current)} vs ${formatPeriod(periods.previous)}`}
      />
      <div className="grid gap-4 xl:grid-cols-5">
        <Panel title={`KPI Comparison ${periodContext}`} className="xl:col-span-3">
          <ComparisonTable comparisons={model.comparisons} />
        </Panel>
        <Panel title={`Growth & Decline Drivers ${periodContext}`} className="xl:col-span-2">
          <DriverStack
            products={model.productGrowth.slice(0, 5)}
            platforms={growingPlatforms}
            formats={growingFormats}
          />
        </Panel>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={`Views, Engagement & Content Count Trend ${periodContext}`}>
          <EChart option={trendOption(model.trend, darkMode)} height={340} theme={darkMode ? "dark" : "light"} />
        </Panel>
        <Panel title={`Engagement Rate Trend ${periodContext}`}>
          <EChart option={erTrendOption(model.trend, darkMode)} height={340} theme={darkMode ? "dark" : "light"} />
        </Panel>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={`Top Growing Products by Views ${periodContext}`}>
          <GrowthTable groups={model.productGrowth.slice(0, 10)} metric="views" />
        </Panel>
        <Panel title={`Top Declining Products by Views ${periodContext}`}>
          <GrowthTable groups={decliningProducts.slice(0, 10)} metric="views" />
        </Panel>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={`Top Growing Platforms by Views ${periodContext}`}>
          <GrowthTable groups={model.platformGrowth.slice(0, 8)} metric="views" />
        </Panel>
        <Panel title={`Top Growing Content Formats by Views ${periodContext}`}>
          <GrowthTable groups={model.formatGrowth.slice(0, 8)} metric="views" />
        </Panel>
      </div>
    </div>
  );
}

function ProductPage({
  model,
  periods,
  heatmapMetric,
  onHeatmapMetric,
  darkMode,
}: {
  model: DashboardModel;
  periods: { current: PeriodRange; previous: PeriodRange };
  heatmapMetric: HeatmapMetric;
  onHeatmapMetric: (metric: HeatmapMetric) => void;
  darkMode: boolean;
}) {
  const periodContext = comparisonContext(periods);
  const underperforming = model.productGroups
    .filter((group) => group.contentCount >= 3)
    .sort((a, b) => (a.averageViews ?? 0) - (b.averageViews ?? 0))
    .slice(0, 10);

  return (
    <div className="space-y-4">
      <PageTitle title="Product Performance" subtitle={formatPeriod(periods.current)} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={`Product Leaderboard by Views ${periodContext}`}>
          <FullGroupTable groups={model.productGroups.slice(0, 20)} metric="views" />
        </Panel>
        <Panel title={`Top Products by Views ${periodContext}`}>
          <EChart option={barOption(model.productGroups.slice(0, 12), "views", darkMode)} height={420} theme={darkMode ? "dark" : "light"} />
        </Panel>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          title={`${heatmapTitle(heatmapMetric)} ${periodContext}`}
          actions={<MetricSelect value={heatmapMetric} onChange={onHeatmapMetric} options={HEATMAP_METRIC_OPTIONS} />}
        >
          <EChart
            option={productHeatmapOption(model.currentRecords, heatmapMetric, darkMode)}
            height={420}
            theme={darkMode ? "dark" : "light"}
          />
          <HeatmapLegend records={model.currentRecords} metric={heatmapMetric} />
        </Panel>
        <Panel title={`Product Growth by Views ${periodContext}`}>
          <GrowthTable groups={model.productGrowth.slice(0, 12)} metric="views" />
        </Panel>
      </div>
      <Panel title={`Products with Higher Output but Lower Average Views ${periodContext}`}>
        <FullGroupTable groups={underperforming} metric="views" />
      </Panel>
    </div>
  );
}

function PlatformFormatPage({
  model,
  periods,
  formatMetric,
  onFormatMetric,
  darkMode,
}: {
  model: DashboardModel;
  periods: { current: PeriodRange; previous: PeriodRange };
  formatMetric: LeadershipMetric;
  onFormatMetric: (metric: LeadershipMetric) => void;
  darkMode: boolean;
}) {
  const periodContext = comparisonContext(periods);
  const formatGroups = groupSummaries(model.currentRecords, (record) => record.contentFormat, formatMetric);

  return (
    <div className="space-y-4">
      <PageTitle title="Platform & Content Format Analysis" subtitle="Views, engagement, ER, impact, and no-view handling" />
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={`Platform Views ${periodContext}`}>
          <EChart option={barOption(model.platformGroups, "views", darkMode)} height={340} theme={darkMode ? "dark" : "light"} />
        </Panel>
        <Panel title={`Platform Engagement ${periodContext}`}>
          <EChart option={barOption(model.platformGroups, "engagement", darkMode)} height={340} theme={darkMode ? "dark" : "light"} />
        </Panel>
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title={`Platform View Share ${periodContext}`}>
          <EChart option={shareDonutOption(model.platformGroups, "views", darkMode)} height={300} theme={darkMode ? "dark" : "light"} />
        </Panel>
        <Panel title={`Content Format View Share ${periodContext}`}>
          <EChart option={shareDonutOption(model.formatGroups, "views", darkMode)} height={300} theme={darkMode ? "dark" : "light"} />
        </Panel>
        <Panel title={`Average ER by Platform ${periodContext}`}>
          <EChart option={erBarOption(model.platformGroups, darkMode)} height={300} theme={darkMode ? "dark" : "light"} />
        </Panel>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel
          title={`${formatLeaderboardTitle(formatMetric)} ${periodContext}`}
          actions={<MetricSelect value={formatMetric} onChange={onFormatMetric} options={FORMAT_METRIC_OPTIONS} />}
        >
          <FormatLeaderboard groups={formatGroups} metric={formatMetric} />
        </Panel>
        <Panel title={`Engagement-Only Content ${periodContext}`}>
          <EngagementOnlyTable records={model.currentRecords.filter((record) => !record.hasViewData).slice(0, 12)} />
        </Panel>
      </div>
    </div>
  );
}

function TeamPage({
  model,
  periods,
  darkMode,
}: {
  model: DashboardModel;
  periods: { current: PeriodRange; previous: PeriodRange };
  darkMode: boolean;
}) {
  const periodContext = comparisonContext(periods);

  return (
    <div className="space-y-4">
      <PageTitle title="Team Performance" subtitle="Owner contribution by output, visibility, and engagement" />
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={`Team Leaderboard by Engagement ${periodContext}`}>
          <FullGroupTable groups={model.teamGroups} metric="engagement" />
        </Panel>
        <Panel title={`Team Engagement Contribution Share ${periodContext}`}>
          <EChart option={shareDonutOption(model.teamGroups, "engagement", darkMode)} height={360} theme={darkMode ? "dark" : "light"} />
        </Panel>
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title={`Top Team Members by Views ${periodContext}`}>
          <MiniLeaderboard groups={groupSummaries(model.currentRecords, (record) => record.owner, "views")} metric="views" />
        </Panel>
        <Panel title={`Top Team Members by Engagement ${periodContext}`}>
          <MiniLeaderboard groups={model.teamGroups} metric="engagement" />
        </Panel>
        <Panel title={`Top Team Members by Output ${periodContext}`}>
          <MiniLeaderboard groups={groupSummaries(model.currentRecords, (record) => record.owner, "content")} metric="content" />
        </Panel>
      </div>
      <Panel title={`Team Engagement Trend ${periodContext}`}>
        <EChart option={teamStackOption(model.currentRecords, darkMode)} height={360} theme={darkMode ? "dark" : "light"} />
      </Panel>
    </div>
  );
}

function TopContentPage({
  records,
  sortMetric,
  onSortMetric,
  limit,
  onLimit,
}: {
  records: KOLRecord[];
  sortMetric: SortMetric;
  onSortMetric: (metric: SortMetric) => void;
  limit: number;
  onLimit: (limit: number) => void;
}) {
  const sortedRecords = [...records]
    .sort((a, b) => metricValue(b, sortMetric) - metricValue(a, sortMetric))
    .slice(0, limit);

  return (
    <div className="space-y-4">
      <PageTitle title="Top Performing Content" subtitle="Sortable content leaderboard" />
      <Panel
        title="Top Content"
        actions={
          <div className="flex flex-wrap gap-2">
            <select
              value={sortMetric}
              onChange={(event) => onSortMetric(event.target.value as SortMetric)}
              className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {TOP_CONTENT_SORTS.map((sort) => (
                <option key={sort.key} value={sort.key}>
                  {sort.label}
                </option>
              ))}
            </select>
            <select
              value={limit}
              onChange={(event) => onLimit(Number(event.target.value))}
              className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              <option value={10}>Top 10</option>
              <option value={20}>Top 20</option>
              <option value={50}>Top 50</option>
            </select>
          </div>
        }
      >
        <TopContentTable records={sortedRecords} />
      </Panel>
    </div>
  );
}

function InsightsPage({
  insights,
  model,
  dataset,
  periods,
}: {
  insights: string[];
  model: DashboardModel;
  dataset: CleanDataset;
  periods: { current: PeriodRange; previous: PeriodRange };
}) {
  return (
    <div className="space-y-4">
      <PageTitle title="AI Insights" subtitle={`${formatPeriod(periods.current)} vs ${formatPeriod(periods.previous)}`} />
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Chinese Executive Insights" className="xl:col-span-2">
          <InsightList insights={insights} />
        </Panel>
        <Panel title="Data Quality Snapshot">
          <QualityList dataset={dataset} model={model} />
        </Panel>
      </div>
    </div>
  );
}

function PageTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white px-4 py-4 shadow-soft dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <div className="mt-1 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <CalendarRange className="h-4 w-4" />
          <span>{subtitle}</span>
        </div>
      </div>
    </div>
  );
}

function Panel({
  title,
  children,
  className,
  actions,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
  actions?: React.ReactNode;
}) {
  return (
    <section className={clsx("rounded-lg border border-slate-200 bg-white p-4 shadow-soft dark:border-slate-800 dark:bg-slate-900", className)}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

function KpiGrid({ cards }: { cards: KpiComparison[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-6">
      {cards.map((card) => (
        <KpiCard key={card.key} comparison={card} />
      ))}
    </div>
  );
}

function KpiCard({ comparison }: { comparison: KpiComparison }) {
  const tone = changeTone(comparison);
  const Icon =
    comparison.direction === "up"
      ? ArrowUpRight
      : comparison.direction === "down"
        ? ArrowDownRight
        : CheckCircle2;

  return (
    <article className="rounded-lg border border-slate-200 bg-white p-4 shadow-soft dark:border-slate-800 dark:bg-slate-900">
      <div className="flex min-h-10 items-start justify-between gap-2 text-sm font-medium text-slate-500 dark:text-slate-400">
        <span>{comparison.label}</span>
        <KpiDefinitionTooltip kpiKey={comparison.key} />
      </div>
      <div className="mt-2 text-2xl font-semibold text-slate-950 dark:text-white">
        {formatMetricValue(comparison.current, comparison.format)}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-xs">
        <span className="text-slate-500 dark:text-slate-400">
          Prev {formatMetricValue(comparison.previous, comparison.format)}
        </span>
        <span className={clsx("inline-flex items-center gap-1 font-semibold", tone)}>
          <Icon className="h-3.5 w-3.5" />
          {formatChange(comparison.change, comparison.format)}
          <span>({formatPercent(comparison.changePct)})</span>
        </span>
      </div>
    </article>
  );
}

function ComparisonTable({ comparisons }: { comparisons: KpiComparison[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <th className="py-2 pr-3">KPI</th>
            <th className="py-2 pr-3 text-right">Current</th>
            <th className="py-2 pr-3 text-right">Previous</th>
            <th className="py-2 pr-3 text-right">Change</th>
            <th className="py-2 pr-3 text-right">Change %</th>
          </tr>
        </thead>
        <tbody>
          {comparisons.map((comparison) => (
            <tr key={comparison.key} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
              <td className="py-2 pr-3 font-medium">
                <span className="inline-flex items-center gap-1.5">
                  {comparison.label}
                  <KpiDefinitionTooltip kpiKey={comparison.key} />
                </span>
              </td>
              <td className="py-2 pr-3 text-right">{formatMetricValue(comparison.current, comparison.format)}</td>
              <td className="py-2 pr-3 text-right text-slate-500 dark:text-slate-400">
                {formatMetricValue(comparison.previous, comparison.format)}
              </td>
              <td className={clsx("py-2 pr-3 text-right font-semibold", changeTone(comparison))}>
                {formatChange(comparison.change, comparison.format)}
              </td>
              <td className={clsx("py-2 pr-3 text-right font-semibold", changeTone(comparison))}>
                {formatPercent(comparison.changePct)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MiniLeaderboard({ groups, metric }: { groups: GroupSummary[]; metric: ShareMetric }) {
  return (
    <div className="space-y-3">
      {groups.length === 0 && <EmptyState />}
      {groups.map((group) => {
        const value = getMetricValue(group, metric);
        return (
          <div key={group.name}>
            <div className="mb-1 flex items-center justify-between gap-3 text-sm">
              <span className="truncate font-medium">{group.name}</span>
              <span className="text-slate-500 dark:text-slate-400">
                {metric === "content" ? formatNumber(value) : formatCompact(value)}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-2 rounded-full bg-sea"
                style={{ width: `${Math.max(3, Math.min(100, (group.share ?? 0) * 100))}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function GrowthTable({ groups, metric }: { groups: GroupSummary[]; metric: ShareMetric }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <th className="py-2 pr-3">Name</th>
            <th className="py-2 pr-3 text-right">Current {metricLabel(metric)}</th>
            <th className="py-2 pr-3 text-right">Previous</th>
            <th className="py-2 pr-3 text-right">Abs Change</th>
            <th className="py-2 pr-3 text-right">%</th>
          </tr>
        </thead>
        <tbody>
          {groups.length === 0 && (
            <tr>
              <td className="py-6 text-slate-500" colSpan={5}>
                No comparable rows.
              </td>
            </tr>
          )}
          {groups.map((group) => {
            const direction = group.change === null || group.change === undefined ? "na" : group.change > 0 ? "up" : group.change < 0 ? "down" : "flat";
            const tone = changeTone({ direction, positiveIsGood: true });
            return (
              <tr key={group.name} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
                <td className="max-w-60 truncate py-2 pr-3 font-medium">{group.name}</td>
                <td className="py-2 pr-3 text-right">{formatCompact(getMetricValue(group, metric))}</td>
                <td className="py-2 pr-3 text-right text-slate-500 dark:text-slate-400">
                  {formatCompact(group.previousValue)}
                </td>
                <td className={clsx("py-2 pr-3 text-right font-semibold", tone)}>{formatChange(group.change, "compact")}</td>
                <td className={clsx("py-2 pr-3 text-right font-semibold", tone)}>{formatPercent(group.changePct)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function FullGroupTable({ groups, metric }: { groups: GroupSummary[]; metric: ShareMetric }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[920px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <th className="py-2 pr-3">Name</th>
            <th className="py-2 pr-3 text-right">Content</th>
            <th className="py-2 pr-3 text-right">Views</th>
            <th className="py-2 pr-3 text-right">Play Count</th>
            <th className="py-2 pr-3 text-right">Likes</th>
            <th className="py-2 pr-3 text-right">Comments</th>
            <th className="py-2 pr-3 text-right">Saves</th>
            <th className="py-2 pr-3 text-right">Engagement</th>
            <th className="py-2 pr-3 text-right">ER</th>
            <th className="py-2 pr-3 text-right">Impact</th>
            <th className="py-2 pr-3 text-right">Share</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) => (
            <tr key={group.name} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
              <td className="max-w-64 truncate py-2 pr-3 font-medium">{group.name}</td>
              <td className="py-2 pr-3 text-right">{formatNumber(group.contentCount)}</td>
              <td className={clsx("py-2 pr-3 text-right", metric === "views" && "font-semibold")}>
                {formatCompact(group.totalViews)}
              </td>
              <td className="py-2 pr-3 text-right">{formatCompact(group.totalPlayCount)}</td>
              <td className="py-2 pr-3 text-right">{formatCompact(group.likes)}</td>
              <td className="py-2 pr-3 text-right">{formatCompact(group.comments)}</td>
              <td className="py-2 pr-3 text-right">{formatCompact(group.saves)}</td>
              <td className={clsx("py-2 pr-3 text-right", metric === "engagement" && "font-semibold")}>
                {formatCompact(group.engagement)}
              </td>
              <td className="py-2 pr-3 text-right">{formatPercent(group.averageEr)}</td>
              <td className={clsx("py-2 pr-3 text-right", metric === "impact" && "font-semibold")}>
                {formatCompact(group.impactScore)}
              </td>
              <td className="py-2 pr-3 text-right">{formatPercent(group.share)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EngagementOnlyTable({ records }: { records: KOLRecord[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <th className="py-2 pr-3">Content</th>
            <th className="py-2 pr-3">Platform</th>
            <th className="py-2 pr-3">Format</th>
            <th className="py-2 pr-3 text-right">Likes</th>
            <th className="py-2 pr-3 text-right">Comments</th>
            <th className="py-2 pr-3 text-right">Saves</th>
            <th className="py-2 pr-3 text-right">Impact</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record) => (
            <tr key={record.contentKey} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
              <td className="max-w-72 truncate py-2 pr-3 font-medium">{safeTitle(record.title)}</td>
              <td className="py-2 pr-3">{record.platform}</td>
              <td className="py-2 pr-3">
                <NoViewBadge record={record} />
              </td>
              <td className="py-2 pr-3 text-right">{formatCompact(record.likes)}</td>
              <td className="py-2 pr-3 text-right">{formatCompact(record.comments)}</td>
              <td className="py-2 pr-3 text-right">{formatCompact(record.saves)}</td>
              <td className="py-2 pr-3 text-right font-semibold">{formatCompact(record.impactScore)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TopContentTable({ records }: { records: KOLRecord[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1280px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <th className="py-2 pr-3">Caption / Title</th>
            <th className="py-2 pr-3">Creator</th>
            <th className="py-2 pr-3">Platform</th>
            <th className="py-2 pr-3">Format</th>
            <th className="py-2 pr-3">Product</th>
            <th className="py-2 pr-3">Owner</th>
            <th className="py-2 pr-3 text-right">Views</th>
            <th className="py-2 pr-3 text-right">Likes</th>
            <th className="py-2 pr-3 text-right">Comments</th>
            <th className="py-2 pr-3 text-right">Saves</th>
            <th className="py-2 pr-3 text-right">Engagement</th>
            <th className="py-2 pr-3 text-right">ER</th>
            <th className="py-2 pr-3 text-right">Impact</th>
            <th className="py-2 pr-3">Published</th>
            <th className="py-2 pr-3">Link</th>
          </tr>
        </thead>
        <tbody>
          {records.map((record) => (
            <tr key={record.contentKey} className="border-b border-slate-100 align-top last:border-0 dark:border-slate-800">
              <td className="max-w-80 py-2 pr-3">
                <div className="line-clamp-2 font-medium">{safeTitle(record.title)}</div>
                {!record.hasViewData && <NoViewBadge record={record} />}
              </td>
              <td className="max-w-44 truncate py-2 pr-3">{record.creatorName}</td>
              <td className="py-2 pr-3">{record.platform}</td>
              <td className="max-w-48 truncate py-2 pr-3">{record.contentFormat}</td>
              <td className="max-w-40 truncate py-2 pr-3">{record.product}</td>
              <td className="py-2 pr-3">{record.owner}</td>
              <td className="py-2 pr-3 text-right">{formatCompact(record.resolvedViews)}</td>
              <td className="py-2 pr-3 text-right">{formatCompact(record.likes)}</td>
              <td className="py-2 pr-3 text-right">{formatCompact(record.comments)}</td>
              <td className="py-2 pr-3 text-right">{formatCompact(record.saves)}</td>
              <td className="py-2 pr-3 text-right">{formatCompact(record.engagement)}</td>
              <td className="py-2 pr-3 text-right">{formatPercent(record.viewEr)}</td>
              <td className="py-2 pr-3 text-right font-semibold">{formatCompact(record.impactScore)}</td>
              <td className="py-2 pr-3">{formatDateOnly(record.publishedAt)}</td>
              <td className="py-2 pr-3">
                {record.link || record.url ? (
                  <a
                    href={record.link || record.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-sea hover:underline dark:text-teal-300"
                  >
                    Open
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  "—"
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NoViewBadge({ record }: { record: KOLRecord }) {
  if (record.hasViewData) return null;
  return (
    <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-200">
      <CircleSlash className="h-3 w-3" />
      {record.noViewDataReason ?? "No View Data"}
    </span>
  );
}

function InsightList({ insights, compact = false }: { insights: string[]; compact?: boolean }) {
  return (
    <div className={clsx("space-y-3", compact && "text-sm")}>
      {insights.map((insight, index) => (
        <div
          key={insight}
          className="rounded-md border border-slate-200 bg-slate-50 p-3 leading-7 text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
        >
          <span className="mr-2 font-semibold text-sea dark:text-teal-300">{index + 1}.</span>
          {insight}
        </div>
      ))}
    </div>
  );
}

function DriverStack({
  products,
  platforms,
  formats,
}: {
  products: GroupSummary[];
  platforms: GroupSummary[];
  formats: GroupSummary[];
}) {
  return (
    <div className="space-y-4">
      <DriverBlock label="Products" groups={products} />
      <DriverBlock label="Platforms" groups={platforms} />
      <DriverBlock label="Formats" groups={formats} />
    </div>
  );
}

function DriverBlock({ label, groups }: { label: string; groups: GroupSummary[] }) {
  return (
    <div>
      <div className="mb-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">{label}</div>
      <div className="space-y-2">
        {groups.length === 0 && <div className="text-sm text-slate-500">No driver data.</div>}
        {groups.slice(0, 5).map((group) => {
          const isUp = (group.change ?? 0) >= 0;
          return (
            <div key={group.name} className="flex items-center justify-between gap-3 rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-950">
              <span className="truncate text-sm font-medium">{group.name}</span>
              <span className={clsx("text-sm font-semibold", isUp ? "text-emerald-600 dark:text-emerald-300" : "text-rose-600 dark:text-rose-300")}>
                {formatChange(group.change, "compact")}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function DataHealth({ dataset }: { dataset: CleanDataset }) {
  return (
    <div className="mt-8 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
      <div className="mb-2 font-semibold text-slate-800 dark:text-slate-100">Data QA</div>
      <div className="space-y-1.5">
        <div className="flex justify-between">
          <span>Raw rows</span>
          <span>{formatNumber(dataset.quality.rawRows)}</span>
        </div>
        <div className="flex justify-between">
          <span>Deduped rows</span>
          <span>{formatNumber(dataset.quality.dedupedRows)}</span>
        </div>
        <div className="flex justify-between">
          <span>Duplicates removed</span>
          <span>{formatNumber(dataset.quality.removedDuplicates)}</span>
        </div>
        <div className="flex justify-between">
          <span>No view data</span>
          <span>{formatNumber(dataset.quality.missingBothViews)}</span>
        </div>
        <div className="flex justify-between">
          <span>Missing dates</span>
          <span>{formatNumber(dataset.quality.missingPublishedAt)}</span>
        </div>
      </div>
    </div>
  );
}

function QualityList({ dataset, model }: { dataset: CleanDataset; model: DashboardModel }) {
  const rows = [
    ["Raw rows", formatNumber(dataset.quality.rawRows)],
    ["Meaningful rows", formatNumber(dataset.quality.meaningfulRows)],
    ["Deduped rows", formatNumber(dataset.quality.dedupedRows)],
    ["Duplicate groups", formatNumber(dataset.quality.duplicateGroups)],
    ["Rows excluded from trends", formatNumber(dataset.quality.missingPublishedAt)],
    ["No view data rows", formatNumber(dataset.quality.missingBothViews)],
    ["Engagement-only rows", formatNumber(dataset.quality.engagementOnlyRows)],
    ["Negative metrics cleaned", formatNumber(dataset.quality.negativeMetricRows)],
    ["Current period rows", formatNumber(model.currentRecords.length)],
    ["Previous period rows", formatNumber(model.previousRecords.length)],
  ];
  return (
    <div className="space-y-2 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-950">
          <span className="text-slate-500 dark:text-slate-400">{label}</span>
          <span className="font-semibold">{value}</span>
        </div>
      ))}
    </div>
  );
}

function EmptyState() {
  return <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">No data for this view.</div>;
}

function metricValue(record: KOLRecord, metric: SortMetric): number {
  const value = record[metric];
  return typeof value === "number" && Number.isFinite(value) ? value : -1;
}

function baseChartColors(darkMode: boolean) {
  return {
    text: darkMode ? "#cbd5e1" : "#475569",
    grid: darkMode ? "#334155" : "#e2e8f0",
    axis: darkMode ? "#64748b" : "#94a3b8",
    teal: "#0f766e",
    coral: "#dc5f57",
    amber: "#d97706",
    indigo: "#4f46e5",
    slate: darkMode ? "#94a3b8" : "#64748b",
  };
}

function trendOption(trend: ReturnType<typeof buildTrend>, darkMode: boolean): EChartsOption {
  const colors = baseChartColors(darkMode);
  return {
    color: [colors.teal, colors.coral, colors.amber],
    tooltip: { trigger: "axis" },
    legend: { top: 0, textStyle: { color: colors.text } },
    grid: { left: 44, right: 24, top: 42, bottom: 36 },
    xAxis: {
      type: "category",
      data: trend.map((point) => point.label),
      axisLabel: { color: colors.text },
      axisLine: { lineStyle: { color: colors.axis } },
    },
    yAxis: [
      {
        type: "value",
        name: "Views",
        axisLabel: { color: colors.text, formatter: (value: number) => formatCompact(value) },
        splitLine: { lineStyle: { color: colors.grid } },
      },
      {
        type: "value",
        name: "Count",
        axisLabel: { color: colors.text },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: "Views",
        type: "line",
        smooth: true,
        data: trend.map((point) => point.views),
        areaStyle: { opacity: 0.08 },
        symbolSize: 5,
      },
      {
        name: "Engagement",
        type: "line",
        smooth: true,
        yAxisIndex: 1,
        data: trend.map((point) => point.engagement),
        symbolSize: 5,
      },
      {
        name: "Content",
        type: "bar",
        yAxisIndex: 1,
        data: trend.map((point) => point.contentCount),
        barMaxWidth: 18,
        itemStyle: { opacity: 0.75 },
      },
    ],
  };
}

function erTrendOption(trend: ReturnType<typeof buildTrend>, darkMode: boolean): EChartsOption {
  const colors = baseChartColors(darkMode);
  return {
    color: [colors.indigo],
    tooltip: {
      trigger: "axis",
      valueFormatter: (value) => formatPercent(Number(value)),
    },
    grid: { left: 48, right: 24, top: 24, bottom: 36 },
    xAxis: {
      type: "category",
      data: trend.map((point) => point.label),
      axisLabel: { color: colors.text },
      axisLine: { lineStyle: { color: colors.axis } },
    },
    yAxis: {
      type: "value",
      axisLabel: { color: colors.text, formatter: (value: number) => formatPercent(value, 0) },
      splitLine: { lineStyle: { color: colors.grid } },
    },
    series: [
      {
        name: "Engagement Rate",
        type: "line",
        smooth: true,
        data: trend.map((point) => point.er),
        connectNulls: false,
        areaStyle: { opacity: 0.08 },
        symbolSize: 6,
      },
    ],
  };
}

function barOption(groups: GroupSummary[], metric: ShareMetric, darkMode: boolean): EChartsOption {
  const colors = baseChartColors(darkMode);
  const data = [...groups].slice(0, 12).reverse();
  return {
    color: [colors.teal],
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      valueFormatter: (value) => (metric === "content" ? formatNumber(Number(value)) : formatCompact(Number(value))),
    },
    grid: { left: 130, right: 24, top: 20, bottom: 24 },
    xAxis: {
      type: "value",
      axisLabel: { color: colors.text, formatter: (value: number) => formatCompact(value) },
      splitLine: { lineStyle: { color: colors.grid } },
    },
    yAxis: {
      type: "category",
      data: data.map((group) => group.name),
      axisLabel: { color: colors.text, width: 112, overflow: "truncate" },
      axisLine: { lineStyle: { color: colors.axis } },
    },
    series: [
      {
        name: metricLabel(metric),
        type: "bar",
        data: data.map((group) => getMetricValue(group, metric) ?? 0),
        barMaxWidth: 20,
        itemStyle: { borderRadius: [0, 4, 4, 0] },
      },
    ],
  };
}

function shareDonutOption(groups: GroupSummary[], metric: ShareMetric, darkMode: boolean): EChartsOption {
  const colors = baseChartColors(darkMode);
  return {
    color: [colors.teal, colors.coral, colors.amber, colors.indigo, "#0891b2", "#7c3aed", "#65a30d"],
    tooltip: {
      trigger: "item",
      valueFormatter: (value) => (metric === "content" ? formatNumber(Number(value)) : formatCompact(Number(value))),
    },
    legend: {
      bottom: 0,
      type: "scroll",
      textStyle: { color: colors.text },
    },
    series: [
      {
        name: metricLabel(metric),
        type: "pie",
        radius: ["46%", "70%"],
        center: ["50%", "43%"],
        avoidLabelOverlap: true,
        label: { color: colors.text, formatter: "{b}" },
        data: groups.slice(0, 8).map((group) => ({
          name: group.name,
          value: getMetricValue(group, metric) ?? 0,
        })),
      },
    ],
  };
}

function erBarOption(groups: GroupSummary[], darkMode: boolean): EChartsOption {
  const colors = baseChartColors(darkMode);
  const data = groups.filter((group) => group.averageEr !== null).slice(0, 10).reverse();
  return {
    color: [colors.indigo],
    tooltip: { trigger: "axis", valueFormatter: (value) => formatPercent(Number(value)) },
    grid: { left: 120, right: 24, top: 20, bottom: 24 },
    xAxis: {
      type: "value",
      axisLabel: { color: colors.text, formatter: (value: number) => formatPercent(value, 0) },
      splitLine: { lineStyle: { color: colors.grid } },
    },
    yAxis: {
      type: "category",
      data: data.map((group) => group.name),
      axisLabel: { color: colors.text },
      axisLine: { lineStyle: { color: colors.axis } },
    },
    series: [
      {
        name: "Average ER",
        type: "bar",
        data: data.map((group) => group.averageEr ?? 0),
        barMaxWidth: 20,
        itemStyle: { borderRadius: [0, 4, 4, 0] },
      },
    ],
  };
}

function productHeatmapOption(records: KOLRecord[], metric: HeatmapMetric, darkMode: boolean): EChartsOption {
  const colors = baseChartColors(darkMode);
  const topProducts = groupSummaries(records, (record) => record.product, metric)
    .slice(0, 12)
    .map((group) => group.name);
  const weekSet = new Set<string>();
  const matrix = new Map<string, number>();

  for (const record of records) {
    if (!record.publishedAt || !topProducts.includes(record.product)) continue;
    const week = format(startOfWeek(record.publishedAt, { weekStartsOn: 1 }), "yyyy-MM-dd");
    weekSet.add(week);
    const key = `${week}__${record.product}`;
    matrix.set(key, (matrix.get(key) ?? 0) + heatmapRecordValue(record, metric));
  }

  const weeks = Array.from(weekSet).sort();
  const data: Array<[number, number, number]> = [];
  weeks.forEach((week, weekIndex) => {
    topProducts.forEach((product, productIndex) => {
      data.push([weekIndex, productIndex, matrix.get(`${week}__${product}`) ?? 0]);
    });
  });

  return {
    tooltip: {
      position: "top",
      formatter: (params: unknown) => {
        const tooltipParams = Array.isArray(params) ? params[0] : params;
        const value = (tooltipParams as { value?: unknown })?.value;
        const point = Array.isArray(value) ? (value as number[]) : [0, 0, 0];
        const pointValue = point[2] ?? 0;
        const product = topProducts[point[1] ?? 0];
        const week = weeks[point[0] ?? 0];
        return [
          `Product: ${product}`,
          `Week: ${format(new Date(`${week}T00:00:00`), "MMM d")}`,
          `Metric: ${heatmapMetricName(metric)}`,
          `Value: ${heatmapDisplayValue(Number(pointValue), metric)}`,
        ].join("<br/>");
      },
    },
    grid: { left: 130, right: 24, top: 24, bottom: 54 },
    xAxis: {
      type: "category",
      data: weeks.map((week) => format(new Date(`${week}T00:00:00`), "MMM d")),
      axisLabel: { color: colors.text },
      axisLine: { lineStyle: { color: colors.axis } },
    },
    yAxis: {
      type: "category",
      data: topProducts,
      axisLabel: { color: colors.text, width: 112, overflow: "truncate" },
      axisLine: { lineStyle: { color: colors.axis } },
    },
    visualMap: {
      min: 0,
      max: Math.max(...data.map((item) => item[2]), 1),
      calculable: true,
      orient: "horizontal",
      left: "center",
      bottom: 0,
      text: ["High", "Low"],
      formatter: (value: unknown) => heatmapDisplayValue(Number(value ?? 0), metric),
      textStyle: { color: colors.text },
      inRange: { color: ["#ecfeff", "#14b8a6", "#0f766e"] },
    },
    series: [
      {
        name: heatmapMetricName(metric),
        type: "heatmap",
        data,
        emphasis: {
          itemStyle: {
            shadowBlur: 10,
            shadowColor: "rgba(15, 118, 110, 0.35)",
          },
        },
      },
    ],
  };
}

function teamStackOption(records: KOLRecord[], darkMode: boolean): EChartsOption {
  const colors = baseChartColors(darkMode);
  const topOwners = groupSummaries(records, (record) => record.owner, "engagement")
    .slice(0, 6)
    .map((group) => group.name);
  const dateSet = new Set<string>();
  const matrix = new Map<string, number>();

  for (const record of records) {
    if (!record.publishedAt || !topOwners.includes(record.owner)) continue;
    const date = format(record.publishedAt, "yyyy-MM-dd");
    dateSet.add(date);
    const key = `${date}__${record.owner}`;
    matrix.set(key, (matrix.get(key) ?? 0) + record.engagement);
  }

  const dates = Array.from(dateSet).sort();
  return {
    color: [colors.teal, colors.coral, colors.amber, colors.indigo, "#0891b2", "#65a30d"],
    tooltip: { trigger: "axis" },
    legend: { top: 0, textStyle: { color: colors.text } },
    grid: { left: 54, right: 24, top: 48, bottom: 36 },
    xAxis: {
      type: "category",
      data: dates.map((date) => format(new Date(`${date}T00:00:00`), "MMM d")),
      axisLabel: { color: colors.text },
      axisLine: { lineStyle: { color: colors.axis } },
    },
    yAxis: {
      type: "value",
      axisLabel: { color: colors.text, formatter: (value: number) => formatCompact(value) },
      splitLine: { lineStyle: { color: colors.grid } },
    },
    series: topOwners.map((owner) => ({
      name: owner,
      type: "line",
      smooth: true,
      stack: "engagement",
      areaStyle: { opacity: 0.08 },
      data: dates.map((date) => matrix.get(`${date}__${owner}`) ?? 0),
      symbolSize: 4,
    })),
  };
}
