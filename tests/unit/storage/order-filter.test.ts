import { describe, expect, it } from "vitest";
import {
  ORDER_SEARCH_PHONE_MIN_DIGITS,
  matchesOrderFilter,
  orderFilterQuery,
  resolveOrderFilter,
  searchPattern,
} from "@/lib/storage/order-filter";
import type { OrderRecord } from "@/lib/types";
import { makeOrder } from "../accounting/fixtures";

const re = (p: string) => new RegExp(p, "ius");
const hits = (query: string, stored: string) => re(searchPattern(query)).test(stored);

describe("searchPattern: variants", () => {
  it("alef, heh/teh-marbuta, yeh/alef-maqsura and waw/hamza-on-waw are interchangeable", () => {
    expect(hits("احمد", "أحمد")).toBe(true);
    expect(hits("أحمد", "احمد")).toBe(true);
    expect(hits("إيمان", "ايمان")).toBe(true);
    expect(hits("فاطمه", "فاطمة")).toBe(true);
    expect(hits("علي", "على")).toBe(true);
    expect(hits("مؤمن", "مومن")).toBe(true);
  });

  it("tatweel and tashkeel in the query are dropped", () => {
    expect(searchPattern("أَحْمَد")).toBe(searchPattern("أحمد"));
    expect(searchPattern("احـمـد")).toBe(searchPattern("احمد"));
  });

  it("every digit matches its Western, Arabic-Indic and Persian form", () => {
    expect(searchPattern("5")).toBe("[5٥۵]");
    for (const stored of ["EP-261201-ABCD", "EP-٢٦١٢٠١-ABCD", "EP-۲۶۱۲۰۱-ABCD"]) {
      expect(hits("٢٦١٢٠١", stored)).toBe(true);
      expect(hits("261201", stored)).toBe(true);
      expect(hits("ep-۲۶۱۲", stored)).toBe(true);
    }
    expect(hits("261299", "EP-261201-ABCD")).toBe(false);
  });

  it("is case-insensitive for Latin letters and unanchored", () => {
    expect(hits("abcd", "EP-261201-ABCD")).toBe(true);
    expect(hits("zzz", "EP-261201-ABCD")).toBe(false);
  });

  it("a run of spaces matches any run of spaces", () => {
    expect(searchPattern("علي   حسن")).toBe(searchPattern("علي حسن"));
    expect(searchPattern("a  b")).toBe("a +b");
    expect(hits("علي حسن", "علي   حسن")).toBe(true);
  });
});

describe("searchPattern: hostile input", () => {
  const FORBIDDEN = /[,()"'\\*%&#=?|^${}<>;:/]/;
  const hostile = [
    "a,b",
    "(a)",
    '"a"',
    "a'b",
    "a\\b",
    "a*b",
    "a%b",
    "a|b",
    "a.b+c?d",
    "^a$",
    "a{1,2}",
    "[a-z]",
    "a);drop table orders;--",
    "or=(x)",
    "a&b#c=d",
    "😀 a 😀",
    "a\ud800b",
    "a\udc00b",
    "a\u0000b\u001fc",
    "ا".repeat(150),
    "a b".repeat(80),
  ];

  it("no metacharacter, quote, comma, parenthesis or backslash can reach the pattern; it always compiles", () => {
    for (const h of hostile) {
      const p = searchPattern(h);
      expect(p, h).not.toMatch(FORBIDDEN);
      // `+` only ever follows a space; `[` only opens a class made of plain letters or digits.
      expect(p.replace(/ \+/g, ""), h).not.toContain("+");
      expect(p.replace(/\[[^\][]+\]/g, ""), h).not.toMatch(/[[\]]/);
      expect(() => re(p), h).not.toThrow();
      expect(() => encodeURIComponent(p), h).not.toThrow();
    }
  });

  it("a character that is not a letter, digit, space or dash becomes a one-character wildcard (per code point)", () => {
    expect(searchPattern("a😀b")).toBe("a.b");
    expect(searchPattern("a,b")).toBe("a.b");
    expect(searchPattern("a\ud800b")).toBe("a +b"); // a lone surrogate is first turned into a space
    expect(searchPattern("a-b")).toBe("a-b");
  });

  it("text with no letter and no digit matches nothing (the wildcard never stands alone)", () => {
    for (const t of ["", "   ", "???", ".*", "%%", "ـ", "َ", "-", "😀", "\ud800"]) expect(searchPattern(t), t).toBe("");
  });

  it("cannot widen the filter", () => {
    // nothing but punctuation has no pattern at all (resolveOrderFilter then answers "no rows")
    for (const t of [".*", "%", "("]) expect(searchPattern(t)).toBe("");
    expect(hits("a|أ", "xx")).toBe(false);
    expect(hits("a|أ", "a|أ")).toBe(true); // the one-character wildcard still matches the literal
    expect(hits("a.b", "axb")).toBe(true); // documented: `.` is the one-character wildcard, nothing more
  });

  it("is cut at 100 characters (code points)", () => {
    expect(searchPattern("ا".repeat(150))).toBe(searchPattern("ا".repeat(100)));
    // the only letter is past the cut: what is left has no letter or digit, so nothing matches
    expect(searchPattern("😀".repeat(100) + "a")).toBe("");
  });
});

describe("resolveOrderFilter", () => {
  it("an empty filter is an empty resolved filter", () => {
    expect(resolveOrderFilter({})).toEqual({});
  });

  it("every invalid value is null (no rows, no request)", () => {
    const bad: unknown[] = [
      { status: "bogus" },
      { status: 1 },
      { material: "glass" },
      { governorate: "المريخ" },
      { governorate: "بغداد&or=(a)" },
      { telegram: "maybe" },
      { since: "yesterday" },
      { since: "2026-12-01" }, // no time or zone
      { until: "2026-12-01T00:00:00" }, // no zone
      { search: "" },
      { search: "   " },
      { search: "ـــ" },
      { search: "???" },
      { search: 5 },
      { search: null },
    ];
    for (const f of bad) expect(resolveOrderFilter(f as never), JSON.stringify(f)).toBeNull();
  });

  it("valid values pass; a search resolves to a pattern and the phone digits", () => {
    const r = resolveOrderFilter({
      status: "printing",
      material: "plastic",
      governorate: "بغداد",
      telegram: "unsent",
      since: "2026-11-30T21:00:00.000Z",
      until: "2026-12-01T21:00:00.000Z",
      search: "احمد",
    });
    expect(r).toMatchObject({ status: "printing", material: "plastic", governorate: "بغداد", telegram: "unsent" });
    expect(r?.since?.toISOString()).toBe("2026-11-30T21:00:00.000Z");
    expect(r?.until?.toISOString()).toBe("2026-12-01T21:00:00.000Z");
    expect(r?.search).toEqual({ pattern: searchPattern("احمد"), phoneDigits: "" });
  });

  it("phone-like text: 0770 / +964 770 / ٠٧٧٠ all search the same digits (the leading 0 does not eat the match)", () => {
    expect(ORDER_SEARCH_PHONE_MIN_DIGITS).toBe(3);
    for (const t of ["0770", "+964 770", "٠٧٧٠", "00964-770", "964770"]) {
      expect(resolveOrderFilter({ search: t })?.search?.phoneDigits, t).toBe("770");
    }
    expect(resolveOrderFilter({ search: "07" })?.search?.phoneDigits).toBe(""); // too short: no phone clause
    expect(resolveOrderFilter({ search: "أحمد 0770" })?.search?.phoneDigits).toBe(""); // not a phone-like text
  });
});

describe("orderFilterQuery (exact PostgREST parameters)", () => {
  const q = (f: Parameters<typeof resolveOrderFilter>[0]) => {
    const r = resolveOrderFilter(f);
    if (!r) throw new Error("null");
    return orderFilterQuery(r);
  };

  it("empty filter = empty string", () => {
    expect(q({})).toBe("");
  });

  it("status, material, governorate, telegram sent", () => {
    expect(q({ status: "new" })).toBe("&record->>status=eq.new");
    expect(q({ material: "paper" })).toBe("&record->price->>material=eq.paper");
    expect(q({ governorate: "ذي قار" })).toBe(`&record->customer->>governorate=eq.${encodeURIComponent("ذي قار")}`);
    expect(q({ telegram: "sent" })).toBe("&record->notified->>telegram=eq.sent");
  });

  it("telegram unsent keeps rows where the value is null (its own or=)", () => {
    expect(q({ telegram: "unsent" })).toBe(
      `&or=${encodeURIComponent("(record->notified->>telegram.is.null,record->notified->>telegram.neq.sent)")}`,
    );
  });

  it("dates are on created_at, half open", () => {
    expect(q({ since: "2026-11-30T21:00:00.000Z", until: "2026-12-01T21:00:00.000Z" })).toBe(
      "&created_at=gte.2026-11-30T21%3A00%3A00.000Z&created_at=lt.2026-12-01T21%3A00%3A00.000Z",
    );
  });

  it("a text search ORs name and display number with one shared pattern, as ONE percent-encoded value", () => {
    const p = searchPattern("احمد");
    expect(q({ search: "احمد" })).toBe(
      `&or=${encodeURIComponent(`(record->customer->>name.imatch."${p}",record->>displayNo.imatch."${p}")`)}`,
    );
  });

  it("a phone-like search adds the phone clause", () => {
    const p = searchPattern("0770");
    expect(q({ search: "0770" })).toBe(
      `&or=${encodeURIComponent(
        `(record->customer->>name.imatch."${p}",record->>displayNo.imatch."${p}",record->customer->>phone.like."*770*")`,
      )}`,
    );
  });

  it("search and telegram unsent are two separate or= parameters (they combine with AND)", () => {
    const s = q({ search: "احمد", telegram: "unsent" });
    expect(s.match(/&or=/g)).toHaveLength(2);
  });
});

describe("matchesOrderFilter", () => {
  const base = (over: Partial<OrderRecord> = {}): OrderRecord => ({
    ...makeOrder({ id: "order-0000-base", createdAt: "2026-12-01T09:00:00.000Z" }),
    displayNo: "EP-261201-ABCD",
    customer: { name: "أحمد علي", phone: "9647701234567", governorate: "بغداد", district: "د", landmark: "ل" },
    ...over,
  });
  const m = (o: OrderRecord, f: Parameters<typeof resolveOrderFilter>[0]) => {
    const r = resolveOrderFilter(f);
    return r ? matchesOrderFilter(o, r) : false;
  };

  it("search by name (variants), order number (Arabic digits) and phone", () => {
    const o = base();
    expect(m(o, { search: "احمد" })).toBe(true);
    expect(m(o, { search: "علي" })).toBe(true);
    expect(m(o, { search: "على" })).toBe(true);
    expect(m(o, { search: "٢٦١٢٠١" })).toBe(true);
    expect(m(o, { search: "abcd" })).toBe(true);
    expect(m(o, { search: "0770" })).toBe(true);
    expect(m(o, { search: "+964 770 123" })).toBe(true);
    expect(m(o, { search: "٠٧٧٠١٢٣" })).toBe(true);
    expect(m(o, { search: "0771" })).toBe(false);
    expect(m(o, { search: "حسن" })).toBe(false);
  });

  it("an order without a name is still found by number and phone, and never by a wildcard", () => {
    const o = base({ customer: { phone: "9647701234567", governorate: "بغداد", district: "د", landmark: "ل" } });
    expect(m(o, { search: "abcd" })).toBe(true);
    expect(m(o, { search: "احمد" })).toBe(false);
    expect(m(o, { search: ".*" })).toBe(false);
  });

  it("status, material, governorate", () => {
    const o = base();
    expect(m(o, { status: "new" })).toBe(true);
    expect(m(o, { status: "done" })).toBe(false);
    expect(m(o, { material: "paper" })).toBe(true);
    expect(m(o, { material: "plastic" })).toBe(false);
    expect(m(o, { governorate: "بغداد" })).toBe(true);
    expect(m(o, { governorate: "البصرة" })).toBe(false);
  });

  it("telegram: sent / unsent (failed, skipped and a missing value are unsent)", () => {
    const sent = base({ notified: { telegram: "sent" } });
    const failed = base({ notified: { telegram: "failed" } });
    const skipped = base({ notified: { telegram: "skipped" } });
    const missing = { ...base(), notified: undefined } as unknown as OrderRecord;
    expect([sent, failed, skipped, missing].map((o) => m(o, { telegram: "sent" }))).toEqual([true, false, false, false]);
    expect([sent, failed, skipped, missing].map((o) => m(o, { telegram: "unsent" }))).toEqual([false, true, true, true]);
  });

  it("dates: since inclusive, until exclusive", () => {
    const o = base();
    expect(m(o, { since: "2026-12-01T09:00:00.000Z" })).toBe(true);
    expect(m(o, { since: "2026-12-01T09:00:00.001Z" })).toBe(false);
    expect(m(o, { until: "2026-12-01T09:00:00.000Z" })).toBe(false);
    expect(m(o, { until: "2026-12-01T09:00:00.001Z" })).toBe(true);
  });

  it("an invalid filter matches nothing", () => {
    expect(m(base(), { status: "x" as never })).toBe(false);
  });
});
