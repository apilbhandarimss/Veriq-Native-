import fs from "node:fs";
import path from "node:path";
import { ReviewReport } from "./schemas.js";

export interface WorkspaceSessionState {
  activeRoot: string;
  openTabs: string[];
  activeFile: string | null;
  selectedModelId: string;
  recentRoots: string[];
  reportsByRoot: Record<string, ReviewReport>;
  updatedAt: string;
}

const MAX_RECENT_ROOTS = 12;
const MAX_CACHED_REPORTS = 10;

const DEFAULT_SESSION: WorkspaceSessionState = {
  activeRoot: "demo_repo",
  openTabs: [],
  activeFile: null,
  selectedModelId: "mock-default",
  recentRoots: ["demo_repo"],
  reportsByRoot: {},
  updatedAt: new Date(0).toISOString(),
};

export class SessionStore {
  private readonly storeFile: string;
  private data: WorkspaceSessionState;

  constructor(cacheDir: string = process.env.VERIQ_CACHE_DIR || ".veriq_cache") {
    this.storeFile = path.resolve(cacheDir, "session.json");
    this.data = structuredClone(DEFAULT_SESSION);
    this.load();
  }

  private load(): void {
    if (!fs.existsSync(this.storeFile)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.storeFile, "utf-8")) as Partial<WorkspaceSessionState>;
      if (typeof raw?.activeRoot === "string" && raw.activeRoot.trim()) {
        this.data.activeRoot = raw.activeRoot.trim();
      }
      if (Array.isArray(raw?.openTabs)) {
        this.data.openTabs = raw.openTabs.filter((t): t is string => typeof t === "string" && t.length > 0).slice(0, 40);
      }
      if (typeof raw?.activeFile === "string" && raw.activeFile.trim()) {
        this.data.activeFile = raw.activeFile.trim();
      } else if (raw?.activeFile === null) {
        this.data.activeFile = null;
      }
      if (typeof raw?.selectedModelId === "string" && raw.selectedModelId.trim()) {
        this.data.selectedModelId = raw.selectedModelId.trim();
      }
      if (Array.isArray(raw?.recentRoots)) {
        this.data.recentRoots = Array.from(
          new Set(raw.recentRoots.filter((r): r is string => typeof r === "string" && r.trim().length > 0))
        ).slice(0, MAX_RECENT_ROOTS);
      }
      if (raw?.reportsByRoot && typeof raw.reportsByRoot === "object" && !Array.isArray(raw.reportsByRoot)) {
        const cleanReports: Record<string, ReviewReport> = {};
        for (const [k, v] of Object.entries(raw.reportsByRoot).slice(0, MAX_CACHED_REPORTS)) {
          if (v && typeof v === "object" && Array.isArray((v as ReviewReport).findings) && (v as ReviewReport).triage) {
            cleanReports[k] = v as ReviewReport;
          }
        }
        this.data.reportsByRoot = cleanReports;
      }
      if (typeof raw?.updatedAt === "string") {
        this.data.updatedAt = raw.updatedAt;
      }
    } catch {
      // Keep default session on malformed file
    }
  }

  private save(): void {
    try {
      this.data.updatedAt = new Date().toISOString();
      fs.mkdirSync(path.dirname(this.storeFile), { recursive: true });
      fs.writeFileSync(this.storeFile, JSON.stringify(this.data, null, 2), "utf-8");
    } catch {
      // Ignore write failures in read-only environments
    }
  }

  get(): WorkspaceSessionState {
    return structuredClone(this.data);
  }

  getPublicState(): Omit<WorkspaceSessionState, "reportsByRoot"> {
    return {
      activeRoot: this.data.activeRoot,
      openTabs: [...this.data.openTabs],
      activeFile: this.data.activeFile,
      selectedModelId: this.data.selectedModelId,
      recentRoots: [...this.data.recentRoots],
      updatedAt: this.data.updatedAt,
    };
  }

  setActiveWorkspace(rootKey: string): WorkspaceSessionState {
    const clean = rootKey.trim();
    if (!clean) return this.get();
    const changed = this.data.activeRoot !== clean;
    this.data.activeRoot = clean;
    if (changed) {
      this.data.openTabs = [];
      this.data.activeFile = null;
    }
    this.data.recentRoots = [clean, ...this.data.recentRoots.filter((r) => r !== clean)].slice(0, MAX_RECENT_ROOTS);
    this.save();
    return this.get();
  }

  updateSession(patch: {
    activeRoot?: string;
    openTabs?: string[];
    activeFile?: string | null;
    selectedModelId?: string;
  }): WorkspaceSessionState {
    if (typeof patch.activeRoot === "string" && patch.activeRoot.trim()) {
      const cleanRoot = patch.activeRoot.trim();
      const changed = this.data.activeRoot !== cleanRoot;
      this.data.activeRoot = cleanRoot;
      this.data.recentRoots = [cleanRoot, ...this.data.recentRoots.filter((r) => r !== cleanRoot)].slice(
        0,
        MAX_RECENT_ROOTS
      );
      if (changed && patch.openTabs === undefined) {
        this.data.openTabs = [];
        this.data.activeFile = null;
      }
    }
    if (Array.isArray(patch.openTabs)) {
      this.data.openTabs = Array.from(
        new Set(patch.openTabs.filter((t): t is string => typeof t === "string" && t.trim().length > 0))
      ).slice(0, 40);
    }
    if (patch.activeFile !== undefined) {
      this.data.activeFile =
        typeof patch.activeFile === "string" && patch.activeFile.trim() ? patch.activeFile.trim() : null;
    }
    if (typeof patch.selectedModelId === "string" && patch.selectedModelId.trim()) {
      this.data.selectedModelId = patch.selectedModelId.trim();
    }
    this.save();
    return this.get();
  }

  getReport(rootKey: string): ReviewReport | null {
    const found = this.data.reportsByRoot[rootKey];
    return found ? structuredClone(found) : null;
  }

  saveReport(rootKey: string, report: ReviewReport): void {
    const clean = rootKey.trim();
    if (!clean) return;
    const entries = Object.entries(this.data.reportsByRoot).filter(([k]) => k !== clean);
    entries.unshift([clean, structuredClone(report)]);
    this.data.reportsByRoot = Object.fromEntries(entries.slice(0, MAX_CACHED_REPORTS));
    this.save();
  }

  invalidateReport(rootKey: string): void {
    if (this.data.reportsByRoot[rootKey]) {
      delete this.data.reportsByRoot[rootKey];
      this.save();
    }
  }
}

export const sessionStore = new SessionStore();
