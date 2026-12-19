import { useEffect, useRef } from 'react';

const modalStack: HTMLElement[] = [];
let previousOverflow = '';

/** Move focus into an open dialog, keep Tab inside it, and restore focus on close. */
export function useModalFocus(onClose: () => void) {
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const root = dialog.current;
    if (!root) return;
    if (modalStack.length === 0) { previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
    modalStack.push(root);
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusable = () => Array.from(root.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')).filter((element) => element.getClientRects().length > 0);
    (focusable()[0] ?? root).focus();
    const keydown = (event: KeyboardEvent) => {
      if (modalStack[modalStack.length - 1] !== root) return;
      if (event.key === 'Escape') { event.preventDefault(); close.current(); return; }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) { event.preventDefault(); root.focus(); return; }
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !root.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', keydown);
    return () => {
      document.removeEventListener('keydown', keydown);
      const wasTop = modalStack[modalStack.length - 1] === root;
      const index = modalStack.indexOf(root);
      if (index !== -1) modalStack.splice(index, 1);
      if (modalStack.length === 0) document.body.style.overflow = previousOverflow;
      if (wasTop && previous?.isConnected) previous.focus();
    };
  }, []);
  return dialog;
}
