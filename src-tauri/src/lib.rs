
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File},
    io::{Read, Write},
    path::{Component, Path, PathBuf},
};
use tauri::{
    webview::WebviewWindowBuilder,
    AppHandle, Manager, WebviewUrl, WebviewWindow,
};
use zip::ZipArchive;

const MAX_FILE_SIZE: u64 = 50 * 1024 * 1024;
const MAX_TOTAL_SIZE: u64 = 250 * 1024 * 1024;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AppManifest {
    id: String,
    name: String,
    version: String,
    description: Option<String>,
    entry: Option<String>,
    icon: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InstalledApp {
    id: String,
    name: String,
    version: String,
    description: Option<String>,
    icon_path: Option<String>,
}

fn app_root(app: &AppHandle) -> Result<PathBuf, String> {
    let path = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let root = path.join("apps");
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    Ok(root)
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 80
        && id.chars().all(|c| {
            c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.'
        })
        && id != "."
        && id != ".."
}

fn require_main(window: &WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("This operation is only available from NEXUS.".into());
    }
    Ok(())
}

fn app_id_for_window(window: &WebviewWindow) -> Result<String, String> {
    let encoded = window
        .label()
        .strip_prefix("app-")
        .ok_or("This window is not an installed app.")?;

    if encoded.is_empty() || encoded.len() % 2 != 0 {
        return Err("Invalid app window.".into());
    }

    let mut bytes = Vec::new();

    for index in (0..encoded.len()).step_by(2) {
        let byte = u8::from_str_radix(&encoded[index..index + 2], 16)
            .map_err(|_| "Invalid app window.")?;
        bytes.push(byte);
    }

    let id = String::from_utf8(bytes)
        .map_err(|_| "Invalid app window.")?;

    if !valid_id(&id) {
        return Err("Invalid app ID.".into());
    }

    Ok(id)
}

fn app_window_label(id: &str) -> String {
    let encoded: String = id
        .bytes()
        .map(|byte| format!("{byte:02x}"))
        .collect();

    format!("app-{encoded}")
}

fn relative_file(folder: &Path, value: &str) -> Option<PathBuf> {
    let relative = Path::new(value);

    if relative.as_os_str().is_empty()
        || relative.is_absolute()
        || relative.components().any(|component| {
            !matches!(component, Component::Normal(_))
        })
    {
        return None;
    }

    let path = folder.join(relative);

    if path.is_file() {
        Some(path)
    } else {
        None
    }
}

fn read_manifest(folder: &Path) -> Result<AppManifest, String> {
    let bytes = fs::read(folder.join("manifest.json"))
        .map_err(|e| e.to_string())?;

    let manifest: AppManifest = serde_json::from_slice(&bytes)
        .map_err(|e| format!("Invalid manifest: {e}"))?;

    if !valid_id(&manifest.id) || manifest.name.trim().is_empty() {
        return Err("Manifest has an invalid ID or name.".into());
    }

    let entry = manifest.entry.as_deref().unwrap_or("index.html");

    if relative_file(folder, entry).is_none() {
        return Err("The app entry file is missing or invalid.".into());
    }

    if let Some(icon) = &manifest.icon {
        if relative_file(folder, icon).is_none() {
            return Err("The app icon path is invalid or missing.".into());
        }
    }

    Ok(manifest)
}

fn installed_app(folder: &Path) -> Result<InstalledApp, String> {
    let manifest = read_manifest(folder)?;

    let icon_file = manifest
        .icon
        .as_deref()
        .and_then(|value| relative_file(folder, value))
        .or_else(|| relative_file(folder, "logo.png"));

    Ok(InstalledApp {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        description: manifest.description,
        icon_path: icon_file.map(|path| path.to_string_lossy().to_string()),
    })
}

#[tauri::command]
fn list_apps(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<Vec<InstalledApp>, String> {
    require_main(&window)?;

    let root = app_root(&app)?;
    let mut result = Vec::new();

    for item in fs::read_dir(root).map_err(|e| e.to_string())? {
        let item = item.map_err(|e| e.to_string())?;

        if !item.file_type().map_err(|e| e.to_string())?.is_dir() {
            continue;
        }

        if let Ok(installed) = installed_app(&item.path()) {
            result.push(installed);
        }
    }

    result.sort_by(|a, b| {
        a.name.to_lowercase().cmp(&b.name.to_lowercase())
    });

    Ok(result)
}

#[tauri::command]
fn install_ads(
    app: AppHandle,
    window: WebviewWindow,
    source_path: String,
) -> Result<InstalledApp, String> {
    require_main(&window)?;

    let source = PathBuf::from(&source_path);

    if !source.is_file() {
        return Err("Selected package does not exist.".into());
    }

    let file = File::open(source).map_err(|e| e.to_string())?;

    let mut archive = ZipArchive::new(file)
        .map_err(|e| format!("Invalid ADS archive: {e}"))?;

    let root = app_root(&app)?;
    let temporary = root.join(format!(".install-{}", std::process::id()));

    if temporary.exists() {
        fs::remove_dir_all(&temporary).map_err(|e| e.to_string())?;
    }

    fs::create_dir_all(&temporary).map_err(|e| e.to_string())?;

    let extraction = (|| -> Result<(), String> {
        let mut total: u64 = 0;

        for index in 0..archive.len() {
            let mut entry = archive.by_index(index).map_err(|e| e.to_string())?;

            if entry.is_dir() {
                continue;
            }

            let enclosed = entry
                .enclosed_name()
                .ok_or("Archive contains an unsafe path.")?
                .to_path_buf();

            if enclosed.components().any(|component| {
                !matches!(component, Component::Normal(_))
            }) {
                return Err("Archive contains an unsafe path.".into());
            }

            let size = entry.size();

            if size > MAX_FILE_SIZE {
                return Err("An archive file exceeds the 50 MB limit.".into());
            }

            total = total
                .checked_add(size)
                .ok_or("Archive size overflow.")?;

            if total > MAX_TOTAL_SIZE {
                return Err("Archive exceeds the 250 MB limit.".into());
            }

            let destination = temporary.join(enclosed);

            if let Some(parent) = destination.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }

            let mut data = Vec::with_capacity(size as usize);

            entry
                .take(MAX_FILE_SIZE + 1)
                .read_to_end(&mut data)
                .map_err(|e| e.to_string())?;

            if data.len() as u64 != size {
                return Err("Archive entry size mismatch.".into());
            }

            let mut output =
                File::create(destination).map_err(|e| e.to_string())?;

            output.write_all(&data).map_err(|e| e.to_string())?;
        }

        read_manifest(&temporary)?;
        Ok(())
    })();

    if let Err(error) = extraction {
        let _ = fs::remove_dir_all(&temporary);
        return Err(error);
    }

    let manifest = read_manifest(&temporary)?;
    let destination = root.join(&manifest.id);

    if destination.exists() {
        let _ = fs::remove_dir_all(&temporary);
        return Err(
            "This app ID is already installed. Remove it before reinstalling."
                .into(),
        );
    }

    fs::rename(&temporary, &destination).map_err(|e| {
        let _ = fs::remove_dir_all(&temporary);
        e.to_string()
    })?;

    installed_app(&destination)
}

#[tauri::command]
fn uninstall_app(
    app: AppHandle,
    window: WebviewWindow,
    id: String,
) -> Result<(), String> {
    require_main(&window)?;

    if !valid_id(&id) {
        return Err("Invalid app ID.".into());
    }

    let folder = app_root(&app)?.join(id);

    if !folder.exists() {
        return Err("App is not installed.".into());
    }

    fs::remove_dir_all(folder).map_err(|e| e.to_string())
}

// Escape-key confirmation dialog.
const EXIT_SCRIPT: &str = r##"
(function () {
    if (window.__NEXUS_EXIT_READY__) return;
    window.__NEXUS_EXIT_READY__ = true;

    let dialog = null;

    function showExitDialog() {
        if (dialog) return;

        dialog = document.createElement("div");

        dialog.style.cssText = `
            position:fixed;
            inset:0;
            z-index:2147483647;
            display:flex;
            align-items:center;
            justify-content:center;
            background:rgba(0,0,0,.72);
            backdrop-filter:blur(12px);
            font-family:Arial,sans-serif;
            color:white;
        `;

        dialog.innerHTML = `
            <div style="
                width:min(390px,88vw);
                padding:30px;
                border-radius:20px;
                background:#151b2a;
                border:1px solid #34445e;
                box-shadow:0 20px 80px #0009;
                text-align:center;
            ">
                <div style="font-size:30px;margin-bottom:12px">⏸</div>
                <h2 style="margin:0 0 10px;font-size:23px">
                    Close this app?
                </h2>
                <p style="color:#aab7ca;line-height:1.5">
                    Your app will close and return you to NEXUS.
                </p>
                <div style="
                    display:flex;
                    gap:12px;
                    justify-content:center;
                    margin-top:24px;
                ">
                    <button id="nexus-resume" style="
                        padding:12px 20px;
                        border:1px solid #52617a;
                        border-radius:10px;
                        background:#222d40;
                        color:white;
                        cursor:pointer;
                    ">Resume</button>
                    <button id="nexus-exit" style="
                        padding:12px 20px;
                        border:0;
                        border-radius:10px;
                        background:#54dfff;
                        color:#07121d;
                        font-weight:bold;
                        cursor:pointer;
                    ">Exit app</button>
                </div>
            </div>
        `;

        document.documentElement.appendChild(dialog);

        dialog.querySelector("#nexus-resume").onclick = () => {
            dialog.remove();
            dialog = null;
        };

        dialog.querySelector("#nexus-exit").onclick = async () => {
            const button = dialog.querySelector("#nexus-exit");
            button.disabled = true;
            button.textContent = "Closing...";

            try {
                await window.__TAURI__.core.invoke("close_app_window");
            } catch (error) {
                button.disabled = false;
                button.textContent = "Try again";
                console.error(error);
            }
        };
    }

    window.addEventListener("keydown", function (event) {
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopImmediatePropagation();
            showExitDialog();
        }
    }, true);
})();
"##;

#[tauri::command]
fn launch_app(
    app: AppHandle,
    window: WebviewWindow,
    id: String,
) -> Result<(), String> {
    require_main(&window)?;

    if !valid_id(&id) {
        return Err("Invalid app ID.".into());
    }

    let folder = app_root(&app)?.join(&id);
    let manifest = read_manifest(&folder)?;

    let entry = manifest.entry.as_deref().unwrap_or("index.html");

    let entry_path = relative_file(&folder, entry)
        .ok_or("App entry file is missing.")?;

    let label = app_window_label(&id);

    if let Some(existing) = app.get_webview_window(&label) {
        existing.set_focus().map_err(|e| e.to_string())?;
        return Ok(());
    }

    let main_window = app
        .get_webview_window("main")
        .ok_or("NEXUS main window is unavailable.")?;

    // Tauri 2.13 requires the second protocol argument.
    // None selects the configured default asset protocol.
    let asset_url = main_window
        .convert_file_src(&entry_path, None)
        .map_err(|e| e.to_string())?;

    let external_url = asset_url
        .parse()
        .map_err(|e: url::ParseError| e.to_string())?;

    WebviewWindowBuilder::new(
        &app,
        label,
        WebviewUrl::External(external_url),
    )
    .title(&manifest.name)
    .fullscreen(true)
    .decorations(false)
    .initialization_script(EXIT_SCRIPT)
    .build()
    .map_err(|e| format!("Could not launch app: {e}"))?;

    Ok(())
}

#[tauri::command]
fn close_app_window(window: WebviewWindow) -> Result<(), String> {
    app_id_for_window(&window)?;

    window.close().map_err(|e| e.to_string())
}

fn storage_file(
    app: &AppHandle,
    window: &WebviewWindow,
    key: &str,
) -> Result<PathBuf, String> {
    let id = app_id_for_window(window)?;

    if key.is_empty() || key.len() > 200 {
        return Err("Invalid storage key.".into());
    }

    Ok(app_root(app)?
        .join(id)
        .join("data")
        .join(format!("{}.json", simple_key(key))))
}

#[tauri::command]
fn storage_get(
    app: AppHandle,
    window: WebviewWindow,
    key: String,
) -> Result<Option<String>, String> {
    let file = storage_file(&app, &window, &key)?;

    if !file.exists() {
        return Ok(None);
    }

    fs::read_to_string(file)
        .map(Some)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn storage_set(
    app: AppHandle,
    window: WebviewWindow,
    key: String,
    value: String,
) -> Result<(), String> {
    if value.len() > 1_000_000 {
        return Err("Storage value is too large.".into());
    }

    let file = storage_file(&app, &window, &key)?;

    let parent = file
        .parent()
        .ok_or("Invalid storage location.")?;

    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    fs::write(file, value).map_err(|e| e.to_string())
}

#[tauri::command]
fn storage_remove(
    app: AppHandle,
    window: WebviewWindow,
    key: String,
) -> Result<(), String> {
    let file = storage_file(&app, &window, &key)?;

    if file.exists() {
        fs::remove_file(file).map_err(|e| e.to_string())?;
    }

    Ok(())
}

fn simple_key(key: &str) -> String {
    key.bytes()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            list_apps,
            install_ads,
            uninstall_app,
            launch_app,
            close_app_window,
            storage_get,
            storage_set,
            storage_remove
        ])
        .run(tauri::generate_context!())
        .expect("NEXUS runtime failed");
}
