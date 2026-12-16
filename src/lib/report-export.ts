import * as XLSX from "xlsx";
import { makeWorkbook } from "./importer";
import type { ReportKind } from "./reports";
const financial = [
  "registration",
  "transport",
  "total_fee",
  "registration_payment",
  "transportation_payment",
  "hs_voucher",
  "yag_voucher",
  "other_voucher",
  "pending_vouchers",
  "unallocated",
  "cash",
  "bank",
  "registration_balance",
  "transportation_balance",
  "total_balance",
];
const counts = ["registered", "confirmed", "absent", "pending", "walkins"];
export function reportFile(rows: Record<string, unknown>[], kind: ReportKind) {
  const finance = ["billing", "payments", "exceptions"].includes(kind);
  const tally = ["headcount", "kitchen", "tally"].includes(kind);
  const fields = finance ? financial : tally ? counts : [];
  const normalized: Record<string, unknown>[] = rows.map((r) => ({
    ...r,
    ...Object.fromEntries(
      fields.filter((k) => k in r).map((k) => [k, Number(r[k]) || 0]),
    ),
    ...(finance
      ? {
          newcomer_payment:
            r.membership === "Newcomer"
              ? Number(r.registration_payment || 0) +
                Number(r.transportation_payment || 0)
              : 0,
        }
      : {}),
  }));
  const wb = XLSX.read(makeWorkbook(normalized, kind), { type: "buffer" });
  if (fields.length) {
    const allFields = finance ? [...fields, "newcomer_payment"] : fields;
    const sums = new Map<string, Record<string, unknown>>();
    function add(
      key: string,
      labels: Record<string, unknown>,
      row: Record<string, unknown>,
    ) {
      let total = sums.get(key);
      if (!total) {
        total = { ...labels };
        for (const f of allFields) total[f] = 0;
        sums.set(key, total);
      }
      for (const f of allFields)
        total[f] =
          (Math.round(Number(total[f]) * 100) +
            Math.round(Number(row[f] || 0) * 100)) /
          100;
    }
    for (const row of normalized) {
      add(
        "church:" + row.church,
        { level: "Church", church: row.church, cell_group: "" },
        row,
      );
      if (row.cell_group)
        add(
          "cell:" + row.church + ":" + row.cell_group,
          {
            level: "Cell group",
            church: row.church,
            cell_group: row.cell_group,
          },
          row,
        );
      add("total", { level: "Grand total", church: "", cell_group: "" }, row);
    }
    const summary = [...sums.values()].sort((a, b) =>
      String(a.level === "Grand total" ? "z" : a.church).localeCompare(
        String(b.level === "Grand total" ? "z" : b.church),
      ),
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(summary),
      "Summary",
    );
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
