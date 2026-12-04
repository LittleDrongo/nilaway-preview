package driver

import (
	"context"
	"encoding/json"
	"flag"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/littledrongo/nilaway-preview/engine/internal/proto"
)

var updateGolden = flag.Bool("update", false, "rewrite testdata/golden.json")

// TestAnalyzeFixture pins NilAway's behaviour on the fixture module: what is found, where,
// and how the flow is parsed. Run with -update after a deliberate NilAway bump and review
// the diff.
func TestAnalyzeFixture(t *testing.T) {
	root, err := filepath.Abs("../../testdata")
	if err != nil {
		t.Fatal(err)
	}

	res, err := Run(context.Background(), Options{Dir: root})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if len(res.Diagnostics) == 0 {
		t.Fatal("no diagnostics: NilAway found nothing in the fixture module")
	}

	for _, d := range res.Diagnostics {
		rel := relPath(t, root, d.File)
		if strings.HasPrefix(rel, "clean/") || strings.HasPrefix(rel, "suppressed/") {
			t.Errorf("unexpected finding in %s at %d:%d: %s", rel, d.Range.Start.Line, d.Range.Start.Char, d.Message)
		}
		if d.Range.End == d.Range.Start {
			t.Errorf("%s at %d:%d has an empty range", rel, d.Range.Start.Line, d.Range.Start.Char)
		}
	}

	got := normalize(t, root, res.Diagnostics)
	data, err := json.MarshalIndent(got, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	data = append(data, '\n')

	golden := filepath.Join(root, "golden.json")
	if *updateGolden {
		if err := os.WriteFile(golden, data, 0o644); err != nil {
			t.Fatal(err)
		}
		t.Logf("golden updated: %s (%d diagnostics)", golden, len(got))
		return
	}

	wantData, err := os.ReadFile(golden)
	if err != nil {
		t.Fatalf("read golden: %v (run the test with -update to create it)", err)
	}
	var want []proto.Diagnostic
	if err := json.Unmarshal(wantData, &want); err != nil {
		t.Fatalf("parse golden: %v", err)
	}
	if len(want) != len(got) {
		t.Fatalf("got %d diagnostics, golden has %d\n%s", len(got), len(want), data)
	}
	for i := range want {
		if !reflect.DeepEqual(want[i], got[i]) {
			t.Errorf("diagnostic %d differs\nwant: %+v\ngot:  %+v", i, want[i], got[i])
		}
	}
}

func normalize(t *testing.T, root string, diags []proto.Diagnostic) []proto.Diagnostic {
	t.Helper()
	out := make([]proto.Diagnostic, 0, len(diags))
	for _, d := range diags {
		d.File = relPath(t, root, d.File)
		// Raw holds NilAway's human-readable flow with cwd-relative paths, which differ
		// between machines; Message and Flow carry the same information.
		d.Raw = ""
		for i := range d.Flow {
			d.Flow[i].File = relPath(t, root, d.Flow[i].File)
		}
		out = append(out, d)
	}
	return out
}

func relPath(t *testing.T, root, name string) string {
	t.Helper()
	rel, err := filepath.Rel(root, name)
	if err != nil {
		t.Fatalf("rel %s: %v", name, err)
	}
	return filepath.ToSlash(rel)
}

func TestInside(t *testing.T) {
	root := t.TempDir()
	nested := filepath.Join(root, "internal", "api", "handlers.go")
	if !inside(root, nested) {
		t.Errorf("inside(%q, %q) = false, want true", root, nested)
	}
	if !inside(root, root) {
		t.Error("the root itself must be inside")
	}
	outside := filepath.Join(filepath.Dir(root), "pkg", "mod", "dep.go")
	if inside(root, outside) {
		t.Errorf("inside(%q, %q) = true, want false", root, outside)
	}
}
