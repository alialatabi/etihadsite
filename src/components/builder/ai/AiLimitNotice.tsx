import { MessageCircle, TriangleAlert } from 'lucide-react';
import { builder } from '@/content/ar';
import { whatsappUrl } from '@/lib/parse/phone';
import { aiLimitWhatsappText } from './ai-logic';
import { cn } from '@/lib/utils';
import { noteCls, whatsappCls } from '@/components/curves';

/**
 * The daily AI limit is reached: the limit text and, when the shop has a WhatsApp number, a link that opens a chat
 * with the customer's idea already written. The link sits below the box (the box text is a paragraph).
 */
export function AiLimitNotice({ whatsapp, idea }: { whatsapp: string; idea: string }) {
  return (
    <div className="space-y-4">
      <div role="status" className={cn(noteCls('error'), 'flex items-start gap-4')}>
        <TriangleAlert className="size-5 shrink-0" aria-hidden />
        <p className="min-w-0 flex-1">{builder.ai.errors.ip_limit}</p>
      </div>
      {whatsapp && (
        <a
          href={whatsappUrl(whatsapp, aiLimitWhatsappText(idea))}
          target="_blank"
          rel="noopener noreferrer"
          className={whatsappCls}
        >
          <MessageCircle className="size-5" aria-hidden />
          {builder.ai.limitWhatsapp.button}
        </a>
      )}
    </div>
  );
}
