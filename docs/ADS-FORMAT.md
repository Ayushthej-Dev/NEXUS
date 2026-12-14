# NEXUS ADS package format

An `.ads` file is a ZIP archive renamed with the `.ads` extension.

The archive must contain `manifest.json` at its root.

Example:
- manifest.json
- index.html
- styles.css
- scripts.js
- assets/

## Manifest

{
  "id": "com.example.myapp",
  "name": "My App",
  "version": "1.0.0",
  "description": "An example app",
  "entry": "index.html"
}

The ID may contain ASCII letters, numbers, dots, underscores and hyphens.
The entry field is optional but, when supplied, must point to a file in the package.

## Package creation

1. Put manifest.json and app files together in one folder.
2. Select the files inside that folder, not the folder itself.
3. Create a ZIP archive.
4. Rename the ZIP extension to `.ads`.
5. Install it through NEXUS.

Limits in this initial runtime:
- 50 MB maximum per extracted file.
- 250 MB maximum total extracted file size.
- Existing app IDs cannot be installed over; uninstall first.

## Important current limitation

This first runtime installs and manages packages. It does not yet execute installed apps in isolated app windows. Do not treat an installed app as sandboxed or launchable until that runtime feature is implemented and tested.