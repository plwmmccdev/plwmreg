"use client";
import { useEffect, useRef, useState } from "react";
import { X, ArrowRight } from "lucide-react";
export type SheetInfo = {
  name: string;
  rows: { number: number; cells: string[] }[];
};
export type Mapping = {
  sheet: string;
  headerRow: number;
  columns: Record<string, number>;
};
const fields = [
  ["name", "Full name", true],
  ["gender", "Gender", true],
  ["category", "Group / category", true],
  ["membership", "Membership", true],
  ["registration", "Registration fee", false],
  ["transport", "Transportation fee", false],
  ["imported_paid", "Amount paid", false],
  ["lodging_pref", "Lodging preference", false],
  ["requested_lodging", "Lodging details", false],
  ["notes", "Remarks", false],
] as const;
const aliases: Record<string, string> = {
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
function infer(cells: string[]) {
  const columns: Record<string, string> = {};
  cells.forEach((v, i) => {
    const key = aliases[v.trim().toLowerCase().replace(/\s+/g, " ")];
    if (key && columns[key] === undefined) columns[key] = String(i);
  });
  return columns;
}
function best(sheets: SheetInfo[]) {
  let result = { sheet: sheets[0]?.name || "", row: 1, score: -1 };
  for (const s of sheets)
    for (const r of s.rows) {
      const cols = infer(r.cells),
        score =
          Object.keys(cols).length +
          (!/summary|tally|instruction|nametag|payment/i.test(s.name) ? 1 : 0);
      if (score > result.score)
        result = { sheet: s.name, row: r.number, score };
    }
  return result;
}
export function ImportMapper({
  sheets,
  onClose,
  onSubmit,
}: {
  sheets: SheetInfo[];
  onClose: () => void;
  onSubmit: (m: Mapping) => Promise<void>;
}) {
  const initial = best(sheets);
  const [sheet, setSheet] = useState(initial.sheet);
  const [row, setRow] = useState(initial.row);
  const getCells = (name: string, n: number) =>
    sheets.find((s) => s.name === name)?.rows.find((r) => r.number === n)
      ?.cells || [];
  const [columns, setColumns] = useState<Record<string, string>>(() =>
    infer(getCells(initial.sheet, initial.row)),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  function choose(s: string, n: number) {
    setSheet(s);
    setRow(n);
    setColumns(infer(getCells(s, n)));
    setError("");
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const selected = Object.fromEntries(
      Object.entries(columns)
        .filter(([, v]) => v !== "")
        .map(([k, v]) => [k, Number(v)]),
    );
    if (
      new Set(Object.values(selected)).size !== Object.values(selected).length
    ) {
      setError("Map each workbook column only once.");
      return;
    }
    setBusy(true);
    try {
      await onSubmit({ sheet, headerRow: row, columns: selected });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }
  const cells = getCells(sheet, row);
  return (
    <dialog className="modal mapper" ref={ref} onCancel={onClose}>
      <form onSubmit={submit}>
        <div className="modal-head">
          <div>
            <h2>Map workbook columns</h2>
            <p>
              Confirm the registration sheet and header row before validation.
            </p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <div className="mapping-top">
          <label>
            Worksheet
            <select value={sheet} onChange={(e) => choose(e.target.value, 1)}>
              {sheets.map((s) => (
                <option key={s.name}>{s.name}</option>
              ))}
            </select>
          </label>
          <label>
            Header row
            <select
              value={row}
              onChange={(e) => choose(sheet, Number(e.target.value))}
            >
              {(sheets.find((s) => s.name === sheet)?.rows || []).map((r) => (
                <option key={r.number} value={r.number}>
                  {r.number} ·{" "}
                  {r.cells.filter(Boolean).slice(0, 2).join(" / ") ||
                    "Empty row"}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mapping-fields">
          {fields.map(([key, label, required]) => (
            <label key={key}>
              {label}
              {required ? " *" : ""}
              <select
                required={required}
                value={columns[key] || ""}
                onChange={(e) =>
                  setColumns({ ...columns, [key]: e.target.value })
                }
              >
                <option value="">Ignore / not provided</option>
                {cells.map((c, i) => (
                  <option key={i} value={i}>
                    {String.fromCharCode(65 + i)} · {c || "Blank header"}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        {error && (
          <div className="error-box" role="alert">
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {busy ? "Validating…" : "Validate workbook"}
            <ArrowRight size={16} />
          </button>
        </div>
      </form>
    </dialog>
  );
}
