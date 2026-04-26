import type { Diagnostic } from "@codemirror/lint";
import type { EditorView } from "@codemirror/view";
import type { Text } from "@codemirror/state";
import yaml, { type Mark, YAMLException } from "js-yaml";
import { parseDrillYaml } from "@/lib/drillParser";

function markToRange(doc: Text, mark: Mark): { from: number; to: number } {
  const lineNumber = mark.line + 1;
  try {
    const line = doc.line(lineNumber);
    const from = Math.min(
      Math.max(line.from, line.from + mark.column),
      doc.length,
    );
    const to = Math.min(from + 1, doc.length);
    return { from, to };
  } catch {
    const from = Math.min(Math.max(0, mark.position), doc.length);
    return { from, to: Math.min(from + 1, doc.length) };
  }
}

function yamlSyntaxDiagnostics(doc: Text, text: string): readonly Diagnostic[] {
  try {
    yaml.load(text);
    return [];
  } catch (unknownError) {
    if (unknownError instanceof YAMLException && unknownError.mark != null) {
      const { from, to } = markToRange(doc, unknownError.mark);
      return [
        {
          from,
          to,
          severity: "error" as const,
          message: unknownError.reason ?? unknownError.message,
          source: "yaml",
        },
      ];
    }
    const msg =
      unknownError instanceof Error
        ? unknownError.message
        : String(unknownError);
    return [
      {
        from: 0,
        to: Math.min(1, text.length),
        severity: "error" as const,
        message: msg,
        source: "yaml",
      },
    ];
  }
}

/**
 * CodeMirror lint source: YAML syntax (js-yaml) then DrillForge schema validation.
 */
export function yamlEditorLintSource(view: EditorView): readonly Diagnostic[] {
  const text = view.state.doc.toString();
  if (!text.trim()) {
    return [];
  }
  const syntax = yamlSyntaxDiagnostics(view.state.doc, text);
  if (syntax.length > 0) {
    return syntax;
  }
  const result = parseDrillYaml(text);
  if (!result.ok) {
    return [
      {
        from: 0,
        to: text.length,
        severity: "error" as const,
        message: result.errors.join("\n"),
        source: "drillforge",
      },
    ];
  }
  return [];
}
