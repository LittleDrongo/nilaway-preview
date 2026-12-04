# NilAway Preview

[NilAway](https://github.com/uber-go/nilaway) findings in VS Code: underlined dereference,
nil flow, and a flow view.

![NilAway findings in the Problems panel](docs/images/preview.png)

## Install

Marketplace: **NilAway Preview** — `Drongo.nilaway-preview-plugin`. Or install a VSIX.

On first run the extension installs `nilawayd` and the `nilaway` CLI with `go install`.

## Layout

- `extension/` — VS Code extension (TypeScript)
- `engine/` — Go daemon embedding a pinned NilAway

## Develop

```shell
cd engine && go test ./...
cd extension && npm ci && npm run build && npm test
```

## Docs

[PLAN.md](PLAN.md) · [CHECKLIST.md](CHECKLIST.md) · [docs/manual-test.md](docs/manual-test.md)

MIT. NilAway is Apache 2.0.
