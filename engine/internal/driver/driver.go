// Package driver loads Go packages and runs NilAway over them.
package driver

import (
	"context"
	"fmt"
	"log"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"

	"go.uber.org/nilaway"
	"go.uber.org/nilaway/config"
	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/analysis/checker"
	"golang.org/x/tools/go/packages"

	"github.com/littledrongo/nilaway-preview/engine/internal/convert"
	"github.com/littledrongo/nilaway-preview/engine/internal/proto"
	"github.com/littledrongo/nilaway-preview/engine/internal/version"
)

// Options configures one analysis run.
type Options struct {
	// Dir is the module directory to analyze.
	Dir string
	// Patterns are go/packages patterns; defaults to ./...
	Patterns []string
	// IncludePkgs are package prefixes to analyze; defaults to the module path.
	IncludePkgs []string
	// ExcludePkgs are package prefixes to skip.
	ExcludePkgs []string
	// ExcludeTests drops findings that involve test files.
	ExcludeTests bool
}

// Result is the outcome of one analysis run.
type Result struct {
	Diagnostics []proto.Diagnostic
	Meta        proto.Meta
}

// analyzeMu serialises runs: NilAway keeps its configuration in a global flag set.
var analyzeMu sync.Mutex

// Run loads the packages under opt.Dir and runs NilAway on them.
func Run(ctx context.Context, opt Options) (*Result, error) {
	if opt.Dir == "" {
		return nil, fmt.Errorf("empty dir")
	}
	patterns := opt.Patterns
	if len(patterns) == 0 {
		patterns = []string{"./..."}
	}
	convert.ResetSourceCache()

	start := time.Now()
	pkgs, err := packages.Load(&packages.Config{
		Context: ctx,
		Dir:     opt.Dir,
		// NilAway needs syntax of the whole dependency graph: its analyzers run on
		// dependencies too, and LoadSyntax makes them panic on packages without files.
		Mode:  packages.LoadAllSyntax,
		Tests: false,
	}, patterns...)
	if err != nil {
		return nil, fmt.Errorf("load packages: %w", err)
	}
	if len(pkgs) == 0 {
		return nil, fmt.Errorf("no packages matched %q in %s", strings.Join(patterns, " "), opt.Dir)
	}

	res := &Result{Meta: proto.Meta{
		Engine:    version.Engine,
		Nilaway:   version.Nilaway(),
		Protocol:  proto.ProtocolVersion,
		GoVersion: runtime.Version(),
		LoadMs:    time.Since(start).Milliseconds(),
	}}
	for _, pkg := range pkgs {
		if pkg.Module != nil && res.Meta.Module == "" {
			res.Meta.Module = pkg.Module.Path
		}
		for _, e := range pkg.Errors {
			res.Meta.LoadErrors = append(res.Meta.LoadErrors, e.Error())
		}
	}

	includes := opt.IncludePkgs
	if len(includes) == 0 && res.Meta.Module != "" {
		includes = []string{res.Meta.Module}
	}

	analyzeMu.Lock()
	defer analyzeMu.Unlock()

	setFlag(config.PrettyPrintFlag, "false")
	setFlag(config.GroupErrorMessagesFlag, "false")
	setFlag(config.PrintFullFilePathFlag, "true")
	setFlag(config.IncludePkgsFlag, strings.Join(includes, ","))
	setFlag(config.ExcludePkgsFlag, strings.Join(opt.ExcludePkgs, ","))
	if opt.ExcludeTests {
		setFlag(config.ExcludeTestFilesFlag, "true")
	}

	start = time.Now()
	graph, err := checker.Analyze([]*analysis.Analyzer{nilaway.Analyzer}, pkgs, nil)
	if err != nil {
		return nil, fmt.Errorf("analyze: %w", err)
	}
	res.Meta.AnalyzeMs = time.Since(start).Milliseconds()

	seen := make(map[string]bool)
	res.Diagnostics = []proto.Diagnostic{}
	for _, act := range graph.Roots {
		if act.Err != nil {
			res.Meta.LoadErrors = append(res.Meta.LoadErrors, act.Err.Error())
			continue
		}
		for _, d := range act.Diagnostics {
			pd := convert.Diagnostic(act.Package, d)
			if !inside(opt.Dir, pd.File) {
				res.Meta.SkippedOutside++
				continue
			}
			key := fmt.Sprintf("%s:%d:%d:%s", pd.File, pd.Range.Start.Line, pd.Range.Start.Char, pd.Raw)
			if seen[key] {
				continue
			}
			seen[key] = true
			res.Diagnostics = append(res.Diagnostics, pd)
		}
	}

	sort.SliceStable(res.Diagnostics, func(i, j int) bool {
		a, b := res.Diagnostics[i], res.Diagnostics[j]
		if a.File != b.File {
			return a.File < b.File
		}
		if a.Range.Start.Line != b.Range.Start.Line {
			return a.Range.Start.Line < b.Range.Start.Line
		}
		return a.Range.Start.Char < b.Range.Start.Char
	})
	return res, nil
}

func setFlag(name, value string) {
	if err := config.Analyzer.Flags.Set(name, value); err != nil {
		log.Printf("nilawayd: set %s=%q: %v", name, value, err)
	}
}

// inside reports whether file lives under root. NilAway can report a finding in a dependency
// when the nil value comes from the analyzed module; the standalone checker hides those by
// default (include-errors-in-files = working directory), and so do we.
func inside(root, file string) bool {
	abs, err := filepath.Abs(root)
	if err != nil {
		return true
	}
	rel, err := filepath.Rel(abs, file)
	if err != nil {
		return false
	}
	return rel == "." || (rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)))
}
