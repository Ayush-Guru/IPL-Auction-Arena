/** A gentle illustrated treatment: smooth detail, reduce the palette, and ink strong edges. */
export function cartoonPixels(source: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  if (width < 1 || height < 1 || source.length !== width * height * 4) throw new Error('Invalid image data');
  const out = new Uint8ClampedArray(source.length);
  const luminance = (index: number) => source[index] * 0.299 + source[index + 1] * 0.587 + source[index + 2] * 0.114;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const left = (y * width + Math.max(0, x - 1)) * 4;
    const right = (y * width + Math.min(width - 1, x + 1)) * 4;
    const up = (Math.max(0, y - 1) * width + x) * 4;
    const down = (Math.min(height - 1, y + 1) * width + x) * 4;
    const edge = Math.abs(luminance(left) - luminance(right)) + Math.abs(luminance(up) - luminance(down));
    const ink = edge > 80 ? 0.78 : 1;
    for (let c = 0; c < 3; c++) {
      const smooth = (source[i + c] * 4 + source[left + c] + source[right + c] + source[up + c] + source[down + c]) / 8;
      const painted = Math.round(smooth / 24) * 24;
      out[i + c] = (source[i + c] * 0.4 + painted * 0.6) * ink;
    }
    out[i + 3] = source[i + 3];
  }
  return out;
}

// Memory-only cache: portraits are derived in the browser and are never uploaded.
const portraits = new Map<string, Promise<string | null>>();
export function cartoonPortrait(url: string): Promise<string | null> {
  const cached = portraits.get(url);
  if (cached) return cached;
  const job = new Promise<string | null>((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    let finished = false;
    const done = (value: string | null) => { if (!finished) { finished = true; window.clearTimeout(timer); resolve(value); } };
    const timer = window.setTimeout(() => done(null), 8000);
    image.onerror = () => done(null);
    image.onload = () => {
      const render = () => {
        if (finished) return;
        try {
          const scale = Math.min(1, 256 / Math.max(image.naturalWidth, image.naturalHeight));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          const context = canvas.getContext('2d', { willReadFrequently: true });
          if (!context) return done(null);
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
          pixels.data.set(cartoonPixels(pixels.data, canvas.width, canvas.height));
          context.putImageData(pixels, 0, 0);
          done(canvas.toDataURL('image/webp', 0.9));
        } catch { done(null); } // Cross-origin images without permission keep the normal photo.
      };
      const idle = (window as unknown as { requestIdleCallback?: (callback: () => void, options: { timeout: number }) => number }).requestIdleCallback;
      if (idle) idle.call(window, render, { timeout: 3000 });
      else window.setTimeout(render, 0);
    };
    image.src = url;
  });
  if (portraits.size >= 80) portraits.delete(portraits.keys().next().value!);
  portraits.set(url, job);
  return job;
}
