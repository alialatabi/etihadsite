'use client';

import { useId, useRef, useState, type Ref } from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { LoaderCircle } from 'lucide-react';
import { builder } from '@/content/ar';
import { ctaCls, fieldCls } from '@/components/collage';
import { Ltr } from '@/components/Ltr';
import { Dialog, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { normalisePhone } from '@/lib/parse/phone';
import { submitPhoneGate } from './phone-gate-logic';

/**
 * The phone gate: shown over a blurred page when the first AI design appears on a device that has not given a phone.
 * It cannot be closed (no close button, Escape and outside presses are ignored): the customer enters a phone and
 * presses «استكمال التصميم». `open` is controlled by the builder (`phoneGateOpen`); passing the gate calls
 * `onRemember(964…)`, which keeps the phone on the device and closes the dialog.
 */
export function PhoneGateDialog({ open, uploadId, onRemember }: { open: boolean; uploadId?: string; onRemember: (e164: string) => void }) {
  return (
    <Dialog
      open={open}
      modal
      disablePointerDismissal
      // Only `open` going false (the phone was remembered) closes this dialog.
      onOpenChange={ignoreClose}
    >
      <DialogPortal>
        <DialogOverlay className="bg-black/40 backdrop-blur-md supports-backdrop-filter:backdrop-blur-md" />
        <DialogPrimitive.Popup
          data-slot="dialog-content"
          dir="rtl"
          className={cn(
            'fixed top-1/2 start-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 rtl:translate-x-1/2 -translate-y-1/2 gap-4 rounded-[2px] bg-white p-5 text-sm text-ink shadow-paper outline-none sm:max-w-md',
            'duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0',
          )}
        >
          <GateForm uploadId={uploadId} onRemember={onRemember} />
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}

/** Nothing closes the gate from inside: Escape, an outside press and focus leaving are all cancelled. */
export function ignoreClose(_next: boolean, details: { cancel: () => void }): void {
  details.cancel();
}

function GateForm({ uploadId, onRemember }: { uploadId?: string; onRemember: (e164: string) => void }) {
  const uid = useId();
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = async () => {
    if (sending) return;
    // A number that is plainly wrong is answered before any "sending" state: the focused field must not be disabled
    // (a disabled focused element loses focus and a phone closes its keyboard), and nothing is sent anyway.
    if (!normalisePhone(value)) {
      setInvalid(true);
      inputRef.current?.focus();
      return;
    }
    setSending(true);
    const res = await submitPhoneGate(value, uploadId, onRemember);
    if (res.status === 'invalid') {
      setInvalid(true); // the server refused it
      // The field stays read-only while sending (never disabled), so focus is kept; put it back if the button had it.
      inputRef.current?.focus();
    }
    // 'done': the builder closes the dialog (the phone is remembered); the form never stays disabled if it does not.
    setSending(false);
  };

  return (
    <PhoneGateFormView
      inputId={`phone-gate-${uid.replace(/[^a-zA-Z0-9]/g, '')}`}
      value={value}
      invalid={invalid}
      sending={sending}
      inputRef={inputRef}
      onChange={(v) => {
        setValue(v);
        if (invalid) setInvalid(false);
      }}
      onSubmit={() => void submit()}
    />
  );
}

/** The gate's markup (no state): the title, the phone field with its +964 prefix, the error or note, and the button. */
export function PhoneGateFormView({
  inputId,
  value,
  invalid,
  sending,
  inputRef,
  onChange,
  onSubmit,
}: {
  inputId: string;
  value: string;
  invalid: boolean;
  sending: boolean;
  /** Lets the gate put focus back on the field after a refused number. */
  inputRef?: Ref<HTMLInputElement>;
  onChange: (value: string) => void;
  onSubmit: () => void;
}) {
  const errId = `${inputId}-err`;
  const noteId = `${inputId}-note`;
  return (
    <form
      noValidate
      dir="rtl"
      className="grid gap-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        onSubmit();
      }}
    >
      <div className="grid gap-2">
        <DialogTitle className="font-heading text-xl leading-snug font-bold text-ink">{builder.phoneGate.title}</DialogTitle>
        <DialogDescription className="text-[15px] leading-relaxed text-ink-soft">{builder.phoneGate.body}</DialogDescription>
      </div>

      <div className="space-y-2">
        <Label htmlFor={inputId} className={fieldCls.label}>
          {builder.phoneGate.label}
        </Label>
        <div dir="ltr" className="flex items-center gap-2">
          <span className="flex h-12 items-center rounded-[2px] border border-input bg-news px-3 text-base font-medium tabular-nums text-ink" aria-hidden="true">
            <Ltr>+964</Ltr>
          </span>
          <Input
            ref={inputRef}
            id={inputId}
            type="tel"
            inputMode="numeric"
            dir="ltr"
            autoComplete="tel-national"
            placeholder={builder.phoneGate.placeholder}
            className={cn(fieldCls.input, 'h-12 text-lg md:text-lg')}
            aria-required="true"
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? errId : noteId}
            value={value}
            readOnly={sending}
            aria-busy={sending || undefined}
            onChange={(ev) => onChange(ev.target.value)}
          />
        </div>
        {invalid ? (
          <p id={errId} role="alert" className={fieldCls.error}>
            {builder.phoneGate.invalid}
          </p>
        ) : (
          <p id={noteId} className={fieldCls.hint}>
            {builder.phoneGate.note}
          </p>
        )}
      </div>

      <Button type="submit" disabled={sending} className={cn(ctaCls('md'), 'w-full')}>
        {sending ? (
          <>
            <LoaderCircle className="size-5 animate-spin" aria-hidden />
            {builder.phoneGate.sending}
          </>
        ) : (
          builder.phoneGate.button
        )}
      </Button>
    </form>
  );
}
