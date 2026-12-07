import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";
const nonInteractive = process.argv.includes("--yes") || process.argv.includes("-y");
const withInstaller = process.argv.includes("--installer");
const shouldLaunch = process.argv.includes("--launch");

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

async function configureEnvFile(rl) {
  const envPath = path.join(ROOT, ".env");
  const examplePath = path.join(ROOT, ".env.example");

  if (fs.existsSync(envPath)) {
    console.log("[Veriq Setup] Found existing .env file — keeping current configuration.");
    return;
  }

  let baseLines = [];
  if (fs.existsSync(examplePath)) {
    baseLines = fs.readFileSync(examplePath, "utf-8").split(/\r?\n/).filter(Boolean);
  }

  const values = new Map();
  for (const line of baseLines) {
    const eq = line.indexOf("=");
    if (eq > 0) values.set(line.slice(0, eq).trim(), line.slice(eq + 1).trim());
  }

  if (!nonInteractive && rl) {
    console.log("\n[Veriq Setup] Configure .env (press Enter to skip any key for $0-token Offline Mode):");
    const keys = [
      ["GEMINI_API_KEY", "Google Gemini API key (optional)"],
      ["ANTHROPIC_API_KEY", "Anthropic Claude API key (optional)"],
      ["OPENAI_API_KEY", "OpenAI API key (optional)"],
      ["NVIDIA_API_KEY", "NVIDIA NIM Open API key (optional)"],
      ["OLLAMA_HOST", "Ollama host URL (default http://localhost:11434)"],
    ];
    for (const [k, label] of keys) {
      const ans = (await rl.question(`  ${label} [${k}]: `)).trim();
      if (ans) values.set(k, ans);
    }
    if (!values.get("VERIQ_DEFAULT_PROVIDER")) {
      values.set("VERIQ_DEFAULT_PROVIDER", values.get("GEMINI_API_KEY") ? "gemini" : "mock");
    }
  } else if (!values.get("VERIQ_DEFAULT_PROVIDER")) {
    values.set("VERIQ_DEFAULT_PROVIDER", "mock");
  }

  const out = Array.from(values.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("\n") + "\n";
  fs.writeFileSync(envPath, out, "utf-8");
  console.log("[Veriq Setup] Created .env");
}

async function main() {
  console.log("========================================");
  console.log("  Veriq All-in-One Setup & Builder");
  console.log("========================================");

  const rl = nonInteractive ? null : readline.createInterface({ input, output });

  try {
    await configureEnvFile(rl);

    console.log("\n[1/4] Installing Node.js dependencies...");
    run(npmCmd, ["install"], ROOT);

    console.log("\n[2/4] Building server & offline CSS...");
    run(npmCmd, ["run", "build"], ROOT);

    if (hasTool("g++")) {
      console.log("\n[3/4] Compiling native C++17 offline scanner...");
      const outBin = isWin ? "native/veriq_native.exe" : "native/veriq_native";
      run("g++", ["-std=c++17", "-O2", "native/veriq_native.cpp", "-o", outBin, ...(isWin ? ["-lws2_32"] : [])], ROOT, true);
    } else {
      console.log("\n[3/4] Skipping native C++17 build (g++ not found on PATH).");
    }

    let buildDesktopChoice = withInstaller ? "installer" : "app";
    if (!nonInteractive && !withInstaller && rl) {
      const ans = (
        await rl.question(
          "\n[4/4] Desktop target: [1] Unpacked App (fast), [2] Setup Installer (.exe/.dmg/.AppImage), [3] Code-OSS + Veriq Extension, [4] Skip [1]: "
        )
      ).trim();
      if (ans === "2") buildDesktopChoice = "installer";
      else if (ans === "3") buildDesktopChoice = "code-oss";
      else if (ans === "4") buildDesktopChoice = "skip";
    }

    if (buildDesktopChoice === "installer") {
      run("node", ["scripts/desktop.mjs", "installer"], ROOT);
    } else if (buildDesktopChoice === "app") {
      run("node", ["scripts/desktop.mjs", "build"], ROOT);
    } else if (buildDesktopChoice === "code-oss") {
      run("node", ["scripts/code-oss.mjs", "build"], ROOT);
    }

    console.log("\n[Veriq Setup] Complete!");
    console.log("  - Web/Offline Server: npm start");
    console.log("  - Desktop Window:     npm run desktop");
    console.log("  - Code-OSS + Veriq:   npm run code-oss");
    console.log("  - Output Artifacts:   dist-desktop/ & vendor/");

    if (shouldLaunch) {
      run("node", ["scripts/desktop.mjs", "run"], ROOT);
    } else if (!nonInteractive && rl) {
      const launchAns = (await rl.question("\nLaunch Veriq Desktop now? (y/N): ")).trim().toLowerCase();
      if (launchAns === "y" || launchAns === "yes") {
        run("node", ["scripts/desktop.mjs", "run"], ROOT);
      }
    }
  } finally {
    rl?.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
