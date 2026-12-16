"use client";
import { useEffect, useState } from "react";
import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  UsersRound,
  FileSpreadsheet,
  ScanSearch,
  ClipboardCheck,
  WalletCards,
  BedDouble,
  IdCard,
  ChartNoAxesCombined,
  Settings2,
  UserRoundCog,
  ScrollText,
  LogOut,
  PanelLeft,
  ChevronDown,
  Radio,
  Building2,
  KeyRound,
  ShieldCheck,
} from "lucide-react";
import { navItems, roleHome, roleNames, roles, type Role } from "@/lib/domain";
import Stations from "./stations";
import { api, post, type Boot } from "./workspace-types";
import { Modal } from "./ui";
const icons: Record<string, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  master: UsersRound,
  imports: FileSpreadsheet,
  review: ScanSearch,
  attendance: ClipboardCheck,
  payments: WalletCards,
  lodging: BedDouble,
  production: IdCard,
  reports: ChartNoAxesCombined,
  setup: Settings2,
  users: UserRoundCog,
  audit: ScrollText,
  overrides: ShieldCheck,
};
export default function Workspace({
  user,
}: {
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
    localTestAccess?: boolean;
  };
}) {
  const router = useRouter();
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState("");
  async function switchTestRole(role: Role) {
    if (new URLSearchParams(window.location.search).has("role")) {
      router.push("/?role=" + encodeURIComponent(role));
      return;
    }
    setSwitching(true);
    setSwitchError("");
    try {
      await post("/api/local-role", { role });
      router.refresh();
    } catch (e) {
      setSwitchError((e as Error).message);
    } finally {
      setSwitching(false);
    }
  }
  const [boot, setBoot] = useState<Boot>();
  const [batch, setBatch] = useState("");
  const [view, setView] = useState(roleHome[user.role]);
  const [error, setError] = useState("");
  const [menu, setMenu] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [target, setTarget] = useState("");
  useEffect(() => {
    api<Boot>("/api/ops?view=bootstrap")
      .then((b) => {
        setBoot(b);
        setBatch((v) => v || b.batches[0]?.id || "");
      })
      .catch((e) => setError(e.message));
  }, []);
  const current = boot?.batches.find((b) => b.id === batch);
  const items = navItems.filter((n) => n.roles.includes(user.role));
  const change = (v: string, extra = "") => {
    setTarget(extra);
    setView(v);
    setMenu(false);
  };
  async function reloadBoot() {
    const b = await api<Boot>("/api/ops?view=bootstrap");
    setBoot(b);
    if (!batch) setBatch(b.batches[0]?.id || "");
  }
  return (
    <div className="app-shell">
      {menu && (
        <button
          className="scrim"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={"sidebar " + (menu ? "is-open" : "")}>
        <div className="brand">
          <img src="/branding/mcc-white.png" alt="Manila Central Church" />
          <div className="brand-divider" />
          <span>Retreat Operations</span>
          <small>PLWM Registration System</small>
        </div>
        <div className="nav-caption">Workspace</div>
        <nav aria-label="Workspaces">
          {items
            .filter(
              (n) => !["setup", "users", "audit", "overrides"].includes(n.key),
            )
            .map((n) => {
              const Icon = icons[n.key];
              return (
                <button
                  key={n.key}
                  className={"nav-item " + (view === n.key ? "selected" : "")}
                  onClick={() => change(n.key)}
                >
                  <Icon size={19} strokeWidth={1.8} />
                  <span>{n.label}</span>
                  {view === n.key && <i />}
                </button>
              );
            })}
          {items.some((n) =>
            ["setup", "users", "audit", "overrides"].includes(n.key),
          ) && <div className="nav-caption admin-caption">Administration</div>}
          {items
            .filter((n) =>
              ["setup", "users", "audit", "overrides"].includes(n.key),
            )
            .map((n) => {
              const Icon = icons[n.key];
              return (
                <button
                  key={n.key}
                  className={"nav-item " + (view === n.key ? "selected" : "")}
                  onClick={() => change(n.key)}
                >
                  <Icon size={19} strokeWidth={1.8} />
                  <span>{n.label}</span>
                  {view === n.key && <i />}
                </button>
              );
            })}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-indicator">
            <Radio size={16} />{" "}
            {user.localTestAccess ? "Local test workspace" : "Staff workspace"}
          </div>
          <div className="sidebar-foot">
            {boot?.settings.organization_name || "Manila Central Church"} · PLWM
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            aria-label="Open navigation"
            onClick={() => setMenu(true)}
          >
            <PanelLeft size={21} />
          </button>
          <div className="breadcrumb">
            <Building2 size={17} />
            <span>Workspace</span>
            <b>/</b>
            <strong>{items.find((n) => n.key === view)?.label}</strong>
          </div>
          <div className="top-actions">
            <label className="batch-select">
              <span>Batch</span>
              <select
                aria-label="Select retreat batch"
                value={batch}
                onChange={(e) => setBatch(e.target.value)}
              >
                {boot?.batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.year} · Batch {b.number}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
            <div className="user-menu">
              {user.localTestAccess ? (
                <label className="batch-select test-role">
                  <span>Testing as</span>
                  <select
                    aria-label="Test role"
                    value={user.role}
                    disabled={switching}
                    onChange={(e) => switchTestRole(e.target.value as Role)}
                  >
                    {roles.map((role) => (
                      <option key={role} value={role}>
                        {roleNames[role]}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <>
                  <div className="avatar">
                    {user.name
                      .split(/[ /]+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((s) => s[0])
                      .join("")
                      .toUpperCase()}
                  </div>
                  <div className="user-label">
                    <strong>{roleNames[user.role]}</strong>
                    <small>Staff account</small>
                  </div>
                  <button
                    className="icon-button"
                    aria-label="Change password"
                    title="Change password"
                    onClick={() => setPasswordOpen(true)}
                  >
                    <KeyRound size={17} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label="Sign out"
                    title="Sign out"
                    onClick={() => signOut({ redirectTo: "/login" })}
                  >
                    <LogOut size={18} />
                  </button>
                </>
              )}
              {switchError && (
                <span role="alert" className="test-role-error">
                  {switchError}
                </span>
              )}
            </div>
          </div>
        </header>
        <main className="content">
          {error ? (
            <div className="error-box">{error}</div>
          ) : !boot ? (
            <div className="loading">Loading workspace…</div>
          ) : batch || ["setup", "users"].includes(view) ? (
            <Stations
              key={view + batch + target}
              initialExtra={target}
              view={view}
              batch={batch}
              current={current}
              boot={boot}
              role={user.role}
              navigate={change}
              reloadBoot={reloadBoot}
            />
          ) : (
            <div className="empty-state">
              No retreat batches yet. A Dev Admin can create one in Retreat
              setup.
            </div>
          )}
        </main>
      </div>
      {passwordOpen && (
        <Modal
          title="Change password"
          description="Changing your password signs out all existing sessions."
          fields={[
            { key: "current", label: "Current password", type: "password" },
            {
              key: "next",
              label: "New password (at least 12 characters)",
              type: "password",
            },
          ]}
          onClose={() => setPasswordOpen(false)}
          onSubmit={async (v) => {
            await post("/api/password", v);
            await signOut({ redirectTo: "/login" });
          }}
        />
      )}
    </div>
  );
}
