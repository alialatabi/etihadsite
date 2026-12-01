import { test, expect, snap, newestOrder, ADMIN_PASSWORD, withLock } from './helpers';
import { admin, common, order } from '../../src/content/ar';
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

  // WhatsApp messages: write one in settings, then pick it in the dialog of the order card, then delete it.
  const msgName = `e2e-ترحيب-${Date.now().toString(36)}`; // unique per run: a run that dies after saving cannot trip the duplicate-name rule next time
  await page.goto('/admin/settings');
  const panel = page.locator('#whatsapp-messages');
  await panel.getByRole('button', { name: whatsapp.add }).click();
  await panel.getByLabel(whatsapp.name).last().fill(msgName);
  await panel.getByLabel(whatsapp.text).last().fill(`طلبك ${whatsapp.tokens.orderNo}`);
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
  await page.goto('/admin/settings');
  await page.locator('#whatsapp-messages').getByRole('button', { name: new RegExp(whatsapp.remove) }).last().click();
  await save();
  // Gone from the stored list (others the owner or an earlier run saved are not ours to judge).
  await expect(page.locator('#whatsapp-messages input[name="whatsappMessages"]')).not.toHaveValue(new RegExp(msgName));
  });
});
