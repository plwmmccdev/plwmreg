import { z } from "zod";
import { requireUser, sameOrigin, failure, json } from "@/lib/http";
import { authorize } from "@/lib/permissions";
import { AppError } from "@/lib/db";
import { prepareImport } from "@/lib/import-service";
export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    const u = await requireUser();
    authorize(u.role, "upload");
    if (Number(req.headers.get("content-length") || 0) > 12 * 1024 * 1024)
      throw new AppError(413, "Workbook exceeds 10 MB.");
    const form = await req.formData();
    const file = form.get("file");
    if (
      !(file instanceof File) ||
      !/[.]xlsx?$/i.test(file.name) ||
      file.size > 10 * 1024 * 1024
    )
      throw new AppError(400, "Choose an XLS or XLSX file under 10 MB.");
    const batch = z.string().uuid().parse(form.get("batch")),
      church = z.string().uuid().parse(form.get("church"));
    let mapping;
    if (form.get("mapping")) {
      let raw: unknown;
      try {
        raw = JSON.parse(String(form.get("mapping")));
      } catch {
        throw new AppError(400, "Invalid column mapping.");
      }
      mapping = z
        .object({
          sheet: z.string().min(1).max(100),
          headerRow: z.number().int().min(1).max(30),
          columns: z.record(z.string(), z.number().int().min(0).max(79)),
        })
        .parse(raw);
      const allowed = [
        "name",
        "gender",
        "category",
        "membership",
        "registration",
        "transport",
        "imported_paid",
        "lodging_pref",
        "requested_lodging",
        "notes",
      ];
      if (
        Object.keys(mapping.columns).some((k) => !allowed.includes(k)) ||
        new Set(Object.values(mapping.columns)).size !==
          Object.values(mapping.columns).length
      )
        throw new AppError(400, "Map each column once.");
    }
    const group = form.get("group")
      ? z.string().uuid().parse(form.get("group"))
      : null;
    const revises = form.get("revises")
      ? z.string().uuid().parse(form.get("revises"))
      : null;
    let result;
    try {
      result = await prepareImport(
        Buffer.from(await file.arrayBuffer()),
        file.name,
        batch,
        church,
        u.id,
        group,
        revises,
        mapping,
      );
    } catch (e) {
      if (
        e instanceof Error &&
        !(e instanceof AppError) &&
        /workbook|registration header|participant rows/i.test(e.message)
      )
        throw new AppError(400, e.message);
      throw e;
    }
    return json(result);
  } catch (e) {
    return failure(e);
  }
}
