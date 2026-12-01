import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SupabaseStorage } from "@/lib/storage/supabase";

const BASE = "https://proj.supabase.co";
const KEY = "test-secret-key-not-real";
const phone = (n: number) => `964770${String(n).padStart(7, "0")}`;
const P1 = phone(1);

type Call = { url: string; init: RequestInit & { headers: Record<string, string> } };
let calls: Call[];
let queue: Response[];

const json = (v: unknown, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });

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
const param = (c: Call, name: string) => new URL(c.url).searchParams.get(name);

const leadRow = (n: number, extra: Record<string, unknown> = {}) => ({
  phone: phone(n),
  first_at: "2026-12-01T08:00:00+00:00",
  last_at: "2026-12-01T10:00:00+00:00",
  designs: 1,
  blocked: false,
  blocked_at: null,
  ai_lead_ips: [],
  ...extra,
});

describe("SupabaseStorage aiListAllLeads", () => {
  it("embeds the ips, stable order, no cap notice", async () => {
    queue.push(
      json([
        leadRow(1, {
          ai_lead_ips: [
            { phone: P1, ip_key: "ka", ip: "192.0.2.1", first_at: "2026-12-01T08:00:00+00:00", last_at: "2026-12-01T08:30:00+00:00", count: 1 },
            { phone: P1, ip_key: "kb", ip: "192.0.2.2", first_at: "2026-12-01T09:00:00+00:00", last_at: "2026-12-01T10:00:00+00:00", count: 2 },
          ],
        }),
      ]),
      json([]),
    );
    const r = await store().aiListAllLeads!(5000);
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain("/rest/v1/ai_leads?select=*,ai_lead_ips(*)");
    expect(calls[0].url).toContain("order=last_at.desc,phone.asc");
    expect(r.capped).toBe(false);
    expect(r.leads).toHaveLength(1);
    expect(r.leads[0].ips.map((i) => i.ipKey)).toEqual(["kb", "ka"]);
  });

  it("pages past 1000 rows, never duplicates a phone, and reports the cap when more existed", async () => {
    const page1 = Array.from({ length: 1000 }, (_, i) => leadRow(i));
    const page2 = Array.from({ length: 1000 }, (_, i) => leadRow(1000 + i));
    const page3 = [leadRow(2000)];
    queue.push(json(page1), json(page2), json(page3));
    const r = await store().aiListAllLeads!(2000);
    expect(r.leads).toHaveLength(2000);
    expect(r.capped).toBe(true);
    expect(new Set(r.leads.map((l) => l.phone)).size).toBe(2000);
    expect(calls).toHaveLength(3);
    expect(calls.map((c) => param(c, "offset"))).toEqual(["0", "1000", "2000"]);
    // the last page asks only for the one row past the cap
    expect(param(calls[2], "limit")).toBe("1");
  });

  it("exactly max rows is not capped", async () => {
    queue.push(json(Array.from({ length: 3 }, (_, i) => leadRow(i))), json([]));
    const r = await store().aiListAllLeads!(3);
    expect(r.leads).toHaveLength(3);
    expect(r.capped).toBe(false);
  });

  it("a server cap below the page size does not end the read early", async () => {
    queue.push(
      json(Array.from({ length: 400 }, (_, i) => leadRow(i))),
      json(Array.from({ length: 400 }, (_, i) => leadRow(400 + i))),
      json([]),
    );
    const r = await store().aiListAllLeads!(5000);
    expect(r.leads).toHaveLength(800);
    expect(param(calls[1], "offset")).toBe("400");
  });

  it("max below 1 is empty without a request", async () => {
    expect(await store().aiListAllLeads!(0)).toEqual({ leads: [], capped: false });
    expect(calls).toHaveLength(0);
  });

  it("a failure throws without the response body or a phone in the text", async () => {
    queue.push(json({ code: "PGRST205", message: `no table ${P1}` }, 404));
    const err = await store().aiListAllLeads!(10).catch((e: Error) => e);
    expect((err as Error).message).toBe("[supabase] ai_leads all -> 404 PGRST205");
    expect((err as Error).message).not.toContain(P1);
  });
});

describe("SupabaseStorage aiPhoneDays", () => {
  it("reads phone and day of customer designs with a phone and aggregates them", async () => {
    queue.push(
      json([
        { phone: P1, day: "2026-12-01" },
        { phone: P1, day: "2026-12-01" },
        { phone: P1, day: "2026-12-02" },
        { phone: phone(2), day: "2026-12-02" },
        { phone: null, day: "2026-12-02" },
      ]),
      json([]),
    );
    const r = await store().aiPhoneDays!("2026-11-26");
    expect(new URL(calls[0].url).pathname).toBe("/rest/v1/ai_generations");
    expect(param(calls[0], "select")).toBe("phone,day");
    expect(param(calls[0], "phone")).toBe("not.is.null");
    expect(param(calls[0], "staff_id")).toBe("is.null");
    expect(param(calls[0], "day")).toBe("gte.2026-11-26");
    expect(r).toEqual([
      { phone: P1, day: "2026-12-01", count: 2 },
      { phone: P1, day: "2026-12-02", count: 1 },
      { phone: phone(2), day: "2026-12-02", count: 1 },
    ]);
  });

  it("pages until an empty page, advancing by the rows received", async () => {
    const full = Array.from({ length: 1000 }, () => ({ phone: P1, day: "2026-12-01" }));
    queue.push(json(full), json([{ phone: P1, day: "2026-12-02" }]), json([]));
    const r = await store().aiPhoneDays!("2026-11-26");
    expect(calls).toHaveLength(3);
    expect(param(calls[1], "offset")).toBe("1000");
    expect(param(calls[2], "offset")).toBe("1001");
    expect(r).toEqual([
      { phone: P1, day: "2026-12-01", count: 1000 },
      { phone: P1, day: "2026-12-02", count: 1 },
    ]);
  });

  it("an invalid day never reaches the network; a missing column throws a sanitised error", async () => {
    await expect(store().aiPhoneDays!("2026-1-1")).rejects.toThrow(/Invalid day/);
    expect(calls).toHaveLength(0);
    queue.push(json({ code: "42703", message: `column staff_id ${P1}` }, 400));
    const err = await store().aiPhoneDays!("2026-12-01").catch((e: Error) => e);
    expect((err as Error).message).toBe("[supabase] ai_generations phone days -> 400 42703");
  });
});
