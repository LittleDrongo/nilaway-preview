import { strict as assert } from "node:assert";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { binaryName, findEngine } from "../src/engineLocator";

test("binaryName has the platform suffix", () => {
  const expected = process.platform === "win32" ? "nilawayd.exe" : "nilawayd";
  assert.equal(binaryName(), expected);
});

test("findEngine returns an explicitly configured binary", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nilaway-locator-"));
  const binary = join(dir, binaryName());
  writeFileSync(binary, "");
  try {
    assert.equal(await findEngine(binary, join(dir, "storage")), binary);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("findEngine prefers the binary from extension storage", async () => {
  const dir = mkdtempSync(join(tmpdir(), "nilaway-locator-"));
  const storage = join(dir, "storage");
  mkdirSync(storage, { recursive: true });
  const binary = join(storage, binaryName());
  writeFileSync(binary, "");
  try {
    assert.equal(await findEngine("", storage), binary);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
