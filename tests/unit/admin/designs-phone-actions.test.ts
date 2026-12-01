/** blockPhoneAction / unblockPhoneAction: admin only, a valid 964 phone only, a missing method or a failing call comes back as a notice. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const requireAdmin = vi.fn();
const revalidatePath = vi.fn();
const aiSetLeadBlocked = vi.fn();
const storageHas = { method: true };

vi.mock('@/lib/auth/guard', () => ({ requireAdmin: () => requireAdmin() }));
vi.mock('next/cache', () => ({ revalidatePath: (p: string) => revalidatePath(p) }));
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  },
}));
vi.mock('@/lib/storage', () => ({
  getStorage: () => (storageHas.method ? { aiSetLeadBlocked: (...a: unknown[]) => aiSetLeadBlocked(...a) } : {}),
}));

import { blockPhoneAction, unblockPhoneAction } from '@/app/admin/designs/actions';

const PHONE = '9647701234567';
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
/** The path an action redirected to (the actions always end in a redirect). */
const redirected = async (p: Promise<void>) => {
  const e = await p.then(
    () => null,
    (err: Error) => err,
  );
  expect(e?.message).toMatch(/^NEXT_REDIRECT:/);
  return e!.message.slice('NEXT_REDIRECT:'.length);
};

beforeEach(() => {
  requireAdmin.mockReset().mockResolvedValue(undefined);
  revalidatePath.mockReset();
  aiSetLeadBlocked.mockReset().mockResolvedValue(undefined);
  storageHas.method = true;
});

describe.each([
  ['blockPhoneAction', blockPhoneAction, true],
  ['unblockPhoneAction', unblockPhoneAction, false],
] as const)('%s', (_name, action, blocked) => {
  it('requires admin before anything else', async () => {
    requireAdmin.mockRejectedValue(new Error('ADMIN_REDIRECT'));
    await expect(action(form({ phone: PHONE }))).rejects.toThrow('ADMIN_REDIRECT');
    expect(aiSetLeadBlocked).not.toHaveBeenCalled();
  });

  it('rejects anything but 964 + 10 digits', async () => {
    for (const phone of ['', '07701234567', '964770123456', '96477012345678', '9647701234567 ', 'x9647701234567', '964770123456a']) {
      expect(await redirected(action(form({ phone })))).toBe('/admin/designs/phones?error=invalid');
    }
    expect(await redirected(action(form({})))).toBe('/admin/designs/phones?error=invalid');
    expect(aiSetLeadBlocked).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it('sets the state, revalidates and goes back to the same list: view, filters and page, rebuilt from validated values', async () => {
    expect(await redirected(action(form({ phone: PHONE, back: 'view=ip&q=0770+123&usage=heavy&page=3' })))).toBe(
      '/admin/designs/phones?view=ip&q=0770+123&usage=heavy&page=3',
    );
    expect(await redirected(action(form({ phone: PHONE })))).toBe('/admin/designs/phones');
    expect(aiSetLeadBlocked).toHaveBeenCalledWith(PHONE, blocked);
    expect(revalidatePath).toHaveBeenCalledWith('/admin/designs/phones');
    expect(revalidatePath).toHaveBeenCalledWith('/admin/designs');
  });

  it('a hostile back value cannot redirect elsewhere or inject a parameter', async () => {
    const to = await redirected(action(form({ phone: PHONE, back: 'evil=1&redirect=https://x.example&state=bogus&page=-4&q=%0d%0a' })));
    expect(to.startsWith('/admin/designs/phones')).toBe(true);
    expect(to).not.toContain('x.example');
    expect(to).not.toContain('evil');
    expect(to).not.toContain('bogus');
    expect(await redirected(action(form({ phone: PHONE, back: 'x'.repeat(5000) })))).toBe('/admin/designs/phones');
  });

  it('a notice keeps the list the owner was on', async () => {
    expect(await redirected(action(form({ phone: '12', back: 'view=ip&usage=today' })))).toBe('/admin/designs/phones?view=ip&usage=today&error=invalid');
    aiSetLeadBlocked.mockRejectedValue(new Error('x'));
    expect(await redirected(action(form({ phone: PHONE, back: 'state=blocked&page=2' })))).toBe('/admin/designs/phones?state=blocked&page=2&error=failed');
  });

  it('a storage without the method is a notice, not a crash', async () => {
    storageHas.method = false;
    expect(await redirected(action(form({ phone: PHONE })))).toBe('/admin/designs/phones?error=notReady');
  });

  it('a failing storage call is a notice and carries no detail (the error text could hold the phone)', async () => {
    aiSetLeadBlocked.mockRejectedValue(new Error(`relation "ai_leads" does not exist (${PHONE})`));
    const to = await redirected(action(form({ phone: PHONE })));
    expect(to).toBe('/admin/designs/phones?error=failed');
    expect(to).not.toContain(PHONE);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
