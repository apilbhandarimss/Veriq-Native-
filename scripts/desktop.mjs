import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const ELECTRON_DIR = path.join(ROOT, "electron");
const STAGE_DIR = path.join(ELECTRON_DIR, ".stage", "veriq-runtime");
const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

function run(cmd, args, cwd = ROOT, extraEnv = {}) {
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: "inherit",
    shell: isWin,
    env: { ...process.env, ...extraEnv },
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

function ensureRootDeps() {
  const tscBin = path.join(ROOT, "node_modules", ".bin", isWin ? "tsc.cmd" : "tsc");
  const twBin = path.join(ROOT, "node_modules", ".bin", isWin ? "tailwindcss.cmd" : "tailwindcss");
  if (!fs.existsSync(tscBin) || !fs.existsSync(twBin)) {
    console.log("[Veriq Desktop] Installing root dependencies...");
    run(npmCmd, ["install"], ROOT);
  }
}

function ensureElectronDeps() {
  const electronBin = path.join(ELECTRON_DIR, "node_modules", ".bin", isWin ? "electron.cmd" : "electron");
  const builderBin = path.join(ELECTRON_DIR, "node_modules", ".bin", isWin ? "electron-builder.cmd" : "electron-builder");
  const rceditPkg = path.join(ELECTRON_DIR, "node_modules", "rcedit", "package.json");
  if (!fs.existsSync(electronBin) || !fs.existsSync(builderBin) || !fs.existsSync(rceditPkg)) {
    console.log("[Veriq Desktop] Installing Electron desktop dependencies...");
    run(npmCmd, ["install"], ELECTRON_DIR);
  }
}

function stagePackagedRuntime() {
  console.log("[Veriq Desktop] Staging runtime payload for packaging...");
  fs.rmSync(path.join(ELECTRON_DIR, ".stage"), { recursive: true, force: true });
  fs.mkdirSync(STAGE_DIR, { recursive: true });

  for (const dir of ["dist", "public", "demo_repo"]) {
    const src = path.join(ROOT, dir);
    if (fs.existsSync(src)) {
      fs.cpSync(src, path.join(STAGE_DIR, dir), { recursive: true });
    }
  }

  fs.copyFileSync(path.join(ROOT, "package.json"), path.join(STAGE_DIR, "package.json"));
  const lockFile = path.join(ROOT, "package-lock.json");
  if (fs.existsSync(lockFile)) {
    fs.copyFileSync(lockFile, path.join(STAGE_DIR, "package-lock.json"));
  }

  console.log("[Veriq Desktop] Installing production runtime dependencies...");
  run(npmCmd, ["install", "--omit=dev", "--no-audit", "--no-fund"], STAGE_DIR);
}

const mode = process.argv[2] || "run";
ensureRootDeps();
ensureElectronDeps();

if (mode === "build") {
  console.log("[Veriq Desktop] Building TypeScript server & offline CSS...");
  run(npmCmd, ["run", "build"], ROOT);
  run("node", ["scripts/generate-icons.mjs"], ROOT);
  stagePackagedRuntime();
  console.log("[Veriq Desktop] Packaging unpacked desktop app (dist-desktop/)...");
  run(npmCmd, ["run", "dist"], ELECTRON_DIR, { CSC_IDENTITY_AUTO_DISCOVERY: "false" });
} else if (mode === "installer") {
  console.log("[Veriq Desktop] Building TypeScript server & offline CSS...");
  run(npmCmd, ["run", "build"], ROOT);
  run("node", ["scripts/generate-icons.mjs"], ROOT);
  stagePackagedRuntime();
  console.log("[Veriq Desktop] Building Setup installer (dist-desktop/)...");
  const ebBin = path.join(ELECTRON_DIR, "node_modules", ".bin", isWin ? "electron-builder.cmd" : "electron-builder");
  const ebArgs = isWin
    ? ["--win", "nsis"]
    : process.platform === "darwin"
    ? ["--mac", "dmg", "zip"]
    : ["--linux", "AppImage"];
  run(ebBin, ebArgs, ELECTRON_DIR, { CSC_IDENTITY_AUTO_DISCOVERY: "false" });
} else {
  console.log("[Veriq Desktop] Building offline CSS & launching Electron...");
  run(npmCmd, ["run", "build"], ROOT);
  run("node", ["scripts/generate-icons.mjs"], ROOT);
  run(npmCmd, ["start"], ELECTRON_DIR);
}
