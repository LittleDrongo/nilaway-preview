import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import * as path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const ENGINE_MODULE = "github.com/littledrongo/nilaway-preview/engine/cmd/nilawayd";
export const ENGINE_VERSION = "latest";

export function binaryName(): string {
  return process.platform === "win32" ? "nilawayd.exe" : "nilawayd";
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

/** hasGo reports whether a working Go toolchain is on PATH. */
export async function hasGo(): Promise<boolean> {
  try {
    await execFileAsync("go", ["version"], { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

/** findEngine looks for the binary in the order: setting, storage, PATH, GOBIN, GOPATH/bin. */
export async function findEngine(configured: string, storageBin: string): Promise<string | undefined> {
  const name = binaryName();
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

/** installEngine runs `go install`, which builds the engine with the local Go toolchain. */
export async function installEngine(log: (line: string) => void): Promise<void> {
  const spec = `${ENGINE_MODULE}@${ENGINE_VERSION}`;
  log(`go install ${spec}`);
  const { stderr } = await execFileAsync("go", ["install", spec], { timeout: 10 * 60_000 });
  if (stderr && stderr.trim().length > 0) {
    log(stderr.trim());
  }
}
