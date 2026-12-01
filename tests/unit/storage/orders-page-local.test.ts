import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalStorage } from "@/lib/storage/local";
import type { OrderRecord } from "@/lib/types";
import { makeOrder } from "../accounting/fixtures";

const tmp = () => mkdtempSync(path.join(tmpdir(), "ep-orders-page-"));

function order(id: string, createdAt: string, over: Partial<OrderRecord> = {}): OrderRecord {
  return { ...makeOrder({ id, createdAt }), ...over };
}
const withCustomer = (c: Partial<OrderRecord["customer"]>): Partial<OrderRecord> => ({
  customer: { ...makeOrder({ createdAt: "2026-12-01T00:00:00.000Z" }).customer, ...c },
});

async function seeded() {
  const s = new LocalStorage(tmp());
  const rows = [
    order("order-aaaa-0001", "2026-12-01T10:00:00.000Z", { displayNo: "EP-261201-AAAA", ...withCustomer({ name: "أحمد علي" }) }),
    order("order-aaaa-0002", "2026-12-01T10:00:00.000Z", { displayNo: "EP-261201-BBBB", status: "done", notified: { telegram: "sent" }, ...withCustomer({ name: "سارة", governorate: "البصرة", phone: "9647812345678" }) }),
    order("order-aaaa-0003", "2026-12-01T10:00:00.000Z", { displayNo: "EP-261201-CCCC", status: "printing", ...withCustomer({ name: "علي حسن" }) }),
    order("order-aaaa-0004", "2026-11-30T10:00:00.000Z", { displayNo: "EP-261130-DDDD", notified: { telegram: "failed" }, ...withCustomer({ name: "أحمد" }) }),
    order("order-aaaa-0005", "2026-11-29T10:00:00.000Z", { displayNo: "EP-261129-EEEE", status: "cancelled", ...withCustomer({ name: "ليلى" }) }),
  ];
  rows[4].price = { ...rows[4].price, material: "plastic" };
  for (const o of rows) await s.saveOrder(o);
  return s;
}

const ids = (r: { rows: OrderRecord[] }) => r.rows.map((o) => o.orderId);

describe("LocalStorage.listOrdersPage", () => {
  it("newest first, equal created_at ties broken by order id descending", async () => {
    const s = await seeded();
    expect(ids(await s.listOrdersPage({ limit: 10, offset: 0 }))).toEqual([
      "order-aaaa-0003",
      "order-aaaa-0002",
      "order-aaaa-0001",
      "order-aaaa-0004",
      "order-aaaa-0005",
    ]);
  });

  it("paging is stable over a tie and total counts every match", async () => {
    const s = await seeded();
    const p1 = await s.listOrdersPage({ limit: 2, offset: 0 });
    const p2 = await s.listOrdersPage({ limit: 2, offset: 2 });
    const p3 = await s.listOrdersPage({ limit: 2, offset: 4 });
    expect([p1.total, p2.total, p3.total]).toEqual([5, 5, 5]);
    expect([...ids(p1), ...ids(p2), ...ids(p3)]).toEqual([
      "order-aaaa-0003",
      "order-aaaa-0002",
      "order-aaaa-0001",
      "order-aaaa-0004",
      "order-aaaa-0005",
    ]);
  });

  it("a page past the end is empty with the exact total; limit 0 is the count only", async () => {
    const s = await seeded();
    expect(await s.listOrdersPage({ limit: 10, offset: 50 })).toEqual({ rows: [], total: 5 });
    expect(await s.listOrdersPage({ limit: 0, offset: 0, status: "new" })).toEqual({ rows: [], total: 2 });
  });

  it("an empty store is an empty page", async () => {
    expect(await new LocalStorage(tmp()).listOrdersPage({ limit: 12, offset: 0 })).toEqual({ rows: [], total: 0 });
  });

  it("search finds Arabic variants, order numbers in any digit script, and phones in any form", async () => {
    const s = await seeded();
    expect(ids(await s.listOrdersPage({ limit: 10, offset: 0, search: "احمد" }))).toEqual(["order-aaaa-0001", "order-aaaa-0004"]);
    expect(ids(await s.listOrdersPage({ limit: 10, offset: 0, search: "على" }))).toEqual(["order-aaaa-0003", "order-aaaa-0001"]);
    expect(ids(await s.listOrdersPage({ limit: 10, offset: 0, search: "٢٦١١٣٠" }))).toEqual(["order-aaaa-0004"]);
    expect(ids(await s.listOrdersPage({ limit: 10, offset: 0, search: "ep-261201-bbbb" }))).toEqual(["order-aaaa-0002"]);
    expect(ids(await s.listOrdersPage({ limit: 10, offset: 0, search: "0781" }))).toEqual(["order-aaaa-0002"]);
    expect(ids(await s.listOrdersPage({ limit: 10, offset: 0, search: "+964 781 2345" }))).toEqual(["order-aaaa-0002"]);
    expect(ids(await s.listOrdersPage({ limit: 10, offset: 0, search: "٠٧٨١" }))).toEqual(["order-aaaa-0002"]);
  });

  it("filters combine with AND", async () => {
    const s = await seeded();
    expect(ids(await s.listOrdersPage({ limit: 10, offset: 0, status: "done" }))).toEqual(["order-aaaa-0002"]);
    expect(ids(await s.listOrdersPage({ limit: 10, offset: 0, material: "plastic" }))).toEqual(["order-aaaa-0005"]);
    expect(ids(await s.listOrdersPage({ limit: 10, offset: 0, governorate: "البصرة" }))).toEqual(["order-aaaa-0002"]);
    expect(ids(await s.listOrdersPage({ limit: 10, offset: 0, telegram: "sent" }))).toEqual(["order-aaaa-0002"]);
    expect((await s.listOrdersPage({ limit: 10, offset: 0, telegram: "unsent" })).total).toBe(4);
    expect(
      ids(await s.listOrdersPage({ limit: 10, offset: 0, since: "2026-12-01T00:00:00.000Z", until: "2026-12-02T00:00:00.000Z", status: "printing" })),
    ).toEqual(["order-aaaa-0003"]);
    expect(ids(await s.listOrdersPage({ limit: 10, offset: 0, search: "احمد", status: "done" }))).toEqual([]);
  });

  it("an order with a null telegram value counts as unsent", async () => {
    const s = new LocalStorage(tmp());
    await s.saveOrder({ ...order("order-aaaa-0009", "2026-12-01T10:00:00.000Z"), notified: {} } as unknown as OrderRecord);
    expect((await s.listOrdersPage({ limit: 10, offset: 0, telegram: "unsent" })).total).toBe(1);
    expect((await s.listOrdersPage({ limit: 10, offset: 0, telegram: "sent" })).total).toBe(0);
  });

  it("an invalid value is no rows, never an error and never the whole list", async () => {
    const s = await seeded();
    for (const f of [{ status: "x" }, { material: "x" }, { governorate: "x" }, { telegram: "x" }, { since: "x" }, { search: "" }, { search: "???" }, { search: ".*" }]) {
      expect(await s.listOrdersPage({ limit: 10, offset: 0, ...(f as object) }), JSON.stringify(f)).toEqual({ rows: [], total: 0 });
    }
  });

  it("hostile search text matches nothing it should not", async () => {
    const s = await seeded();
    for (const h of ["a,b", "(", '"', "\\", "*", "%", "😀", "\ud800", "x".repeat(300)]) {
      const r = await s.listOrdersPage({ limit: 10, offset: 0, search: h });
      expect(r.total, h).toBe(0);
    }
  });
});
