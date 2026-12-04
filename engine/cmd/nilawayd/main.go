// Command nilawayd runs NilAway and reports findings as JSON.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"runtime"
	"strings"

	"github.com/drongo/nilaway-preview/engine/internal/driver"
	"github.com/drongo/nilaway-preview/engine/internal/proto"
	"github.com/drongo/nilaway-preview/engine/internal/version"
)

func main() {
	if len(os.Args) < 2 {
		usage()
		os.Exit(2)
	}
	var code int
	switch os.Args[1] {
	case "analyze":
		code = cmdAnalyze(os.Args[2:])
	case "version":
		code = cmdVersion(os.Args[2:])
	case "serve":
		code = cmdServe(os.Args[2:])
	default:
		usage()
		code = 2
	}
	os.Exit(code)
}

func usage() {
	fmt.Fprintln(os.Stderr, "usage: nilawayd <analyze|serve|version> [flags]")
}

func cmdAnalyze(args []string) int {
	fs := flag.NewFlagSet("analyze", flag.ExitOnError)
	dir := fs.String("dir", ".", "module directory to analyze")
	patterns := fs.String("patterns", "./...", "comma-separated package patterns")
	include := fs.String("include", "", "comma-separated package prefixes to analyze (default: module path)")
	exclude := fs.String("exclude", "", "comma-separated package prefixes to exclude")
	excludeTests := fs.Bool("exclude-tests", false, "exclude findings that involve test files")
	pretty := fs.Bool("pretty", true, "indent the JSON output")
	_ = fs.Parse(args)

	res, err := driver.Run(context.Background(), driver.Options{
		Dir:          *dir,
		Patterns:     splitList(*patterns),
		IncludePkgs:  splitList(*include),
		ExcludePkgs:  splitList(*exclude),
		ExcludeTests: *excludeTests,
	})

	resp := proto.Response{OK: err == nil}
	if err != nil {
		resp.Error = &proto.Error{Code: "analyze", Message: err.Error()}
	} else {
		resp.Meta = &res.Meta
		resp.Diagnostics = res.Diagnostics
	}

	var out []byte
	if *pretty {
		out, _ = json.MarshalIndent(resp, "", "  ")
	} else {
		out, _ = json.Marshal(resp)
	}
	fmt.Println(string(out))
	if err != nil {
		return 1
	}
	return 0
}

func cmdVersion(args []string) int {
	fs := flag.NewFlagSet("version", flag.ExitOnError)
	asJSON := fs.Bool("json", false, "print JSON")
	_ = fs.Parse(args)

	if *asJSON {
		out, _ := json.Marshal(map[string]any{
			"engine":   version.Engine,
			"nilaway":  version.Nilaway(),
			"protocol": proto.ProtocolVersion,
			"go":       runtime.Version(),
		})
		fmt.Println(string(out))
		return 0
	}
	fmt.Printf("nilawayd %s (nilaway %s, protocol %d, %s)\n",
		version.Engine, version.Nilaway(), proto.ProtocolVersion, runtime.Version())
	return 0
}

func cmdServe(args []string) int {
	fmt.Fprintln(os.Stderr, "nilawayd: serve is not implemented yet")
	return 3
}

func splitList(s string) []string {
	var out []string
	for _, part := range strings.Split(s, ",") {
		if part = strings.TrimSpace(part); part != "" {
			out = append(out, part)
		}
	}
	return out
}
