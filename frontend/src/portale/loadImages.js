// Fetches images with byte progress, turns them into decoded object URLs.
// A failed image is logged and falls back to its plain URL so the intro still plays.
export async function loadImages(urls, onProgress) {
  const loaded = urls.map(() => 0);
  const totals = urls.map(() => 0);
  const done = urls.map(() => false);

  const report = () => {
    const known = totals.every((t) => t > 0);
    const progress = known
      ? loaded.reduce((a, b) => a + b, 0) / totals.reduce((a, b) => a + b, 0)
      : done.filter(Boolean).length / urls.length;
    onProgress(Math.min(1, progress));
  };

  return Promise.all(
    urls.map(async (url, i) => {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        totals[i] = Number(res.headers.get('Content-Length')) || 0;
        const reader = res.body.getReader();
        const chunks = [];
        for (;;) {
          const { done: finished, value } = await reader.read();
          if (finished) break;
          chunks.push(value);
          loaded[i] += value.length;
          report();
        }
        const blob = new Blob(chunks, {
          type: res.headers.get('Content-Type') || 'image/webp'
        });
        const objectUrl = URL.createObjectURL(blob);
        const img = new Image();
        img.src = objectUrl;
        await img.decode();
        done[i] = true;
        report();
        return objectUrl;
      } catch (err) {
        console.error('Portale image failed to load', err);
        done[i] = true;
        report();
        return url;
      }
    })
  );
}
