import fs from 'node:fs';
import path from 'node:path';
import { test, expect, snap, ADMIN_PASSWORD } from './helpers';
import { admin } from '../../src/content/ar';
import { phonesList } from '../../src/content/ar/phones-list';
import type { AiGenerationRecord, AiLeadRecord } from '../../src/lib/types';

/**
 * /admin/designs/phones: heavy users first and red, search and filters in both views, block returning to the same list.
 * Seeds invented phones (964 7700099xxx) and documentation IPs straight into data-e2e/ai/{leads,generations}.json and
 * removes them afterwards. It seeds NO usage rows on purpose: those would eat the site-wide counter the AI specs rely on.
 * The heavy phone is heavy by the «3 different days» rule, which holds at any time of day.
 */
test.describe.configure({ mode: 'serial' });
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop only');
});

const AI_DIR = path.join(process.cwd(), 'data-e2e', 'ai');
const HEAVY = '9647700099001';
const NORMAL = '9647700099002';
const BLOCKED = '9647700099003';
const KEY_SHARED = '5e'.repeat(32);
const KEY_OWN = '6f'.repeat(32);
const KEY_V6 = '7a'.repeat(32);
const IS_FIXTURE = (phone: string | null | undefined) => typeof phone === 'string' && phone.startsWith('96477000990');

function shopDay(offset: number): string {
  const t = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
}

function readList<T>(name: string): T[] {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(AI_DIR, `${name}.json`), 'utf8')) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

/** Atomic like the server's own writes (tmp file + rename), so a concurrent reader never sees half a file. */
function writeList(name: string, list: unknown[]) {
  fs.mkdirSync(AI_DIR, { recursive: true });
  const file = path.join(AI_DIR, `${name}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
  fs.renameSync(tmp, file);
}

function removeFixtures() {
  writeList('leads', readList<AiLeadRecord>('leads').filter((l) => !IS_FIXTURE(l.phone)));
  writeList('generations', readList<AiGenerationRecord>('generations').filter((g) => !IS_FIXTURE(g.phone)));
}

function seed() {
  removeFixtures();
  const now = Date.now();
  const iso = (hoursAgo: number) => new Date(now - hoursAgo * 3_600_000).toISOString();
  const ip = (ipKey: string, text: string, hoursAgo: number, count = 1) => ({ ipKey, ip: text, firstAt: iso(hoursAgo + 48), lastAt: iso(hoursAgo), count });
  const lead = (phone: string, hoursAgo: number, ips: AiLeadRecord['ips'], over: Partial<AiLeadRecord> = {}): AiLeadRecord => ({
    phone,
    firstAt: iso(hoursAgo + 72),
    lastAt: iso(hoursAgo),
    designs: 3,
    blocked: false,
    blockedAt: null,
    ips,
    ...over,
  });
  const leads = [
    // The heavy one is the OLDEST row on purpose: only the heavy rule can put it first.
    lead(HEAVY, 30, [ip(KEY_SHARED, '192.0.2.77', 30, 2), ip(KEY_OWN, '198.51.100.8', 31)]),
    lead(NORMAL, 2, [ip(KEY_SHARED, '192.0.2.77', 2)], { designs: 1 }),
    lead(BLOCKED, 10, [ip(KEY_V6, '2001:db8::99', 10)], { blocked: true, blockedAt: iso(9) }),
  ];
  const gen = (n: number, phone: string, day: string): AiGenerationRecord => ({
    id: `gen_e2e${String(n).padStart(8, '0')}`,
    createdAt: `${day}T09:00:00.000Z`,
    day,
    ip: '192.0.2.77',
    ipKey: KEY_SHARED,
    shape: 'circle',
    corners: 'sharp',
    widthUm: 50_000,
    heightUm: 50_000,
    idea: 'e2e',
    lines: [],
    hasRefs: false,
    model: 'e2e',
    uploadId: `up_e2e${String(n).padStart(8, '0')}`,
    orderId: null,
    phone,
  });
  const gens = [gen(1, HEAVY, shopDay(-1)), gen(2, HEAVY, shopDay(-2)), gen(3, HEAVY, shopDay(-3)), gen(4, NORMAL, shopDay(-1))];
  writeList('leads', [...readList<AiLeadRecord>('leads'), ...leads]);
  writeList('generations', [...readList<AiGenerationRecord>('generations'), ...gens]);
}

// Seed and clean up in the desktop project only: the mobile project skips every test and must not touch the shared files.
test.beforeAll(({}, info) => {
  if (info.project.name === 'desktop') seed();
});
test.afterAll(({}, info) => {
  if (info.project.name === 'desktop') removeFixtures();
});

const SEARCH = '7700099'; // only the fixtures hold these digits

async function login(page: import('@playwright/test').Page) {
  await page.goto('/admin/login');
  await page.getByLabel(admin.login.password).fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: admin.login.submit }).click();
  await expect(page).toHaveURL(/\/admin\/?$/);
}

const noOverflow = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('phones page: the heavy user is first and red, the others are not', async ({ page }, info) => {
  await login(page);
  await page.goto(`/admin/designs/phones?q=${SEARCH}`);
  const cards = page.locator('article');
  await expect(cards).toHaveCount(3);

  // First by the heavy rule although it is the oldest row; red by the solid brand surface; not by colour alone.
  const first = cards.first();
  await expect(first).toHaveAttribute('data-heavy', 'true');
  await expect(first).toContainText('0770 009 9001');
  await expect(first.getByText(phonesList.heavyBadge, { exact: true })).toBeVisible();
  await expect(first).toHaveCSS('background-color', 'rgb(208, 28, 74)');
  // Its reason is said in words (3 different days).
  await expect(first).toContainText('3');
  for (const i of [1, 2]) {
    await expect(cards.nth(i)).not.toHaveAttribute('data-heavy', 'true');
    await expect(cards.nth(i)).not.toHaveCSS('background-color', 'rgb(208, 28, 74)');
  }
  // Its actions sit on the white inner panel.
  await expect(first.locator('[data-inner]')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  expect(await noOverflow(page)).toBe(true);
  await snap(page, info, 'phones-heavy');
});

test('phones page: search by phone and by IP, in both views, and the filters', async ({ page }) => {
  await login(page);
  const cards = page.locator('article');

  await page.goto('/admin/designs/phones');
  await page.getByRole('searchbox').fill('0770 009 9002');
  await page.getByRole('button', { name: admin.designs.filters.submit }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('0770 009 9002');

  // An IP fragment finds the two phones that share it; IPv6 and upper case work; «0» matches nothing.
  await page.goto('/admin/designs/phones?q=192.0.2.77');
  await expect(cards).toHaveCount(2);
  await page.goto('/admin/designs/phones?q=2001:DB8');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('0770 009 9003');
  await page.goto('/admin/designs/phones?q=0');
  await expect(cards).toHaveCount(0);
  await expect(page.getByText(phonesList.noResult)).toBeVisible();

  // IP view: the shared IP lists both its phones, and a phone search finds the IPs it used.
  await page.goto('/admin/designs/phones?view=ip&q=192.0.2.77');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('0770 009 9001');
  await expect(cards.first()).toContainText('0770 009 9002');
  await page.goto('/admin/designs/phones?view=ip&q=0770 009 9001');
  await expect(cards).toHaveCount(2);

  // Filters: blocked only, more than one IP.
  await page.goto(`/admin/designs/phones?q=${SEARCH}&state=blocked`);
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('0770 009 9003');
  await page.goto(`/admin/designs/phones?q=${SEARCH}&links=multi`);
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('0770 009 9001');
});

test('phones page: the IP view links to the phone view, and blocking a phone returns to the same list', async ({ page }, info) => {
  await login(page);
  await page.goto('/admin/designs/phones?view=ip&q=192.0.2.77');
  await expect(page.locator('article')).toHaveCount(1);
  await snap(page, info, 'phones-ip-view');
  expect(await noOverflow(page)).toBe(true);

  // A phone's link opens the phone view cut to that phone.
  await page.locator('article').first().getByRole('link', { name: '0770 009 9002' }).click();
  await expect(page).toHaveURL(/phone=9647700099002/);
  await expect(page.locator('article')).toHaveCount(1);

  // Block, come back to the same list, unblock.
  const url = page.url();
  await page.getByRole('button', { name: admin.designs.phones.blockPhone }).click();
  await expect(page.getByRole('button', { name: admin.designs.phones.unblockPhone })).toBeVisible();
  expect(page.url()).toBe(url);
  await page.getByRole('button', { name: admin.designs.phones.unblockPhone }).click();
  await expect(page.getByRole('button', { name: admin.designs.phones.blockPhone })).toBeVisible();
  expect(page.url()).toBe(url);
});

test('phones page: no sideways scroll on a phone-sized screen', async ({ page }, info) => {
  await login(page);
  await page.setViewportSize({ width: 360, height: 800 });
  for (const query of [`q=${SEARCH}`, `view=ip&q=${SEARCH}`, 'view=ip&q=2001:db8']) {
    await page.goto(`/admin/designs/phones?${query}`);
    await expect(page.locator('article').first()).toBeVisible();
    expect(await noOverflow(page)).toBe(true);
  }
  await page.goto(`/admin/designs/phones?q=${SEARCH}`);
  await snap(page, info, 'phones-heavy-360');
});
