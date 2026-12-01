import { test, expect, snap, newestOrder, ADMIN_PASSWORD, withLock } from './helpers';
import { admin, common, fill, order } from '../../src/content/ar';
import { ordersList } from '../../src/content/ar/orders-list';
import { whatsapp } from '../../src/content/ar/whatsapp';

// Needs at least one order in data-e2e (created by order-flow.spec.ts). That file sorts AFTER this one
// alphabetically, so on a clean data dir run `pnpm e2e order-flow` first (or run the suite twice).
test.beforeEach(({}, info) => {
  test.skip(info.project.name !== 'desktop', 'desktop only');
});

test('admin: auth, orders, detail, pdf, status, settings', async ({ page }, info) => {
  const { json } = newestOrder();
  const displayNo: string = json.displayNo;

  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin\/login/);
  await snap(page, info, 'admin-login');

  await page.getByLabel(admin.login.password).fill('wrong-password');
  await page.getByRole('button', { name: admin.login.submit }).click();
  await expect(page.getByText(admin.login.error)).toBeVisible();

  await page.getByLabel(admin.login.password).fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: admin.login.submit }).click();
  await expect(page).toHaveURL(/\/admin\/?$/);
  await expect(page.getByRole('link', { name: displayNo })).toBeVisible();
  await snap(page, info, 'admin-orders');

  // The list is cards: every action of the order is in its card. Exactly one link carries the order number.
  const card = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: displayNo }) });
  await expect(card).toHaveCount(1);
  await expect(card.getByRole('link', { name: displayNo })).toHaveCount(1);
  await expect(card.getByRole('link', { name: admin.orders.downloadPdf })).toBeVisible();
  await expect(card.getByRole('link', { name: admin.orders.downloadDesign })).toBeVisible();

  // Status from the card: stays on the list, the select follows the saved value, survives a reload, then is put back.
  const was = json.status as string;
  const to = was === 'done' ? 'cancelled' : 'done';
  const cardStatus = () => card.getByLabel(admin.detail.status, { exact: true });
  const changeFromCard = async (value: string) => {
    await cardStatus().selectOption(value);
    await card.getByRole('button', { name: admin.orders.changeStatus }).click();
    await expect(card.getByText(whatsapp.statusSaved)).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/?$/);
    await expect(cardStatus()).toHaveValue(value);
    await expect(card.getByRole('button', { name: admin.orders.changeStatus })).toBeDisabled();
  };
  await changeFromCard(to);
  await page.reload();
  await expect(cardStatus()).toHaveValue(to);
  await changeFromCard(was);

  // WhatsApp dialog: the chat without a message is always offered, and focus returns to the button on close.
  // (Only the links are checked: a click would leave for wa.me.)
  const send = card.getByRole('button', { name: whatsapp.send });
  await send.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(whatsapp.dialog.title)).toBeVisible();
  const bare = dialog.getByRole('link', { name: whatsapp.dialog.noMessage });
  await expect(bare).toHaveAttribute('href', `https://wa.me/${json.customer.phone}`);
  await expect(bare).toHaveAttribute('target', '_blank');
  await expect(bare).toHaveAttribute('rel', /noopener/);
  await dialog.getByRole('button', { name: whatsapp.dialog.close }).click();
  await expect(dialog).toHaveCount(0);
  await expect(send).toBeFocused();

  await page.getByRole('link', { name: displayNo }).click();
  // A card's heading holds the same number, so wait for the order page itself before looking for its heading.
  await expect(page).toHaveURL(/\/admin\/orders\/[^/]+$/);
  await expect(page.getByRole('heading', { name: displayNo })).toBeVisible();
  await snap(page, info, 'admin-detail');

  const href = await page.getByRole('link', { name: admin.orders.downloadPdf }).getAttribute('href');
  const res = await page.request.get(href!);
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('application/pdf');
  expect((await res.body()).subarray(0, 5).toString()).toBe('%PDF-');

  const setStatus = async (label: string) => {
    await page.getByRole('combobox', { name: admin.detail.status }).click();
    await page.getByRole('option', { name: label }).click();
    await page.getByRole('button', { name: admin.orders.changeStatus }).click();
    await expect(page.getByText(admin.detail.statusSaved)).toBeVisible();
  };
  // the order may already be "printing" from an earlier run: reset first so the change button is enabled
  if (json.status === 'printing' || (await page.getByRole('heading', { name: displayNo }).locator('..').getByText(order.status.printing).count()) > 0) {
    await setStatus(order.status.new);
  }
  await setStatus(order.status.printing);
  await snap(page, info, 'admin-detail-printing');

  await withLock(async () => {
  await page.goto('/admin/settings');
  const fee = page.getByLabel(admin.settings.deliveryFee);
  await expect(fee).toHaveValue('5000');
  await snap(page, info, 'admin-settings');
  await fee.fill('6000');
  await page.getByRole('button', { name: admin.settings.save, exact: true }).click();
  await expect(page.getByText(admin.settings.saved)).toBeVisible();
  await page.goto('/admin/settings');
  await expect(page.getByLabel(admin.settings.deliveryFee)).toHaveValue('6000');

  await page.getByLabel(admin.settings.deliveryFee).fill('5000');
  await page.getByRole('button', { name: admin.settings.save, exact: true }).click();
  await expect(page.getByText(admin.settings.saved)).toBeVisible();
  await page.goto('/admin/settings');
  await expect(page.getByLabel(admin.settings.deliveryFee)).toHaveValue('5000');

  // Margin round-trip: every shape's margin 3 → 8 mm (reflected on the public how-it-works page) → back to 3.
  const marginIds = ['#circleMargin', '#roundedMargin', '#sharpMargin', '#customMargin'];
  const save = async () => {
    await page.getByRole('button', { name: admin.settings.save, exact: true }).click();
    await expect(page.getByText(admin.settings.saved)).toBeVisible();
    await page.goto('/admin/settings');
  };
  for (const id of marginIds) await expect(page.locator(id)).toHaveValue('3');
  for (const id of marginIds) await page.locator(id).fill('8');
  await save();
  for (const id of marginIds) await expect(page.locator(id)).toHaveValue('8');
  await page.goto('/how-it-works');
  await expect(page.getByText(`8 ${common.units.mm}`, { exact: true })).toBeVisible();
  await page.goto('/admin/settings');
  for (const id of marginIds) await page.locator(id).fill('3');
  await save();
  for (const id of marginIds) await expect(page.locator(id)).toHaveValue('3');

  // WhatsApp messages: write one in settings (the token inserted by its button), pick it in the dialog of the order
  // card, check the stale-tab rule, then delete what this run added.
  const msgName = `e2e-ترحيب-${Date.now().toString(36)}`; // unique per run: a run that dies after saving cannot trip the duplicate-name rule next time
  const msg2Name = `${msgName}-2`;
  await page.goto('/admin/settings');
  const panel = page.locator('#whatsapp-messages');
  await panel.getByRole('button', { name: whatsapp.add }).click();
  await expect(panel.getByLabel(whatsapp.name).last()).toBeFocused();
  await panel.getByLabel(whatsapp.name).last().fill(msgName);
  const textBox = panel.getByLabel(whatsapp.text).last();
  await textBox.fill('طلبك جاهز');
  // The caret is set by script (the text is RTL, arrow keys would depend on the direction), then the BUTTON inserts the token there.
  await textBox.evaluate((el) => {
    const area = el as HTMLTextAreaElement;
    area.focus();
    area.setSelectionRange(5, 5);
  });
  await panel.getByRole('button', { name: whatsapp.tokens.orderNo }).last().click();
  await expect(textBox).toHaveValue(`طلبك ${whatsapp.tokens.orderNo}جاهز`);
  await expect(textBox).toBeFocused();
  expect(await textBox.evaluate((el) => (el as HTMLTextAreaElement).selectionStart)).toBe(5 + whatsapp.tokens.orderNo.length);

  // A second message with the same name is blocked in the browser: nothing is submitted.
  await panel.getByRole('button', { name: whatsapp.add }).click();
  const dupName = panel.getByLabel(whatsapp.name).last();
  await dupName.fill(msgName);
  await panel.getByLabel(whatsapp.text).last().fill('x');
  expect(await dupName.evaluate((el) => (el as HTMLInputElement).validationMessage)).toBe(whatsapp.errors.duplicate);
  await page.getByRole('button', { name: admin.settings.save, exact: true }).click();
  await expect(page.getByText(admin.settings.saved)).toHaveCount(0);
  await expect(page).not.toHaveURL(/saved=/);
  // Removing it puts focus on the add button.
  await panel.getByRole('button', { name: new RegExp(whatsapp.remove) }).last().click();
  await expect(panel.getByRole('button', { name: whatsapp.add })).toBeFocused();
  await save();

  await page.goto('/admin');
  const listCard = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: displayNo }) });
  await listCard.getByRole('button', { name: whatsapp.send }).click();
  const pick = page.getByRole('dialog').getByRole('link', { name: new RegExp(msgName) });
  const waUrl = new URL(String(await pick.getAttribute('href')));
  expect(`${waUrl.origin}${waUrl.pathname}`).toBe(`https://wa.me/${json.customer.phone}`);
  expect(waUrl.searchParams.get('text')).toContain(displayNo);
  await expect(pick).toHaveAttribute('target', '_blank');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Stale tab: B is opened first; A then adds a message; B only changes the delivery fee and saves TWICE
  // without reloading. The message written in A must survive both saves (an untouched list is not submitted).
  const tabB = await page.context().newPage();
  await tabB.goto('/admin/settings');
  await page.goto('/admin/settings');
  await page.locator('#whatsapp-messages').getByRole('button', { name: whatsapp.add }).click();
  await page.locator('#whatsapp-messages').getByLabel(whatsapp.name).last().fill(msg2Name);
  await page.locator('#whatsapp-messages').getByLabel(whatsapp.text).last().fill('رسالة ثانية');
  await save();
  for (const fee of ['5001', '5002']) {
    await tabB.getByLabel(admin.settings.deliveryFee).fill(fee);
    // The second save happens while the first one's notice is still shown, so wait for the request itself.
    await Promise.all([
      tabB.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/admin/settings')),
      tabB.getByRole('button', { name: admin.settings.save, exact: true }).click(),
    ]);
    await expect(tabB.getByText(admin.settings.saved)).toBeVisible();
    await page.goto('/admin/settings');
    await expect(page.locator('#whatsapp-messages input[name="whatsappMessages"]')).toHaveValue(new RegExp(msg2Name));
    await expect(page.getByLabel(admin.settings.deliveryFee)).toHaveValue(fee);
  }
  await tabB.close();

  // Delete down to what was there before (the list may end up empty): this still saves, and fixes the fee.
  await page.getByLabel(admin.settings.deliveryFee).fill('5000');
  const remove = page.locator('#whatsapp-messages').getByRole('button', { name: new RegExp(whatsapp.remove) });
  await remove.last().click();
  await remove.last().click();
  await save();
  // Gone from the stored list (others the owner or an earlier run saved are not ours to judge).
  const stored = page.locator('#whatsapp-messages input[name="whatsappMessages"]');
  await expect(stored).not.toHaveValue(new RegExp(msgName));
  await expect(page.getByLabel(admin.settings.deliveryFee)).toHaveValue('5000');
  });
});

test('admin: orders list search, status chips, no-result state, paging and the note for a card that left the list', async ({ page }) => {
  const { json } = newestOrder();
  const displayNo: string = json.displayNo;
  const was = json.status as string;
  const to = was === 'done' ? 'cancelled' : 'done';

  await page.goto('/admin/login');
  await page.getByLabel(admin.login.password).fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: admin.login.submit }).click();
  await expect(page).toHaveURL(/\/admin\/?$/);

  const cardOf = (no: string) => page.getByRole('listitem').filter({ has: page.getByRole('link', { name: no }) });

  // Search by order number through the form (case does not matter); the box keeps the text, one card, the result line.
  await page.getByRole('searchbox', { name: ordersList.search }).fill(displayNo.toLowerCase());
  await page.getByRole('button', { name: admin.designs.filters.submit }).click();
  await expect(page).toHaveURL(/[?&]q=/);
  await expect(cardOf(displayNo)).toHaveCount(1);
  await expect(page.locator('article')).toHaveCount(1);
  await expect(page.getByRole('status').filter({ hasText: /لقينا/ })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: ordersList.search })).toHaveValue(displayNo.toLowerCase());

  // A search nothing matches: its own empty state (not «no orders yet»), and the clear link brings the list back.
  await page.getByRole('searchbox', { name: ordersList.search }).fill('zzzz-ما-موجود');
  await page.getByRole('button', { name: admin.designs.filters.submit }).click();
  await expect(page.getByText(ordersList.noResult)).toBeVisible();
  await expect(page.getByText(admin.orders.empty)).toHaveCount(0);
  await page.getByRole('link', { name: admin.designs.filters.clear }).first().click();
  await expect(page).toHaveURL(/\/admin\/?$/);
  await expect(page.getByRole('link', { name: displayNo })).toBeVisible();

  // A link that changes the filters (clear, a chip) must also reset the form controls: the page is not reloaded, and a
  // control that stays mounted would keep the old value and send it again with the next search.
  await page.goto('/admin?material=plastic&tg=unsent&q=abc');
  await expect(page.locator('select[name=material]')).toHaveValue('plastic');
  await page.getByRole('link', { name: admin.designs.filters.clear }).first().click();
  await expect(page).toHaveURL(/\/admin\/?$/);
  await expect(page.locator('select[name=material]')).toHaveValue('');
  await expect(page.locator('select[name=tg]')).toHaveValue('');
  await expect(page.getByRole('searchbox', { name: ordersList.search })).toHaveValue('');
  await page.getByRole('button', { name: admin.designs.filters.submit }).click();
  // an empty submit carries empty values only: the cleared filters are not sent again
  await expect(page).toHaveURL(/\/admin\?/);
  await expect(page).not.toHaveURL(/material=plastic|tg=unsent|q=abc/);
  await expect(page.locator('article').first()).toBeVisible();

  // A status chip: only that status, the chip is the current one, the order's own card is there.
  const chips = page.getByRole('navigation', { name: ordersList.statusNav });
  await chips.getByRole('link', { name: new RegExp(order.status[was as keyof typeof order.status]) }).click();
  await expect(page).toHaveURL(new RegExp(`status=${was}`));
  await expect(chips.locator('[aria-current="true"]')).toContainText(order.status[was as keyof typeof order.status]);
  await expect(cardOf(displayNo)).toHaveCount(1);

  // A page past the end is the last page (here the first), not an empty page.
  await page.goto('/admin?page=99');
  await expect(page).not.toHaveURL(/page=/);
  await expect(page.getByRole('link', { name: displayNo })).toBeVisible();

  // A save that makes the card leave a filtered list is still confirmed above the list, and takes focus (it was in the card).
  const change = async (from: string, next: string) => {
    await page.goto(`/admin?status=${from}&q=${encodeURIComponent(displayNo)}`);
    const card = cardOf(displayNo);
    await expect(card).toHaveCount(1);
    await card.getByLabel(admin.detail.status, { exact: true }).selectOption(next);
    await card.getByRole('button', { name: admin.orders.changeStatus }).click();
    const note = page.getByRole('status').filter({ hasText: fill(ordersList.statusSavedGone, { no: displayNo }) });
    await expect(note).toBeVisible();
    await expect(cardOf(displayNo)).toHaveCount(0);
    await expect(page.getByText(ordersList.noResult)).toBeVisible();
    await expect(note).toBeFocused();
  };
  await change(was, to);
  await change(to, was); // put the status back
  // The note belongs to the list it was made on: another chip clears it.
  await expect(page.locator('[role=status][tabindex="-1"]')).not.toBeEmpty();
  await chips.getByRole('link').first().click();
  await expect(page.locator('[role=status][tabindex="-1"]')).toBeEmpty();
});

async function adminLogin(page: import('@playwright/test').Page) {
  await page.goto('/admin/login');
  await page.getByLabel(admin.login.password).fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: admin.login.submit }).click();
  await expect(page).toHaveURL(/\/admin\/?$/);
}

test('admin: Back keeps the filter form honest, and an order page returns to the list it was opened from', async ({ page }) => {
  const { json } = newestOrder();
  const displayNo: string = json.displayNo;
  const was = json.status as string;
  await adminLogin(page);

  // A submit is a document navigation: on Back the browser must not put the submitted values over the page's own.
  await page.goto('/admin');
  await page.locator('summary').click();
  await page.locator('select[name=material]').selectOption('plastic');
  await page.getByRole('searchbox', { name: ordersList.search }).fill('abc');
  await page.getByRole('button', { name: admin.designs.filters.submit }).click();
  await expect(page).toHaveURL(/material=plastic/);
  await page.goBack();
  await expect(page).not.toHaveURL(/material=|q=/);
  await expect(page.locator('select[name=material]')).toHaveValue('');
  await expect(page.getByRole('searchbox', { name: ordersList.search })).toHaveValue('');

  // Details from a filtered list: the order page's back link returns to that very list.
  await page.goto(`/admin?status=${was}&q=${encodeURIComponent(displayNo)}`);
  const card = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: displayNo }) });
  await card.getByRole('link', { name: whatsapp.details }).click();
  await expect(page).toHaveURL(/\/admin\/orders\/[^?]+\?back=/);
  await page.getByRole('link', { name: admin.detail.back }).click();
  await expect(page).toHaveURL(new RegExp(`status=${was}`));
  await expect(page).toHaveURL(/q=/);
  await expect(page.getByRole('searchbox', { name: ordersList.search })).toHaveValue(displayNo);
});

test('admin: two saves in flight under a status filter: every card that left is confirmed', async ({ page }) => {
  await adminLogin(page);
  const statuses = ['new', 'printing', 'done', 'cancelled'] as const;
  let from: (typeof statuses)[number] | '' = '';
  for (const s of statuses) {
    await page.goto(`/admin?status=${s}`);
    if ((await page.locator('article').count()) >= 2) {
      from = s;
      break;
    }
  }
  test.skip(from === '', 'needs two orders of one status in data-e2e');
  const to = from === 'done' ? 'cancelled' : 'done';

  const articles = page.locator('article');
  const nos: string[] = [];
  for (let i = 0; i < 2; i++) nos.push((await articles.nth(i).locator('h2 a').innerText()).trim());

  // Hold the action answers back, so the second save starts before the first one is answered.
  await page.route(/\/admin(\?|$)/, async (route) => {
    if (route.request().method() === 'POST') await new Promise((r) => setTimeout(r, 800));
    await route.continue();
  });
  const cardOf = (no: string) => page.getByRole('listitem').filter({ has: page.getByRole('link', { name: no }) });
  for (const no of nos) {
    const card = cardOf(no);
    await card.getByLabel(admin.detail.status, { exact: true }).selectOption(to);
    await card.getByRole('button', { name: admin.orders.changeStatus }).click();
  }
  const note = page.locator('[role=status][tabindex="-1"]');
  for (const no of nos) {
    await expect(note).toContainText(fill(ordersList.statusSavedGone, { no }));
    await expect(cardOf(no)).toHaveCount(0);
  }
  await page.unroute(/\/admin(\?|$)/);

  // Put the statuses back.
  for (const no of nos) {
    await page.goto(`/admin?status=${to}&q=${encodeURIComponent(no)}`);
    const card = cardOf(no);
    await card.getByLabel(admin.detail.status, { exact: true }).selectOption(from);
    await card.getByRole('button', { name: admin.orders.changeStatus }).click();
    await expect(cardOf(no)).toHaveCount(0);
  }
});
