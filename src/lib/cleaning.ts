import type {
  CleanDataset,
  ColumnMap,
  DataQualitySummary,
  KOLRecord,
  RawRow,
  SelectOption,
} from "@/lib/types";

const UNKNOWN = "Unknown";

const FIELD_ALIASES: Record<keyof ColumnMap, string[]> = {
  owner: ["负责的同事", "owner", "responsible", "team member"],
  link: ["链接", "link", "content link", "url"],
  product: ["产品型号", "product model", "product", "model"],
  authorizedStatus: ["是否授权", "authorized status", "authorization"],
  contentFormat: ["内容格式", "content format", "format"],
  creatorCountry: ["creator country", "country"],
  platform: ["平台", "platform"],
  url: ["url_p", "normalized url", "post url", "url p"],
  videoId: ["video_id", "video id", "content id"],
  updatedStatus: ["是否更新", "updated status", "update status"],
  playCount: ["video play count 播放次数", "video play count", "play count", "播放次数"],
  publishedAt: ["published at 发布时间", "published at", "发布时间", "publish date"],
  creatorName: ["博主名称", "creator name", "creator"],
  creatorId: ["id", "creator id"],
  viewCount: ["video view count 观看次数", "video view count", "view count", "观看次数"],
  likes: ["likes 点赞", "likes", "点赞"],
  comments: ["comments 评论", "comments", "评论"],
  duration: ["video duration 时长", "video duration", "duration", "时长"],
  title: ["caption/title 文案标题", "caption title", "caption", "title", "文案标题"],
  scrapeTime: ["scape time 抓取时间", "scrape time 抓取时间", "scape time", "scrape time", "抓取时间"],
  saves: ["collect 收藏", "collect", "saves", "收藏"],
  cpm: ["cpm", "cpm cost views", "cpm （cost/views）"],
  cost: ["成本 usd", "cost usd", "cost"],
  sourceEngagement: ["engagement 互动量 comments + likes", "engagement", "互动量"],
  sourceEngagementRate: [
    "engagement rate 互动率 comments + likes / views",
    "engagement rate",
    "互动率",
  ],
};

export function normalizeHeader(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/[()（）]/g, "")
    .replace(/\s*\/\s*/g, "/")
    .trim()
    .toLowerCase();
}

function includesToken(header: string, alias: string): boolean {
  const normalizedAlias = normalizeHeader(alias);
  return header === normalizedAlias || header.includes(normalizedAlias);
}

export function buildColumnMap(rows: RawRow[]): ColumnMap {
  const keys = Object.keys(rows[0] ?? {});
  const normalized = keys.map((key) => ({ key, normalized: normalizeHeader(key) }));
  const map: ColumnMap = {};

  for (const [field, aliases] of Object.entries(FIELD_ALIASES) as Array<
    [keyof ColumnMap, string[]]
  >) {
    const match = normalized.find(({ normalized: header }) =>
      aliases.some((alias) => includesToken(header, alias)),
    );
    if (match) {
      map[field] = match.key;
    }
  }

  return map;
}

function rawValue(row: RawRow, key?: string): unknown {
  return key ? row[key] : null;
}

export function asText(value: unknown, fallback = ""): string {
  if (value === null || value === undefined) return fallback;
  if (value instanceof Date) return value.toISOString();
  const text = String(value).replace(/\s+/g, " ").trim();
  if (!text || text.toLowerCase() === "nan") return fallback;
  return text;
}

export function parseNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value instanceof Date) return Math.max(0, Math.round((value.getTime() / 86400000) + 25569));

  const raw = String(value).trim();
  if (!raw || /^#/.test(raw) || /^(na|n\/a|null|none|—|-|nan)$/i.test(raw)) {
    return null;
  }

  const accidentalExcelDate = raw.match(/^(190\d|191\d)-\d{2}-\d{2}/);
  if (accidentalExcelDate) {
    const date = new Date(raw);
    if (!Number.isNaN(date.getTime())) {
      return Math.max(0, Math.round((date.getTime() / 86400000) + 25569));
    }
  }

  let text = raw.replace(/,/g, "").replace(/\s/g, "");
  const isPercent = text.endsWith("%");
  if (isPercent) text = text.slice(0, -1);

  let multiplier = 1;
  if (/k$/i.test(text)) {
    multiplier = 1_000;
    text = text.slice(0, -1);
  } else if (/m$/i.test(text)) {
    multiplier = 1_000_000;
    text = text.slice(0, -1);
  } else if (/b$/i.test(text)) {
    multiplier = 1_000_000_000;
    text = text.slice(0, -1);
  }

  const parsed = Number(text);
  if (!Number.isFinite(parsed)) return null;
  const valueNumber = parsed * multiplier;
  return isPercent ? valueNumber / 100 : valueNumber;
}

function excelSerialToDate(value: number): Date | null {
  if (!Number.isFinite(value) || value < 1) return null;
  const ms = Math.round((value - 25569) * 86400 * 1000);
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === "number") return excelSerialToDate(value);

  const text = String(value).trim();
  if (!text || /^#/.test(text)) return null;

  const match = text.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
  );
  if (match) {
    const [, year, month, day, hour = "0", minute = "0", second = "0"] = match;
    const date = new Date(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
    );
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const fallback = new Date(text);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function dateToISO(date: Date | null): string | null {
  return date ? date.toISOString() : null;
}

function cleanMetric(value: unknown, issues: string[], issueName: string): number {
  const parsed = parseNumber(value);
  if (parsed === null) return 0;
  if (parsed < 0) {
    issues.push(issueName);
    return 0;
  }
  return parsed;
}

function cleanOptionalPositive(value: unknown, issues: string[], issueName: string): number | null {
  const parsed = parseNumber(value);
  if (parsed === null) return null;
  if (parsed < 0) {
    issues.push(issueName);
    return null;
  }
  return parsed;
}

export function normalizePlatform(value: string): string {
  const text = value.trim();
  const lower = text.toLowerCase();
  if (!text) return UNKNOWN;
  if (lower.includes("instagram") || /^ig\b/.test(lower)) return "Instagram";
  if (lower.includes("youtube") || /^yt\b/.test(lower)) return "YouTube";
  if (lower.includes("tiktok") || /^tt\b/.test(lower)) return "TikTok";
  if (lower.includes("fb") || lower.includes("facebook")) return "Facebook Reels";
  if (lower === "x" || lower.includes("twitter")) return "X";
  if (text.includes("其他") || lower.includes("other")) return "Other";
  return text;
}

export function normalizeFormat(value: string, platform: string): string {
  const text = value.trim();
  const lower = text.toLowerCase();
  if (!text) return UNKNOWN;
  if (text.includes("IG 图文") || lower.includes("carousel")) return "Instagram Post / Carousel";
  if (text.includes("IG 视频") || lower.includes("reel")) return "Instagram Video / Reel";
  if (text.includes("TT 视频") || lower.includes("tiktok")) return "TikTok Video";
  if (lower.includes("short") || text.includes("YT Shorts")) return "YouTube Shorts";
  if (text.includes("YT 长视频") || lower.includes("long")) return "YouTube Long Video";
  if (text.includes("YT 植入") || lower.includes("integration")) return "YouTube Integration";
  if (text.includes("FB") || platform === "Facebook Reels") return "Facebook Reel / Video";
  if (text.includes("X图文")) return "X Image Post";
  if (text === "X") return "X Post";
  return text;
}

export function normalizeProduct(value: string): string {
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return UNKNOWN;
  return text
    .replace(/\bK2HE\b/gi, "K2 HE")
    .replace(/\bQ1HE\b/gi, "Q1 HE")
    .replace(/\bK10HE\b/gi, "K10 HE")
    .replace(/\bQ6\s*ultra\b/gi, "Q6 Ultra")
    .replace(/\bQ1\s*ultra\b/gi, "Q1 Ultra")
    .replace(/\b8k\b/gi, "8K")
    .trim();
}

function normalizeKey(value: string): string {
  return value.trim().toLowerCase().replace(/\/$/, "");
}

function isMeaningful(record: Pick<KOLRecord, "link" | "url" | "title" | "platform" | "product" | "publishedAt">) {
  return Boolean(
    record.link ||
      record.url ||
      record.title ||
      record.publishedAt ||
      record.platform !== UNKNOWN ||
      record.product !== UNKNOWN,
  );
}

function buildContentKey(videoId: string, url: string, link: string, rowId: number): string {
  const videoKey = normalizeKey(videoId);
  if (videoKey) return `video:${videoKey}`;
  const urlKey = normalizeKey(url);
  if (urlKey) return `url:${urlKey}`;
  const linkKey = normalizeKey(link);
  if (linkKey) return `link:${linkKey}`;
  return `row:${rowId}`;
}

function makeRecord(row: RawRow, map: ColumnMap, index: number): KOLRecord {
  const issues: string[] = [];
  const owner = asText(rawValue(row, map.owner), UNKNOWN);
  const link = asText(rawValue(row, map.link));
  const product = normalizeProduct(asText(rawValue(row, map.product), UNKNOWN));
  const authorizedStatus = asText(rawValue(row, map.authorizedStatus), UNKNOWN);
  const platformRaw = asText(rawValue(row, map.platform), UNKNOWN);
  const platform = normalizePlatform(platformRaw);
  const contentFormatRaw = asText(rawValue(row, map.contentFormat), UNKNOWN);
  const contentFormat = normalizeFormat(contentFormatRaw, platform);
  const creatorCountry = asText(rawValue(row, map.creatorCountry), UNKNOWN);
  const url = asText(rawValue(row, map.url), link);
  const videoId = asText(rawValue(row, map.videoId));
  const updatedStatus = asText(rawValue(row, map.updatedStatus), UNKNOWN);
  const publishedAt = parseDate(rawValue(row, map.publishedAt));
  const creatorName = asText(rawValue(row, map.creatorName), UNKNOWN);
  const creatorId = asText(rawValue(row, map.creatorId));
  const viewCount = cleanOptionalPositive(rawValue(row, map.viewCount), issues, "negative_views");
  const playCount = cleanOptionalPositive(rawValue(row, map.playCount), issues, "negative_play_count");
  const likes = cleanMetric(rawValue(row, map.likes), issues, "negative_likes");
  const comments = cleanMetric(rawValue(row, map.comments), issues, "negative_comments");
  const duration = cleanOptionalPositive(rawValue(row, map.duration), issues, "negative_duration");
  const title = asText(rawValue(row, map.title));
  const scrapeTime = parseDate(rawValue(row, map.scrapeTime));
  const saves = cleanMetric(rawValue(row, map.saves), issues, "negative_saves");
  const cpm = cleanOptionalPositive(rawValue(row, map.cpm), issues, "negative_cpm");
  const cost = cleanOptionalPositive(rawValue(row, map.cost), issues, "negative_cost");
  const resolvedViews = playCount;
  const hasViewData = resolvedViews !== null && resolvedViews > 0;
  const engagement = likes + comments;
  const totalInteraction = engagement + saves;
  const viewEr = hasViewData && resolvedViews ? engagement / resolvedViews : null;
  const impactScore = hasViewData
    ? resolvedViews * 0.3 + likes + comments * 2 + saves * 3
    : likes + comments * 2 + saves * 3;

  if (!publishedAt) issues.push("missing_or_invalid_published_at");
  if (!scrapeTime) issues.push("missing_or_invalid_scrape_time");
  if (!videoId) issues.push("missing_video_id");
  if (!hasViewData) issues.push("missing_view_data");
  if (!map.cpm) issues.push("missing_cpm_column");

  const noViewDataReason = hasViewData
    ? null
    : contentFormat === "Instagram Post / Carousel"
      ? "Engagement Only"
      : "No View Data";

  return {
    rowId: index + 1,
    sourceRow: index + 2,
    contentKey: buildContentKey(videoId, url, link, index + 1),
    duplicateCount: 1,
    owner,
    link,
    url,
    product,
    authorizedStatus,
    contentFormatRaw,
    contentFormat,
    creatorCountry,
    platformRaw,
    platform,
    videoId,
    updatedStatus,
    publishedAt,
    publishedAtISO: dateToISO(publishedAt),
    creatorName,
    creatorId,
    viewCount,
    playCount,
    resolvedViews: hasViewData ? resolvedViews : null,
    likes,
    comments,
    duration,
    title,
    scrapeTime,
    scrapeTimeISO: dateToISO(scrapeTime),
    saves,
    cpm,
    cost,
    engagement,
    totalInteraction,
    viewEr,
    impactScore,
    hasViewData,
    noViewDataReason,
    issues,
  };
}

function byLatestScrape(a: KOLRecord, b: KOLRecord): number {
  const aTime = a.scrapeTime?.getTime() ?? 0;
  const bTime = b.scrapeTime?.getTime() ?? 0;
  if (bTime !== aTime) return bTime - aTime;
  return b.rowId - a.rowId;
}

export function cleanRows(rows: RawRow[]): CleanDataset {
  const columnMap = buildColumnMap(rows);
  const allRecords = rows
    .map((row, index) => makeRecord(row, columnMap, index))
    .filter(isMeaningful);

  const groups = new Map<string, KOLRecord[]>();
  for (const record of allRecords) {
    const group = groups.get(record.contentKey) ?? [];
    group.push(record);
    groups.set(record.contentKey, group);
  }

  const records = Array.from(groups.values())
    .map((group) => {
      const sorted = [...group].sort(byLatestScrape);
      return {
        ...sorted[0],
        duplicateCount: group.length,
        issues: group.length > 1 ? [...sorted[0].issues, "duplicate_content_key"] : sorted[0].issues,
      };
    })
    .sort((a, b) => {
      const bDate = b.publishedAt?.getTime() ?? 0;
      const aDate = a.publishedAt?.getTime() ?? 0;
      return bDate - aDate;
    });

  const quality: DataQualitySummary = {
    rawRows: rows.length,
    meaningfulRows: allRecords.length,
    dedupedRows: records.length,
    removedDuplicates: allRecords.length - records.length,
    duplicateGroups: Array.from(groups.values()).filter((group) => group.length > 1).length,
    missingPublishedAt: records.filter((record) => !record.publishedAt).length,
    missingBothViews: records.filter((record) => !record.hasViewData).length,
    engagementOnlyRows: records.filter((record) => record.noViewDataReason === "Engagement Only").length,
    negativeMetricRows: records.filter((record) =>
      record.issues.some((issue) => issue.startsWith("negative_")),
    ).length,
    invalidDateRows: records.filter((record) =>
      record.issues.includes("missing_or_invalid_published_at"),
    ).length,
    missingVideoId: records.filter((record) => !record.videoId).length,
    missingSaves: records.filter((record) => record.saves === 0).length,
    latestScrapeTime: maxDate(records.map((record) => record.scrapeTime)),
    latestPublishedAt: maxDate(records.map((record) => record.publishedAt)),
  };

  return {
    records,
    allRecords,
    columnMap,
    quality,
  };
}

export function maxDate(dates: Array<Date | null>): Date | null {
  const timestamps = dates
    .filter((date): date is Date => date instanceof Date && !Number.isNaN(date.getTime()))
    .map((date) => date.getTime());
  if (!timestamps.length) return null;
  return new Date(Math.max(...timestamps));
}

export function minDate(dates: Array<Date | null>): Date | null {
  const timestamps = dates
    .filter((date): date is Date => date instanceof Date && !Number.isNaN(date.getTime()))
    .map((date) => date.getTime());
  if (!timestamps.length) return null;
  return new Date(Math.min(...timestamps));
}

function optionSort(a: SelectOption, b: SelectOption): number {
  if ((b.count ?? 0) !== (a.count ?? 0)) return (b.count ?? 0) - (a.count ?? 0);
  return a.label.localeCompare(b.label);
}

export function buildOptions(records: KOLRecord[], getter: (record: KOLRecord) => string): SelectOption[] {
  const counts = new Map<string, number>();
  for (const record of records) {
    const value = getter(record) || UNKNOWN;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([value, count]) => ({ value, label: value, count }))
    .sort(optionSort);
}
