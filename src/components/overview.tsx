"use client";
import {
  UsersRound,
  ClipboardCheck,
  BedDouble,
  IdCard,
  CalendarDays,
  Building2,
  Activity,
  CheckCircle2,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { money } from "@/lib/domain";
import type { Batch, Row } from "./workspace-types";
function date(v: string) {
  return new Date(v).toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}
export default function Overview({
  data,
  batch,
  navigate,
  onStatus,
}: {
  data: Row;
  batch?: Batch;
  navigate: (v: string) => void;
  onStatus?: () => void;
}) {
  const s = data.stats || {},
    areas: Row[] = data.areas || [],
    prod: Row[] = data.production || [],
    churches: Row[] = data.churches || [];
  const assigned = areas.reduce((n, a) => n + Number(a.assigned), 0),
    capacity = areas.reduce((n, a) => n + Number(a.capacity), 0);
  const released = prod.find((p) => p.stage === "released")?.count || 0;
  const metrics = [
    {
      label: "Registered",
      value: s.registered || 0,
      sub: "Active participants",
      icon: UsersRound,
      tone: "blue",
      pct: Math.min(
        100,
        ((s.registered || 0) / (batch?.capacity || 3000)) * 100,
      ),
    },
    {
      label: "Checked in",
      value: s.present || 0,
      sub: "Confirmed present",
      icon: ClipboardCheck,
      tone: "teal",
      pct: ((s.present || 0) / Math.max(1, s.registered || 0)) * 100,
    },
    {
      label: "Lodging assigned",
      value: assigned,
      sub: "Confirmed placements",
      icon: BedDouble,
      tone: "indigo",
      pct: (assigned / Math.max(1, capacity)) * 100,
    },
    {
      label: "IDs released",
      value: released,
      sub: "Bundles distributed",
      icon: IdCard,
      tone: "amber",
      pct: (released / Math.max(1, s.registered || 0)) * 100,
    },
  ];
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Retreat overview</h1>
          <p>
            Live registration and event-day operations for the selected batch.
          </p>
        </div>
        <div className="heading-actions">
          <span className="refresh-label">
            <Activity size={15} /> Updates automatically
          </span>
          {onStatus && (
            <button className="secondary" onClick={onStatus}>
              Batch status
            </button>
          )}
        </div>
      </div>
      <section className="event-banner">
        <div className="banner-content">
          <div className="banner-status">
            <span />{" "}
            {batch?.status === "live"
              ? "Event in progress"
              : batch?.status || "Batch status"}
          </div>
          <h2>{batch?.retreat_name || "MCC Bible Retreat"}</h2>
          <div className="banner-meta">
            <span>
              <Building2 size={16} /> Batch {batch?.number} · {batch?.year}
            </span>
            <i />
            <span>
              <CalendarDays size={16} /> {batch && date(batch.start_date)} –{" "}
              {batch && date(batch.end_date)}
            </span>
          </div>
        </div>
        <div className="banner-lines" aria-hidden="true" />
      </section>
      <div className="metric-grid">
        {metrics.map((m) => (
          <section className="metric" key={m.label}>
            <div className="metric-top">
              <span className={"metric-icon " + m.tone}>
                <m.icon size={20} />
              </span>
              <span>{m.label}</span>
            </div>
            <div className="metric-value">
              {Number(m.value).toLocaleString()}
            </div>
            <div className="metric-sub">{m.sub}</div>
            <div className={"progress " + m.tone}>
              <i style={{ width: m.pct + "%" }} />
            </div>
          </section>
        ))}
      </div>
      <div className="overview-grid">
        <section className="panel chart-panel">
          <div className="panel-head">
            <div>
              <h2>Registration by church</h2>
              <p>
                Active registrations and confirmed attendance · Top 8 churches
              </p>
            </div>
          </div>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={churches.slice(0, 8)}
                margin={{ top: 12, right: 12, left: 0, bottom: 5 }}
                barGap={4}
              >
                <CartesianGrid
                  vertical={false}
                  stroke="#e6edf4"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: "#53677d" }}
                  interval={0}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: "#53677d" }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: 8,
                    border: "1px solid #dbe4ed",
                  }}
                />
                <Bar
                  isAnimationActive={false}
                  dataKey="registered"
                  name="Registered"
                  fill="#2262ac"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={34}
                />
                <Bar
                  isAnimationActive={false}
                  dataKey="present"
                  name="Present"
                  fill="#54b8c1"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={34}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-legend">
            <span>
              <i className="legend-blue" /> Registered
            </span>
            <span>
              <i className="legend-teal" /> Present
            </span>
          </div>
        </section>
        <section className="panel operations">
          <div className="panel-head">
            <div>
              <h2>Operations status</h2>
              <p>Current batch progress</p>
            </div>
          </div>
          {[
            {
              label: "Attendance",
              n: s.present || 0,
              total: s.registered || 0,
              key: "attendance",
            },
            {
              label: "Lodging assignments",
              n: assigned,
              total: s.lodging_required || 0,
              key: "lodging",
            },
            {
              label: "ID distribution",
              n: released,
              total: s.registered || 0,
              key: "production",
            },
          ].map((o) => (
            <div className="operation-row" key={o.key}>
              <div>
                <strong>{o.label}</strong>
                <span>
                  {Number(o.n).toLocaleString()} /{" "}
                  {Number(o.total).toLocaleString()}
                </span>
              </div>
              <div className="progress blue">
                <i
                  style={{
                    width:
                      Math.min(
                        100,
                        (100 * Number(o.n)) / Math.max(1, Number(o.total)),
                      ) + "%",
                  }}
                />
              </div>
            </div>
          ))}
          {data.finance && (
            <div className="operation-row">
              <div>
                <strong>Fully settled</strong>
                <span>
                  {data.finance.paid || 0} / {s.registered || 0}
                </span>
              </div>
              <div className="progress teal">
                <i
                  style={{
                    width:
                      (100 * Number(data.finance.paid || 0)) /
                        Math.max(1, Number(s.registered || 0)) +
                      "%",
                  }}
                />
              </div>
            </div>
          )}
          <div className="ops-note">
            <CheckCircle2 size={17} /> Counts reflect the selected batch.
          </div>
        </section>
      </div>
      {data.finance && (
        <section className="panel breakdown">
          <div className="panel-head">
            <div>
              <h2>Collection overview</h2>
              <p>Recorded amounts for active registrations</p>
            </div>
            <button className="text-btn" onClick={() => navigate("payments")}>
              Open payments
            </button>
          </div>
          <div className="breakdown-grid">
            {[
              ["Cash", money(data.finance.cash)],
              ["Bank", money(data.finance.bank)],
              ["Confirmed vouchers", money(data.finance.credits)],
              ["Outstanding", money(data.finance.outstanding)],
            ].map(([l, v]) => (
              <div key={l}>
                <span>{l}</span>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
        </section>
      )}
      <section className="panel breakdown">
        <div className="panel-head">
          <div>
            <h2>Registration breakdown</h2>
            <p>Membership and attendance totals</p>
          </div>
          <span className="subtle-pill">Batch {batch?.number}</span>
        </div>
        <div className="breakdown-grid">
          {[
            ["Members", Math.max(0, (s.registered || 0) - (s.newcomers || 0))],
            ["Newcomers", s.newcomers || 0],
            ["Walk-ins", s.walkins || 0],
            ["Pending attendance", s.pending || 0],
            ["Removed", s.removed || 0],
          ].map(([l, v]) => (
            <div key={l}>
              <span>{l}</span>
              <strong>{Number(v).toLocaleString()}</strong>
            </div>
          ))}
        </div>
      </section>
      <details className="panel church-details">
        <summary>All church totals ({churches.length})</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Church</th>
                <th>Registered</th>
                <th>Present</th>
              </tr>
            </thead>
            <tbody>
              {churches.map((c) => (
                <tr key={c.name}>
                  <td>{c.name}</td>
                  <td>{c.registered}</td>
                  <td>{c.present}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
