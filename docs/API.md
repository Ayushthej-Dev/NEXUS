# NEXUS API foundation

The runtime currently implements these native operations:

- `Nexus.apps.list()`
- `Nexus.apps.install(sourcePath)`
- `Nexus.apps.uninstall(id)`
- `Nexus.storage.get(appId, key)`
- `Nexus.storage.set(appId, key, value)`
- `Nexus.storage.remove(appId, key)`

Browser-provided APIs are also exposed for:
- dialogs
- clipboard
- notifications
- network fetch
- camera and microphone requests
- screen capture requests

Browser APIs are subject to Windows, WebView and user permission restrictions.

## Not implemented yet

- Launching installed apps in isolated windows
- Per-app trusted identity and permission enforcement
- Native window management API
- Native file-system API
- Native system information API
- App updates and signing
- Android runtime

The JavaScript API foundation is not a security boundary. Do not distribute untrusted apps with sensitive native access until per-app identity, permission checks and isolation are implemented.