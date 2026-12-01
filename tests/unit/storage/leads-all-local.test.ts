import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalStorage } from "@/lib/storage/local";
import type { AiGenerationRecord, AiLeadRecord } from "@/lib/types";

const tmp = () => mkdtempSync(path.join(tmpdir(), "ep-leads-all-"));
const phone = (n: number) => `964770${String(n).padStart(7, "0")}`;
const P1 = phone(1);
const P2 = phone(2);

function lead(p: string, lastAt: string, over: Partial<AiLeadRecord> = {}): AiLeadRecord {
  return { phone: p, firstAt: lastAt, lastAt, designs: 1, blocked: false, blockedAt: null, ips: [], ...over };
}

function seed(root: string, leads: AiLeadRecord[]) {
  mkdirSync(path.join(root, "ai"), { recursive: true });
  writeFileSync(path.join(root, "ai", "leads.json"), JSON.stringify(leads));
}

function gen(id: string, day: string, over: Partial<AiGenerationRecord> = {}): AiGenerationRecord {
  return {
    id,
    createdAt: `${day}T09:00:00.000Z`,
    day,
    ip: "192.0.2.5",
    ipKey: "k1",
    shape: "circle",
    corners: "rounded",
    widthUm: 50_000,
    heightUm: 50_000,
    idea: "x",
    lines: [],
    hasRefs: false,
    model: "m",
    uploadId: `up_${id}_xxxxx`,
    orderId: null,
    ...over,
  };
}

describe("LocalStorage aiListAllLeads", () => {
  it("lists newest activity first, ties by phone, with sorted ips and no cap notice", async () => {
    const root = tmp();
    seed(root, [
      lead(P2, "2026-12-01T10:00:00.000Z"),
      lead(P1, "2026-12-01T10:00:00.000Z", {
        ips: [
          { ipKey: "ka", ip: "192.0.2.1", firstAt: "2026-12-01T08:00:00.000Z", lastAt: "2026-12-01T08:30:00.000Z", count: 1 },
          { ipKey: "kb", ip: "192.0.2.2", firstAt: "2026-12-01T09:00:00.000Z", lastAt: "2026-12-01T10:00:00.000Z", count: 2 },
        ],
      }),
      lead(phone(3), "2026-12-02T10:00:00.000Z"),
    ]);
    const s = new LocalStorage(root);
    const r = await s.aiListAllLeads!(10);
    expect(r.capped).toBe(false);
    expect(r.leads.map((l) => l.phone)).toEqual([phone(3), P1, P2]);
    expect(r.leads[1].ips.map((i) => i.ipKey)).toEqual(["kb", "ka"]);
  });

  it("stops at max and says so only when more existed", async () => {
    const root = tmp();
    seed(root, [1, 2, 3].map((n) => lead(phone(n), `2026-12-0${n}T10:00:00.000Z`)));
    const s = new LocalStorage(root);
    const cut = await s.aiListAllLeads!(2);
    expect(cut.leads.map((l) => l.phone)).toEqual([phone(3), phone(2)]);
    expect(cut.capped).toBe(true);
    const exact = await s.aiListAllLeads!(3);
    expect(exact.leads).toHaveLength(3);
    expect(exact.capped).toBe(false);
  });

  it("is not limited to 500 like aiListLeads, and max below 1 is empty", async () => {
    const root = tmp();
    seed(root, Array.from({ length: 1200 }, (_, i) => lead(phone(i), "2026-12-01T10:00:00.000Z")));
    const s = new LocalStorage(root);
    expect((await s.aiListAllLeads!(5000)).leads).toHaveLength(1200);
    expect(await s.aiListAllLeads!(0)).toEqual({ leads: [], capped: false });
    expect(await s.aiListAllLeads!(Number.NaN)).toEqual({ leads: [], capped: false });
  });
});

describe("LocalStorage aiPhoneDays", () => {
  it("counts a phone's own customer designs per shop day since the day", async () => {
    const s = new LocalStorage(tmp());
    await s.aiRecordGeneration(gen("g1", "2026-12-01", { phone: P1 }));
    await s.aiRecordGeneration(gen("g2", "2026-12-01", { phone: P1 }));
    await s.aiRecordGeneration(gen("g3", "2026-12-02", { phone: P1 }));
    await s.aiRecordGeneration(gen("g4", "2026-12-02", { phone: P2 }));
    await s.aiRecordGeneration(gen("g5", "2026-11-20", { phone: P1 })); // before the window
    await s.aiRecordGeneration(gen("g6", "2026-12-02")); // no phone
    await s.aiRecordGeneration(gen("g7", "2026-12-02", { phone: P1, staffId: "st_abcdefgh" })); // staff
    await s.aiRecordGeneration(gen("g8", "2026-12-02", { phone: null }));
    expect(await s.aiPhoneDays!("2026-11-26")).toEqual([
      { phone: P1, day: "2026-12-01", count: 2 },
      { phone: P1, day: "2026-12-02", count: 1 },
      { phone: P2, day: "2026-12-02", count: 1 },
    ]);
  });

  it("uses the stored shop day, not the UTC date of createdAt", async () => {
    const s = new LocalStorage(tmp());
    // 22:30 UTC on 1 Dec is 01:30 on 2 Dec in Baghdad; the stored day says so.
    await s.aiRecordGeneration(gen("g1", "2026-12-02", { phone: P1, createdAt: "2026-12-01T22:30:00.000Z" }));
    expect(await s.aiPhoneDays!("2026-12-02")).toEqual([{ phone: P1, day: "2026-12-02", count: 1 }]);
    expect(await s.aiPhoneDays!("2026-12-03")).toEqual([]);
  });

  it("an invalid day throws", async () => {
    const s = new LocalStorage(tmp());
    await expect(s.aiPhoneDays!("yesterday")).rejects.toThrow(/Invalid day/);
  });
});
