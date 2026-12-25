/** Clipboard that keeps working when the async Clipboard API is blocked.
    Browsers refuse `navigator.clipboard` outside a secure context, in a sandboxed
    iframe, or without the clipboard-write permission. The old code swallowed that
    failure, so the button looked dead. This helper falls back to a hidden textarea
    plus `execCommand('copy')` and reports when the caller has to copy by hand. */
export type CopyResult = 'copied' | 'manual';

function legacyCopy(text: string): boolean {
  const doc = (globalThis as { document?: Document }).document;
  if (!doc || typeof doc.execCommand !== 'function') return false;
  const area = doc.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('aria-hidden', 'true');
  area.style.position = 'fixed';
  area.style.top = '-2000px';
  area.style.left = '0';
  area.style.opacity = '0';
  area.style.pointerEvents = 'none';
  doc.body.appendChild(area);
  const previous = doc.activeElement as HTMLElement | null;
  let ok = false;
  try {
    area.focus();
    area.select();
    area.setSelectionRange(0, text.length);
    ok = doc.execCommand('copy');
  } catch {
    ok = false;
  } finally {
    doc.body.removeChild(area);
    previous?.focus?.();
  }
  return ok;
}

export async function copyText(text: string): Promise<CopyResult> {
  if (!text) return 'manual';
  const nav = (globalThis as { navigator?: Navigator }).navigator;
  const secure = (globalThis as { isSecureContext?: boolean }).isSecureContext !== false;
  if (nav?.clipboard?.writeText && secure) {
    try {
      await nav.clipboard.writeText(text);
      return 'copied';
    } catch {
      /* Permission denied or an iframe without clipboard-write: try the old path. */
    }
  }
  return legacyCopy(text) ? 'copied' : 'manual';
}

/** What a guest needs in the link; kept in one place so host and tests agree. */
export function inviteMessage(link: string, code: string): string {
  if (link && code) return `${link}`;
  if (link) return link;
  return code ? `Room code ${code}` : '';
}
