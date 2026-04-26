export type BrandLogoInfo = {
  dataUrl: string;
  aspect: number;
};

let cache: BrandLogoInfo | null = null;
let inflight: Promise<BrandLogoInfo | null> | null = null;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Unexpected FileReader result"));
      }
    };
    reader.onerror = () => reject(new Error("FileReader failed"));
    reader.readAsDataURL(blob);
  });
}

/**
 * Loads `/logo.png` once, returns a data URL + aspect ratio for inline SVG `<image>`
 * (required so exports that serialize SVG still paint the logo on canvas).
 */
export function loadBrandLogoInfo(): Promise<BrandLogoInfo | null> {
  if (typeof window === "undefined") {
    return Promise.resolve(null);
  }
  if (cache != null) {
    return Promise.resolve(cache);
  }
  if (inflight != null) {
    return inflight;
  }
  inflight = (async (): Promise<BrandLogoInfo | null> => {
    try {
      const res = await fetch("/logo.png");
      if (!res.ok) {
        return null;
      }
      const blob = await res.blob();
      const dataUrl = await blobToDataUrl(blob);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Logo image decode failed"));
        img.src = dataUrl;
      });
      const aspect =
        img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
      const info: BrandLogoInfo = { dataUrl, aspect };
      cache = info;
      return info;
    } catch {
      return null;
    }
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}
