# NilAway Preview

[NilAway](https://github.com/uber-go/nilaway) findings in VS Code: underlined dereference,
nil flow as related information, and a "NilAway Flow" view. The extension starts `nilawayd`,
a small Go daemon with a pinned NilAway version.

## Setup

```shell
go install github.com/littledrongo/nilaway-preview/engine/cmd/nilawayd@latest
```

Or run `NilAway: Install Engine`. Then save a Go file, or run `NilAway: Analyze Workspace`.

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
