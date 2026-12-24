# Development

## Requirements (Windows 11)

- Node.js 22 or newer
- Rust (stable, MSVC toolchain) and the Microsoft C++ Build Tools
- WebView2, which is part of Windows 11

## Checks

```powershell
powershell -ExecutionPolicy Bypass -File scripts/check.ps1
```

The script runs formatting, linting, type checks, tests and the frontend build.

## Commit identity

This repository has one author. Activate the hooks once per clone:

```powershell
git config core.hooksPath .githooks
git config kaiwerk.authorEmail <github-noreply-address>
```
