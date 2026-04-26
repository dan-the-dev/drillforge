/**
 * Maps a pointer position in screen space to SVG user coordinates (viewBox units).
 */
export function clientPointToViewBox(
  svg: SVGSVGElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const pt = svg.createSVGPoint();
  pt.x = clientX;
  pt.y = clientY;
  const ctm = svg.getScreenCTM();
  if (ctm == null) {
    return { x: 50, y: 50 };
  }
  const p = pt.matrixTransform(ctm.inverse());
  return {
    x: clampUnit(p.x),
    y: clampUnit(p.y),
  };
}

function clampUnit(n: number): number {
  if (!Number.isFinite(n)) {
    return 50;
  }
  return Math.min(100, Math.max(0, n));
}
