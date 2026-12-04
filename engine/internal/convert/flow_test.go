package convert

import (
	"strings"
	"testing"

	"github.com/littledrongo/nilaway-preview/engine/internal/proto"
)

func TestParseFlow(t *testing.T) {
	raw := "Potential nil panic detected. Observed nil flow from source to dereference point: \n" +
		"\t- /home/u/proj/a.go:12:9: unassigned variable `p` accessed field `f`\n" +
		"\t- /home/u/proj/b.go:3:1: literal `nil` returned from `foo()` in position 0\n"
	header, steps := ParseFlow(raw)

	const wantHeader = "Potential nil panic detected. Observed nil flow from source to dereference point:"
	if header != wantHeader {
		t.Errorf("header = %q, want %q", header, wantHeader)
	}
	if len(steps) != 2 {
		t.Fatalf("got %d steps, want 2", len(steps))
	}
	if got, want := steps[0].Range.Start, (proto.Position{Line: 11, Char: 8}); got != want {
		t.Errorf("step 0 start = %v, want %v", got, want)
	}
	if !strings.HasSuffix(steps[1].File, "b.go") {
		t.Errorf("step 1 file = %q, want a path ending in b.go", steps[1].File)
	}
	if steps[1].Text != "literal `nil` returned from `foo()` in position 0" {
		t.Errorf("step 1 text = %q", steps[1].Text)
	}
}

func TestParseFlowWithoutSteps(t *testing.T) {
	header, steps := ParseFlow("some unexpected message")
	if header != "some unexpected message" {
		t.Errorf("header = %q", header)
	}
	if len(steps) != 0 {
		t.Errorf("got %d steps, want 0", len(steps))
	}
}

func TestParseFlowSkipsGroupedSuffix(t *testing.T) {
	raw := "Potential nil panic detected. Observed nil flow from source to dereference point: \n" +
		"a.go:1:2: first step\n" +
		"\n\n(Same nil source could also cause potential nil panic(s) at 2 other place(s): \"a.go:3:4\", and \"a.go:5:6\".)"
	_, steps := ParseFlow(raw)
	if len(steps) != 1 {
		t.Fatalf("got %d steps, want 1", len(steps))
	}
}
