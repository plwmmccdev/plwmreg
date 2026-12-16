"use client";
import { useEffect, useState, useCallback } from "react";
import {
  Plus,
  Upload,
  Search,
  Download,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Check,
  ArrowRight,
  Settings2,
} from "lucide-react";
import {
  categories,
  roles,
  roleNames,
  money,
  balance,
  type Role,
} from "@/lib/domain";
import { Modal, Toast, Badge, type Field } from "./ui";
import {
  api,
  post,
  download,
  type Boot,
  type Batch,
  type Row,
} from "./workspace-types";
import Overview from "./overview";
import { ParticipantProfile } from "./participant-profile";
import { LodgingPlan } from "./lodging-plan";
import { ImportMapper, type SheetInfo, type Mapping } from "./import-mapper";
type Spec = {
  derive?: (key: string, v: Record<string, string>) => Record<string, string>;
  title: string;
  description?: string;
  fields: Field[];
  initial?: Record<string, string>;
  submitLabel?: string;
  submit: (v: Record<string, string>, file?: File) => Promise<void>;
};
const labels: Record<string, [string, string]> = {
  master: [
    "Participant Masterfile",
    "The centralized record of every registration in this batch.",
  ],
  imports: [
    "Excel submissions",
    "Upload church workbooks and track their review and import status.",
  ],
  review: [
    "Registration review",
    "Resolve validation warnings, possible duplicates and anomaly findings.",
  ],
  attendance: [
    "Attendance station",
    "Find participants, record attendance and register walk-ins.",
  ],
  payments: [
    "Payment station",
    "Record collections and review voucher credits for this batch.",
  ],
  lodging: [
    "Lodging management",
    "Review compatible spaces and confirm participant assignments.",
  ],
  production: [
    "ID production",
    "Track nametags and five meal stubs from export through release.",
  ],
  reports: [
    "Reports and billing",
    "Generate reconciled Excel reports for the selected batch.",
  ],
  setup: [
    "Retreat setup",
    "Configure retreats, participating churches, fees and accommodations.",
  ],
  users: [
    "Staff accounts",
    "Manage authorized staff access and role assignments.",
  ],
  overrides: [
    "Record overrides",
    "Make exceptional participant corrections with a recorded reason.",
  ],
  audit: [
    "Audit log",
    "Review the recorded history of system and operational changes.",
  ],
};
const opts = (values: readonly string[]) =>
  values.map((v) => ({ value: v, label: v }));
const field = (
  key: string,
  label: string,
  type: Field["type"] = "text",
  options?: Field["options"],
  required = true,
): Field => ({ key, label, type, options, required });
const roleOptions = roles.map((r) => ({ value: r, label: roleNames[r] }));
const reportList = [
  ["removals", "Removal history", "Reasons and staff responsible for removals"],
  [
    "goals",
    "Registration goals",
    "Church targets compared with registration and attendance",
  ],
  [
    "demographics",
    "Demographic matrix",
    "Confirmed counts by gender and category",
  ],
  ["membership", "Membership breakdown", "Member and newcomer headcounts"],
  [
    "collections",
    "Collection reconciliation",
    "Cash and bank collections by church and charge component",
  ],
  [
    "headcount",
    "Confirmed headcount",
    "Counts by church, cell group, gender and category",
  ],
  [
    "billing",
    "Church billing",
    "Confirmed attendance, charges, credits and balances",
  ],
  [
    "payments",
    "Payment reconciliation",
    "Registration, transport, vouchers, cash and bank",
  ],
  [
    "kitchen",
    "Kitchen headcount",
    "Confirmed participants by demographic group",
  ],
  [
    "tally",
    "District and cell-group tally",
    "Registration and attendance breakdown",
  ],
  [
    "lodging",
    "Lodging roster",
    "Confirmed accommodation and unassigned participants",
  ],
  [
    "production",
    "Production status",
    "Printing, preparation and release history",
  ],
  ["attendance", "Attendance list", "Present, absent, pending and walk-ins"],
  ["master", "Participant Masterfile", "Registration records"],
  [
    "exceptions",
    "Reconciliation exceptions",
    "Unallocated payments and unresolved credits",
  ],
];
export default function Stations({
  view,
  batch,
  current,
  boot,
  role,
  navigate,
  reloadBoot,
  initialExtra,
}: {
  view: string;
  batch: string;
  current?: Batch;
  boot: Boot;
  role: Role;
  navigate: (v: string, extra?: string) => void;
  reloadBoot: () => Promise<void>;
  initialExtra?: string;
}) {
  const [data, setData] = useState<Row>();
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(0);
  const [filters, setFilters] = useState<Record<string, string>>(
    (): Record<string, string> =>
      view === "production" &&
      ["printing", "prep", "distribution"].includes(role)
        ? {
            production:
              role === "printing"
                ? "exported"
                : role === "prep"
                  ? "printed"
                  : "prepared",
          }
        : {},
  );
  const [extra, setExtra] = useState(initialExtra || "");
  const [spec, setSpec] = useState<Spec>();
  const [toast, setToast] = useState("");
  const [detail, setDetail] = useState<Row>();
  const [profile, setProfile] = useState<Row>();
  const [lodgingPlan, setLodgingPlan] = useState<Row>();
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [mapping, setMapping] = useState<{
    file: File;
    values: Record<string, string>;
    sheets: SheetInfo[];
  }>();
  useEffect(() => {
    const t = setTimeout(() => {
      setTerm(search);
      setPage(0);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);
  const refresh = useCallback(async () => {
    try {
      const q = new URLSearchParams({
        view,
        batch,
        search: term,
        page: String(page),
        extra,
        filters: JSON.stringify(
          Object.fromEntries(
            Object.entries(filters).filter(([, v]) => v !== ""),
          ),
        ),
      });
      const v = await api<Row>("/api/ops?" + q);
      setData(v);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [view, batch, term, page, extra, filters]);
  useEffect(() => {
    setLoading(true);
    refresh();
    const timer = setInterval(
      refresh,
      Math.max(4, Number(boot.settings.refresh_seconds) || 4) * 1000,
    );
    return () => clearInterval(timer);
  }, [refresh, boot.settings.refresh_seconds]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  async function action(action: string, payload: unknown) {
    const r = await post<Row>("/api/ops", {
      action,
      batch: batch || null,
      data: payload,
    });
    await refresh();
    setToast("Changes saved.");
    return r;
  }
  function form(
    title: string,
    fields: Field[],
    submit: Spec["submit"],
    initial?: Record<string, string>,
    description?: string,
    submitLabel?: string,
    derive?: Spec["derive"],
  ) {
    setSpec({
      title,
      fields,
      submit,
      initial,
      description,
      submitLabel,
      derive,
    });
  }
  const churchOptions = boot.churches.map((c) => ({
    value: c.id,
    label: c.name,
  }));
  const groupOptions = boot.groups.map((g) => ({
    value: g.id,
    label: g.district_name + " · " + g.name,
  }));
  const participantFields: Field[] = [
    field("name", "Full name"),
    field("church", "Church", "select", churchOptions),
    field("group", "Cell group", "select", groupOptions, false),
    field("gender", "Gender", "select", opts(["Male", "Female"])),
    field("category", "Category", "select", opts(categories)),
    field("membership", "Membership", "select", opts(["Member", "Newcomer"])),
    field(
      "lodging_pref",
      "Accommodation",
      "select",
      opts(["Lodging", "Tent", "Stay Out"]),
    ),
    field(
      "requested_lodging",
      "Requested lodging details",
      "text",
      undefined,
      false,
    ),
    field("registration", "Registration fee (PHP)", "number"),
    field("transport", "Transportation fee (PHP)", "number"),
    field("notes", "Restricted notes", "textarea", undefined, false),
  ];
  async function participantForm(r?: Row, walkin = false) {
    try {
      const fees = await api<{ rows: Row[] }>("/api/fees?batch=" + batch);
      const applyFee = (v: Record<string, string>) => {
        const fee = fees.rows.find(
          (f) => f.category === v.category && f.membership === v.membership,
        );
        return fee
          ? {
              ...v,
              registration: String(fee.registration),
              transport: String(fee.transport),
            }
          : v;
      };
      const initial: Record<string, string> = r
        ? {
            name: r.name,
            church: r.church_id,
            group: r.cell_group_id || "",
            gender: r.gender,
            category: r.category,
            membership: r.membership,
            lodging_pref: r.lodging_pref || "Lodging",
            requested_lodging: r.requested_lodging || "",
            registration: String(r.registration ?? 0),
            transport: String(r.transport ?? 0),
            notes: r.notes || "",
          }
        : applyFee({
            church: boot.churches[0]?.id || "",
            gender: "Male",
            category: "Men's",
            membership: "Member",
            lodging_pref: "Lodging",
            registration: "0",
            transport: "0",
          });
      form(
        view === "overrides"
          ? "Correct participant record"
          : walkin
            ? "Register walk-in"
            : r
              ? "Edit participant"
              : "Add participant",
        [
          ...participantFields,
          ...(r
            ? [
                field(
                  "fee_reason",
                  view === "overrides"
                    ? "Override reason"
                    : "Reason for fee adjustment",
                  "text",
                  undefined,
                  view === "overrides",
                ),
              ]
            : [
                field(
                  "duplicate_reason",
                  "Reason if this is a distinct namesake",
                  "text",
                  undefined,
                  false,
                ),
              ]),
        ],
        async (v) => {
          const { church, group, fee_reason, duplicate_reason, ...rest } = v;
          await action(
            view === "overrides" ? "override" : walkin ? "walkin" : "attendee",
            {
              id: r?.id,
              version: r?.version,
              church,
              reason: fee_reason || undefined,
              duplicateReason: duplicate_reason || undefined,
              data: {
                ...rest,
                cell_group_id: group || null,
                registration: Number(v.registration),
                transport: Number(v.transport),
              },
            },
          );
        },
        initial,
        walkin ? "The participant will be marked present." : undefined,
        walkin ? "Register walk-in" : "Save participant",
        (key, v) =>
          key === "category" || key === "membership"
            ? applyFee(v)
            : key === "church"
              ? { ...v, group: "" }
              : v,
      );
    } catch (e) {
      setToast((e as Error).message);
    }
  }
  function reasonAction(actionName: string, id: string, title: string) {
    form(
      title,
      [field("reason", "Reason", "textarea")],
      async (v) => {
        await action(actionName, { id, reason: v.reason });
      },
      undefined,
      "The reason is retained in the audit history.",
      "Confirm",
    );
  }
  function uploadForm() {
    const revisions = (data?.rows || [])
      .filter((r: Row) => r.state === "committed")
      .map((r: Row) => ({ value: r.id, label: r.filename + " · " + r.church }));
    form(
      "Upload registration workbook",
      [
        field("church", "Submitting church", "select", churchOptions),
        field("group", "Cell group", "select", groupOptions, false),
        field(
          "revises",
          "Revises an earlier submission",
          "select",
          revisions,
          false,
        ),
        field("file", "Excel workbook", "file"),
      ],
      async (v, file) => {
        if (!file) throw Error("Choose a workbook.");
        const body = new FormData();
        body.append("file", file);
        const result = await api<{ sheets: SheetInfo[] }>(
          "/api/import/inspect",
          { method: "POST", body },
        );
        setMapping({ file, values: v, sheets: result.sheets });
      },
      { church: boot.churches[0]?.id || "" },
      "XLS and XLSX files up to 10 MB. Choose a prior submission only for a revised list.",
      "Continue to mapping",
    );
  }
  async function submitMapping(map: Mapping) {
    if (!mapping) throw Error("Choose a workbook.");
    const body = new FormData();
    body.append("file", mapping.file);
    body.append("batch", batch);
    body.append("church", mapping.values.church);
    body.append("mapping", JSON.stringify(map));
    if (mapping.values.group) body.append("group", mapping.values.group);
    if (mapping.values.revises) body.append("revises", mapping.values.revises);
    const result = await api<Row>("/api/import", { method: "POST", body });
    navigate("review", result.id);
  }
  function reviewForm(r: Row, decision: "accept" | "skip" | "link") {
    const d = r.data || {};
    const candidates = (r.issues || []).filter(
      (i: Row) =>
        i.kind === "duplicate" && /^[0-9a-f-]{36}$/i.test(i.candidate || ""),
    );
    const revised = !!(data?.submissions || []).find(
      (s: Row) => s.id === r.submission_id,
    )?.revises_id;
    const initial: Record<string, string> = {
      name: d.name || "",
      gender: d.gender || "Male",
      category: d.category || "Men's",
      membership: d.membership || "Member",
      lodging_pref: d.lodging_pref || "Lodging",
      registration: String(d.registration ?? 0),
      transport: String(d.transport ?? 0),
      notes: d.notes || "",
      linked: candidates[0]?.candidate || "",
      updateMode: "keep",
    };
    const fields =
      decision === "skip"
        ? [field("reason", "Review reason", "textarea")]
        : [
            ...participantFields.filter(
              (f) => !["church", "group"].includes(f.key),
            ),
            ...(decision === "link"
              ? [
                  field(
                    "linked",
                    "Existing participant",
                    "select",
                    candidates.map((c: Row) => ({
                      value: c.candidate,
                      label: c.message,
                    })),
                  ),
                ]
              : []),
            ...(decision === "link" && revised
              ? [
                  field("updateMode", "Linked record", "select", [
                    { value: "keep", label: "Keep existing details" },
                    { value: "update", label: "Apply revised details" },
                  ]),
                ]
              : []),
            field("reason", "Review reason", "textarea"),
          ];
    form(
      decision === "skip"
        ? "Skip imported row"
        : decision === "link"
          ? "Link to existing participant"
          : "Review imported row",
      fields,
      async (v) => {
        const { reason, linked, updateMode, ...rest } = v;
        await action("review", {
          id: r.id,
          decision,
          reason,
          data:
            decision === "skip"
              ? undefined
              : {
                  ...d,
                  ...rest,
                  registration: Number(v.registration),
                  transport: Number(v.transport),
                },
          linked: decision === "link" ? linked : undefined,
          updateLinked: decision === "link" && updateMode === "update",
        });
      },
      initial,
      decision === "link"
        ? "Choose the existing record and whether to apply revised details."
        : "Confirm the review decision before committing.",
      "Save review",
    );
  }
  function missingForm(r: Row, decision: "retain" | "remove") {
    form(
      decision === "remove"
        ? "Remove from revised list"
        : "Retain registration",
      [field("reason", "Reason", "textarea")],
      async (v) => {
        await action("reviewMissing", {
          submission: r.submission_id,
          id: r.attendee_id,
          decision,
          reason: v.reason,
        });
      },
      undefined,
      "The decision takes effect when the revised submission is committed.",
      "Save decision",
    );
  }
  async function openDetail(r: Row) {
    try {
      setDetail(
        await api<Row>(
          "/api/participant?" + new URLSearchParams({ id: r.id, batch }),
        ),
      );
    } catch (e) {
      setToast((e as Error).message);
    }
  }
  function paymentForm(id: string, kind: "payment" | "voucher") {
    const operationId = crypto.randomUUID();
    if (kind === "payment")
      form(
        "Record collection",
        [
          field(
            "component",
            "Apply to",
            "select",
            opts(["registration", "transport", "unallocated"]),
          ),
          field(
            "method",
            "Collection method",
            "select",
            opts(["cash", "bank", "unspecified"]),
          ),
          field("amount", "Amount (PHP)", "number"),
          field("reason", "Remarks", "textarea", undefined, false),
        ],
        async (v) => {
          await action("payment", {
            id,
            operationId,
            ...v,
            amount: Number(v.amount),
            reason: v.reason || undefined,
          });
          setDetail(undefined);
        },
        undefined,
        "Record a payment already collected outside REG.",
      );
    else
      form(
        "Record voucher",
        [
          field("type", "Voucher type", "select", opts(["HS", "YAG", "Other"])),
          field("amount", "Amount (PHP)", "number"),
          field("reason", "Remarks", "textarea", undefined, false),
        ],
        async (v) => {
          await action("voucher", {
            id,
            operationId,
            ...v,
            amount: Number(v.amount),
            reason: v.reason || undefined,
          });
          setDetail(undefined);
        },
        undefined,
        "A voucher remains pending until Payment confirms it.",
      );
  }
  function assignForm(r: Row) {
    api<Row>("/api/participant?" + new URLSearchParams({ id: r.id, batch }))
      .then((d) => {
        const areas: Row[] = d.areas || [];
        const options = areas.map((a) => ({
          value: a.id,
          label: a.name + " · " + (a.capacity - a.assigned) + " available",
        }));
        if (!options.length) {
          setToast("No compatible space is available.");
          return;
        }
        form(
          "Confirm lodging for " + r.name,
          [
            field("area", "Recommended compatible area", "select", options),
            field(
              "reason",
              "Reason for reassignment",
              "textarea",
              undefined,
              false,
            ),
          ],
          async (v) => {
            await action("assign", {
              id: r.id,
              area: v.area,
              reason: v.reason || undefined,
            });
          },
          { area: options[0].value },
          "Recommendations respect accommodation, gender and available capacity.",
        );
      })
      .catch((e) => setToast(e.message));
  }
  function setupForm(kind: string) {
    const setup = data || {};
    const districts = (setup.districts || []).map((d: Row) => ({
      value: d.id,
      label: d.church + " · " + d.name,
    }));
    const retreats = (setup.retreats || []).map((d: Row) => ({
      value: d.id,
      label: d.name,
    }));
    const map: Record<string, Field[]> = {
      settings: [
        field("organization", "Organization display name"),
        field("threshold", "Duplicate search threshold (0.05–0.60)", "number"),
        field("refresh", "Dashboard refresh seconds (4–60)", "number"),
      ],
      retreat: [field("name", "Retreat name")],
      batch: [
        field("retreat", "Retreat", "select", retreats),
        field("year", "Year", "number"),
        field("number", "Batch number", "number"),
        field("start", "Start date", "date"),
        field("end", "End date", "date"),
        field("capacity", "Capacity", "number"),
      ],
      church: [field("name", "Church name")],
      participation: [
        field("church", "Church", "select", churchOptions),
        field("target", "Registration target", "number"),
      ],
      district: [
        field("church", "Church", "select", churchOptions),
        field("name", "District name"),
      ],
      group: [
        field("district", "District", "select", districts),
        field("name", "Cell-group name"),
      ],
      area: [
        field("name", "Area name"),
        field("type", "Area type", "select", opts(["Lodging", "Tent"])),
        field(
          "gender",
          "Gender restriction",
          "select",
          opts(["Male", "Female", "Mixed"]),
        ),
        field("capacity", "Capacity", "number"),
      ],
      fee: [
        field("category", "Category", "select", opts(categories)),
        field(
          "membership",
          "Membership",
          "select",
          opts(["Member", "Newcomer"]),
        ),
        field("registration", "Registration fee (PHP)", "number"),
        field("transport", "Transportation fee (PHP)", "number"),
      ],
    };
    form(
      "Configure " + kind,
      map[kind],
      async (v) => {
        await action("setup", { kind, ...v });
        await reloadBoot();
      },
      kind === "batch"
        ? {
            year: String(new Date().getFullYear()),
            number: "1",
            capacity: "3000",
          }
        : kind === "settings"
          ? {
              organization: boot.settings.organization_name,
              threshold: String(boot.settings.duplicate_threshold),
              refresh: String(boot.settings.refresh_seconds),
            }
          : undefined,
    );
  }
  function editConfig(kind: string, r: Row) {
    const fields: Field[] =
      kind === "areaUpdate"
        ? [
            field("name", "Area name"),
            field("type", "Area type", "select", opts(["Lodging", "Tent"])),
            field(
              "gender",
              "Gender restriction",
              "select",
              opts(["Male", "Female", "Mixed"]),
            ),
            field("capacity", "Capacity", "number"),
            field("active", "Availability", "select", [
              { value: "true", label: "Active" },
              { value: "false", label: "Disabled" },
            ]),
          ]
        : kind === "batchUpdate"
          ? [
              field("start", "Start date", "date"),
              field("end", "End date", "date"),
              field("capacity", "Capacity", "number"),
            ]
          : [field("name", "Name")];
    const initial: Record<string, string> = {
      name: r.name || "",
      type: r.type || "",
      gender: r.gender || "",
      capacity: String(r.capacity || ""),
      active: String(r.active ?? true),
      start: String(r.start_date || "").slice(0, 10),
      end: String(r.end_date || "").slice(0, 10),
    };
    form(
      "Edit " + kind.replace("Update", ""),
      fields,
      async (v) => {
        await action("setup", {
          kind,
          id: r.id,
          ...v,
          ...(kind === "areaUpdate" ? { active: v.active === "true" } : {}),
        });
        await reloadBoot();
      },
      initial,
    );
  }
  async function statusForm() {
    try {
      const checks = await api<{
        blockers: Record<string, number>;
        warnings: Record<string, number>;
      }>("/api/closure?batch=" + batch);
      const describe = (items: Record<string, number>) =>
        Object.entries(items)
          .filter(([, n]) => n > 0)
          .map(([k, n]) => k.replaceAll("_", " ") + ": " + n)
          .join("; ") || "None";
      form(
        "Change batch status",
        [
          field(
            "status",
            "New status",
            "select",
            opts([
              "draft",
              "open",
              "preparation",
              "live",
              "reconciliation",
              "closed",
              "archived",
            ]),
          ),
          field("reason", "Reason", "textarea"),
          field(
            "acknowledge",
            "Acknowledge outstanding warnings when closing",
            "select",
            [
              { value: "false", label: "No" },
              { value: "true", label: "Yes" },
            ],
          ),
        ],
        async (v) => {
          await action("batchStatus", {
            status: v.status,
            reason: v.reason,
            acknowledge: v.acknowledge === "true",
          });
          await reloadBoot();
        },
        { status: current?.status || "draft", acknowledge: "false" },
        "Blocking issues: " +
          describe(checks.blockers) +
          ". Warnings: " +
          describe(checks.warnings) +
          ". Closing saves headcount and billing snapshots.",
      );
    } catch (e) {
      setToast((e as Error).message);
    }
  }
  function userForm(r?: Row) {
    const fields = r
      ? [
          field("role", "Role", "select", roleOptions),
          field("active", "Account status", "select", [
            { value: "true", label: "Active" },
            { value: "false", label: "Inactive" },
          ]),
          field(
            "password",
            "New password (optional)",
            "password",
            undefined,
            false,
          ),
        ]
      : [
          field("name", "Staff name"),
          field("email", "Email", "text"),
          field("role", "Role", "select", roleOptions),
          field("password", "Password (at least 12 characters)", "password"),
        ];
    form(
      r ? "Update staff account" : "Create staff account",
      fields,
      async (v) => {
        await action(
          r ? "userUpdate" : "user",
          r
            ? {
                id: r.id,
                role: v.role,
                active: v.active === "true",
                password: v.password || undefined,
              }
            : v,
        );
      },
      r ? { role: r.role, active: String(r.active) } : undefined,
    );
  }
  async function productionExport(payload: Row) {
    const r = await action("exportProduction", payload);
    await download(
      "/api/production-export?id=" + r.job,
      undefined,
      "REG-Canva.xlsx",
    );
    setSelected([]);
    setToast("Canva export downloaded.");
  }
  function exportScope() {
    const districts = boot.districts.map((d) => ({
      value: d.id,
      label: d.church + " · " + d.name,
    }));
    form(
      "Export eligible participants",
      [
        field("scope", "Export scope", "select", [
          { value: "batch", label: "Entire batch" },
          { value: "church", label: "Church" },
          { value: "district", label: "District" },
          { value: "group", label: "Cell group" },
        ]),
        field("church", "Church", "select", churchOptions, false),
        field("district", "District", "select", districts, false),
        field("group", "Cell group", "select", groupOptions, false),
      ],
      async (v) => {
        if (v.scope !== "batch" && !v[v.scope])
          throw Error("Select the requested scope.");
        await productionExport({
          all: true,
          ...(v.scope === "batch" ? {} : { [v.scope]: v[v.scope] }),
        });
      },
      { scope: "batch" },
      "Only active participants with confirmed lodging or Stay Out are included. Existing production jobs are excluded.",
      "Export Excel",
    );
  }
  function reprintForm(r: Row) {
    form(
      "Request reprint",
      [field("reason", "Reason", "textarea")],
      async (v) => {
        const result = await action("reprint", { id: r.id, reason: v.reason });
        await download(
          "/api/production-export?id=" + result.job,
          undefined,
          "REG-Reprint.xlsx",
        );
      },
      undefined,
      "The replacement is tracked separately from the original bundle.",
      "Create reprint",
    );
  }
  function bulkStage() {
    const next =
      role === "printing"
        ? "printed"
        : role === "prep"
          ? "prepared"
          : "released";
    form(
      "Confirm all eligible bundles",
      [
        field("confirmation", "Type CONFIRM to continue"),
        field("reason", "Confirmation note", "textarea"),
      ],
      async (v) => {
        if (v.confirmation !== "CONFIRM")
          throw Error("Type CONFIRM to continue.");
        await action("productionStage", {
          all: true,
          stage: next,
          reason: v.reason,
        });
        setSelected([]);
      },
      undefined,
      "This updates every eligible item in the selected batch. Confirm the physical work before continuing.",
      "Confirm batch",
    );
  }
  async function stage(stage: string, ids: string[]) {
    try {
      await action("productionStage", { stage, ids });
      setSelected([]);
    } catch (e) {
      setToast((e as Error).message);
    }
  }
  async function report(kind: string, snapshot = false) {
    try {
      await download(
        "/api/reports",
        { batch, kind, snapshot },
        "REG-" + kind + ".xlsx",
      );
      await refresh();
      setToast(
        snapshot ? "Snapshot saved and downloaded." : "Report downloaded.",
      );
    } catch (e) {
      setToast((e as Error).message);
    }
  }
  const title = labels[view]?.[0] || "Workspace",
    subtitle = labels[view]?.[1] || "";
  const rows: Row[] = data?.rows || [];
  const searchable = [
    "master",
    "overrides",
    "attendance",
    "payments",
    "lodging",
    "production",
  ].includes(view);
  const toggle = (id: string) =>
    setSelected((s) =>
      s.includes(id) ? s.filter((x) => x !== id) : [...s, id],
    );
  const rowActions = (r: Row) => {
    if (view === "overrides" && r.status === "active")
      return (
        <button className="text-btn" onClick={() => participantForm(r)}>
          Correct
        </button>
      );
    if (view === "master" && role === "encoding")
      return (
        <>
          <button className="text-btn" onClick={() => participantForm(r)}>
            Edit
          </button>
          <button
            className="text-btn"
            onClick={() =>
              reasonAction(
                r.status === "removed" ? "restore" : "remove",
                r.id,
                r.status === "removed"
                  ? "Restore registration"
                  : "Remove registration",
              )
            }
          >
            {r.status === "removed" ? "Restore" : "Remove"}
          </button>
        </>
      );
    if (view === "attendance" && role === "receiving")
      return (
        <>
          <button
            className="text-btn"
            onClick={() =>
              r.attendance === "pending"
                ? action("attendance", { id: r.id, state: "present" }).catch(
                    (e) => setToast(e.message),
                  )
                : form(
                    "Correct attendance",
                    [
                      field(
                        "state",
                        "Attendance",
                        "select",
                        opts(["pending", "present", "absent"]),
                      ),
                      field("reason", "Reason", "textarea"),
                    ],
                    async (v) => {
                      await action("attendance", { id: r.id, ...v });
                    },
                    { state: r.attendance },
                  )
            }
          >
            {r.attendance === "pending" ? "Mark present" : "Correct"}
          </button>
          {r.attendance === "pending" && (
            <button
              className="text-btn"
              onClick={() =>
                action("attendance", { id: r.id, state: "absent" }).catch((e) =>
                  setToast(e.message),
                )
              }
            >
              Absent
            </button>
          )}
        </>
      );
    if (view === "payments")
      return (
        <button className="text-btn" onClick={() => openDetail(r)}>
          Payment details
        </button>
      );
    if (view === "lodging" && role === "lodging")
      return (
        <>
          <button className="text-btn" onClick={() => assignForm(r)}>
            Recommend
          </button>
          {r.area_id && (
            <button
              className="text-btn"
              onClick={() =>
                form(
                  "Unassign lodging",
                  [field("reason", "Reason", "textarea")],
                  async (v) => {
                    await action("assign", {
                      id: r.id,
                      area: null,
                      reason: v.reason,
                    });
                  },
                )
              }
            >
              Unassign
            </button>
          )}
        </>
      );
    if (view === "production")
      return (
        <>
          {r.job_id && ["encoding", "printing", "overall"].includes(role) && (
            <button
              className="text-btn"
              onClick={() =>
                download("/api/production-export?id=" + r.job_id).catch((e) =>
                  setToast(e.message),
                )
              }
            >
              Excel
            </button>
          )}
          {r.job_id && ["encoding", "printing"].includes(role) && (
            <button
              className="text-btn"
              onClick={() =>
                download(
                  "/api/production-export?id=" + r.job_id + "&format=csv",
                  undefined,
                  "REG-Canva.csv",
                ).catch((e) => setToast(e.message))
              }
            >
              CSV
            </button>
          )}
          {r.job_id && ["encoding", "printing"].includes(role) && (
            <button
              className="text-btn"
              onClick={() =>
                download(
                  "/api/production-export?id=" + r.job_id + "&format=stubs",
                  undefined,
                  "REG-Meal-stubs.xlsx",
                ).catch((e) => setToast(e.message))
              }
            >
              Stubs
            </button>
          )}
          {r.item_id &&
            ((role === "printing" && r.stage === "exported") ||
              (role === "prep" && r.stage === "printed") ||
              (role === "distribution" && r.stage === "prepared")) && (
              <button
                className="text-btn"
                onClick={() =>
                  form(
                    "Record material issue",
                    [
                      field(
                        "kind",
                        "Issue",
                        "select",
                        opts(["damaged", "incomplete"]),
                      ),
                      field("reason", "Details", "textarea"),
                    ],
                    async (v) => {
                      await action("productionIssue", { id: r.item_id, ...v });
                    },
                  )
                }
              >
                Report issue
              </button>
            )}
          {role === "printing" &&
            ["printed", "prepared", "released", "cancelled"].includes(
              r.stage,
            ) && (
              <button className="text-btn" onClick={() => reprintForm(r)}>
                Reprint
              </button>
            )}
        </>
      );
    if (view === "users")
      return (
        <button className="text-btn" onClick={() => userForm(r)}>
          Edit
        </button>
      );
    if (view === "imports")
      return (
        <button className="text-btn" onClick={() => navigate("review", r.id)}>
          Review
        </button>
      );
    return null;
  };
  return (
    <>
      {view === "overview" && data ? (
        <Overview
          data={data}
          batch={current}
          navigate={navigate}
          onStatus={role === "overall" ? statusForm : undefined}
        />
      ) : (
        <>
          <div className="page-heading">
            <div>
              <h1>{title}</h1>
              <p>{subtitle}</p>
            </div>
            <div className="heading-actions">
              {view === "master" && role === "encoding" && (
                <button className="primary" onClick={() => participantForm()}>
                  <Plus size={17} /> Add participant
                </button>
              )}
              {view === "imports" && role === "encoding" && (
                <button className="primary" onClick={uploadForm}>
                  <Upload size={17} /> Upload workbook
                </button>
              )}
              {view === "lodging" && role === "lodging" && (
                <button
                  className="primary"
                  onClick={() =>
                    api<Row>("/api/lodging-plan?batch=" + batch)
                      .then(setLodgingPlan)
                      .catch((e) => setToast(e.message))
                  }
                >
                  Plan unassigned lodging
                </button>
              )}
              {view === "attendance" && role === "receiving" && (
                <button
                  className="primary"
                  onClick={() => participantForm(undefined, true)}
                >
                  <Plus size={17} /> Register walk-in
                </button>
              )}
              {view === "users" && (
                <button className="primary" onClick={() => userForm()}>
                  <Plus size={17} /> Add staff
                </button>
              )}
              {view === "setup" && batch && (
                <button className="secondary" onClick={statusForm}>
                  <Settings2 size={17} /> Batch status
                </button>
              )}
            </div>
          </div>
          {error && (
            <div className="error-box">
              {error}{" "}
              <button className="text-btn" onClick={refresh}>
                Retry
              </button>
            </div>
          )}
          {loading && !data && (
            <div className="loading">Loading workspace…</div>
          )}
          {data && (
            <>
              {data.metrics && (
                <section
                  className="metric-grid station-metrics"
                  aria-label="Batch station totals"
                >
                  {Object.entries(data.metrics as Record<string, number>).map(
                    ([k, v]) => (
                      <div className="metric" key={k}>
                        <div className="metric-sub">
                          {k.replaceAll("_", " ")}
                        </div>
                        <div className="metric-value">
                          {Number(v).toLocaleString()}
                        </div>
                      </div>
                    ),
                  )}
                </section>
              )}
              {searchable && (
                <section className="panel station-panel">
                  <details className="participant-filters">
                    <summary>Filters and sorting</summary>
                    <div className="filter-grid">
                      {[
                        [
                          "church",
                          "Church",
                          boot.churches.map((c) => ({
                            value: c.id,
                            label: c.name,
                          })),
                        ],
                        [
                          "district",
                          "District",
                          boot.districts.map((d) => ({
                            value: d.id,
                            label: d.church + " · " + d.name,
                          })),
                        ],
                        ["group", "Cell group", groupOptions],
                        ["gender", "Gender", opts(["Male", "Female"])],
                        [
                          "membership",
                          "Membership",
                          opts(["Member", "Newcomer"]),
                        ],
                        ["category", "Category", opts(categories)],
                        [
                          "attendance",
                          "Attendance",
                          opts(["pending", "present", "absent"]),
                        ],
                        [
                          "lodging",
                          "Lodging",
                          opts(["assigned", "unassigned", "Stay Out"]),
                        ],
                        [
                          "production",
                          "Production",
                          opts([
                            "none",
                            "exported",
                            "printed",
                            "prepared",
                            "released",
                          ]),
                        ],
                        ...(["overall", "payment", "encoding"].includes(role)
                          ? [
                              [
                                "payment",
                                "Payment",
                                opts([
                                  "Paid",
                                  "Partial",
                                  "Unpaid",
                                  "No fee due",
                                ]),
                              ],
                            ]
                          : []),
                        [
                          "sort",
                          "Sort by",
                          opts([
                            "name",
                            "church",
                            "category",
                            "membership",
                            "attendance",
                            "created",
                          ]),
                        ],
                        ["direction", "Order", opts(["asc", "desc"])],
                      ].map(([key, label, options]) => (
                        <label key={String(key)}>
                          {String(label)}
                          <select
                            aria-label={String(label)}
                            value={filters[String(key)] || ""}
                            onChange={(e) => {
                              setFilters((f) => ({
                                ...f,
                                [String(key)]: e.target.value,
                              }));
                              setPage(0);
                            }}
                          >
                            <option value="">Default / all</option>
                            {(
                              options as { value: string; label: string }[]
                            ).map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                      <button
                        className="secondary compact"
                        onClick={() => {
                          setFilters({});
                          setPage(0);
                        }}
                      >
                        Clear filters
                      </button>
                    </div>
                  </details>
                  <div className="table-toolbar">
                    <div className="search-box">
                      <Search size={18} />
                      <input
                        aria-label="Search participants"
                        placeholder="Search name or church…"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                    <span className="record-count">
                      {Number(data.total || 0).toLocaleString()} records
                    </span>
                    {view === "production" && role === "encoding" && (
                      <button className="secondary" onClick={exportScope}>
                        <Download size={16} /> Export eligible
                      </button>
                    )}
                    {view === "production" && role === "encoding" && (
                      <button
                        className="primary"
                        disabled={!selected.length}
                        onClick={() =>
                          productionExport({ ids: selected }).catch((e) =>
                            setToast(e.message),
                          )
                        }
                      >
                        <Download size={16} /> Export selected
                      </button>
                    )}
                    {view === "production" &&
                      ["printing", "prep", "distribution"].includes(role) && (
                        <button className="secondary" onClick={bulkStage}>
                          Confirm all eligible
                        </button>
                      )}
                    {view === "production" &&
                      ["printing", "prep", "distribution"].includes(role) && (
                        <button
                          className="primary"
                          disabled={!selected.length}
                          onClick={() =>
                            stage(
                              role === "printing"
                                ? "printed"
                                : role === "prep"
                                  ? "prepared"
                                  : "released",
                              selected,
                            )
                          }
                        >
                          <Check size={16} /> Confirm selected
                        </button>
                      )}
                  </div>
                  {view === "lodging" && (
                    <div className="area-strip">
                      {(data.areas || []).map((a: Row) => (
                        <div key={a.id}>
                          <strong>{a.name}</strong>
                          <span>
                            {a.assigned} / {a.capacity} · {a.gender}
                          </span>
                          <div className="progress blue">
                            <i
                              style={{
                                width: (100 * a.assigned) / a.capacity + "%",
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          {view === "production" && <th>Select</th>}
                          {(["master", "overrides"].includes(view)
                            ? [
                                "Participant",
                                "Church",
                                "Category",
                                "Membership",
                                "Attendance",
                                "Status",
                              ]
                            : view === "attendance"
                              ? [
                                  "Participant",
                                  "Church",
                                  "Membership",
                                  "Attendance",
                                ]
                              : view === "payments"
                                ? [
                                    "Participant",
                                    "Church",
                                    "Fees",
                                    "Balance",
                                    "Status",
                                  ]
                                : view === "lodging"
                                  ? [
                                      "Participant",
                                      "Church",
                                      "Preference",
                                      "Assignment",
                                    ]
                                  : [
                                      "Participant",
                                      "Church",
                                      "Stage",
                                      "Lodging",
                                    ]
                          ).map((h) => (
                            <th key={h}>{h}</th>
                          ))}
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => {
                          const b = balance(
                            Number(r.registration || 0),
                            Number(r.transport || 0),
                            Number(r.reg_paid || 0),
                            Number(r.trans_paid || 0),
                            Number(r.credit || 0),
                          );
                          const canSelect =
                            view === "production" &&
                            (role === "encoding"
                              ? (!r.stage && !!r.area) ||
                                (!r.stage && r.lodging_pref === "Stay Out")
                              : role === "printing"
                                ? r.stage === "exported"
                                : role === "prep"
                                  ? r.stage === "printed"
                                  : role === "distribution"
                                    ? r.stage === "prepared" &&
                                      r.attendance === "present"
                                    : false);
                          const sid = role === "encoding" ? r.id : r.item_id;
                          return (
                            <tr key={r.id}>
                              {view === "production" && (
                                <td>
                                  <input
                                    type="checkbox"
                                    aria-label={"Select " + r.name}
                                    disabled={!canSelect}
                                    checked={selected.includes(sid)}
                                    onChange={() => toggle(sid)}
                                  />
                                </td>
                              )}
                              <td>
                                {role !== "dev" ? (
                                  <button
                                    className="text-btn"
                                    onClick={() =>
                                      api<Row>(
                                        "/api/profile?" +
                                          new URLSearchParams({
                                            id: r.id,
                                            batch,
                                          }),
                                      )
                                        .then(setProfile)
                                        .catch((e) => setToast(e.message))
                                    }
                                  >
                                    {r.name}
                                  </button>
                                ) : (
                                  <strong>{r.name}</strong>
                                )}
                                {r.walkin && (
                                  <small className="cell-sub">Walk-in</small>
                                )}
                              </td>
                              <td>{r.church}</td>
                              {["master", "overrides"].includes(view) ? (
                                <>
                                  <td>{r.category}</td>
                                  <td>{r.membership}</td>
                                  <td>
                                    <Badge value={r.attendance} />
                                  </td>
                                  <td>
                                    <Badge value={r.status} />
                                  </td>
                                </>
                              ) : view === "attendance" ? (
                                <>
                                  <td>{r.membership}</td>
                                  <td>
                                    <Badge value={r.attendance} />
                                  </td>
                                </>
                              ) : view === "payments" ? (
                                <>
                                  <td>
                                    {money(
                                      Number(r.registration) +
                                        Number(r.transport),
                                    )}
                                  </td>
                                  <td>
                                    {money(b.total)}
                                    {(Number(r.unallocated) > 0 ||
                                      Number(r.pending_credit) > 0) && (
                                      <small className="cell-sub">
                                        Review required
                                      </small>
                                    )}
                                  </td>
                                  <td>
                                    <Badge value={b.status} />
                                  </td>
                                </>
                              ) : view === "lodging" ? (
                                <>
                                  <td>{r.lodging_pref}</td>
                                  <td>{r.area || "Unassigned"}</td>
                                </>
                              ) : (
                                <>
                                  <td>
                                    <Badge value={r.stage || "Not exported"} />
                                  </td>
                                  <td>{r.area || "—"}</td>
                                </>
                              )}
                              <td>
                                <div className="row-actions">
                                  {rowActions(r)}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    {!rows.length && (
                      <div className="empty-state">
                        No matching records in this batch.
                      </div>
                    )}
                  </div>
                  <div className="pagination">
                    <span>Page {page + 1}</span>
                    <div>
                      <button
                        className="secondary compact"
                        disabled={!page}
                        onClick={() => setPage((p) => p - 1)}
                      >
                        <ChevronLeft size={16} /> Previous
                      </button>
                      <button
                        className="secondary compact"
                        disabled={(page + 1) * 50 >= Number(data.total)}
                        onClick={() => setPage((p) => p + 1)}
                      >
                        Next <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>
                </section>
              )}
              {view === "imports" && (
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Church submission progress</h2>
                      <p>Expected churches for this batch</p>
                    </div>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Church</th>
                          <th>Target</th>
                          <th>Submissions</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(data.expected || []).map((c: Row) => (
                          <tr key={c.name}>
                            <td>{c.name}</td>
                            <td>{c.target}</td>
                            <td>{c.submissions}</td>
                            <td>
                              <Badge
                                value={
                                  c.committed
                                    ? "committed"
                                    : c.submissions
                                      ? "review"
                                      : "pending"
                                }
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
              {view === "imports" && (
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Submission history</h2>
                      <p>
                        Each workbook is reviewed before its records enter the
                        Masterfile.
                      </p>
                    </div>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          {[
                            "Workbook",
                            "Church",
                            "Rows",
                            "Pending",
                            "Status",
                            "Action",
                          ].map((h) => (
                            <th key={h}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.id}>
                            <td>
                              <strong>{r.filename}</strong>
                            </td>
                            <td>{r.church}</td>
                            <td>{r.rows}</td>
                            <td>{r.pending}</td>
                            <td>
                              <Badge value={r.state} />
                            </td>
                            <td>
                              <button
                                className="text-btn"
                                onClick={() => navigate("review", r.id)}
                              >
                                Review center
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!rows.length && (
                      <div className="empty-state">
                        No submissions yet. Upload a workbook to begin.
                      </div>
                    )}
                  </div>
                </section>
              )}
              {view === "review" && (
                <section className="panel">
                  <div className="panel-head">
                    <div>
                      <h2>Review queue</h2>
                      <p>
                        Review each flagged row and commit the selected
                        submission when ready.
                      </p>
                    </div>
                  </div>
                  <div className="table-toolbar">
                    <label className="inline-field">
                      Submission
                      <select
                        value={extra}
                        onChange={(e) => {
                          setExtra(e.target.value);
                          setPage(0);
                        }}
                      >
                        <option value="">All submissions</option>
                        {(data.submissions || []).map((s: Row) => (
                          <option key={s.id} value={s.id}>
                            {s.filename} · {s.church}
                          </option>
                        ))}
                      </select>
                    </label>
                    {role === "encoding" && extra && (
                      <button
                        className="primary"
                        onClick={() =>
                          action("commit", { id: extra }).catch((e) =>
                            setToast(e.message),
                          )
                        }
                      >
                        <Check size={16} /> Commit submission
                      </button>
                    )}
                  </div>
                  {extra &&
                    (() => {
                      const s = (data.submissions || []).find(
                        (x: Row) => x.id === extra,
                      );
                      return s ? (
                        <div className="analysis-status">
                          <strong>AI review</strong>
                          <span>
                            {s.provider === "simulation"
                              ? "Local simulation"
                              : s.provider || "Not run"}{" "}
                            · {s.ai_state || "pending"}
                            {s.waived_at ? " · Waived" : ""}
                          </span>
                          {role === "encoding" &&
                            s.ai_state === "unavailable" &&
                            !s.waived_at && (
                              <>
                                <button
                                  className="text-btn"
                                  onClick={() =>
                                    action("retryAI", { id: extra }).catch(
                                      (e) => setToast(e.message),
                                    )
                                  }
                                >
                                  Retry
                                </button>
                                <button
                                  className="text-btn"
                                  onClick={() =>
                                    reasonAction(
                                      "waiveAI",
                                      extra,
                                      "Waive unavailable AI review",
                                    )
                                  }
                                >
                                  Record waiver
                                </button>
                              </>
                            )}
                        </div>
                      ) : null;
                    })()}
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>Row / participant</th>
                          <th>Findings</th>
                          <th>Decision</th>
                          <th>Review</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(data.rows || []).map((r: Row) => (
                          <tr key={r.id}>
                            <td>
                              <strong>{r.data?.name}</strong>
                              <small className="cell-sub">
                                Row {r.row_number} · {r.filename}
                              </small>
                            </td>
                            <td>
                              {(r.issues || []).map((i: Row, j: number) => (
                                <div className="finding" key={j}>
                                  {i.message}
                                  {i.score !== undefined
                                    ? " (" + i.score + "%)"
                                    : ""}
                                </div>
                              ))}
                            </td>
                            <td>
                              <Badge value={r.decision} />
                            </td>
                            <td>
                              <div className="row-actions">
                                {role === "encoding" &&
                                  r.state === "review" && (
                                    <>
                                      <button
                                        className="text-btn"
                                        onClick={() => reviewForm(r, "accept")}
                                      >
                                        Review / accept
                                      </button>
                                      <button
                                        className="text-btn"
                                        onClick={() => reviewForm(r, "skip")}
                                      >
                                        Skip
                                      </button>
                                      {(r.issues || []).some((i: Row) =>
                                        /^[0-9a-f-]{36}$/i.test(
                                          i.candidate || "",
                                        ),
                                      ) && (
                                        <button
                                          className="text-btn"
                                          onClick={() => reviewForm(r, "link")}
                                        >
                                          Link
                                        </button>
                                      )}
                                    </>
                                  )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!data.rows?.length && (
                      <div className="empty-state">No rows to review.</div>
                    )}
                  </div>
                  {(data.missing || []).length > 0 && (
                    <div className="missing-list">
                      <h3>Missing from revised submission</h3>
                      {(data.missing || []).map((m: Row) => (
                        <div
                          className="snapshot-row"
                          key={m.submission_id + m.attendee_id}
                        >
                          <strong>{m.name}</strong>
                          <Badge value={m.decision} />
                          {role === "encoding" && m.state === "review" && (
                            <>
                              <button
                                className="text-btn"
                                onClick={() => missingForm(m, "retain")}
                              >
                                Retain
                              </button>
                              <button
                                className="text-btn"
                                onClick={() => missingForm(m, "remove")}
                              >
                                Remove on commit
                              </button>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="pagination">
                    <span>Page {page + 1}</span>
                    <div>
                      <button
                        className="secondary compact"
                        disabled={!page}
                        onClick={() => setPage((p) => p - 1)}
                      >
                        Previous
                      </button>
                      <button
                        className="secondary compact"
                        disabled={(page + 1) * 50 >= Number(data.total || 0)}
                        onClick={() => setPage((p) => p + 1)}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </section>
              )}
              {view === "users" && (
                <section className="panel table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Staff member</th>
                        <th>Email</th>
                        <th>Role</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.id}>
                          <td>
                            <strong>{r.name}</strong>
                          </td>
                          <td>{r.email}</td>
                          <td>{roleNames[r.role as Role]}</td>
                          <td>
                            <Badge value={r.active ? "active" : "inactive"} />
                          </td>
                          <td>{rowActions(r)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              )}
              {view === "audit" && (
                <section className="panel table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Time</th>
                        <th>Staff</th>
                        <th>Action</th>
                        <th>Record type</th>
                        <th>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.id}>
                          <td>{new Date(r.created_at).toLocaleString()}</td>
                          <td>{r.actor || "System"}</td>
                          <td>{r.action}</td>
                          <td>{r.entity}</td>
                          <td className="mono-detail">
                            {JSON.stringify(r.details)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="pagination">
                    <span>Page {page + 1}</span>
                    <div>
                      <button
                        className="secondary compact"
                        disabled={!page}
                        onClick={() => setPage((p) => p - 1)}
                      >
                        Previous
                      </button>
                      <button
                        className="secondary compact"
                        disabled={rows.length < 100}
                        onClick={() => setPage((p) => p + 1)}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </section>
              )}
              {view === "setup" && (
                <>
                  {current && (
                    <div className="row-actions">
                      <button
                        className="secondary compact"
                        onClick={() => editConfig("batchUpdate", current)}
                      >
                        Edit selected batch
                      </button>
                      {boot.churches.map((c) => (
                        <button
                          key={c.id}
                          className="text-btn"
                          onClick={() => editConfig("churchUpdate", c)}
                        >
                          Edit {c.name}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="setup-grid">
                    {[
                      "settings",
                      "retreat",
                      "batch",
                      "church",
                      "participation",
                      "district",
                      "group",
                      "area",
                      "fee",
                    ].map((k) => (
                      <button
                        className="setup-tile"
                        key={k}
                        onClick={() => setupForm(k)}
                      >
                        <span>
                          <Plus size={17} />
                        </span>{" "}
                        Configure {k}
                        <ArrowRight size={16} />
                      </button>
                    ))}
                  </div>
                  <section className="panel">
                    <div className="panel-head">
                      <div>
                        <h2>Participating churches</h2>
                        <p>Batch targets and configured participation</p>
                      </div>
                    </div>
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Church</th>
                            <th>Target</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(data.participation || []).map((r: Row) => (
                            <tr key={r.id}>
                              <td>{r.name}</td>
                              <td>{r.target}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                  <section className="panel">
                    <div className="panel-head">
                      <div>
                        <h2>Accommodation areas</h2>
                      </div>
                    </div>
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Area</th>
                            <th>Type</th>
                            <th>Restriction</th>
                            <th>Capacity</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(data.areas || []).map((r: Row) => (
                            <tr key={r.id}>
                              <td>{r.name}</td>
                              <td>{r.type}</td>
                              <td>{r.gender}</td>
                              <td>{r.capacity}</td>
                              <td>
                                <button
                                  className="text-btn"
                                  onClick={() => editConfig("areaUpdate", r)}
                                >
                                  Edit
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                  <section className="panel">
                    <div className="panel-head">
                      <div>
                        <h2>Fee schedule</h2>
                        <p>Charges by category and membership</p>
                      </div>
                    </div>
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Category</th>
                            <th>Membership</th>
                            <th>Registration</th>
                            <th>Transport</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(data.fees || []).map((r: Row) => (
                            <tr key={r.id}>
                              <td>{r.category}</td>
                              <td>{r.membership}</td>
                              <td>{money(r.registration)}</td>
                              <td>{money(r.transport)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                  <section className="panel">
                    <div className="panel-head">
                      <div>
                        <h2>Districts and cell groups</h2>
                      </div>
                    </div>
                    {boot.districts.map((d) => (
                      <div className="snapshot-row" key={d.id}>
                        <strong>{d.name}</strong>
                        <span>{d.church}</span>
                        <button
                          className="text-btn"
                          onClick={() => editConfig("districtUpdate", d)}
                        >
                          Edit district
                        </button>
                      </div>
                    ))}
                    {boot.groups.map((g) => (
                      <div className="snapshot-row" key={g.id}>
                        <strong>{g.name}</strong>
                        <span>{g.district_name}</span>
                        <button
                          className="text-btn"
                          onClick={() => editConfig("groupUpdate", g)}
                        >
                          Edit
                        </button>
                      </div>
                    ))}
                  </section>
                </>
              )}
              {view === "reports" && (
                <>
                  <div className="report-grid">
                    {reportList.map(([k, n, desc]) => (
                      <section className="panel report-card" key={k}>
                        <div className="metric-icon blue">
                          <FileSpreadsheet size={20} />
                        </div>
                        <h2>{n}</h2>
                        <p>{desc}</p>
                        <div className="row-actions">
                          <button
                            className="secondary compact"
                            onClick={() => report(k)}
                          >
                            <Download size={16} /> Excel
                          </button>
                          <button
                            className="text-btn"
                            onClick={() => report(k, true)}
                          >
                            Save snapshot
                          </button>
                        </div>
                      </section>
                    ))}
                  </div>
                  <section className="panel">
                    <div className="panel-head">
                      <div>
                        <h2>Saved snapshots</h2>
                        <p>
                          Point-in-time reports retained for reconciliation.
                        </p>
                      </div>
                    </div>
                    {(data.snapshots || []).map((r: Row) => (
                      <div className="snapshot-row" key={r.id}>
                        <strong>{r.kind}</strong>
                        <span>{new Date(r.created_at).toLocaleString()}</span>
                        <button
                          className="text-btn"
                          onClick={() =>
                            download("/api/reports?id=" + r.id).catch((e) =>
                              setToast(e.message),
                            )
                          }
                        >
                          Download
                        </button>
                      </div>
                    ))}
                  </section>
                </>
              )}
            </>
          )}
        </>
      )}
      {mapping && (
        <ImportMapper
          sheets={mapping.sheets}
          onClose={() => setMapping(undefined)}
          onSubmit={submitMapping}
        />
      )}
      {spec && (
        <Modal
          key={spec.title}
          title={spec.title}
          description={spec.description}
          fields={spec.fields}
          initial={spec.initial}
          derive={spec.derive}
          submitLabel={spec.submitLabel}
          onClose={() => setSpec(undefined)}
          onSubmit={spec.submit}
        />
      )}
      {lodgingPlan && (
        <LodgingPlan
          plan={lodgingPlan as any}
          onClose={() => setLodgingPlan(undefined)}
          onConfirm={async (items) => {
            await action("assignBulk", { items });
          }}
        />
      )}
      {profile && (
        <ParticipantProfile
          data={profile}
          onClose={() => setProfile(undefined)}
        />
      )}
      {detail && (
        <DetailPanel
          canEdit={role === "payment"}
          detail={detail}
          close={() => setDetail(undefined)}
          payment={() => paymentForm(detail.participant.id, "payment")}
          voucher={() => paymentForm(detail.participant.id, "voucher")}
          reverse={(id: string) => {
            setDetail(undefined);
            reasonAction("reversePayment", id, "Reverse payment entry");
          }}
          allocate={(id: string) => {
            const operationId = crypto.randomUUID();
            setDetail(undefined);
            form(
              "Allocate imported payment",
              [
                field(
                  "component",
                  "Apply to",
                  "select",
                  opts(["registration", "transport"]),
                ),
                field(
                  "method",
                  "Collection method",
                  "select",
                  opts(["cash", "bank", "unspecified"]),
                ),
                field("reason", "Allocation reason", "textarea"),
              ],
              async (v) => {
                await action("allocatePayment", { id, operationId, ...v });
              },
            );
          }}
          review={(id: string, state: string) => {
            setDetail(undefined);
            form(
              "Review voucher",
              [field("reason", "Reason", "textarea")],
              async (v) => {
                await action("voucherReview", { id, state, ...v });
              },
              undefined,
              "Confirm the credit only after checking the registration balance.",
            );
          }}
        />
      )}
      {toast && <Toast message={toast} />}
    </>
  );
}
function DetailPanel({
  detail,
  close,
  payment,
  voucher,
  reverse,
  allocate,
  review,
  canEdit,
}: {
  canEdit: boolean;
  detail: Row;
  close: () => void;
  payment: () => void;
  voucher: () => void;
  reverse: (id: string) => void;
  allocate: (id: string) => void;
  review: (id: string, state: string) => void;
}) {
  return (
    <div className="overlay" onClick={close}>
      <section
        className="detail-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Payment details"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <h2>{detail.participant.name}</h2>
            <p>Payment and voucher history</p>
          </div>
          <button className="icon-button" onClick={close} aria-label="Close">
            ×
          </button>
        </div>
        {canEdit && (
          <div className="detail-actions">
            <button className="primary compact" onClick={payment}>
              <Plus size={16} /> Collection
            </button>
            <button className="secondary compact" onClick={voucher}>
              Add voucher
            </button>
          </div>
        )}
        <h3>Collections</h3>
        {(detail.payments || []).map((p: Row) => (
          <div className="snapshot-row" key={p.id}>
            <span>
              {p.component} · {p.method}
            </span>
            <strong>{money(p.amount)}</strong>
            {canEdit && !p.reversed_at && p.component === "unallocated" && (
              <button className="text-btn" onClick={() => allocate(p.id)}>
                Allocate
              </button>
            )}
            {p.reversed_at ? (
              <Badge value="reversed" />
            ) : canEdit ? (
              <button className="text-btn" onClick={() => reverse(p.id)}>
                Reverse
              </button>
            ) : null}
          </div>
        ))}
        <h3>Vouchers</h3>
        {(detail.vouchers || []).map((v: Row) => (
          <div className="snapshot-row" key={v.id}>
            <span>
              {v.type} · {money(v.amount)}
            </span>
            <Badge value={v.state} />
            {canEdit && v.state === "pending" && (
              <>
                <button
                  className="text-btn"
                  onClick={() => review(v.id, "confirmed")}
                >
                  Confirm
                </button>
                <button
                  className="text-btn"
                  onClick={() => review(v.id, "rejected")}
                >
                  Reject
                </button>
              </>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
