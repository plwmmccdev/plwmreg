import { roles, type Role } from "@/lib/domain";
export type Row = Record<string, any>;
export type Batch = {
  id: string;
  number: number;
  year: number;
  status: string;
  start_date: string;
  end_date: string;
  capacity: number;
  retreat_name: string;
};
export type Boot = {
  settings: {
    organization_name: string;
    duplicate_threshold: string;
    refresh_seconds: number;
  };
  districts: { id: string; name: string; church: string }[];
  batches: Batch[];
  churches: { id: string; name: string }[];
  groups: {
    id: string;
    name: string;
    church_id: string;
    district_name: string;
  }[];
  role: Role;
};
function withTestRole(init?: RequestInit): RequestInit {
  const h = new Headers(init?.headers);
  if (typeof window !== "undefined" && window.location.pathname === "/") {
    const role = new URLSearchParams(window.location.search).get("role");
    if (roles.includes(role as Role)) h.set("x-reg-test-role", role!);
  }
  return { ...init, headers: h };
}
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, { ...withTestRole(init), cache: "no-store" });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "The request could not be completed.");
  return data as T;
}
export function post<T>(path: string, body: unknown) {
  return api<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
export async function download(
  path: string,
  body?: unknown,
  name = "REG.xlsx",
) {
  const r = await fetch(
    path,
    withTestRole(
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : undefined,
    ),
  );
  if (!r.ok) {
    const d = await r.json();
    throw Error(d.error || "Download failed.");
  }
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
