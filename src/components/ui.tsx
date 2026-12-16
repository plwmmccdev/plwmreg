"use client";
import { useEffect, useRef, useState } from "react";
import { X, LoaderCircle, AlertCircle, CheckCircle2 } from "lucide-react";
export type Option = { value: string; label: string };
export type Field = {
  key: string;
  label: string;
  type?:
    "text" | "number" | "select" | "textarea" | "password" | "date" | "file";
  options?: Option[];
  required?: boolean;
  value?: string | number;
  min?: number;
  step?: string;
  placeholder?: string;
};
export function Modal({
  title,
  description,
  fields,
  initial,
  onClose,
  onSubmit,
  derive,
  submitLabel = "Save changes",
}: {
  title: string;
  description?: string;
  fields: Field[];
  initial?: Record<string, string>;
  derive?: (
    key: string,
    values: Record<string, string>,
  ) => Record<string, string>;
  onClose: () => void;
  onSubmit: (v: Record<string, string>, file?: File) => Promise<void>;
  submitLabel?: string;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(fields.map((f) => [f.key, String(f.value ?? "")])),
    ...initial,
  }));
  function change(key: string, value: string) {
    setValues((old) => {
      const next = { ...old, [key]: value };
      return derive ? derive(key, next) : next;
    });
  }
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSubmit(values, file);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={ref}
      className="modal"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <form onSubmit={submit}>
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </div>
        <div className="modal-fields">
          {fields.map((f) => (
            <label key={f.key}>
              {f.label}
              {f.type === "select" ? (
                <select
                  required={f.required !== false}
                  value={values[f.key] ?? ""}
                  onChange={(e) => change(f.key, e.target.value)}
                >
                  <option value="">Select…</option>
                  {f.options?.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : f.type === "textarea" ? (
                <textarea
                  required={f.required !== false}
                  value={values[f.key] ?? ""}
                  onChange={(e) => change(f.key, e.target.value)}
                />
              ) : f.type === "file" ? (
                <input
                  type="file"
                  accept=".xlsx,.xls"
                  required={f.required !== false}
                  onChange={(e) => setFile(e.target.files?.[0])}
                />
              ) : (
                <input
                  type={f.type || "text"}
                  required={f.required !== false}
                  min={f.min}
                  step={f.step || (f.type === "number" ? "0.01" : undefined)}
                  autoComplete={f.type === "password" ? "new-password" : "off"}
                  placeholder={f.placeholder}
                  value={values[f.key] ?? ""}
                  onChange={(e) => change(f.key, e.target.value)}
                />
              )}
            </label>
          ))}
        </div>
        {error && (
          <div className="error-box" role="alert">
            <AlertCircle size={16} />
            {error}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            {busy ? (
              <>
                <LoaderCircle size={16} className="spin" /> Saving…
              </>
            ) : (
              submitLabel
            )}
          </button>
        </div>
      </form>
    </dialog>
  );
}
export function Toast({
  message,
  error = false,
}: {
  message: string;
  error?: boolean;
}) {
  return (
    <div className={"toast " + (error ? "toast-error" : "")} role="status">
      {error ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />} {message}
    </div>
  );
}
export function Badge({ value }: { value: unknown }) {
  const v = String(value ?? "—"),
    s = v.toLowerCase();
  const tone = [
    "present",
    "paid",
    "active",
    "live",
    "prepared",
    "released",
    "confirmed",
    "committed",
    "printed",
    "accept",
    "open",
  ].includes(s)
    ? "good"
    : [
          "pending",
          "partial",
          "review",
          "exported",
          "preparation",
          "reconciliation",
          "unpaid",
        ].includes(s)
      ? "warn"
      : [
            "absent",
            "removed",
            "closed",
            "rejected",
            "cancelled",
            "skip",
          ].includes(s)
        ? "muted"
        : "neutral";
  return (
    <span className={"badge " + tone}>
      <i />
      {v.replaceAll("_", " ")}
    </span>
  );
}
