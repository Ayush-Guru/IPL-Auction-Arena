import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useModalFocus } from './useModalFocus';

export function CommandDrawer({ title, label, children }: { title: string; label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="command-drawer-trigger" onClick={() => setOpen(true)} aria-haspopup="dialog">{label ?? title} ↗</button>
    {open && <DrawerPanel title={title} onClose={() => setOpen(false)}>{children}</DrawerPanel>}
  </>;
}

function DrawerPanel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const focus = useModalFocus(onClose);
  return createPortal(<div className="command-drawer-backdrop" onClick={onClose}>
    <div className="command-drawer" ref={focus} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}>
      <header><h2>{title}</h2><button type="button" onClick={onClose} aria-label="Close panel">×</button></header>
      <div className="command-drawer-body">{children}</div>
    </div>
  </div>, document.body);
}
