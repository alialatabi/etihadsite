/** /admin/designs cards: a staff design shows «موظف: <name>» on its picture; a customer design shows no badge. No JSX (the glob is *.test.ts). */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { admin, fill } from '@/content/ar';
import type { AiGenerationRecord } from '@/lib/types';

vi.mock('@/app/admin/designs/actions', () => ({ deleteDesignAction: vi.fn() }));

import { DesignGrid } from '@/app/admin/designs/DesignGrid';

const row = (over: Partial<AiGenerationRecord> = {}): AiGenerationRecord => ({
  id: 'gen_00000001',
  createdAt: '2026-11-27T20:00:00.000Z',
  day: '2026-11-27',
  ip: '',
  ipKey: 'staff:s_abc123',
  shape: 'circle',
  corners: 'sharp',
  widthUm: 50000,
  heightUm: 50000,
  idea: 'فكرة',
  lines: [],
  hasRefs: false,
  model: 'm',
  uploadId: 'up_00000001',
  orderId: null,
  ...over,
});

const render = (rows: AiGenerationRecord[], staffNames?: Record<string, string>) =>
  renderToStaticMarkup(createElement(DesignGrid, { rows, staffNames, nowMs: Date.parse('2026-11-28T00:00:00Z') }));

/** The markup between the picture and the end of its wrapper: the badge must be inside it. */
const pictureBlock = (html: string) => {
  const start = html.indexOf('<div class="relative">');
  return html.slice(start, html.indexOf('</div>', start));
};

describe('DesignGrid staff badge', () => {
  it('puts the staff name on the picture of a staff design', () => {
    const html = render([row({ staffId: 's_abc123' })], { s_abc123: 'سارة' });
    const badge = fill(admin.designs.staffBadge, { name: 'سارة' });
    expect(pictureBlock(html)).toContain(badge);
    expect(html.split(badge)).toHaveLength(2); // shown once
  });

  it('falls back to the account id when the name is unknown', () => {
    const html = render([row({ staffId: 's_abc123' })], {});
    expect(pictureBlock(html)).toContain('s_abc123');
  });

  it('shows no staff badge on a customer design', () => {
    const html = render([row({ ipKey: 'abc' })], { s_abc123: 'سارة' });
    expect(html).not.toContain(admin.designs.staffBadge.split('{')[0]);
  });
});
