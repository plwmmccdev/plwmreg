export const roles = [
  "dev",
  "overall",
  "encoding",
  "receiving",
  "payment",
  "lodging",
  "printing",
  "prep",
  "distribution",
] as const;
export type Role = (typeof roles)[number];
export const roleNames: Record<Role, string> = {
  dev: "Dev Admin",
  overall: "Overall In-Charge",
  encoding: "Encoding / Checking",
  receiving: "Receiving",
  payment: "Payment",
  lodging: "Tally / Lodging",
  printing: "ID Printing",
  prep: "Cutting and Prep",
  distribution: "ID Distribution",
};
export const categories = [
  "Men's",
  "Women's",
  "Young Adult",
  "Senior",
  "College",
  "High School",
  "Elementary",
  "Preschool",
  "Under Preschool",
  "Minister",
  "PWD",
] as const;
export const navItems: { key: string; label: string; roles: Role[] }[] = [
  { key: "overview", label: "Overview", roles: [...roles] },
  {
    key: "master",
    label: "Participant Masterfile",
    roles: [
      "overall",
      "encoding",
      "receiving",
      "payment",
      "lodging",
      "printing",
      "prep",
      "distribution",
    ],
  },
  {
    key: "imports",
    label: "Excel submissions",
    roles: ["overall", "encoding"],
  },
  { key: "review", label: "Review center", roles: ["overall", "encoding"] },
  { key: "attendance", label: "Attendance", roles: ["overall", "receiving"] },
  { key: "payments", label: "Payments", roles: ["overall", "payment"] },
  { key: "lodging", label: "Lodging", roles: ["overall", "lodging"] },
  {
    key: "production",
    label: "ID production",
    roles: ["overall", "encoding", "printing", "prep", "distribution"],
  },
  { key: "reports", label: "Reports", roles: ["overall"] },
  { key: "setup", label: "Retreat setup", roles: ["dev"] },
  { key: "users", label: "Staff accounts", roles: ["dev"] },
  { key: "overrides", label: "Record overrides", roles: ["dev"] },
  { key: "audit", label: "Audit log", roles: ["dev", "overall"] },
];
export const roleHome: Record<Role, string> = {
  dev: "overview",
  overall: "overview",
  encoding: "master",
  receiving: "attendance",
  payment: "payments",
  lodging: "lodging",
  printing: "production",
  prep: "production",
  distribution: "production",
};
export function canVisit(role: Role, view: string) {
  return !!navItems.find((n) => n.key === view)?.roles.includes(role);
}
export function normalizeCategory(v: string): string {
  const s = v.trim().toLowerCase().replace(/[-_]/g, " ").replace(/\s+/g, " ");
  const aliases: Record<string, string> = {
    "men’s": "Men's",
    womens: "Women's",
    "women’s": "Women's",
    mens: "Men's",
    yag: "Young Adult",
    "yag working": "Young Adult",
    "young adults": "Young Adult",
    elem: "Elementary",
    "pre school": "Preschool",
    "under pre school": "Under Preschool",
  };
  return (
    aliases[s] || categories.find((c) => c.toLowerCase() === s) || v.trim()
  );
}
export function money(v: unknown) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
  }).format(Number(v) || 0);
}
export function balance(
  reg: number,
  trans: number,
  regPaid: number,
  transPaid: number,
  credit: number,
) {
  const cents = (n: number) => Math.round(n * 100);
  const r = cents(reg) - cents(regPaid) - cents(credit),
    t = cents(trans) - cents(transPaid);
  const status =
    r <= 0 && t <= 0
      ? "Paid"
      : regPaid + transPaid + credit > 0
        ? "Partial"
        : "Unpaid";
  return {
    registration: r / 100,
    transport: t / 100,
    total: (Math.max(0, r) + Math.max(0, t)) / 100,
    status: reg + trans === 0 ? "No fee due" : status,
  };
}
export function normalizedName(name: string) {
  const parts = name
    .toLocaleLowerCase()
    .normalize("NFKC")
    .replace(/[.']/g, "")
    .split(",")
    .map((s) => s.trim());
  if (parts.length === 2) {
    const suffix = parts[1].match(/\s+(jr|sr|ii|iii|iv)$/);
    if (suffix)
      return (
        parts[1].slice(0, -suffix[0].length) +
        " " +
        parts[0] +
        " " +
        suffix[1]
      )
        .replace(/\s+/g, " ")
        .trim();
  }
  return (parts.length === 2 ? parts[1] + " " + parts[0] : parts.join(" "))
    .replace(/\s+/g, " ")
    .trim();
}
