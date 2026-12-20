/** Lightweight adaptive ceiling for the animated canvas; no persistent telemetry. */
export function createFramePacer() {
  let fps: 30 | 60 = 60, slow = 0, fast = 0;
  return {
    get fps() { return fps; },
    get interval() { return fps === 60 ? 16 : 33; },
    observe(frameGap: number, drawMs: number) {
      if (frameGap > 24 || drawMs > 12) { slow++; fast = 0; }
      else { slow = Math.max(0, slow - 1); if (frameGap > 0 && frameGap < 20 && drawMs < 8) fast++; else fast = 0; }
      if (fps === 60 && slow >= 6) { fps = 30; slow = 0; fast = 0; }
      // Avoid oscillation: wait for roughly two seconds of healthy 60 Hz frames.
      if (fps === 30 && fast >= 120) { fps = 60; slow = 0; fast = 0; }
    },
  };
}

export interface FrameSample { at: number; drawMs: number; ceiling: 30 | 60 }
const observers = new Set<(sample: FrameSample) => void>();
export function observeCanvasFrames(callback: (sample: FrameSample) => void) {
  observers.add(callback);
  return () => { observers.delete(callback); };
}
export function canvasFrameObserved() { return observers.size > 0; }
export function publishCanvasFrame(sample: FrameSample) { for (const callback of observers) callback(sample); }

export function summarizeFrames(samples: FrameSample[]) {
  const intervals: number[] = [];
  for (let i = 1; i < samples.length; i++) {
    const gap = samples[i].at - samples[i - 1].at;
    // Ignore animation gaps between deliveries: this is drawing cadence, not match speed.
    if (gap > 0 && gap <= 250) intervals.push(gap);
  }
  const percentile = (values: number[], p: number) => {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
  };
  const median = percentile(intervals, .5);
  return { samples: intervals.length, medianMs: median, p95Ms: percentile(intervals, .95), drawP95Ms: percentile(samples.map(s => s.drawMs), .95), fps: median ? 1000 / median : 0, reducedCeiling: samples.some(s => s.ceiling === 30) };
}
