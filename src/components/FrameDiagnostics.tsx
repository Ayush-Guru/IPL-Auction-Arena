import { useEffect, useRef, useState } from 'react';
import { observeCanvasFrames, summarizeFrames, type FrameSample } from '../lib/frame-pacer';

/** Explicit, device-local diagnostic: never stores or sends performance data. */
export function FrameDiagnostics() {
  const [recording, setRecording] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof summarizeFrames> | null>(null);
  const samples = useRef<FrameSample[]>([]);
  useEffect(() => {
    if (!recording) return;
    samples.current = [];
    const unsubscribe = observeCanvasFrames(sample => { if (samples.current.length < 1500) samples.current.push(sample); });
    const timer = window.setTimeout(() => { setResult(summarizeFrames(samples.current)); setRecording(false); }, 10000);
    return () => { unsubscribe(); clearTimeout(timer); };
  }, [recording]);
  return <details className="frame-diagnostics"><summary>Device performance check</summary>
    <p>Run during live Cinema playback with the screen visible. Measures canvas drawing only; nothing is sent or saved.</p>
    <button type="button" disabled={recording} onClick={() => { setResult(null); setRecording(true); }}>{recording ? 'Measuring for 10 seconds…' : 'Measure this device'}</button>
    <div aria-live="polite">{result && (result.samples < 20 ? <p>Not enough active frames. Play more deliveries and try again.</p> : <p>Canvas cadence: {result.fps.toFixed(1)} FPS (median {result.medianMs.toFixed(1)} ms; p95 {result.p95Ms.toFixed(1)} ms), drawing p95 {result.drawP95Ms.toFixed(1)} ms · {result.samples} intervals.{result.reducedCeiling ? ' Adaptive 30 FPS ceiling used.' : ''} This is not whole-page performance.</p>)}</div>
  </details>;
}
