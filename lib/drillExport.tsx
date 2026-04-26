"use client";

import { DrillRenderer } from "@/components/DrillRenderer";
import { loadBrandLogoInfo } from "@/lib/brandLogo";
import type { MovementPathSegment } from "@/lib/buildDrawModeMovementPaths";
import type { DrillField, DrillRenderModel } from "@/lib/drillTypes";
import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";

const EXPORT_WIDTH_PX = 720;

function getFieldAspectRatio(field: DrillField): number {
  const long = 2;
  const short = 1;
  if (field.type === "full") {
    return field.orientation === "horizontal" ? long / short : short / long;
  }
  const halfLong = long / 2;
  return field.orientation === "horizontal"
    ? halfLong / short
    : short / halfLong;
}

export function sanitizeDrillFileBase(name: string | undefined): string {
  const raw = (name?.trim() || "drill")
    .replace(/[/\\?%*:|"<>]/g, "-")
    .replace(/\s+/g, "-");
  const cleaned = raw
    .replace(/[^a-z0-9-_]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return cleaned.length > 0 ? cleaned : "drill";
}

function downloadBlob(blob: Blob, filename: string): void {
  const a = document.createElement("a");
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function pickWebmMimeType(): string | undefined {
  const candidates = [
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  for (const m of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) {
      return m;
    }
  }
  return undefined;
}

async function svgToImageData(
  svg: SVGSVGElement,
  width: number,
  height: number,
): Promise<ImageData> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  const xml = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Failed to load SVG as image"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx == null) {
      throw new Error("Canvas 2D context unavailable");
    }
    ctx.fillStyle = "#15803d";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return ctx.getImageData(0, 0, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function captureDrillToImageData(
  renderModel: DrillRenderModel,
  options: {
    showPlayerNames: boolean;
    movementPaths?: readonly MovementPathSegment[];
  },
): Promise<{ imageData: ImageData; width: number; height: number }> {
  const aspect = getFieldAspectRatio(renderModel.field);
  const width = Math.round(EXPORT_WIDTH_PX);
  const height = Math.max(1, Math.round(width / aspect));

  const host = document.createElement("div");
  host.style.position = "fixed";
  host.style.left = "-12000px";
  host.style.top = "0";
  host.style.width = `${width}px`;
  host.style.height = `${height}px`;
  host.style.background = "#e4e4e7";
  host.style.overflow = "hidden";
  document.body.appendChild(host);

  let root: Root | null = null;
  try {
    const brandLogoInfo = await loadBrandLogoInfo();
    root = createRoot(host);
    flushSync(() => {
      root!.render(
        <DrillRenderer
          drill={renderModel}
          frameIndex={0}
          showPlayerNames={options.showPlayerNames}
          movementPaths={options.movementPaths}
          brandLogoInfo={brandLogoInfo ?? undefined}
          className="max-w-none h-full w-full rounded-none border-0 bg-transparent shadow-none"
        />,
      );
    });
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    await new Promise<void>((r) => setTimeout(r, 80));
    const svg = host.querySelector("svg");
    if (svg == null) {
      throw new Error("Export: no SVG rendered");
    }
    const imageData = await svgToImageData(svg, width, height);
    return { imageData, width, height };
  } finally {
    root?.unmount();
    host.remove();
  }
}

export async function exportDrillToPngBlob(
  renderModel: DrillRenderModel,
  options: {
    showPlayerNames: boolean;
    movementPaths?: readonly MovementPathSegment[];
  },
): Promise<Blob> {
  const { imageData, width, height } = await captureDrillToImageData(
    renderModel,
    options,
  );
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (ctx == null) {
    throw new Error("Canvas 2D context unavailable");
  }
  ctx.putImageData(imageData, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/png"),
  );
  if (blob == null) {
    throw new Error("PNG encoding failed");
  }
  return blob;
}

/**
 * Records each drill frame to a WebM via MediaRecorder + canvas.captureStream().
 * Each frame stays on the canvas for `frameDurationMs` (wall clock), matching editor playback.
 * Uses captureStream() with no frame cap so fast timings are not dropped by a low stream fps.
 */
export async function exportDrillToWebmBlob(
  renderModels: readonly DrillRenderModel[],
  options: {
    showPlayerNames: boolean;
    /** Milliseconds each frame remains visible — must match editor `computePlaybackIntervalMs`. */
    frameDurationMs: number;
  },
): Promise<Blob> {
  if (typeof MediaRecorder === "undefined") {
    throw new Error("Video export needs MediaRecorder (use a current browser).");
  }
  if (renderModels.length === 0) {
    throw new Error("No frames to export");
  }

  const frameMsRaw = options.frameDurationMs;
  const frameMs =
    Number.isFinite(frameMsRaw) && frameMsRaw > 0 ? frameMsRaw : 1000 / 12;

  const mimeType = pickWebmMimeType();
  if (mimeType == null) {
    throw new Error("WebM recording is not supported in this browser.");
  }

  const canvas = document.createElement("canvas");
  const chunks: BlobPart[] = [];

  const first = await captureDrillToImageData(renderModels[0], {
    showPlayerNames: options.showPlayerNames,
  });
  canvas.width = first.width;
  canvas.height = first.height;
  const ctx = canvas.getContext("2d");
  if (ctx == null) {
    throw new Error("Canvas 2D context unavailable");
  }

  const stream = canvas.captureStream();
  const recorder = new MediaRecorder(stream, { mimeType });

  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onerror = () => reject(new Error("MediaRecorder error"));
    recorder.onstop = () => resolve();
  });
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) {
      chunks.push(e.data);
    }
  };

  recorder.start(250);

  const tStart = performance.now();
  ctx.putImageData(first.imageData, 0, 0);
  await sleep(Math.max(0, tStart + frameMs - performance.now()));

  for (let i = 1; i < renderModels.length; i += 1) {
    const { imageData } = await captureDrillToImageData(renderModels[i], {
      showPlayerNames: options.showPlayerNames,
    });
    ctx.putImageData(imageData, 0, 0);
    await sleep(
      Math.max(0, tStart + (i + 1) * frameMs - performance.now()),
    );
  }

  await sleep(100);
  recorder.stop();
  await stopped;

  const outType = recorder.mimeType || mimeType;
  return new Blob(chunks, { type: outType });
}

export function downloadDrillExport(blob: Blob, filename: string): void {
  downloadBlob(blob, filename);
}
