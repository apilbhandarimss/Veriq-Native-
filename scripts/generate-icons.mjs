import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPwaPngIcon, getVeriqIcnsBuffer, getVeriqIcoBuffer, PWA_ICON_SVG } from "../dist/core/pwaAssets.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const BUILD_DIR = path.join(ROOT, "electron", "build");

fs.mkdirSync(BUILD_DIR, { recursive: true });
fs.writeFileSync(path.join(BUILD_DIR, "icon.png"), getPwaPngIcon("512"));
fs.writeFileSync(path.join(BUILD_DIR, "icon.ico"), getVeriqIcoBuffer());
fs.writeFileSync(path.join(BUILD_DIR, "icon.icns"), getVeriqIcnsBuffer());
fs.writeFileSync(path.join(BUILD_DIR, "icon.svg"), PWA_ICON_SVG, "utf-8");

console.log("[Veriq Icons] Generated Vq icon.png, icon.ico, icon.icns, and icon.svg in electron/build/");
