package server

import (
	"context"
	"encoding/json"
	"io"
	"strings"
	"testing"
	"time"

	"github.com/littledrongo/nilaway-preview/engine/internal/driver"
	"github.com/littledrongo/nilaway-preview/engine/internal/proto"
)

// stubAnalyzer answers immediately, except for dir "slow", where it blocks until cancellation.
type stubAnalyzer struct {
	started chan struct{}
}

func (a *stubAnalyzer) analyze(ctx context.Context, req proto.AnalyzeRequest) (*driver.Result, error) {
	if req.Dir == "slow" {
		select {
		case a.started <- struct{}{}:
		default:
		}
		<-ctx.Done()
		return nil, ctx.Err()
	}
	return &driver.Result{
		Meta:        proto.Meta{Module: "stub", Engine: "test"},
		Diagnostics: []proto.Diagnostic{{File: "x.go", Message: "stub finding"}},
	}, nil
}

func runServer(t *testing.T, in io.Reader, out io.Writer, stub *stubAnalyzer, timeout time.Duration) <-chan error {
	t.Helper()
	done := make(chan error, 1)
	srv := &Server{In: in, Out: out, Analyze: stub.analyze, Timeout: timeout}
	go func() { done <- srv.Run(context.Background()) }()
	return done
}

func TestVersionOp(t *testing.T) {
	in := strings.NewReader(`{"id":1,"op":"version"}` + "\n")
	pr, pw := io.Pipe()
	defer pw.Close()

	done := runServer(t, in, pw, &stubAnalyzer{}, time.Second)
	defer func() {
		if err := <-done; err != nil {
			t.Errorf("Run: %v", err)
		}
	}()

	var resp proto.Response
	if err := json.NewDecoder(pr).Decode(&resp); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if !resp.OK || resp.ID != 1 {
		t.Fatalf("unexpected response: %+v", resp)
	}
	if resp.Meta == nil || resp.Meta.Protocol != proto.ProtocolVersion {
		t.Fatalf("protocol version missing: %+v", resp.Meta)
	}
}

func TestAnalyzeOp(t *testing.T) {
	in := strings.NewReader(`{"id":7,"op":"analyze","dir":"ok"}` + "\n")
	pr, pw := io.Pipe()
	defer pw.Close()

	done := runServer(t, in, pw, &stubAnalyzer{}, time.Second)
	defer func() {
		if err := <-done; err != nil {
			t.Errorf("Run: %v", err)
		}
	}()

	var resp proto.Response
	if err := json.NewDecoder(pr).Decode(&resp); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if !resp.OK || resp.ID != 7 {
		t.Fatalf("unexpected response: %+v", resp)
	}
	if len(resp.Diagnostics) != 1 || resp.Diagnostics[0].File != "x.go" {
		t.Fatalf("unexpected diagnostics: %+v", resp.Diagnostics)
	}
}

func TestParseErrorKeepsServing(t *testing.T) {
	in := strings.NewReader("{not json\n{\"id\":2,\"op\":\"version\"}\n")
	pr, pw := io.Pipe()
	defer pw.Close()

	done := runServer(t, in, pw, &stubAnalyzer{}, time.Second)
	dec := json.NewDecoder(pr)

	var first proto.Response
	if err := dec.Decode(&first); err != nil {
		t.Fatalf("decode first: %v", err)
	}
	if first.OK || first.Error == nil || first.Error.Code != "parse" {
		t.Fatalf("want parse error, got %+v", first)
	}

	var second proto.Response
	if err := dec.Decode(&second); err != nil {
		t.Fatalf("decode second: %v", err)
	}
	if !second.OK || second.ID != 2 {
		t.Fatalf("server stopped after parse error: %+v", second)
	}
	if err := <-done; err != nil {
		t.Errorf("Run: %v", err)
	}
}

func TestNewRequestCancelsPrevious(t *testing.T) {
	inR, inW := io.Pipe()
	pr, pw := io.Pipe()
	defer pw.Close()
	defer inW.Close()

	stub := &stubAnalyzer{started: make(chan struct{}, 1)}
	done := runServer(t, inR, pw, stub, 5*time.Second)

	if _, err := io.WriteString(inW, `{"id":1,"op":"analyze","dir":"slow"}`+"\n"); err != nil {
		t.Fatal(err)
	}
	select {
	case <-stub.started:
	case <-time.After(2 * time.Second):
		t.Fatal("slow analysis did not start")
	}
	if _, err := io.WriteString(inW, `{"id":2,"op":"analyze","dir":"ok"}`+"\n"); err != nil {
		t.Fatal(err)
	}

	dec := json.NewDecoder(pr)
	var first, second proto.Response
	if err := dec.Decode(&first); err != nil {
		t.Fatalf("decode first: %v", err)
	}
	if err := dec.Decode(&second); err != nil {
		t.Fatalf("decode second: %v", err)
	}
	if first.ID != 1 || first.OK || first.Error == nil || first.Error.Code != "canceled" {
		t.Fatalf("first response = %+v, want canceled", first)
	}
	if second.ID != 2 || !second.OK {
		t.Fatalf("second response = %+v, want ok", second)
	}

	inW.Close()
	if err := <-done; err != nil {
		t.Errorf("Run: %v", err)
	}
}

func TestTimeout(t *testing.T) {
	in := strings.NewReader(`{"id":9,"op":"analyze","dir":"slow"}` + "\n")
	pr, pw := io.Pipe()
	defer pw.Close()

	done := runServer(t, in, pw, &stubAnalyzer{started: make(chan struct{}, 1)}, 50*time.Millisecond)

	var resp proto.Response
	if err := json.NewDecoder(pr).Decode(&resp); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if resp.OK || resp.Error == nil || resp.Error.Code != "timeout" {
		t.Fatalf("want timeout, got %+v", resp)
	}
	if err := <-done; err != nil {
		t.Errorf("Run: %v", err)
	}
}

func TestUnknownOp(t *testing.T) {
	in := strings.NewReader(`{"id":3,"op":"frobnicate"}` + "\n")
	pr, pw := io.Pipe()
	defer pw.Close()

	done := runServer(t, in, pw, &stubAnalyzer{}, time.Second)

	var resp proto.Response
	if err := json.NewDecoder(pr).Decode(&resp); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if resp.OK || resp.Error == nil || resp.Error.Code != "unknown-op" {
		t.Fatalf("want unknown-op, got %+v", resp)
	}
	if err := <-done; err != nil {
		t.Errorf("Run: %v", err)
	}
}
