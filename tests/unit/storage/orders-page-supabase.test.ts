import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { searchPattern } from "@/lib/storage/order-filter";
import { SupabaseStorage } from "@/lib/storage/supabase";
import { makeOrder } from "../accounting/fixtures";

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
const ORDERS = `${BASE}/rest/v1/orders?select=record&order=created_at.desc,order_id.desc`;
const rec = (id: string) => makeOrder({ id, createdAt: "2026-12-01T10:00:00.000Z" });

/** The decoded value of the n-th `or=` parameter of a request URL. */
function orParam(url: string, n = 0): string {
  const all = [...url.matchAll(/[?&]or=([^&]*)/g)];
  return decodeURIComponent(all[n][1]);
}

describe("SupabaseStorage.listOrdersPage", () => {
  it("one Range page with count=exact, newest first with an order_id tie-break, records unwrapped", async () => {
    const a = rec("order-aaaa-0001");
    queue.push(json([{ record: a }], 206, { "Content-Range": "12-12/13" }));
    const out = await store().listOrdersPage({ limit: 12, offset: 12 });
    expect(out).toEqual({ rows: [a], total: 13 });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(ORDERS);
    expect(calls[0].init.headers.Range).toBe("12-23");
    expect(calls[0].init.headers["Range-Unit"]).toBe("items");
    expect(calls[0].init.headers.Prefer).toBe("count=exact");
    expect(calls[0].init.headers.apikey).toBe(KEY);
    expect(calls[0].init.headers.Authorization).toBe(`Bearer ${KEY}`);
  });

  it("each filter becomes its own parameter", async () => {
    queue.push(json([], 200, { "Content-Range": "*/0" }));
    await store().listOrdersPage({
      limit: 12,
      offset: 0,
      status: "done",
      material: "plastic",
      governorate: "ذي قار",
      telegram: "sent",
      since: "2026-11-30T21:00:00.000Z",
      until: "2026-12-01T21:00:00.000Z",
    });
    expect(calls[0].url).toBe(
      `${ORDERS}&record->>status=eq.done&record->price->>material=eq.plastic` +
        `&record->customer->>governorate=eq.${encodeURIComponent("ذي قار")}&record->notified->>telegram=eq.sent` +
        "&created_at=gte.2026-11-30T21%3A00%3A00.000Z&created_at=lt.2026-12-01T21%3A00%3A00.000Z",
    );
  });

  it("the text search sends ONE encoded or= whose pattern is exactly searchPattern(text)", async () => {
    queue.push(json([], 200, { "Content-Range": "*/0" }));
    await store().listOrdersPage({ limit: 12, offset: 0, search: "احمد" });
    const p = searchPattern("احمد");
    expect(calls[0].url).toBe(
      `${ORDERS}&or=${encodeURIComponent(`(record->customer->>name.imatch."${p}",record->>displayNo.imatch."${p}")`)}`,
    );
    // nothing of the search leaves the encoded value: no raw comma, parenthesis, quote or bracket in the URL tail
    const tail = calls[0].url.slice(ORDERS.length);
    // (`*` stays raw: encodeURIComponent leaves it, and inside the quoted imatch value it is only the fixed marks repetition)
    expect(tail.slice(4)).not.toMatch(/[,"[\]\\+ ]/);
  });

  it("a phone-like search adds the phone clause (0770, +964 770, ٠٧٧٠ → the same digits)", async () => {
    for (const t of ["0770", "+964 770", "٠٧٧٠"]) {
      queue.push(json([], 200, { "Content-Range": "*/0" }));
      await store().listOrdersPage({ limit: 12, offset: 0, search: t });
    }
    for (const c of calls) expect(orParam(c.url)).toContain(`record->customer->>phone.like."964*770*"`);
  });

  it("telegram unsent is its own or=, separate from the search or= (two or= parameters = AND)", async () => {
    queue.push(json([], 200, { "Content-Range": "*/0" }));
    await store().listOrdersPage({ limit: 12, offset: 0, search: "احمد", telegram: "unsent" });
    const url = calls[0].url;
    expect(url.match(/[?&]or=/g)).toHaveLength(2);
    const ors = [orParam(url, 0), orParam(url, 1)];
    expect(ors).toContain("(record->notified->>telegram.is.null,record->notified->>telegram.neq.sent)");
    expect(ors.some((o) => o.includes("imatch"))).toBe(true);
    expect(ors.filter((o) => o.includes("telegram") && o.includes("imatch"))).toHaveLength(0);
  });

  it("a hostile search can not leave its or= value", async () => {
    for (const h of ["a,b)&status=eq.new", "x\\", '"; or=(', "a%26b", "😀a", "a\ud800b", "ا".repeat(150)]) {
      queue.push(json([], 200, { "Content-Range": "*/0" }));
      await store().listOrdersPage({ limit: 12, offset: 0, search: h });
    }
    for (const c of calls) {
      expect(c.url.match(/[?&]or=/g), c.url).toHaveLength(1);
      expect(c.url).not.toContain("status=eq.new");
      const tail = c.url.slice(ORDERS.length);
      expect(tail.startsWith("&or=")).toBe(true);
      expect(tail.slice(4)).not.toMatch(/[&=,"\\]/);
    }
  });

  it("a page past the end (416) is empty with the total from Content-Range, body released unread", async () => {
    const cancel = vi.fn(async () => {});
    const res = new Response("x", { status: 416, headers: { "Content-Range": "*/7" } });
    Object.defineProperty(res, "body", { value: { cancel } });
    queue.push(res);
    expect(await store().listOrdersPage({ limit: 12, offset: 120 })).toEqual({ rows: [], total: 7 });
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it("both the page and the count use the default 10 s timeout (a hung Supabase must not hold /admin for 30 s)", async () => {
    const spy = vi.spyOn(AbortSignal, "timeout");
    queue.push(json([], 200, { "Content-Range": "*/0" }), json([], 200, { "Content-Range": "*/0" }));
    await store().listOrdersPage({ limit: 12, offset: 0 });
    await store().listOrdersPage({ limit: 0, offset: 0 });
    expect(spy.mock.calls.map((c) => c[0])).toEqual([10_000, 10_000]);
  });

  it("limit 0 asks for no rows but keeps the exact total", async () => {
    queue.push(json([], 200, { "Content-Range": "*/12" }));
    expect(await store().listOrdersPage({ limit: 0, offset: 0, status: "new" })).toEqual({ rows: [], total: 12 });
    expect(calls[0].url).toBe(`${BASE}/rest/v1/orders?select=order_id&limit=0&record->>status=eq.new`);
    expect(calls[0].init.headers.Prefer).toBe("count=exact");
  });

  it("another HTTP failure throws (never a silent empty list)", async () => {
    queue.push(json({ message: "boom" }, 500));
    await expect(store().listOrdersPage({ limit: 12, offset: 0 })).rejects.toThrow(/orders -> 500/);
  });

  it("an invalid filter value is no rows and sends no request", async () => {
    const bad: object[] = [
      { status: "x" },
      { material: "x" },
      { governorate: "بغداد&or=(a)" },
      { telegram: "x" },
      { since: "x" },
      { until: "2026-12-01" },
      { search: "" },
      { search: "???" },
      { search: "ـ" },
    ];
    for (const f of bad) {
      expect(await store().listOrdersPage({ limit: 12, offset: 0, ...f } as never), JSON.stringify(f)).toEqual({ rows: [], total: 0 });
      expect(await store().listOrdersPage({ limit: 0, offset: 0, ...f } as never), JSON.stringify(f)).toEqual({ rows: [], total: 0 });
    }
    expect(calls).toHaveLength(0);
  });

  it("the worst-case request line is measured (100 alefs + every filter)", async () => {
    queue.push(json([], 200, { "Content-Range": "*/0" }));
    await store().listOrdersPage({
      limit: 12,
      offset: 0,
      search: "ا".repeat(100),
      status: "done",
      material: "plastic",
      governorate: "السليمانية",
      telegram: "unsent",
      since: "2026-11-30T21:00:00.000Z",
      until: "2026-12-01T21:00:00.000Z",
    });
    // Measured 7711 characters (2026-12-01): just under a common 8 KB request-line limit. A real search is a few
    // characters; this pins the worst case so a longer pattern or one more clause is noticed.
    expect(calls[0].url.length).toBeLessThan(8192);
  });
});
