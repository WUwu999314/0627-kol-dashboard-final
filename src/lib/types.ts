export type RawRow = Record<string, unknown>;

export interface SourcePayload {
  sourceFile: string;
  generatedAt: string;
  activeSheet: string;
  sheets: Array<{
    name: string;
    rowCount: number;
    columnCount: number;
  }>;
  rows: RawRow[];
}

export interface ColumnMap {
  owner?: string;
  link?: string;
  product?: string;
  authorizedStatus?: string;
  contentFormat?: string;
  creatorCountry?: string;
  platform?: string;
  url?: string;
  videoId?: string;
  updatedStatus?: string;
  playCount?: string;
  publishedAt?: string;
  creatorName?: string;
  creatorId?: string;
  viewCount?: string;
  likes?: string;
  comments?: string;
  duration?: string;
  title?: string;
  scrapeTime?: string;
  saves?: string;
  cpm?: string;
  cost?: string;
  sourceEngagement?: string;
  sourceEngagementRate?: string;
}

export type ViewDataFilter = "all" | "has" | "missing";

export interface FilterState {
  platform: string;
  product: string;
  format: string;
  owner: string;
  authorizedStatus: string;
  updatedStatus: string;
  creator: string;
  viewData: ViewDataFilter;
}

export interface KOLRecord {
  rowId: number;
  sourceRow: number;
  contentKey: string;
  duplicateCount: number;
  owner: string;
  link: string;
  url: string;
  product: string;
  authorizedStatus: string;
  contentFormatRaw: string;
  contentFormat: string;
  creatorCountry: string;
  platformRaw: string;
  platform: string;
  videoId: string;
  updatedStatus: string;
  publishedAt: Date | null;
  publishedAtISO: string | null;
  creatorName: string;
  creatorId: string;
  viewCount: number | null;
  playCount: number | null;
  resolvedViews: number | null;
  likes: number;
  comments: number;
  duration: number | null;
  title: string;
  scrapeTime: Date | null;
  scrapeTimeISO: string | null;
  saves: number;
  cpm: number | null;
  cost: number | null;
  engagement: number;
  totalInteraction: number;
  viewEr: number | null;
  impactScore: number;
  hasViewData: boolean;
  noViewDataReason: string | null;
  issues: string[];
}

export interface DataQualitySummary {
  rawRows: number;
  meaningfulRows: number;
  dedupedRows: number;
  removedDuplicates: number;
  duplicateGroups: number;
  missingPublishedAt: number;
  missingBothViews: number;
  engagementOnlyRows: number;
  negativeMetricRows: number;
  invalidDateRows: number;
  missingVideoId: number;
  missingSaves: number;
  latestScrapeTime: Date | null;
  latestPublishedAt: Date | null;
}

export interface CleanDataset {
  records: KOLRecord[];
  allRecords: KOLRecord[];
  columnMap: ColumnMap;
  quality: DataQualitySummary;
}

export interface PeriodRange {
  label: string;
  start: Date;
  end: Date;
}

export type PeriodPreset = "biweek" | "week" | "month" | "custom";

export interface KpiSnapshot {
  contentCount: number;
  uniqueContentCount: number;
  activeCreators: number;
  productsCovered: number;
  platformsCovered: number;
  formatsCovered: number;
  totalViews: number | null;
  totalPlayCount: number | null;
  averageViews: number | null;
  medianViews: number | null;
  totalLikes: number;
  totalComments: number;
  totalSaves: number;
  totalEngagement: number;
  totalInteraction: number;
  averageEr: number | null;
  averageCpm: number | null;
  impactScore: number;
  noViewDataCount: number;
}

export interface KpiComparison {
  key: keyof KpiSnapshot;
  label: string;
  format: "number" | "compact" | "percent" | "currency" | "score";
  current: number | null;
  previous: number | null;
  change: number | null;
  changePct: number | null;
  direction: "up" | "down" | "flat" | "na";
  positiveIsGood: boolean;
}

export interface TrendPoint {
  date: string;
  label: string;
  views: number;
  engagement: number;
  interaction: number;
  contentCount: number;
  er: number | null;
}

export interface GroupSummary {
  name: string;
  contentCount: number;
  totalViews: number | null;
  totalPlayCount: number | null;
  likes: number;
  comments: number;
  saves: number;
  engagement: number;
  totalInteraction: number;
  averageViews: number | null;
  averageEr: number | null;
  averageCpm: number | null;
  impactScore: number;
  share: number | null;
  previousValue?: number | null;
  change?: number | null;
  changePct?: number | null;
}

export interface SelectOption {
  value: string;
  label: string;
  count?: number;
}
