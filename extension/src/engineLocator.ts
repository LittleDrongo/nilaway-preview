import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import * as path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const ENGINE_PACKAGE = "github.com/littledrongo/nilaway-preview/engine/cmd/nilawayd";
export const ENGINE_MODULE = "github.com/littledrongo/nilaway-preview/engine";
export const NILAWAY_PACKAGE = "go.uber.org/nilaway/cmd/nilaway";
export const NILAWAY_MODULE = "go.uber.org/nilaway";

const INSTALL_TIMEOUT_MS = 10 * 60_000;
const QUERY_TIMEOUT_MS = 60_000;

export function binaryName(base = "nilawayd"): string {
  return process.platform === "win32" ? `${base}.exe` : base;
}

function exists(candidate: string): boolean {
  try {
    return candidate.length > 0 && existsSync(candidate);
  } catch {
    return false;
  }
}

async function onPath(name: string): Promise<string | undefined> {
  const pathValue = process.env.PATH ?? "";
  for (const dir of pathValue.split(path.delimiter)) {
    if (dir.length === 0) {
      continue;
    }
    const candidate = path.join(dir, name);
    if (exists(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

async function goBinDirectories(): Promise<string[]> {
  const dirs: string[] = [];
  try {
    const { stdout } = await execFileAsync("go", ["env", "GOBIN"], { timeout: 5000 });
    const value = stdout.trim();
    if (value.length > 0) {
      dirs.push(value);
    }
  } catch {
    // go is not installed; that is a normal situation and is reported to the user.
  }
  try {
    const { stdout } = await execFileAsync("go", ["env", "GOPATH"], { timeout: 5000 });
    const first = stdout.trim().split(path.delimiter)[0];
    if (first) {
      dirs.push(path.join(first, "bin"));
    }
  } catch {
    // same as above
  }
  return dirs;
}

/** findExecutable looks in the order: configured path, extension storage, PATH, GOBIN, GOPATH/bin. */
export async function findExecutable(base: string, configured: string, storageBin: string): Promise<string | undefined> {
  const name = binaryName(base);
  if (exists(configured)) {
    return configured;
  }
  const stored = path.join(storageBin, name);
  if (exists(stored)) {
    return stored;
  }
  const pathHit = await onPath(name);
  if (pathHit) {
    return pathHit;
  }
  for (const dir of await goBinDirectories()) {
    const candidate = path.join(dir, name);
    if (exists(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

export function findEngine(configured: string, storageBin: string): Promise<string | undefined> {
  return findExecutable("nilawayd", configured, storageBin);
}

export function findNilaway(storageBin: string): Promise<string | undefined> {
  return findExecutable("nilaway", "", storageBin);
}

/** hasGo reports whether a working Go toolchain is on PATH. */
export async function hasGo(): Promise<boolean> {
  try {
    await execFileAsync("go", ["version"], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

/** runGoInstall runs `go install <spec>` where spec is "package@version". */
export async function runGoInstall(spec: string, log: (line: string) => void): Promise<void> {
  log(`go install ${spec}`);
  // -p 2 keeps the compiler's peak memory low while building NilAway and x/tools.
  const { stderr } = await execFileAsync("go", ["install", "-p", "2", spec], { timeout: INSTALL_TIMEOUT_MS });
  if (stderr && stderr.trim().length > 0) {
    log(stderr.trim());
  }
}

export function installEngine(log: (line: string) => void): Promise<void> {
  return runGoInstall(`${ENGINE_PACKAGE}@latest`, log);
}

export function installNilaway(version: string, log: (line: string) => void): Promise<void> {
  return runGoInstall(`${NILAWAY_PACKAGE}@${version.length > 0 ? version : "latest"}`, log);
}

/** latestModuleVersion asks the module proxy for the newest version of a module. */
export async function latestModuleVersion(module: string): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync("go", ["list", "-m", "-f", "{{.Version}}", `${module}@latest`], {
      timeout: QUERY_TIMEOUT_MS,
    });
    const version = stdout.trim();
    return version.length > 0 ? version : undefined;
  } catch {
    return undefined;
  }
}

/** moduleVersion reads the module version a binary was built from. */
export async function moduleVersion(binary: string): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync("go", ["version", "-m", binary], { timeout: 15_000 });
    const line = stdout.split(/\r?\n/).find((candidate) => /^\s*mod\s+\S+\s+\S+/.test(candidate));
    return line?.trim().split(/\s+/)[2];
  } catch {
    return undefined;
  }
}
