import { z } from "zod";
import { SMALL_JSON_MAX_BYTES, readJsonCapped } from "../../_lib/body";
import { aiRequestRejection } from "../../_lib/same-origin";
import { customerActor } from "@/lib/ai/service";
import { reportError } from "@/lib/monitoring/report";
import { normalisePhone } from "@/lib/parse/phone";
import { limiters } from "@/lib/rate-limit";
import { getStorage } from "@/lib/storage";
import { ID_RE } from "@/lib/storage/paths";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  phone: z.string().max(40),
  uploadId: z.string().max(100).optional(),
});

type Body = { ok: true } | { ok: false; error: "invalid_request" | "invalid_phone" | "rate_limited" };

const send = (body: Body, status?: number, retryAfterSec?: number) =>
  Response.json(body, {
    status: status ?? (body.ok ? 200 : 400),
    headers: retryAfterSec !== undefined ? { "Retry-After": String(retryAfterSec) } : undefined,
  });

/** A fixed code only: the caught error could carry the phone (a PostgREST error echoes a row). */
const failed = (where: string) =>
  reportError(new Error("design lead store failed"), { where, route: "/api/design/lead", level: "warning" });

/**
 * POST { phone, uploadId? } → { ok: true } | { ok: false, error }. The phone gate of the public builder
 * (spec 2026-12-01): remembers the customer's phone, links it to the design on screen and counts it.
 * Best effort: any storage failure (missing migration, outage) still answers ok, so the gate never traps a customer.
 * Order: same-origin + JSON, limiter, capped body, zod. A phone never reaches a log, Sentry or reportError.
 */
export async function POST(request: Request): Promise<Response> {
  const rejected = aiRequestRejection(request);
  if (rejected !== null) return send({ ok: false, error: "invalid_request" }, rejected);

  // The same address and usage key as /api/design/generate, so the lead's IP rows match the generations'.
  const { ip, ipKey } = customerActor.identify(request);
  const rl = limiters().lead.check(customerActor.limiterKey(ip));
  if (!rl.ok) return send({ ok: false, error: "rate_limited" }, 429, rl.retryAfterSec);

  let json: unknown;
  try {
    json = await readJsonCapped(request, SMALL_JSON_MAX_BYTES);
  } catch {
    return send({ ok: false, error: "invalid_request" });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return send({ ok: false, error: "invalid_request" });
  const phone = normalisePhone(parsed.data.phone);
  if (!phone) return send({ ok: false, error: "invalid_phone" });

  try {
    const storage = getStorage();
    const { uploadId } = parsed.data;
    let design = false;
    if (uploadId !== undefined && ID_RE.test(uploadId)) {
      try {
        const gen = await storage.aiGetGeneration?.(uploadId);
        // A customer's own design that has no phone yet (never a staff design, never overwritten).
        if (gen && !gen.staffId && !gen.phone && storage.aiSetGenerationPhone) {
          await storage.aiSetGenerationPhone(uploadId, phone);
          design = true;
        }
      } catch {
        failed("design.lead.link");
      }
    }
    try {
      await storage.aiTouchLead?.(phone, ip, ipKey, design);
    } catch {
      failed("design.lead.touch");
    }
  } catch {
    failed("design.lead.storage");
  }
  return send({ ok: true });
}
