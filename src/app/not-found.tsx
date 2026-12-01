import { pages } from '@/content/ar';
import { Ltr } from '@/components/Ltr';
import { Card, Headline, typeCls } from '@/components/curves';
import { CtaLink } from '@/components/shell/CtaLink';
import { cn } from '@/lib/utils';

export default function NotFound() {
  const t = pages.notFound;
  return (
    <Card
      as="section"
      size="lg"
      className="mx-4 my-12 flex flex-col items-center py-14 text-center sm:mx-auto sm:my-20 sm:max-w-xl sm:py-20 md:py-20"
    >
      <p className="text-7xl font-bold leading-none text-ink sm:text-8xl">
        <Ltr>{t.code}</Ltr>
      </p>
      <Headline as="h1" size="h1" className="mt-6">
        {t.title}
      </Headline>
      <p className={cn(typeCls.lead, 'mt-4')}>{t.body}</p>
      <CtaLink href="/" className="mt-8">
        {t.home}
      </CtaLink>
    </Card>
  );
}
