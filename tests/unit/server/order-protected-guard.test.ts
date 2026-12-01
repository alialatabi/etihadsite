/**
 * POST /api/orders, phone-gate guard (spec 2026-12-01 section 6): a PROTECTED AI generation (a customer's: the browser holds
 * only a watermarked preview) may be ordered only with uploadId === aiUploadId, or with an upload whose meta.derivedFrom is
 * aiUploadId (the server-side stretch). Anything else is 409 design_expired. A generation made before the deploy has no
 * `protected` meta and is unaffected. Same mocks as orders-route.test.ts: normalising and the PDF are stubbed.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "@/config/defaults";
import { builder } from "@/content/ar";
import type { OrderResponse, StoredFileMeta } from "@/lib/types";
import { setupEnv } from "./helpers";

const normaliseArtwork = vi.fn();
const buildSheetPdf = vi.fn();
const buildMulti = vi.fn();
const notifyShop = vi.fn();

vi.mock("@/lib/design/normalise.server", async (orig) => ({
  ...(await orig<typeof import("@/lib/design/normalise.server")>()),
  normaliseArtwork: (...a: unknown[]) => normaliseArtwork(...a),
}));
vi.mock("@/lib/pdf/build-sheet", () => ({ buildSheetPdf: (...a: unknown[]) => buildSheetPdf(...a) }));
vi.mock("@/lib/pdf/build-multi-sheet", () => ({ buildMultiSheetPdf: (...a: unknown[]) => buildMulti(...a) }));
vi.mock("@/lib/notify", () => ({ notifyShop: (...a: unknown[]) => notifyShop(...a) }));
// Multi-design orders are switched off on the site (MULTI_DESIGN_ENABLED = false); the multi test turns them on.
const multiSwitch = vi.hoisted(() => ({ on: false }));
vi.mock("@/config/defaults", async (orig) => {
  const real = await orig<typeof import("@/config/defaults")>();
  return {
    ...real,
    get MULTI_DESIGN_ENABLED() {
      return multiSwitch.on;
    },
  };
});
import { POST } from "@/app/api/orders/route";
import { getStorage } from "@/lib/storage";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const GEN = "gen-protected-aaaaaaaa"; // the protected AI generation
const OLD_GEN = "gen-predeploy-aaaaaaa"; // a generation from before the deploy: no `protected` meta
const OTHER_GEN = "gen-other-aaaaaaaaaaa";
const DERIVED = "derived-aaaaaaaaaaaaaa"; // stretched from GEN
const DERIVED_OTHER = "derived-bbbbbbbbbbbbbb"; // stretched from OTHER_GEN
const PLAIN = "plain-upload-aaaaaaaaa"; // an ordinary upload (nothing derived)

const meta = (extra: Partial<StoredFileMeta> = {}): StoredFileMeta => ({
  mime: "image/png",
  originalName: "x.png",
  bytes: PNG.length,
  createdAt: new Date().toISOString(),
  ...extra,
});

function body(over: Record<string, unknown> = {}) {
  return {
    orderId: "order-guard-aaaaaaaaaa",
    uploadId: GEN,
    aiUploadId: GEN,
    spec: { shape: "circle", widthUm: 30000, heightUm: 30000 },
    material: "paper",
    sheets: 20,
    customer: { name: "علي", phone: "07701234567", governorate: "بغداد", district: "الكرادة", landmark: "قرب الجسر" },
    ...over,
  };
}

let ipSeq = 0;
function call(b: unknown) {
  return POST(
    new Request("http://localhost/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `7.7.${Math.floor(ipSeq / 250)}.${(ipSeq++ % 250) + 1}` },
      body: JSON.stringify(b),
    }),
  );
}
const json = async (res: Response) => (await res.json()) as OrderResponse;

const artwork = {
  kind: "raster",
  bytes: PNG,
  mime: "image/png",
  pxWidth: 354,
  pxHeight: 354,
  hasAlpha: true,
  effectiveDpi: 300,
};

let markOrdered: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  setupEnv();
  multiSwitch.on = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
  normaliseArtwork.mockReset().mockResolvedValue({ ok: true, kind: "png", pxWidth: 900, pxHeight: 900, artwork });
  buildSheetPdf.mockReset().mockResolvedValue({ bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]), report: {} });
  buildMulti.mockReset().mockResolvedValue({ bytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]), report: {} });
  notifyShop.mockReset().mockResolvedValue({ telegram: "sent" });
  const storage = getStorage();
  markOrdered = vi.fn().mockResolvedValue(undefined);
  storage.aiMarkOrdered = markOrdered as never;
  await storage.saveUpload(GEN, PNG, meta({ protected: true, originalName: "ai-design.png" }));
  await storage.saveUpload(OLD_GEN, PNG, meta({ originalName: "ai-design.png" }));
  await storage.saveUpload(OTHER_GEN, PNG, meta({ protected: true }));
  await storage.saveUpload(DERIVED, PNG, meta({ protected: true, derivedFrom: GEN, originalName: "ai-stretch.png" }));
  await storage.saveUpload(DERIVED_OTHER, PNG, meta({ protected: true, derivedFrom: OTHER_GEN }));
  await storage.saveUpload(PLAIN, PNG, meta({ originalName: "logo.png" }));
  await storage.saveSettings({ ...DEFAULT_SETTINGS, whatsapp: "9647709999999", pricesPublished: true });
});

/** The refusal: 409 design_expired with the AI error text, before anything is normalised, built or saved. */
async function expectExpired(res: Response) {
  expect(res.status).toBe(409);
  const r = await json(res);
  expect(r).toEqual({ ok: false, error: "design_expired", message: builder.ai.errors.design_expired });
  expect(normaliseArtwork).not.toHaveBeenCalled();
  expect(buildSheetPdf).not.toHaveBeenCalled();
  expect(buildMulti).not.toHaveBeenCalled();
  expect(await getStorage().getOrder("order-guard-aaaaaaaaaa")).toBeNull();
  expect(notifyShop).not.toHaveBeenCalled();
}

describe("POST /api/orders: protected AI design guard", () => {
  it("the generation's own file (uploadId === aiUploadId) is ordered as before", async () => {
    const res = await call(body());
    expect(res.status).toBe(200);
    expect((await json(res)).ok).toBe(true);
    expect(normaliseArtwork).toHaveBeenCalledTimes(1);
    expect(markOrdered).toHaveBeenCalledWith(GEN, expect.any(String));
  });

  it("the server-side stretched copy (meta.derivedFrom === aiUploadId) is ordered, and the generation is marked ordered", async () => {
    const res = await call(body({ uploadId: DERIVED }));
    expect(res.status).toBe(200);
    expect((await json(res)).ok).toBe(true);
    expect(markOrdered).toHaveBeenCalledWith(GEN, expect.any(String));
  });

  it("an ordinary upload named with a protected aiUploadId is 409 design_expired", async () => {
    await expectExpired(await call(body({ uploadId: PLAIN })));
  });

  it("a copy derived from ANOTHER generation is 409 design_expired", async () => {
    await expectExpired(await call(body({ uploadId: DERIVED_OTHER })));
    expect(markOrdered).not.toHaveBeenCalled();
  });

  it("another protected generation's own file is 409 design_expired", async () => {
    await expectExpired(await call(body({ uploadId: OTHER_GEN })));
  });

  it("an upload that does not exist is 409 design_expired (never printed from anything else)", async () => {
    await expectExpired(await call(body({ uploadId: "missing-aaaaaaaaaaaaaaa" })));
  });

  it("a generation from before the deploy (no protected meta) is unaffected, whatever the uploadId", async () => {
    for (const uploadId of [OLD_GEN, PLAIN, DERIVED_OTHER]) {
      normaliseArtwork.mockClear();
      const res = await call(body({ aiUploadId: OLD_GEN, uploadId, orderId: `order-old-${uploadId}` }));
      expect(res.status).toBe(200);
      expect((await json(res)).ok).toBe(true);
    }
  });

  it("an aiUploadId whose upload is gone, or no aiUploadId at all, is unaffected", async () => {
    const gone = await call(body({ aiUploadId: "gone-aaaaaaaaaaaaaaaaaa", uploadId: PLAIN, orderId: "order-gone-aaaaaaaaaaa" }));
    expect(gone.status).toBe(200);
    const none = await call(body({ aiUploadId: undefined, uploadId: PLAIN, orderId: "order-none-aaaaaaaaaaa" }));
    expect(none.status).toBe(200);
  });

  it("the guard does not change the other errors: a bad phone is still invalid_phone first", async () => {
    const res = await call(body({ uploadId: PLAIN, customer: { ...body().customer, phone: "123456" } }));
    expect(res.status).toBe(400);
    expect((await json(res)) as { error?: string }).toMatchObject({ ok: false, error: "invalid_phone" });
  });

  it("multi-design orders carry the same main upload and aiUploadId, so the same rule applies", async () => {
    multiSwitch.on = true;
    const second = "second-aaaaaaaaaaaaaaaa";
    await getStorage().saveUpload(second, PNG, meta());
    const designs = (main: string) => [
      { uploadId: main, widthUm: 30000, heightUm: 30000 },
      { uploadId: second, widthUm: 25000, heightUm: 25000 },
    ];
    const multi = (main: string) => body({ uploadId: main, stickers: 3000, sheets: undefined, designs: designs(main) });

    await expectExpired(await call(multi(PLAIN)));
    normaliseArtwork.mockClear();
    const ok = await call(multi(DERIVED));
    expect(ok.status).toBe(200);
    expect((await json(ok)).ok).toBe(true);
  });
});
