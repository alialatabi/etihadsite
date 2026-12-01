import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SupabaseStorage } from "@/lib/storage/supabase";
import { filterUsesPhone, resolveGenerationFilter, withoutPhone } from "@/lib/storage/generation-filter";

/** The designs gallery before migration 20261201000000 (no ai_generations.phone) must keep working: fail open. */

const BASE = "https://proj.supabase.co";
const KEY = "test-secret-key-not-real";

type Call = { url: string; init: RequestInit & { headers: Record<string, string> } };

let calls: Call[];
let queue: Response[];

const json = (v: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", ...headers } });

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
const PGRST204 = () => json({ code: "PGRST204", message: "Could not find the 'phone' column of 'ai_generations' in the schema cache" }, 400);
const PG42703 = () => json({ code: "42703", message: "column ai_generations.phone does not exist" }, 400);

describe("withoutPhone / filterUsesPhone", () => {
  it("detects the phone clauses", () => {
    expect(filterUsesPhone(resolveGenerationFilter({ phone: "9647701234567" })!)).toBe(true);
    expect(filterUsesPhone(resolveGenerationFilter({ search: { text: "1234", orderIds: [] } })!)).toBe(true);
    expect(filterUsesPhone(resolveGenerationFilter({ search: { text: "قهوة", orderIds: [] } })!)).toBe(false);
    expect(filterUsesPhone(resolveGenerationFilter({ ipKey: "k" })!)).toBe(false);
  });

  it("an exact phone filter matches nothing; a digits search keeps its other clauses", () => {
    expect(withoutPhone(resolveGenerationFilter({ phone: "9647701234567" })!)).toBeNull();
    const r = withoutPhone(resolveGenerationFilter({ search: { text: "1234", orderIds: ["o_abcdefgh"] } })!);
    expect(r?.search).toEqual({ text: "1234", orderIds: ["o_abcdefgh"], phoneDigits: "" });
  });
});

describe("SupabaseStorage.aiListGenerations without the phone column", () => {
  it("a 4+ digit search retries once without the phone clause (PGRST204)", async () => {
    queue.push(PGRST204(), json([], 200, { "Content-Range": "*/0" }));
    const out = await store().aiListGenerations({ limit: 10, offset: 0, search: { text: "07701234567", orderIds: [] } });
    expect(out).toEqual({ rows: [], total: 0 });
    expect(calls).toHaveLength(2);
    expect(decodeURIComponent(calls[0].url)).toContain("phone.like.");
    expect(decodeURIComponent(calls[1].url)).not.toContain("phone.like.");
    expect(decodeURIComponent(calls[1].url)).toContain("idea.ilike.");
  });

  it("a numeric order search also retries (42703) and keeps the order clause", async () => {
    queue.push(PG42703(), json([], 200, { "Content-Range": "*/0" }));
    await store().aiListGenerations({ limit: 10, offset: 0, search: { text: "1234", orderIds: ["o_abcdefgh"] } });
    expect(calls).toHaveLength(2);
    expect(decodeURIComponent(calls[1].url)).toContain('order_id.in.("o_abcdefgh")');
    expect(decodeURIComponent(calls[1].url)).not.toContain("phone.like.");
  });

  it("the limit 0 (total only) request fails open the same way", async () => {
    queue.push(PGRST204(), json([], 200, { "Content-Range": "*/5" }));
    expect(await store().aiListGenerations({ limit: 0, offset: 0, search: { text: "1234", orderIds: [] } })).toEqual({ rows: [], total: 5 });
    expect(calls).toHaveLength(2);
  });

  it("a ?phone= filter on its own is an empty page (no row has a phone yet)", async () => {
    queue.push(PGRST204());
    expect(await store().aiListGenerations({ limit: 10, offset: 0, phone: "9647701234567" })).toEqual({ rows: [], total: 0 });
    expect(calls).toHaveLength(1);
  });

  it("other 400 answers and filters without phone still throw", async () => {
    queue.push(json({ code: "PGRST100", message: "bad" }, 400));
    await expect(store().aiListGenerations({ limit: 10, offset: 0, search: { text: "1234", orderIds: [] } })).rejects.toThrow();
    queue.push(PGRST204());
    await expect(store().aiListGenerations({ limit: 10, offset: 0, ipKey: "k" })).rejects.toThrow();
    expect(calls).toHaveLength(2);
  });
});
