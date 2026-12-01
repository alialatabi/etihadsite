import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AiGenerationRecord } from "@/lib/types";
import { setupEnv } from "./helpers";

const reportError = vi.fn();
vi.mock("@/lib/monitoring/report", () => ({ reportError: (...a: unknown[]) => reportError(...a) }));

/** The storage the route sees; each test builds it. */
let fake: Record<string, unknown> = {};
vi.mock("@/lib/storage", () => ({ getStorage: () => fake }));

import { POST } from "@/app/api/design/lead/route";
import { aiIpKey, aiLimitAddress } from "@/lib/ai/ip";

const PHONE = "07701234567";
const E164 = "9647701234567";
const GEN_ID = "gen-aaaaaaaaaaaaaaaaaa";

let ipSeq = 0;
const nextIp = () => `10.7.${Math.floor(ipSeq / 250)}.${(ipSeq++ % 250) + 1}`;

function call(body: unknown, opts: { ip?: string; headers?: Record<string, string> } = {}) {
  return POST(
    new Request("http://localhost/api/design/lead", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": opts.ip ?? nextIp(), ...opts.headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}
const read = async (res: Response) => (await res.json()) as { ok: boolean; error?: string };

const gen = (over: Partial<AiGenerationRecord> = {}): AiGenerationRecord => ({
  id: "rec-1",
  createdAt: "2026-12-01T00:00:00.000Z",
  day: "2026-12-01",
  ip: "1.1.1.1",
  ipKey: "k",
  shape: "rect",
  corners: "sharp",
  widthUm: 50000,
  heightUm: 50000,
  idea: "x",
  lines: [],
  hasRefs: false,
  model: "m",
  uploadId: GEN_ID,
  orderId: null,
  ...over,
});

let touch: ReturnType<typeof vi.fn>;
let setPhone: ReturnType<typeof vi.fn>;
let getGen: ReturnType<typeof vi.fn>;

beforeEach(() => {
  setupEnv();
  reportError.mockReset();
  touch = vi.fn().mockResolvedValue(undefined);
  setPhone = vi.fn().mockResolvedValue(undefined);
  getGen = vi.fn().mockResolvedValue(gen());
  fake = { aiTouchLead: touch, aiSetGenerationPhone: setPhone, aiGetGeneration: getGen };
});

describe("POST /api/design/lead", () => {
  it("stores the lead with the caller's IP and key, and links the design when it is a customer's with no phone", async () => {
    const ip = nextIp();
    const res = await call({ phone: PHONE, uploadId: GEN_ID }, { ip });
    expect(res.status).toBe(200);
    expect(await read(res)).toEqual({ ok: true });
    expect(getGen).toHaveBeenCalledWith(GEN_ID);
    expect(setPhone).toHaveBeenCalledWith(GEN_ID, E164);
    // design = true: the design counts for the lead; the IP key is the one /api/design/generate uses.
    expect(touch).toHaveBeenCalledTimes(1);
    expect(touch).toHaveBeenCalledWith(E164, ip, aiIpKey(aiLimitAddress(ip)), true);
  });

  it("without an uploadId it only touches the lead (design = false)", async () => {
    const ip = nextIp();
    const res = await call({ phone: "+964 770 123 4567" }, { ip });
    expect(await read(res)).toEqual({ ok: true });
    expect(getGen).not.toHaveBeenCalled();
    expect(setPhone).not.toHaveBeenCalled();
    expect(touch).toHaveBeenCalledWith(E164, ip, aiIpKey(aiLimitAddress(ip)), false);
  });

  it("does not link a staff design, a design that already has a phone, a missing one, or a malformed id", async () => {
    for (const row of [gen({ staffId: "s1" }), gen({ phone: "9647709999999" }), null]) {
      getGen.mockResolvedValueOnce(row);
      setPhone.mockClear();
      touch.mockClear();
      const res = await call({ phone: PHONE, uploadId: GEN_ID });
      expect((await read(res)).ok).toBe(true);
      expect(setPhone).not.toHaveBeenCalled();
      expect(touch).toHaveBeenCalledWith(E164, expect.any(String), expect.any(String), false);
    }
    getGen.mockClear();
    const res = await call({ phone: PHONE, uploadId: "../../etc/passwd" });
    expect((await read(res)).ok).toBe(true);
    expect(getGen).not.toHaveBeenCalled();
  });

  it("an invalid phone is 400 invalid_phone and stores nothing", async () => {
    for (const phone of ["123", "06001234567", "", "abc"]) {
      const res = await call({ phone, uploadId: GEN_ID });
      expect(res.status).toBe(400);
      expect(await read(res)).toEqual({ ok: false, error: "invalid_phone" });
    }
    expect(touch).not.toHaveBeenCalled();
    expect(setPhone).not.toHaveBeenCalled();
  });

  it("a bad body is invalid_request", async () => {
    for (const body of [{}, { phone: 7701234567 }, "not json", { phone: "x".repeat(41) }]) {
      const res = await call(body);
      expect(res.status).toBe(400);
      expect(await read(res)).toEqual({ ok: false, error: "invalid_request" });
    }
    expect(touch).not.toHaveBeenCalled();
  });

  it("refuses a non-JSON request (415) and a foreign origin (403) before reading anything", async () => {
    const plain = await call({ phone: PHONE }, { headers: { "content-type": "text/plain" } });
    expect(plain.status).toBe(415);
    const foreign = await call({ phone: PHONE }, { headers: { origin: "https://evil.example" } });
    expect(foreign.status).toBe(403);
    const same = await call({ phone: PHONE }, { headers: { origin: "http://localhost" } });
    expect(same.status).toBe(200);
    expect(touch).toHaveBeenCalledTimes(1);
  });

  it("is limited per IP: 20 in 10 minutes, then 429 with Retry-After, before the body is read", async () => {
    const ip = nextIp();
    for (let i = 0; i < 20; i++) expect((await call({ phone: PHONE }, { ip })).status).toBe(200);
    const res = await call({ phone: PHONE }, { ip });
    expect(res.status).toBe(429);
    expect(await read(res)).toEqual({ ok: false, error: "rate_limited" });
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    // another address is not affected
    expect((await call({ phone: PHONE })).status).toBe(200);
  });

  it("any storage failure still answers ok, and the phone never reaches reportError", async () => {
    getGen.mockRejectedValue(new Error(`PostgREST echoed ${E164} and ${PHONE}`));
    touch.mockRejectedValue(new Error(`rpc failed for ${E164}`));
    const res = await call({ phone: PHONE, uploadId: GEN_ID });
    expect(res.status).toBe(200);
    expect(await read(res)).toEqual({ ok: true });
    expect(reportError).toHaveBeenCalled();
    const sent = JSON.stringify(reportError.mock.calls.map(([e, ctx]) => [(e as Error).message, ctx]));
    expect(sent).not.toContain("770");
    expect(sent).not.toContain("964");
  });

  it("a storage that cannot even be opened, or that has none of the lead methods (migration not applied), still answers ok", async () => {
    fake = {};
    expect(await read(await call({ phone: PHONE, uploadId: GEN_ID }))).toEqual({ ok: true });
    expect(reportError).not.toHaveBeenCalled();
    fake = new Proxy({}, { get: () => { throw new Error("storage misconfigured"); } });
    expect(await read(await call({ phone: PHONE }))).toEqual({ ok: true });
    expect(reportError).toHaveBeenCalledTimes(1);
  });

  it("a failing link still touches the lead, as a non-design", async () => {
    setPhone.mockRejectedValue(new Error("boom"));
    const ip = nextIp();
    const res = await call({ phone: PHONE, uploadId: GEN_ID }, { ip });
    expect((await read(res)).ok).toBe(true);
    expect(touch).toHaveBeenCalledWith(E164, ip, aiIpKey(aiLimitAddress(ip)), false);
  });
});
