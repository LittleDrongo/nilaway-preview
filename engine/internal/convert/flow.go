package convert

import (
	"regexp"
	"strconv"
	"strings"

	"github.com/littledrongo/nilaway-preview/engine/internal/proto"
)

// NilAway reports a finding as a header line followed by the nil flow, one step per line:
//
//	Potential nil panic detected. Observed nil flow from source to dereference point:
//	    /src/a.go:12:9: unassigned variable `p` accessed field `f`
//
// A step's position is "file:line:column". The file part is greedy because Windows paths
// contain colons.
var flowStepRe = regexp.MustCompile(`^(.*):(\d+):(\d+): (.*)$`)

// ParseFlow splits a raw NilAway message into a header and the flow steps.
//
// The parser is deliberately tolerant: anything it cannot recognise is skipped, and the
// caller keeps the raw message as a fallback.
func ParseFlow(raw string) (string, []proto.FlowStep) {
	lines := strings.Split(raw, "\n")
	header := ""
	if len(lines) > 0 {
		header = strings.TrimSpace(lines[0])
	}

	var steps []proto.FlowStep
	for _, line := range lines[1:] {
		line = strings.TrimSpace(line)
		line = strings.TrimSpace(strings.TrimPrefix(line, "-"))
		if line == "" || strings.HasPrefix(line, "(") {
			// Empty line, or the "(Same nil source ...)" grouping suffix.
			continue
		}
		m := flowStepRe.FindStringSubmatch(line)
		if m == nil {
			continue
		}
		lineNo, err1 := strconv.Atoi(m[2])
		col, err2 := strconv.Atoi(m[3])
		if err1 != nil || err2 != nil || lineNo < 1 || col < 1 {
			continue
		}
		steps = append(steps, proto.FlowStep{
			File: ResolvePath(m[1]),
			Range: proto.Range{
				Start: proto.Position{Line: lineNo - 1, Char: col - 1},
				End:   proto.Position{Line: lineNo - 1, Char: col - 1},
			},
			Text: strings.TrimSpace(m[4]),
		})
	}
	return header, steps
}
