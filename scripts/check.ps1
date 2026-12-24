# Runs every check of the repository. Stops at the first failure.
# The frontend comes first, because the Rust app embeds its build output.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

function Invoke-Step([string]$Name, [scriptblock]$Command) {
    Write-Host "== $Name"
    & $Command
    if ($LASTEXITCODE -ne 0) { throw "Check failed: $Name" }
}

Push-Location $root
try {
    if (Test-Path 'apps/desktop/package.json') {
        Push-Location 'apps/desktop'
        try {
            Invoke-Step 'Format' { npm.cmd run format:check }
            Invoke-Step 'Lint' { npm.cmd run lint }
            Invoke-Step 'Types' { npm.cmd run typecheck }
            Invoke-Step 'Unit tests' { npm.cmd test }
            Invoke-Step 'Build' { npm.cmd run build }
        }
        finally { Pop-Location }
    }
    if (Test-Path 'Cargo.toml') {
        Invoke-Step 'Rust format' { cargo fmt --all --check }
        Invoke-Step 'Rust lint' { cargo clippy --workspace --all-targets --locked -- -D warnings }
        Invoke-Step 'Rust tests' { cargo test --workspace --locked }
    }
    Write-Host 'All checks passed.'
}
finally { Pop-Location }
