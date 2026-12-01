'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { DESIGN_DELETE_MIN_AGE_MS } from '@/config/defaults';
import { requireAdmin } from '@/lib/auth/guard';
import { getStorage } from '@/lib/storage';
import { ID_RE, uploadMetaPath, uploadPath } from '@/lib/storage/paths';
import { parseBack, phonesHref } from './phones-params';
import { IP_KEY_RE } from './summary';

/** 64 hex = the keyed hash of an IP. '' (a site-only usage row) is rejected on purpose. */
const blockSchema = z.object({ ipKey: z.string().regex(IP_KEY_RE), ip: z.string().max(64) });
const unblockSchema = z.object({ ipKey: z.string().regex(IP_KEY_RE) });

export async function blockIpAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const parsed = blockSchema.safeParse({ ipKey: formData.get('ipKey'), ip: formData.get('ip') ?? '' });
  if (!parsed.success) return;
  await getStorage().aiBlock?.(parsed.data.ipKey, parsed.data.ip);
  revalidatePath('/admin/designs');
  revalidatePath('/admin/designs/phones');
}

export async function unblockIpAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const parsed = unblockSchema.safeParse({ ipKey: formData.get('ipKey') });
  if (!parsed.success) return;
  await getStorage().aiUnblock?.(parsed.data.ipKey);
  revalidatePath('/admin/designs');
  revalidatePath('/admin/designs/phones');
}

/** A normalised customer phone: 964 + 10 digits (the same shape the database checks). */
const phoneSchema = z.object({ phone: z.string().regex(/^964[0-9]{10}$/) });

/**
 * Blocks or unblocks one phone (never its IPs). The phones page stays the same page: a bad phone, a storage
 * without the phone tables (migration not applied) or a storage error comes back as `?error=…` for a notice.
 * The phone is never logged. `back` is the list the owner was on (view, search, filters, page): it is rebuilt from
 * validated values only (never used as typed), so the list does not jump back to all numbers and a hostile value
 * cannot open a redirect.
 */
async function setPhoneBlocked(formData: FormData, blocked: boolean): Promise<void> {
  await requireAdmin();
  const rawBack = formData.get('back');
  const { echo, page } = parseBack(typeof rawBack === 'string' ? rawBack : undefined);
  const parsed = phoneSchema.safeParse({ phone: formData.get('phone') });
  if (!parsed.success) redirect(phonesHref(echo, { page, error: 'invalid' }));

  const storage = getStorage();
  if (!storage.aiSetLeadBlocked) redirect(phonesHref(echo, { page, error: 'notReady' }));
  let ok = true;
  try {
    await storage.aiSetLeadBlocked(parsed.data.phone, blocked);
  } catch {
    ok = false; // no detail on purpose: the error text of a storage call can carry the phone
  }
  if (!ok) redirect(phonesHref(echo, { page, error: 'failed' }));
  revalidatePath('/admin/designs/phones');
  revalidatePath('/admin/designs');
  redirect(phonesHref(echo, { page }));
}

export async function blockPhoneAction(formData: FormData): Promise<void> {
  await setPhoneBlocked(formData, true);
}

export async function unblockPhoneAction(formData: FormData): Promise<void> {
  await setPhoneBlocked(formData, false);
}

const uploadIdSchema = z.string().regex(ID_RE);

/**
 * What deleteDesignAction did. 'refused' = an order uses the design (it is kept); 'tooNew' = the design is
 * younger than DESIGN_DELETE_MIN_AGE_MS (a customer may be ordering it right now); 'missing' = no such row
 * (nothing to do); 'error' = a check could not run or the row could not be deleted, so NOTHING was removed;
 * 'deleted' = the gallery row is gone (`filesLeft`: its image files could not be removed and stay behind as
 * orphans, which the daily purge of unused uploads sweeps after UNORDERED_DESIGN_DAYS).
 */
export type DeleteDesignResult = {
  status: 'deleted' | 'refused' | 'tooNew' | 'missing' | 'invalid' | 'error';
  filesLeft?: true;
};

/**
 * Deletes a design no order used: its gallery row first, then its stored image (.bin + .json). Every check
 * runs BEFORE the first delete, and a check that cannot run (missing adapter method, storage error) refuses:
 * a wrong delete on the live site cannot be undone. A design an order uses is never deleted (the row is
 * healed with that order when only the row was stale), and neither is one made less than
 * DESIGN_DELETE_MIN_AGE_MS ago. The row goes first so a failure never leaves a card whose image is gone; if
 * the files then fail to delete the design is still reported 'deleted' (with `filesLeft`).
 */
export async function deleteDesignAction(uploadId: string): Promise<DeleteDesignResult> {
  await requireAdmin();
  const parsed = uploadIdSchema.safeParse(uploadId);
  if (!parsed.success) return { status: 'invalid' };
  const id = parsed.data;

  const storage = getStorage();
  if (!storage.aiGetGeneration || !storage.orderUsingUpload || !storage.aiDeleteGeneration) return { status: 'error' };

  let filesLeft = false;
  try {
    const row = await storage.aiGetGeneration(id);
    if (!row) return { status: 'missing' };
    if (row.orderId) return { status: 'refused' };

    const usedBy = await storage.orderUsingUpload(id);
    if (usedBy) {
      // The row was never marked (an old or failed mark): heal it so the page shows the truth.
      await storage.aiMarkOrdered?.(id, usedBy).catch(() => undefined);
      revalidatePath('/admin/designs');
      return { status: 'refused' };
    }

    // A draft in the builder lives 2 hours: a design younger than that may be in a customer's order right now.
    // An unreadable date cannot prove the design is old enough, so it refuses as well.
    if (!(Date.now() - Date.parse(row.createdAt) >= DESIGN_DELETE_MIN_AGE_MS)) return { status: 'tooNew' };

    await storage.aiDeleteGeneration(row.id);
    try {
      await storage.deleteFile(uploadPath(id));
      await storage.deleteFile(uploadMetaPath(id));
    } catch {
      filesLeft = true;
    }
  } catch {
    return { status: 'error' };
  }
  revalidatePath('/admin/designs');
  return filesLeft ? { status: 'deleted', filesLeft: true } : { status: 'deleted' };
}
