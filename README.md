# NEXUS

NEXUS is a Windows desktop runtime for managing `.ads` application packages.

## Technology
- Tauri 2
- Rust
- Vite
- JavaScript

## Requirements for local development
- Node.js 22 LTS
- Rust stable
- Windows C++ build tools and WebView2

The GitHub Actions workflow builds the Windows installer in the cloud.

## Local frontend check
npm install
npm run build

## Package format
See docs/ADS-FORMAT.md.

## Current release scope
The initial release provides package installation, listing, uninstalling and app-scoped storage. App execution, strong isolation, native permission enforcement and Android support are future implementation stages.