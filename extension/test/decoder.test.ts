import { strict as assert } from "node:assert";
import { test } from "node:test";
import { LineDecoder } from "../src/decoder";

test("LineDecoder returns complete lines and keeps the remainder", () => {
  const decoder = new LineDecoder();
  assert.deepEqual(decoder.push('{"a":1}\n{"b"'), ['{"a":1}']);
  assert.deepEqual(decoder.push(':2}\n'), ['{"b":2}']);
});

test("LineDecoder skips blank lines and trims whitespace", () => {
  const decoder = new LineDecoder();
  assert.deepEqual(decoder.push("  \n\n"), []);
  assert.deepEqual(decoder.push(' {"x":1} \n'), ['{"x":1}']);
});

test("LineDecoder flushes a trailing partial line once", () => {
  const decoder = new LineDecoder();
  decoder.push("abc");
  assert.equal(decoder.flush(), "abc");
  assert.equal(decoder.flush(), undefined);
});

test("LineDecoder handles CRLF", () => {
  const decoder = new LineDecoder();
  assert.deepEqual(decoder.push('{"a":1}\r\n'), ['{"a":1}']);
});
