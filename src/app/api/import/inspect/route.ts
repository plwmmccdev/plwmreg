import { requireUser, sameOrigin, failure, json } from "@/lib/http";
import { authorize } from "@/lib/permissions";
import { AppError } from "@/lib/db";
import { inspectWorkbook } from "@/lib/importer";
export const runtime = "nodejs";
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    const u = await requireUser();
    authorize(u.role, "upload");
    if (Number(req.headers.get("content-length") || 0) > 12 * 1024 * 1024)
      throw new AppError(413, "Workbook exceeds 10 MB.");
    const f = (await req.formData()).get("file");
    if (
      !(f instanceof File) ||
      !/[.]xlsx?$/i.test(f.name) ||
      f.size > 10 * 1024 * 1024
    )
      throw new AppError(400, "Choose an XLS or XLSX file under 10 MB.");
    try {
      return json({
        sheets: inspectWorkbook(Buffer.from(await f.arrayBuffer())),
      });
    } catch {
      throw new AppError(400, "The workbook could not be inspected.");
    }
  } catch (e) {
    return failure(e);
  }
}
