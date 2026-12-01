import { builder } from '@/content/ar';
import { Builder } from '@/components/builder/Builder';
import { BrandMark, Chip, StepNumber, cardCls, typeCls } from '@/components/curves';
import { fillLtr } from '@/components/fill-ltr';
import { aiReady } from '@/lib/ai/ready';
import { getSettings, toPublicSettings } from '@/lib/settings';
import { cn } from '@/lib/utils';

// ISR: prerendered, regenerated hourly and on an admin save (revalidatePath('/', 'layout') in admin/actions.ts); force-static makes cookies()/headers() read empty, so never read them here.
export const dynamic = 'force-static';
export const revalidate = 3600;

const flow = builder.hero.flow;

/**
 * Every step card is a link down to the order form, which opens on the shape choice (owner request:
 * customers kept tapping the steps). The list is an aria-hidden decorative copy of the sr-only <h1>, so the
 * cards are taken out of the tab order; keyboard and screen-reader users reach the form next anyway.
 */
const TO_SHAPE = '#builder';

/** Three calm white cards and the goal as the one dark featured card. Leaf cards only, so the hover lift is safe. */
const CARD_BASE =
  'anim-rise flex h-full min-h-16 items-center gap-3 p-4 md:p-4 transition-[translate,box-shadow] motion-reduce:transition-none hover:-translate-y-0.5 hover:shadow-raised motion-reduce:hover:translate-y-0';
const CARD_LIGHT = cn(cardCls('white', 'sm'), CARD_BASE);
const CARD_GOAL = cn(cardCls('dark', 'sm'), CARD_BASE, 'shadow-raised');

export default async function HomePage() {
  const settings = await getSettings();
  return (
    <>
      <section className="mx-auto flex max-w-6xl flex-col items-center px-4 pb-6 pt-10 text-center sm:px-6 md:pt-16">
        <BrandMark size={56} priority />
        <Chip className="mt-4 bg-white">{builder.hero.badge}</Chip>
        {/* One accessible heading; the step cards below are a decorative copy. */}
        <h1 className="sr-only">{flow.join(' ← ')}</h1>
        <ol aria-hidden className="mt-8 grid w-full grid-cols-2 gap-3 text-start md:grid-cols-4 md:gap-4">
          {flow.map((label, i) => {
            const goal = i === flow.length - 1;
            return (
              <li key={label}>
                <a
                  href={TO_SHAPE}
                  tabIndex={-1}
                  className={goal ? CARD_GOAL : CARD_LIGHT}
                  style={{ animationDelay: `${i * 60}ms` }}
                >
                  <StepNumber n={i + 1} tone={goal ? 'white' : 'ink'} size="md" />
                  <span className={cn('text-base font-bold leading-snug sm:text-lg md:text-xl', goal ? 'text-dark-text' : 'text-ink')}>{label}</span>
                </a>
              </li>
            );
          })}
        </ol>
        <p className={cn(typeCls.lead, 'mx-auto mt-8 max-w-2xl text-center')}>
          {fillLtr(builder.hero.subtitle, { shop: <span className="font-bold text-ink">{settings.shopName}</span> })}
        </p>
      </section>
      <Builder settings={toPublicSettings(settings)} aiReady={aiReady(settings)} />
    </>
  );
}
