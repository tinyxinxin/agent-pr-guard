# Publish the CLI to npm.
#
# Prerequisites:
#   1. npm login (or NPM_TOKEN set as an automation token with publish rights)
#   2. pnpm -r build && pnpm test
#   3. package versions already bumped (currently 0.3.0)
#
# What it does:
#   - packs @agent-pr-guard/core and agent-pr-guard to verify the tarballs
#   - publishes core first, then the CLI (which depends on it)
#
# Usage:  ./scripts/publish-npm.ps1            (dry run)
#         ./scripts/publish-npm.ps1 -Publish   (real publish, needs npm auth)
param([switch]$Publish)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
  pnpm -r build
  pnpm test

  $coreDir = Join-Path $root "packages/core"
  $cliDir = Join-Path $root "packages/cli"

  Write-Output "== pack check =="
  Push-Location $coreDir; pnpm pack --dry-run; Pop-Location
  Push-Location $cliDir; pnpm pack --dry-run; Pop-Location

  if (-not $Publish) {
    Write-Output "Dry run complete. Re-run with -Publish after npm login."
    exit 0
  }

  Push-Location $coreDir
  Write-Output "== publishing @agent-pr-guard/core =="
  pnpm publish --access public --no-git-checks
  Pop-Location

  Push-Location $cliDir
  Write-Output "== publishing agent-pr-guard =="
  pnpm publish --access public --no-git-checks
  Pop-Location

  Write-Output "Done. Verify: npm view agent-pr-guard version"
} finally {
  Pop-Location
}
