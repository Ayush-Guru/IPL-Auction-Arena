import { useEffect, type CSSProperties, type ReactNode } from 'react';

type GameStageProps = {
  /** Screen content. Rendered inside the stage box - never portal it to body. */
  children: ReactNode;
  /** Extra class for the stage box (per-screen hook). */
  className?: string;
  /** Page background image, painted on the full viewport behind the stage. */
  background?: string;
  /** Optional literal CSS background (used when no image is needed). */
  backgroundStyle?: CSSProperties;
};

/**
 * Shared 16:9 stage wrapper.
 *
 * The stage is always 80rem x 45rem. `html.stage-active` recalculates the root
 * font-size (1rem = 1/80 of the stage width), so every rem inside the stage
 * scales with the device while the layout itself never reflows.
 *
 * Must wrap every screen; modals/popovers/toasts stay inside it (no portals).
 */
export function GameStage({ children, className, background, backgroundStyle }: GameStageProps) {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('stage-active');
    return () => root.classList.remove('stage-active');
  }, []);

  return (
    <div className="stage-host">
      <div
        className="stage-host-bg"
        aria-hidden="true"
        style={background ? { backgroundImage: `url('${background}')`, ...backgroundStyle } : backgroundStyle}
      />
      <div className={`game-stage${className ? ` ${className}` : ''}`}>
        <div className="stage-safe">{children}</div>
      </div>
    </div>
  );
}
