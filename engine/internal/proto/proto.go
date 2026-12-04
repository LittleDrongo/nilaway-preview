// Package proto defines the wire types shared by the nilawayd server and its clients.
package proto

// ProtocolVersion is the version of the NDJSON protocol spoken on stdin/stdout.
const ProtocolVersion = 1

// Position is a zero-based position, like LSP and VS Code use.
type Position struct {
	Line int `json:"line"`
	Char int `json:"char"`
}

// Range is a zero-based half-open range.
type Range struct {
	Start Position `json:"start"`
	End   Position `json:"end"`
}

// FlowStep is one step of a nil flow: where it happened and what happened.
type FlowStep struct {
	File  string `json:"file,omitempty"`
	Range Range  `json:"range"`
	Text  string `json:"text"`
}

// Diagnostic is a single NilAway finding, ready to be turned into a VS Code diagnostic.
type Diagnostic struct {
	File     string     `json:"file"`
	Range    Range      `json:"range"`
	Severity string     `json:"severity"`
	Message  string     `json:"message"`
	Flow     []FlowStep `json:"flow,omitempty"`
	Raw      string     `json:"raw,omitempty"`
}

// Meta describes how a result was produced.
type Meta struct {
	Engine    string `json:"engine"`
	Nilaway   string `json:"nilaway"`
	Protocol  int    `json:"protocol"`
	GoVersion string `json:"goVersion,omitempty"`
	Module    string `json:"module,omitempty"`
	LoadMs    int64  `json:"loadMs"`
	AnalyzeMs int64  `json:"analyzeMs"`
	// SkippedOutside counts findings dropped because they point outside the analyzed root,
	// mirroring the standalone checker's include-errors-in-files default.
	SkippedOutside int      `json:"skippedOutside,omitempty"`
	LoadErrors     []string `json:"loadErrors,omitempty"`
}

// Error is a protocol-level failure.
type Error struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// AnalyzeRequest asks the engine to analyze a module or a set of package patterns.
type AnalyzeRequest struct {
	ID           int      `json:"id"`
	Op           string   `json:"op"`
	Dir          string   `json:"dir"`
	Patterns     []string `json:"patterns,omitempty"`
	IncludePkgs  []string `json:"includePkgs,omitempty"`
	ExcludePkgs  []string `json:"excludePkgs,omitempty"`
	ExcludeTests bool     `json:"excludeTests,omitempty"`
}

// Response is the engine's answer to a request.
type Response struct {
	ID          int          `json:"id"`
	OK          bool         `json:"ok"`
	Error       *Error       `json:"error,omitempty"`
	Meta        *Meta        `json:"meta,omitempty"`
	Diagnostics []Diagnostic `json:"diagnostics,omitempty"`
}
