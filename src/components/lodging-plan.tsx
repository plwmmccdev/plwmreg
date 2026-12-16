"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
type Suggestion = {
  id: string;
  name: string;
  area: string;
  areaName: string;
  reason: string;
};
export function LodgingPlan({
  plan,
  onClose,
  onConfirm,
}: {
  plan: {
    suggestions: Suggestion[];
    unresolved: { id: string; name: string }[];
  };
  onClose: () => void;
  onConfirm: (items: { id: string; area: string }[]) => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [excluded, setExcluded] = useState<Set<string>>(new Set()),
    [page, setPage] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  async function confirm() {
    setBusy(true);
    try {
      await onConfirm(
        plan.suggestions
          .filter((s) => !excluded.has(s.id))
          .map(({ id, area }) => ({ id, area })),
      );
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog className="modal mapper" ref={ref} onCancel={onClose}>
      <div className="modal-head">
        <div>
          <h2>Review lodging recommendations</h2>
          <p>
            {plan.suggestions.length - excluded.size} selected ·{" "}
            {plan.unresolved.length} without compatible space
          </p>
        </div>
        <button className="icon-button" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Include</th>
              <th>Participant</th>
              <th>Suggested area</th>
            </tr>
          </thead>
          <tbody>
            {plan.suggestions.slice(page * 50, (page + 1) * 50).map((s) => (
              <tr key={s.id}>
                <td>
                  <input
                    type="checkbox"
                    checked={!excluded.has(s.id)}
                    onChange={() =>
                      setExcluded((old) => {
                        const n = new Set(old);
                        if (n.has(s.id)) n.delete(s.id);
                        else n.add(s.id);
                        return n;
                      })
                    }
                  />
                </td>
                <td>{s.name}</td>
                <td title={s.reason}>{s.areaName}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pagination">
        <button
          className="secondary compact"
          disabled={!page}
          onClick={() => setPage((p) => p - 1)}
        >
          Previous
        </button>
        <span>Page {page + 1}</span>
        <button
          className="secondary compact"
          disabled={(page + 1) * 50 >= plan.suggestions.length}
          onClick={() => setPage((p) => p + 1)}
        >
          Next
        </button>
      </div>
      {!!plan.unresolved.length && (
        <details>
          <summary>Unassigned participants</summary>
          {plan.unresolved.slice(0, 100).map((p) => (
            <p key={p.id}>{p.name}</p>
          ))}
          {plan.unresolved.length > 100 && <p>Showing the first 100.</p>}
        </details>
      )}
      {error && <p className="error-box">{error}</p>}
      <div className="modal-actions">
        <button className="secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          className="primary"
          disabled={busy || plan.suggestions.length === excluded.size}
          onClick={confirm}
        >
          {busy ? "Confirming…" : "Confirm selected assignments"}
        </button>
      </div>
    </dialog>
  );
}
