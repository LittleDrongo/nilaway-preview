package convert

import (
	"go/ast"
	"go/token"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"unicode/utf16"

	"golang.org/x/tools/go/analysis"
	"golang.org/x/tools/go/packages"

	"github.com/littledrongo/nilaway-preview/engine/internal/proto"
)

// cwd is the directory NilAway makes its file names relative to.
var cwd, _ = os.Getwd()

// ResolvePath turns a path produced by NilAway into an absolute, cleaned path.
func ResolvePath(name string) string {
	if name == "" {
		return ""
	}
	if filepath.IsAbs(name) {
		return filepath.Clean(name)
	}
	return filepath.Clean(filepath.Join(cwd, name))
}

var (
	linesMu      sync.Mutex
	linesByFile  = map[string][]string{}
	maxCachedDoc = 512
)

// ResetSourceCache drops cached file contents. The daemon calls it before every analysis so
// it does not keep the sources of every project it has ever seen in memory.
func ResetSourceCache() {
	linesMu.Lock()
	defer linesMu.Unlock()
	linesByFile = map[string][]string{}
}

// sourceLines returns the file split into lines, cached for the current analysis run.
func sourceLines(name string) []string {
	linesMu.Lock()
	defer linesMu.Unlock()
	if lines, ok := linesByFile[name]; ok {
		return lines
	}
	if len(linesByFile) >= maxCachedDoc {
		linesByFile = map[string][]string{}
	}
	data, err := os.ReadFile(name)
	if err != nil {
		linesByFile[name] = nil
		return nil
	}
	lines := strings.Split(strings.ReplaceAll(string(data), "\r\n", "\n"), "\n")
	linesByFile[name] = lines
	return lines
}

// utf16Column converts a zero-based byte offset within line into a zero-based UTF-16 offset,
// which is what VS Code counts.
func utf16Column(line string, byteOffset int) int {
	if byteOffset <= 0 {
		return 0
	}
	col := 0
	for i, r := range line {
		if i >= byteOffset {
			break
		}
		n := utf16.RuneLen(r)
		if n < 1 {
			n = 1
		}
		col += n
	}
	return col
}

func position(file string, p token.Position) proto.Position {
	lines := sourceLines(file)
	if p.Line >= 1 && p.Line <= len(lines) {
		return proto.Position{Line: p.Line - 1, Char: utf16Column(lines[p.Line-1], p.Column-1)}
	}
	return proto.Position{Line: max(p.Line-1, 0), Char: max(p.Column-1, 0)}
}

// Diagnostic converts one NilAway finding into a wire diagnostic.
func Diagnostic(pkg *packages.Package, d analysis.Diagnostic) proto.Diagnostic {
	fset := pkg.Fset
	pos := fset.Position(d.Pos)
	file := ResolvePath(pos.Filename)

	start := position(file, pos)
	end := start
	if d.End.IsValid() && d.End > d.Pos {
		if endPos := fset.Position(d.End); endPos.Filename == pos.Filename {
			end = position(file, endPos)
		}
	}
	if end == start {
		if nodeStart, nodeEnd, ok := enclosingRange(pkg, d.Pos); ok {
			start, end = nodeStart, nodeEnd
		}
	}

	raw := strings.TrimRight(d.Message, "\n")
	header, flow := ParseFlow(raw)
	return proto.Diagnostic{
		File:     file,
		Range:    proto.Range{Start: start, End: end},
		Severity: "warning",
		Message:  header,
		Raw:      raw,
		Flow:     flow,
	}
}

// enclosingRange finds the smallest AST node containing pos and returns its range.
// NilAway reports a bare token position, so this is what turns it into a squiggle.
// Identifiers and literals are skipped: underlining a single letter is less useful than
// underlining the whole selector or call that panics.
func enclosingRange(pkg *packages.Package, pos token.Pos) (proto.Position, proto.Position, bool) {
	var best, anyBest ast.Node
	for _, file := range pkg.Syntax {
		if pos < file.Pos() || pos >= file.End() {
			continue
		}
		ast.Inspect(file, func(n ast.Node) bool {
			if n == nil {
				return true
			}
			if n.Pos() <= pos && pos < n.End() {
				if anyBest == nil || n.End()-n.Pos() < anyBest.End()-anyBest.Pos() {
					anyBest = n
				}
				switch n.(type) {
				case *ast.Ident, *ast.BasicLit:
					// Too small to be useful on its own.
				default:
					if best == nil || n.End()-n.Pos() < best.End()-best.Pos() {
						best = n
					}
				}
				return true
			}
			return false
		})
	}
	if best == nil {
		best = anyBest
	}
	if best == nil {
		return proto.Position{}, proto.Position{}, false
	}
	name := ResolvePath(pkg.Fset.Position(best.Pos()).Filename)
	return position(name, pkg.Fset.Position(best.Pos())), position(name, pkg.Fset.Position(best.End())), true
}
