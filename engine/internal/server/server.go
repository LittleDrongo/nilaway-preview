// Package server implements the NDJSON request loop behind `nilawayd serve`.
package server

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/littledrongo/nilaway-preview/engine/internal/driver"
	"github.com/littledrongo/nilaway-preview/engine/internal/proto"
	"github.com/littledrongo/nilaway-preview/engine/internal/version"
)

// AnalyzeFunc runs one analysis. It is a function type so tests can substitute a stub.
type AnalyzeFunc func(context.Context, proto.AnalyzeRequest) (*driver.Result, error)

// Server speaks the protocol: one JSON request per line in, one JSON response per line out.
// Diagnostics and logs never share a stream.
type Server struct {
	In      io.Reader
	Out     io.Writer
	Log     *log.Logger
	Analyze AnalyzeFunc
	// Timeout bounds a single request; defaults to 120s.
	Timeout time.Duration
}

// Run serves requests until In is exhausted or ctx is cancelled.
func (s *Server) Run(ctx context.Context) error {
	if s.Analyze == nil {
		return errors.New("server: Analyze is nil")
	}
	timeout := s.Timeout
	if timeout <= 0 {
		timeout = 120 * time.Second
	}
	logger := s.Log
	if logger == nil {
		logger = log.New(io.Discard, "", 0)
	}

	var writeMu sync.Mutex
	enc := json.NewEncoder(s.Out)
	write := func(resp proto.Response) {
		writeMu.Lock()
		defer writeMu.Unlock()
		if err := enc.Encode(resp); err != nil {
			logger.Printf("write: %v", err)
		}
	}

	// current holds the cancel function of the request being processed, so that the reader
	// can abort it as soon as a newer request arrives.
	var current struct {
		mu     sync.Mutex
		cancel context.CancelFunc
	}
	setCancel := func(c context.CancelFunc) {
		current.mu.Lock()
		current.cancel = c
		current.mu.Unlock()
	}
	abort := func() {
		current.mu.Lock()
		if current.cancel != nil {
			current.cancel()
		}
		current.mu.Unlock()
	}

	requests := make(chan proto.AnalyzeRequest, 1)
	readErr := make(chan error, 1)

	go func() {
		defer close(requests)
		scanner := bufio.NewScanner(s.In)
		scanner.Buffer(make([]byte, 64*1024), 8*1024*1024)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "" {
				continue
			}
			var req proto.AnalyzeRequest
			if err := json.Unmarshal([]byte(line), &req); err != nil {
				write(proto.Response{OK: false, Error: &proto.Error{Code: "parse", Message: err.Error()}})
				continue
			}
			// A newer request supersedes whatever is running right now.
			abort()
			select {
			case requests <- req:
			default:
				<-requests
				requests <- req
			}
		}
		readErr <- scanner.Err()
	}()

	for req := range requests {
		reqCtx, cancel := context.WithTimeout(ctx, timeout)
		setCancel(cancel)
		write(s.handle(reqCtx, req))
		cancel()
		setCancel(nil)
	}
	return <-readErr
}

func (s *Server) handle(ctx context.Context, req proto.AnalyzeRequest) proto.Response {
	switch req.Op {
	case "", "analyze":
		res, err := s.Analyze(ctx, req)
		if err != nil {
			return proto.Response{ID: req.ID, OK: false, Error: &proto.Error{
				Code:    errorCode(ctx, err),
				Message: err.Error(),
			}}
		}
		meta := res.Meta
		return proto.Response{ID: req.ID, OK: true, Meta: &meta, Diagnostics: res.Diagnostics}

	case "version":
		meta := proto.Meta{
			Engine:    version.Engine,
			Nilaway:   version.Nilaway(),
			Protocol:  proto.ProtocolVersion,
			GoVersion: runtime.Version(),
		}
		return proto.Response{ID: req.ID, OK: true, Meta: &meta}

	default:
		return proto.Response{ID: req.ID, OK: false, Error: &proto.Error{
			Code:    "unknown-op",
			Message: fmt.Sprintf("unknown op %q", req.Op),
		}}
	}
}

func errorCode(ctx context.Context, err error) string {
	switch {
	case errors.Is(err, context.Canceled), errors.Is(ctx.Err(), context.Canceled):
		return "canceled"
	case errors.Is(err, context.DeadlineExceeded), errors.Is(ctx.Err(), context.DeadlineExceeded):
		return "timeout"
	default:
		return "analyze"
	}
}
