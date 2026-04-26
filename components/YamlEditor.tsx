import { YamlCodeMirror } from "@/components/YamlCodeMirror";

export interface YamlEditorProps {
  value: string;
  onChange: (value: string) => void;
  onShow: () => void;
  error: string | null;
  /** Sidebar: fills vertical space next to the preview. */
  variant?: "default" | "sidebar";
  className?: string;
}

export function YamlEditor({
  value,
  onChange,
  onShow,
  error,
  variant = "default",
  className,
}: YamlEditorProps) {
  const isSidebar = variant === "sidebar";
  const rootClass = [
    "flex flex-col gap-3",
    isSidebar ? "min-h-0 min-w-0 flex-1" : "w-full max-w-3xl",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const mirrorClass = isSidebar
    ? "flex min-h-[min(45vh,22rem)] flex-1 flex-col [&>.cm-editor]:flex [&>.cm-editor]:min-h-0 [&>.cm-editor]:flex-1 [&>.cm-editor]:flex-col [&_.cm-scroller]:min-h-0 [&_.cm-scroller]:flex-1 [&_.cm-scroller]:overflow-auto"
    : undefined;

  const labelBlockClass = [
    "flex flex-col gap-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300",
    isSidebar ? "min-h-0 flex-1" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={rootClass}>
      <div className={labelBlockClass}>
        <span id="yaml-editor-label" className="shrink-0">
          Schema drill (YAML)
        </span>
        <YamlCodeMirror
          value={value}
          onChange={onChange}
          onSubmit={onShow}
          aria-labelledby="yaml-editor-label"
          aria-describedby={error ? "yaml-editor-error" : undefined}
          placeholder="meta:\n  name: …\n  duration: …\n  fps: …"
          className={mirrorClass}
        />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onShow}
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          Mostra
        </button>
        <span className="text-xs text-zinc-500 dark:text-zinc-500">
          Cmd+Enter / Ctrl+Enter
        </span>
      </div>
      {error ? (
        <p
          id="yaml-editor-error"
          className="max-h-40 shrink-0 overflow-y-auto whitespace-pre-wrap rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200"
          role="alert"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
