'use client';

import { useEffect, useState } from 'react';
import { decodeDesign } from '@/lib/design/decode.client';
import type { DesignSource, Shape } from '@/lib/types';
import { TEAM_STRETCH_MAX_BYTES } from './team-logic';

/**
 * The finished staff design read back as a design (as the website reads an accepted AI design): a custom shape gets
 * its alpha-trimmed box, so the ratio lock and the stretch work on the sticker's own outline, not on the square canvas.
 * null while it decodes or when it cannot be read (the lock then waits and the original PNG still downloads).
 * Its preview URL is revoked when the file changes or the result goes away.
 */
export function useTeamDesignSource(file: File, shape: Shape): DesignSource | null {
  const [source, setSource] = useState<{ file: File; shape: Shape; design: DesignSource } | null>(null);

  useEffect(() => {
    let alive = true;
    let made: DesignSource | null = null;
    void decodeDesign(file, { shape, maxBytes: TEAM_STRETCH_MAX_BYTES })
      .then((out) => {
        if (!out.ok) return;
        if (!alive) {
          URL.revokeObjectURL(out.source.previewUrl);
          return;
        }
        made = out.source;
        setSource({ file, shape, design: out.source });
      })
      .catch(() => {
        /* unreadable here: the lock stays hidden, the original PNG still downloads */
      });
    return () => {
      alive = false;
      if (made) URL.revokeObjectURL(made.previewUrl);
    };
  }, [file, shape]);

  // A decode of an older file is never shown for the new one.
  return source && source.file === file && source.shape === shape ? source.design : null;
}
