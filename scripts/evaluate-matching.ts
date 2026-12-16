import { writeFile } from "node:fs/promises";
import { findDuplicates } from "../src/lib/importer";
const threshold = Number(process.argv[2] || 0.2);
if (threshold < 0.05 || threshold > 0.6)
  throw Error("Threshold must be between 0.05 and 0.60.");
const names = [
  "Amelia Navarro",
  "Benedict Santos",
  "Camille Villanueva",
  "Daniela Mercado",
  "Elias Bautista",
  "Faith Mendoza",
  "Gabriel Ramos",
  "Hannah Flores",
  "Isabel Rivera",
  "Jonah Castillo",
  "Katherine Dizon",
  "Lucas Aquino",
  "Miriam Santiago",
  "Noah Valdez",
  "Olivia Morales",
  "Paolo Cruz",
  "Queenie Salazar",
  "Rafael Domingo",
  "Sofia Angeles",
  "Tobias Garcia",
];
const existing = names.map((name, i) => ({
  id: "person-" + i,
  name,
  church_id: "church-a",
  gender: i % 2 ? "Male" : "Female",
}));
const cases = names.flatMap((name, i) => {
  const [first, last] = name.split(" ");
  return [
    { name, expected: "person-" + i, church: "church-a" },
    {
      name: first + " " + last.slice(0, -1),
      expected: "person-" + i,
      church: "church-a",
    },
    { name: last + ", " + first, expected: "person-" + i, church: "church-a" },
  ];
});
const negatives = [
  "Victor Robles",
  "Wendy Lim",
  "Xavier Ong",
  "Yvette Chua",
  "Zoe Bautista",
  "Marco David",
  "Nina Ramos",
  "Oscar Flores",
  "Pia Rivera",
  "Quentin Castillo",
  "Ruby Dizon",
  "Stephen Aquino",
  "Tina Santiago",
  "Ulysses Valdez",
  "Vera Morales",
  "Warren Cruz",
  "Xenia Salazar",
  "Yuri Domingo",
  "Zara Angeles",
  "Andre Garcia",
];
for (const name of negatives)
  cases.push({ name, expected: "", church: "church-b" });
// A deliberate namesake must be reviewed by staff.
cases.push({ name: "Amelia Navarro", expected: "", church: "church-b" });
let tp = 0,
  fp = 0,
  fn = 0,
  tn = 0;
for (const c of cases) {
  const hits = findDuplicates([c.name], existing, threshold, [
    { church_id: c.church },
  ])[0];
  const predicted = hits[0]?.candidate || "";
  if (predicted === c.expected) {
    if (predicted) tp++;
    else tn++;
  } else {
    if (predicted) fp++;
    if (c.expected) fn++;
  }
}
const precision = tp / Math.max(1, tp + fp),
  recall = tp / Math.max(1, tp + fn);
const result = {
  dataset:
    "Synthetic names, exact/typo/reordered positives and distinct names including a namesake",
  cases: cases.length,
  threshold,
  method:
    "Top-ranked candidate per incoming row; a namesake is intentionally counted as a false positive if flagged.",
  true_positive: tp,
  false_positive: fp,
  false_negative: fn,
  true_negative: tn,
  precision,
  recall,
  f1: (2 * precision * recall) / Math.max(1e-9, precision + recall),
};
await writeFile(
  ".local/matching-evaluation.json",
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result, null, 2));
