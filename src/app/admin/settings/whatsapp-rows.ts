import type { WhatsappMessage } from '@/lib/types';

/** One editable row. `key` is stable (never the index), so removing a row keeps the others' typing and focus. */
export interface Row {
  key: number;
  name: string;
  text: string;
}

const CRLF = /\r\n/g;

/**
 * A list as the server will store it: names and texts trimmed, CRLF turned into LF (see parse-form), keys in a
 * fixed order. Comparing two of these tells an edit from a stored list that the store spaced or ordered differently.
 */
export const snapshot = (list: readonly { name: string; text: string }[]): string =>
  JSON.stringify(list.map(({ name, text }) => ({ name: name.trim(), text: text.replace(CRLF, '\n').trim() })));

export const toRows = (list: readonly WhatsappMessage[]): Row[] => list.map((m, i) => ({ key: i, name: m.name, text: m.text }));

/** A key no row on screen uses. Never a counter kept across renders: the rows can be replaced by a resync. */
export const nextRowKey = (rows: readonly { key: number }[]): number => Math.max(-1, ...rows.map((r) => r.key)) + 1;
