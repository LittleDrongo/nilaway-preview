# NilAway Preview

VS Code extension showing [NilAway](https://github.com/uber-go/nilaway) findings with nil-flow
explanations.

- `extension/` — TypeScript UI (diagnostics, flow view, suppression)
- `engine/` — Go daemon `nilawayd` embedding a pinned NilAway version

## Status

M3–M5 implemented, not yet verified in a live VS Code. See [CHECKLIST.md](CHECKLIST.md).

## Build and test

```shell
cd engine && go build ./cmd/nilawayd && go test ./...
cd extension && npm install && npm run build && npm test
```

Install the engine: `go install github.com/littledrongo/nilaway-preview/engine/cmd/nilawayd@latest`
(the extension does this itself on first activation, together with the `nilaway` CLI).

## Docs

- [PLAN.md](PLAN.md) — design and milestones
- [CHECKLIST.md](CHECKLIST.md) — progress
- [docs/manual-test.md](docs/manual-test.md) — VS Code checklist

## License

Extension code is MIT. NilAway is Apache 2.0.
