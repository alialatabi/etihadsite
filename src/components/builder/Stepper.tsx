'use client';

import { builder } from '@/content/ar';
import { cn } from '@/lib/utils';
import { StepNumber } from '@/components/curves';
import { STEPS } from './logic';
import type { BuilderApi } from './useBuilder';

/** The white pill track of the builder: current step navy, done steps with a check, upcoming steps white, a 1px line between. */
export function Stepper({ b }: { b: BuilderApi }) {
  return (
    <nav aria-label={builder.stepper.label} className="rounded-pill bg-white p-1.5 shadow-card">
      <ol className="flex items-center gap-1 sm:gap-2">
        {STEPS.map((id, i) => {
          const done = i < b.step;
          const current = i === b.step;
          const reachable = b.canGoTo(i);
          return (
            <li key={id} className="flex min-w-0 flex-1 items-center gap-1 sm:gap-2">
              <button
                type="button"
                disabled={!reachable}
                onClick={() => b.goTo(i)}
                aria-current={current ? 'step' : undefined}
                className={cn(
                  'flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-pill px-1 text-xs focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink sm:flex-row sm:gap-2 sm:text-sm',
                  current ? 'font-bold text-ink' : 'font-medium text-ink-muted',
                  !reachable && 'opacity-60',
                )}
              >
                <StepNumber size="sm" n={i + 1} tone={current ? 'ink' : done ? 'done' : 'white'} />
                <span className="text-center leading-tight text-balance sm:text-start md:whitespace-nowrap">{builder.steps[id]}</span>
              </button>
              {i < STEPS.length - 1 && <span aria-hidden className="hidden h-px w-3 shrink-0 bg-line sm:block" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
