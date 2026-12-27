/**
 * Portal target for modals, sheets, popovers and toasts.
 *
 * Inside the 16:9 stage everything renders within the stage so overlays scale
 * with the rest of the layout. Screens that are not converted yet fall back to
 * document.body, which keeps their behaviour exactly as before.
 */
export function stagePortalTarget(): HTMLElement {
  return document.querySelector<HTMLElement>('.game-stage') ?? document.body;
}
