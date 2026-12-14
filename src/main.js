
import {
  invoke,
  convertFileSrc
} from "@tauri-apps/api/core";

import { open } from "@tauri-apps/plugin-dialog";
import "./style.css";

const root = document.querySelector("#app");

const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.6 2.7-.2-.1a1.7 1.7 0 0 0-1.8.1 1.7 1.7 0 0 0-.9 1.5v.3h-3.1v-.3a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8-.1l-.2.1-1.6-2.7.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-.9h-.3v-3.1h.3a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.2 1.6-2.7.2.1a1.7 1.7 0 0 0 1.8-.1 1.7 1.7 0 0 0 1-1.5v-.3h3.1v.3a1.7 1.7 0 0 0 .9 1.5 1.7 1.7 0 0 0 1.8.1l.2-.1 1.6 2.7-.1.2a1.7 1.7 0 0 0-.3 1.8 1.7 1.7 0 0 0 1.5 1h.3v3.1h-.3a1.7 1.7 0 0 0-1.5.9z"/>',
  package: '<path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 8 9 5 9-5v9l-9 5-9-5V8z"/><path d="M12 13v9"/>',
  code: '<path d="m8 17-5-5 5-5M16 7l5 5-5 5M14 4l-4 16"/>',
  refresh: '<path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M5.6 9a7 7 0 0 1 11.6-2L20 12M4 12l2.8 5a7 7 0 0 0 11.6-2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  monitor: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  palette: '<circle cx="12" cy="12" r="9"/><circle cx="8" cy="10" r="1"/><circle cx="12" cy="7" r="1"/><circle cx="16" cy="10" r="1"/><path d="M12 21c-1.5-2 0-4 2-4h2a2 2 0 0 0 0-4"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  play: '<path d="m8 5 12 7-12 7V5z"/>'
};

function icon(name, size = 20) {
  return `
    <svg width="${size}" height="${size}"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true">
      ${icons[name] || icons.info}
    </svg>
  `;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

const defaults = {
  accent: "#54dfff",
  animations: true
};

function loadSettings() {
  try {
    const saved = JSON.parse(
      localStorage.getItem("nexus-settings") || "{}"
    );

    return {
      ...defaults,
      ...saved
    };
  } catch {
    return { ...defaults };
  }
}

let settings = loadSettings();
let currentPage = "library";
let installedApps = [];
let searchTerm = "";
let loading = false;

function saveSettings() {
  localStorage.setItem(
    "nexus-settings",
    JSON.stringify(settings)
  );

  applySettings();
}

function applySettings() {
  document.documentElement.style.setProperty(
    "--accent",
    settings.accent
  );

  document.documentElement.classList.toggle(
    "no-animations",
    !settings.animations
  );
}

applySettings();

function notify(message, error = false) {
  const toast = document.querySelector("#toast");
  if (!toast) return;

  toast.textContent = message;
  toast.classList.toggle("error", error);
  toast.classList.add("visible");

  clearTimeout(notify.timer);

  notify.timer = setTimeout(() => {
    toast.classList.remove("visible");
  }, 3500);
}

function shell() {
  root.innerHTML = `
    <div class="shell">

      <aside class="sidebar">

        <div class="brand">
          <div class="brand-logo">N</div>
          <div class="brand-copy">
            <strong>NEXUS</strong>
            <span>BY AYUSH</span>
          </div>
        </div>

        <div class="nav-caption">WORKSPACE</div>

        <button class="nav-item active" data-page="library">
          ${icon("grid")}
          <span>App Library</span>
        </button>

        <button class="nav-item" data-page="developer">
          ${icon("code")}
          <span>Developer</span>
        </button>

        <div class="nav-caption settings-caption">
          PREFERENCES
        </div>

        <button class="nav-item" data-page="settings">
          ${icon("settings")}
          <span>Settings</span>
        </button>

        <div class="sidebar-bottom">
          <div class="runtime-indicator">
            <span></span> Runtime online
          </div>

          <div class="runtime-version">
            NEXUS Desktop · v1.0.0
          </div>
        </div>

      </aside>

      <main class="main-area">

        <header class="topbar">

          <div class="topbar-title">
            <span class="topbar-eyebrow">
              NEXUS DESKTOP
            </span>

            <span
              class="topbar-heading"
              id="page-heading">
              App Library
            </span>
          </div>

          <div class="topbar-actions">
            <div class="profile-chip">
              <div class="profile-avatar">A</div>
              <span>Ayush</span>
            </div>
          </div>

        </header>

        <section
          class="page-content"
          id="page-content">
        </section>

        <div
          class="toast"
          id="toast"
          role="status">
        </div>

      </main>
    </div>
  `;

  root.querySelectorAll("[data-page]").forEach(button => {
    button.addEventListener("click", () => {
      currentPage = button.dataset.page;
      renderPage();
    });
  });
}

function pageHeading() {
  const headings = {
    library: "App Library",
    developer: "Developer Center",
    settings: "Settings"
  };

  document.querySelector("#page-heading").textContent =
    headings[currentPage] || "App Library";
}

function renderPage() {
  pageHeading();

  document.querySelectorAll("[data-page]").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === currentPage
    );
  });

  const content = document.querySelector("#page-content");

  if (currentPage === "settings") {
    content.innerHTML = settingsPage();
    bindSettings();
  } else if (currentPage === "developer") {
    content.innerHTML = developerPage();
  } else {
    content.innerHTML = libraryPage();
    bindLibrary();
    refreshApps();
  }
}

function libraryPage() {
  return `
    <section class="hero-panel">

      <div class="hero-content">

        <div class="hero-tag">
          <span class="hero-dot"></span>
          YOUR PERSONAL APP SPACE
        </div>

        <h1>
          Everything you need.<br>
          <span>One beautiful space.</span>
        </h1>

        <p>
          Discover, install and launch applications
          built for NEXUS.
        </p>

        <button
          class="button-primary"
          id="hero-install">
          ${icon("plus", 18)}
          Install an app
        </button>

      </div>

      <div class="hero-art">
        <div class="hero-ring ring-one"></div>
        <div class="hero-ring ring-two"></div>
        <div class="hero-symbol">N</div>
        <div class="hero-glow"></div>
      </div>

      <div class="hero-decoration"></div>

    </section>

    <section class="stats-row">

      <div class="stat-card">
        <div class="stat-icon">${icon("package")}</div>
        <div>
          <span class="stat-label">INSTALLED APPS</span>
          <strong id="stat-apps">--</strong>
        </div>
      </div>

      <div class="stat-card">
        <div class="stat-icon">${icon("monitor")}</div>
        <div>
          <span class="stat-label">PLATFORM</span>
          <strong>Windows</strong>
        </div>
      </div>

      <div class="stat-card">
        <div class="stat-icon">${icon("check")}</div>
        <div>
          <span class="stat-label">RUNTIME</span>
          <strong>Ready</strong>
        </div>
      </div>

    </section>

    <section class="library-section">

      <div class="section-heading">

        <div>
          <span class="section-kicker">
            YOUR COLLECTION
          </span>

          <h2>Installed applications</h2>

          <p id="app-count">
            Loading your library...
          </p>
        </div>

        <div class="section-tools">

          <div class="search-box">
            ${icon("search", 17)}

            <input
              id="app-search"
              type="search"
              placeholder="Search apps..."
              value="${escapeHtml(searchTerm)}">
          </div>

          <button
            class="button-secondary"
            id="refresh-apps">
            ${icon("refresh", 17)}
            Refresh
          </button>

        </div>

      </div>

      <div id="app-list" class="app-grid">
        <div class="loading-card">
          Loading your applications...
        </div>
      </div>

    </section>

    <section class="bottom-note">

      <div class="note-icon">
        ${icon("info", 18)}
      </div>

      <div>
        <strong>NEXUS app runtime</strong>
        <p>
          Install, launch and manage your applications
          in fullscreen windows.
        </p>
      </div>

    </section>
  `;
}

function getAppLogo(item) {
  if (!item.iconPath) return null;

  try {
    return convertFileSrc(item.iconPath);
  } catch {
    return null;
  }
}

function appCard(item) {
  const name = escapeHtml(item.name);
  const id = escapeHtml(item.id);

  const description = escapeHtml(
    item.description || "NEXUS application"
  );

  const version = escapeHtml(item.version);

  const initial = escapeHtml(
    (item.name || "A").trim().charAt(0).toUpperCase()
  );

  const logo = getAppLogo(item);

  return `
    <article class="app-card">

      <div class="app-card-top">

        <div class="app-tile"
          style="
            overflow:hidden;
            position:relative;
          ">

          ${
            logo
              ? `
                <img
                  src="${escapeHtml(logo)}"
                  alt="${name} logo"
                  loading="lazy"
                  style="
                    width:100%;
                    height:100%;
                    object-fit:contain;
                  "
                  onerror="
                    this.style.display='none';
                    this.nextElementSibling.style.display='grid';
                  "
                >

                <span style="
                  display:none;
                  width:100%;
                  height:100%;
                  place-items:center;
                ">${initial}</span>
              `
              : initial
          }

        </div>

        <span class="installed-pill">
          <span></span>
          Installed
        </span>

      </div>

      <h3>${name}</h3>

      <p class="app-description">
        ${description}
      </p>

      <div class="app-card-footer">

        <span class="app-version">
          Version ${version}
        </span>

        <div style="
          display:flex;
          gap:8px;
          align-items:center;
          flex-wrap:wrap;
        ">

          <button
            class="button-secondary"
            data-launch="${id}">
            ${icon("play", 15)}
            Launch
          </button>

          <button
            class="button-remove"
            data-uninstall="${id}"
            title="Uninstall ${name}">
            ${icon("trash", 16)}
            Remove
          </button>

        </div>

      </div>

    </article>
  `;
}

async function refreshApps() {
  const list = document.querySelector("#app-list");

  if (!list || loading) return;

  list.innerHTML = `
    <div class="loading-card">
      Loading your applications...
    </div>
  `;

  try {
    loading = true;

    installedApps = await invoke("list_apps");

    renderAppList();

  } catch (error) {
    list.innerHTML = `
      <div class="empty-card">
        <h3>Unable to load apps</h3>
        <p>${escapeHtml(error)}</p>
      </div>
    `;

    notify("Could not load the app library.", true);

  } finally {
    loading = false;
  }
}

function renderAppList() {
  const list = document.querySelector("#app-list");

  if (!list) return;

  const count = installedApps.length;

  document.querySelector("#app-count").textContent =
    `${count} installed ${count === 1 ? "app" : "apps"}`;

  document.querySelector("#stat-apps").textContent =
    String(count);

  const filtered = installedApps.filter(item =>
    `${item.name} ${item.description || ""} ${item.id}`
      .toLowerCase()
      .includes(searchTerm.toLowerCase())
  );

  if (!filtered.length) {
    list.innerHTML = count
      ? `
        <div class="empty-card">
          <h3>No matching apps</h3>
          <p>Try a different search.</p>
        </div>
      `
      : `
        <div class="empty-card">

          <div class="empty-art">
            ${icon("package", 34)}
          </div>

          <h3>Your library is waiting</h3>

          <p>
            Install your first NEXUS app package
            to start building your collection.
          </p>

          <button
            class="button-primary"
            id="empty-install">
            ${icon("plus", 17)}
            Install your first app
          </button>

        </div>
      `;

    document.querySelector("#empty-install")
      ?.addEventListener("click", installApp);

    return;
  }

  list.innerHTML = filtered.map(appCard).join("");

  // Launch installed apps
  list.querySelectorAll("[data-launch]").forEach(button => {
    button.addEventListener("click", async () => {
      const id = button.dataset.launch;

      button.disabled = true;
      button.textContent = "Opening...";

      try {
        await invoke("launch_app", { id });

      } catch (error) {
        notify(
          `Could not launch app: ${error}`,
          true
        );

      } finally {
        button.disabled = false;
        button.innerHTML = `${icon("play", 15)} Launch`;
      }
    });
  });

  // Uninstall apps
  list.querySelectorAll("[data-uninstall]").forEach(button => {
    button.addEventListener("click", async () => {
      const id = button.dataset.uninstall;

      if (!confirm(
        `Remove ${id} from NEXUS? Its installed files and app data will be removed.`
      )) {
        return;
      }

      button.disabled = true;

      try {
        await invoke("uninstall_app", { id });

        notify("Application removed.");

        await refreshApps();

      } catch (error) {
        notify(
          `Could not remove app: ${error}`,
          true
        );

        button.disabled = false;
      }
    });
  });
}

function bindLibrary() {
  document.querySelector("#hero-install")
    ?.addEventListener("click", installApp);

  document.querySelector("#refresh-apps")
    ?.addEventListener("click", refreshApps);

  document.querySelector("#app-search")
    ?.addEventListener("input", event => {
      searchTerm = event.target.value;

      renderAppList();

      const search = document.querySelector("#app-search");

      search?.focus();

      if (search) {
        search.setSelectionRange(
          search.value.length,
          search.value.length
        );
      }
    });
}

async function installApp() {
  try {
    const selected = await open({
      multiple: false,
      filters: [
        {
          name: "NEXUS App Package",
          extensions: ["ads"]
        }
      ]
    });

    if (!selected) return;

    notify("Installing your app...");

    const result = await invoke("install_ads", {
      sourcePath: selected
    });

    notify(`${result.name} installed successfully.`);

    await refreshApps();

  } catch (error) {
    notify(
      `Installation failed: ${error}`,
      true
    );
  }
}

function settingsPage() {
  const colours = [
    { name: "Electric Cyan", value: "#54dfff" },
    { name: "Neon Violet", value: "#9274ff" },
    { name: "Console Blue", value: "#4e91ff" },
    { name: "Soft Pink", value: "#ff6bb5" },
    { name: "Mint Green", value: "#5ce0bd" }
  ];

  return `
    <div class="page-intro">

      <span class="section-kicker">
        MAKE IT YOURS
      </span>

      <h1>Personalise NEXUS</h1>

      <p>
        Choose the atmosphere and appearance
        of your workspace.
      </p>

    </div>

    <section class="settings-card">

      <div class="settings-card-heading">

        <div class="settings-icon">
          ${icon("palette", 21)}
        </div>

        <div>
          <h2>Accent colour</h2>
          <p>
            Choose the highlight colour used
            throughout NEXUS.
          </p>
        </div>

      </div>

      <div class="colour-options">

        ${colours.map(c => `
          <button
            class="colour-choice ${
              settings.accent === c.value ? "selected" : ""
            }"
            data-colour="${c.value}"
            title="${c.name}"
            aria-label="${c.name}"
            style="--swatch:${c.value}">

            ${
              settings.accent === c.value
                ? icon("check", 18)
                : ""
            }

            <span>${c.name}</span>

          </button>
        `).join("")}

      </div>

      <div class="custom-colour">
        <label for="custom-accent">
          Custom accent colour
        </label>

        <input
          id="custom-accent"
          type="color"
          value="${settings.accent}">
      </div>

    </section>

    <section class="settings-card">

      <div class="settings-card-heading">

        <div class="settings-icon">
          ${icon("monitor", 21)}
        </div>

        <div>
          <h2>Motion and effects</h2>
          <p>
            Control interface transitions
            and decorative movement.
          </p>
        </div>

      </div>

      <label class="setting-switch">

        <span>
          <strong>Interface animations</strong>
          <small>
            Enable gentle transitions and glow effects.
          </small>
        </span>

        <input
          id="animation-toggle"
          type="checkbox"
          ${settings.animations ? "checked" : ""}>

        <span class="switch-ui"></span>

      </label>

    </section>

    <section class="settings-card about-card">

      <div class="settings-card-heading">

        <div class="settings-icon">
          ${icon("info", 21)}
        </div>

        <div>
          <h2>About NEXUS</h2>
          <p>
            Your desktop application environment.
          </p>
        </div>

      </div>

      <div class="about-details">
        <span>Product</span>
        <strong>NEXUS by Ayush</strong>

        <span>Version</span>
        <strong>1.0.0</strong>

        <span>Framework</span>
        <strong>Tauri 2</strong>

        <span>Platform</span>
        <strong>Windows desktop</strong>
      </div>

    </section>
  `;
}

function bindSettings() {
  document.querySelectorAll("[data-colour]")
    .forEach(button => {
      button.addEventListener("click", () => {
        settings.accent = button.dataset.colour;

        saveSettings();
        renderPage();
      });
    });

  document.querySelector("#custom-accent")
    ?.addEventListener("input", event => {
      settings.accent = event.target.value;

      saveSettings();

      document.querySelectorAll("[data-colour]")
        .forEach(button => {
          button.classList.toggle(
            "selected",
            button.dataset.colour === settings.accent
          );
        });
    });

  document.querySelector("#animation-toggle")
    ?.addEventListener("change", event => {
      settings.animations = event.target.checked;
      saveSettings();
    });
}

function developerPage() {
  return `
    <div class="page-intro">

      <span class="section-kicker">
        BUILD WITH NEXUS
      </span>

      <h1>Developer Center</h1>

      <p>
        Information about the NEXUS runtime
        and application package format.
      </p>

    </div>

    <section class="settings-card">

      <div class="settings-card-heading">

        <div class="settings-icon">
          ${icon("package", 21)}
        </div>

        <div>
          <h2>ADS application packages</h2>
          <p>
            Current package structure supported
            by the installer.
          </p>
        </div>

      </div>

      <pre class="code-preview">Photomine.ads
  manifest.json
  index.html
  logo.png
  assets/
  styles.css
  scripts.js</pre>

      <p class="developer-note">
        ADS packages are ZIP archives renamed
        with the .ads extension.
        The manifest must be at the archive root.
      </p>

    </section>

    <section class="settings-card">

      <div class="settings-card-heading">

        <div class="settings-icon">
          ${icon("code", 21)}
        </div>

        <div>
          <h2>Runtime capabilities</h2>
          <p>
            Implemented functionality.
          </p>
        </div>

      </div>

      <div class="capability-list">

        <div>
          <span class="capability-dot ready"></span>
          <span>Install ADS packages</span>
          <strong>Available</strong>
        </div>

        <div>
          <span class="capability-dot ready"></span>
          <span>List installed apps</span>
          <strong>Available</strong>
        </div>

        <div>
          <span class="capability-dot ready"></span>
          <span>Uninstall apps</span>
          <strong>Available</strong>
        </div>

        <div>
          <span class="capability-dot ready"></span>
          <span>Fullscreen app windows</span>
          <strong>Implemented in source</strong>
        </div>

        <div>
          <span class="capability-dot ready"></span>
          <span>Escape exit confirmation</span>
          <strong>Implemented in source</strong>
        </div>

        <div>
          <span class="capability-dot ready"></span>
          <span>Custom app logos</span>
          <strong>Implemented in source</strong>
        </div>

      </div>

    </section>
  `;
}

shell();
renderPage();
