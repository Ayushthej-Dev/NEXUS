use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File},
    io::{Read, Write},
    path::{Component, Path, PathBuf},
};
use tauri::{AppHandle, Manager};
use zip::ZipArchive;

const MAX_FILE_SIZE: u64 = 50 * 1024 * 1024;
const MAX_TOTAL_SIZE: u64 = 250 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AppManifest {
    id: String,
    name: String,
    version: String,
    description: Option<String>,
    entry: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InstalledApp {
    id: String,
    name: String,
    version: String,
    description: Option<String>,
}

fn app_root(app: &AppHandle) -> Result<PathBuf, String> {
    let path = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    Ok(path.join("apps"))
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

fn read_manifest(folder: &Path) -> Result<AppManifest, String> {
    let path = folder.join("manifest.json");
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let manifest: AppManifest =
        serde_json::from_slice(&bytes).map_err(|e| format!("Invalid manifest: {e}"))?;

    if !valid_id(&manifest.id) || manifest.name.trim().is_empty() {
        return Err("Manifest has an invalid ID or name".into());
    }
    Ok(manifest)
}

#[tauri::command]
fn list_apps(app: AppHandle) -> Result<Vec<InstalledApp>, String> {
    let root = app_root(&app)?;
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;

    let mut result = Vec::new();
    for item in fs::read_dir(root).map_err(|e| e.to_string())? {
        let item = item.map_err(|e| e.to_string())?;
        if !item.file_type().map_err(|e| e.to_string())?.is_dir() {
            continue;
        }
        if let Ok(manifest) = read_manifest(&item.path()) {
            result.push(InstalledApp {
                id: manifest.id,
                name: manifest.name,
                version: manifest.version,
                description: manifest.description,
            });
        }
    }
    result.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(result)
}

#[tauri::command]
fn install_ads(app: AppHandle, source_path: String) -> Result<InstalledApp, String> {
    let source = PathBuf::from(&source_path);
    if !source.is_file() {
        return Err("Selected package does not exist".into());
    }

    let file = File::open(source).map_err(|e| e.to_string())?;
    let mut archive = ZipArchive::new(file).map_err(|e| format!("Invalid ADS archive: {e}"))?;

    let root = app_root(&app)?;
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;

    let temporary = root.join(format!(".install-{}", std::process::id()));
    if temporary.exists() {
        fs::remove_dir_all(&temporary).map_err(|e| e.to_string())?;
    }
    fs::create_dir_all(&temporary).map_err(|e| e.to_string())?;

    let extraction = (|| -> Result<AppManifest, String> {
        let mut total: u64 = 0;

        for index in 0..archive.len() {
            let mut entry = archive.by_index(index).map_err(|e| e.to_string())?;
            if entry.is_dir() {
                continue;
            }

            let enclosed = entry
                .enclosed_name()
                .ok_or("Archive contains an unsafe path")?
                .to_path_buf();

            if enclosed.components().any(|c| !matches!(c, Component::Normal(_))) {
                return Err("Archive contains an unsafe path".into());
            }

            let size = entry.size();
            if size > MAX_FILE_SIZE {
                return Err("An archive file exceeds the 50 MB limit".into());
            }
            total = total.checked_add(size).ok_or("Archive size overflow")?;
            if total > MAX_TOTAL_SIZE {
                return Err("Archive exceeds the 250 MB limit".into());
            }

            let destination = temporary.join(enclosed);
            if let Some(parent) = destination.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }

            let mut data = Vec::with_capacity(size as usize);
            entry.take(MAX_FILE_SIZE + 1).read_to_end(&mut data)
                .map_err(|e| e.to_string())?;
            if data.len() as u64 != size {
                return Err("Archive entry size mismatch".into());
            }

            let mut output = File::create(destination).map_err(|e| e.to_string())?;
            output.write_all(&data).map_err(|e| e.to_string())?;
        }

        let manifest = read_manifest(&temporary)?;
        if let Some(entry) = &manifest.entry {
            let entry_path = Path::new(entry);
            if entry_path.is_absolute()
                || entry_path.components().any(|c| !matches!(c, Component::Normal(_)))
                || !temporary.join(entry_path).is_file()
            {
                return Err("Manifest entry file is invalid or missing".into());
            }
        }
        Ok(manifest)
    })();

    let manifest = match extraction {
        Ok(value) => value,
        Err(error) => {
            let _ = fs::remove_dir_all(&temporary);
            return Err(error);
        }
    };

    let destination = root.join(&manifest.id);
    if destination.exists() {
        let _ = fs::remove_dir_all(&temporary);
        return Err("This app ID is already installed. Uninstall it before replacing it.".into());
    }

    fs::rename(&temporary, &destination).map_err(|e| {
        let _ = fs::remove_dir_all(&temporary);
        e.to_string()
    })?;

    Ok(InstalledApp {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        description: manifest.description,
    })
}

#[tauri::command]
fn uninstall_app(app: AppHandle, id: String) -> Result<(), String> {
    if !valid_id(&id) {
        return Err("Invalid app ID".into());
    }
    let folder = app_root(&app)?.join(id);
    if !folder.exists() {
        return Err("App is not installed".into());
    }
    fs::remove_dir_all(folder).map_err(|e| e.to_string())
}

#[tauri::command]
fn storage_get(app: AppHandle, app_id: String, key: String) -> Result<Option<String>, String> {
    if !valid_id(&app_id) || key.is_empty() || key.len() > 200 {
        return Err("Invalid storage key or app ID".into());
    }
    let path = app_root(&app)?.join(&app_id).join("data");
    let file = path.join(format!("{}.json", simple_key(&key)));
    if !file.exists() {
        return Ok(None);
    }
    fs::read_to_string(file).map(Some).map_err(|e| e.to_string())
}

#[tauri::command]
fn storage_set(app: AppHandle, app_id: String, key: String, value: String) -> Result<(), String> {
    if !valid_id(&app_id) || key.is_empty() || key.len() > 200 || value.len() > 1_000_000 {
        return Err("Invalid storage data".into());
    }
    let path = app_root(&app)?.join(&app_id).join("data");
    fs::create_dir_all(&path).map_err(|e| e.to_string())?;
    let file = path.join(format!("{}.json", simple_key(&key)));
    fs::write(file, value).map_err(|e| e.to_string())
}

fn simple_key(key: &str) -> String {
    key.bytes().map(|b| format!("{b:02x}")).collect()
}

#[tauri::command]
fn storage_remove(app: AppHandle, app_id: String, key: String) -> Result<(), String> {
    if !valid_id(&app_id) || key.is_empty() || key.len() > 200 {
        return Err("Invalid storage key".into());
    }
    let file = app_root(&app)?.join(app_id).join("data")
        .join(format!("{}.json", simple_key(&key)));
    if file.exists() {
        fs::remove_file(file).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            list_apps,
            install_ads,
            uninstall_app,
            storage_get,
            storage_set,
            storage_remove
        ])
        .run(tauri::generate_context!())
        .expect("NEXUS runtime failed");
}