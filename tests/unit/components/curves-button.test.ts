import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from '@/components/ui/button';
import { btnCls, ctaCls } from '@/components/curves';
import { cn } from '@/lib/utils';

const classOf = (className: string) => {
  const m = /class="([^"]*)"/.exec(renderToStaticMarkup(createElement(Button, { className })));
  return m![1].split(/\s+/);
};

describe('curves classes on the shadcn Button', () => {
  it('ctaCls neutralises the Button defaults (bg, border, radius, height, text colour, ring)', () => {
    for (const cls of [classOf(ctaCls('lg')), classOf(ctaCls('md')), classOf(ctaCls('sm'))]) {
      for (const gone of ['rounded-lg', 'h-8', 'bg-primary', 'text-primary-foreground', 'focus-visible:ring-3', 'px-2.5', 'text-sm']) {
        expect(cls).not.toContain(gone);
      }
      expect(cls).toContain('bg-brand');
      expect(cls).toContain('text-white');
      expect(cls).toContain('rounded-pill');
    }
    expect(classOf(ctaCls('lg'))).toContain('h-14');
  });

  it('ctaCls light keeps navy text', () => {
    const cls = classOf(ctaCls('md', 'light'));
    expect(cls).toContain('text-ink');
    expect(cls).not.toContain('text-primary-foreground');
    expect(cls).not.toContain('bg-primary');
  });

  it('btnCls drops the Button radius, height and colours', () => {
    for (const v of ['ink', 'outline', 'ghost', 'danger'] as const) {
      const cls = classOf(btnCls(v));
      expect(cls).not.toContain('rounded-lg');
      expect(cls).not.toContain('h-8');
      expect(cls).not.toContain('bg-primary');
      expect(cls).not.toContain('text-primary-foreground');
      expect(cls).toContain('h-11');
    }
  });

  it('a fixed card keeps position fixed (cn drops relative)', () => {
    const cls = cn('relative', 'fixed').split(' ');
    expect(cls).toContain('fixed');
    expect(cls).not.toContain('relative');
  });
});
