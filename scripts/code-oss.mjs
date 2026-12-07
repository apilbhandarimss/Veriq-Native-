import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const VENDOR_DIR = path.join(ROOT, "vendor");
const CODE_OSS_DIR = path.join(VENDOR_DIR, "code-oss");
const EXT_SRC = path.join(ROOT, "code-oss-extension");
const FORK_PRODUCT_OVERRIDE = path.join(ROOT, "code-oss-fork", "product.override.json");
const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

function run(cmd, args, cwd = ROOT, allowFail = false) {
  const res = spawnSync(cmd, args, { cwd, stdio: "inherit", shell: isWin });
  if (res.status !== 0 && !allowFail) {
    process.exit(res.status ?? 1);
  }
  return res.status === 0;
}

function hasTool(cmd) {
  const probe = isWin ? "where" : "which";
  return spawnSync(probe, [cmd], { stdio: "ignore", shell: isWin }).status === 0;
}

function checkPrerequisites() {
  const missing = [];
  if (!hasTool("git")) missing.push("git");
  if (!hasTool("node")) missing.push("node (20+)");
  if (!hasTool("python") && !hasTool("python3")) missing.push("python3 (needed by node-gyp for Code-OSS native addons)");
  if (missing.length > 0) {
    console.error(`[Veriq Code-OSS Fork] Missing prerequisites: ${missing.join(", ")}`);
    process.exit(1);
  }
}

function cloneOrPrepareFork() {
  fs.mkdirSync(VENDOR_DIR, { recursive: true });
  if (!fs.existsSync(path.join(CODE_OSS_DIR, "package.json"))) {
    console.log("[Veriq Code-OSS Fork] Cloning microsoft/vscode into vendor/code-oss...");
    run("git", ["clone", "--depth", "1", "https://github.com/microsoft/vscode.git", CODE_OSS_DIR], ROOT);
  } else {
    console.log("[Veriq Code-OSS Fork] Found existing vendor/code-oss checkout.");
  }

  run("git", ["checkout", "-B", "veriq-fork"], CODE_OSS_DIR, true);
}

function applyProductBrandingOverlay() {
  const productPath = path.join(CODE_OSS_DIR, "product.json");
  if (!fs.existsSync(productPath) || !fs.existsSync(FORK_PRODUCT_OVERRIDE)) return;

  const base = JSON.parse(fs.readFileSync(productPath, "utf-8"));
  const override = JSON.parse(fs.readFileSync(FORK_PRODUCT_OVERRIDE, "utf-8"));
  const merged = { ...base, ...override };
  delete merged.telemetryOptInUrl;
  delete merged.aiConfig;

  fs.writeFileSync(productPath, JSON.stringify(merged, null, 2) + "\n", "utf-8");
  console.log("[Veriq Code-OSS Fork] Applied Veriq Code branding, Open VSX gallery, and zero-telemetry product.json");
}

function bundleVeriqExtensionAndRuntime() {
  console.log("[Veriq Code-OSS Fork] Building Veriq server & offline CSS...");
  const tscBin = path.join(ROOT, "node_modules", ".bin", isWin ? "tsc.cmd" : "tsc");
  if (!fs.existsSync(tscBin)) {
    run(npmCmd, ["install"], ROOT);
  }
  run(npmCmd, ["run", "build"], ROOT);

  const builtInTarget = path.join(CODE_OSS_DIR, "extensions", "veriq-reviewer");
  fs.rmSync(builtInTarget, { recursive: true, force: true });
  fs.cpSync(EXT_SRC, builtInTarget, { recursive: true });

  const runtimeTarget = path.join(builtInTarget, "veriq-runtime");
  fs.mkdirSync(runtimeTarget, { recursive: true });
  for (const dir of ["dist", "public", "demo_repo"]) {
    const src = path.join(ROOT, dir);
    if (fs.existsSync(src)) {
      fs.cpSync(src, path.join(runtimeTarget, dir), { recursive: true });
    }
  }
  fs.copyFileSync(path.join(ROOT, "package.json"), path.join(runtimeTarget, "package.json"));
  run(npmCmd, ["install", "--omit=dev", "--no-audit", "--no-fund"], runtimeTarget);

  console.log(`[Veriq Code-OSS Fork] Bundled Veriq extension + runtime into ${builtInTarget}`);
}

function commitForkChanges() {
  run("git", ["add", "product.json"], CODE_OSS_DIR, true);
  run(
    "git",
    [
      "-c", "user.name=Veriq Builder",
      "-c", "user.email=builder@veriq.local",
      "commit", "-m", "feat: customize Code-OSS fork for Veriq Code (Open VSX + zero telemetry)",
    ],
    CODE_OSS_DIR,
    true
  );
}

const mode = process.argv[2] || "run";
checkPrerequisites();
cloneOrPrepareFork();
applyProductBrandingOverlay();

console.log("[Veriq Code-OSS Fork] Installing Code-OSS dependencies (first run takes several minutes)...");
run(npmCmd, ["ci"], CODE_OSS_DIR);

bundleVeriqExtensionAndRuntime();
commitForkChanges();

if (mode === "build") {
  const target = isWin
    ? "vscode-win32-x64"
    : process.platform === "darwin"
    ? (process.arch === "arm64" ? "vscode-darwin-arm64" : "vscode-darwin-x64")
    : "vscode-linux-x64";
  console.log(`[Veriq Code-OSS Fork] Building standalone Veriq Code fork (${target})...`);
  run(npmCmd, ["run", "gulp", target], CODE_OSS_DIR);
  console.log("[Veriq Code-OSS Fork] Build complete! Output is under vendor/VSCode-*");
} else {
  console.log("[Veriq Code-OSS Fork] Compiling Veriq Code fork and launching...");
  run(npmCmd, ["run", "compile"], CODE_OSS_DIR);
  const launchScript = isWin ? path.join(CODE_OSS_DIR, "scripts", "code.bat") : path.join(CODE_OSS_DIR, "scripts", "code.sh");
  run(launchScript, [ROOT], CODE_OSS_DIR);
}
