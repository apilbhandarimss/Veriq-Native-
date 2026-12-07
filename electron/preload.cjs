const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("veriqDesktop", {
  isElectron: true,
  platform: process.platform,
  openNativeFolderDialog: () => ipcRenderer.invoke("veriq:open-folder"),
});
