# Runs the go tool with build and module caches inside the repository.
#
# The default caches live under %LOCALAPPDATA% and %USERPROFILE%, which the DSH sandbox
# cannot write to, so every go invocation from this workspace goes through this wrapper.
#
# Usage (from any directory):
#   ./scripts/gow.ps1 build ./...
#   ./scripts/gow.ps1 test ./internal/...

param([Parameter(ValueFromRemainingArguments = $true)][string[]]$GoArgs)

$root = Split-Path -Parent $PSScriptRoot
$env:GOCACHE = Join-Path $root '.cache\gobuild'
$env:GOMODCACHE = Join-Path $root '.cache\gomod'

& go @GoArgs
exit $LASTEXITCODE
