import * as os from "node:os";
import * as path from "node:path";
import * as vscode from "vscode";

import { publishDiagnostics, severityFromSetting } from "./diagnostics";
import { EngineClient } from "./engine";
import {
  ENGINE_MODULE,
  ENGINE_PACKAGE,
  NILAWAY_MODULE,
  NILAWAY_PACKAGE,
  findEngine,
  findNilaway,
  hasGo,
  installEngine,
  installNilaway,
  latestModuleVersion,
  moduleVersion,
  runGoInstall,
} from "./engineLocator";
import { FlowNode, FlowProvider } from "./flow";
import { engineMemoryLimitMb } from "./memory";
import { findGoMod, isInside } from "./modules";
import { PROTOCOL_VERSION, Diagnostic as EngineDiagnostic } from "./protocol";
import { isNewer } from "./versions";
import { SuppressProvider } from "./suppress";

interface Settings {
  enable: boolean;
  runOnSave: boolean;
  debounceMs: number;
  enginePath: string;
  engineAutoInstall: string;
  includePkgs: string[];
  severity: string;
}

let extensionContext: vscode.ExtensionContext;
let output: vscode.OutputChannel;
let status: vscode.StatusBarItem;
let collection: vscode.DiagnosticCollection;
let flow: FlowProvider;
let flowView: vscode.TreeView<FlowNode>;
let client: EngineClient | undefined;
let debounceTimer: NodeJS.Timeout | undefined;
let restartTimer: NodeJS.Timeout | undefined;
let restartAttempts = 0;
let installing: Promise<boolean> | undefined;
let startingClient: Promise<EngineClient | undefined> | undefined;
let lastRequest: { root: string; patterns: string[] } | undefined;

/** Latest findings per workspace folder, so a restart can republish them. */
const byFolder = new Map<string, EngineDiagnostic[]>();

export function activate(context: vscode.ExtensionContext): void {
  extensionContext = context;
  output = vscode.window.createOutputChannel("NilAway");
  status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 20);
  status.command = "nilaway.analyzeWorkspace";
  status.text = "$(shield) NilAway";
  status.tooltip = "NilAway: analyze workspace";
  status.show();
  collection = vscode.languages.createDiagnosticCollection("nilaway");
  flow = new FlowProvider();
  flowView = vscode.window.createTreeView("nilaway.flow", { treeDataProvider: flow });

  context.subscriptions.push(
    output,
    status,
    collection,
    flowView,
    vscode.languages.registerCodeActionsProvider({ language: "go" }, new SuppressProvider(), {
      providedCodeActionKinds: SuppressProvider.providedCodeActionKinds,
    }),
    vscode.commands.registerCommand("nilaway.analyzeWorkspace", () => analyzeWorkspace()),
    vscode.commands.registerCommand("nilaway.analyzeFile", () => analyzeActiveEditor()),
    vscode.commands.registerCommand("nilaway.explain", () => explain()),
    vscode.commands.registerCommand("nilaway.restartEngine", () => restartEngine(true)),
    vscode.commands.registerCommand("nilaway.installEngine", () => installAndAnalyze()),
    vscode.commands.registerCommand("nilaway.checkUpdates", () => checkForUpdates(true)),
    vscode.commands.registerCommand("nilaway.showOutput", () => output.show()),
    vscode.workspace.onDidSaveTextDocument((document) => {
      if (document.languageId === "go") {
        scheduleAnalysis(document);
      }
    }),
    vscode.window.onDidChangeActiveTextEditor(() => flow.refresh()),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("nilaway")) {
        void restartEngine(settings().enable);
      }
    }),
    { dispose: () => client?.stop() },
  );

  log("NilAway Preview activated");
  // Only the open package is analyzed on startup: a whole-workspace run here would compete
  // with gopls and the first `go install` for memory.
  if (settings().enable) {
    const editor = vscode.window.activeTextEditor;
    if (editor && editor.document.languageId === "go") {
      const root = findGoMod(path.dirname(editor.document.uri.fsPath));
      if (root) {
        void analyzeModule(root, patternsFor(root, editor.document.uri.fsPath));
      }
    }
  }
}

export function deactivate(): void {
  client?.stop();
  client = undefined;
}

function settings(): Settings {
  const config = vscode.workspace.getConfiguration("nilaway");
  return {
    enable: config.get<boolean>("enable", true),
    runOnSave: config.get<boolean>("runOnSave", true),
    debounceMs: config.get<number>("debounceMs", 500),
    enginePath: config.get<string>("enginePath", ""),
    engineAutoInstall: config.get<string>("engineAutoInstall", "always"),
    includePkgs: config.get<string[]>("includePkgs", []),
    severity: config.get<string>("severity", "warning"),
  };
}

function log(line: string): void {
  output.appendLine(line);
}

function detail(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function setStatus(text: string, tooltip?: string): void {
  status.text = text;
  status.tooltip = tooltip ?? "NilAway: analyze workspace";
}

function totalFindings(): number {
  let total = 0;
  for (const diagnostics of byFolder.values()) {
    total += diagnostics.length;
  }
  return total;
}

function ensureClient(): Promise<EngineClient | undefined> {
  if (client?.running) {
    return Promise.resolve(client);
  }
  if (!startingClient) {
    startingClient = startClient().finally(() => {
      startingClient = undefined;
    });
  }
  return startingClient;
}

async function startClient(): Promise<EngineClient | undefined> {
  const binary = await findEngine(settings().enginePath, extensionContext.globalStorageUri.fsPath);
  if (!binary) {
    if (await ensureEngineInstalled()) {
      return startClient();
    }
    return undefined;
  }

  log(`using engine: ${binary}`);
  const cwd = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd();
  const engine = new EngineClient({
    binaryPath: binary,
    cwd,
    log,
    memoryLimitMb: engineMemoryLimitMb(os.totalmem()),
    onExit: (code) => onEngineExit(code),
  });

  try {
    engine.start();
    const version = await engine.version();
    if (!version.ok || version.meta?.protocol !== PROTOCOL_VERSION) {
      engine.stop();
      void vscode.window.showErrorMessage(
        `NilAway engine speaks protocol ${version.meta?.protocol ?? "?"}, the extension expects ${PROTOCOL_VERSION}. Update nilawayd or the extension.`,
      );
      return undefined;
    }
    log(`engine ${version.meta.engine}, nilaway ${version.meta.nilaway}, ${version.meta.goVersion ?? "?"}`);
    void checkForUpdates(false);
  } catch (error) {
    engine.stop();
    void vscode.window.showErrorMessage(`nilawayd did not start: ${detail(error)}`);
    return undefined;
  }

  client = engine;
  return engine;
}

function onEngineExit(code: number | null): void {
  client = undefined;
  log(`engine exited with code ${code}`);
  setStatus("$(error) NilAway: engine stopped");
  if (restartAttempts >= 3 || !lastRequest) {
    return;
  }
  restartAttempts += 1;
  restartTimer = setTimeout(() => {
    if (lastRequest) {
      void analyzeModule(lastRequest.root, lastRequest.patterns);
    }
  }, 1000 * restartAttempts);
}

function patternsFor(root: string, filePath: string): string[] {
  const relative = path.relative(root, path.dirname(filePath));
  if (relative.length === 0 || relative.startsWith("..")) {
    return ["./..."];
  }
  return [`./${relative.split(path.sep).join("/")}`];
}

/** moduleRoots returns the go.mod directories to analyze for a workspace folder. */
async function moduleRoots(folder: vscode.WorkspaceFolder): Promise<string[]> {
  const root = findGoMod(folder.uri.fsPath);
  if (root) {
    return [root];
  }
  const found = await vscode.workspace.findFiles(
    new vscode.RelativePattern(folder, "**/go.mod"),
    "**/{node_modules,vendor,.git,testdata}/**",
    25,
  );
  return [...new Set(found.map((uri) => path.dirname(uri.fsPath)))];
}

function scheduleAnalysis(document: vscode.TextDocument): void {
  const config = settings();
  if (!config.enable || !config.runOnSave) {
    return;
  }
  if (!vscode.workspace.getWorkspaceFolder(document.uri)) {
    return;
  }
  const root = findGoMod(path.dirname(document.uri.fsPath));
  if (!root) {
    setStatus("$(warning) NilAway: no go.mod");
    log(`skipped ${document.uri.fsPath}: no go.mod in this folder or its parents`);
    return;
  }
  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    void analyzeModule(root, patternsFor(root, document.uri.fsPath));
  }, config.debounceMs);
}

async function analyzeWorkspace(): Promise<void> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  if (folders.length === 0) {
    void vscode.window.showInformationMessage("NilAway: open a folder with a Go module first.");
    return;
  }
  let analyzed = 0;
  for (const folder of folders) {
    for (const root of await moduleRoots(folder)) {
      await analyzeModule(root, ["./..."]);
      analyzed += 1;
    }
  }
  if (analyzed === 0) {
    setStatus("$(warning) NilAway: no Go module");
    log("no go.mod found in this workspace");
    void vscode.window.showInformationMessage("NilAway: no go.mod found in this workspace.");
  }
}

async function analyzeActiveEditor(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== "go") {
    void vscode.window.showInformationMessage("NilAway: the active file is not a Go file.");
    return;
  }
  const root = findGoMod(path.dirname(editor.document.uri.fsPath));
  if (!root) {
    void vscode.window.showInformationMessage("NilAway: no go.mod found for this file.");
    return;
  }
  await analyzeModule(root, patternsFor(root, editor.document.uri.fsPath));
}

async function analyzeModule(root: string, patterns: string[]): Promise<void> {
  const config = settings();
  if (!config.enable) {
    return;
  }
  lastRequest = { root, patterns };
  const engine = await ensureClient();
  if (!engine) {
    return;
  }

  setStatus("$(sync~spin) NilAway: analyzing…");
  try {
    const response = await engine.analyze({
      dir: root,
      patterns,
      includePkgs: config.includePkgs.length > 0 ? config.includePkgs : undefined,
    });

    if (!response.ok) {
      if (response.error?.code === "canceled") {
        // A newer save superseded this run; the newer one owns the status bar.
        return;
      }
      if (response.error?.message?.includes("cannot find main module")) {
        setStatus("$(warning) NilAway: no Go module");
        log(`analysis skipped for ${root}: no go.mod`);
        return;
      }
      setStatus("$(error) NilAway");
      log(`analysis failed (${response.error?.code}): ${response.error?.message}`);
      void vscode.window.showErrorMessage(`NilAway: ${response.error?.message ?? "analysis failed"}`);
      return;
    }

    restartAttempts = 0;
    // Installing the CLI also builds NilAway; do it after the first analysis so the two
    // heavy builds never compete for memory.
    void ensureNilawayCli(response.meta?.nilaway ?? "");
    const reported = response.diagnostics ?? [];
    const diagnostics = reported.filter((diagnostic) => isInside(root, diagnostic.file));
    if (diagnostics.length !== reported.length) {
      log(`skipped ${reported.length - diagnostics.length} findings outside ${root}`);
    }
    byFolder.set(root, diagnostics);
    republish();

    const loadErrors = response.meta?.loadErrors ?? [];
    if (loadErrors.length > 0) {
      log(`package load problems (${loadErrors.length}):`);
      for (const line of loadErrors.slice(0, 20)) {
        log(`  ${line}`);
      }
      setStatus("$(warning) NilAway: packages do not compile", `${loadErrors.length} load errors, see output`);
    } else {
      const total = totalFindings();
      setStatus(
        total > 0 ? `$(shield) NilAway: ${total}` : "$(shield) NilAway: clean",
        `load ${response.meta?.loadMs ?? 0} ms, analysis ${response.meta?.analyzeMs ?? 0} ms`,
      );
    }
    log(
      `analyzed ${path.basename(root)} (${patterns.join(", ")}): ${diagnostics.length} findings, ` +
        `load ${response.meta?.loadMs ?? 0} ms, analysis ${response.meta?.analyzeMs ?? 0} ms`,
    );
  } catch (error) {
    setStatus("$(error) NilAway");
    log(`analyze error: ${detail(error)}`);
  }
}

function republish(): void {
  const all: EngineDiagnostic[] = [];
  for (const diagnostics of byFolder.values()) {
    all.push(...diagnostics);
  }
  publishDiagnostics(collection, all, severityFromSetting(settings().severity));
  flow.set(all);
}

async function explain(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  const findings = flow.findingsFor(editor?.document.uri);
  if (findings.length === 0) {
    void vscode.window.showInformationMessage("NilAway: no findings in this file.");
    return;
  }
  const picked = await vscode.window.showQuickPick(
    findings.map((diagnostic, index) => ({
      label: diagnostic.message,
      description: `line ${diagnostic.range.start.line + 1}`,
      index,
    })),
    { placeHolder: "NilAway: pick a finding to see its nil flow" },
  );
  if (!picked) {
    return;
  }
  const node: FlowNode = { kind: "finding", diagnostic: findings[picked.index] };
  await flowView.reveal(node, { select: true, focus: true, expand: true });
}

async function restartEngine(reanalyze: boolean): Promise<void> {
  if (restartTimer) {
    clearTimeout(restartTimer);
    restartTimer = undefined;
  }
  client?.stop();
  client = undefined;
  if (reanalyze && lastRequest) {
    await analyzeModule(lastRequest.root, lastRequest.patterns);
  }
}

/** install runs `go install` and checks that the binary can be found afterwards. */
function install(): Promise<boolean> {
  if (!installing) {
    installing = doInstall().finally(() => {
      installing = undefined;
    });
  }
  return installing;
}

async function doInstall(): Promise<boolean> {
  try {
    await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: "NilAway: installing the engine with go install", cancellable: false },
      async () => {
        await installEngine(log);
      },
    );
  } catch (error) {
    void vscode.window.showErrorMessage(`go install failed: ${detail(error)}`);
    return false;
  }
  const binary = await findEngine(settings().enginePath, extensionContext.globalStorageUri.fsPath);
  if (!binary) {
    void vscode.window.showErrorMessage("The engine was installed but could not be found. Check GOBIN/GOPATH or set nilaway.enginePath.");
    return false;
  }
  log(`installed engine: ${binary}`);
  return true;
}

/** ensureEngineInstalled installs the engine according to nilaway.engineAutoInstall. */
async function ensureEngineInstalled(): Promise<boolean> {
  const mode = settings().engineAutoInstall;
  if (mode === "never") {
    void vscode.window.showErrorMessage(
      "nilawayd is missing. Run `go install github.com/littledrongo/nilaway-preview/engine/cmd/nilawayd@latest` or set nilaway.enginePath.",
    );
    return false;
  }
  if (!(await hasGo())) {
    void vscode.window.showErrorMessage(
      "Go toolchain not found on PATH: nilawayd is built with `go install`. Install Go or set nilaway.enginePath.",
    );
    return false;
  }
  if (mode === "prompt") {
    const choice = await vscode.window.showInformationMessage(
      "NilAway: install the engine with `go install`?",
      "Install",
      "Not now",
    );
    if (choice !== "Install") {
      return false;
    }
  }
  return install();
}

/** installAndAnalyze is the command entry point: install, then restart on the fresh binary. */
async function installAndAnalyze(): Promise<void> {
  if (!(await install())) {
    return;
  }
  client?.stop();
  client = undefined;
  await analyzeWorkspace();
}

/** ensureNilawayCli installs the standalone nilaway CLI once, matching the engine's version. */
async function ensureNilawayCli(version: string): Promise<void> {
  if (await findNilaway(extensionContext.globalStorageUri.fsPath)) {
    return;
  }
  if (!(await hasGo())) {
    return;
  }
  try {
    await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: "NilAway: installing the nilaway CLI", cancellable: false },
      async () => {
        await installNilaway(version, log);
      },
    );
  } catch (error) {
    log(`nilaway CLI install failed: ${detail(error)}`);
  }
}

const UPDATE_INTERVAL_MS = 24 * 60 * 60 * 1000;

interface PendingUpdate {
  label: string;
  spec: string;
}

/** checkForUpdates compares installed binaries with the latest module versions. */
async function checkForUpdates(force: boolean): Promise<void> {
  if (!(await hasGo())) {
    return;
  }
  const last = extensionContext.globalState.get<number>("nilaway.updateCheckedAt", 0);
  if (!force && Date.now() - last < UPDATE_INTERVAL_MS) {
    return;
  }
  await extensionContext.globalState.update("nilaway.updateCheckedAt", Date.now());

  const storage = extensionContext.globalStorageUri.fsPath;
  const updates: PendingUpdate[] = [];

  const engine = await findEngine(settings().enginePath, storage);
  if (engine) {
    const current = await moduleVersion(engine);
    const latest = await latestModuleVersion(ENGINE_MODULE);
    if (current && latest && isNewer(latest, current)) {
      updates.push({ label: `nilawayd ${current} → ${latest}`, spec: `${ENGINE_PACKAGE}@${latest}` });
    }
  }

  const nilaway = await findNilaway(storage);
  if (nilaway) {
    const current = await moduleVersion(nilaway);
    const latest = await latestModuleVersion(NILAWAY_MODULE);
    if (current && latest && isNewer(latest, current)) {
      updates.push({ label: `nilaway ${current} → ${latest}`, spec: `${NILAWAY_PACKAGE}@${latest}` });
    }
  }

  if (updates.length === 0) {
    if (force) {
      void vscode.window.showInformationMessage("NilAway: everything is up to date.");
    }
    return;
  }

  const choice = await vscode.window.showInformationMessage(
    `NilAway: update available — ${updates.map((update) => update.label).join(", ")}.`,
    "Update",
    "Later",
  );
  if (choice !== "Update") {
    return;
  }
  await applyUpdates(updates);
}

async function applyUpdates(updates: PendingUpdate[]): Promise<void> {
  try {
    await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: "NilAway: updating", cancellable: false },
      async () => {
        for (const update of updates) {
          await runGoInstall(update.spec, log);
        }
      },
    );
  } catch (error) {
    void vscode.window.showErrorMessage(`NilAway update failed: ${detail(error)}`);
    return;
  }
  log(`updated: ${updates.map((update) => update.label).join(", ")}`);
  client?.stop();
  client = undefined;
  await analyzeWorkspace();
}
