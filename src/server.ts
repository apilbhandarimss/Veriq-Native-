import "dotenv/config";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import express, { Request, Response } from "express";
import { CacheManager } from "./core/cache.js";
import { DEFAULT_IGNORES } from "./core/indexer.js";
import { ReviewEngine } from "./core/engine.js";
import { ReviewReport } from "./core/schemas.js";
import { ModelRegistry, ModelProviderType } from "./core/modelRegistry.js";
import { extensionRegistry, ExtensionRule } from "./core/extensions.js";
import { settingsStore } from "./core/settings.js";
import { sessionStore } from "./core/session.js";
import {
  getPwaPngIcon,
  PWA_ICON_SVG,
  PWA_MANIFEST_JSON,
  PWA_SERVICE_WORKER_JS,
} from "./core/pwaAssets.js";
import {
  BuildTarget,
  ProjectTemplate,
  buildProjectTarget,
  getDeviceTerminalMeta,
  loadProjectTargets,
  runProjectTarget,
  runWorkspaceTerminalCommand,
  saveProjectTargets,
  scaffoldProject,
  setTerminalSessionShell,
} from "./core/buildEngine.js";
import {
  getGitDiff,
  getGitStatus,
  gitCommit,
  gitDiscardFile,
  gitInitRepo,
  gitPullRepo,
  gitPushRepo,
  gitStageFile,
  gitUnstageFile,
} from "./core/gitEngine.js";
import { buildProjectDescriptionMarkdown } from "./core/descriptionGenerator.js";
import { GeminiProvider, getProvider, getProviderFromProfile } from "./providers/index.js";
import { MarkdownReporter } from "./reporters/markdown.js";
import { renderHtmlDashboard } from "./web/dashboard.js";

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const WORKSPACE_ROOT = process.cwd();

const SYSTEM_MANAGED_ENV_KEYS = new Set([
  "PATH",
  "HOME",
  "USERPROFILE",
  "SHELL",
  "HOST",
  "PORT",
  "NODE_OPTIONS",
  "ELECTRON_RUN_AS_NODE",
  "VERIQ_CACHE_DIR",
  "VERIQ_DEFAULT_WORKSPACE",
  "VERIQ_ENV_FILE_PATH",
]);
const desktopLoadedEnvKeys = new Set<string>();
const settingsLoadedEnvKeys = new Set<string>();

function syncDesktopEnvFile(): void {
  const candidates = [
    (process.env.VERIQ_ENV_FILE_PATH || "").trim(),
    path.join(WORKSPACE_ROOT, ".env"),
  ].filter(Boolean);
  const envFile = candidates.find((p) => fs.existsSync(p));

  const fileMap = new Map<string, string>();
  if (envFile) {
    try {
      const raw = fs.readFileSync(envFile, "utf-8");
      for (const rawLine of raw.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const eq = line.indexOf("=");
        if (eq <= 0) continue;
        const k = line.slice(0, eq).trim();
        let v = line.slice(eq + 1).trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
          v = v.slice(1, -1);
        }
        if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(k)) continue;
        if (SYSTEM_MANAGED_ENV_KEYS.has(k.toUpperCase())) continue;
        if (v) fileMap.set(k, v);
      }
    } catch {
      // Ignore transient read errors while external editor writes
    }
  }

  for (const prevKey of desktopLoadedEnvKeys) {
    if (!fileMap.has(prevKey)) {
      delete process.env[prevKey];
      desktopLoadedEnvKeys.delete(prevKey);
    }
  }
  for (const [k, v] of fileMap.entries()) {
    if (!(k in process.env) || desktopLoadedEnvKeys.has(k)) {
      process.env[k] = v;
      desktopLoadedEnvKeys.add(k);
    }
  }

  // Layer Workspace Settings -> Env Vars into process.env
  const settingsMap = new Map<string, string>();
  try {
    for (const entry of settingsStore.get().envVars || []) {
      const k = String(entry.key || "").trim();
      const v = String(entry.value || "");
      if (!k || SYSTEM_MANAGED_ENV_KEYS.has(k.toUpperCase())) continue;
      if (v) settingsMap.set(k, v);
    }
  } catch {
    // Ignore settings read errors
  }

  for (const prevKey of settingsLoadedEnvKeys) {
    if (!settingsMap.has(prevKey)) {
      delete process.env[prevKey];
      settingsLoadedEnvKeys.delete(prevKey);
    }
  }
  for (const [k, v] of settingsMap.entries()) {
    if (!(k in process.env) || settingsLoadedEnvKeys.has(k)) {
      process.env[k] = v;
      settingsLoadedEnvKeys.add(k);
    }
  }
}

const PROTECTED_ROOTS = new Set(["src", "node_modules", "dist", ".git", ".veriq_cache"]);
const PROTECTED_FILES = new Set(["package.json", "package-lock.json", "tsconfig.json", ".env", ".env.example"]);

const app = express();
app.disable("etag");
app.use((req: Request, res: Response, next: express.NextFunction) => {
  if (req.path === "/" || req.path.startsWith("/api")) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
  }
  next();
});
app.use(express.json({ limit: "10mb" }));

// Serve open-source VS Code Monaco Editor assets locally (zero external CDN dependency)
app.use(
  "/monaco/vs",
  express.static(path.join(WORKSPACE_ROOT, "node_modules", "monaco-editor", "min", "vs"))
);

// Serve compiled Tailwind CSS locally for 100% offline / Electron support
app.get("/veriq.css", (_req: Request, res: Response) => {
  res.sendFile(path.join(WORKSPACE_ROOT, "public", "veriq.css"));
});

// PWA Web App Manifest, Service Worker & Icons
app.get("/manifest.webmanifest", (_req: Request, res: Response) => {
  res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.send(PWA_MANIFEST_JSON);
});

app.get("/sw.js", (_req: Request, res: Response) => {
  res.setHeader("Content-Type", "application/javascript; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Service-Worker-Allowed", "/");
  res.send(PWA_SERVICE_WORKER_JS);
});

app.get("/icon.svg", (_req: Request, res: Response) => {
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.send(PWA_ICON_SVG);
});

app.get("/pwa-192x192.png", (_req: Request, res: Response) => {
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.send(getPwaPngIcon("192"));
});

app.get("/pwa-512x512.png", (_req: Request, res: Response) => {
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.send(getPwaPngIcon("512"));
});

app.get("/pwa-maskable-512x512.png", (_req: Request, res: Response) => {
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.send(getPwaPngIcon("maskable512"));
});

app.get("/apple-touch-icon.png", (_req: Request, res: Response) => {
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.send(getPwaPngIcon("apple180"));
});

const modelRegistry = new ModelRegistry();
let latestReport: ReviewReport | null = null;

interface TreeNode {
  name: string;
  path: string;
  type: "file" | "folder";
  children?: TreeNode[];
}

const BLOCKED_SYSTEM_PREFIXES = [
  "/etc",
  "/usr",
  "/bin",
  "/sbin",
  "/boot",
  "/dev",
  "/proc",
  "/sys",
  "/lib",
  "/lib64",
  "/System",
  "/Library/Keychains",
];

const BLOCKED_BROWSE_NAMES = new Set(["proc", "sys", "dev", "etc", "System"]);
const BLOCKED_HIDDEN_DIRS = new Set([".ssh", ".gnupg", ".aws", ".kube", ".docker", ".git", ".veriq_cache"]);

function getErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return String(err);
}

function expandHomePath(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === "~") return os.homedir();
  if (trimmed.startsWith("~/") || trimmed.startsWith("~\\")) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return trimmed;
}

function isBlockedSystemDirectory(fullPath: string): boolean {
  const normalized = path.resolve(fullPath);
  const rootPath = path.parse(normalized).root;
  if (normalized === rootPath) return true;
  if (normalized === WORKSPACE_ROOT) return true;

  const lower = normalized.toLowerCase();
  for (const prefix of BLOCKED_SYSTEM_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(prefix + path.sep)) {
      return true;
    }
  }
  if (
    lower.startsWith("c:\\windows") ||
    lower.startsWith("c:\\program files") ||
    lower.startsWith("c:\\programdata")
  ) {
    return true;
  }

  const segments = normalized.split(/[\\/]/).filter(Boolean);
  if (segments.some((seg) => BLOCKED_HIDDEN_DIRS.has(seg) || seg === "node_modules")) {
    return true;
  }

  if (normalized.startsWith(WORKSPACE_ROOT + path.sep)) {
    const rel = path.relative(WORKSPACE_ROOT, normalized);
    const topSegment = rel.split(/[\\/]/)[0];
    if (PROTECTED_ROOTS.has(topSegment) || topSegment.startsWith(".")) {
      return true;
    }
  }
  return false;
}

function resolveWorkspaceFolder(requestedRoot?: string): { name: string; key: string; fullPath: string } {
  const requestedTrimmed = (requestedRoot || "").trim();
  const customDemoDir = (process.env.VERIQ_DEFAULT_WORKSPACE || "").trim();
  if ((!requestedTrimmed || requestedTrimmed === "demo_repo") && customDemoDir && fs.existsSync(customDemoDir)) {
    return { name: "demo_repo", key: "demo_repo", fullPath: path.resolve(customDemoDir) };
  }
  const rawInput = expandHomePath(requestedRoot || "demo_repo");
  if (!rawInput || rawInput === ".") {
    throw new Error("Invalid folder path.");
  }
  const segments = rawInput.split(/[\\/]/);
  if (segments.includes("..")) {
    throw new Error("Parent directory traversal ('..') is not allowed.");
  }

  const isAbs = path.isAbsolute(rawInput);
  const fullPath = isAbs
    ? path.resolve(rawInput)
    : path.resolve(WORKSPACE_ROOT, rawInput.replace(/^\/+|\/+$/g, ""));

  if (!isAbs) {
    const relTrimmed = rawInput.replace(/^\/+|\/+$/g, "");
    const topSegment = relTrimmed.split(/[\\/]/)[0];
    if (PROTECTED_ROOTS.has(topSegment) || topSegment.startsWith(".")) {
      throw new Error(`Access to protected directory '${topSegment}' is not allowed.`);
    }
    if (!fullPath.startsWith(WORKSPACE_ROOT + path.sep)) {
      throw new Error("Relative folder path must stay within the workspace directory.");
    }
  }

  if (isBlockedSystemDirectory(fullPath)) {
    throw new Error(`Access to protected system or internal directory '${fullPath}' is not allowed.`);
  }

  if (fullPath.startsWith(WORKSPACE_ROOT + path.sep)) {
    const relKey = path.relative(WORKSPACE_ROOT, fullPath).split(path.sep).join("/");
    return { name: relKey, key: relKey, fullPath };
  }

  const displayName = path.basename(fullPath) || fullPath;
  return { name: displayName, key: fullPath, fullPath };
}

function resolveSafeChildPath(rootFullPath: string, relPath: string): string {
  const cleanRel = relPath.trim().replace(/^\/+/, "");
  if (!cleanRel || cleanRel.split(/[\\/]/).includes("..")) {
    throw new Error("Invalid file path.");
  }
  const parts = cleanRel.split(/[\\/]/);
  const isWorkspaceRootDirect = rootFullPath === WORKSPACE_ROOT;
  if (
    parts.some(
      (p) =>
        DEFAULT_IGNORES.has(p) ||
        p.startsWith(".env") ||
        p.endsWith(".pem") ||
        p === "id_rsa" ||
        p === "id_ed25519" ||
        (isWorkspaceRootDirect && PROTECTED_FILES.has(p))
    )
  ) {
    throw new Error("Access to protected path is not allowed.");
  }
  const resolved = path.resolve(rootFullPath, cleanRel);
  if (!resolved.startsWith(rootFullPath + path.sep)) {
    throw new Error("Path must stay within the active folder.");
  }
  return resolved;
}

function buildDirectoryTree(dirPath: string, rootPath: string): TreeNode[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return [];
  }

  const folders: TreeNode[] = [];
  const files: TreeNode[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith(".") || DEFAULT_IGNORES.has(entry.name)) {
      continue;
    }
    const full = path.join(dirPath, entry.name);
    const rel = path.relative(rootPath, full).split(path.sep).join("/");
    if (entry.isDirectory()) {
      folders.push({
        name: entry.name,
        path: rel,
        type: "folder",
        children: buildDirectoryTree(full, rootPath),
      });
    } else if (entry.isFile()) {
      files.push({
        name: entry.name,
        path: rel,
        type: "file",
      });
    }
  }

  folders.sort((a, b) => a.name.localeCompare(b.name));
  files.sort((a, b) => a.name.localeCompare(b.name));
  return [...folders, ...files];
}

function listWorkspaceFolders(): string[] {
  const entries = fs.readdirSync(WORKSPACE_ROOT, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith(".") && !PROTECTED_ROOTS.has(e.name))
    .map((e) => e.name)
    .sort((a, b) => (a === "demo_repo" ? -1 : b === "demo_repo" ? 1 : a.localeCompare(b)));
}

function searchFolderFiles(dirPath: string, rootPath: string, query: string) {
  const results: Array<{ file: string; line: number; text: string }> = [];
  const needle = query.toLowerCase();

  const walk = (current: string) => {
    if (results.length >= 100) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= 100) return;
      if (entry.name.startsWith(".") || DEFAULT_IGNORES.has(entry.name)) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        try {
          if (fs.statSync(full).size > 500 * 1024) continue;
          const content = fs.readFileSync(full, "utf-8");
          const rel = path.relative(rootPath, full).split(path.sep).join("/");
          const lines = content.split(/\r?\n/);
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(needle)) {
              results.push({ file: rel, line: i + 1, text: lines[i].trim() });
              if (results.length >= 100) break;
            }
          }
        } catch {
          // skip unreadable
        }
      }
    }
  };

  walk(dirPath);
  return results;
}

async function executeReview(options?: {
  targetPath?: string;
  files?: Record<string, string>;
  rootName?: string;
  providerName?: string;
  modelId?: string;
  types?: string[];
  enableCache?: boolean;
}): Promise<ReviewReport> {
  let provider;
  let agentInstructions: string | undefined;
  let agentName = "Veriq Reviewer";
  let providerType = options?.providerName || "mock";
  let resolvedModelId = "mock-evaluator";
  if (options?.modelId) {
    const profile = modelRegistry.get(options.modelId);
    if (!profile) {
      throw new Error(`Unknown model profile: ${options.modelId}`);
    }
    provider = getProviderFromProfile(profile);
    agentInstructions = profile.systemInstructions;
    agentName = profile.name;
    providerType = profile.providerType;
    resolvedModelId = profile.modelId;
  } else {
    provider = getProvider(options?.providerName);
    agentName = provider.modelName || "Veriq Reviewer";
    resolvedModelId = provider.modelName || "unknown";
  }

  const engine = new ReviewEngine(
    provider,
    new CacheManager(),
    options?.enableCache ?? true,
    agentName,
    { providerType, modelId: resolvedModelId }
  );

  if (options?.files && typeof options.files === "object") {
    return engine.runReviewOnFiles(
      options.rootName || "local-folder",
      options.files,
      options?.types,
      12000,
      agentInstructions
    );
  }

  const { fullPath } = resolveWorkspaceFolder(options?.targetPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Target folder does not exist: ${options?.targetPath || "demo_repo"}`);
  }
  return engine.runReview(fullPath, options?.types, 12000, agentInstructions);
}

async function runReviewTask(options?: {
  targetPath?: string;
  files?: Record<string, string>;
  rootName?: string;
  providerName?: string;
  modelId?: string;
  types?: string[];
  enableCache?: boolean;
}): Promise<ReviewReport> {
  let report = await executeReview(options);
  if (
    !options?.providerName &&
    !options?.modelId &&
    report.triage.cohorts.length === 0 &&
    report.triage.reason.startsWith("Automated risk calculation")
  ) {
    report = await executeReview({
      ...options,
      providerName: "mock",
      enableCache: false,
    });
  }
  latestReport = report;
  return report;
}

let initialScanPromise: Promise<ReviewReport> | null = null;

function resolveActiveSessionRoot(): { name: string; key: string; fullPath: string } {
  const savedRoot = sessionStore.get().activeRoot || "demo_repo";
  try {
    const resolved = resolveWorkspaceFolder(savedRoot);
    if (fs.existsSync(resolved.fullPath) && fs.statSync(resolved.fullPath).isDirectory()) {
      return resolved;
    }
  } catch {
    // Fallback to default workspace repo below
  }
  return resolveWorkspaceFolder("demo_repo");
}

function getOrStartInitialReport(): Promise<ReviewReport> {
  const active = resolveActiveSessionRoot();
  const savedReport = sessionStore.getReport(active.key);
  if (savedReport) {
    latestReport = savedReport;
    return Promise.resolve(savedReport);
  }
  if (initialScanPromise) {
    return initialScanPromise;
  }
  const savedModel = sessionStore.get().selectedModelId;
  const preferredModel = savedModel && modelRegistry.get(savedModel) ? savedModel : "mock-default";
  initialScanPromise = runReviewTask({ targetPath: active.key, modelId: preferredModel })
    .then((report) => {
      sessionStore.saveReport(active.key, report);
      return report;
    })
    .catch(async (err) => {
      if (preferredModel !== "mock-default") {
        const fallback = await runReviewTask({ targetPath: active.key, modelId: "mock-default" });
        fallback.llm_error = err instanceof Error ? err.message : String(err);
        sessionStore.saveReport(active.key, fallback);
        return fallback;
      }
      throw err;
    })
    .finally(() => {
      initialScanPromise = null;
    });
  return initialScanPromise;
}

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});

app.get("/api/session", async (_req: Request, res: Response) => {
  try {
    const active = resolveActiveSessionRoot();
    const report = await getOrStartInitialReport();
    res.json({
      session: {
        ...sessionStore.getPublicState(),
        activeRoot: active.key,
        displayName: active.name,
        fullPath: active.fullPath,
      },
      report,
    });
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

app.put("/api/session", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as {
      activeRoot?: string;
      openTabs?: string[];
      activeFile?: string | null;
      selectedModelId?: string;
    };
    let canonicalRoot: string | undefined;
    let displayName: string | undefined;
    if (typeof body.activeRoot === "string" && body.activeRoot.trim()) {
      const resolved = resolveWorkspaceFolder(body.activeRoot);
      if (!fs.existsSync(resolved.fullPath) || !fs.statSync(resolved.fullPath).isDirectory()) {
        res.status(404).json({ error: `Folder does not exist: ${body.activeRoot}` });
        return;
      }
      canonicalRoot = resolved.key;
      displayName = resolved.name;
    }
    const updated = sessionStore.updateSession({
      activeRoot: canonicalRoot,
      openTabs: Array.isArray(body.openTabs) ? body.openTabs : undefined,
      activeFile: body.activeFile,
      selectedModelId: typeof body.selectedModelId === "string" ? body.selectedModelId : undefined,
    });
    const active = resolveActiveSessionRoot();
    res.json({
      session: {
        activeRoot: updated.activeRoot,
        displayName: displayName || active.name,
        fullPath: active.fullPath,
        openTabs: updated.openTabs,
        activeFile: updated.activeFile,
        selectedModelId: updated.selectedModelId,
        recentRoots: updated.recentRoots,
        updatedAt: updated.updatedAt,
      },
    });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.get("/api/fs/browse", (req: Request, res: Response) => {
  try {
    const active = resolveActiveSessionRoot();
    const rawDir = typeof req.query.dir === "string" ? req.query.dir.trim() : "";
    const defaultStartDir = path.isAbsolute(active.key)
      ? path.dirname(active.fullPath)
      : WORKSPACE_ROOT;
    const requested = rawDir ? expandHomePath(rawDir) : defaultStartDir;
    let targetDir = path.resolve(requested);

    if (fs.existsSync(targetDir) && fs.statSync(targetDir).isFile()) {
      targetDir = path.dirname(targetDir);
    }

    if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
      res.status(404).json({ error: `Directory does not exist: ${targetDir}` });
      return;
    }

    const baseName = path.basename(targetDir);
    if (BLOCKED_BROWSE_NAMES.has(baseName) || BLOCKED_HIDDEN_DIRS.has(baseName)) {
      res.status(403).json({ error: `Browsing protected directory '${targetDir}' is not allowed.` });
      return;
    }

    const entries = fs.readdirSync(targetDir, { withFileTypes: true });
    const folders = entries
      .filter((e) => {
        if (!e.isDirectory()) return false;
        if (e.name.startsWith(".")) return false;
        if (DEFAULT_IGNORES.has(e.name) || BLOCKED_BROWSE_NAMES.has(e.name)) return false;
        const candidate = path.join(targetDir, e.name);
        if (targetDir === WORKSPACE_ROOT && PROTECTED_ROOTS.has(e.name)) return false;
        return candidate !== WORKSPACE_ROOT;
      })
      .map((e) => {
        const full = path.join(targetDir, e.name);
        const key = full.startsWith(WORKSPACE_ROOT + path.sep)
          ? path.relative(WORKSPACE_ROOT, full).split(path.sep).join("/")
          : full;
        return { name: e.name, path: full, key };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const files =
      targetDir === WORKSPACE_ROOT
        ? []
        : entries
            .filter((e) => {
              if (!e.isFile()) return false;
              if (e.name.startsWith(".") || DEFAULT_IGNORES.has(e.name)) return false;
              if (e.name.endsWith(".pem") || e.name === "id_rsa" || e.name === "id_ed25519") return false;
              return true;
            })
            .map((e) => {
              const full = path.join(targetDir, e.name);
              const rootKey = targetDir.startsWith(WORKSPACE_ROOT + path.sep)
                ? path.relative(WORKSPACE_ROOT, targetDir).split(path.sep).join("/")
                : targetDir;
              return { name: e.name, path: full, rootKey, filePath: e.name };
            })
            .sort((a, b) => a.name.localeCompare(b.name));

    const parentCandidate = path.dirname(targetDir);
    const parentDir = parentCandidate !== targetDir ? parentCandidate : null;

    const recentFolders = sessionStore
      .get()
      .recentRoots.map((rootKey) => {
        try {
          const resolved = resolveWorkspaceFolder(rootKey);
          if (!fs.existsSync(resolved.fullPath) || !fs.statSync(resolved.fullPath).isDirectory()) return null;
          return {
            key: resolved.key,
            name: resolved.name,
            fullPath: resolved.fullPath,
            isWorkspace: !path.isAbsolute(resolved.key),
          };
        } catch {
          return null;
        }
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    res.json({
      currentDir: targetDir,
      parentDir,
      homeDir: os.homedir(),
      workspaceRoot: WORKSPACE_ROOT,
      folders,
      files,
      recentFolders,
    });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/fs/open-path", (req: Request, res: Response) => {
  try {
    const rawInput = expandHomePath(String((req.body as { path?: string })?.path || ""));
    if (!rawInput || rawInput === ".") {
      res.status(400).json({ error: "Enter a folder or file path." });
      return;
    }
    const segments = rawInput.split(/[\\/]/);
    if (segments.includes("..")) {
      res.status(400).json({ error: "Parent directory traversal ('..') is not allowed." });
      return;
    }

    const candidate = path.isAbsolute(rawInput)
      ? path.resolve(rawInput)
      : path.resolve(WORKSPACE_ROOT, rawInput.replace(/^\/+|\/+$/g, ""));

    if (!fs.existsSync(candidate)) {
      res.status(404).json({ error: `Path does not exist: ${rawInput}` });
      return;
    }

    const stat = fs.statSync(candidate);
    if (stat.isFile()) {
      const parentDir = path.dirname(candidate);
      if (parentDir === WORKSPACE_ROOT) {
        res.status(400).json({
          error: "Files in the Veriq IDE root cannot be opened as a project. Open a folder such as 'demo_repo' or a file in another folder.",
        });
        return;
      }
      const resolved = resolveWorkspaceFolder(parentDir);
      const fileRel = path.basename(candidate);
      resolveSafeChildPath(resolved.fullPath, fileRel);
      res.json({ root: resolved.key, displayName: resolved.name, file: fileRel });
      return;
    }

    if (stat.isDirectory()) {
      const resolved = resolveWorkspaceFolder(rawInput);
      res.json({ root: resolved.key, displayName: resolved.name, file: null });
      return;
    }

    res.status(400).json({ error: `Unsupported path type: ${rawInput}` });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

// Workspace & Filesystem APIs
app.get("/api/workspace/folders", (_req: Request, res: Response) => {
  try {
    res.json({ folders: listWorkspaceFolders() });
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/workspace/folders", (req: Request, res: Response) => {
  try {
    const name = String((req.body as { name?: string })?.name || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(name)) {
      res.status(400).json({ error: "Folder name must contain only letters, numbers, dashes, or underscores." });
      return;
    }
    const { fullPath } = resolveWorkspaceFolder(name);
    fs.mkdirSync(fullPath, { recursive: true });
    res.json({ name, folders: listWorkspaceFolders() });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/workspace/scaffold", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { name?: string; template?: ProjectTemplate };
    const name = String(body.name || "").trim();
    const template = body.template;
    if (template !== "cpp" && template !== "python" && template !== "react") {
      res.status(400).json({ error: "Template must be 'cpp', 'python', or 'react'." });
      return;
    }
    const projectDir = scaffoldProject(WORKSPACE_ROOT, name, template);
    res.json({
      name,
      template,
      folders: listWorkspaceFolders(),
      targets: loadProjectTargets(projectDir),
    });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

// Toolchain & Path Settings
app.get("/api/settings", (_req: Request, res: Response) => {
  res.json(settingsStore.get());
});

app.put("/api/settings", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { toolchain?: Record<string, unknown>; envVars?: unknown };
    const updated = settingsStore.updateSettings({
      toolchain: body.toolchain,
      envVars: body.envVars,
    });
    syncDesktopEnvFile();
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

// CMake, Compiler, Custom Targets & Sandboxed Workspace Terminal
app.get("/api/build/targets", (req: Request, res: Response) => {
  try {
    const rootParam = typeof req.query.root === "string" ? req.query.root : "demo_repo";
    const { fullPath } = resolveWorkspaceFolder(rootParam);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: "Project folder not found." });
      return;
    }
    res.json({ targets: loadProjectTargets(fullPath) });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.put("/api/build/targets", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string; targets?: BuildTarget[] };
    const { fullPath } = resolveWorkspaceFolder(body.root || "demo_repo");
    const saved = saveProjectTargets(fullPath, Array.isArray(body.targets) ? body.targets : []);
    res.json({ targets: saved });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/build/compile", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string; targetId?: string };
    const { fullPath } = resolveWorkspaceFolder(body.root || "demo_repo");
    const cfg = settingsStore.get();
    const result = await buildProjectTarget(fullPath, String(body.targetId || ""), cfg.toolchain, cfg.envVars);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/build/run", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string; targetId?: string };
    const { fullPath } = resolveWorkspaceFolder(body.root || "demo_repo");
    const cfg = settingsStore.get();
    const result = await runProjectTarget(fullPath, String(body.targetId || ""), cfg.toolchain, cfg.envVars);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.get("/api/terminal/info", (req: Request, res: Response) => {
  try {
    const rootParam = typeof req.query.root === "string" ? req.query.root : "demo_repo";
    const sessionId = typeof req.query.sessionId === "string" ? req.query.sessionId : rootParam;
    const { fullPath } = resolveWorkspaceFolder(rootParam);
    res.json(getDeviceTerminalMeta(fullPath, sessionId));
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/terminal/shell", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string; sessionId?: string; shell?: string };
    const rootName = body.root || "demo_repo";
    const { fullPath } = resolveWorkspaceFolder(rootName);
    const sessionId = body.sessionId || rootName;
    if (typeof body.shell === "string" && body.shell.trim()) {
      setTerminalSessionShell(fullPath, sessionId, body.shell.trim());
    }
    res.json(getDeviceTerminalMeta(fullPath, sessionId));
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/terminal/exec", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string; command?: string; sessionId?: string; shell?: string };
    const rootName = body.root || "demo_repo";
    const { fullPath } = resolveWorkspaceFolder(rootName);
    const cfg = settingsStore.get();
    const result = await runWorkspaceTerminalCommand(
      fullPath,
      String(body.command || ""),
      cfg.toolchain,
      body.sessionId || rootName,
      cfg.envVars,
      typeof body.shell === "string" && body.shell.trim() ? body.shell.trim() : undefined
    );
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

// Git Source Control APIs
app.get("/api/git/status", async (req: Request, res: Response) => {
  try {
    const rootParam = typeof req.query.root === "string" ? req.query.root : "demo_repo";
    const { fullPath } = resolveWorkspaceFolder(rootParam);
    const status = await getGitStatus(fullPath);
    res.json(status);
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.get("/api/git/diff", async (req: Request, res: Response) => {
  try {
    const rootParam = typeof req.query.root === "string" ? req.query.root : "demo_repo";
    const fileParam = typeof req.query.path === "string" ? req.query.path : "";
    const staged = req.query.staged === "1" || req.query.staged === "true";
    const { fullPath } = resolveWorkspaceFolder(rootParam);
    const result = await getGitDiff(fullPath, fileParam, staged);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/git/stage", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string; path?: string };
    const { fullPath } = resolveWorkspaceFolder(body.root || "demo_repo");
    await gitStageFile(fullPath, body.path);
    res.json(await getGitStatus(fullPath));
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/git/unstage", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string; path?: string };
    const { fullPath } = resolveWorkspaceFolder(body.root || "demo_repo");
    await gitUnstageFile(fullPath, body.path);
    res.json(await getGitStatus(fullPath));
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/git/discard", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string; path?: string };
    const { fullPath } = resolveWorkspaceFolder(body.root || "demo_repo");
    if (!body.path) throw new Error("File path is required.");
    await gitDiscardFile(fullPath, body.path);
    res.json(await getGitStatus(fullPath));
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/git/commit", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string; message?: string };
    const { fullPath } = resolveWorkspaceFolder(body.root || "demo_repo");
    const result = await gitCommit(fullPath, String(body.message || ""));
    const status = await getGitStatus(fullPath);
    res.json({ ...status, output: result.output });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/git/init", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string };
    const { fullPath } = resolveWorkspaceFolder(body.root || "demo_repo");
    const result = await gitInitRepo(fullPath);
    const status = await getGitStatus(fullPath);
    res.json({ ...status, output: result.output });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/git/pull", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string };
    const { fullPath } = resolveWorkspaceFolder(body.root || "demo_repo");
    const result = await gitPullRepo(fullPath);
    const status = await getGitStatus(fullPath);
    res.json({ ...status, output: result.output });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/git/push", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string };
    const { fullPath } = resolveWorkspaceFolder(body.root || "demo_repo");
    const result = await gitPushRepo(fullPath);
    const status = await getGitStatus(fullPath);
    res.json({ ...status, output: result.output });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.get("/api/fs/tree", (req: Request, res: Response) => {
  try {
    const rootParam = typeof req.query.root === "string" ? req.query.root : resolveActiveSessionRoot().key;
    const activate = req.query.activate === "1" || req.query.activate === "true";
    const { name, key, fullPath } = resolveWorkspaceFolder(rootParam);
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isDirectory()) {
      res.status(404).json({ error: `Folder '${name}' does not exist.` });
      return;
    }
    if (activate) {
      sessionStore.setActiveWorkspace(key);
    }
    res.json({
      root: key,
      displayName: name,
      fullPath,
      cachedReport: sessionStore.getReport(key),
      tree: buildDirectoryTree(fullPath, fullPath),
    });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

function extractWorkspaceSymbols(dirPath: string, rootPath: string) {
  const symbols: Array<{ name: string; kind: string; file: string; line: number; detail: string }> = [];
  const walk = (current: string) => {
    if (symbols.length >= 500) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (symbols.length >= 500) return;
      if (entry.name.startsWith(".") || DEFAULT_IGNORES.has(entry.name)) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        try {
          if (fs.statSync(full).size > 300 * 1024) continue;
          const content = fs.readFileSync(full, "utf-8");
          const rel = path.relative(rootPath, full).split(path.sep).join("/");
          const lines = content.split(/\r?\n/);
          lines.forEach((line, idx) => {
            if (symbols.length >= 500) return;
            const pyFn = line.match(/^\s*(?:async\s+)?def\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^)]*)\)/);
            if (pyFn) {
              symbols.push({ name: pyFn[1], kind: "function", file: rel, line: idx + 1, detail: `def ${pyFn[1]}(${pyFn[2]})` });
              return;
            }
            const pyCls = line.match(/^\s*class\s+([a-zA-Z_][a-zA-Z0-9_]*)/);
            if (pyCls) {
              symbols.push({ name: pyCls[1], kind: "class", file: rel, line: idx + 1, detail: `class ${pyCls[1]}` });
              return;
            }
            const jsFn = line.match(/^\s*(?:export\s+)?(?:async\s+)?function\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(([^)]*)\)/);
            if (jsFn) {
              symbols.push({ name: jsFn[1], kind: "function", file: rel, line: idx + 1, detail: `function ${jsFn[1]}(${jsFn[2]})` });
              return;
            }
            const jsConst = line.match(/^\s*(?:export\s+)?(?:const|let|interface|type|class)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/);
            if (jsConst) {
              symbols.push({ name: jsConst[1], kind: "variable", file: rel, line: idx + 1, detail: line.trim().slice(0, 80) });
              return;
            }
            const cppFn = line.match(/^\s*(?:[\w:*&<>]+\s+)+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(([^;)]*)\)\s*\{/);
            if (cppFn && !["if", "for", "while", "switch", "catch"].includes(cppFn[1])) {
              symbols.push({ name: cppFn[1], kind: "function", file: rel, line: idx + 1, detail: `${cppFn[1]}(${cppFn[2]})` });
            }
          });
        } catch {
          // skip unreadable
        }
      }
    }
  };
  walk(dirPath);
  return symbols;
}

app.get("/api/fs/search", (req: Request, res: Response) => {
  try {
    const rootParam = typeof req.query.root === "string" ? req.query.root : "demo_repo";
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!q) {
      res.json({ results: [] });
      return;
    }
    const { fullPath } = resolveWorkspaceFolder(rootParam);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: "Folder does not exist." });
      return;
    }
    res.json({ results: searchFolderFiles(fullPath, fullPath, q) });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.get("/api/fs/symbols", (req: Request, res: Response) => {
  try {
    const rootParam = typeof req.query.root === "string" ? req.query.root : "demo_repo";
    const { fullPath } = resolveWorkspaceFolder(rootParam);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: "Folder does not exist." });
      return;
    }
    res.json({ symbols: extractWorkspaceSymbols(fullPath, fullPath) });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.get("/api/fs/file", (req: Request, res: Response) => {
  try {
    const rootParam = typeof req.query.root === "string" ? req.query.root : "demo_repo";
    const fileParam = typeof req.query.path === "string" ? req.query.path : "";
    const { fullPath } = resolveWorkspaceFolder(rootParam);
    const targetFile = resolveSafeChildPath(fullPath, fileParam);
    if (!fs.existsSync(targetFile) || !fs.statSync(targetFile).isFile()) {
      res.status(404).json({ error: `File not found: ${fileParam}` });
      return;
    }
    const content = fs.readFileSync(targetFile, "utf-8");
    res.json({ path: fileParam, content });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/fs/file", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string; path?: string; content?: string };
    const resolved = resolveWorkspaceFolder(body.root || "demo_repo");
    const targetFile = resolveSafeChildPath(resolved.fullPath, String(body.path || ""));
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, String(body.content ?? ""), "utf-8");
    sessionStore.invalidateReport(resolved.key);
    res.json({ ok: true, path: body.path });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/fs/folder", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string; path?: string };
    const { fullPath } = resolveWorkspaceFolder(body.root || "demo_repo");
    const targetDir = resolveSafeChildPath(fullPath, String(body.path || ""));
    fs.mkdirSync(targetDir, { recursive: true });
    res.json({ ok: true, path: body.path });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/fs/rename", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string; oldPath?: string; newPath?: string };
    const resolved = resolveWorkspaceFolder(body.root || "demo_repo");
    const srcPath = resolveSafeChildPath(resolved.fullPath, String(body.oldPath || ""));
    const destPath = resolveSafeChildPath(resolved.fullPath, String(body.newPath || ""));
    if (!fs.existsSync(srcPath)) {
      res.status(404).json({ error: "Source path not found." });
      return;
    }
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.renameSync(srcPath, destPath);
    sessionStore.invalidateReport(resolved.key);
    res.json({ ok: true, oldPath: body.oldPath, newPath: body.newPath });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.delete("/api/fs/entry", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as { root?: string; path?: string };
    const resolved = resolveWorkspaceFolder(body.root || "demo_repo");
    const targetPath = resolveSafeChildPath(resolved.fullPath, String(body.path || ""));
    if (!fs.existsSync(targetPath)) {
      res.status(404).json({ error: "Path not found." });
      return;
    }
    fs.rmSync(targetPath, { recursive: true, force: true });
    sessionStore.invalidateReport(resolved.key);
    res.json({ ok: true, path: body.path });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

// Model Registry APIs (secrets read server-side from process.env only)
app.get("/api/models", (_req: Request, res: Response) => {
  syncDesktopEnvFile();
  res.json({
    models: modelRegistry.list(),
    envStatus: modelRegistry.getEnvStatus(),
  });
});

app.post("/api/models", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as {
      name?: string;
      role?: string;
      providerType?: ModelProviderType;
      modelId?: string;
      baseUrl?: string;
      envKeyVar?: string;
      temperature?: number;
      systemInstructions?: string;
    };
    const allowedTypes: ModelProviderType[] = ["mock", "gemini", "claude", "ollama", "openai-compatible"];
    if (!body.providerType || !allowedTypes.includes(body.providerType)) {
      res.status(400).json({ error: "Invalid provider type." });
      return;
    }
    const created = modelRegistry.add({
      name: String(body.name || ""),
      role: body.role,
      providerType: body.providerType,
      modelId: String(body.modelId || ""),
      baseUrl: body.baseUrl,
      envKeyVar: body.envKeyVar,
      temperature: typeof body.temperature === "number" ? body.temperature : 0.1,
      systemInstructions: body.systemInstructions,
    });
    res.json({ model: created, models: modelRegistry.list(), envStatus: modelRegistry.getEnvStatus() });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.patch("/api/models/:id", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as {
      name?: string;
      role?: string;
      modelId?: string;
      baseUrl?: string;
      envKeyVar?: string;
      temperature?: number;
      systemInstructions?: string;
    };
    const updated = modelRegistry.update(String(req.params.id || ""), body);
    if (!updated) {
      res.status(404).json({ error: "Agent / model profile not found." });
      return;
    }
    res.json({ model: updated, models: modelRegistry.list(), envStatus: modelRegistry.getEnvStatus() });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.delete("/api/models/:id", (req: Request, res: Response) => {
  const removed = modelRegistry.remove(String(req.params.id || ""));
  if (!removed) {
    res.status(400).json({ error: "Cannot delete built-in or missing model." });
    return;
  }
  res.json({ models: modelRegistry.list(), envStatus: modelRegistry.getEnvStatus() });
});

function validateLlmEndpointUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    const host = u.hostname.toLowerCase();
    if (host === "169.254.169.254" || host === "metadata.google.internal") return null;
    return u.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

async function parseUpstreamJson<T = Record<string, unknown>>(resp: globalThis.Response, label: string): Promise<T> {
  const text = await resp.text();
  const trimmed = text.trim();
  if (!trimmed) return {} as T;
  if (trimmed.startsWith("<")) {
    throw new Error(`${label} returned HTML instead of JSON (HTTP ${resp.status}). Check the endpoint URL or server status.`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`${label} returned invalid JSON (HTTP ${resp.status}).`);
  }
}

app.get("/api/models/discover-local", async (req: Request, res: Response) => {
  const customUrlRaw = typeof req.query.customUrl === "string" ? req.query.customUrl.trim() : "";
  const customUrl = customUrlRaw ? validateLlmEndpointUrl(customUrlRaw) : null;
  if (customUrlRaw && !customUrl) {
    res.status(400).json({ error: "Invalid custom endpoint URL. Must start with http:// or https://." });
    return;
  }

  const ollamaCandidates = new Set<string>([
    process.env.OLLAMA_HOST ? process.env.OLLAMA_HOST.replace(/\/+$/, "") : "",
    "http://localhost:11434",
    "http://127.0.0.1:11434",
  ].filter(Boolean));

  const openaiCandidates = new Set<string>([
    process.env.OPENAI_BASE_URL ? process.env.OPENAI_BASE_URL.replace(/\/+$/, "") : "",
    "http://localhost:1234/v1",
    "http://localhost:8000/v1",
    "http://localhost:8080/v1",
  ].filter((u) => Boolean(u) && !u.includes("api.openai.com")));

  if (customUrl) {
    if (customUrl.endsWith("/v1")) {
      openaiCandidates.add(customUrl);
    } else {
      ollamaCandidates.add(customUrl);
      openaiCandidates.add(`${customUrl}/v1`);
    }
  }

  const servers: Array<{
    kind: "ollama" | "openai-compatible";
    label: string;
    baseUrl: string;
    online: boolean;
    models: Array<{ id: string; label: string; size?: string }>;
  }> = [];

  const probeOllama = async (baseUrl: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1600);
    try {
      const resp = await fetch(`${baseUrl}/api/tags`, { signal: controller.signal });
      if (!resp.ok) return;
      const data = await parseUpstreamJson<{
        models?: Array<{ name?: string; model?: string; size?: number; details?: { parameter_size?: string } }>;
      }>(resp, "Ollama");
      const models = (data.models || [])
        .map((m) => {
          const id = m.name || m.model || "";
          const param = m.details?.parameter_size ? ` (${m.details.parameter_size})` : "";
          const gb = typeof m.size === "number" && m.size > 0 ? ` · ${(m.size / 1e9).toFixed(1)} GB` : "";
          return { id, label: `${id}${param}`, size: gb.replace(/^ · /, "") };
        })
        .filter((m) => m.id);
      servers.push({
        kind: "ollama",
        label: "Ollama",
        baseUrl,
        online: true,
        models,
      });
    } catch {
      // Offline or unreachable
    } finally {
      clearTimeout(timer);
    }
  };

  const probeOpenAiCompat = async (baseUrl: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1600);
    try {
      const resp = await fetch(`${baseUrl}/models`, { signal: controller.signal });
      if (!resp.ok) return;
      const data = await parseUpstreamJson<{ data?: Array<{ id?: string }> }>(resp, "OpenAI-compatible server");
      const models = (data.data || [])
        .map((m) => ({ id: m.id || "", label: m.id || "" }))
        .filter((m) => m.id);
      servers.push({
        kind: "openai-compatible",
        label: baseUrl.includes(":1234") ? "LM Studio" : "Local OpenAI-Compatible",
        baseUrl,
        online: true,
        models,
      });
    } catch {
      // Offline or unreachable
    } finally {
      clearTimeout(timer);
    }
  };

  await Promise.all([
    ...Array.from(ollamaCandidates).map((u) => probeOllama(u)),
    ...Array.from(openaiCandidates).map((u) => probeOpenAiCompat(u)),
  ]);

  res.json({
    servers,
    scannedAt: new Date().toISOString(),
  });
});

app.get("/api/models/nvidia-catalog", async (_req: Request, res: Response) => {
  syncDesktopEnvFile();
  const fallback = [
    "nvidia/nemotron-3.5-super-vl-120b-a12b",
    "nvidia/nemotron-3-ultra-550b-a55b",
    "nvidia/nemotron-3.5-lightning-30b-a3b",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
    "nvidia/nemotron-3.5-bolt-e4b",
    "mistralai/mistral-large-4-1t-a52b",
    "moonshotai/kimi-k3.1-pro",
    "z-ai/glm-5.3-flash",
    "minimaxai/minimax-m3.1-flash",
    "bigcode/starcoder2-15b",
    "google/gemma-3-12b-it",
    "qwen/qwen3-coder-480b-a35b-instruct",
    "deepseek-ai/deepseek-v4-flash",
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const headers: Record<string, string> = {};
    if (process.env.NVIDIA_API_KEY) {
      headers.Authorization = `Bearer ${process.env.NVIDIA_API_KEY}`;
    }
    const resp = await fetch("https://integrate.api.nvidia.com/v1/models", {
      headers,
      signal: controller.signal,
    });
    if (!resp.ok) {
      res.json({ ok: false, source: "fallback", models: fallback });
      return;
    }
    const data = (await resp.json()) as { data?: Array<{ id?: string }> };
    const excludePattern = /(embed|safety|guard|clip|detector|translate|pii|cosmos|ising|rerank|bge-|nvclip)/i;
    const liveIds = (data.data || [])
      .map((m) => String(m.id || "").trim())
      .filter((id) => id.length > 0 && !excludePattern.test(id));
    const priority = (id: string): number => {
      if (/coder|starcoder|nemotron-3\.5-super|nemotron-3-ultra|deepseek|qwen3|mistral-large|kimi/i.test(id)) return 0;
      if (/nemotron/i.test(id)) return 1;
      return 2;
    };
    liveIds.sort((a, b) => priority(a) - priority(b) || a.localeCompare(b));
    const merged = Array.from(new Set([...liveIds, ...fallback]));
    res.json({
      ok: true,
      source: "live",
      liveCount: liveIds.length,
      models: merged,
    });
  } catch {
    res.json({ ok: false, source: "fallback", models: fallback });
  } finally {
    clearTimeout(timer);
  }
});

app.post("/api/models/use-local", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as {
      providerType?: "ollama" | "openai-compatible";
      modelId?: string;
      baseUrl?: string;
      name?: string;
    };
    if (body.providerType !== "ollama" && body.providerType !== "openai-compatible") {
      res.status(400).json({ error: "Provider type must be 'ollama' or 'openai-compatible'." });
      return;
    }
    const cleanUrl = validateLlmEndpointUrl(String(body.baseUrl || ""));
    if (!cleanUrl) {
      res.status(400).json({ error: "Invalid base URL." });
      return;
    }
    const model = modelRegistry.upsertLocalModel({
      providerType: body.providerType,
      modelId: String(body.modelId || ""),
      baseUrl: cleanUrl,
      name: body.name,
    });
    res.json({ model, models: modelRegistry.list(), envStatus: modelRegistry.getEnvStatus() });
  } catch (err) {
    res.status(400).json({ error: String(err) });
  }
});

app.post("/api/models/:id/test", async (req: Request, res: Response) => {
  syncDesktopEnvFile();
  const profile = modelRegistry.get(String(req.params.id || ""));
  if (!profile) {
    res.status(404).json({ ok: false, message: "Model profile not found." });
    return;
  }

  const start = Date.now();

  if (profile.providerType === "mock") {
    res.json({
      ok: true,
      reply: "OK",
      latencyMs: Date.now() - start,
      message: 'Confirmed — Local Rule Evaluator replied: "OK".',
    });
    return;
  }

  if (profile.providerType === "gemini") {
    const envKey = profile.envKeyVar ? process.env[profile.envKeyVar] : process.env.GEMINI_API_KEY;
    const provider = new GeminiProvider(envKey, profile.modelId);
    const result = await provider.testConnection();
    res.json(result);
    return;
  }

  if (profile.providerType === "claude") {
    const apiKey = profile.envKeyVar ? process.env[profile.envKeyVar] : process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      res.json({
        ok: false,
        message: `${profile.envKeyVar || "ANTHROPIC_API_KEY"} is not set in server environment.`,
      });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: profile.modelId,
          max_tokens: 16,
          temperature: 0,
          messages: [{ role: "user", content: "Reply with the single word OK." }],
        }),
        signal: controller.signal,
      });
      const latencyMs = Date.now() - start;
      if (!resp.ok) {
        const errText = await resp.text();
        res.json({
          ok: false,
          latencyMs,
          message: `Claude API error (HTTP ${resp.status}): ${errText.slice(0, 180)}`,
        });
        return;
      }
      const data = await parseUpstreamJson<{ content?: Array<{ type?: string; text?: string }> }>(resp, "Claude API");
      const reply = (data.content || [])
        .filter((b) => b.type === "text")
        .map((b) => b.text || "")
        .join("")
        .trim();
      res.json({
        ok: Boolean(reply),
        reply: reply.slice(0, 80),
        latencyMs,
        message: reply
          ? `Confirmed (${latencyMs}ms) — ${profile.modelId} replied: "${reply.slice(0, 60)}"`
          : `${profile.modelId} returned an empty reply.`,
      });
    } catch (err) {
      res.json({
        ok: false,
        latencyMs: Date.now() - start,
        message: `Claude request failed: ${String(err)}`,
      });
    } finally {
      clearTimeout(timer);
    }
    return;
  }

  if (profile.providerType === "ollama") {
    const base = (profile.baseUrl || "http://localhost:11434").replace(/\/+$/, "");
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = profile.envKeyVar ? process.env[profile.envKeyVar] : undefined;
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const resp = await fetch(`${base}/api/generate`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: profile.modelId,
          prompt: "Reply with the single word OK.",
          stream: false,
          options: { num_predict: 12, temperature: 0 },
        }),
        signal: controller.signal,
      });
      const latencyMs = Date.now() - start;
      if (!resp.ok) {
        const errText = await resp.text();
        res.json({
          ok: false,
          latencyMs,
          message: `Ollama error (HTTP ${resp.status}): ${errText.slice(0, 180)}`,
        });
        return;
      }
      const data = await parseUpstreamJson<{ response?: string }>(resp, "Ollama");
      const reply = (data.response || "").trim();
      res.json({
        ok: Boolean(reply),
        reply: reply.slice(0, 80),
        latencyMs,
        message: reply
          ? `Confirmed (${latencyMs}ms) — ${profile.modelId} replied: "${reply.slice(0, 60)}"`
          : `Ollama (${profile.modelId}) returned an empty reply.`,
      });
    } catch (err) {
      res.json({
        ok: false,
        latencyMs: Date.now() - start,
        message: `Unreachable (${base}): ${String(err)}`,
      });
    } finally {
      clearTimeout(timer);
    }
    return;
  }

  // OpenAI-compatible (OpenAI, LM Studio, vLLM, etc.)
  const base = (profile.baseUrl || "http://localhost:1234/v1").replace(/\/+$/, "");
  const endpoint = base.endsWith("/chat/completions") ? base : `${base}/chat/completions`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = profile.envKeyVar ? process.env[profile.envKeyVar] : undefined;
  if (token) headers.Authorization = `Bearer ${token}`;

  if ((base.includes("api.openai.com") || base.includes("integrate.api.nvidia.com")) && !token) {
    const fallbackVar = base.includes("integrate.api.nvidia.com") ? "NVIDIA_API_KEY" : "OPENAI_API_KEY";
    res.json({
      ok: false,
      message: `${profile.envKeyVar || fallbackVar} is not set in server environment.`,
    });
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const resp = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: profile.modelId,
        max_tokens: 16,
        temperature: 0,
        messages: [{ role: "user", content: "Reply with the single word OK." }],
      }),
      signal: controller.signal,
    });
    const latencyMs = Date.now() - start;
    if (!resp.ok) {
      const errText = await resp.text();
      res.json({
        ok: false,
        latencyMs,
        message: `Endpoint error (HTTP ${resp.status}): ${errText.slice(0, 180)}`,
      });
      return;
    }
    const data = await parseUpstreamJson<{
      choices?: Array<{ message?: { content?: string } }>;
    }>(resp, "OpenAI-compatible endpoint");
    const reply = (data.choices?.[0]?.message?.content || "").trim();
    res.json({
      ok: Boolean(reply),
      reply: reply.slice(0, 80),
      latencyMs,
      message: reply
        ? `Confirmed (${latencyMs}ms) — ${profile.modelId} replied: "${reply.slice(0, 60)}"`
        : `${profile.modelId} returned an empty reply.`,
    });
  } catch (err) {
    res.json({
      ok: false,
      latencyMs: Date.now() - start,
      message: `Unreachable (${base}): ${String(err)}`,
    });
  } finally {
    clearTimeout(timer);
  }
});

// Extensions Registry & Open VSX Open-Source Marketplace APIs
app.get("/api/extensions", (_req: Request, res: Response) => {
  res.json({ extensions: extensionRegistry.list() });
});

app.get("/api/extensions/marketplace", async (req: Request, res: Response) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const query = q || "python";
  const url = `https://open-vsx.org/api/-/search?query=${encodeURIComponent(query)}&size=18&sortBy=downloadCount&sortOrder=desc`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) {
      res.status(502).json({ error: `Open VSX returned HTTP ${resp.status}` });
      return;
    }
    const data = await parseUpstreamJson<{
      extensions?: Array<{
        namespace?: string;
        name?: string;
        displayName?: string;
        version?: string;
        description?: string;
        downloadCount?: number;
        verified?: boolean;
        url?: string;
      }>;
    }>(resp, "Open VSX");

    const installedIds = new Set(extensionRegistry.list().map((e) => e.id));
    const items = (data.extensions || []).map((item) => {
      const id = `${item.namespace}.${item.name}`;
      return {
        id,
        namespace: item.namespace || "",
        name: item.name || "",
        displayName: item.displayName || item.name || "",
        version: item.version || "latest",
        description: item.description || "",
        downloadCount: item.downloadCount || 0,
        verified: Boolean(item.verified),
        installed: installedIds.has(id),
      };
    });

    res.json({ results: items });
  } catch (err) {
    res.status(502).json({ error: `Failed to reach Open VSX registry: ${String(err)}` });
  } finally {
    clearTimeout(timer);
  }
});

function stripJsonc(input: string): string {
  let out = "";
  let inString = false;
  let escape = false;
  let inLineComment = false;
  let inBlockComment = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1];
    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        out += ch;
      }
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inString) {
      out += ch;
      if (escape) {
        escape = false;
      } else if (ch === "\\") {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === "/" && next === "/") {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i++;
      continue;
    }
    out += ch;
  }
  return out.replace(/,\s*([\]}])/g, "$1");
}

function extractVsixEntryText(zipBuffer: Buffer, relPath: string): string | null {
  const normalizedTarget = `extension/${relPath.replace(/^\.?\//, "")}`.toLowerCase();
  // Locate End of Central Directory (0x06054b50) scanning backwards
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuffer.length - 65558);
  for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return null;

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  let cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

  for (let i = 0; i < totalEntries; i++) {
    if (cdOffset + 46 > zipBuffer.length || zipBuffer.readUInt32LE(cdOffset) !== 0x02014b50) break;
    const method = zipBuffer.readUInt16LE(cdOffset + 10);
    const compressedSize = zipBuffer.readUInt32LE(cdOffset + 20);
    const nameLen = zipBuffer.readUInt16LE(cdOffset + 28);
    const extraLen = zipBuffer.readUInt16LE(cdOffset + 30);
    const commentLen = zipBuffer.readUInt16LE(cdOffset + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cdOffset + 42);
    const entryName = zipBuffer.subarray(cdOffset + 46, cdOffset + 46 + nameLen).toString("utf-8").toLowerCase();

    if (entryName === normalizedTarget || entryName.endsWith("/" + relPath.replace(/^\.?\//, "").toLowerCase())) {
      if (zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) return null;
      const lfhNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
      const lfhExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
      const compressed = zipBuffer.subarray(dataStart, dataStart + compressedSize);
      if (method === 0) return compressed.toString("utf-8");
      if (method === 8) return zlib.inflateRawSync(compressed).toString("utf-8");
      return null;
    }
    cdOffset += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

app.post("/api/extensions/install-openvsx", async (req: Request, res: Response) => {
  const body = (req.body || {}) as { namespace?: string; name?: string };
  const namespace = String(body.namespace || "").trim();
  const name = String(body.name || "").trim();
  if (!/^[a-zA-Z0-9_-]+$/.test(namespace) || !/^[a-zA-Z0-9_.-]+$/.test(name)) {
    res.status(400).json({ error: "Invalid Open VSX extension identifier." });
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const metaResp = await fetch(`https://open-vsx.org/api/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}`, {
      signal: controller.signal,
    });
    if (!metaResp.ok) {
      res.status(metaResp.status).json({ error: `Extension not found on Open VSX (${namespace}.${name}).` });
      return;
    }

    const meta = await parseUpstreamJson<{
      displayName?: string;
      version?: string;
      description?: string;
      license?: string;
      repository?: string;
      categories?: string[];
      tags?: string[];
      files?: { manifest?: string; download?: string };
    }>(metaResp, "Open VSX");

    let languages: string[] = [];
    let themeData:
      | {
          id: string;
          label: string;
          base: "vs-dark" | "vs";
          colors: Record<string, string>;
          rules: Array<{ token: string; foreground?: string; background?: string; fontStyle?: string }>;
        }
      | undefined;

    if (meta.files?.manifest) {
      try {
        const manResp = await fetch(meta.files.manifest, { signal: controller.signal });
        if (manResp.ok) {
          const manifest = await parseUpstreamJson<{
            contributes?: {
              languages?: Array<{ id?: string }>;
              themes?: Array<{ label?: string; uiTheme?: string; path?: string }>;
            };
          }>(manResp, "Open VSX manifest");
          languages = (manifest.contributes?.languages || [])
            .map((l) => l.id || "")
            .filter(Boolean);

          const firstTheme = manifest.contributes?.themes?.[0];
          if (firstTheme && firstTheme.path) {
            let rawThemeText: string | null = null;
            if (meta.files.download) {
              try {
                const vsixResp = await fetch(meta.files.download, { signal: controller.signal });
                if (vsixResp.ok) {
                  const cl = Number(vsixResp.headers.get("content-length") || "0");
                  if (cl <= 8 * 1024 * 1024) {
                    const buf = Buffer.from(await vsixResp.arrayBuffer());
                    rawThemeText = extractVsixEntryText(buf, firstTheme.path);
                  }
                }
              } catch {
                // fallback below
              }
            }
            if (!rawThemeText && meta.version) {
              const cleanThemePath = firstTheme.path.replace(/^\.\//, "");
              const themeUrl = `https://open-vsx.org/api/${encodeURIComponent(namespace)}/${encodeURIComponent(name)}/${encodeURIComponent(meta.version)}/file/${cleanThemePath}`;
              const themeResp = await fetch(themeUrl, { signal: controller.signal });
              if (themeResp.ok) rawThemeText = await themeResp.text();
            }
            if (rawThemeText) {
              try {
                const parsedTheme = JSON.parse(stripJsonc(rawThemeText)) as {
                  colors?: Record<string, string>;
                  tokenColors?: Array<{
                    scope?: string | string[];
                    settings?: { foreground?: string; background?: string; fontStyle?: string };
                  }>;
                };
                const rules: Array<{ token: string; foreground?: string; background?: string; fontStyle?: string }> = [];
                for (const tc of parsedTheme.tokenColors || []) {
                  const scopes = Array.isArray(tc.scope) ? tc.scope : tc.scope ? [tc.scope] : [];
                  for (const s of scopes.slice(0, 3)) {
                    if (tc.settings) {
                      rules.push({
                        token: String(s).split(" ")[0],
                        foreground: tc.settings.foreground?.replace(/^#/, ""),
                        background: tc.settings.background?.replace(/^#/, ""),
                        fontStyle: tc.settings.fontStyle,
                      });
                    }
                  }
                }
                const validColors: Record<string, string> = {};
                for (const [k, v] of Object.entries(parsedTheme.colors || {})) {
                  if (typeof v === "string" && /^#[0-9a-fA-F]{3,8}$/.test(v)) {
                    validColors[k] = v;
                  }
                }
                themeData = {
                  id: `${namespace}-${name}`.toLowerCase().replace(/[^a-z0-9-]/g, "-"),
                  label: firstTheme.label || meta.displayName || name,
                  base: firstTheme.uiTheme === "vs" ? "vs" : "vs-dark",
                  colors: validColors,
                  rules,
                };
              } catch {
                // Skip non-standard theme JSON
              }
            }
          }
        }
      } catch {
        // Manifest optional
      }
    }

    const categories = Array.isArray(meta.categories) ? meta.categories : [];
    const kind = categories.includes("Formatters")
      ? "formatter"
      : categories.includes("Linters")
      ? "analyzer"
      : "marketplace";

    const installed = extensionRegistry.addOpenVsxExtension({
      id: `${namespace}.${name}`,
      name: meta.displayName || name,
      version: meta.version || "1.0.0",
      author: namespace,
      description: meta.description || "Open-source VS Code extension from Open VSX.",
      kind,
      enabled: true,
      builtIn: false,
      source: "open-vsx",
      namespace,
      categories,
      repository: meta.repository,
      license: meta.license,
      languages,
      themeData,
    });

    res.json({ extension: installed, extensions: extensionRegistry.list() });
  } catch (err) {
    res.status(502).json({ error: `Failed to install Open VSX extension: ${String(err)}` });
  } finally {
    clearTimeout(timer);
  }
});

app.patch("/api/extensions/:id", (req: Request, res: Response) => {
  const body = (req.body || {}) as { enabled?: boolean; instructionsMd?: string };
  const extId = String(req.params.id || "");
  let updated = extensionRegistry.get(extId) || null;
  if (!updated) {
    res.status(404).json({ error: "Extension not found." });
    return;
  }
  if (typeof body.enabled === "boolean") {
    updated = extensionRegistry.toggle(extId, body.enabled);
  }
  if (typeof body.instructionsMd === "string") {
    updated = extensionRegistry.updateInstructions(extId, body.instructionsMd);
  }
  res.json({ extension: updated, extensions: extensionRegistry.list() });
});

app.post("/api/extensions", (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as {
      name?: string;
      description?: string;
      extensions?: string[] | string;
      pattern?: string;
      category?: ExtensionRule["category"];
      severity?: ExtensionRule["severity"];
      title?: string;
      explanation?: string;
      suggested_fix?: string;
      instructionsMd?: string;
    };
    const extList = Array.isArray(body.extensions)
      ? body.extensions
      : String(body.extensions || "*")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

    const created = extensionRegistry.addCustom({
      name: String(body.name || ""),
      description: body.description,
      extensions: extList,
      pattern: body.pattern ? String(body.pattern) : undefined,
      category: body.category,
      severity: body.severity,
      title: body.title ? String(body.title) : undefined,
      explanation: body.explanation,
      suggested_fix: body.suggested_fix,
      instructionsMd: body.instructionsMd ? String(body.instructionsMd) : undefined,
    });
    res.json({ extension: created, extensions: extensionRegistry.list() });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.delete("/api/extensions/:id", (req: Request, res: Response) => {
  const removed = extensionRegistry.remove(String(req.params.id || ""));
  if (!removed) {
    res.status(400).json({ error: "Cannot uninstall built-in or missing extension." });
    return;
  }
  res.json({ extensions: extensionRegistry.list() });
});

// Review & Report APIs
app.get("/api/report", async (_req: Request, res: Response) => {
  try {
    const report = await getOrStartInitialReport();
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

app.get("/api/report.md", async (req: Request, res: Response) => {
  try {
    const rootParam = typeof req.query.root === "string" ? req.query.root.trim() : "";
    let report: ReviewReport | null = null;
    if (rootParam) {
      const resolved = resolveWorkspaceFolder(rootParam);
      report =
        sessionStore.getReport(resolved.key) ||
        (latestReport && latestReport.repo_path === resolved.fullPath ? latestReport : null);
    }
    if (!report) {
      report = latestReport || (await getOrStartInitialReport());
    }
    const markdown = MarkdownReporter.render(report);
    res.setHeader("Content-Type", "text/markdown; charset=utf-8");
    res.send(markdown);
  } catch (err) {
    res.status(500).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/review", async (req: Request, res: Response) => {
  syncDesktopEnvFile();
  try {
    const body = (req.body || {}) as {
      path?: string;
      files?: Record<string, string>;
      rootName?: string;
      provider?: string;
      modelId?: string;
      types?: string[];
      noCache?: boolean;
    };
    const report = await runReviewTask({
      targetPath: body.path,
      files: body.files,
      rootName: body.rootName,
      providerName: body.provider,
      modelId: body.modelId,
      types: Array.isArray(body.types) ? body.types : undefined,
      enableCache: !body.noCache,
    });
    const usedExternalModel =
      (body.modelId && body.modelId !== "mock-default") ||
      (body.provider && body.provider.toLowerCase() !== "mock");
    if (usedExternalModel && report.llm_error) {
      res.status(502).json({ error: report.llm_error, report });
      return;
    }
    if (!body.files) {
      try {
        const resolved = resolveWorkspaceFolder(body.path);
        sessionStore.saveReport(resolved.key, report);
      } catch {
        // Ignore if transient root
      }
    }
    res.json(report);
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.post("/api/review/file", async (req: Request, res: Response) => {
  syncDesktopEnvFile();
  try {
    const body = (req.body || {}) as {
      root?: string;
      path?: string;
      content?: string;
      instructionsMd?: string;
      modelId?: string;
    };
    const filePath = String(body.path || "").trim();
    if (!filePath) {
      res.status(400).json({ error: "File path is required." });
      return;
    }
    let content = typeof body.content === "string" ? body.content : undefined;
    let workspaceInstructions = typeof body.instructionsMd === "string" ? body.instructionsMd : "";

    if (body.root) {
      const { fullPath } = resolveWorkspaceFolder(body.root);
      if (content === undefined) {
        const target = resolveSafeChildPath(fullPath, filePath);
        if (!fs.existsSync(target)) {
          res.status(404).json({ error: `File not found: ${filePath}` });
          return;
        }
        content = fs.readFileSync(target, "utf-8");
      }
      if (!workspaceInstructions) {
        const instPath = path.join(fullPath, "instructions.md");
        if (fs.existsSync(instPath)) {
          workspaceInstructions = fs.readFileSync(instPath, "utf-8");
        }
      }
    }

    const filesMap: Record<string, string> = { [filePath]: content || "" };
    if (workspaceInstructions && filePath !== "instructions.md") {
      filesMap["instructions.md"] = workspaceInstructions;
    }

    const report = await executeReview({
      files: filesMap,
      rootName: body.root || "live-file",
      modelId: body.modelId,
      enableCache: false,
    });
    if (body.modelId && body.modelId !== "mock-default" && report.llm_error) {
      res.status(502).json({ error: report.llm_error });
      return;
    }
    res.json({
      file: filePath,
      findings: report.findings.filter((f) => f.file === filePath),
      duration_seconds: report.duration_seconds,
      generated_by: report.generated_by,
    });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

const FIX_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    startLine: { type: "integer", description: "1-indexed start line number to replace" },
    endLine: { type: "integer", description: "1-indexed inclusive end line number to replace" },
    replacementCode: { type: "string", description: "Exact replacement code for startLine..endLine preserving indentation" },
    explanation: { type: "string", description: "Short plain-language explanation of the fix" },
  },
  required: ["startLine", "endLine", "replacementCode", "explanation"],
};

app.post("/api/review/fix", async (req: Request, res: Response) => {
  syncDesktopEnvFile();
  try {
    const body = (req.body || {}) as {
      root?: string;
      file?: string;
      content?: string;
      lineStart?: number;
      lineEnd?: number;
      applyToFile?: boolean;
      finding?: {
        title?: string;
        explanation?: string;
        category?: string;
        severity?: string;
        suggested_fix?: string;
      };
      modelId?: string;
    };

    const filePath = String(body.file || "").trim();
    if (!filePath) {
      res.status(400).json({ error: "File path is required." });
      return;
    }

    let content = typeof body.content === "string" ? body.content : undefined;
    let targetOnDisk: string | null = null;
    if (body.root) {
      const { fullPath } = resolveWorkspaceFolder(body.root);
      targetOnDisk = resolveSafeChildPath(fullPath, filePath);
    }
    if (content === undefined && targetOnDisk) {
      if (!fs.existsSync(targetOnDisk) || !fs.statSync(targetOnDisk).isFile()) {
        res.status(404).json({ error: `File not found: ${filePath}` });
        return;
      }
      content = fs.readFileSync(targetOnDisk, "utf-8");
    }
    if (typeof content !== "string") {
      res.status(400).json({ error: "File content or workspace root is required." });
      return;
    }

    const lines = content.split(/\r?\n/);
    const totalLines = Math.max(1, lines.length);
    const reqStart = Math.max(1, Math.min(totalLines, Number(body.lineStart || 1)));
    const reqEnd = Math.max(reqStart, Math.min(totalLines, Number(body.lineEnd || reqStart)));

    const ctxFrom = Math.max(1, reqStart - 25);
    const ctxTo = Math.min(totalLines, reqEnd + 25);
    const numberedContext = lines
      .slice(ctxFrom - 1, ctxTo)
      .map((line, i) => `${ctxFrom + i} | ${line}`)
      .join("\n");

    const profile =
      (body.modelId ? modelRegistry.get(body.modelId) : undefined) ||
      modelRegistry.get("mock-default") ||
      modelRegistry.list()[0];
    if (!profile) {
      res.status(500).json({ error: "No AI model profile is configured." });
      return;
    }

    const provider = getProviderFromProfile(profile);
    const customInst = profile.systemInstructions?.trim()
      ? `\nAdditional agent instructions:\n${profile.systemInstructions.trim()}\n`
      : "";

    const fixSystemPrompt =
      `You are a precise code-fixing assistant inside a code editor.\n` +
      `Your task is to fix ONLY the reported issue at or near the target lines, preserving surrounding behavior, style, and indentation.\n` +
      `Return valid JSON matching the schema with keys: startLine, endLine, replacementCode, explanation.\n` +
      `startLine and endLine MUST be 1-indexed line numbers within [${ctxFrom}, ${ctxTo}] and replacementCode MUST be raw source code (no markdown fences) that replaces startLine..endLine cleanly.` +
      customInst;

    const finding = body.finding || {};
    const fixUserPrompt =
      `File: ${filePath}\n` +
      `TargetLines: ${reqStart}-${reqEnd}\n` +
      `Category: ${finding.category || "quality"}\n` +
      `Severity: ${finding.severity || "medium"}\n` +
      `Title: ${finding.title || "Code issue"}\n` +
      `Details: ${finding.explanation || ""}\n` +
      (finding.suggested_fix ? `SuggestedFix: ${finding.suggested_fix}\n` : "") +
      `--- CONTEXT (${ctxFrom}-${ctxTo}) ---\n` +
      `${numberedContext}\n` +
      `--- END CONTEXT ---\n`;

    let aiResult: Record<string, unknown>;
    try {
      aiResult = await provider.analyze(
        fixSystemPrompt,
        fixUserPrompt,
        FIX_JSON_SCHEMA,
        profile.temperature ?? 0.1
      );
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : String(err),
        generated_by: {
          agentName: profile.name,
          providerType: profile.providerType,
          modelId: profile.modelId,
        },
      });
      return;
    }

    const startLine = Math.max(1, Math.min(totalLines, Number(aiResult.startLine) || reqStart));
    const endLine = Math.max(startLine, Math.min(totalLines, Number(aiResult.endLine) || reqEnd));
    let replacementCode = typeof aiResult.replacementCode === "string" ? aiResult.replacementCode : "";
    // Strip accidental markdown fences if a model included them
    replacementCode = replacementCode.replace(/^```[a-zA-Z0-9_-]*\r?\n/, "").replace(/\r?\n```$/, "");

    if (!replacementCode.trim()) {
      res.status(502).json({
        error: `${profile.name} returned an empty code fix.`,
        generated_by: {
          agentName: profile.name,
          providerType: profile.providerType,
          modelId: profile.modelId,
        },
      });
      return;
    }

    const updatedLines = [...lines];
    updatedLines.splice(startLine - 1, endLine - startLine + 1, ...replacementCode.split(/\r?\n/));
    const updatedContent = updatedLines.join("\n");

    let savedToDisk = false;
    if (body.applyToFile && targetOnDisk) {
      fs.mkdirSync(path.dirname(targetOnDisk), { recursive: true });
      fs.writeFileSync(targetOnDisk, updatedContent, "utf-8");
      savedToDisk = true;
      if (body.root) {
        try {
          const resolved = resolveWorkspaceFolder(body.root);
          sessionStore.invalidateReport(resolved.key);
        } catch {
          // Ignore invalid root key
        }
      }
    }

    res.json({
      ok: true,
      file: filePath,
      startLine,
      endLine,
      replacementCode,
      updatedContent,
      savedToDisk,
      explanation:
        typeof aiResult.explanation === "string" && aiResult.explanation.trim()
          ? aiResult.explanation.trim()
          : `Fixed issue near line ${startLine}.`,
      generated_by: {
        agentName: profile.name,
        providerType: profile.providerType,
        modelId: profile.modelId,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post("/api/project/description", async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as {
      root?: string;
      files?: Record<string, string>;
      rootName?: string;
      modelId?: string;
      saveToWorkspace?: boolean;
      fileName?: string;
    };

    const report = await runReviewTask({
      targetPath: body.files ? undefined : body.root || "demo_repo",
      files: body.files,
      rootName: body.rootName,
      modelId: body.modelId || "mock-default",
      enableCache: false,
    });

    let projectDir: string | undefined;
    let projectName = body.rootName || body.root || "workspace";
    if (!body.files) {
      const resolved = resolveWorkspaceFolder(body.root || "demo_repo");
      projectDir = resolved.fullPath;
      projectName = resolved.name;
    }

    const markdown = buildProjectDescriptionMarkdown({
      projectName,
      projectDir,
      filesMap: body.files,
      report,
    });

    const outNameRaw = String(body.fileName || "PROJECT_DESCRIPTION.md").trim().replace(/^\/+/, "");
    const outName = outNameRaw.endsWith(".md") ? outNameRaw : `${outNameRaw}.md`;

    if (body.saveToWorkspace !== false && projectDir) {
      const targetFile = resolveSafeChildPath(projectDir, outName);
      fs.writeFileSync(targetFile, markdown, "utf-8");
    }

    res.json({ path: outName, markdown, report });
  } catch (err) {
    res.status(400).json({ error: getErrorMessage(err) });
  }
});

app.get("/", async (_req: Request, res: Response) => {
  try {
    syncDesktopEnvFile();
    const active = resolveActiveSessionRoot();
    const report = await getOrStartInitialReport();
    const pub = sessionStore.getPublicState();
    const html = renderHtmlDashboard(
      report,
      modelRegistry.list(),
      extensionRegistry.list(),
      modelRegistry.getEnvStatus(),
      settingsStore.get(),
      {
        activeRoot: active.key,
        displayName: active.name,
        openTabs: active.key === pub.activeRoot ? pub.openTabs : [],
        activeFile: active.key === pub.activeRoot ? pub.activeFile : null,
        selectedModelId: pub.selectedModelId,
        recentRoots: pub.recentRoots,
      }
    );
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.send(html);
  } catch (err) {
    res.status(500).send(`Error running Veriq review: ${String(err)}`);
  }
});

app.use("/api", (_req: Request, res: Response) => {
  res.status(404).json({ error: "API endpoint not found." });
});

app.use((err: unknown, req: Request, res: Response, next: express.NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (req.path.startsWith("/api")) {
    res.status(400).json({ error: msg });
    return;
  }
  res.status(500).send(`Server error: ${msg}`);
});

syncDesktopEnvFile();

const server = app.listen(PORT, HOST, () => {
  const addr = server.address();
  const actualPort = addr && typeof addr === "object" ? addr.port : PORT;
  console.log(`[Veriq IDE] Serving workspace editor at http://${HOST}:${actualPort}`);
  void getOrStartInitialReport().catch((err) => {
    console.warn(`[Veriq] Initial demo_repo scan deferred: ${String(err)}`);
  });
});
