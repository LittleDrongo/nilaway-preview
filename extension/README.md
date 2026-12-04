# NilAway Preview

[NilAway](https://github.com/uber-go/nilaway) findings in VS Code: underlined dereference,
nil flow as related information, and a "NilAway Flow" view. The extension starts `nilawayd`,
a small Go daemon with a pinned NilAway version.

## Setup

On first activation the extension installs both binaries with `go install`: `nilawayd` (the
engine) and the `nilaway` CLI, built from the same NilAway version. Later activations check
for newer versions once a day and offer to update.

Requires Go on PATH; without it, install manually:

```shell
go install github.com/littledrongo/nilaway-preview/engine/cmd/nilawayd@latest
go install go.uber.org/nilaway/cmd/nilaway@latest
```

## Modules

The nearest `go.mod` decides the analysis root; folders without one are skipped. Workspace
analysis also finds nested modules (up to 25, excluding `testdata`, `vendor`, `.git`).

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `nilaway.enable` | `true` | Run NilAway |
| `nilaway.runOnSave` | `true` | Analyze the saved file's package |
| `nilaway.debounceMs` | `500` | Delay after save |
| `nilaway.enginePath` | `""` | Path to `nilawayd` |
| `nilaway.engineAutoInstall` | `always` | `go install` on first activation: `always`, `prompt`, `never` |
| `nilaway.includePkgs` | `[]` | Package prefixes; empty = module path |
| `nilaway.severity` | `warning` | Severity of findings |

## Suppression

`//nolint:nilaway` works natively, including across packages. The quick fix inserts it above
the offending statement.
