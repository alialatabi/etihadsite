import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { Ltr } from '@/components/Ltr';
import { cn } from '@/lib/utils';

const SIZE = {
  sm: 'size-7 text-sm',
  md: 'size-9 text-base',
  lg: 'size-11 text-lg',
} as const;
const TONE = {
  ink: 'bg-ink text-white',
  white: 'bg-white text-ink ring-1 ring-line',
  muted: 'bg-ground text-ink',
  done: 'bg-ink text-white',
} as const;

/**
 * A numbered circle (28 / 36 / 44px): the digit is Western and sits in `<Ltr>`. `ink` = current step, `white` = upcoming,
 * `muted` = quiet, `done` = completed (a check icon; the digit stays for screen readers). Pass `n` or `children`.
 */
export function StepNumber({
  n,
  children,
  tone = 'ink',
  size = 'md',
  className,
}: {
  n?: number;
  children?: ReactNode;
  tone?: keyof typeof TONE;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  const digit = children ?? <Ltr>{n}</Ltr>;
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center rounded-[50%] font-bold leading-none', SIZE[size], TONE[tone], className)}>
      {tone === 'done' ? (
        <>
          <Check aria-hidden className="size-[55%]" strokeWidth={3} />
          <span className="sr-only">{digit}</span>
        </>
      ) : (
        digit
      )}
    </span>
  );
}
