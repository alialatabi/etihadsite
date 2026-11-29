'use client';

import { useState } from 'react';
import { Download, LoaderCircle, RefreshCw, TriangleAlert } from 'lucide-react';
import { builder, team } from '@/content/ar';
import { btnCls, ctaCls } from '@/components/collage';
import { Button } from '@/components/ui/button';
import { fillLtr } from '@/components/fill-ltr';
import { SizeInputs } from '@/components/builder/steps/SizeFields';
import { stretchedUpload } from '@/lib/design/stretch.client';
import { reportClientError } from '@/lib/monitoring/report.client';
import { count } from '@/lib/plural';
import type { DesignSource } from '@/lib/types';
import { cn } from '@/lib/utils';
import type { AiDesignApi, AiResultData } from '@/components/builder/ai/useAiDesign';
import {
  TEAM_RESULT_SIZE_IDS,
  TEAM_STRETCH_MAX_BYTES,
  teamPngName,
  teamResultCanLock,
  teamResultRelock,
  teamResultSize,
  teamResultSizeEdit,
  teamResultStartTexts,
  type SizeTexts,
} from './team-logic';
import { useTeamDesignSource } from './useTeamDesignSource';

const CHECKER = 'bg-[repeating-conic-gradient(#e2e8f0_0_25%,#fff_0_50%)] bg-[length:16px_16px]';

/** The design as it will be cut: on a checkerboard for a custom shape, clipped round for a circle (same look as the customer's result). */
function DesignImage({ src, custom, circle, stretch }: { src: string; custom: boolean; circle: boolean; stretch: { widthUm: number; heightUm: number } | null }) {
  return (
    <div className={cn('mx-auto flex aspect-square w-full max-w-sm items-center justify-center overflow-hidden rounded-[2px] bg-white p-3 shadow-paper', custom ? CHECKER : 'bg-white')}>
      {stretch ? (
        // The lock is open: the picture is shown at the typed ratio, as it will download.
        <div className="relative max-h-full max-w-full" style={{ aspectRatio: `${stretch.widthUm} / ${stretch.heightUm}`, width: stretch.widthUm >= stretch.heightUm ? '100%' : 'auto', height: stretch.widthUm >= stretch.heightUm ? 'auto' : '100%' }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- blob: URL preview */}
          <img src={src} alt={builder.ai.resultAlt} className="absolute inset-0 size-full object-fill" />
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- blob: URL preview
        <img src={src} alt={builder.ai.resultAlt} className={cn('max-h-full max-w-full object-contain', circle && 'aspect-square rounded-full object-cover')} />
      )}
    </div>
  );
}

/** Hands a finished file to the browser as a download. */
function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The result of the staff page: the preview, the printed lines, the tries left, and download / retry / new design. */
export function TeamResult({
  ai,
  remaining,
  canRetry,
  onNewDesign,
}: {
  ai: AiDesignApi;
  remaining: number | null;
  canRetry: boolean;
  onNewDesign: () => void;
}) {
  const result = ai.result;
  if (!result) return null;
  // A new result starts again: the lock closed, the size boxes at the new design's size.
  return <ResultBody key={result.uploadId} result={result} ai={ai} remaining={remaining} canRetry={canRetry} onNewDesign={onNewDesign} />;
}

function ResultBody({
  result,
  ai,
  remaining,
  canRetry,
  onNewDesign,
}: {
  result: AiResultData;
  ai: AiDesignApi;
  remaining: number | null;
  canRetry: boolean;
  onNewDesign: () => void;
}) {
  const { madeFor } = result;
  const canLock = teamResultCanLock(madeFor.shape);
  const design = useTeamDesignSource(result.file, madeFor.shape);
  const aspect = design ? design.pxWidth / design.pxHeight : null;
  const [locked, setLocked] = useState(true);
  // null = the boxes still show the starting size (worked out once the design is read).
  const [typed, setTyped] = useState<SizeTexts | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [failed, setFailed] = useState(false);

  const texts = typed ?? (aspect ? teamResultStartTexts(madeFor, aspect) : null);
  const lockOn = canLock && design !== null && aspect !== null && texts !== null;
  const p = { shape: madeFor.shape, aspect: aspect ?? 1, locked };
  const sz = lockOn ? teamResultSize(p, texts) : null;
  const stretch = sz?.stretch && sz.size ? sz.size : null;

  const edit = (side: 'width' | 'height', text: string) => {
    if (!texts) return;
    setFailed(false);
    setTyped(teamResultSizeEdit(p, side, text, texts));
  };
  const toggle = () => {
    if (!texts) return;
    setFailed(false);
    if (!locked) setTyped(teamResultRelock(p, texts));
    setLocked(!locked);
  };

  const download = async (d: DesignSource, size: { widthUm: number; heightUm: number }) => {
    if (preparing) return;
    setPreparing(true);
    setFailed(false);
    try {
      const file = await stretchedUpload(d, { shape: madeFor.shape, widthUm: size.widthUm, heightUm: size.heightUm }, TEAM_STRETCH_MAX_BYTES, { png: true });
      saveBlob(file, teamPngName({ shape: madeFor.shape, ...size }));
    } catch (e) {
      reportClientError(e, { where: 'team.stretch', extra: { fileSize: result.file.size } });
      setFailed(true);
    } finally {
      setPreparing(false);
    }
  };

  return (
    <div className="space-y-4">
      <DesignImage src={result.previewUrl} custom={madeFor.shape === 'custom'} circle={madeFor.shape === 'circle'} stretch={stretch} />
      {lockOn && texts && (
        <section aria-labelledby="team-result-size" className="space-y-3">
          <h3 id="team-result-size" className="text-base font-bold text-ink">
            {team.fileSize}
          </h3>
          <SizeInputs
            ids={TEAM_RESULT_SIZE_IDS}
            isCircle={false}
            widthText={texts.widthText}
            heightText={texts.heightText}
            onWidth={(v) => edit('width', v)}
            onHeight={(v) => edit('height', v)}
            invalid={!!sz?.invalid}
            lock={{ locked, onToggle: toggle }}
          />
          <p id={TEAM_RESULT_SIZE_IDS.msg} className="text-sm text-ink-muted">
            {locked ? builder.size.lockedHint : builder.size.unlockedHint}
          </p>
        </section>
      )}
      {result.lines.length > 0 && (
        <p className="text-sm text-ink">
          <span className="font-medium">{builder.ai.printedText}</span>{' '}
          {result.lines.map((l, i) => (
            <span key={i}>
              {i > 0 && ' · '}
              <bdi>{l}</bdi>
            </span>
          ))}
        </p>
      )}
      {remaining !== null && (
        <p className="text-sm text-ink-muted">{fillLtr(builder.ai.remaining, { n: remaining, attempts: <>{count(remaining, builder.ai.attempts)}</> })}</p>
      )}
      {failed && (
        <p role="alert" className="flex items-start gap-2 rounded-[2px] border border-brand-ink/30 bg-brand-tint p-3 text-sm text-brand-ink">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{team.stretchFailed}</span>
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {stretch && design ? (
          // The lock is open at another ratio: the PNG is stretched in the browser before it is saved.
          <Button type="button" className={ctaCls('md')} disabled={preparing} onClick={() => void download(design, stretch)}>
            {preparing ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <Download className="size-5" aria-hidden />}
            {team.download}
          </Button>
        ) : sz?.invalid ? (
          // Lock open and a box is empty or unreadable: nothing to stretch to yet.
          <Button type="button" className={ctaCls('md')} disabled>
            <Download className="size-5" aria-hidden />
            {team.download}
          </Button>
        ) : (
          // Locked (or the typed ratio is the design's): the generated PNG, untouched.
          <a href={result.previewUrl} download={teamPngName(madeFor)} className={ctaCls('md')}>
            <Download className="size-5" aria-hidden />
            {team.download}
          </a>
        )}
        <Button type="button" variant="outline" className={btnCls('outline')} disabled={!canRetry} onClick={() => void ai.retry()}>
          <RefreshCw className="size-4" aria-hidden />
          {builder.ai.retry}
        </Button>
        <Button type="button" variant="outline" className={btnCls('outline')} onClick={onNewDesign}>
          {team.newDesign}
        </Button>
      </div>
    </div>
  );
}
