import * as XLSX from "xlsx";
import { performance } from "node:perf_hooks";
import { parseWorkbook, findDuplicates } from "../src/lib/importer";
const first = [
  "Alex",
  "Maria",
  "Jose",
  "Ana",
  "Juan",
  "Grace",
  "Luz",
  "Daniel",
  "Paolo",
  "Mia",
  "Rosa",
  "Noel",
  "Iris",
  "Elias",
  "Joy",
  "Mark",
  "Sofia",
  "Lucas",
  "Nina",
  "Emil",
];
const last = [
  "Santos",
  "Reyes",
  "Cruz",
  "Garcia",
  "Ramos",
  "Flores",
  "Mendoza",
  "Rivera",
  "Torres",
  "Bautista",
  "Aquino",
  "Navarro",
  "Dizon",
  "Santiago",
  "Valdez",
  "Morales",
  "Castillo",
  "Villanueva",
  "Domingo",
  "Angeles",
];
const names = Array.from(
  { length: 3000 },
  (_, i) =>
    first[i % first.length] +
    " " +
    last[Math.floor(i / first.length) % last.length] +
    " " +
    Math.floor(i / 400),
);
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  wb,
  XLSX.utils.aoa_to_sheet([
    ["Full Name", "Gender", "Group", "Membership"],
    ...names.map((n) => [n, "Male", "Senior", "Member"]),
  ]),
  "Registration list",
);
const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
const t = performance.now(),
  rows = parseWorkbook(buffer).rows,
  parsed = performance.now();
const matches = findDuplicates(
  rows.map((r) =>
    process.argv.includes("--fuzzy")
      ? String(r.data.name).replace(/(\d+)$/, "$1x")
      : String(r.data.name),
  ),
  names.map((name, i) => ({ id: String(i), name })),
);
console.log(
  JSON.stringify(
    {
      rows: rows.length,
      parsed_ms: Math.round(parsed - t),
      matching_ms: Math.round(performance.now() - parsed),
      flagged: matches.filter((x) => x.length).length,
    },
    null,
    2,
  ),
);
