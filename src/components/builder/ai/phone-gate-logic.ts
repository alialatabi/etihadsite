import { fetchWithDeadline } from '@/lib/fetch-deadline';
import { normalisePhone } from '@/lib/parse/phone';

/** How long the gate waits for /api/design/lead before it lets the customer go on (the answer is best effort). */
export const LEAD_DEADLINE_MS = 8_000;

export type GateResult =
  /** The phone is not a valid Iraqi mobile (typed, or refused by the server with 400 invalid_phone): the dialog stays. */
  | { status: 'invalid' }
  /** The gate is passed: `rememberLead` was called with the normalised phone (964…). */
  | { status: 'done'; phone: string };

/**
 * The phone gate's submit: validate, tell the server, remember the phone on this device.
 * Any outcome except `400 invalid_phone` passes the gate (a server outage, a missing migration, a 429 or a timeout
 * must never trap a customer in the dialog); the phone is then kept on this device and the dialog closes.
 * `post` is injectable for tests.
 */
export async function submitPhoneGate(
  raw: string,
  uploadId: string | undefined,
  rememberLead: (e164: string) => void,
  post: (url: string, init: RequestInit, ms: number) => Promise<Response> = fetchWithDeadline,
): Promise<GateResult> {
  const phone = normalisePhone(raw);
  if (!phone) return { status: 'invalid' };
  try {
    const res = await post(
      '/api/design/lead',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(uploadId ? { phone, uploadId } : { phone }),
      },
      LEAD_DEADLINE_MS,
    );
    if (res.status === 400) {
      const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
      if (body?.error === 'invalid_phone') return { status: 'invalid' };
    }
  } catch {
    /* offline, timeout or aborted: the gate still opens */
  }
  rememberLead(phone);
  return { status: 'done', phone };
}
