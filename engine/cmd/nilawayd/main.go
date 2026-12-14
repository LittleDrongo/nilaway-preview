// Command nilawayd runs NilAway and reports findings as JSON.
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"os"
	"runtime"
	"strings"
	"time"

	"github.com/littledrongo/nilaway-preview/engine/internal/driver"
	"github.com/littledrongo/nilaway-preview/engine/internal/proto"
	"github.com/littledrongo/nilaway-preview/engine/internal/server"
	"github.com/littledrongo/nilaway-preview/engine/internal/version"
)

func main() {
	lowerOomPriority()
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

// lowerOomPriority makes the kernel prefer killing the engine over the editor or the desktop
// when the machine runs out of memory. Best effort, Linux only.
func lowerOomPriority() {
	if runtime.GOOS != "linux" {
		return
	}
	_ = os.WriteFile("/proc/self/oom_score_adj", []byte("500"), 0o644)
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
	fs := flag.NewFlagSet("serve", flag.ExitOnError)
	timeout := fs.Duration("timeout", 120*time.Second, "per-request analysis timeout")
	_ = fs.Parse(args)

	logger := log.New(os.Stderr, "nilawayd: ", log.LstdFlags|log.Lmicroseconds)
	srv := &server.Server{
		In:      os.Stdin,
		Out:     os.Stdout,
		Log:     logger,
		Timeout: *timeout,
		Analyze: func(ctx context.Context, req proto.AnalyzeRequest) (*driver.Result, error) {
			return driver.Run(ctx, driver.Options{
				Dir:          req.Dir,
				Patterns:     req.Patterns,
				IncludePkgs:  req.IncludePkgs,
				ExcludePkgs:  req.ExcludePkgs,
				ExcludeTests: req.ExcludeTests,
			})
		},
	}
	if err := srv.Run(context.Background()); err != nil {
		logger.Printf("serve: %v", err)
		return 1
	}
	return 0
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
