import { Diagnostic, FlowStep, Range } from "./protocol";

export interface PlainLocation {
  file: string;
  range: Range;
  message: string;
}

/** A zero-width range is invisible in VS Code, so widen it to one character. */
export function normalizeRange(range: Range): Range {
  const { start, end } = range;
  if (end.line < start.line || (end.line === start.line && end.char <= start.char)) {
    return { start, end: { line: start.line, char: start.char + 1 } };
  }
  return range;
}

/** Converts the nil flow into locations that can be shown as related information. */
export function relatedLocations(diagnostic: Diagnostic): PlainLocation[] {
  return (diagnostic.flow ?? []).map((step: FlowStep) => ({
    file: step.file && step.file.length > 0 ? step.file : diagnostic.file,
    range: normalizeRange(step.range),
    message: step.text,
  }));
}

/** The raw message with the flow appended, for the output channel. */
export function fullMessage(diagnostic: Diagnostic): string {
  const steps = (diagnostic.flow ?? []).map((step) => `  ${step.text} (${step.range.start.line + 1})`);
  return steps.length === 0 ? diagnostic.message : `${diagnostic.message}\n${steps.join("\n")}`;
}
