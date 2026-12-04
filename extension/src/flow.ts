import * as path from "node:path";
import * as vscode from "vscode";
import { Diagnostic as EngineDiagnostic } from "./protocol";

export interface FindingNode {
  kind: "finding";
  diagnostic: EngineDiagnostic;
}

export interface StepNode {
  kind: "step";
  parent: FindingNode;
  file: string;
  line: number;
  char: number;
  text: string;
}

export type FlowNode = FindingNode | StepNode;

/** FlowProvider shows the findings of the active file and their nil flow as a tree. */
export class FlowProvider implements vscode.TreeDataProvider<FlowNode> {
  private readonly byFile = new Map<string, EngineDiagnostic[]>();
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;

  set(diagnostics: EngineDiagnostic[]): void {
    this.byFile.clear();
    for (const diagnostic of diagnostics) {
      const list = this.byFile.get(diagnostic.file) ?? [];
      list.push(diagnostic);
      this.byFile.set(diagnostic.file, list);
    }
    this.changed.fire();
  }

  clear(): void {
    this.byFile.clear();
    this.changed.fire();
  }

  refresh(): void {
    this.changed.fire();
  }

  findingsFor(uri: vscode.Uri | undefined): EngineDiagnostic[] {
    if (!uri) {
      return [];
    }
    return this.byFile.get(uri.fsPath) ?? [];
  }

  getTreeItem(node: FlowNode): vscode.TreeItem {
    if (node.kind === "finding") {
      const item = new vscode.TreeItem(node.diagnostic.message, vscode.TreeItemCollapsibleState.Expanded);
      item.description = `line ${node.diagnostic.range.start.line + 1}`;
      item.iconPath = new vscode.ThemeIcon("warning");
      item.contextValue = "nilaway.finding";
      item.command = {
        command: "vscode.open",
        title: "Open",
        arguments: [vscode.Uri.file(node.diagnostic.file), { selection: toRange(node.diagnostic.range.start) }],
      };
      return item;
    }
    const item = new vscode.TreeItem(node.text, vscode.TreeItemCollapsibleState.None);
    item.description = `${path.basename(node.file)}:${node.line + 1}`;
    item.iconPath = new vscode.ThemeIcon("arrow-right");
    item.command = {
      command: "vscode.open",
      title: "Open",
      arguments: [vscode.Uri.file(node.file), { selection: new vscode.Range(node.line, node.char, node.line, node.char) }],
    };
    return item;
  }

  getChildren(node?: FlowNode): FlowNode[] {
    if (!node) {
      const editor = vscode.window.activeTextEditor;
      return this.findingsFor(editor?.document.uri).map((diagnostic) => ({ kind: "finding", diagnostic }));
    }
    if (node.kind === "step") {
      return [];
    }
    return (node.diagnostic.flow ?? []).map((step) => ({
      kind: "step",
      parent: node,
      file: step.file && step.file.length > 0 ? step.file : node.diagnostic.file,
      line: step.range.start.line,
      char: step.range.start.char,
      text: step.text,
    }));
  }

  getParent(node: FlowNode): FlowNode | undefined {
    return node.kind === "step" ? node.parent : undefined;
  }
}

function toRange(position: { line: number; char: number }): vscode.Range {
  return new vscode.Range(position.line, position.char, position.line, position.char);
}
