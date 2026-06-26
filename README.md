# Keychron KOL Performance Analytics Dashboard

Production-ready Next.js dashboard for Keychron KOL weekly, bi-weekly, monthly, and custom-period reporting.

## Data Source

The default dataset is generated from:

`/Users/keychron/Downloads/Meta社媒数据监控 (2).xlsx`

The original spreadsheet is not modified. The dashboard reads a converted raw JSON copy at:

`public/data/kol-source.json`

To regenerate it from the workbook:

```bash
npm run convert:data
```

You can also upload a fresh `.xlsx`, `.xls`, or `.csv` file directly in the dashboard.

## Run Locally

```bash
npm run dev -- --hostname 127.0.0.1 --port 3000
```

Open:

`http://127.0.0.1:3000`

## Production Check

```bash
npm run typecheck
npm run build
npm run start -- --hostname 127.0.0.1 --port 3000
```

## Reporting Logic

- `Published At` is used for weekly, bi-weekly, monthly, and custom period assignment.
- `Scape Time / Scrape Time` is used only as refresh/capture metadata.
- Views use only `Video Play Count / 播放次数`.
- `Video View Count / 观看次数` is not used as a fallback source for Views.
- Missing views remain unavailable and are never treated as zero.
- Instagram image/carousel content without views is marked engagement-only.
- Engagement is recomputed as `Likes + Comments`.
- Total Interaction is `Likes + Comments + Saves`.
- View ER is calculated only when `Video Play Count / 播放次数` is greater than zero.
- CPM is displayed only when a valid CPM/cost column exists.
- Duplicate content is deduped by `Video_ID`, then `URL_P`, then `链接`; the latest scrape row is retained.
