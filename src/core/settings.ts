import fs from "node:fs";
import path from "node:path";

export interface ToolchainSettings {
  cppCompiler: string;
  cCompiler: string;
  cmakeBin: string;
  pythonBin: string;
  nodeBin: string;
  defaultCppStd: "c++17" | "c++20" | "c++23";
  extraPaths: string[];
}

export interface EnvVarEntry {
  key: string;
  value: string;
}

export interface WorkspaceSettings {
  toolchain: ToolchainSettings;
  envVars: EnvVarEntry[];
}

const DEFAULT_SETTINGS: WorkspaceSettings = {
  toolchain: {
    cppCompiler: "g++",
    cCompiler: "gcc",
    cmakeBin: "cmake",
    pythonBin: "python3",
    nodeBin: "node",
    defaultCppStd: "c++17",
    extraPaths: [],
  },
  envVars: [],
};

const RESERVED_ENV_KEYS = new Set([
  "PATH",
  "HOME",
  "SHELL",
  "USER",
  "IFS",
  "LD_PRELOAD",
  "LD_LIBRARY_PATH",
  "DYLD_INSERT_LIBRARIES",
  "DYLD_LIBRARY_PATH",
  "NODE_OPTIONS",
  "BASH_ENV",
  "ENV",
]);

function sanitizeBinName(val: unknown, fallback: string): string {
  const s = String(val ?? "").trim();
  if (!s) return fallback;
  if (!/^[a-zA-Z0-9_./+-]{1,128}$/.test(s) || s.includes("..")) {
    throw new Error(`Invalid toolchain executable path: ${s}`);
  }
  return s;
}

function sanitizePaths(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const item of list) {
    const p = String(item ?? "").trim();
    if (!p) continue;
    if (!/^[a-zA-Z0-9_./:~ -]{1,260}$/.test(p) || p.includes("..")) {
      throw new Error(`Invalid PATH entry: ${p}`);
    }
    if (!out.includes(p)) out.push(p);
  }
  return out.slice(0, 20);
}

function sanitizeEnvVars(list: unknown, strict: boolean = true): EnvVarEntry[] {
  if (!Array.isArray(list)) return [];
  const deduped = new Map<string, string>();
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const rawKey = String((item as { key?: unknown }).key ?? "").trim();
    if (!rawKey) continue;
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(rawKey)) {
      if (strict) {
        throw new Error(`Invalid environment variable name: ${rawKey}`);
      }
      continue;
    }
    if (RESERVED_ENV_KEYS.has(rawKey.toUpperCase())) {
      if (strict) {
        throw new Error(`Reserved system variable cannot be overridden here: ${rawKey}`);
      }
      continue;
    }
    const rawVal = String((item as { value?: unknown }).value ?? "").replace(/\0/g, "").slice(0, 4096);
    deduped.set(rawKey, rawVal);
  }
  return Array.from(deduped.entries())
    .slice(0, 100)
    .map(([key, value]) => ({ key, value }));
}

export class SettingsStore {
  private readonly storeFile: string;
  private data: WorkspaceSettings;

  constructor(cacheDir: string = process.env.VERIQ_CACHE_DIR || ".veriq_cache") {
    this.storeFile = path.resolve(cacheDir, "settings.json");
    this.data = structuredClone(DEFAULT_SETTINGS);
    this.load();
  }

  private load(): void {
    if (!fs.existsSync(this.storeFile)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.storeFile, "utf-8")) as Partial<WorkspaceSettings>;
      if (raw?.toolchain) {
        this.data.toolchain = {
          cppCompiler: sanitizeBinName(raw.toolchain.cppCompiler, "g++"),
          cCompiler: sanitizeBinName(raw.toolchain.cCompiler, "gcc"),
          cmakeBin: sanitizeBinName(raw.toolchain.cmakeBin, "cmake"),
          pythonBin: sanitizeBinName(raw.toolchain.pythonBin, "python3"),
          nodeBin: sanitizeBinName(raw.toolchain.nodeBin, "node"),
          defaultCppStd:
            raw.toolchain.defaultCppStd === "c++20" || raw.toolchain.defaultCppStd === "c++23"
              ? raw.toolchain.defaultCppStd
              : "c++17",
          extraPaths: sanitizePaths(raw.toolchain.extraPaths),
        };
      }
      if (Array.isArray(raw?.envVars)) {
        this.data.envVars = sanitizeEnvVars(raw.envVars, false);
      }
    } catch {
      // Keep defaults on malformed settings
    }
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.storeFile), { recursive: true });
      fs.writeFileSync(this.storeFile, JSON.stringify(this.data, null, 2), "utf-8");
    } catch {
      // Ephemeral fallback
    }
  }

  get(): WorkspaceSettings {
    return structuredClone(this.data);
  }

  updateToolchain(patch: Partial<ToolchainSettings>): WorkspaceSettings {
    return this.updateSettings({ toolchain: patch });
  }

  updateEnvVars(envVars: unknown): WorkspaceSettings {
    return this.updateSettings({ envVars });
  }

  updateSettings(patch: { toolchain?: Partial<ToolchainSettings>; envVars?: unknown }): WorkspaceSettings {
    if (patch.toolchain) {
      const t = patch.toolchain;
      this.data.toolchain = {
        cppCompiler:
          t.cppCompiler !== undefined
            ? sanitizeBinName(t.cppCompiler, "g++")
            : this.data.toolchain.cppCompiler,
        cCompiler:
          t.cCompiler !== undefined
            ? sanitizeBinName(t.cCompiler, "gcc")
            : this.data.toolchain.cCompiler,
        cmakeBin:
          t.cmakeBin !== undefined
            ? sanitizeBinName(t.cmakeBin, "cmake")
            : this.data.toolchain.cmakeBin,
        pythonBin:
          t.pythonBin !== undefined
            ? sanitizeBinName(t.pythonBin, "python3")
            : this.data.toolchain.pythonBin,
        nodeBin:
          t.nodeBin !== undefined
            ? sanitizeBinName(t.nodeBin, "node")
            : this.data.toolchain.nodeBin,
        defaultCppStd:
          t.defaultCppStd === "c++17" || t.defaultCppStd === "c++20" || t.defaultCppStd === "c++23"
            ? t.defaultCppStd
            : this.data.toolchain.defaultCppStd,
        extraPaths:
          t.extraPaths !== undefined ? sanitizePaths(t.extraPaths) : this.data.toolchain.extraPaths,
      };
    }
    if (patch.envVars !== undefined) {
      this.data.envVars = sanitizeEnvVars(patch.envVars, true);
    }
    this.save();
    return this.get();
  }
}

export const settingsStore = new SettingsStore();
