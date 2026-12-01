'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CircleCheck, MessageCircle } from 'lucide-react';
import { builder } from '@/content/ar';
import { Ltr } from '@/components/Ltr';
import { Button } from '@/components/ui/button';
import { Card, Headline, btnCls, ctaCls, typeCls } from '@/components/curves';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { SummaryCard } from '@/components/builder/SummaryCard';
import { loadSuccess, type OrderOk } from '@/components/builder/logic';
import { markOrderNoteSeen, shouldShowOrderNote } from '@/components/builder/order-note';
import { trackMetaPurchase } from '@/lib/meta/pixel.client';
import { cn } from '@/lib/utils';

export default function OrderSuccessPage() {
  const router = useRouter();
  const [res, setRes] = useState<OrderOk | null>(null);
  // Every order, single or multi-design, gets the "we check every design" popup once on arrival.
  const [noteOpen, setNoteOpen] = useState(false);

  useEffect(() => {
    const stored = loadSuccess();
    if (!stored) {
      router.replace('/');
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage is client-only
    setRes(stored);
    setNoteOpen(shouldShowOrderNote(stored.displayNo));
    trackMetaPurchase(stored.orderId, stored.summary.totalIqd);
  }, [router]);

  if (!res) return null;
  const waRequired = res.notified.telegram !== 'sent' && Boolean(res.whatsappUrl);

  return (
    <section className="mx-auto max-w-xl space-y-6 px-4 py-10">
      <Card className="text-center">
        <CircleCheck className="mx-auto size-14 text-success" aria-hidden />
        <Headline as="h1" size="h1" className="mt-4">
          {builder.success.title}
        </Headline>
        <p className={cn(typeCls.small, 'mt-4')}>{builder.success.subtitle}</p>
        <p className="mt-2 whitespace-nowrap text-[28px] font-bold leading-tight text-ink sm:text-[34px]">
          <Ltr>{res.displayNo}</Ltr>
        </p>
        <p className={cn(typeCls.lead, 'mt-4')}>{builder.success.body}</p>
      </Card>

      {waRequired && (
        <p role="alert" className="rounded-xl bg-brand-tint p-4 text-sm font-medium text-brand-ink">
          {builder.success.whatsappRequired}
        </p>
      )}

      <SummaryCard summary={res.summary} />

      <Dialog
        open={noteOpen}
        onOpenChange={(open) => {
          setNoteOpen(open);
          if (!open) markOrderNoteSeen(res.displayNo);
        }}
      >
        <DialogContent dir="rtl" showCloseButton={false} className="squircle rounded-2xl p-6 shadow-raised ring-0">
          <DialogTitle className={cn(typeCls.h3, 'text-ink')}>{builder.success.title}</DialogTitle>
          <DialogDescription className="text-base leading-relaxed text-ink">{builder.success.checkNote}</DialogDescription>
          <DialogClose render={<Button type="button" className={cn(ctaCls('md'), 'w-full')} />}>
            {builder.success.checkNoteClose}
          </DialogClose>
        </DialogContent>
      </Dialog>

      <div className="flex flex-col gap-3">
        {res.whatsappUrl && (
          <a
            href={res.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(
              'inline-flex items-center justify-center gap-2 rounded-pill bg-[#25d366] px-6 font-semibold text-[#052e16] transition-colors hover:bg-[#20bd5a] focus-visible:outline-solid focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-ink',
              waRequired ? 'min-h-14 text-lg' : 'min-h-12 text-base',
            )}
          >
            <MessageCircle className="size-5" aria-hidden />
            {builder.success.whatsapp}
          </a>
        )}
        <Link href="/" className={cn(btnCls('outline'), 'min-h-12')}>
          {builder.success.newOrder}
        </Link>
      </div>
    </section>
  );
}
