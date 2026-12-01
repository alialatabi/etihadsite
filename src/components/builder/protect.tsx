'use client';

import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils';

/**
 * Deterrents for a customer's AI design preview (the picture is already low resolution and watermarked on the server,
 * so these only raise the effort of a casual screenshot): no context menu, no drag, no selection, and the picture
 * blurs while the window is not in front (task switch, devtools, print dialog, PrintScreen key).
 */

/** How long the picture stays blurred after the PrintScreen key (ms). */
const PRINT_SCREEN_MS = 1500;

/** One shared set of window listeners for every frame on the page; they exist only while a frame is mounted. */
let blurred = false;
let printScreenUntil = false;
let printing = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function compute(): boolean {
  if (typeof document === 'undefined') return false;
  return blurred || document.hidden || printScreenUntil || printing;
}

let snapshot = false;
function update() {
  const next = compute();
  if (next === snapshot) return;
  snapshot = next;
  listeners.forEach((l) => l());
}

const onBlur = () => {
  blurred = true;
  update();
};
const onFocus = () => {
  blurred = false;
  update();
};
const onVisibility = () => {
  // Some phone and in-app browsers fire blur on an app switch and no focus on return: visible again clears it.
  if (!document.hidden) blurred = false;
  update();
};
const onKeyUp = (e: KeyboardEvent) => {
  if (e.key !== 'PrintScreen') return;
  printScreenUntil = true;
  update();
  clearTimeout(timer);
  timer = setTimeout(() => {
    printScreenUntil = false;
    update();
  }, PRINT_SCREEN_MS);
};
const onBeforePrint = () => {
  printing = true;
  update();
};
const onAfterPrint = () => {
  printing = false;
  update();
};

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0 && typeof window !== 'undefined') {
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    // A press on the page means it is in front again, even where a browser sent blur and never focus.
    window.addEventListener('pointerdown', onFocus);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    document.addEventListener('visibilitychange', onVisibility);
    update();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pointerdown', onFocus);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
      document.removeEventListener('visibilitychange', onVisibility);
      clearTimeout(timer);
      blurred = false;
      printScreenUntil = false;
      printing = false;
      snapshot = false;
    }
  };
}

const getSnapshot = () => snapshot;
const getServerSnapshot = () => false;

/** True while the page should hide the design: window blurred, tab hidden, PrintScreen pressed (about 1.5 s) or printing. */
export function useCaptureGuard(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Stops the browser's own menu and drag-out of a picture. */
export const blockDefault = (e: { preventDefault: () => void }) => e.preventDefault();

/** The frame's guards: no context menu, no drag-out. */
export const frameHandlers = { onContextMenu: blockDefault, onDragStart: blockDefault } as const;

function Frame({ className, children }: { className?: string; children: React.ReactNode }) {
  const hidden = useCaptureGuard();
  return (
    <div
      data-protected=""
      {...frameHandlers}
      className={cn(
        'design-protected relative select-none [-webkit-touch-callout:none] [&_img]:pointer-events-none [&_image]:pointer-events-none [&_img]:[-webkit-user-drag:none]',
        hidden && 'blur-2xl',
        className,
      )}
    >
      {children}
      {/* A transparent layer over the picture: a press, a long press or a drag lands here, never on the image. */}
      <div aria-hidden="true" data-protect-overlay="" className="absolute inset-0 z-10" {...frameHandlers} />
    </div>
  );
}

/**
 * Wraps a customer AI design picture. With `enabled` false it renders the children as they are (no wrapper), so the
 * same markup serves an uploaded design and the staff pages unchanged. `className` lands on the wrapper.
 */
export function ProtectedFrame({ enabled = true, className, children }: { enabled?: boolean; className?: string; children: React.ReactNode }) {
  if (!enabled) return className ? <div className={className}>{children}</div> : <>{children}</>;
  return <Frame className={className}>{children}</Frame>;
}
