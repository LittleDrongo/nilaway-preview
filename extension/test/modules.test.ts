import { strict as assert } from "node:assert";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { findGoMod, isInside } from "../src/modules";

function withTree(run: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), "nilaway-mod-"));
  try {
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("findGoMod finds the nearest go.mod upwards", () => {
  withTree((root) => {
    writeFileSync(join(root, "go.mod"), "module example.com/a\n");
    const nested = join(root, "internal", "api");
    mkdirSync(nested, { recursive: true });
    assert.equal(findGoMod(nested), root);
  });
});

test("findGoMod prefers the closest module", () => {
  withTree((root) => {
    writeFileSync(join(root, "go.mod"), "module example.com/a\n");
    const nested = join(root, "sub");
    mkdirSync(nested, { recursive: true });
    writeFileSync(join(nested, "go.mod"), "module example.com/sub\n");
    assert.equal(findGoMod(nested), nested);
  });
});

test("findGoMod returns undefined outside a module", () => {
  withTree((root) => {
    assert.equal(findGoMod(root), undefined);
  });
});

test("isInside accepts paths under the root", () => {
  const root = join(tmpdir(), "nilaway-mod-root");
  assert.equal(isInside(root, join(root, "internal", "api", "handlers.go")), true);
  assert.equal(isInside(root, root), true);
});

test("isInside rejects dependency paths and siblings", () => {
  const root = join(tmpdir(), "nilaway-mod-root");
  assert.equal(isInside(root, join(tmpdir(), "go", "pkg", "mod", "dep.go")), false);
  assert.equal(isInside(root, join(root, "..", "other", "file.go")), false);
});
