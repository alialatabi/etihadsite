import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AiGenerationRecord, StoredFileMeta } from "@/lib/types";
import { setupEnv } from "./helpers";

vi.mock("@/lib/monitoring/report", () => ({ reportError: vi.fn() }));

import { POST } from "@/app/api/design/stretch/route";
import { getStorage } from "@/lib/storage";

const ORIGINAL = "orig-aaaaaaaaaaaaaaaaaa";

let ipSeq = 0;
const nextIp = () => `10.8.${Math.floor(ipSeq / 250)}.${(ipSeq++ % 250) + 1}`;

function call(body: unknown, opts: { ip?: string; headers?: Record<string, string> } = {}) {
  return POST(
    new Request("http://localhost/api/design/stretch", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": opts.ip ?? nextIp(), ...opts.headers },
      body: JSON.stringify(body),
    }),
  );
}
type Out = { ok: true; uploadId: string } | { ok: false; error: string };
const read = async (res: Response) => (await res.json()) as Out;

/** A 100 x 50 (2:1) opaque PNG: red top half, blue bottom half. */
async function opaque(): Promise<Uint8Array> {
  const data = Buffer.alloc(100 * 50 * 3);
  for (let y = 0; y < 50; y++) for (let x = 0; x < 100; x++) data.set(y < 25 ? [255, 0, 0] : [0, 0, 255], (y * 100 + x) * 3);
  return new Uint8Array(await sharp(data, { raw: { width: 100, height: 50, channels: 3 } }).png().toBuffer());
}
/** A 100 x 50 PNG whose only content is a 40 x 20 box at (10, 5); the rest is fully transparent. */
async function shaped(): Promise<Uint8Array> {
  const data = Buffer.alloc(100 * 50 * 4);
  for (let y = 5; y < 25; y++) for (let x = 10; x < 50; x++) data.set([255, 0, 0, 255], (y * 100 + x) * 4);
  return new Uint8Array(await sharp(data, { raw: { width: 100, height: 50, channels: 4 } }).png().toBuffer());
}

const meta = (extra: Partial<StoredFileMeta> = {}): StoredFileMeta => ({
  mime: "image/png",
  originalName: "ai-design.png",
  bytes: 1,
  createdAt: new Date().toISOString(),
  ...extra,
});

const record = (over: Partial<AiGenerationRecord> = {}): AiGenerationRecord => ({
  id: "rec-aaaaaaaa",
  createdAt: new Date().toISOString(),
  day: "2026-12-01",
  ip: "",
  ipKey: "k",
  shape: "rect",
  corners: "sharp",
  widthUm: 50000,
  heightUm: 50000,
  idea: "x",
  lines: [],
  hasRefs: false,
  model: "m",
  uploadId: ORIGINAL,
  orderId: null,
  ...over,
});

const SIZE = { widthUm: 40_000, heightUm: 40_000 }; // 1:1, the picture is 2:1

async function uploadCount(): Promise<number> {
  const { readdirSync } = await import("node:fs");
  const path = await import("node:path");
  return readdirSync(path.join(process.env.DATA_DIR as string, "uploads")).filter((f) => f.endsWith(".bin")).length;
}

beforeEach(() => {
  setupEnv();
});

describe("POST /api/design/stretch", () => {
  it("stretches a protected upload into a NEW protected upload derived from it", async () => {
    const storage = getStorage();
    await storage.saveUpload(ORIGINAL, await opaque(), meta({ protected: true }));
    const res = await call({ uploadId: ORIGINAL, ...SIZE });
    expect(res.status).toBe(200);
    const out = await read(res);
    if (!out.ok) throw new Error("expected ok");
    expect(out.uploadId).not.toBe(ORIGINAL);

    const saved = await storage.readUpload(out.uploadId);
    expect(saved?.meta).toMatchObject({ mime: "image/png", originalName: "ai-stretch.png", derivedFrom: ORIGINAL, protected: true });
    expect(saved?.meta.bytes).toBe(saved?.bytes.byteLength);
    // the ordered ratio (1:1): the short axis made longer, nothing shrunk
    const m = await sharp(Buffer.from(saved!.bytes)).metadata();
    expect([m.format, m.width, m.height]).toEqual(["png", 100, 100]);
    // the original is untouched
    expect((await storage.readUpload(ORIGINAL))?.meta.protected).toBe(true);
  });

  it("a die-cut customer generation is drawn from its alpha box and keeps its alpha (shape from the generation row)", async () => {
    const storage = getStorage();
    await storage.saveUpload(ORIGINAL, await shaped(), meta({ protected: true }));
    await storage.aiRecordGeneration!(record({ shape: "custom" }));
    const out = await read(await call({ uploadId: ORIGINAL, widthUm: 20_000, heightUm: 40_000 }));
    if (!out.ok) throw new Error("expected ok");
    const saved = await storage.readUpload(out.uploadId);
    const m = await sharp(Buffer.from(saved!.bytes)).metadata();
    expect([m.width, m.height, m.hasAlpha]).toEqual([40, 80, true]);
  });

  it("the ORDERED shape wins over the generation row: a custom row stretched as a rect uses the whole canvas (like the browser twin)", async () => {
    const storage = getStorage();
    await storage.saveUpload(ORIGINAL, await shaped(), meta({ protected: true }));
    await storage.aiRecordGeneration!(record({ shape: "custom" }));
    const out = await read(await call({ uploadId: ORIGINAL, shape: "rect", widthUm: 20_000, heightUm: 40_000 }));
    if (!out.ok) throw new Error("expected ok");
    const m = await sharp(Buffer.from((await storage.readUpload(out.uploadId))!.bytes)).metadata();
    expect([m.width, m.height]).toEqual([100, 200]);
  });

  it("with no generation row, a custom shape sent by the client is still drawn from its alpha box and keeps alpha", async () => {
    const storage = getStorage();
    await storage.saveUpload(ORIGINAL, await shaped(), meta({ protected: true }));
    const out = await read(await call({ uploadId: ORIGINAL, shape: "custom", widthUm: 20_000, heightUm: 40_000 }));
    if (!out.ok) throw new Error("expected ok");
    const m = await sharp(Buffer.from((await storage.readUpload(out.uploadId))!.bytes)).metadata();
    expect([m.width, m.height, m.hasAlpha]).toEqual([40, 80, true]);
  });

  it("a shape that is not circle, rect or custom is an invalid request", async () => {
    const storage = getStorage();
    await storage.saveUpload(ORIGINAL, await opaque(), meta({ protected: true }));
    const res = await call({ uploadId: ORIGINAL, shape: "star", ...SIZE });
    expect(res.status).toBe(400);
    expect(await read(res)).toEqual({ ok: false, error: "invalid_request" });
  });

  it("a customer generation made before the deploy (no protected meta) may be stretched too", async () => {
    const storage = getStorage();
    await storage.saveUpload(ORIGINAL, await opaque(), meta());
    await storage.aiRecordGeneration!(record());
    const out = await read(await call({ uploadId: ORIGINAL, ...SIZE }));
    expect(out.ok).toBe(true);
  });

  it("refuses a staff design, an ordinary upload and a design with neither flag, and saves nothing", async () => {
    const storage = getStorage();
    await storage.saveUpload(ORIGINAL, await opaque(), meta());
    await storage.aiRecordGeneration!(record({ staffId: "staff-1" }));
    await storage.saveUpload("plain-aaaaaaaaaaaaaaaaaa", await opaque(), meta({ originalName: "logo.png" }));
    const before = await uploadCount();
    for (const uploadId of [ORIGINAL, "plain-aaaaaaaaaaaaaaaaaa"]) {
      const res = await call({ uploadId, ...SIZE });
      expect(res.status).toBe(400);
      expect(await read(res)).toEqual({ ok: false, error: "invalid_request" });
    }
    expect(await uploadCount()).toBe(before);
  });

  it("a missing upload is 404 upload_missing", async () => {
    const res = await call({ uploadId: "nothere-aaaaaaaaaaaaaaaa", ...SIZE });
    expect(res.status).toBe(404);
    expect(await read(res)).toEqual({ ok: false, error: "upload_missing" });
  });

  it("a stored file that is not a picture answers failed without saving", async () => {
    const storage = getStorage();
    await storage.saveUpload(ORIGINAL, new Uint8Array([1, 2, 3, 4]), meta({ protected: true }));
    const before = await uploadCount();
    const res = await call({ uploadId: ORIGINAL, ...SIZE });
    expect(res.status).toBe(422);
    expect(await read(res)).toEqual({ ok: false, error: "failed" });
    expect(await uploadCount()).toBe(before);
  });

  it("bounds the sizes like the order schema, and rejects a malformed id or body", async () => {
    const bad = [
      { uploadId: ORIGINAL, widthUm: 0, heightUm: 1000 },
      { uploadId: ORIGINAL, widthUm: 400_001, heightUm: 1000 },
      { uploadId: ORIGINAL, widthUm: 1000.5, heightUm: 1000 },
      { uploadId: ORIGINAL, widthUm: "1000", heightUm: 1000 },
      { uploadId: "../x", widthUm: 1000, heightUm: 1000 },
      { widthUm: 1000, heightUm: 1000 },
    ];
    for (const b of bad) {
      const res = await call(b);
      expect(res.status).toBe(400);
      expect(await read(res)).toEqual({ ok: false, error: "invalid_request" });
    }
  });

  it("refuses a non-JSON request (415) and a foreign origin (403)", async () => {
    expect((await call({ uploadId: ORIGINAL, ...SIZE }, { headers: { "content-type": "text/plain" } })).status).toBe(415);
    expect((await call({ uploadId: ORIGINAL, ...SIZE }, { headers: { origin: "https://evil.example" } })).status).toBe(403);
  });

  it("is limited per IP: 30 an hour, then 429 with Retry-After", async () => {
    const ip = nextIp();
    for (let i = 0; i < 30; i++) expect((await call({ uploadId: "nothere-aaaaaaaaaaaaaaaa", ...SIZE }, { ip })).status).toBe(404);
    const res = await call({ uploadId: "nothere-aaaaaaaaaaaaaaaa", ...SIZE }, { ip });
    expect(res.status).toBe(429);
    expect(await read(res)).toEqual({ ok: false, error: "rate_limited" });
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});
