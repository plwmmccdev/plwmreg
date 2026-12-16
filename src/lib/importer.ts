import * as XLSX from "xlsx";
import Fuse from "fuse.js";
import natural from "natural";
const { LevenshteinDistance } = natural;
import { createHash } from "node:crypto";
import { z } from "zod";
import { categories, normalizeCategory, normalizedName } from "./domain";
import { GoogleGenAI } from "@google/genai";
export const participantSchema = z.object({
  name: z.string().trim().min(2).max(160),
  gender: z.enum(["Male", "Female"]),
  category: z
    .string()
    .refine(
      (v) => (categories as readonly string[]).includes(v),
      "Choose a known category",
    ),
  membership: z.enum(["Member", "Newcomer"]),
  lodging_pref: z.enum(["Lodging", "Tent", "Stay Out"]),
  registration: z.coerce.number().finite().min(0).max(1000000),
  transport: z.coerce.number().finite().min(0).max(1000000),
  cell_group_id: z.string().uuid().nullable().optional(),
  requested_lodging: z.string().max(200).nullable().optional(),
  notes: z.string().max(1000).optional().nullable(),
  imported_paid: z.coerce.number().finite().min(0).max(1000000).optional(),
});
export type ParticipantInput = z.infer<typeof participantSchema>;
export type Issue = {
  kind: string;
  severity: "error" | "warning";
  message: string;
  candidate?: string;
  score?: number;
};
export const fingerprint = (b: Buffer) =>
  createHash("sha256").update(b).digest("hex");
const headerAliases: Record<string, string> = {
  "full name": "name",
  name: "name",
  "registrant name": "name",
  gender: "gender",
  sex: "gender",
  group: "category",
  category: "category",
  membership: "membership",
  "member/newcomer": "membership",
  "registration fee": "registration",
  "transportation fee": "transport",
  "amount paid": "imported_paid",
  lodging: "lodging_pref",
  "lodging details": "requested_lodging",
  remarks: "notes",
};
const cleanHeader = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const titleCase = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
export type WorkbookMapping = {
  sheet: string;
  headerRow: number;
  columns: Record<string, number>;
};
export function inspectWorkbook(buffer: Buffer) {
  const wb = XLSX.read(buffer, {
    type: "buffer",
    sheetRows: 35,
    cellFormula: false,
    bookVBA: false,
  });
  if (wb.SheetNames.length > 30)
    throw Error("Workbook contains too many sheets.");
  return wb.SheetNames.map((name) => ({
    name,
    rows: (
      XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], {
        header: 1,
        raw: false,
        defval: "",
        blankrows: true,
      }) as unknown[][]
    )
      .slice(0, 30)
      .map((r, i) => ({
        number: i + 1,
        cells: r.slice(0, 80).map((v) => String(v).slice(0, 80)),
      })),
  }));
}
export function parseWorkbook(buffer: Buffer, options?: WorkbookMapping) {
  const wb = XLSX.read(buffer, {
    type: "buffer",
    sheetRows: 4002,
    cellFormula: true,
    cellDates: false,
    bookVBA: false,
  });
  if (wb.SheetNames.length > 30)
    throw Error("Workbook contains too many sheets.");
  let chosen: {
    sheet: string;
    row: number;
    map: Record<string, number>;
  } | null = null;
  if (options) {
    if (
      !wb.SheetNames.includes(options.sheet) ||
      options.headerRow < 1 ||
      options.headerRow > 30 ||
      !["name", "gender", "category", "membership"].every((k) =>
        Number.isInteger(options.columns[k]),
      )
    )
      throw Error("Choose a sheet, header row and all required columns.");
    chosen = {
      sheet: options.sheet,
      row: options.headerRow - 1,
      map: options.columns,
    };
  }
  for (const sheet of wb.SheetNames) {
    if (chosen) break;
    if (/summary|tally|instruction|nametag|payment/i.test(sheet)) continue;
    const ws = wb.Sheets[sheet];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: true,
      defval: "",
      blankrows: true,
    });
    for (let i = 0; i < Math.min(30, rows.length); i++) {
      const map: Record<string, number> = {};
      rows[i].forEach((v, j) => {
        const k = headerAliases[cleanHeader(String(v))];
        if (k && map[k] === undefined) map[k] = j;
      });
      if (
        ["name", "gender", "category", "membership"].every(
          (k) => map[k] !== undefined,
        )
      ) {
        chosen = { sheet, row: i, map };
        break;
      }
    }
    if (chosen) break;
  }
  if (!chosen)
    throw Error(
      "No registration header found. Required columns are Full Name, Gender, Group and Membership.",
    );
  const ws = wb.Sheets[chosen.sheet];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    raw: true,
    defval: "",
    blankrows: true,
  });
  if (rows.length >= 4002)
    throw Error("Workbook exceeds the 4,000-row import limit.");
  const result: {
    row: number;
    data: Record<string, unknown>;
    issues: Issue[];
    registrationMissing: boolean;
    transportMissing: boolean;
  }[] = [];
  for (let i = chosen.row + 1; i < rows.length; i++) {
    const row = rows[i],
      get = (k: string) =>
        chosen!.map[k] === undefined ? "" : (row[chosen!.map[k]] ?? "");
    const name = String(get("name")).trim();
    if (
      !name ||
      name.startsWith("=") ||
      /^(total|grand total|full name|registrant name)$/i.test(name)
    )
      continue;
    const issues: Issue[] = [];
    const nameCell = ws[XLSX.utils.encode_cell({ r: i, c: chosen.map.name })];
    if (nameCell?.f)
      issues.push({
        kind: "formula",
        severity: "error",
        message: "Participant names cannot be formulas.",
      });
    const pref = String(get("lodging_pref") || "Lodging").trim();
    const data = {
      name,
      gender: titleCase(String(get("gender"))),
      category: normalizeCategory(String(get("category"))),
      membership: titleCase(String(get("membership"))),
      lodging_pref: /^stay out$/i.test(pref)
        ? "Stay Out"
        : /^tent$/i.test(pref)
          ? "Tent"
          : /^lodging$/i.test(pref)
            ? "Lodging"
            : pref,
      registration:
        get("registration") === "" ? 0 : Number(get("registration")),
      transport: get("transport") === "" ? 0 : Number(get("transport")),
      requested_lodging: String(get("requested_lodging")).slice(0, 200),
      imported_paid:
        get("imported_paid") === "" ? 0 : Number(get("imported_paid")),
      notes: String(get("notes")).slice(0, 1000),
    };
    for (const key of ["registration", "transport", "imported_paid"]) {
      const col = chosen.map[key];
      if (col !== undefined && ws[XLSX.utils.encode_cell({ r: i, c: col })]?.f)
        issues.push({
          kind: "formula",
          severity: "warning",
          message:
            "Calculated " + key + " was not evaluated; verify the amount.",
        });
    }
    const parsed = participantSchema.safeParse(data);
    if (!parsed.success)
      issues.push(
        ...parsed.error.issues.map((e) => ({
          kind: "validation",
          severity: "error" as const,
          message: e.path.join(".") + ": " + e.message,
        })),
      );
    result.push({
      row: i + 1,
      data,
      issues,
      registrationMissing: get("registration") === "",
      transportMissing: get("transport") === "",
    });
  }
  if (!result.length) throw Error("No participant rows found.");
  return { sheet: chosen.sheet, rows: result };
}
export type MatchContext = {
  church_id?: string;
  gender?: string;
  category?: string;
  membership?: string;
};
export function findDuplicates(
  incoming: string[],
  existing: ({ id: string; name: string } & MatchContext)[],
  threshold = 0.2,
  contexts: MatchContext[] = [],
): Issue[][] {
  const pool = [
    ...existing.map((e) => ({ ...e, normalized: normalizedName(e.name) })),
    ...incoming.map((name, i) => ({
      ...contexts[i],
      id: "row:" + i,
      name,
      normalized: normalizedName(name),
    })),
  ];
  const fuse = new Fuse(pool, {
    keys: ["normalized"],
    threshold,
    ignoreLocation: true,
    includeScore: true,
  });
  return incoming.map((name, i) => {
    const n = normalizedName(name),
      context = contexts[i];
    return fuse
      .search(n, { limit: 8 })
      .filter(
        (r) =>
          r.item.id !== "row:" + i &&
          (!r.item.id.startsWith("row:") || Number(r.item.id.slice(4)) < i),
      )
      .slice(0, 3)
      .map((r) => {
        const distance = LevenshteinDistance(n, r.item.normalized),
          score =
            1 - distance / Math.max(n.length, r.item.normalized.length, 1);
        const details: string[] = [];
        if (context?.church_id && r.item.church_id)
          details.push(
            context.church_id === r.item.church_id
              ? "same church"
              : "different church",
          );
        if (
          context?.gender &&
          r.item.gender &&
          context.gender !== r.item.gender
        )
          details.push("different gender");
        if (
          context?.category &&
          r.item.category &&
          context.category !== r.item.category
        )
          details.push("different category");
        return {
          kind: "duplicate",
          severity: "warning",
          message:
            (score === 1 ? "Exact name" : "Similar name") +
            ": " +
            r.item.name +
            (details.length ? " · " + details.join(", ") : ""),
          score: Math.round(score * 100),
          candidate: r.item.id,
        };
      });
  });
}
const findingSchema = z
  .array(
    z.object({
      row: z.number().int().min(0),
      category: z.string().max(80),
      explanation: z.string().max(400),
    }),
  )
  .max(100);
export async function analyzeAnomalies(
  rows: { data: Record<string, unknown> }[],
) {
  const minimized = rows.map((r, i) => ({
    row: i,
    category: r.data.category,
    membership: r.data.membership,
    registration: r.data.registration,
    transport: r.data.transport,
  }));
  const rules = minimized.flatMap((r) =>
    r.membership === "Newcomer" &&
    Number(r.registration) > 0 &&
    Number(r.registration) !== 200
      ? [
          {
            row: r.row,
            category: "fee review",
            explanation:
              "Newcomer fee differs from the reference amount. Confirm the batch fee schedule.",
          },
        ]
      : [],
  );
  if (process.env.REG_AI_MODE !== "gemini")
    return { provider: "simulation", state: "complete", findings: rules };
  if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_MODEL)
    return { provider: "gemini", state: "unavailable", findings: rules };
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const findings: unknown[] = [];
    for (let start = 0; start < minimized.length; start += 200) {
      const response = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL,
        contents:
          "Review these anonymized retreat registration attributes for unusual patterns. Return a JSON array of objects with row (integer), category and explanation. Do not infer identities. Data: " +
          JSON.stringify(minimized.slice(start, start + 200)),
        config: { responseMimeType: "application/json" },
      });
      findings.push(...findingSchema.parse(JSON.parse(response.text || "[]")));
    }
    return {
      provider: "gemini",
      state: "complete",
      findings: findingSchema.parse(findings),
    };
  } catch {
    return { provider: "gemini", state: "unavailable", findings: rules };
  }
}
export function makeWorkbook(
  rows: Record<string, unknown>[],
  sheet: string,
  headers?: string[],
) {
  const clean = (v: unknown) =>
    typeof v === "string" && /^[=+@\-\t\r]/.test(v) ? "'" + v : v;
  const safe = rows.map((r) =>
    Object.fromEntries(Object.entries(r).map(([k, v]) => [k, clean(v)])),
  );
  const ws = XLSX.utils.json_to_sheet(safe, { header: headers });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet.slice(0, 31));
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
