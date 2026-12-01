import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  LEAD_PHONE_RE,
  generationFilterQuery,
  matchesGenerationFilter,
  phoneDigitsOf,
  resolveGenerationFilter,
} from "@/lib/storage/generation-filter";
import { LocalStorage } from "@/lib/storage/local";
import type { AiGenerationRecord } from "@/lib/types";

const tmp = () => mkdtempSync(path.join(tmpdir(), "ep-leads-"));
const P1 = "9647701234567";
const P2 = "9647809876543";

function gen(id: string, createdAt: string, over: Partial<AiGenerationRecord> = {}): AiGenerationRecord {
  return {
    id,
    createdAt,
    day: createdAt.slice(0, 10),
    ip: "185.23.4.5",
    ipKey: "k1",
    shape: "circle",
    corners: "rounded",
    widthUm: 50_000,
    heightUm: 50_000,
    idea: "قطة",
    lines: [],
    hasRefs: false,
    model: "gpt-image",
    uploadId: `up_${id}_xxxxx`,
    orderId: null,
    ...over,
  };
}

describe("LocalStorage leads", () => {
  it("aiTouchLead creates the lead, counts designs, and keeps one row per ip key", async () => {
    const s = new LocalStorage(tmp());
    await s.aiTouchLead!(P1, "1.1.1.1", "ka", false);
    await s.aiTouchLead!(P1, "1.1.1.1", "ka", true);
    await s.aiTouchLead!(P1, "2.2.2.2", "kb", true);
    const lead = await s.aiGetLead!(P1);
    expect(lead).toMatchObject({ phone: P1, designs: 2, blocked: false, blockedAt: null });
    expect(lead!.ips).toHaveLength(2);
    expect(lead!.ips.find((i) => i.ipKey === "ka")).toMatchObject({ ip: "1.1.1.1", count: 2 });
    expect(lead!.ips.find((i) => i.ipKey === "kb")).toMatchObject({ ip: "2.2.2.2", count: 1 });
  });

  it("an empty ip key skips the ip row (TRUST_PROXY=0)", async () => {
    const s = new LocalStorage(tmp());
    await s.aiTouchLead!(P1, "", "", true);
    const lead = await s.aiGetLead!(P1);
    expect(lead).toMatchObject({ designs: 1, ips: [] });
  });

  it("an invalid phone is refused and nothing is stored", async () => {
    const s = new LocalStorage(tmp());
    await expect(s.aiTouchLead!("0770 123", "1.1.1.1", "ka", true)).rejects.toThrow();
    expect(await s.aiGetLead!("0770 123")).toBeNull();
    expect(await s.aiListLeads!({ limit: 10 })).toEqual([]);
  });

  it("block / unblock; a phone with no lead row is created blocked", async () => {
    const s = new LocalStorage(tmp());
    expect(await s.aiIsPhoneBlocked!(P1)).toBe(false);
    await s.aiSetLeadBlocked!(P1, true);
    expect(await s.aiIsPhoneBlocked!(P1)).toBe(true);
    expect((await s.aiGetLead!(P1))!.blockedAt).toEqual(expect.any(String));
    // a later design keeps the block and the counters
    await s.aiTouchLead!(P1, "1.1.1.1", "ka", true);
    expect(await s.aiGetLead!(P1)).toMatchObject({ blocked: true, designs: 1 });
    await s.aiSetLeadBlocked!(P1, false);
    expect(await s.aiIsPhoneBlocked!(P1)).toBe(false);
    expect((await s.aiGetLead!(P1))!.blockedAt).toBeNull();
    // never blocks by IP: the ip row is still there
    expect((await s.aiGetLead!(P1))!.ips).toHaveLength(1);
    await expect(s.aiSetLeadBlocked!("bad", true)).rejects.toThrow();
    expect(await s.aiIsPhoneBlocked!("bad")).toBe(false);
  });

  it("aiListLeads: newest activity first, ips newest first, limit, phone-digit search", async () => {
    const s = new LocalStorage(tmp());
    await s.aiTouchLead!(P1, "1.1.1.1", "ka", true);
    await new Promise((r) => setTimeout(r, 5));
    await s.aiTouchLead!(P2, "3.3.3.3", "kc", true);
    await new Promise((r) => setTimeout(r, 5));
    await s.aiTouchLead!(P1, "2.2.2.2", "kb", false);
    const all = await s.aiListLeads!({ limit: 10 });
    expect(all.map((l) => l.phone)).toEqual([P1, P2]);
    expect(all[0].ips.map((i) => i.ipKey)).toEqual(["kb", "ka"]);
    expect(await s.aiListLeads!({ limit: 1 })).toHaveLength(1);
    expect(await s.aiListLeads!({ limit: 0 })).toEqual([]);
    expect((await s.aiListLeads!({ limit: 10, search: "0780 987" })).map((l) => l.phone)).toEqual([P2]);
    expect((await s.aiListLeads!({ limit: 10, search: "+964 770" })).map((l) => l.phone)).toEqual([P1]);
    expect((await s.aiListLeads!({ limit: 10, search: "٠٧٨٠٩٨٧" })).map((l) => l.phone)).toEqual([P2]);
    // not a phone search / too few digits: no rows
    expect(await s.aiListLeads!({ limit: 10, search: "قطة" })).toEqual([]);
    expect(await s.aiListLeads!({ limit: 10, search: "07" })).toEqual([]);
  });

  it("an unreadable leads file throws and is never overwritten", async () => {
    const root = tmp();
    mkdirSync(path.join(root, "ai"), { recursive: true });
    writeFileSync(path.join(root, "ai", "leads.json"), "{not json");
    const s = new LocalStorage(root);
    await expect(s.aiTouchLead!(P1, "1.1.1.1", "ka", true)).rejects.toThrow(/unreadable/);
    expect(readFileSync(path.join(root, "ai", "leads.json"), "utf8")).toBe("{not json");
  });

  it("aiSetGenerationPhone sets the phone by upload id; unknown id / invalid input is a no-op", async () => {
    const s = new LocalStorage(tmp());
    const g = gen("g1", "2026-12-01T09:00:00.000Z");
    await s.aiRecordGeneration(g);
    await s.aiSetGenerationPhone!(g.uploadId, P1);
    expect((await s.aiGetGeneration(g.uploadId))!.phone).toBe(P1);
    await s.aiSetGenerationPhone!("up_unknown_xxxxx", P2);
    await s.aiSetGenerationPhone!(g.uploadId, "123");
    await s.aiSetGenerationPhone!("../x", P2);
    expect((await s.aiGetGeneration(g.uploadId))!.phone).toBe(P1);
  });

  it("aiListGenerations filters by exact phone and finds phone digits in the search", async () => {
    const s = new LocalStorage(tmp());
    await s.aiRecordGeneration(gen("g1", "2026-12-01T09:00:00.000Z", { phone: P1 }));
    await s.aiRecordGeneration(gen("g2", "2026-12-01T10:00:00.000Z", { phone: P2 }));
    await s.aiRecordGeneration(gen("g3", "2026-12-01T11:00:00.000Z"));
    const ids = async (f: object) => (await s.aiListGenerations({ limit: 10, offset: 0, ...f })).rows.map((r) => r.id);
    expect(await ids({ phone: P1 })).toEqual(["g1"]);
    expect(await ids({ phone: "123" })).toEqual([]);
    expect(await ids({ search: { text: "0780 9876", orderIds: [] } })).toEqual(["g2"]);
    expect(await ids({ search: { text: "770123", orderIds: [] } })).toEqual(["g1"]);
    expect(await ids({ search: { text: "قطة", orderIds: [] } })).toEqual(["g3", "g2", "g1"]);
  });
});

describe("generation filter: phone", () => {
  it("LEAD_PHONE_RE is 964 + 10 digits", () => {
    expect(LEAD_PHONE_RE.test(P1)).toBe(true);
    expect(LEAD_PHONE_RE.test("9647701234")).toBe(false);
    expect(LEAD_PHONE_RE.test("+9647701234567")).toBe(false);
  });

  it("phoneDigitsOf strips the country prefix, normalises digits and ignores text", () => {
    expect(phoneDigitsOf("0770 123")).toBe("770123");
    expect(phoneDigitsOf("+964 770 123")).toBe("770123");
    expect(phoneDigitsOf("00964770123")).toBe("770123");
    expect(phoneDigitsOf("٠٧٧٠١٢٣")).toBe("770123");
    expect(phoneDigitsOf("۰۷۷۰۱۲۳")).toBe("770123");
    expect(phoneDigitsOf("077")).toBe("");
    expect(phoneDigitsOf("077", 2)).toBe("77");
    expect(phoneDigitsOf("abc 770123")).toBe("");
    expect(phoneDigitsOf(undefined)).toBe("");
  });

  it("resolve: exact phone is validated; an invalid one is no rows", () => {
    expect(resolveGenerationFilter({ phone: P1 })).toEqual({ phone: P1 });
    expect(resolveGenerationFilter({ phone: "0770" })).toBeNull();
    expect(resolveGenerationFilter({ phone: 5 as unknown as string })).toBeNull();
  });

  it("query: eq on phone, and phone digits join the or() clause", () => {
    expect(generationFilterQuery(resolveGenerationFilter({ phone: P1 })!)).toBe(`&phone=eq.${P1}`);
    const q = generationFilterQuery(resolveGenerationFilter({ search: { text: "0770 123", orderIds: ["ord_abcdefgh"] } })!);
    const or = decodeURIComponent(q.replace("&or=", ""));
    expect(or).toContain('phone.like."*770123*"');
    expect(or).toContain("idea.ilike.");
    expect(or).toContain('order_id.in.("ord_abcdefgh")');
    const text = generationFilterQuery(resolveGenerationFilter({ search: { text: "قطة", orderIds: [] } })!);
    expect(decodeURIComponent(text)).not.toContain("phone.like");
  });

  it("matches in memory like the query does", () => {
    const g = gen("g1", "2026-12-01T09:00:00.000Z", { phone: P1 });
    expect(matchesGenerationFilter(g, resolveGenerationFilter({ phone: P1 })!)).toBe(true);
    expect(matchesGenerationFilter(g, resolveGenerationFilter({ phone: P2 })!)).toBe(false);
    expect(matchesGenerationFilter({ ...g, phone: null }, resolveGenerationFilter({ phone: P1 })!)).toBe(false);
  });
});
