"use strict";
var vscode = require("vscode");
var fs = require("fs");
var path = require("path");
var ftpconfig = require("./ftp-config");

var panel = null;

module.exports = function openConfigPanel() {
  if (!ftpconfig.rootPath().fsPath) {
    vscode.window.showErrorMessage("FTP Express: Cannot open settings without an opened folder.");
    return;
  }

  // Only one panel at a time
  if (panel) {
    panel.reveal(vscode.ViewColumn.One);
    return;
  }

  panel = vscode.window.createWebviewPanel(
    "ftpSyncConfig",
    "FTP Express — Settings",
    vscode.ViewColumn.One,
    { enableScripts: true, retainContextWhenHidden: true }
  );

  // Load current config (or defaults)
  var config = ftpconfig.defaultConfig;
  if (fs.existsSync(ftpconfig.getConfigPath())) {
    try {
      config = Object.assign({}, ftpconfig.defaultConfig, JSON.parse(fs.readFileSync(ftpconfig.getConfigPath(), "utf8")));
    } catch (e) {
      vscode.window.showWarningMessage("FTP Express: Config file has invalid JSON — showing defaults.");
    }
  }

  panel.webview.html = getWebviewContent(config);

  // Handle messages from the webview
  panel.webview.onDidReceiveMessage(function (message) {
    if (message.command === "save") {
      try {
        var configDir = ftpconfig.getConfigDir();
        if (!fs.existsSync(configDir)) fs.mkdirSync(configDir);
        fs.writeFileSync(ftpconfig.getConfigPath(), JSON.stringify(message.config, null, 4), "utf8");
        vscode.window.setStatusBarMessage("$(check) FTP Express: Settings saved!", 4000);
        panel.webview.postMessage({ command: "saved" });

        // Auto-protect gitignore
        var gitignorePath = path.join(ftpconfig.rootPath().fsPath, ".gitignore");
        var entry = ".vscode/ftp-sync.json";
        if (fs.existsSync(gitignorePath)) {
          var content = fs.readFileSync(gitignorePath, "utf8");
          if (content.indexOf(entry) === -1) {
            fs.appendFileSync(gitignorePath, "\n# ftp-sync credentials\n" + entry + "\n");
          }
        } else {
          fs.writeFileSync(gitignorePath, "# ftp-sync credentials\n" + entry + "\n");
        }
      } catch (err) {
        vscode.window.showErrorMessage("FTP Express: Failed to save settings: " + err.message);
        panel.webview.postMessage({ command: "error", message: err.message });
      }
    } else if (message.command === "openJson") {
      // Open ftp-sync.json in the text editor beside the settings panel
      var configPath = ftpconfig.getConfigPath();
      if (!fs.existsSync(configPath)) {
        vscode.window.showWarningMessage("FTP Express: No config file yet — save settings first to create it.");
        return;
      }
      vscode.workspace.openTextDocument(configPath).then(function (doc) {
        vscode.window.showTextDocument(doc, vscode.ViewColumn.Beside);
      });
    }
  });

  panel.onDidDispose(function () { panel = null; });
};

// ─── HTML / CSS / JS for the settings panel ────────────────────────────────
function getWebviewContent(config) {
  var c = config;
  function v(val) { return val === null || val === undefined ? "" : String(val); }
  function checked(val) { return val ? "checked" : ""; }
  function sel(opt, cur) { return opt === cur ? "selected" : ""; }

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>FTP Express Settings</title>
<style>
  :root {
    --bg: #0f1117;
    --surface: rgba(255,255,255,0.05);
    --surface-hover: rgba(255,255,255,0.09);
    --border: rgba(255,255,255,0.10);
    --accent: #5b8af5;
    --accent-glow: rgba(91,138,245,0.35);
    --success: #4ade80;
    --danger: #f87171;
    --warning: #fbbf24;
    --text: #e2e8f0;
    --muted: #94a3b8;
    --radius: 10px;
    --input-bg: rgba(255,255,255,0.06);
  }

  * { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    background: var(--bg);
    color: var(--text);
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    font-size: 13px;
    min-height: 100vh;
    padding: 24px;
    background-image:
      radial-gradient(ellipse at 20% 20%, rgba(91,138,245,0.12) 0%, transparent 60%),
      radial-gradient(ellipse at 80% 80%, rgba(139,92,246,0.10) 0%, transparent 60%);
  }

  .header {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 28px;
    padding-bottom: 20px;
    border-bottom: 1px solid var(--border);
  }

  .header-icon {
    width: 40px; height: 40px;
    background: linear-gradient(135deg, var(--accent), #8b5cf6);
    border-radius: 10px;
    display: flex; align-items: center; justify-content: center;
    font-size: 20px;
    box-shadow: 0 0 20px var(--accent-glow);
  }

  .header-text h1 { font-size: 18px; font-weight: 600; color: var(--text); }
  .header-text p  { font-size: 11px; color: var(--muted); margin-top: 2px; }

  .badge {
    margin-left: auto;
    font-size: 10px;
    padding: 3px 10px;
    border-radius: 20px;
    background: rgba(91,138,245,0.15);
    border: 1px solid rgba(91,138,245,0.3);
    color: var(--accent);
    font-weight: 600;
    letter-spacing: 0.5px;
  }

  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 20px;
    margin-bottom: 16px;
    backdrop-filter: blur(10px);
    transition: border-color 0.2s;
  }

  .card:hover { border-color: rgba(255,255,255,0.18); }

  .section-title {
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 1px;
    text-transform: uppercase;
    color: var(--accent);
    margin-bottom: 16px;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .section-title::after {
    content: '';
    flex: 1;
    height: 1px;
    background: linear-gradient(to right, var(--accent-glow), transparent);
  }

  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  .grid.three { grid-template-columns: 2fr 1fr 1fr; }
  .full { grid-column: 1 / -1; }

  .field { display: flex; flex-direction: column; gap: 5px; }

  label {
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    letter-spacing: 0.3px;
  }

  input[type="text"],
  input[type="password"],
  input[type="number"],
  select {
    background: var(--input-bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    color: var(--text);
    padding: 7px 10px;
    font-size: 13px;
    font-family: inherit;
    transition: border-color 0.15s, box-shadow 0.15s;
    width: 100%;
    outline: none;
  }

  input:focus, select:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px var(--accent-glow);
  }

  select option { background: #1e2130; color: var(--text); }

  .toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px;
    background: var(--input-bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    transition: background 0.15s;
  }
  .toggle-row:hover { background: var(--surface-hover); }

  .toggle-label { display: flex; flex-direction: column; gap: 2px; }
  .toggle-label span { font-size: 13px; font-weight: 500; color: var(--text); }
  .toggle-label small { font-size: 11px; color: var(--muted); }

  /* Toggle switch */
  .switch { position: relative; width: 38px; height: 20px; flex-shrink: 0; }
  .switch input { opacity: 0; width: 0; height: 0; }
  .slider {
    position: absolute; inset: 0;
    background: rgba(255,255,255,0.1);
    border-radius: 20px;
    cursor: pointer;
    transition: 0.2s;
    border: 1px solid var(--border);
  }
  .slider::before {
    content: '';
    position: absolute;
    width: 14px; height: 14px;
    left: 2px; top: 2px;
    background: var(--muted);
    border-radius: 50%;
    transition: 0.2s;
  }
  input:checked + .slider { background: var(--accent); border-color: var(--accent); box-shadow: 0 0 10px var(--accent-glow); }
  input:checked + .slider::before { transform: translateX(18px); background: white; }

  .hint { font-size: 11px; color: var(--muted); margin-top: 3px; }

  /* Protocol-dependent fields */
  .sftp-only, .key-only { transition: opacity 0.2s; }

  /* Ignore list */
  textarea {
    background: var(--input-bg);
    border: 1px solid var(--border);
    border-radius: 6px;
    color: var(--text);
    padding: 8px 10px;
    font-family: 'Cascadia Code', 'Courier New', monospace;
    font-size: 12px;
    resize: vertical;
    min-height: 70px;
    width: 100%;
    outline: none;
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  textarea:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-glow); }

  /* Action bar */
  .actions {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
    margin-top: 6px;
    padding-top: 20px;
    border-top: 1px solid var(--border);
  }

  button {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 18px;
    border: none;
    border-radius: 6px;
    font-size: 13px;
    font-family: inherit;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.15s;
  }

  .btn-primary {
    background: linear-gradient(135deg, var(--accent), #7c3aed);
    color: white;
    box-shadow: 0 2px 12px var(--accent-glow);
  }
  .btn-primary:hover { filter: brightness(1.15); transform: translateY(-1px); box-shadow: 0 4px 20px var(--accent-glow); }
  .btn-primary:active { transform: translateY(0); }

  .btn-secondary {
    background: var(--surface-hover);
    color: var(--text);
    border: 1px solid var(--border);
  }
  .btn-secondary:hover { background: rgba(255,255,255,0.12); border-color: rgba(255,255,255,0.2); }

  .btn-danger {
    background: rgba(248,113,113,0.1);
    color: var(--danger);
    border: 1px solid rgba(248,113,113,0.25);
  }
  .btn-danger:hover { background: rgba(248,113,113,0.2); }

  /* Toast notification */
  #toast {
    position: fixed;
    bottom: 24px;
    right: 24px;
    padding: 10px 18px;
    border-radius: 8px;
    font-weight: 600;
    font-size: 13px;
    display: flex;
    align-items: center;
    gap: 8px;
    transform: translateY(80px);
    opacity: 0;
    transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
    z-index: 999;
    pointer-events: none;
  }
  #toast.show { transform: translateY(0); opacity: 1; }
  #toast.success { background: rgba(74,222,128,0.15); border: 1px solid rgba(74,222,128,0.35); color: var(--success); }
  #toast.error   { background: rgba(248,113,113,0.15); border: 1px solid rgba(248,113,113,0.35); color: var(--danger); }

  .protocol-hint {
    padding: 8px 12px;
    border-radius: 6px;
    font-size: 11px;
    margin-top: 8px;
    display: none;
  }
  .protocol-hint.sftp { background: rgba(91,138,245,0.1); border: 1px solid rgba(91,138,245,0.3); color: #93c5fd; display: block; }
  .protocol-hint.scp  { background: rgba(139,92,246,0.1);  border: 1px solid rgba(139,92,246,0.3); color: #c4b5fd; display: block; }

  .key-section { display: none; }
  .key-section.visible { display: block; }
</style>
</head>
<body>

<div class="header">
  <div class="header-icon">⚡</div>
  <div class="header-text">
    <h1>FTP Express Settings</h1>
    <p>Configure your remote server connection — Blackmoon</p>
  </div>
  <div class="badge">v0.4.0</div>
</div>

<!-- Section 1: Server -->
<div class="card">
  <div class="section-title">🌐 Server Connection</div>
  <div class="grid three">
    <div class="field">
      <label>PROTOCOL</label>
      <select id="protocol" onchange="onProtocolChange()">
        <option value="ftp"  ${sel("ftp", v(c.protocol))}>FTP</option>
        <option value="sftp" ${sel("sftp", v(c.protocol))}>SFTP (SSH)</option>
        <option value="scp"  ${sel("scp", v(c.protocol))}>SCP</option>
      </select>
    </div>
    <div class="field full" style="grid-column: span 1;">
      <label>HOST / IP</label>
      <input type="text" id="host" value="${v(c.host)}" placeholder="ftp.example.com" autocomplete="off">
    </div>
    <div class="field">
      <label>PORT</label>
      <input type="number" id="port" value="${v(c.port)}" placeholder="21" min="1" max="65535">
    </div>
  </div>

  <div id="protocol-hint-sftp" class="protocol-hint">
    ℹ️ SFTP uses SSH on port 22. Supports password or private key authentication.
  </div>
  <div id="protocol-hint-scp" class="protocol-hint">
    ℹ️ SCP uses SSH on port 22. Transfers files via the SCP protocol over SSH.
  </div>
</div>

<!-- Section 2: Credentials -->
<div class="card">
  <div class="section-title">🔑 Authentication</div>
  <div class="grid">
    <div class="field">
      <label>USERNAME</label>
      <input type="text" id="username" value="${v(c.username)}" placeholder="ftp_user" autocomplete="off">
    </div>
    <div class="field">
      <label>PASSWORD</label>
      <input type="password" id="password" value="${v(c.password)}" placeholder="••••••••" autocomplete="new-password">
    </div>
  </div>

  <div id="key-section" class="key-section" style="margin-top:14px;">
    <div class="section-title" style="font-size:10px; margin-bottom:12px;">🗝️ Private Key (SFTP/SCP)</div>
    <div class="grid">
      <div class="field">
        <label>PRIVATE KEY PATH</label>
        <input type="text" id="privateKeyPath" value="${v(c.privateKeyPath)}" placeholder="/home/user/.ssh/id_rsa">
        <div class="hint">Leave empty if using password only</div>
      </div>
      <div class="field">
        <label>PASSPHRASE</label>
        <input type="password" id="passphrase" value="${v(c.passphrase)}" placeholder="Key passphrase (if any)">
      </div>
    </div>
    <div class="field" style="margin-top:12px;">
      <label>SSH AGENT SOCKET</label>
      <input type="text" id="agent" value="${v(c.agent)}" placeholder="e.g. /tmp/ssh-agent.sock or pageant">
      <div class="hint">Optional — leave empty if not using an SSH agent</div>
    </div>
  </div>
</div>

<!-- Section 3: Paths -->
<div class="card">
  <div class="section-title">📁 Paths</div>
  <div class="grid">
    <div class="field">
      <label>REMOTE PATH</label>
      <input type="text" id="remotePath" value="${v(c.remotePath)}" placeholder="/public_html">
      <div class="hint">Remote root directory to sync into</div>
    </div>
    <div class="field">
      <label>LOCAL PATH <span style="color:var(--muted);font-weight:400">(optional override)</span></label>
      <input type="text" id="localPath" value="${v(c.localPath)}" placeholder="Leave empty to use workspace root">
    </div>
  </div>
</div>

<!-- Section 4: Behaviour -->
<div class="card">
  <div class="section-title">⚙️ Behaviour</div>
  <div style="display:flex; flex-direction:column; gap:10px;">
    <div class="toggle-row">
      <div class="toggle-label">
        <span>Upload on Save</span>
        <small>Automatically upload files when you press Ctrl+S</small>
      </div>
      <label class="switch">
        <input type="checkbox" id="uploadOnSave" ${checked(c.uploadOnSave)}>
        <span class="slider"></span>
      </label>
    </div>
    <div class="toggle-row">
      <div class="toggle-label">
        <span>Passive Mode <span style="font-size:10px;color:var(--muted)">(FTP only)</span></span>
        <small>Use PASV mode — recommended behind firewalls/NAT</small>
      </div>
      <label class="switch">
        <input type="checkbox" id="passive" ${checked(c.passive)}>
        <span class="slider"></span>
      </label>
    </div>
    <div class="toggle-row">
      <div class="toggle-label">
        <span>Secure (TLS/FTPS) <span style="font-size:10px;color:var(--muted)">(FTP only)</span></span>
        <small>Encrypt the FTP connection with TLS</small>
      </div>
      <label class="switch">
        <input type="checkbox" id="secure" ${checked(c.secure)}>
        <span class="slider"></span>
      </label>
    </div>
    <div class="toggle-row">
      <div class="toggle-label">
        <span>Debug Mode</span>
        <small>Show verbose logs in the ftp-sync Output panel</small>
      </div>
      <label class="switch">
        <input type="checkbox" id="debug" ${checked(c.debug)}>
        <span class="slider"></span>
      </label>
    </div>
  </div>
</div>

<!-- Section 5: Ignore / Allow -->
<div class="card">
  <div class="section-title">🚫 Ignore & Allow Patterns</div>
  <div class="grid">
    <div class="field">
      <label>IGNORE PATTERNS <span style="color:var(--muted);font-weight:400">(one regex per line)</span></label>
      <textarea id="ignore" rows="4" placeholder="\\.git&#10;\\.DS_Store&#10;\\.vscode">${(c.ignore || []).join("\n")}</textarea>
      <div class="hint">Files/folders matching these regex patterns will be skipped</div>
    </div>
    <div class="field">
      <label>ALLOW PATTERNS <span style="color:var(--muted);font-weight:400">(one regex per line)</span></label>
      <textarea id="allow" rows="4" placeholder="Leave empty to allow all">${(c.allow || []).join("\n")}</textarea>
      <div class="hint">If set, only matching paths are synced (whitelist)</div>
    </div>
  </div>
</div>

<!-- Actions -->
<div class="actions">
  <button class="btn-danger" onclick="resetDefaults()">↺ Reset Defaults</button>
  <button class="btn-secondary" onclick="openJson()">{ } Edit JSON</button>
  <button class="btn-primary" id="saveBtn" onclick="saveConfig()">✦ Save Settings</button>
</div>

<!-- Toast -->
<div id="toast"></div>

<script>
  const vscode = acquireVsCodeApi();

  function onProtocolChange() {
    var p = document.getElementById("protocol").value;
    var portEl = document.getElementById("port");

    document.getElementById("protocol-hint-sftp").style.display = p === "sftp" ? "block" : "none";
    document.getElementById("protocol-hint-scp").style.display  = p === "scp"  ? "block" : "none";

    var keySection = document.getElementById("key-section");
    keySection.style.display = (p === "sftp" || p === "scp") ? "block" : "none";

    if (p === "sftp" || p === "scp") { if (portEl.value === "21") portEl.value = "22"; }
    else { if (portEl.value === "22") portEl.value = "21"; }
  }

  function get(id) { return document.getElementById(id); }

  function saveConfig() {
    var btn = document.getElementById("saveBtn");
    btn.textContent = "⟳ Saving...";
    btn.disabled = true;

    var config = {
      remotePath:    get("remotePath").value.trim() || "./",
      localPath:     get("localPath").value.trim() || undefined,
      host:          get("host").value.trim(),
      username:      get("username").value.trim(),
      password:      get("password").value,
      port:          parseInt(get("port").value) || 21,
      secure:        get("secure").checked,
      protocol:      get("protocol").value,
      uploadOnSave:  get("uploadOnSave").checked,
      passive:       get("passive").checked,
      debug:         get("debug").checked,
      privateKeyPath: get("privateKeyPath").value.trim() || null,
      passphrase:    get("passphrase").value || null,
      agent:         get("agent").value.trim() || null,
      ignore:        get("ignore").value.split("\\n").map(s => s.trim()).filter(Boolean),
      allow:         get("allow").value.split("\\n").map(s => s.trim()).filter(Boolean),
      generatedFiles: { extensionsToInclude: [], path: "" }
    };

    // Remove undefined keys
    Object.keys(config).forEach(k => config[k] === undefined && delete config[k]);

    vscode.postMessage({ command: "save", config: config });
  }

  function resetDefaults() {
    if (!confirm("Reset all settings to defaults?")) return;
    get("host").value = "host";
    get("username").value = "username";
    get("password").value = "";
    get("port").value = "21";
    get("remotePath").value = "./";
    get("localPath").value = "";
    get("protocol").value = "ftp";
    get("uploadOnSave").checked = false;
    get("passive").checked = false;
    get("secure").checked = false;
    get("debug").checked = false;
    get("privateKeyPath").value = "";
    get("passphrase").value = "";
    get("agent").value = "";
    get("ignore").value = "\\\\.vscode\\n\\\\.git\\n\\\\.DS_Store";
    get("allow").value = "";
    onProtocolChange();
    showToast("⟲  Defaults restored — click Save to apply", "success");
  }

  function openJson() {
    vscode.postMessage({ command: "openJson" });
  }

  function showToast(msg, type) {
    var t = document.getElementById("toast");
    t.textContent = msg;
    t.className = "show " + (type || "success");
    setTimeout(function() { t.className = ""; }, 3200);
  }

  // Messages from extension
  window.addEventListener("message", function(event) {
    var msg = event.data;
    if (msg.command === "saved") {
      var btn = document.getElementById("saveBtn");
      btn.textContent = "✦ Save Settings";
      btn.disabled = false;
      showToast("✓ Settings saved successfully!", "success");
    } else if (msg.command === "error") {
      var btn = document.getElementById("saveBtn");
      btn.textContent = "✦ Save Settings";
      btn.disabled = false;
      showToast("✗ Error: " + msg.message, "error");
    }
  });

  // Init on load
  onProtocolChange();
</script>
</body>
</html>`;
}
