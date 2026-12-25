// Wait for the actual DOM images, including cached ones. A failed poster
// must not keep the rest of the hall locked.
export async function prepareHall(
  images: HTMLImageElement[],
  signal: AbortSignal
) {
  await Promise.all(
    images.map(async image => {
      if (!image.complete && !signal.aborted) {
        await new Promise<void>(resolve => {
          function settle() {
            image.removeEventListener("load", settle);
            image.removeEventListener("error", settle);
            signal.removeEventListener("abort", settle);
            resolve();
          }
          image.addEventListener("load", settle);
          image.addEventListener("error", settle);
          signal.addEventListener("abort", settle);
          if (image.complete) settle();
        });
      }
      if (!signal.aborted && image.naturalWidth && image.decode) {
        try {
          await image.decode();
        } catch {
          /* The image element handles errors. */
        }
      }
    })
  );
}
