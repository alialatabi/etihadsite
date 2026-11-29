/**
 * The ratio lock under a finished staff design (/team, owner 2026-11-29: «مط بعد التصميم»). Locked: the other side
 * follows the design and the generated PNG downloads untouched. Open: both sides are free and, at another ratio, the
 * PNG is stretched to them before it is saved.
 */
import { describe, expect, it } from 'vitest';
import {
  teamPngName,
  teamResultCanLock,
  teamResultRelock,
  teamResultSize,
  teamResultSizeEdit,
  teamResultStartTexts,
} from '@/components/team/team-logic';

const rect = { shape: 'rect' as const, aspect: 2, locked: true };

describe('the lock under the result', () => {
  it('exists for a rectangle and a custom shape, not for a circle', () => {
    expect(teamResultCanLock('rect')).toBe(true);
    expect(teamResultCanLock('custom')).toBe(true);
    expect(teamResultCanLock('circle')).toBe(false);
  });

  it('starts at the size the design gets when used: a custom box keeps its longer side on the trimmed outline', () => {
    // Made for a 6 cm box, trimmed outline twice as wide as high: 6 x 3 cm.
    expect(teamResultStartTexts({ shape: 'custom', widthUm: 60_000, heightUm: 60_000 }, 2)).toEqual({ widthText: '6', heightText: '3' });
    // A rectangle keeps its width; the height follows the picture.
    expect(teamResultStartTexts({ shape: 'rect', widthUm: 80_000, heightUm: 40_000 }, 2)).toEqual({ widthText: '8', heightText: '4' });
  });

  it('locked: typing one side moves the other at the design ratio, and nothing is stretched', () => {
    const t = teamResultSizeEdit(rect, 'width', '10', { widthText: '8', heightText: '4' });
    expect(t).toEqual({ widthText: '10', heightText: '5' });
    expect(teamResultSizeEdit(rect, 'height', '3', t)).toEqual({ widthText: '6', heightText: '3' });
    expect(teamResultSize(rect, t)).toMatchObject({ stretch: false, invalid: false });
  });

  it('open: both sides are free and another ratio is stretched', () => {
    const open = { ...rect, locked: false };
    const t = teamResultSizeEdit(open, 'height', '2', { widthText: '8', heightText: '4' });
    expect(t).toEqual({ widthText: '8', heightText: '2' });
    expect(teamResultSize(open, t)).toEqual({ size: { widthUm: 80_000, heightUm: 20_000 }, stretch: true, invalid: false });
    // The design's own ratio typed with the lock open: the original PNG, no stretch.
    expect(teamResultSize(open, { widthText: '6', heightText: '3' }).stretch).toBe(false);
  });

  it('open with an empty box: the download waits', () => {
    expect(teamResultSize({ ...rect, locked: false }, { widthText: '8', heightText: '' })).toMatchObject({ size: null, stretch: false, invalid: true });
  });

  it('closing the lock keeps the width and puts the height back on the design', () => {
    expect(teamResultRelock(rect, { widthText: '8', heightText: '2' })).toEqual({ widthText: '8', heightText: '4' });
    expect(teamResultRelock(rect, { widthText: '', heightText: '2' })).toEqual({ widthText: '', heightText: '2' });
  });

  it('a stretched download is named after the typed size', () => {
    expect(teamPngName({ shape: 'rect', widthUm: 80_000, heightUm: 20_000 })).toBe('softy-rect-8x2.png');
  });
});
