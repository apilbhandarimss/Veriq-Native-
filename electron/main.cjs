const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT_DIR = app.isPackaged
  ? path.join(process.resourcesPath, "veriq-runtime")
  : path.resolve(__dirname, "..");
const ICON_PATH = path.join(__dirname, "build", "icon.png");
let mainWindow = null;
let serverProc = null;
let cachedServerUrl = null;

function getEnvFilePath() {
  return app.isPackaged
    ? path.join(app.getPath("userData"), ".env")
    : path.join(ROOT_DIR, ".env");
}

function runUiAction(expr) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.executeJavaScript(expr).catch(() => {});
}

function startVeriqServer() {
  if (cachedServerUrl && serverProc && !serverProc.killed) {
    return Promise.resolve(cachedServerUrl);
  }
  return new Promise((resolve, reject) => {
    const distEntry = path.join(ROOT_DIR, "dist", "server.js");
    const tsEntry = path.join(ROOT_DIR, "src", "server.ts");
    const useCompiled = fs.existsSync(distEntry);

    const cmd = useCompiled ? process.execPath : process.platform === "win32" ? "npx.cmd" : "npx";
    const args = useCompiled ? [distEntry] : ["tsx", tsEntry];
    const cacheDir = app.isPackaged
      ? path.join(app.getPath("userData"), ".veriq_cache")
      : path.join(ROOT_DIR, ".veriq_cache");

    let demoWorkspaceDir = path.join(ROOT_DIR, "demo_repo");
    if (app.isPackaged) {
      const writableDemo = path.join(app.getPath("userData"), "demo_repo");
      const bundledDemo = path.join(ROOT_DIR, "demo_repo");
      try {
        if (!fs.existsSync(writableDemo) && fs.existsSync(bundledDemo)) {
          fs.cpSync(bundledDemo, writableDemo, { recursive: true });
        }
        if (fs.existsSync(writableDemo)) {
          demoWorkspaceDir = writableDemo;
        }
      } catch {
        // Fallback to bundled demo_repo if copy fails
      }
    }

    let runtimePath = process.env.PATH || "";
    if (process.platform === "darwin") {
      const macExtras = ["/opt/homebrew/bin", "/opt/homebrew/sbin", "/usr/local/bin", "/usr/bin", "/bin"];
      const parts = runtimePath.split(":").filter(Boolean);
      for (const extra of macExtras) {
        if (!parts.includes(extra)) parts.unshift(extra);
      }
      runtimePath = parts.join(":");
    }

    const envFilePath = getEnvFilePath();
    const userEnvVars = {};
    try {
      if (fs.existsSync(envFilePath)) {
        const lines = fs.readFileSync(envFilePath, "utf-8").split(/\r?\n/);
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || line.startsWith("#")) continue;
          const eq = line.indexOf("=");
          if (eq <= 0) continue;
          const k = line.slice(0, eq).trim();
          let v = line.slice(eq + 1).trim();
          if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
            v = v.slice(1, -1);
          }
          if (k && !(k in process.env)) {
            userEnvVars[k] = v;
          }
        }
      }
    } catch {
      // Ignore malformed user .env
    }

    const env = {
      ...userEnvVars,
      ...process.env,
      PATH: runtimePath,
      HOST: "127.0.0.1",
      PORT: process.env.VERIQ_DESKTOP_PORT || "0",
      VERIQ_CACHE_DIR: cacheDir,
      VERIQ_ENV_FILE_PATH: envFilePath,
      ...(fs.existsSync(demoWorkspaceDir) ? { VERIQ_DEFAULT_WORKSPACE: demoWorkspaceDir } : {}),
      ...(useCompiled ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
    };

    serverProc = spawn(cmd, args, {
      cwd: ROOT_DIR,
      env,
      shell: process.platform === "win32" && !useCompiled,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let settled = false;
    let stderrBuf = "";
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error("Timed out waiting for Veriq local server to start.\n" + stderrBuf));
      }
    }, 20000);

    serverProc.stdout.on("data", (chunk) => {
      const text = chunk.toString("utf8");
      const match = text.match(/Serving workspace editor at (http:\/\/[^\s]+)/);
      if (match && !settled) {
        settled = true;
        clearTimeout(timeout);
        cachedServerUrl = match[1];
        resolve(match[1]);
      }
    });

    serverProc.stderr.on("data", (chunk) => {
      stderrBuf += chunk.toString("utf8");
    });

    serverProc.on("exit", (code) => {
      cachedServerUrl = null;
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        reject(new Error(`Veriq server exited early (code ${code}).\n${stderrBuf}`));
      }
    });
  });
}

function buildAppMenu() {
  const isMac = process.platform === "darwin";
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: "about" },
              { type: "separator" },
              { label: "Settings...", accelerator: "Cmd+,", click: () => runUiAction("openSettingsModal('general')") },
              { type: "separator" },
              { role: "services" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ],
          },
        ]
      : []),
    {
      label: "File",
      submenu: [
        { label: "New File...", accelerator: "CmdOrCtrl+N", click: () => runUiAction("promptInlineCreate('file')") },
        {
          label: "Open Folder...",
          accelerator: "CmdOrCtrl+O",
          click: async () => {
            if (!mainWindow) return;
            const res = await dialog.showOpenDialog(mainWindow, {
              properties: ["openDirectory"],
            });
            if (!res.canceled && res.filePaths[0]) {
              const target = JSON.stringify(res.filePaths[0]);
              runUiAction(`if (typeof openWorkspacePathDirect === 'function') openWorkspacePathDirect(${target});`);
            }
          },
        },
        { label: "Save", accelerator: "CmdOrCtrl+S", click: () => runUiAction("saveActiveFile()") },
        { label: "Close Tab", accelerator: "CmdOrCtrl+W", click: () => runUiAction("if (state.activeFile) closeTab(state.activeFile);") },
        { type: "separator" },
        isMac ? { role: "close" } : { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
        { type: "separator" },
        { label: "Find in File", accelerator: "CmdOrCtrl+F", click: () => runUiAction("runEditorCommand('actions.find')") },
        { label: "Replace in File", accelerator: "CmdOrCtrl+H", click: () => runUiAction("runEditorCommand('editor.action.startFindReplaceAction')") },
        { label: "Format Document", click: () => runUiAction("formatActiveFile()") },
      ],
    },
    {
      label: "Selection",
      submenu: [
        { role: "selectAll" },
        { label: "Duplicate Line Down", click: () => runUiAction("runEditorCommand('editor.action.copyLinesDownAction')") },
        { label: "Move Line Up", click: () => runUiAction("runEditorCommand('editor.action.moveLinesUpAction')") },
        { label: "Move Line Down", click: () => runUiAction("runEditorCommand('editor.action.moveLinesDownAction')") },
        { label: "Toggle Line Comment", accelerator: "CmdOrCtrl+/", click: () => runUiAction("runEditorCommand('editor.action.commentLine')") },
      ],
    },
    {
      label: "View",
      submenu: [
        { label: "Command Palette...", accelerator: "CmdOrCtrl+Shift+P", click: () => runUiAction("openPalette(true)") },
        { type: "separator" },
        { label: "Explorer", click: () => runUiAction("setSidebarView('explorer')") },
        { label: "Search", click: () => runUiAction("setSidebarView('search')") },
        { label: "Source Control (Git)", click: () => runUiAction("setSidebarView('git')") },
        { label: "Problems / Review", accelerator: "CmdOrCtrl+Shift+M", click: () => runUiAction("toggleProblemsPanel()") },
        { label: "Terminal", accelerator: "CmdOrCtrl+`", click: () => runUiAction("openTerminalTab()") },
        { label: "Toggle Primary Sidebar", accelerator: "CmdOrCtrl+B", click: () => runUiAction("executeShortcutAction('toggleSidebar')") },
        { type: "separator" },
        { role: "reload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Go",
      submenu: [
        { label: "Quick Open File...", accelerator: "CmdOrCtrl+P", click: () => runUiAction("openPalette(false)") },
        { label: "Go to Line...", accelerator: "CmdOrCtrl+G", click: () => runUiAction("runEditorCommand('editor.action.gotoLine')") },
        { label: "Go to Symbol...", click: () => runUiAction("runEditorCommand('editor.action.quickOutline')") },
      ],
    },
    {
      label: "Run",
      submenu: [
        { label: "Build Active Target", accelerator: "CmdOrCtrl+Shift+B", click: () => runUiAction("buildActiveTarget()") },
        { label: "Run Active Target", accelerator: "F5", click: () => runUiAction("runActiveTarget()") },
        { label: "Run AI / Code Review", accelerator: "CmdOrCtrl+Shift+R", click: () => runUiAction("runWorkspaceReview()") },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createWindow() {
  const serverUrl = await startVeriqServer();

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    title: "Veriq — Code Editor & Review",
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    backgroundColor: "#131519",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.platform !== "darwin") {
    mainWindow.setMenuBarVisibility(false);
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost")) {
      return { action: "allow" };
    }
    shell.openExternal(url);
    return { action: "deny" };
  });

  await mainWindow.loadURL(serverUrl);
}

ipcMain.handle("veriq:open-folder", async () => {
  if (!mainWindow) return null;
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory"],
  });
  return res.canceled ? null : res.filePaths[0] || null;
});

ipcMain.handle("veriq:open-env-file", async () => {
  const envPath = getEnvFilePath();
  try {
    fs.mkdirSync(path.dirname(envPath), { recursive: true });
    if (!fs.existsSync(envPath)) {
      const examplePath = path.join(ROOT_DIR, ".env.example");
      let initial = [
        "# Veriq IDE Environment Variables",
        "# Save this file after editing keys; Veriq reloads it automatically.",
        "GEMINI_API_KEY=",
        "NVIDIA_API_KEY=",
        "OPENAI_API_KEY=",
        "ANTHROPIC_API_KEY=",
        "OLLAMA_HOST=http://127.0.0.1:11434",
        "",
      ].join("\n");
      if (fs.existsSync(examplePath)) {
        const exampleContent = fs.readFileSync(examplePath, "utf-8");
        initial = `# Veriq IDE Environment Variables\n# Save this file after editing keys; Veriq reloads it automatically.\n\n${exampleContent}`;
      }
      fs.writeFileSync(envPath, initial, "utf-8");
    }
    const openErr = await shell.openPath(envPath);
    if (openErr) {
      shell.showItemInFolder(envPath);
      return { ok: true, path: envPath, revealedOnly: true, warning: openErr };
    }
    return { ok: true, path: envPath };
  } catch (err) {
    return { ok: false, path: envPath, error: err instanceof Error ? err.message : String(err) };
  }
});

app.whenReady().then(async () => {
  if (process.platform === "darwin" && app.dock && fs.existsSync(ICON_PATH)) {
    try {
      app.dock.setIcon(ICON_PATH);
    } catch {
      // Ignore invalid icon
    }
  }
  buildAppMenu();
  try {
    await createWindow();
  } catch (err) {
    dialog.showErrorBox("Veriq Startup Error", err instanceof Error ? err.message : String(err));
    app.quit();
  }
});

app.on("activate", async () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    try {
      await createWindow();
    } catch (err) {
      dialog.showErrorBox("Veriq Startup Error", err instanceof Error ? err.message : String(err));
    }
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    if (serverProc && !serverProc.killed) {
      serverProc.kill("SIGTERM");
    }
    app.quit();
  }
});

app.on("before-quit", () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill("SIGTERM");
  }
});
