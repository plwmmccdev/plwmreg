"use client";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { Row } from "./workspace-types";
import { money } from "@/lib/domain";
export function ParticipantProfile({
  data,
  onClose,
}: {
  data: Row;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const a = data.participant;
  return (
    <dialog className="modal" ref={ref} onCancel={onClose}>
      <div className="modal-head">
        <div>
          <h2>{a.name}</h2>
          <p>Participant profile</p>
        </div>
        <button className="icon-button" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>
      <div className="profile-grid">
        {[
          ["Church", a.church],
          ["District", a.district],
          ["Cell group", a.cell_group],
          ["Gender", a.gender],
          ["Category", a.category],
          ["Membership", a.membership],
          ["Attendance", a.attendance],
          ["Registration", a.status],
          ["Accommodation", a.area || a.lodging_pref],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <strong>{v || "—"}</strong>
          </div>
        ))}
      </div>
      {data.finance && (
        <>
          <h3>Fees</h3>
          <p>
            Registration {money(data.finance.registration)} · Transportation{" "}
            {money(data.finance.transport)} · Confirmed credits{" "}
            {money(data.finance.credits)}
          </p>
        </>
      )}
      {(["attendance", "lodging", "production", "history"] as const).map(
        (k) =>
          data[k] && (
            <section key={k}>
              <h3>{k[0].toUpperCase() + k.slice(1)} history</h3>
              {data[k].length ? (
                data[k].map((r: Row, i: number) => (
                  <div className="snapshot-row" key={i}>
                    <span>{r.action || r.state || r.area || r.stage}</span>
                    <small>
                      {new Date(
                        r.created_at || r.assigned_at || r.updated_at,
                      ).toLocaleString()}
                    </small>
                  </div>
                ))
              ) : (
                <p>No recorded events.</p>
              )}
            </section>
          ),
      )}
    </dialog>
  );
}
