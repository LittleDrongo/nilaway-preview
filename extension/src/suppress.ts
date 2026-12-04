import * as vscode from "vscode";

/** SuppressProvider offers a quick fix that adds NilAway's native nolint comment. */
export class SuppressProvider implements vscode.CodeActionProvider {
  static readonly providedCodeActionKinds = [vscode.CodeActionKind.QuickFix];

  provideCodeActions(
    document: vscode.TextDocument,
    _range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext,
  ): vscode.CodeAction[] {
    const actions: vscode.CodeAction[] = [];
    for (const diagnostic of context.diagnostics) {
      if (diagnostic.source !== "nilaway") {
        continue;
      }
      const action = new vscode.CodeAction("Suppress with //nolint:nilaway", vscode.CodeActionKind.QuickFix);
      action.diagnostics = [diagnostic];
      action.isPreferred = false;

      const line = Math.max(0, Math.min(diagnostic.range.start.line, document.lineCount - 1));
      const indent = /^[ \t]*/.exec(document.lineAt(line).text)?.[0] ?? "";
      const edit = new vscode.WorkspaceEdit();
      edit.insert(document.uri, new vscode.Position(line, 0), `${indent}//nolint:nilaway // nilaway: checked\n`);
      action.edit = edit;
      actions.push(action);
    }
    return actions;
  }
}
