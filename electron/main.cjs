const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROOT_DIR = app.isPackaged
  ? path.join(process.resourcesPath, "veriq-runtime")
  : path.resolve(__dirname, "..");
let mainWindow = null;
let serverProc = null;

function startVeriqServer() {
  return new Promise((resolve, reject) => {
    const distEntry = path.join(ROOT_DIR, "dist", "server.js");
    const tsEntry = path.join(ROOT_DIR, "src", "server.ts");
    const useCompiled = fs.existsSync(distEntry);

    const cmd = useCompiled ? process.execPath : process.platform === "win32" ? "npx.cmd" : "npx";
    const args = useCompiled ? [distEntry] : ["tsx", tsEntry];
    const cacheDir = app.isPackaged
      ? path.join(app.getPath("userData"), ".veriq_cache")
      : path.join(ROOT_DIR, ".veriq_cache");
    const env = {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: process.env.VERIQ_DESKTOP_PORT || "0",
      VERIQ_CACHE_DIR: cacheDir,
      ...(useCompiled ? { ELECTRON_RUN_AS_NODE: "1" } : {}),
    };

    serverProc = spawn(cmd, args, {
      cwd: ROOT_DIR,
      env,
      shell: process.platform === "win32" && !useCompiled,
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
        resolve(match[1]);
      }
    });

    serverProc.stderr.on("data", (chunk) => {
      stderrBuf += chunk.toString("utf8");
    });

    serverProc.on("exit", (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        reject(new Error(`Veriq server exited early (code ${code}).\n${stderrBuf}`));
      }
    });
  });
}

function buildAppMenu() {
  const template = [
    {
      label: "File",
      submenu: [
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
              mainWindow.webContents.executeJavaScript(
                `if (typeof openWorkspacePathDirect === 'function') openWorkspacePathDirect(${target});`
              );
            }
          },
        },
        { type: "separator" },
        { role: "quit" },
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
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { role: "togglefullscreen" },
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
    backgroundColor: "#131519",
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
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

app.whenReady().then(async () => {
  buildAppMenu();
  try {
    await createWindow();
  } catch (err) {
    dialog.showErrorBox("Veriq Startup Error", err instanceof Error ? err.message : String(err));
    app.quit();
  }
});

app.on("window-all-closed", () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill("SIGTERM");
  }
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill("SIGTERM");
  }
});
