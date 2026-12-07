import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { EnvVarEntry, ToolchainSettings } from "./settings.js";

export type ProjectTemplate = "cpp" | "python" | "react";
export type TargetKind = "cmake" | "cpp" | "c" | "python" | "node" | "custom";

export interface BuildTarget {
  id: string;
  name: string;
  kind: TargetKind;
  sources: string[];
  includeDirs: string[];
  flags: string[];
  args: string[];
  outputName?: string;
  command?: string;
}

export interface CompilerDiagnostic {
  file: string;
  line: number;
  column: number;
  severity: "error" | "warning" | "note";
  message: string;
}

export interface ExecResult {
  ok: boolean;
  exitCode: number;
  command: string;
  stdout: string;
  stderr: string;
  durationMs: number;
  diagnostics: CompilerDiagnostic[];
  binaryPath?: string;
}

function resolveInside(baseDir: string, relPath: string): string {
  const clean = String(relPath || "").trim().replace(/^\/+/, "");
  const resolved = path.resolve(baseDir, clean);
  if (resolved !== baseDir && !resolved.startsWith(baseDir + path.sep)) {
    throw new Error(`Path escapes project root: ${relPath}`);
  }
  return resolved;
}

function buildAugmentedEnv(toolchain: ToolchainSettings, envVars: EnvVarEntry[] = []): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const entry of envVars) {
    if (entry.key && entry.key !== "PATH") {
      env[entry.key] = entry.value;
    }
  }
  if (toolchain.extraPaths.length > 0) {
    const existing = env.PATH || "";
    env.PATH = [...toolchain.extraPaths, existing].filter(Boolean).join(path.delimiter);
  }
  return env;
}

function spawnSafe(
  bin: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  timeoutMs: number = 20000
): Promise<{ exitCode: number; stdout: string; stderr: string; durationMs: number }> {
  const start = Date.now();
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let finished = false;
    const MAX_BYTES = 128 * 1024;

    const child = spawn(bin, args, {
      cwd,
      env,
      shell: false,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    const timer = setTimeout(() => {
      if (!finished) {
        finished = true;
        child.kill("SIGKILL");
        resolve({
          exitCode: 124,
          stdout,
          stderr: stderr + `\nProcess timed out after ${Math.round(timeoutMs / 1000)}s.`,
          durationMs: Date.now() - start,
        });
      }
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      if (stdout.length < MAX_BYTES) stdout += chunk.toString("utf-8");
    });

    child.stderr.on("data", (chunk: Buffer) => {
      if (stderr.length < MAX_BYTES) stderr += chunk.toString("utf-8");
    });

    child.on("error", (err) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        resolve({
          exitCode: 127,
          stdout,
          stderr: stderr ? `${stderr}\n${err.message}` : err.message,
          durationMs: Date.now() - start,
        });
      }
    });

    child.on("close", (code) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        resolve({
          exitCode: code ?? 0,
          stdout,
          stderr,
          durationMs: Date.now() - start,
        });
      }
    });
  });
}

async function hasBinaryOnPath(bin: string, cwd: string, env: NodeJS.ProcessEnv): Promise<boolean> {
  const probe = process.platform === "win32" ? "where" : "which";
  const res = await spawnSafe(probe, [bin], cwd, env, 3000);
  return res.exitCode === 0 && res.stdout.trim().length > 0;
}

export function parseCompilerDiagnostics(output: string, projectDir: string): CompilerDiagnostic[] {
  const out: CompilerDiagnostic[] = [];
  const lines = output.split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^([^:\n]+):(\d+):(\d+):\s*(error|warning|fatal error|note):\s*(.+)$/i);
    if (!m) continue;
    let file = m[1].trim();
    if (path.isAbsolute(file) && file.startsWith(projectDir + path.sep)) {
      file = path.relative(projectDir, file).split(path.sep).join("/");
    }
    const rawSev = m[4].toLowerCase();
    const severity: CompilerDiagnostic["severity"] =
      rawSev.includes("error") ? "error" : rawSev === "warning" ? "warning" : "note";
    out.push({
      file,
      line: Number(m[2]),
      column: Number(m[3]),
      severity,
      message: m[5].trim(),
    });
  }
  return out;
}

export function parseCMakeLists(projectDir: string): {
  cxxStandard: string;
  includeDirs: string[];
  compileFlags: string[];
  executables: Array<{ name: string; sources: string[] }>;
} {
  const cmakePath = path.join(projectDir, "CMakeLists.txt");
  if (!fs.existsSync(cmakePath)) {
    const hasInc = fs.existsSync(path.join(projectDir, "include"));
    return { cxxStandard: "c++17", includeDirs: hasInc ? ["include"] : [], compileFlags: [], executables: [] };
  }
  const text = fs.readFileSync(cmakePath, "utf-8");

  let cxxStandard = "c++17";
  const stdMatch = text.match(/set\s*\(\s*CMAKE_CXX_STANDARD\s+(\d+)\s*\)/i);
  if (stdMatch) cxxStandard = `c++${stdMatch[1]}`;

  const includeDirs = new Set<string>();
  for (const m of text.matchAll(/(?:target_include_directories|include_directories)\s*\(([^)]+)\)/gi)) {
    const tokens = m[1].split(/\s+/).filter((t) => t && !["PUBLIC", "PRIVATE", "INTERFACE"].includes(t));
    for (const t of tokens) {
      const clean = t.replace(/^["']|["']$/g, "").replace(/\$\{CMAKE_CURRENT_SOURCE_DIR\}\/?/g, "");
      if (clean && fs.existsSync(path.join(projectDir, clean))) {
        includeDirs.add(clean);
      }
    }
  }
  if (includeDirs.size === 0 && fs.existsSync(path.join(projectDir, "include"))) {
    includeDirs.add("include");
  }

  const compileFlags: string[] = [];
  for (const m of text.matchAll(/add_compile_options\s*\(([^)]+)\)/gi)) {
    for (const tok of m[1].split(/\s+/)) {
      if (tok.startsWith("-")) compileFlags.push(tok);
    }
  }

  const executables: Array<{ name: string; sources: string[] }> = [];
  for (const m of text.matchAll(/add_executable\s*\(([^)]+)\)/gi)) {
    const tokens = m[1]
      .trim()
      .split(/\s+/)
      .map((s) => s.replace(/^["']|["']$/g, ""))
      .filter(Boolean);
    if (tokens.length >= 2) {
      const targetName = tokens[0];
      const sources: string[] = [];
      for (const src of tokens.slice(1)) {
        if (src.includes("*")) continue;
        sources.push(src);
      }
      if (sources.length === 0 && fs.existsSync(path.join(projectDir, "src"))) {
        for (const f of fs.readdirSync(path.join(projectDir, "src"))) {
          if (/\.(cpp|cc|cxx|c)$/i.test(f)) sources.push(`src/${f}`);
        }
      }
      executables.push({ name: targetName, sources });
    }
  }

  return {
    cxxStandard,
    includeDirs: Array.from(includeDirs),
    compileFlags,
    executables,
  };
}

export function loadProjectTargets(projectDir: string): BuildTarget[] {
  const targetsPath = path.join(projectDir, "veriq.targets.json");
  if (fs.existsSync(targetsPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(targetsPath, "utf-8")) as { targets?: BuildTarget[] } | BuildTarget[];
      const list = Array.isArray(parsed) ? parsed : parsed.targets;
      if (Array.isArray(list) && list.length > 0) return list;
    } catch {
      // Fallback to auto-discovery
    }
  }

  // Auto-discover from CMakeLists.txt
  const cmakeInfo = parseCMakeLists(projectDir);
  if (cmakeInfo.executables.length > 0) {
    return cmakeInfo.executables.map((ex) => ({
      id: ex.name,
      name: ex.name,
      kind: "cmake" as const,
      sources: ex.sources,
      includeDirs: cmakeInfo.includeDirs,
      flags: [`-std=${cmakeInfo.cxxStandard}`, "-Wall", "-Wextra", ...cmakeInfo.compileFlags],
      args: [],
      outputName: ex.name,
    }));
  }

  // Fallback scan for main files in folder
  const discovered: BuildTarget[] = [];
  const candidates = fs.existsSync(projectDir) ? fs.readdirSync(projectDir) : [];
  for (const name of candidates) {
    if (name.endsWith(".cpp") || name.endsWith(".cc")) {
      const base = name.replace(/\.(cpp|cc)$/, "");
      discovered.push({
        id: base,
        name: base,
        kind: "cpp",
        sources: [name],
        includeDirs: fs.existsSync(path.join(projectDir, "include")) ? ["include"] : [],
        flags: ["-std=c++17", "-Wall"],
        args: [],
        outputName: base,
      });
    } else if (name === "main.py" || name === "app.py") {
      discovered.push({
        id: name.replace(/\.py$/, ""),
        name: `Python (${name})`,
        kind: "python",
        sources: [name],
        includeDirs: [],
        flags: [],
        args: [],
      });
    }
  }
  if (fs.existsSync(path.join(projectDir, "src", "main.py"))) {
    discovered.push({
      id: "python-app",
      name: "app (src/main.py)",
      kind: "python",
      sources: ["src/main.py"],
      includeDirs: [],
      flags: [],
      args: [],
    });
  }
  return discovered;
}

export function saveProjectTargets(projectDir: string, targets: BuildTarget[]): BuildTarget[] {
  const clean: BuildTarget[] = targets.map((t) => {
    const id = String(t.id || t.name || "target")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-");
    return {
      id: id || "target",
      name: String(t.name || id).trim(),
      kind: t.kind,
      sources: Array.isArray(t.sources) ? t.sources.map((s) => String(s).trim()).filter(Boolean) : [],
      includeDirs: Array.isArray(t.includeDirs) ? t.includeDirs.map((s) => String(s).trim()).filter(Boolean) : [],
      flags: Array.isArray(t.flags) ? t.flags.map((s) => String(s).trim()).filter(Boolean) : [],
      args: Array.isArray(t.args) ? t.args.map((s) => String(s).trim()).filter(Boolean) : [],
      outputName: t.outputName?.trim() || id,
      command: t.command?.trim() || undefined,
    };
  });
  fs.writeFileSync(path.join(projectDir, "veriq.targets.json"), JSON.stringify({ targets: clean }, null, 2), "utf-8");
  return clean;
}

export function scaffoldProject(workspaceRoot: string, folderName: string, template: ProjectTemplate): string {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(folderName)) {
    throw new Error("Project folder name must contain only letters, numbers, dashes, or underscores.");
  }
  const projectDir = path.resolve(workspaceRoot, folderName);
  fs.mkdirSync(projectDir, { recursive: true });

  if (template === "cpp") {
    fs.mkdirSync(path.join(projectDir, "include"), { recursive: true });
    fs.mkdirSync(path.join(projectDir, "src"), { recursive: true });

    fs.writeFileSync(
      path.join(projectDir, "include", "app.hpp"),
      `#pragma once
#include <string>
#include <vector>

namespace veriq_app {

struct TaskStats {
  int processed;
  std::string summary;
};

TaskStats evaluateBatch(const std::vector<int>& values);
std::string formatReport(const TaskStats& stats);

} // namespace veriq_app
`,
      "utf-8"
    );

    fs.writeFileSync(
      path.join(projectDir, "src", "app.cpp"),
      `#include "app.hpp"
#include <numeric>
#include <sstream>

namespace veriq_app {

TaskStats evaluateBatch(const std::vector<int>& values) {
  int total = std::accumulate(values.begin(), values.end(), 0);
  std::ostringstream oss;
  oss << "items=" << values.size() << ", sum=" << total;
  return TaskStats{static_cast<int>(values.size()), oss.str()};
}

std::string formatReport(const TaskStats& stats) {
  return "[veriq-cpp] " + stats.summary;
}

} // namespace veriq_app
`,
      "utf-8"
    );

    fs.writeFileSync(
      path.join(projectDir, "src", "main.cpp"),
      `#include "app.hpp"
#include <iostream>
#include <vector>

int main(int argc, char* argv[]) {
  std::vector<int> values = {10, 20, 30, 42};
  auto stats = veriq_app::evaluateBatch(values);
  std::cout << veriq_app::formatReport(stats) << std::endl;
  if (argc > 1) {
    std::cout << "arg[1]=" << argv[1] << std::endl;
  }
  return 0;
}
`,
      "utf-8"
    );

    fs.writeFileSync(
      path.join(projectDir, "src", "cli_tool.cpp"),
      `#include "app.hpp"
#include <iostream>
#include <vector>

int main() {
  std::vector<int> sample = {1, 2, 3, 5, 8};
  auto stats = veriq_app::evaluateBatch(sample);
  std::cout << "[cli_tool] " << veriq_app::formatReport(stats) << std::endl;
  return 0;
}
`,
      "utf-8"
    );

    fs.writeFileSync(
      path.join(projectDir, "CMakeLists.txt"),
      `cmake_minimum_required(VERSION 3.16)
project(${folderName} LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

include_directories(include)

add_compile_options(-Wall -Wextra)

add_executable(app
  src/main.cpp
  src/app.cpp
)

add_executable(cli_tool
  src/cli_tool.cpp
  src/app.cpp
)
`,
      "utf-8"
    );

    saveProjectTargets(projectDir, [
      {
        id: "app",
        name: "app (Main Executable)",
        kind: "cmake",
        sources: ["src/main.cpp", "src/app.cpp"],
        includeDirs: ["include"],
        flags: ["-std=c++17", "-Wall", "-Wextra"],
        args: [],
        outputName: "app",
      },
      {
        id: "cli_tool",
        name: "cli_tool (Secondary Executable)",
        kind: "cmake",
        sources: ["src/cli_tool.cpp", "src/app.cpp"],
        includeDirs: ["include"],
        flags: ["-std=c++17", "-Wall", "-Wextra"],
        args: [],
        outputName: "cli_tool",
      },
    ]);

    fs.writeFileSync(
      path.join(projectDir, "instructions.md"),
      `# Project Review Instructions (C++)

- Prefer RAII smart pointers (\`std::unique_ptr\`, \`std::vector\`) over raw \`malloc\`/\`new\`.
- Keep header declarations in \`include/\` and implementations in \`src/\`.
- avoid: \`using namespace std;\` - Keep std:: explicit in headers and implementation files
`,
      "utf-8"
    );
  } else if (template === "python") {
    fs.mkdirSync(path.join(projectDir, "src"), { recursive: true });
    fs.mkdirSync(path.join(projectDir, "tests"), { recursive: true });

    fs.writeFileSync(path.join(projectDir, "src", "__init__.py"), "", "utf-8");
    fs.writeFileSync(
      path.join(projectDir, "src", "utils.py"),
      `from typing import Iterable


def summarize_numbers(values: Iterable[int]) -> dict:
    nums = list(values)
    total = sum(nums)
    avg = total / len(nums) if nums else 0.0
    return {"count": len(nums), "total": total, "average": round(avg, 2)}
`,
      "utf-8"
    );

    fs.writeFileSync(
      path.join(projectDir, "src", "main.py"),
      `import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from src.utils import summarize_numbers


def main() -> None:
    report = summarize_numbers([12, 18, 25, 45])
    print("Python App Report:", report)


if __name__ == "__main__":
    main()
`,
      "utf-8"
    );

    fs.writeFileSync(
      path.join(projectDir, "tests", "test_main.py"),
      `import unittest
from src.utils import summarize_numbers


class TestUtils(unittest.TestCase):
    def test_summarize_numbers(self):
        result = summarize_numbers([10, 20, 30])
        self.assertEqual(result["count"], 3)
        self.assertEqual(result["total"], 60)
        self.assertEqual(result["average"], 20.0)


if __name__ == "__main__":
    unittest.main()
`,
      "utf-8"
    );

    fs.writeFileSync(path.join(projectDir, "requirements.txt"), "# Add runtime dependencies here\n", "utf-8");
    fs.writeFileSync(
      path.join(projectDir, "pyproject.toml"),
      `[project]\nname = "${folderName}"\nversion = "0.1.0"\nrequires-python = ">=3.10"\n`,
      "utf-8"
    );

    saveProjectTargets(projectDir, [
      {
        id: "app",
        name: "Run App (src/main.py)",
        kind: "python",
        sources: ["src/main.py"],
        includeDirs: [],
        flags: [],
        args: [],
      },
      {
        id: "tests",
        name: "Unit Tests (unittest)",
        kind: "python",
        sources: ["-m", "unittest", "discover", "-s", "tests"],
        includeDirs: [],
        flags: [],
        args: [],
      },
    ]);

    fs.writeFileSync(
      path.join(projectDir, "instructions.md"),
      `# Project Review Instructions (Python)

- Use type hints on public functions and context managers (\`with open(...)\`) for resources.
- Never catch bare \`except:\`; handle explicit exception types.
`,
      "utf-8"
    );
  } else {
    // Web (React) template
    fs.mkdirSync(path.join(projectDir, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(projectDir, "package.json"),
      JSON.stringify(
        {
          name: folderName,
          private: true,
          version: "0.1.0",
          type: "module",
          scripts: {
            dev: "node scripts/dev-check.mjs",
            check: "node scripts/dev-check.mjs",
          },
        },
        null,
        2
      ),
      "utf-8"
    );

    fs.mkdirSync(path.join(projectDir, "scripts"), { recursive: true });
    fs.writeFileSync(
      path.join(projectDir, "scripts", "dev-check.mjs"),
      `import fs from "node:fs";
import path from "node:path";

const files = ["index.html", "src/App.jsx", "src/main.jsx"];
for (const f of files) {
  if (!fs.existsSync(path.resolve(f))) {
    console.error("Missing required file:", f);
    process.exit(1);
  }
}
console.log("React Web project check passed:", files.join(", "));
`,
      "utf-8"
    );

    fs.writeFileSync(
      path.join(projectDir, "index.html"),
      `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${folderName}</title>
    <link rel="stylesheet" href="./src/styles.css" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="./src/main.jsx"></script>
  </body>
</html>
`,
      "utf-8"
    );

    fs.writeFileSync(
      path.join(projectDir, "src", "styles.css"),
      `body {
  margin: 0;
  font-family: system-ui, -apple-system, sans-serif;
  background: #fafafa;
  color: #18181b;
}
.app-shell {
  max-width: 640px;
  margin: 48px auto;
  padding: 24px;
  background: #ffffff;
  border: 1px solid #e4e4e7;
  border-radius: 8px;
}
`,
      "utf-8"
    );

    fs.writeFileSync(
      path.join(projectDir, "src", "App.jsx"),
      `import React, { useState } from "react";

export function App() {
  const [count, setCount] = useState(0);

  return (
    <main className="app-shell">
      <h1>${folderName}</h1>
      <p>Counter state: {count}</p>
      <button onClick={() => setCount((c) => c + 1)}>Increment</button>
    </main>
  );
}

export default App;
`,
      "utf-8"
    );

    fs.writeFileSync(
      path.join(projectDir, "src", "main.jsx"),
      `import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";

createRoot(document.getElementById("root")).render(<App />);
`,
      "utf-8"
    );

    saveProjectTargets(projectDir, [
      {
        id: "web-check",
        name: "Check React Bundle Entrypoints",
        kind: "node",
        sources: ["scripts/dev-check.mjs"],
        includeDirs: [],
        flags: [],
        args: [],
      },
    ]);

    fs.writeFileSync(
      path.join(projectDir, "instructions.md"),
      `# Project Review Instructions (React Web)

- Keep components functional, clean, and accessible with explicit key props on lists.
- avoid: \`dangerouslySetInnerHTML\` - Use safe React JSX bindings instead
`,
      "utf-8"
    );
  }

  return projectDir;
}

export async function buildProjectTarget(
  projectDir: string,
  targetId: string,
  toolchain: ToolchainSettings,
  envVars: EnvVarEntry[] = []
): Promise<ExecResult> {
  const env = buildAugmentedEnv(toolchain, envVars);
  const targets = loadProjectTargets(projectDir);
  const target = targets.find((t) => t.id === targetId) || targets[0];
  if (!target) {
    return {
      ok: false,
      exitCode: 1,
      command: "build",
      stdout: "",
      stderr: "No build target configured in this folder.",
      durationMs: 0,
      diagnostics: [],
    };
  }

  if (target.kind === "python") {
    const pyFiles = target.sources.filter((s) => s.endsWith(".py"));
    const checkArgs = pyFiles.length > 0 ? ["-m", "py_compile", ...pyFiles] : ["--version"];
    const res = await spawnSafe(toolchain.pythonBin, checkArgs, projectDir, env);
    return {
      ok: res.exitCode === 0,
      exitCode: res.exitCode,
      command: `${toolchain.pythonBin} ${checkArgs.join(" ")}`,
      stdout: res.stdout || (res.exitCode === 0 ? "Python syntax check passed." : ""),
      stderr: res.stderr,
      durationMs: res.durationMs,
      diagnostics: [],
    };
  }

  if (target.kind === "node") {
    const entry = target.sources[0];
    const args = entry ? ["--check", entry] : ["--version"];
    const res = await spawnSafe(toolchain.nodeBin, args, projectDir, env);
    return {
      ok: res.exitCode === 0,
      exitCode: res.exitCode,
      command: `${toolchain.nodeBin} ${args.join(" ")}`,
      stdout: res.stdout || (res.exitCode === 0 ? "Node/JS syntax check passed." : ""),
      stderr: res.stderr,
      durationMs: res.durationMs,
      diagnostics: [],
    };
  }

  if (target.kind === "custom") {
    return {
      ok: true,
      exitCode: 0,
      command: target.command || target.name,
      stdout: "Custom command targets execute directly on Run.",
      stderr: "",
      durationMs: 0,
      diagnostics: [],
    };
  }

  // CMake / C++ / C Build
  const buildDir = path.join(projectDir, "build");
  fs.mkdirSync(buildDir, { recursive: true });
  const outName = (target.outputName || target.id).replace(/[^a-zA-Z0-9_.-]/g, "_");
  const outBinRel = `build/${outName}`;

  const cmakeAvailable =
    target.kind === "cmake" &&
    fs.existsSync(path.join(projectDir, "CMakeLists.txt")) &&
    (await hasBinaryOnPath(toolchain.cmakeBin, projectDir, env));

  if (cmakeAvailable) {
    const cfg = await spawnSafe(toolchain.cmakeBin, ["-S", ".", "-B", "build"], projectDir, env);
    if (cfg.exitCode !== 0) {
      return {
        ok: false,
        exitCode: cfg.exitCode,
        command: `${toolchain.cmakeBin} -S . -B build`,
        stdout: cfg.stdout,
        stderr: cfg.stderr,
        durationMs: cfg.durationMs,
        diagnostics: parseCompilerDiagnostics(cfg.stderr + "\n" + cfg.stdout, projectDir),
      };
    }
    const bld = await spawnSafe(toolchain.cmakeBin, ["--build", "build", "--target", outName], projectDir, env);
    const combined = bld.stderr + "\n" + bld.stdout;
    return {
      ok: bld.exitCode === 0,
      exitCode: bld.exitCode,
      command: `${toolchain.cmakeBin} -S . -B build && ${toolchain.cmakeBin} --build build --target ${outName}`,
      stdout: [cfg.stdout, bld.stdout].filter(Boolean).join("\n"),
      stderr: [cfg.stderr, bld.stderr].filter(Boolean).join("\n"),
      durationMs: cfg.durationMs + bld.durationMs,
      diagnostics: parseCompilerDiagnostics(combined, projectDir),
      binaryPath: outBinRel,
    };
  }

  // Direct CMakeLists-aware g++/gcc compilation when native cmake binary is absent
  const cmakeMeta = parseCMakeLists(projectDir);
  const sources = target.sources.length > 0 ? target.sources : ["src/main.cpp"];
  for (const s of sources) {
    const resolved = resolveInside(projectDir, s);
    if (!fs.existsSync(resolved)) {
      return {
        ok: false,
        exitCode: 1,
        command: `${toolchain.cppCompiler} ...`,
        stdout: "",
        stderr: `Source file not found: ${s}`,
        durationMs: 0,
        diagnostics: [],
      };
    }
  }

  const includeDirs = Array.from(new Set([...target.includeDirs, ...cmakeMeta.includeDirs]));
  const compiler = target.kind === "c" ? toolchain.cCompiler : toolchain.cppCompiler;
  const hasStdFlag = target.flags.some((f) => f.startsWith("-std="));
  const args: string[] = [];
  if (target.kind !== "c" && !hasStdFlag) {
    args.push(`-std=${cmakeMeta.cxxStandard || toolchain.defaultCppStd}`);
  }
  for (const f of target.flags) {
    if (/^-[a-zA-Z0-9_=+-]+$/.test(f)) args.push(f);
  }
  for (const inc of includeDirs) {
    resolveInside(projectDir, inc);
    args.push(`-I${inc}`);
  }
  args.push(...sources, "-o", outBinRel);

  const res = await spawnSafe(compiler, args, projectDir, env);
  return {
    ok: res.exitCode === 0,
    exitCode: res.exitCode,
    command: `${compiler} ${args.join(" ")}`,
    stdout: res.stdout || (res.exitCode === 0 ? `Built ${outBinRel} (${res.durationMs}ms)` : ""),
    stderr: res.stderr,
    durationMs: res.durationMs,
    diagnostics: parseCompilerDiagnostics(res.stderr + "\n" + res.stdout, projectDir),
    binaryPath: outBinRel,
  };
}

export async function runProjectTarget(
  projectDir: string,
  targetId: string,
  toolchain: ToolchainSettings,
  envVars: EnvVarEntry[] = []
): Promise<ExecResult> {
  const env = buildAugmentedEnv(toolchain, envVars);
  const targets = loadProjectTargets(projectDir);
  const target = targets.find((t) => t.id === targetId) || targets[0];
  if (!target) {
    return {
      ok: false,
      exitCode: 1,
      command: "run",
      stdout: "",
      stderr: "No run target configured in this folder.",
      durationMs: 0,
      diagnostics: [],
    };
  }

  if (target.kind === "python") {
    const args = [...target.sources, ...target.args];
    const res = await spawnSafe(toolchain.pythonBin, args, projectDir, env);
    return {
      ok: res.exitCode === 0,
      exitCode: res.exitCode,
      command: `${toolchain.pythonBin} ${args.join(" ")}`,
      stdout: res.stdout,
      stderr: res.stderr,
      durationMs: res.durationMs,
      diagnostics: [],
    };
  }

  if (target.kind === "node") {
    const args = [...target.sources, ...target.args];
    const res = await spawnSafe(toolchain.nodeBin, args, projectDir, env);
    return {
      ok: res.exitCode === 0,
      exitCode: res.exitCode,
      command: `${toolchain.nodeBin} ${args.join(" ")}`,
      stdout: res.stdout,
      stderr: res.stderr,
      durationMs: res.durationMs,
      diagnostics: [],
    };
  }

  if (target.kind === "custom" && target.command) {
    return runWorkspaceTerminalCommand(projectDir, target.command, toolchain, undefined, envVars);
  }

  // Compile first if needed for C/C++/CMake targets
  const buildRes = await buildProjectTarget(projectDir, target.id, toolchain, envVars);
  if (!buildRes.ok || !buildRes.binaryPath) {
    return buildRes;
  }

  const binFull = resolveInside(projectDir, buildRes.binaryPath);
  const runRes = await spawnSafe(binFull, target.args, projectDir, env);
  return {
    ok: runRes.exitCode === 0,
    exitCode: runRes.exitCode,
    command: `./${buildRes.binaryPath}${target.args.length ? " " + target.args.join(" ") : ""}`,
    stdout: [buildRes.stdout, runRes.stdout].filter(Boolean).join("\n"),
    stderr: [buildRes.stderr, runRes.stderr].filter(Boolean).join("\n"),
    durationMs: buildRes.durationMs + runRes.durationMs,
    diagnostics: buildRes.diagnostics,
    binaryPath: buildRes.binaryPath,
  };
}

export interface ShellOption {
  id: string;
  label: string;
  path: string;
  kind: "powershell" | "cmd" | "gitbash" | "wsl" | "bash" | "zsh" | "fish" | "sh";
}

interface TerminalSessionState {
  cwd: string;
  shellPath: string;
}

const terminalSessions = new Map<string, TerminalSessionState>();

export function detectAvailableShells(): ShellOption[] {
  const shells: ShellOption[] = [];
  const seenPaths = new Set<string>();
  const addShell = (opt: ShellOption) => {
    const key = opt.path.toLowerCase();
    if (!seenPaths.has(key)) {
      seenPaths.add(key);
      shells.push(opt);
    }
  };

  if (process.platform === "win32") {
    const sysRoot = process.env.SystemRoot || "C:\\Windows";
    const psExe = path.join(sysRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    addShell({
      id: "powershell",
      label: "PowerShell",
      path: fs.existsSync(psExe) ? psExe : "powershell.exe",
      kind: "powershell",
    });

    const pwshCandidates = [
      path.join(process.env.ProgramFiles || "C:\\Program Files", "PowerShell", "7", "pwsh.exe"),
      path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "PowerShell", "7", "pwsh.exe"),
    ];
    for (const p of pwshCandidates) {
      if (fs.existsSync(p)) {
        addShell({ id: "pwsh", label: "PowerShell 7 (pwsh)", path: p, kind: "powershell" });
        break;
      }
    }

    const cmdExe = process.env.ComSpec || path.join(sysRoot, "System32", "cmd.exe");
    addShell({ id: "cmd", label: "Command Prompt (cmd)", path: cmdExe, kind: "cmd" });

    const gitBashCandidates = [
      path.join(process.env.ProgramFiles || "C:\\Program Files", "Git", "bin", "bash.exe"),
      path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Git", "bin", "bash.exe"),
      path.join(os.homedir(), "AppData", "Local", "Programs", "Git", "bin", "bash.exe"),
    ];
    for (const gb of gitBashCandidates) {
      if (fs.existsSync(gb)) {
        addShell({ id: "gitbash", label: "Git Bash", path: gb, kind: "gitbash" });
        break;
      }
    }

    const wslExe = path.join(sysRoot, "System32", "wsl.exe");
    if (fs.existsSync(wslExe)) {
      addShell({ id: "wsl", label: "WSL (Linux)", path: wslExe, kind: "wsl" });
    }
    return shells;
  }

  const posixCandidates: Array<{ id: string; label: string; kind: ShellOption["kind"]; paths: string[] }> = [
    { id: "bash", label: "Bash", kind: "bash", paths: ["/bin/bash", "/usr/bin/bash", "/usr/local/bin/bash"] },
    { id: "zsh", label: "Zsh", kind: "zsh", paths: ["/bin/zsh", "/usr/bin/zsh", "/opt/homebrew/bin/zsh"] },
    { id: "fish", label: "Fish", kind: "fish", paths: ["/usr/bin/fish", "/usr/local/bin/fish", "/opt/homebrew/bin/fish"] },
    { id: "sh", label: "POSIX sh", kind: "sh", paths: ["/bin/sh", "/usr/bin/sh"] },
  ];
  const envShell = process.env.SHELL;
  if (envShell && fs.existsSync(envShell)) {
    const base = path.basename(envShell).toLowerCase();
    const kind: ShellOption["kind"] = base.includes("zsh")
      ? "zsh"
      : base.includes("fish")
      ? "fish"
      : base.includes("bash")
      ? "bash"
      : "sh";
    addShell({ id: base, label: `${base} (default)`, path: envShell, kind });
  }
  for (const item of posixCandidates) {
    for (const p of item.paths) {
      if (fs.existsSync(p)) {
        addShell({ id: item.id, label: item.label, path: p, kind: item.kind });
        break;
      }
    }
  }
  if (shells.length === 0) {
    addShell({ id: "sh", label: "sh", path: "/bin/sh", kind: "sh" });
  }
  return shells;
}

function classifyShellKind(shellPath: string): ShellOption["kind"] {
  const base = path.basename(shellPath).toLowerCase();
  if (base.includes("pwsh") || base.includes("powershell")) return "powershell";
  if (base === "cmd.exe" || base === "cmd") return "cmd";
  if (base.includes("wsl")) return "wsl";
  if (process.platform === "win32" && base.includes("bash")) return "gitbash";
  if (base.includes("fish")) return "fish";
  if (base.includes("zsh")) return "zsh";
  if (base.includes("bash")) return "bash";
  return "sh";
}

function getOrInitTerminalSession(projectDir: string, sessionId?: string): TerminalSessionState {
  const key = sessionId || projectDir;
  let state = terminalSessions.get(key);
  const available = detectAvailableShells();
  if (!state) {
    state = {
      cwd: projectDir,
      shellPath: available[0]?.path || (process.platform === "win32" ? "powershell.exe" : "/bin/sh"),
    };
    terminalSessions.set(key, state);
  } else {
    if (!fs.existsSync(state.cwd)) state.cwd = projectDir;
    if (!state.shellPath) state.shellPath = available[0]?.path || "/bin/sh";
  }
  return state;
}

export function setTerminalSessionShell(projectDir: string, sessionId: string | undefined, shellIdOrPath: string): void {
  const state = getOrInitTerminalSession(projectDir, sessionId);
  const available = detectAvailableShells();
  const match = available.find(
    (s) => s.id === shellIdOrPath || s.path.toLowerCase() === shellIdOrPath.toLowerCase()
  );
  if (match) {
    state.shellPath = match.path;
  }
}

export function getDeviceTerminalMeta(projectDir: string, sessionId?: string): {
  cwd: string;
  relCwd: string;
  shell: string;
  shellKind: ShellOption["kind"];
  availableShells: ShellOption[];
  user: string;
  host: string;
} {
  const state = getOrInitTerminalSession(projectDir, sessionId);
  let rel = path.relative(path.dirname(projectDir), state.cwd).split(path.sep).join("/");
  if (!rel || rel.startsWith("..")) rel = state.cwd;
  let user = "dev";
  try {
    user = os.userInfo().username || "dev";
  } catch {
    user = process.env.USER || process.env.USERNAME || "dev";
  }
  const host = (os.hostname() || "device").split(".")[0];
  return {
    cwd: state.cwd,
    relCwd: rel,
    shell: state.shellPath,
    shellKind: classifyShellKind(state.shellPath),
    availableShells: detectAvailableShells(),
    user,
    host,
  };
}

export async function runWorkspaceTerminalCommand(
  projectDir: string,
  commandLine: string,
  toolchain: ToolchainSettings,
  sessionId?: string,
  envVars: EnvVarEntry[] = [],
  requestedShell?: string
): Promise<
  ExecResult & {
    cwd?: string;
    relCwd?: string;
    shell?: string;
    shellKind?: ShellOption["kind"];
    availableShells?: ShellOption[];
    user?: string;
    host?: string;
  }
> {
  if (requestedShell) {
    setTerminalSessionShell(projectDir, sessionId, requestedShell);
  }
  const trimmed = String(commandLine || "").trim();
  const meta = getDeviceTerminalMeta(projectDir, sessionId);
  if (!trimmed) {
    return { ok: true, exitCode: 0, command: "", stdout: "", stderr: "", durationMs: 0, diagnostics: [], ...meta };
  }

  const env = buildAugmentedEnv(toolchain, envVars);
  const session = getOrInitTerminalSession(projectDir, sessionId);
  const currentCwd = session.cwd;

  // Handle pure single `cd` directly so working directory persists cleanly across shells
  if ((trimmed === "cd" || /^cd\s+/.test(trimmed)) && !/[;&|]/.test(trimmed)) {
    const arg = trimmed === "cd" ? "" : trimmed.slice(2).trim().replace(/^["']|["']$/g, "");
    const targetDir =
      !arg || arg === "~"
        ? projectDir
        : arg.startsWith("~/") || arg.startsWith("~\\")
        ? path.resolve(os.homedir(), arg.slice(2))
        : path.resolve(currentCwd, arg);
    if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
      return {
        ok: false,
        exitCode: 1,
        command: trimmed,
        stdout: "",
        stderr: `cd: ${arg || targetDir}: No such file or directory`,
        durationMs: 0,
        diagnostics: [],
        ...meta,
      };
    }
    session.cwd = targetDir;
    const nextMeta = getDeviceTerminalMeta(projectDir, sessionId);
    return {
      ok: true,
      exitCode: 0,
      command: trimmed,
      stdout: "",
      stderr: "",
      durationMs: 1,
      diagnostics: [],
      ...nextMeta,
    };
  }

  // Built-in CMake fallback when running `cmake` directly if cmake binary is absent
  if (trimmed.startsWith("cmake") && !(await hasBinaryOnPath(toolchain.cmakeBin, currentCwd, env))) {
    const targets = loadProjectTargets(projectDir);
    const targetId = targets[0]?.id || "app";
    const built = await buildProjectTarget(projectDir, targetId, toolchain, envVars);
    return { ...built, ...meta };
  }

  const marker = `__VERIQ_PWD_${Date.now()}__`;
  const kind = meta.shellKind;
  let execShell = meta.shell;
  let shellArgs: string[];

  if (kind === "powershell") {
    shellArgs = [
      "-NoLogo",
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `${trimmed}; $__veriq_ec = if ($null -ne $LASTEXITCODE) { $LASTEXITCODE } elseif ($?) { 0 } else { 1 }; [Console]::Error.WriteLine("${marker}" + (Get-Location).Path); exit $__veriq_ec`,
    ];
  } else if (kind === "cmd") {
    execShell = meta.shell || process.env.ComSpec || "cmd.exe";
    shellArgs = ["/d", "/c", `${trimmed} & call echo ${marker}%CD% 1>&2`];
  } else if (kind === "wsl") {
    shellArgs = [
      "-e",
      "sh",
      "-c",
      `${trimmed}\n__veriq_ec=$?\nprintf "\\n${marker}%s\\n" "$PWD" >&2\nexit $__veriq_ec`,
    ];
  } else if (kind === "fish") {
    shellArgs = [
      "-c",
      `${trimmed}\nset __veriq_ec $status\nprintf "\\n${marker}%s\\n" "$PWD" >&2\nexit $__veriq_ec`,
    ];
  } else {
    shellArgs = [
      "-c",
      `${trimmed}\n__veriq_ec=$?\nprintf "\\n${marker}%s\\n" "$PWD" >&2\nexit $__veriq_ec`,
    ];
  }

  const res = await spawnSafe(execShell, shellArgs, currentCwd, env, 30000);
  let cleanStderr = res.stderr;
  const pwdMatch = cleanStderr.match(new RegExp(`(?:\\r?\\n)?${marker}([^\\r\\n]+)(?:\\r?\\n)?$`));
  if (pwdMatch && pwdMatch[1]) {
    const nextPwd = pwdMatch[1].trim();
    if (nextPwd && fs.existsSync(nextPwd)) {
      session.cwd = nextPwd;
    }
    cleanStderr = cleanStderr.replace(pwdMatch[0], "").trimEnd();
  }

  const nextMeta = getDeviceTerminalMeta(projectDir, sessionId);
  return {
    ok: res.exitCode === 0,
    exitCode: res.exitCode,
    command: trimmed,
    stdout: res.stdout,
    stderr: cleanStderr,
    durationMs: res.durationMs,
    diagnostics: parseCompilerDiagnostics(cleanStderr + "\n" + res.stdout, projectDir),
    ...nextMeta,
  };
}
