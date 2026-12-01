import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('site font weights', () => {
  const layout = readFileSync(join(process.cwd(), 'src/app/layout.tsx'), 'utf8');

  it('IBM Plex Sans Arabic loads 400, 500, 600 and 700 only (the curves system: headings 700, lead 500, details 400, buttons 600)', () => {
    const m = /IBM_Plex_Sans_Arabic\(\{\s*weight:\s*\[([^\]]*)\]/.exec(layout);
    expect(m).not.toBeNull();
    expect(m![1].match(/\d+/g)).toEqual(['400', '500', '600', '700']);
  });
});
