import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import XLSX from "xlsx";

const defaultSource = "/Users/keychron/Downloads/Meta社媒数据监控 (2).xlsx";
const sourceFile = process.env.KOL_SOURCE_XLSX || defaultSource;
const outputFile = path.join(process.cwd(), "public", "data", "kol-source.json");

const workbook = XLSX.readFile(sourceFile, {
  cellDates: false,
  cellFormula: false,
  cellNF: false,
  cellText: false,
});

const sheets = workbook.SheetNames.map((name) => {
  const sheet = workbook.Sheets[name];
  const rows = XLSX.utils.sheet_to_json(sheet, {
    defval: null,
    raw: true,
  });
  return {
    name,
    rowCount: rows.length,
    columnCount: rows.length > 0 ? Object.keys(rows[0]).length : 0,
    rows,
  };
});

const activeSheet = sheets
  .filter((sheet) => sheet.rowCount > 0)
  .sort((a, b) => b.rowCount - a.rowCount)[0];

if (!activeSheet) {
  throw new Error("No populated worksheet found in source workbook.");
}

const payload = {
  sourceFile,
  generatedAt: new Date().toISOString(),
  sheets: sheets.map(({ name, rowCount, columnCount }) => ({
    name,
    rowCount,
    columnCount,
  })),
  activeSheet: activeSheet.name,
  rows: activeSheet.rows,
};

await fs.mkdir(path.dirname(outputFile), { recursive: true });
await fs.writeFile(outputFile, `${JSON.stringify(payload)}\n`, "utf8");

console.log(
  `Converted ${activeSheet.rowCount} rows from "${activeSheet.name}" to ${outputFile}`,
);
