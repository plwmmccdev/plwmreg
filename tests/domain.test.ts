import { describe, it, expect } from "vitest";
import {
  balance,
  normalizeCategory,
  normalizedName,
  canVisit,
} from "../src/lib/domain";
import {
  parseWorkbook,
  findDuplicates,
  makeWorkbook,
} from "../src/lib/importer";
import * as XLSX from "xlsx";
function workbook(rows: unknown[][]) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet(rows),
    "Registration list",
  );
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
describe("registration rules", () => {
  it("normalizes known categories and names", () => {
    expect(normalizeCategory("YAG Working")).toBe("Young Adult");
    expect(normalizeCategory("Pre-school")).toBe("Preschool");
    expect(normalizedName("Reyes, Pedro Jr.")).toBe(
      normalizedName("Pedro Reyes Jr"),
    );
  });
  it("keeps registration and transportation balances separate", () => {
    expect(balance(300, 200, 100, 50, 50)).toEqual({
      registration: 150,
      transport: 150,
      total: 300,
      status: "Partial",
    });
    expect(balance(0, 0, 0, 0, 0).status).toBe("No fee due");
    expect(balance(100, 200, 200, 0, 0).status).toBe("Partial");
  });
  it("restricts operational and administration views", () => {
    expect(canVisit("receiving", "attendance")).toBe(true);
    expect(canVisit("receiving", "users")).toBe(false);
    expect(canVisit("payment", "setup")).toBe(false);
  });
  it("parses reference headers, skips instructions and validates bad rows", () => {
    const data = parseWorkbook(
      workbook([
        ["2026 RETREAT"],
        [],
        [
          "No.",
          "Full Name",
          "Gender",
          "Group",
          "Membership",
          "Registration Fee",
          "Transportation Fee",
          "Lodging",
        ],
        [1, "Jane Example", "Female", "Elem", "Member", 200, 0, "Lodging"],
        [2, "Invalid Person", "Unknown", "Senior", "Member", 300, 0, "Tent"],
        [3, "", "", "", ""],
      ]),
    );
    expect(data.rows).toHaveLength(2);
    expect(data.rows[0].data.category).toBe("Elementary");
    expect(data.rows[1].issues.some((x) => x.severity === "error")).toBe(true);
  });
  it("maps custom workbook columns explicitly", () => {
    const b = workbook([
      ["Registrant", "Sex", "Age band", "Type"],
      ["Synthetic Example", "Female", "Senior", "Member"],
    ]);
    const result = parseWorkbook(b, {
      sheet: "Registration list",
      headerRow: 1,
      columns: { name: 0, gender: 1, category: 2, membership: 3 },
    });
    expect(result.rows[0].data.name).toBe("Synthetic Example");
    expect(result.rows[0].registrationMissing).toBe(true);
  });
  it("flags exact and near names without merging", () => {
    const matches = findDuplicates(
      ["Maria Sntos", "Maria Santos"],
      [{ id: "existing", name: "Maria Santos" }],
    );
    expect(matches[0].some((x) => x.candidate === "existing")).toBe(true);
    expect(matches[1].some((x) => x.score === 100)).toBe(true);
  });
  it("exports the Canva header and neutralizes formula-like strings", () => {
    const b = makeWorkbook(
      [
        {
          NAME: "=1+1",
          CHURCH: "Example",
          "LODGING DETAILS": "Stay Out",
          MEMBERSHIP: "Member",
        },
      ],
      "Canva",
    );
    const w = XLSX.read(b, { type: "buffer" });
    const rows = XLSX.utils.sheet_to_json<unknown[]>(w.Sheets.Canva, {
      header: 1,
    });
    expect(rows[0]).toEqual([
      "NAME",
      "CHURCH",
      "LODGING DETAILS",
      "MEMBERSHIP",
    ]);
    expect(rows[1][0]).toBe("'=1+1");
  });
});
