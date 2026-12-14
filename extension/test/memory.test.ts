import { strict as assert } from "node:assert";
import { test } from "node:test";
import { engineMemoryLimitMb } from "../src/memory";

const GiB = 1024 * 1024 * 1024;

test("engineMemoryLimitMb takes a quarter of RAM", () => {
  assert.equal(engineMemoryLimitMb(8 * GiB), 2048);
  assert.equal(engineMemoryLimitMb(16 * GiB), 2048);
});

test("engineMemoryLimitMb clamps small and large machines", () => {
  assert.equal(engineMemoryLimitMb(1 * GiB), 512);
  assert.equal(engineMemoryLimitMb(64 * GiB), 2048);
});
