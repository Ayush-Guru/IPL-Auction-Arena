import { createPortal } from 'react-dom';
import { useModalFocus } from './useModalFocus';

export function ConfirmDialog({ title, message, action, onConfirm, onClose }: {
  title: string; message: string; action: string; onConfirm: () => void; onClose: () => void;
}) {
  const focus = useModalFocus(onClose);
  return createPortal(<div className="guru-confirm-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="guru-confirm" role="alertdialog" aria-modal="true" aria-labelledby="guru-confirm-title" aria-describedby="guru-confirm-message" ref={focus} tabIndex={-1}>
      <span>GURU · CONFIRM ACTION</span>
      <h2 id="guru-confirm-title">{title}</h2>
      <p id="guru-confirm-message">{message}</p>
      <div><button type="button" onClick={onClose}>Cancel</button><button type="button" className="guru-confirm-action" onClick={onConfirm}>{action}</button></div>
    </div>
  </div>, document.body);
}
