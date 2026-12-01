import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SupabaseStorage } from "@/lib/storage/supabase";
import type { AiGenerationRecord } from "@/lib/types";

const BASE = "https://proj.supabase.co";
const KEY = "test-secret-key-not-real";
const P1 = "9647701234567";

type Call = { url: string; init: RequestInit & { headers: Record<string, string> } };

let calls: Call[];
let queue: Response[];

const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
const empty = (status = 200) => new Response(status === 204 ? null : "", { status });

beforeEach(() => {
  calls = [];
  queue = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: Call["init"]) => {
      calls.push({ url, init });
      const next = queue.shift();
      if (!next) throw new Error(`unexpected fetch ${url}`);
      return next;
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const store = () => new SupabaseStorage(`${BASE}/`, KEY);
const body = (c: Call) => JSON.parse(c.init.body as string) as Record<string, unknown>;

const GEN: AiGenerationRecord = {
  id: "gen_abcdefgh",
  createdAt: "2026-12-01T09:30:00.000Z",
  day: "2026-12-01",
  ip: "185.23.4.5",
  ipKey: "a1b2c3",
  shape: "rect",
  corners: "sharp",
  widthUm: 60_000,
  heightUm: 40_000,
  idea: "قهوة",
  lines: [],
  hasRefs: false,
  model: "gpt-image",
  uploadId: "up_abcdefgh",
  orderId: null,
  instructions: "خط عريض",
};

describe("SupabaseStorage phone on ai_generations", () => {
  it("POSTs phone only when set and maps it back", async () => {
    queue.push(empty(), empty());
    await store().aiRecordGeneration(GEN);
    await store().aiRecordGeneration({ ...GEN, phone: P1 });
    expect(Object.keys(body(calls[0]))).not.toContain("phone");
    expect(body(calls[1]).phone).toBe(P1);
  });

  it("an unknown phone column names itself: only phone is dropped, instructions survive", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    queue.push(json({ code: "PGRST204", message: "Could not find the 'phone' column of 'ai_generations' in the schema cache" }, 400), empty());
    await store().aiRecordGeneration({ ...GEN, phone: P1 });
    expect(calls).toHaveLength(2);
    expect(Object.keys(body(calls[1]))).not.toContain("phone");
    expect(body(calls[1]).instructions).toBe("خط عريض");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("an unnamed unknown column strips all optional columns", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    queue.push(json({ code: "42703", message: "column does not exist" }, 400), empty());
    await store().aiRecordGeneration({ ...GEN, phone: P1, staffId: "st_abcdefgh" });
    const keys = Object.keys(body(calls[1]));
    expect(keys).not.toContain("phone");
    expect(keys).not.toContain("instructions");
    expect(keys).not.toContain("staff_id");
  });

  it("a failure on a row with a phone never echoes the response body", async () => {
    queue.push(json({ code: "23514", message: `Failing row contains (${P1})` }, 400));
    const err = await store().aiRecordGeneration({ ...GEN, phone: P1 }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/ai_generations -> 400 23514/);
    expect((err as Error).message).not.toContain(P1);
  });

  it("rowToGeneration reads phone", async () => {
    queue.push(
      json([{ id: "gen_abcdefgh", created_at: "2026-12-01T09:30:00+00:00", day: "2026-12-01", ip: "", ip_key: "k", shape: "rect", corners: "sharp", width_um: 1, height_um: 1, idea: "", lines: [], has_refs: false, model: "m", upload_id: "up_abcdefgh", order_id: null, phone: P1 }]),
    );
    expect((await store().aiGetGeneration("up_abcdefgh"))!.phone).toBe(P1);
  });

  it("aiSetGenerationPhone PATCHes by upload id; invalid input never reaches the network", async () => {
    queue.push(empty(204));
    await store().aiSetGenerationPhone!("up_abcdefgh", P1);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${BASE}/rest/v1/ai_generations?upload_id=eq.up_abcdefgh`);
    expect(calls[0].init.method).toBe("PATCH");
    expect(body(calls[0])).toEqual({ phone: P1 });
    await store().aiSetGenerationPhone!("../x", P1);
    await store().aiSetGenerationPhone!("up_abcdefgh", "123");
    expect(calls).toHaveLength(1);
  });

  it("aiSetGenerationPhone throws a sanitised error when the column is missing", async () => {
    queue.push(json({ code: "PGRST204", message: `column phone ${P1}` }, 400));
    const err = await store().aiSetGenerationPhone!("up_abcdefgh", P1).catch((e: Error) => e);
    expect((err as Error).message).toBe("[supabase] ai_generations.phone -> 400 PGRST204");
  });

  it("the designs list filters by phone and searches phone digits", async () => {
    queue.push(json([], 200), json([], 200));
    await store().aiListGenerations({ limit: 10, offset: 0, phone: P1 });
    expect(calls[0].url).toContain(`&phone=eq.${P1}`);
    await store().aiListGenerations({ limit: 10, offset: 0, search: { text: "0770 123", orderIds: [] } });
    expect(decodeURIComponent(calls[1].url)).toContain('phone.like."*770123*"');
  });
});

describe("SupabaseStorage leads", () => {
  it("aiTouchLead calls rpc ai_touch_lead", async () => {
    queue.push(empty(204));
    await store().aiTouchLead!(P1, "1.2.3.4", "kk", true);
    expect(calls[0].url).toBe(`${BASE}/rest/v1/rpc/ai_touch_lead`);
    expect(calls[0].init.method).toBe("POST");
    expect(calls[0].init.headers.apikey).toBe(KEY);
    expect(body(calls[0])).toEqual({ p_phone: P1, p_ip: "1.2.3.4", p_ip_key: "kk", p_design: true });
  });

  it("aiTouchLead refuses an invalid phone without a request", async () => {
    await expect(store().aiTouchLead!("0770", "1.2.3.4", "kk", true)).rejects.toThrow(/invalid phone/);
    expect(calls).toHaveLength(0);
  });

  it("a missing rpc surfaces as a thrown error with no phone in it", async () => {
    queue.push(json({ code: "PGRST202", message: `no function for ${P1}` }, 404));
    const err = await store().aiTouchLead!(P1, "1.2.3.4", "kk", false).catch((e: Error) => e);
    expect((err as Error).message).toBe("[supabase] rpc ai_touch_lead -> 404 PGRST202");
  });

  it("aiListLeads embeds the ips, maps columns and sorts the ips newest first", async () => {
    queue.push(
      json([
        {
          phone: P1,
          first_at: "2026-12-01T08:00:00+00:00",
          last_at: "2026-12-01T10:00:00+00:00",
          designs: 3,
          blocked: true,
          blocked_at: "2026-12-01T11:00:00+00:00",
          ai_lead_ips: [
            { phone: P1, ip_key: "ka", ip: "1.1.1.1", first_at: "2026-12-01T08:00:00+00:00", last_at: "2026-12-01T08:30:00+00:00", count: 1 },
            { phone: P1, ip_key: "kb", ip: "2.2.2.2", first_at: "2026-12-01T09:00:00+00:00", last_at: "2026-12-01T10:00:00+00:00", count: 2 },
          ],
        },
      ]),
    );
    const leads = await store().aiListLeads!({ limit: 50 });
    expect(calls[0].url).toBe(`${BASE}/rest/v1/ai_leads?select=*,ai_lead_ips(*)&order=last_at.desc,phone.asc&limit=50`);
    expect(leads).toEqual([
      {
        phone: P1,
        firstAt: "2026-12-01T08:00:00+00:00",
        lastAt: "2026-12-01T10:00:00+00:00",
        designs: 3,
        blocked: true,
        blockedAt: "2026-12-01T11:00:00+00:00",
        ips: [
          { ipKey: "kb", ip: "2.2.2.2", firstAt: "2026-12-01T09:00:00+00:00", lastAt: "2026-12-01T10:00:00+00:00", count: 2 },
          { ipKey: "ka", ip: "1.1.1.1", firstAt: "2026-12-01T08:00:00+00:00", lastAt: "2026-12-01T08:30:00+00:00", count: 1 },
        ],
      },
    ]);
  });

  it("aiListLeads: capped limit, digit search, non-phone search is empty without a request", async () => {
    queue.push(json([]), json([]));
    await store().aiListLeads!({ limit: 100_000 });
    expect(calls[0].url).toContain("&limit=500");
    await store().aiListLeads!({ limit: 20, search: "0770 123" });
    expect(calls[1].url).toContain("&phone=like.*770123*");
    expect(await store().aiListLeads!({ limit: 20, search: "قطة" })).toEqual([]);
    expect(await store().aiListLeads!({ limit: 0 })).toEqual([]);
    expect(calls).toHaveLength(2);
  });

  it("aiListLeads throws when the table is missing (the admin page shows not-ready)", async () => {
    queue.push(json({ code: "PGRST205", message: "no table" }, 404));
    await expect(store().aiListLeads!({ limit: 10 })).rejects.toThrow(/ai_leads list -> 404 PGRST205/);
  });

  it("aiGetLead: invalid phone is null without a request; none found is null", async () => {
    expect(await store().aiGetLead!("nope")).toBeNull();
    expect(calls).toHaveLength(0);
    queue.push(json([]));
    expect(await store().aiGetLead!(P1)).toBeNull();
    expect(calls[0].url).toContain(`phone=eq.${P1}&limit=1`);
  });

  it("aiSetLeadBlocked upserts only the block columns", async () => {
    queue.push(empty(201), empty(201));
    await store().aiSetLeadBlocked!(P1, true);
    expect(calls[0].url).toBe(`${BASE}/rest/v1/ai_leads?on_conflict=phone`);
    expect(calls[0].init.headers.Prefer).toBe("resolution=merge-duplicates,return=minimal");
    expect(body(calls[0])).toMatchObject({ phone: P1, blocked: true });
    expect(typeof body(calls[0]).blocked_at).toBe("string");
    await store().aiSetLeadBlocked!(P1, false);
    expect(body(calls[1])).toEqual({ phone: P1, blocked: false, blocked_at: null });
    await expect(store().aiSetLeadBlocked!("x", true)).rejects.toThrow();
  });

  it("aiIsPhoneBlocked: true / false / no row / invalid phone / missing table", async () => {
    queue.push(json([{ blocked: true }]), json([{ blocked: false }]), json([]));
    expect(await store().aiIsPhoneBlocked!(P1)).toBe(true);
    expect(await store().aiIsPhoneBlocked!(P1)).toBe(false);
    expect(await store().aiIsPhoneBlocked!(P1)).toBe(false);
    expect(await store().aiIsPhoneBlocked!("x")).toBe(false);
    expect(calls).toHaveLength(3);
    queue.push(json({ code: "PGRST205" }, 404));
    await expect(store().aiIsPhoneBlocked!(P1)).rejects.toThrow(/404 PGRST205/);
  });
});
