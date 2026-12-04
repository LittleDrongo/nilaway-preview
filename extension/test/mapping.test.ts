import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fullMessage, normalizeRange, relatedLocations } from "../src/mapping";
import { Diagnostic } from "../src/protocol";

function finding(overrides: Partial<Diagnostic> = {}): Diagnostic {
  return {
    file: "/proj/a.go",
    range: { start: { line: 11, char: 8 }, end: { line: 11, char: 15 } },
    severity: "warning",
    message: "Potential nil panic detected.",
    ...overrides,
  };
}

test("normalizeRange keeps a real range", () => {
  const range = { start: { line: 1, char: 2 }, end: { line: 1, char: 5 } };
  assert.deepEqual(normalizeRange(range), range);
});

test("normalizeRange widens a zero-width range", () => {
  const range = { start: { line: 4, char: 9 }, end: { line: 4, char: 9 } };
  assert.deepEqual(normalizeRange(range), { start: { line: 4, char: 9 }, end: { line: 4, char: 10 } });
});

test("normalizeRange widens an inverted range", () => {
  const range = { start: { line: 4, char: 9 }, end: { line: 3, char: 1 } };
  assert.deepEqual(normalizeRange(range), { start: { line: 4, char: 9 }, end: { line: 4, char: 10 } });
});

test("relatedLocations uses the finding file when a step has none", () => {
  const locations = relatedLocations(
    finding({
      flow: [{ range: { start: { line: 3, char: 7 }, end: { line: 3, char: 7 } }, text: "unassigned variable `p`" }],
    }),
  );
  assert.equal(locations.length, 1);
  assert.equal(locations[0].file, "/proj/a.go");
  assert.equal(locations[0].range.end.char, 8);
  assert.equal(locations[0].message, "unassigned variable `p`");
});

test("relatedLocations keeps an explicit step file", () => {
  const locations = relatedLocations(
    finding({
      flow: [{ file: "/proj/b.go", range: { start: { line: 1, char: 2 }, end: { line: 1, char: 3 } }, text: "step" }],
    }),
  );
  assert.equal(locations[0].file, "/proj/b.go");
});

test("relatedLocations returns nothing without a flow", () => {
  assert.deepEqual(relatedLocations(finding()), []);
});

test("fullMessage appends flow steps with line numbers", () => {
  const message = fullMessage(
    finding({
      flow: [{ range: { start: { line: 2, char: 0 }, end: { line: 2, char: 1 } }, text: "literal nil" }],
    }),
  );
  assert.match(message, /Potential nil panic detected\./);
  assert.match(message, /literal nil \(3\)/);
});

test("fullMessage returns the message alone without a flow", () => {
  assert.equal(fullMessage(finding()), "Potential nil panic detected.");
});
