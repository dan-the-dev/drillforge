"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

const MIN_WIDTH = 260;
const MAX_WIDTH_CAP = 680;
const COLLAPSED_WIDTH = 44;
const LG_QUERY = "(min-width: 1024px)";

export function clampYamlWidth(width: number, viewportWidth: number): number {
  const max = Math.min(
    MAX_WIDTH_CAP,
    Math.max(MIN_WIDTH + 40, Math.floor(viewportWidth * 0.62)),
  );
  return Math.min(Math.max(width, MIN_WIDTH), max);
}

export interface YamlSideDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  widthPx: number;
  onWidthChange: (width: number) => void;
  children: ReactNode;
}

export function YamlSideDrawer({
  open,
  onOpenChange,
  widthPx,
  onWidthChange,
  children,
}: YamlSideDrawerProps) {
  const dragRef = useRef<{ startX: number; startW: number } | null>(null);
  const widthRef = useRef(widthPx);
  const onWidthChangeRef = useRef(onWidthChange);
  const [isDesktop, setIsDesktop] = useState(false);

  useLayoutEffect(() => {
    widthRef.current = widthPx;
    onWidthChangeRef.current = onWidthChange;
  }, [widthPx, onWidthChange]);

  useEffect(() => {
    const mq = window.matchMedia(LG_QUERY);
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const onWinResize = () => {
      onWidthChangeRef.current(
        clampYamlWidth(widthRef.current, window.innerWidth),
      );
    };
    window.addEventListener("resize", onWinResize);
    return () => window.removeEventListener("resize", onWinResize);
  }, []);

  useEffect(() => {
    if (!open) {
      dragRef.current = null;
      return;
    }
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (d == null) {
        return;
      }
      const delta = d.startX - e.clientX;
      onWidthChangeRef.current(
        clampYamlWidth(d.startW + delta, window.innerWidth),
      );
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [open]);

  const beginResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!open || !isDesktop) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      dragRef.current = { startX: e.clientX, startW: widthRef.current };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [open, isDesktop],
  );

  const asideWidth = open ? widthPx : COLLAPSED_WIDTH;

  return (
    <aside
      style={isDesktop ? { width: asideWidth } : undefined}
      className={[
        "flex shrink-0 flex-col border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950",
        "max-lg:w-full max-lg:border-t lg:h-full lg:min-h-0 lg:border-l lg:border-t-0 lg:transition-[width] lg:duration-200 lg:ease-out",
        open ? "max-lg:h-[min(50vh,420px)]" : "max-lg:h-12",
      ].join(" ")}
      aria-label="Pannello YAML"
    >
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-zinc-200 px-2 dark:border-zinc-800">
        {open ? (
          <>
            <span className="truncate pl-1 text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
              YAML
            </span>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="rounded-md p-2 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              title="Chiudi pannello YAML"
              aria-expanded="true"
            >
              <span className="sr-only">Chiudi pannello YAML</span>
              <span aria-hidden className="text-lg leading-none">
                »
              </span>
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => onOpenChange(true)}
            className="flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-md py-1 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            title="Apri pannello YAML"
            aria-expanded="false"
          >
            <span aria-hidden className="text-base leading-none">
              «
            </span>
            <span className="max-w-[2.5rem] text-center text-[10px] font-medium leading-tight">
              YAML
            </span>
          </button>
        )}
      </div>

      {open ? (
        <div className="flex min-h-0 min-w-0 flex-1 flex-row">
          {isDesktop ? (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Trascina per ridimensionare il pannello YAML"
              className="group relative w-2 shrink-0 cursor-col-resize touch-none border-r border-zinc-200 bg-zinc-100 hover:bg-zinc-200 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800 lg:w-2.5"
              onPointerDown={beginResize}
            >
              <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-zinc-300 group-hover:bg-zinc-400 dark:bg-zinc-600 dark:group-hover:bg-zinc-500" />
            </div>
          ) : null}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            {children}
          </div>
        </div>
      ) : null}
    </aside>
  );
}
