import * as vscode from "vscode";
import { normalizeRange, relatedLocations } from "./mapping";
import { Diagnostic as EngineDiagnostic } from "./protocol";

export function severityFromSetting(value: string): vscode.DiagnosticSeverity {
  switch (value) {
    case "error":
      return vscode.DiagnosticSeverity.Error;
    case "information":
      return vscode.DiagnosticSeverity.Information;
    case "hint":
      return vscode.DiagnosticSeverity.Hint;
    default:
      return vscode.DiagnosticSeverity.Warning;
  }
}

/** Converts one engine diagnostic into a VS Code diagnostic with the flow attached. */
export function toCodeDiagnostic(diagnostic: EngineDiagnostic, severity: vscode.DiagnosticSeverity): vscode.Diagnostic {
  const range = normalizeRange(diagnostic.range);
  const result = new vscode.Diagnostic(
    new vscode.Range(range.start.line, range.start.char, range.end.line, range.end.char),
    diagnostic.message,
    severity,
  );
  result.source = "nilaway";
  result.code = "nilaway";
  result.relatedInformation = relatedLocations(diagnostic).map((location) => {
    const r = location.range;
    return new vscode.DiagnosticRelatedInformation(
      new vscode.Location(vscode.Uri.file(location.file), new vscode.Range(r.start.line, r.start.char, r.end.line, r.end.char)),
      location.message,
    );
  });
  return result;
}

/** Replaces the collection contents with the given findings. */
export function publishDiagnostics(
  collection: vscode.DiagnosticCollection,
  diagnostics: EngineDiagnostic[],
  severity: vscode.DiagnosticSeverity,
): void {
  collection.clear();
  const byFile = new Map<string, vscode.Diagnostic[]>();
  for (const diagnostic of diagnostics) {
    const list = byFile.get(diagnostic.file) ?? [];
    list.push(toCodeDiagnostic(diagnostic, severity));
    byFile.set(diagnostic.file, list);
  }
  for (const [file, list] of byFile) {
    collection.set(vscode.Uri.file(file), list);
  }
}
