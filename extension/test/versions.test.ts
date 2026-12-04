import { strict as assert } from "node:assert";
import { test } from "node:test";
import { isNewer } from "../src/versions";

test("isNewer compares release versions", () => {
  assert.equal(isNewer("v0.2.0", "v0.1.0"), true);
  assert.equal(isNewer("v0.1.0", "v0.1.0"), false);
  assert.equal(isNewer("v0.1.0", "v0.2.0"), false);
  assert.equal(isNewer("v1.0.0", "v0.9.9"), true);
});

test("isNewer compares pseudo-versions by timestamp", () => {
  assert.equal(isNewer("v0.0.0-20261202182446-ebc0be1f5d12", "v0.0.0-20260101120000-aaaaaaaaaaaa"), true);
  assert.equal(isNewer("v0.0.0-20260101120000-aaaaaaaaaaaa", "v0.0.0-20261202182446-ebc0be1f5d12"), false);
});

test("isNewer prefers a release over a pseudo-version", () => {
  assert.equal(isNewer("v0.1.0", "v0.0.0-20261202182446-ebc0be1f5d12"), true);
  assert.equal(isNewer("v0.0.0-20261202182446-ebc0be1f5d12", "v0.1.0"), false);
});

test("isNewer ignores unknown versions", () => {
  assert.equal(isNewer("(devel)", "v0.1.0"), false);
  assert.equal(isNewer("v0.1.0", "(devel)"), false);
  assert.equal(isNewer("", "v0.1.0"), false);
});
