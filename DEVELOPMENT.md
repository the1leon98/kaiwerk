# Development

## Requirements (Windows 11)

- Node.js 22 or newer
- Rust (stable, MSVC toolchain) and the Microsoft C++ Build Tools
- WebView2, which is part of Windows 11

## Start the app

```powershell
cd apps/desktop
npm.cmd ci
npx.cmd tauri dev
```

`npm.cmd run dev` shows the interface in a browser without Rust. It uses a saved copy of the demo terminal
(`fixtures/demo.json`, and `fixtures/planned.json` for accepted suggestions), which a Rust test compares with the core.
After a change in the core, write them again:

```powershell
cargo run --release -p kaiwerk-core --example export_demo -- apps/desktop/fixtures
```

## Checks

```powershell
powershell -ExecutionPolicy Bypass -File scripts/check.ps1
```

The script runs formatting, linting, type checks, tests and the frontend build. The interface tests need a
browser and run separately: `npx.cmd playwright install chromium`, then `npm.cmd run test:ui`.

Every push of `main` or a `task/` branch runs the same checks on GitHub Actions and builds the Windows app.

## Third-party licenses

`node scripts/notices.mjs` writes `THIRD-PARTY-NOTICES.txt`. Run it after every change of the dependencies.

## Commit identity

This repository has one author. Activate the hooks once per clone:

```powershell
git config core.hooksPath .githooks
git config kaiwerk.authorEmail <github-noreply-address>
```
