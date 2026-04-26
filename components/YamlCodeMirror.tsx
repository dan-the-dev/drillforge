"use client";

import { yaml } from "@codemirror/lang-yaml";
import { linter, lintGutter } from "@codemirror/lint";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import {
  EditorView,
  keymap,
  placeholder as cmPlaceholder,
} from "@codemirror/view";
import { basicSetup } from "codemirror";
import { useEffect, useLayoutEffect, useRef } from "react";
import { yamlEditorLintSource } from "@/lib/yamlCodemirrorLint";

export interface YamlCodeMirrorProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  "aria-describedby"?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  placeholder?: string;
  /** Merged onto the editor host (e.g. flex sizing in a sidebar). */
  className?: string;
}

const themeConfig = new Compartment();

const lightChrome = EditorView.theme(
  {
    "&": {
      borderRadius: "0.375rem",
      border: "1px solid rgb(212 212 216)",
      minHeight: "10rem",
      height: "100%",
      backgroundColor: "#ffffff",
    },
    ".cm-scroller": {
      fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
      fontSize: "13px",
      lineHeight: "1.5",
    },
    ".cm-content": { caretColor: "rgb(24 24 27)" },
    ".cm-gutters": {
      backgroundColor: "rgb(250 250 250)",
      color: "rgb(113 113 122)",
      borderRight: "1px solid rgb(228 228 231)",
      borderTopLeftRadius: "0.375rem",
      borderBottomLeftRadius: "0.375rem",
    },
    ".cm-activeLineGutter": { backgroundColor: "rgb(244 244 245)" },
  },
  { dark: false },
);

const darkChrome = EditorView.theme(
  {
    "&": {
      borderRadius: "0.375rem",
      border: "1px solid rgb(63 63 70)",
      minHeight: "10rem",
      height: "100%",
    },
    ".cm-scroller": {
      fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
      fontSize: "13px",
      lineHeight: "1.5",
    },
  },
  { dark: true },
);

function buildEditorExtensions(
  onDocChange: (value: string) => void,
  submit: () => void,
  placeholder: string | undefined,
  isDark: boolean,
): Extension[] {
  const list: Extension[] = [
    basicSetup,
    yaml(),
    linter(yamlEditorLintSource, { delay: 350 }),
    lintGutter(),
    EditorView.lineWrapping,
    EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        onDocChange(update.state.doc.toString());
      }
    }),
    keymap.of([
      {
        key: "Mod-Enter",
        run: () => {
          submit();
          return true;
        },
      },
    ]),
    themeConfig.of(isDark ? [oneDark, darkChrome] : lightChrome),
  ];
  if (placeholder) {
    list.push(cmPlaceholder(placeholder));
  }
  return list;
}

export function YamlCodeMirror({
  value,
  onChange,
  onSubmit,
  "aria-describedby": ariaDescribedBy,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  placeholder,
  className: hostClassName,
}: YamlCodeMirrorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onSubmitRef = useRef(onSubmit);
  const valueRef = useRef(value);
  const isDarkRef = useRef(false);

  useLayoutEffect(() => {
    onChangeRef.current = onChange;
    onSubmitRef.current = onSubmit;
    valueRef.current = value;
  });

  useEffect(() => {
    const root = hostRef.current;
    if (root == null) {
      return;
    }
    const isDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    isDarkRef.current = isDark;
    const state = EditorState.create({
      doc: valueRef.current,
      extensions: buildEditorExtensions(
        (next) => {
          onChangeRef.current(next);
        },
        () => {
          onSubmitRef.current?.();
        },
        placeholder,
        isDark,
      ),
    });
    const view = new EditorView({ state, parent: root });
    viewRef.current = view;

    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onScheme = () => {
      const dark = mq.matches;
      if (dark === isDarkRef.current) {
        return;
      }
      isDarkRef.current = dark;
      view.dispatch({
        effects: themeConfig.reconfigure(
          dark ? [oneDark, darkChrome] : lightChrome,
        ),
      });
    };
    mq.addEventListener("change", onScheme);

    return () => {
      mq.removeEventListener("change", onScheme);
      view.destroy();
      viewRef.current = null;
    };
  }, [placeholder]);

  useEffect(() => {
    const view = viewRef.current;
    if (view == null) {
      return;
    }
    const current = view.state.doc.toString();
    if (current === value) {
      return;
    }
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
    });
  }, [value]);

  const hostClass =
    `mt-1.5 w-full max-w-full overflow-hidden rounded-md shadow-sm ring-zinc-400 focus-within:ring-2 dark:ring-zinc-600${hostClassName ? ` ${hostClassName}` : ""}`;

  return (
    <div
      ref={hostRef}
      className={hostClass}
      role="region"
      aria-label={ariaLabelledBy == null ? ariaLabel : undefined}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
    />
  );
}
