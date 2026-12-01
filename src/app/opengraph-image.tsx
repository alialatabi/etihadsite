import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pages } from '@/content/ar';

export const alt = pages.seo.ogAlt;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/**
 * Offline-safe OG card in the curves style: the shop logo (already contains the Arabic wordmark) alone on a white
 * rounded card on the light grey ground, with Latin-only text and one red pill, so no Arabic font file is needed at
 * build time. Satori has no clip-path or filter: plain boxes, border radius and shadow only.
 */
export default async function Image() {
  const logo = await readFile(join(process.cwd(), 'public', 'brand', 'softy-logo.png'));
  const src = `data:image/png;base64,${logo.toString('base64')}`;
  // Logo is 1038x914; keep the aspect ratio.
  const logoH = 360;
  const logoW = Math.round((logoH * 1038) / 914);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 64,
          background: '#f5f5f7',
          color: '#121f34',
        }}
      >
        <div
          style={{
            display: 'flex',
            padding: 40,
            background: '#ffffff',
            borderRadius: 44,
            boxShadow: '0 2px 4px rgba(18,31,52,.06), 0 24px 48px -20px rgba(18,31,52,.30)',
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} width={logoW} height={logoH} alt="" />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 24 }}>
          <div style={{ fontSize: 64, fontWeight: 700, color: '#121f34' }}>Softy Printing</div>
          <div
            style={{
              display: 'flex',
              padding: '14px 36px',
              borderRadius: 999,
              background: '#d01c4a',
              color: '#ffffff',
              fontSize: 34,
              fontWeight: 600,
            }}
          >
            A4 Sticker Printing
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
