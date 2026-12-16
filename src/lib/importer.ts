import * as XLSX from "xlsx";
import Fuse from "fuse.js";
import distance from "natural/lib/natural/distance/levenshtein_distance.js";
const { LevenshteinDistance } = distance;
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
  if (ws["!fullref"] && XLSX.utils.decode_range(ws["!fullref"]).e.r >= 4001)
    throw Error(
      "Workbook exceeds the 4,000-row import limit. Split the sheet before importing.",
    );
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
    // Ignore truly empty rows and template formulas, but retain incomplete records.
    const populated = Object.entries(chosen.map).some(([key, col]) => {
      const cell = ws[XLSX.utils.encode_cell({ r: i, c: col })];
      if (cell?.f) return false;
      const value = get(key);
      return typeof value === "string"
        ? value.trim() !== "" && !value.startsWith("=")
        : Number(value) !== 0;
    });
    if (
      !populated ||
      /^(total|grand total|full name|registrant name)$/i.test(name)
    )
      continue;
    const issues: Issue[] = [];
    if (!name)
      issues.push({
        kind: "validation",
        severity: "error",
        message: "Full name is required.",
      });
    if (name.startsWith("="))
      issues.push({
        kind: "formula",
        severity: "error",
        message: "Participant names cannot be formulas.",
      });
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
  const exact = new Map<string, number[]>(),
    grams = new Map<string, number[]>();
  const tokens = (n: string) => {
    const padded = " " + n + " ";
    const out = new Set<string>();
    for (let i = 0; i < padded.length - 2; i++) out.add(padded.slice(i, i + 3));
    return [...out];
  };
  pool.forEach((p, i) => {
    const e = exact.get(p.normalized) || [];
    e.push(i);
    exact.set(p.normalized, e);
    for (const g of tokens(p.normalized)) {
      const list = grams.get(g) || [];
      list.push(i);
      grams.set(g, list);
    }
  });
  const full =
    pool.length <= 300
      ? new Fuse(pool, {
          keys: ["normalized"],
          threshold,
          ignoreLocation: true,
          includeScore: true,
        })
      : null;
  return incoming.map((name, i) => {
    const n = normalizedName(name),
      context = contexts[i];
    if (!n) return [];
    const eligible = (idx: number) => idx < existing.length + i;
    const identical = (exact.get(n) || []).filter(eligible).slice(0, 3);
    let candidates: typeof pool;
    if (identical.length) candidates = identical.map((idx) => pool[idx]);
    else if (full)
      candidates = full
        .search(n, { limit: 16 })
        .map((r) => r.item)
        .filter(
          (p) =>
            p.id !== "row:" + i &&
            (!p.id.startsWith("row:") || Number(p.id.slice(4)) < i),
        )
        .slice(0, 3);
    else {
      const hits = new Map<number, number>();
      for (const gram of tokens(n)) {
        const posting = grams.get(gram) || [];
        // Very common grams add little discrimination.
        if (posting.length > Math.max(500, pool.length * 0.2)) continue;
        for (const idx of posting)
          if (eligible(idx)) hits.set(idx, (hits.get(idx) || 0) + 1);
      }
      const shortlist = [...hits]
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .slice(0, 150)
        .map(([idx]) => pool[idx]);
      const f = new Fuse(shortlist, {
        keys: ["normalized"],
        threshold,
        ignoreLocation: true,
        includeScore: true,
      });
      candidates = f.search(n, { limit: 3 }).map((r) => r.item);
    }
    return candidates.map((candidate) => {
      const distance = LevenshteinDistance(n, candidate.normalized),
        score =
          1 - distance / Math.max(n.length, candidate.normalized.length, 1);
      const details: string[] = [];
      if (context?.church_id && candidate.church_id)
        details.push(
          context.church_id === candidate.church_id
            ? "same church"
            : "different church",
        );
      if (
        context?.gender &&
        candidate.gender &&
        context.gender !== candidate.gender
      )
        details.push("different gender");
      if (
        context?.category &&
        candidate.category &&
        context.category !== candidate.category
      )
        details.push("different category");
      return {
        kind: "duplicate",
        severity: "warning" as const,
        message:
          (score === 1 ? "Exact name" : "Similar name") +
          ": " +
          candidate.name +
          (details.length ? " · " + details.join(", ") : ""),
        score: Math.round(score * 100),
        candidate: candidate.id,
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
  .max(1000);
export type AnomalyContext = {
  fees?: {
    category: string;
    membership: string;
    registration: string | number;
    transport: string | number;
  }[];
  previous?: Record<string, unknown>[];
};
export function ruleAnomalies(
  rows: { data: Record<string, unknown> }[],
  context: AnomalyContext = {},
) {
  const findings: { row: number; category: string; explanation: string }[] = [];
  const add = (row: number, category: string, explanation: string) =>
    findings.push({ row, category, explanation });
  rows.forEach(({ data: d }, i) => {
    const fee = context.fees?.find(
      (f) => f.category === d.category && f.membership === d.membership,
    );
    if (
      fee &&
      ((Number(d.registration) > 0 &&
        Number(d.registration) !== Number(fee.registration)) ||
        (Number(d.transport) > 0 &&
          Number(d.transport) !== Number(fee.transport)))
    )
      add(
        i,
        "fee review",
        "Submitted charges differ from the configured fee schedule. Verify the exception.",
      );
    if (
      (d.category === "Men's" && d.gender === "Female") ||
      (d.category === "Women's" && d.gender === "Male")
    )
      add(
        i,
        "category review",
        "Gender and group label differ. Confirm the intended category.",
      );
    if (
      Number(d.imported_paid) >
      Number(d.registration || 0) + Number(d.transport || 0)
    )
      add(
        i,
        "payment review",
        "Reported payment exceeds the submitted charges. Reconcile before allocation.",
      );
  });
  if (rows.length >= 20) {
    const newcomers = rows.filter(
      (r) => r.data.membership === "Newcomer",
    ).length;
    if (newcomers / rows.length > 0.85 || newcomers / rows.length < 0.05)
      add(
        0,
        "membership distribution",
        "Unusual member/newcomer distribution (" +
          newcomers +
          " of " +
          rows.length +
          "). Confirm the church submission.",
      );
    const counts = new Map<string, number>();
    rows.forEach((r) => {
      const k = String(r.data.category);
      counts.set(k, (counts.get(k) || 0) + 1);
    });
    if (counts.size === 1)
      add(
        0,
        "category distribution",
        "All rows use the same category. Verify the group mapping.",
      );
  }
  if (
    context.previous?.length &&
    Math.abs(rows.length - context.previous.length) >=
      Math.max(10, context.previous.length * 0.25)
  )
    add(
      0,
      "revision volume",
      "Revised list size differs substantially from the previous submission. Review additions and removals.",
    );
  return findings.slice(0, 1000);
}
export async function analyzeAnomalies(
  rows: { data: Record<string, unknown> }[],
  context: AnomalyContext = {},
) {
  const minimized = rows.map((r, i) => ({
    row: i,
    category: r.data.category,
    gender: r.data.gender,
    membership: r.data.membership,
    registration: r.data.registration,
    transport: r.data.transport,
  }));
  const rules = ruleAnomalies(rows, context);
  if (process.env.REG_AI_MODE !== "gemini")
    return { provider: "simulation", state: "complete", findings: rules };
  if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_MODEL)
    return { provider: "gemini", state: "unavailable", findings: rules };
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const findings: { row: number; category: string; explanation: string }[] =
      [];
    for (let start = 0; start < minimized.length; start += 200) {
      const response = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL,
        contents:
          "Review these anonymized retreat registration attributes for unusual patterns. Return a JSON array of objects with row (integer), category and explanation. Do not infer identities. Data: " +
          JSON.stringify(minimized.slice(start, start + 200)),
        config: { responseMimeType: "application/json" },
      });
      const part = findingSchema.parse(JSON.parse(response.text || "[]"));
      findings.push(
        ...part.filter(
          (f) => f.row >= start && f.row < Math.min(start + 200, rows.length),
        ),
      );
    }
    return {
      provider: "gemini",
      state: "complete",
      findings: [...rules, ...findings].slice(0, 1000),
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
