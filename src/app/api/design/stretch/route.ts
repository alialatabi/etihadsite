import { nanoid } from "nanoid";
import { z } from "zod";
import { SMALL_JSON_MAX_BYTES, readJsonCapped } from "../../_lib/body";
import { aiRequestRejection } from "../../_lib/same-origin";
import { stretchDesignPng } from "@/lib/design/stretch.server";
import { customerActor } from "@/lib/ai/service";
import { reportError } from "@/lib/monitoring/report";
import { limiters } from "@/lib/rate-limit";
import { getStorage } from "@/lib/storage";
import { ID_RE } from "@/lib/storage/paths";
import type { AiGenerationRecord } from "@/lib/types";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const um = z.number().int().min(1).max(400_000); // as the order schema
// `shape` is the ORDERED shape (what the browser twin, stretch.client.ts, draws with); an old client sends none and falls back to the generation row's.
const bodySchema = z.object({ uploadId: z.string().regex(ID_RE), widthUm: um, heightUm: um, shape: z.enum(["circle", "rect", "custom"]).optional() });

type Body =
  | { ok: true; uploadId: string }
  | { ok: false; error: "invalid_request" | "rate_limited" | "upload_missing" | "failed" };

const send = (body: Body, status?: number, retryAfterSec?: number) =>
  Response.json(body, {
    status: status ?? (body.ok ? 200 : 400),
    headers: retryAfterSec !== undefined ? { "Retry-After": String(retryAfterSec) } : undefined,
  });

/**
 * POST { uploadId, widthUm, heightUm, shape? } → { ok: true, uploadId } of a NEW upload: the protected design stretched to
 * the ordered size, made here because the browser holds only a watermarked preview (spec 2026-12-01 section 5).
 * The new upload carries `derivedFrom` and `protected`, which the order route accepts as the print file of
 * `aiUploadId`. Only a protected upload, or a customer's AI generation, can be stretched.
 */
export async function POST(request: Request): Promise<Response> {
  const rejected = aiRequestRejection(request);
  if (rejected !== null) return send({ ok: false, error: "invalid_request" }, rejected);

  const { ip } = customerActor.identify(request);
  const rl = limiters().stretch.check(customerActor.limiterKey(ip));
  if (!rl.ok) return send({ ok: false, error: "rate_limited" }, 429, rl.retryAfterSec);

  let json: unknown;
  try {
    json = await readJsonCapped(request, SMALL_JSON_MAX_BYTES);
  } catch {
    return send({ ok: false, error: "invalid_request" });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return send({ ok: false, error: "invalid_request" });
  const { uploadId, widthUm, heightUm, shape } = parsed.data;

  try {
    const storage = getStorage();
    const original = await storage.readUpload(uploadId);
    if (!original) return send({ ok: false, error: "upload_missing" }, 404);

    // The generation row (a customer's own design) also qualifies: it covers a design made before the deploy, which has no `protected` meta.
    let gen: AiGenerationRecord | null = null;
    try {
      gen = (await storage.aiGetGeneration?.(uploadId)) ?? null;
    } catch {
      gen = null;
    }
    const customerGeneration = gen !== null && !gen.staffId;
    if (original.meta.protected !== true && !customerGeneration) return send({ ok: false, error: "invalid_request" });

    const out = await stretchDesignPng(original.bytes, { shape: shape ?? gen?.shape ?? "rect", widthUm, heightUm });
    if (!out.ok) {
      reportError(new Error("design stretch failed"), {
        where: "design.stretch",
        route: "/api/design/stretch",
        level: "warning",
        extra: { reason: out.error },
      });
      return send({ ok: false, error: "failed" }, 422);
    }

    const newId = nanoid();
    await storage.saveUpload(newId, out.png, {
      mime: "image/png",
      originalName: "ai-stretch.png",
      bytes: out.png.byteLength,
      createdAt: new Date().toISOString(),
      derivedFrom: uploadId,
      protected: true,
    });
    return send({ ok: true, uploadId: newId });
  } catch {
    reportError(new Error("design stretch route failed"), { where: "design.stretch", route: "/api/design/stretch" });
    return send({ ok: false, error: "failed" }, 500);
  }
}
