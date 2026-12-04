# NilAway Preview

Shows [NilAway](https://github.com/uber-go/nilaway) findings directly in VS Code: the
dereference site is underlined, the nil flow is attached as related information, and the
"NilAway Flow" view explains how the value reaches the crash point.

The extension does not analyze anything itself. It starts `nilawayd`, a small Go daemon that
embeds a pinned NilAway version, and renders what the daemon returns.

## Setup

1. Install the engine: `go install github.com/littledrongo/nilaway-preview/engine/cmd/nilawayd@latest`
   (or run the `NilAway: Install Engine` command).
2. Open a Go module and save a file — or run `NilAway: Analyze Workspace`.

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `nilaway.enable` | `true` | Run NilAway at all |
| `nilaway.runOnSave` | `true` | Analyze the saved file's package |
| `nilaway.debounceMs` | `500` | Delay between save and analysis |
| `nilaway.enginePath` | `""` | Explicit path to `nilawayd` |
| `nilaway.includePkgs` | `[]` | Package prefixes; empty means the module path |
| `nilaway.severity` | `warning` | Severity of findings |

## Suppression

NilAway understands `//nolint:nilaway` natively, including across packages. The quick fix
("Suppress with //nolint:nilaway") inserts it above the offending statement.
