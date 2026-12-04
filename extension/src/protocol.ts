// Wire types mirroring engine/internal/proto.

export const PROTOCOL_VERSION = 1;

export interface Position {
  line: number;
  char: number;
}

export interface Range {
  start: Position;
  end: Position;
}

export interface FlowStep {
  file?: string;
  range: Range;
  text: string;
}

export interface Diagnostic {
  file: string;
  range: Range;
  severity: string;
  message: string;
  flow?: FlowStep[];
  raw?: string;
}

export interface Meta {
  engine: string;
  nilaway: string;
  protocol: number;
  goVersion?: string;
  module?: string;
  loadMs: number;
  analyzeMs: number;
  loadErrors?: string[];
}

export interface EngineError {
  code: string;
  message: string;
}

export interface Response {
  id: number;
  ok: boolean;
  error?: EngineError;
  meta?: Meta;
  diagnostics?: Diagnostic[];
}

export interface AnalyzeRequest {
  dir: string;
  patterns?: string[];
  includePkgs?: string[];
  excludePkgs?: string[];
  excludeTests?: boolean;
}
