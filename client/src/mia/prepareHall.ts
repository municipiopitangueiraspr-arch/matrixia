// Wait for the actual DOM images (including cached ones). A broken or stalled
// non-critical image is replaced by an explicit fallback, never by an endless
// blocking animation. Authorization itself is not subject to this fallback.
export const HALL_MEDIA_TIMEOUT_MS = 15000;

function awaitImage(
  image: HTMLImageElement,
  signal: AbortSignal,
  timeoutMs: number
): Promise<boolean> {
  return new Promise(resolve => {
    let settled = false;
    let decoding = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (available: boolean) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      image.removeEventListener("load", loaded);
      image.removeEventListener("error", unavailable);
      signal.removeEventListener("abort", unavailable);
      resolve(available);
    };
    const unavailable = () => finish(false);
    const loaded = () => {
      if (settled || decoding) return;
      if (signal.aborted || !image.naturalWidth) return unavailable();
      if (typeof image.decode !== "function") return finish(true);
      decoding = true;
      try {
        void Promise.resolve(image.decode()).then(() => finish(true), unavailable);
      } catch {
        unavailable();
      }
    };
    if (signal.aborted) return unavailable();
    signal.addEventListener("abort", unavailable, { once: true });
    image.addEventListener("load", loaded);
    image.addEventListener("error", unavailable);
    timer = setTimeout(unavailable, timeoutMs);
    // Check after subscribing, so a cache hit or a very fast request cannot
    // occur between the first check and the installation of the listeners.
    if (image.complete) loaded();
  });
}

export async function prepareHall(
  images: HTMLImageElement[],
  signal: AbortSignal,
  timeoutMs = HALL_MEDIA_TIMEOUT_MS
): Promise<HTMLImageElement[]> {
  const results = await Promise.all(
    images.map(image => awaitImage(image, signal, timeoutMs))
  );
  return signal.aborted ? [] : images.filter((_, i) => !results[i]);
}
