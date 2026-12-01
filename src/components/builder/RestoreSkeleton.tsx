import { cardCls } from '@/components/curves';
import { cn } from '@/lib/utils';

/**
 * Placeholder shown over the (invisible) builder column while a saved order is being brought back.
 * Purely visual: aria-hidden, no text, absolutely positioned inside the column so layout and focus order
 * are untouched. `visible` re-shows it inside the `invisible` column; `motion-safe:` keeps reduced-motion users still.
 */
export function RestoreSkeleton() {
  const block = 'rounded-xl bg-surface-hover motion-safe:animate-pulse';
  return (
    <div aria-hidden="true" className={cn(cardCls('white'), 'visible pointer-events-none absolute inset-0 space-y-6 overflow-hidden')}>
      <div className={cn(block, 'h-8 w-2/3')} />
      <div className={cn(block, 'h-24 w-full')} />
      <div className={cn(block, 'h-24 w-full')} />
      <div className={cn(block, 'h-12 w-1/3')} />
    </div>
  );
}
