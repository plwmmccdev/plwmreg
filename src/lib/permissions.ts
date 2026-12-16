import type { Role } from "./domain";
import { AppError } from "./db";
const allowed: Record<string, Role[]> = {
  override: ["dev"],
  reviewMissing: ["encoding"],
  waiveAI: ["encoding"],
  retryAI: ["encoding"],
  attendee: ["encoding"],
  remove: ["encoding"],
  restore: ["encoding"],
  upload: ["encoding"],
  review: ["encoding"],
  commit: ["encoding"],
  attendance: ["receiving"],
  walkin: ["receiving"],
  payment: ["payment"],
  allocatePayment: ["payment"],
  voucher: ["payment"],
  voucherReview: ["payment"],
  reversePayment: ["payment"],
  assign: ["lodging"],
  assignBulk: ["lodging"],
  exportProduction: ["encoding"],
  productionStage: ["printing", "prep", "distribution"],
  reprint: ["printing"],
  productionIssue: ["printing", "prep", "distribution"],
  user: ["dev"],
  userUpdate: ["dev"],
  setup: ["dev"],
  batchStatus: ["dev", "overall"],
  snapshot: ["overall"],
};
export function authorize(role: Role, action: string) {
  if (!allowed[action]?.includes(role))
    throw new AppError(403, "Your role cannot perform this action.");
}
