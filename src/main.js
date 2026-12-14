import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import "./style.css";

const app = document.querySelector("#app");

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));

function showError(error) {
  const message = typeof error === "string" ? error : error?.message || String(error);
  const el = document.querySelector("#status");
  if (el) el.textContent = message;
  console.error(error);
}

app.innerHTML = `
  <aside class="sidebar">
    <div class="brand"><span class="brand-mark">N</span><span>NEXUS</span></div>
    <div class="side-label">WORKSPACE</div>
    <button class="nav active" id="nav-library">â–¦ &nbsp; App Library</button>
    <button class="nav" id="nav-developer">âŒ˜ &nbsp; Developer</button>
    <div class="side-bottom">NEXUS Runtime <span>v1.0.0</span></div>
  </aside>
  <main class="main">
    <header>
      <div><div class="eyebrow">YOUR WORKSPACE</div><h1>App Library</h1></div>
      <button class="primary" id="install">ï¼‹ Install .ads</button>
    </header>
    <section class="welcome">
      <div><div class="eyebrow">WELCOME TO NEXUS</div>
      <h2>Your apps.<br><span>Your environment.</span></h2>
      <p>Install and manage apps built for the NEXUS runtime.</p></div>
      <div class="orb">N</div>
    </section>
    <div class="section-head"><div><h3>Installed apps</h3><p id="count">Loading appsâ€¦</p></div>
      <button class="subtle" id="refresh">â†» Refresh</button></div>
    <section class="apps" id="apps"></section>
    <div id="status" role="status"></div>
    <footer> NEXUS Â· Desktop Runtime Â· Built for app creators </footer>
  </main>
`;

const appsElement = document.querySelector("#apps");

async function refreshApps() {
  appsElement.innerHTML = `<div class="empty">Loading your libraryâ€¦</div>`;
  try {
    const apps = await invoke("list_apps");
    document.querySelector("#count").textContent =
      `${apps.length} installed ${apps.length === 1 ? "app" : "apps"}`;

    if (!apps.length) {
      appsElement.innerHTML = `<div class="empty">
        <div class="empty-icon">â–¦</div><h3>Your library is empty</h3>
        <p>Install your first .ads package to get started.</p>
      </div>`;
      return;
    }

    appsElement.innerHTML = apps.map(item => `
      <article class="app-card">
        <div class="app-icon">N</div>
        <div class="app-info">
          <h3>${escapeHtml(item.name)}</h3>
          <p>${escapeHtml(item.description || "NEXUS application")}</p>
          <small>v${escapeHtml(item.version)} Â· ${escapeHtml(item.id)}</small>
        </div>
        <button class="danger" data-uninstall="${escapeHtml(item.id)}">Uninstall</button>
      </article>
    `).join("");

    appsElement.querySelectorAll("[data-uninstall]").forEach(button => {
      button.addEventListener("click", async () => {
        if (!confirm(`Uninstall ${button.dataset.uninstall}? Its installed app files and app data will be removed.`)) return;
        try {
          await invoke("uninstall_app", { id: button.dataset.uninstall });
          await refreshApps();
          document.querySelector("#status").textContent = "App uninstalled.";
        } catch (error) { showError(error); }
      });
    });
  } catch (error) {
    appsElement.innerHTML = `<div class="empty">Could not load apps.</div>`;
    showError(error);
  }
}

document.querySelector("#install").addEventListener("click", async () => {
  try {
    const selected = await open({
      multiple: false,
      filters: [{ name: "NEXUS App Package", extensions: ["ads"] }]
    });
    if (!selected) return;

    document.querySelector("#status").textContent = "Installing packageâ€¦";
    const installed = await invoke("install_ads", { sourcePath: selected });
    document.querySelector("#status").textContent = `${installed.name} installed successfully.`;
    await refreshApps();
  } catch (error) { showError(error); }
});

document.querySelector("#refresh").addEventListener("click", refreshApps);

document.querySelector("#nav-developer").addEventListener("click", () => {
  document.querySelector("#status").textContent =
    "Developer API documentation is in the docs folder of the NEXUS source.";
});

document.querySelector("#nav-library").addEventListener("click", refreshApps);

refreshApps();

/*
 * NEXUS JavaScript API foundation.
 * Import this module in future app-hosting code.
 * App identity must be supplied by the trusted runtime, never by an app
 * claiming another app's ID.
 */
export const Nexus = {
  runtime: {
    name: "NEXUS",
    version: "1.0.0"
  },
  apps: {
    list: () => invoke("list_apps"),
    install: sourcePath => invoke("install_ads", { sourcePath }),
    uninstall: id => invoke("uninstall_app", { id })
  },
  storage: {
    get: (appId, key) => invoke("storage_get", { appId, key }),
    set: (appId, key, value) => invoke("storage_set", { appId, key, value }),
    remove: (appId, key) => invoke("storage_remove", { appId, key })
  },
  dialog: { open },
  clipboard: {
    read: () => navigator.clipboard.readText(),
    write: text => navigator.clipboard.writeText(text)
  },
  notifications: {
    requestPermission: () => Notification.requestPermission(),
    send: async (title, body = "") => {
      if (Notification.permission !== "granted") {
        throw new Error("Notification permission has not been granted.");
      }
      return new Notification(title, { body });
    }
  },
  network: {
    fetch: (url, options) => fetch(url, options)
  },
  media: {
    requestCamera: constraints => navigator.mediaDevices.getUserMedia(
      constraints || { video: true, audio: false }
    ),
    requestMicrophone: () => navigator.mediaDevices.getUserMedia({
      audio: true, video: false
    })
  },
  screen: {
    capture: () => navigator.mediaDevices.getDisplayMedia({
      video: true, audio: false
    })
  },
  permissions: {
    notifications: () => Notification.permission,
    cameraAndMicrophone: () => navigator.permissions?.query({
      name: "camera"
    })
  }
};

window.Nexus = Nexus;