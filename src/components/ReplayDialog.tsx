import { createPortal } from 'react-dom';
import { stagePortalTarget } from '../lib/stage-portal';
import type { Delivery } from '../types';
import { playerById } from '../lib/players';
import { deliveryOutcome } from '../lib/match-events';
import { useModalFocus } from './useModalFocus';
import { CanvasStadium } from './CanvasStadium';

export interface ReplayMoment { ball: Delivery; key: string; label: string; battingColor: string; fieldingColor: string }
export function ReplayDialog({ moment, paused, onClose }: { moment: ReplayMoment; paused: boolean; onClose: () => void }) {
  const focus = useModalFocus(onClose);
  return createPortal(<div className="modal-backdrop" onClick={onClose}><div ref={focus} className="modal replay-dialog" tabIndex={-1} role="dialog" aria-modal="true" aria-label="Highlight replay" onClick={event => event.stopPropagation()}><button className="modal-close" type="button" aria-label="Close replay" onClick={onClose}>×</button><h3>Highlight replay · {moment.label}</h3><p>{playerById(moment.ball.bowlerId).name} to {playerById(moment.ball.batterId).name} · {deliveryOutcome(moment.ball)}</p><CanvasStadium ball={moment.ball} ballKey={moment.key} battingColor={moment.battingColor} fieldingColor={moment.fieldingColor} paused={paused} duration={1800} /><p className="small muted">Illustrative replay of a revealed ball. The live match continues independently.</p></div></div>, stagePortalTarget());
}
