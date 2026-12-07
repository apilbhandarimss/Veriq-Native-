import fs from "node:fs";
import path from "node:path";

export interface ExtensionRule {
  id: string;
  extensionId?: string;
  extensionName?: string;
  extensions: string[];
  pattern: string;
  flags?: string;
  category: "quality" | "security" | "memory_leak" | "performance" | "style";
  severity: "critical" | "high" | "medium" | "low" | "info";
  title: string;
  explanation: string;
  suggested_fix?: string;
}

export interface VeriqExtension {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  kind: "analyzer" | "formatter" | "editor" | "intellisense" | "marketplace";
  enabled: boolean;
  builtIn: boolean;
  source?: "builtin" | "custom" | "open-vsx";
  namespace?: string;
  categories?: string[];
  repository?: string;
  license?: string;
  languages?: string[];
  themeData?: {
    id: string;
    label: string;
    base: "vs-dark" | "vs";
    colors: Record<string, string>;
    rules: Array<{ token: string; foreground?: string; background?: string; fontStyle?: string }>;
  };
  rules?: ExtensionRule[];
  instructionsMd?: string;
  editorSettings?: {
    minimap?: boolean;
    wordWrap?: "on" | "off";
  };
}

const DEFAULT_EXTENSIONS: VeriqExtension[] = [
  {
    id: "veriq.intellisense-pro",
    name: "Multi-Language IntelliSense",
    version: "1.0.0",
    author: "Veriq",
    description: "Workspace symbol indexing, Python/C++/JS/TS/Go/Rust completions, hover docs, and signature hints.",
    kind: "intellisense",
    enabled: true,
    builtIn: true,
    source: "builtin",
  },
  {
    id: "veriq.secret-shield",
    name: "Secret Shield",
    version: "1.0.0",
    author: "Veriq",
    description: "Detects hardcoded AWS, GitHub, Gemini, Slack tokens, private keys, and password literals.",
    kind: "analyzer",
    enabled: true,
    builtIn: true,
    source: "builtin",
  },
  {
    id: "veriq.python-essentials",
    name: "Python Essentials",
    version: "1.0.0",
    author: "Veriq",
    description: "Flags SQLi f-strings, bare except blocks, unclosed connections/files, mutable defaults, and print() calls.",
    kind: "analyzer",
    enabled: true,
    builtIn: true,
    source: "builtin",
  },
  {
    id: "veriq.ts-strict",
    name: "JS / TS Strict Guard",
    version: "1.0.0",
    author: "Veriq",
    description: "Suggests const/let over var, strict === comparisons, safe DOM writes, and catch error handling.",
    kind: "analyzer",
    enabled: true,
    builtIn: true,
    source: "builtin",
  },
  {
    id: "veriq.cpp-memory",
    name: "C/C++ Memory & Safety",
    version: "1.0.0",
    author: "Veriq",
    description: "Checks malloc/free asymmetry, unsafe C string functions, and suggests RAII containers.",
    kind: "analyzer",
    enabled: true,
    builtIn: true,
    source: "builtin",
  },
  {
    id: "veriq.todo-tracker",
    name: "TODO & FIXME Tracker",
    version: "1.0.0",
    author: "Veriq",
    description: "Surfaces TODO and FIXME comments as actionable workspace suggestions.",
    kind: "analyzer",
    enabled: true,
    builtIn: true,
    source: "builtin",
  },
  {
    id: "veriq.prettier-lite",
    name: "Clean Format",
    version: "1.0.0",
    author: "Veriq",
    description: "Adds Document Formatting to Monaco to normalize trailing whitespace, tabs, and line endings.",
    kind: "formatter",
    enabled: true,
    builtIn: true,
    source: "builtin",
  },
  {
    id: "veriq.editor-minimap",
    name: "Minimap & Word Wrap",
    version: "1.0.0",
    author: "Veriq",
    description: "Enables code minimap overview and soft line wrapping in the Monaco editor.",
    kind: "editor",
    enabled: false,
    builtIn: true,
    source: "builtin",
    editorSettings: { minimap: true, wordWrap: "on" },
  },
];

export class ExtensionRegistry {
  private readonly storeFile: string;
  private extensions: Map<string, VeriqExtension> = new Map();

  constructor(cacheDir: string = process.env.VERIQ_CACHE_DIR || ".veriq_cache") {
    this.storeFile = path.resolve(cacheDir, "extensions.json");
    for (const ext of DEFAULT_EXTENSIONS) {
      this.extensions.set(ext.id, { ...ext });
    }
    this.load();
  }

  private load(): void {
    if (!fs.existsSync(this.storeFile)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.storeFile, "utf-8")) as VeriqExtension[];
      if (Array.isArray(raw)) {
        for (const ext of raw) {
          if (!ext || !ext.id) continue;
          const existing = this.extensions.get(ext.id);
          if (existing && existing.builtIn) {
            existing.enabled = Boolean(ext.enabled);
          } else if (!existing) {
            this.extensions.set(ext.id, { ...ext, builtIn: false });
          }
        }
      }
    } catch {
      // Ignore malformed store
    }
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(this.storeFile), { recursive: true });
      fs.writeFileSync(this.storeFile, JSON.stringify(this.list(), null, 2), "utf-8");
    } catch {
      // Ephemeral fallback
    }
  }

  list(): VeriqExtension[] {
    return Array.from(this.extensions.values());
  }

  get(id: string): VeriqExtension | undefined {
    return this.extensions.get(id);
  }

  isEnabled(id: string): boolean {
    return this.extensions.get(id)?.enabled ?? false;
  }

  toggle(id: string, enabled: boolean): VeriqExtension | null {
    const ext = this.extensions.get(id);
    if (!ext) return null;
    ext.enabled = enabled;
    this.save();
    return ext;
  }

  updateInstructions(id: string, instructionsMd: string): VeriqExtension | null {
    const ext = this.extensions.get(id);
    if (!ext) return null;
    ext.instructionsMd = String(instructionsMd || "");
    this.save();
    return ext;
  }

  addOpenVsxExtension(ext: VeriqExtension): VeriqExtension {
    this.extensions.set(ext.id, ext);
    this.save();
    return ext;
  }

  addCustom(input: {
    name: string;
    description?: string;
    extensions: string[];
    pattern?: string;
    category?: ExtensionRule["category"];
    severity?: ExtensionRule["severity"];
    title?: string;
    explanation?: string;
    suggested_fix?: string;
    instructionsMd?: string;
  }): VeriqExtension {
    const name = String(input.name || "").trim();
    const pattern = String(input.pattern || "").trim();
    const title = String(input.title || "").trim();
    const instructionsMd = String(input.instructionsMd || "").trim();
    if (!name || (!pattern && !instructionsMd)) {
      throw new Error("Extension name and either a regex pattern or instructions.md content are required.");
    }

    if (pattern) {
      try {
        new RegExp(pattern, "i");
      } catch (err) {
        throw new Error(`Invalid regex pattern: ${String(err)}`);
      }
    }

    const id = `custom.${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36)}`;
    const fileExts = (input.extensions && input.extensions.length > 0 ? input.extensions : ["*"])
      .map((s) => s.trim().replace(/^\./, "").toLowerCase())
      .filter(Boolean);

    const rules: ExtensionRule[] = [];
    if (pattern) {
      rules.push({
        id: `${id}.rule1`,
        extensionId: id,
        extensionName: name,
        extensions: fileExts.length > 0 ? fileExts : ["*"],
        pattern,
        flags: "i",
        category: input.category || "quality",
        severity: input.severity || "medium",
        title: title || `${name} match`,
        explanation: String(input.explanation || `Matched custom extension pattern: ${pattern}`),
        suggested_fix: input.suggested_fix || "",
      });
    }

    const ext: VeriqExtension = {
      id,
      name,
      version: "1.0.0",
      author: "Custom",
      description: String(input.description || (instructionsMd ? "Custom instructions.md extension" : `Custom rule matching /${pattern}/`)).trim(),
      kind: "analyzer",
      enabled: true,
      builtIn: false,
      source: "custom",
      instructionsMd: instructionsMd || undefined,
      rules,
    };

    this.extensions.set(id, ext);
    this.save();
    return ext;
  }

  remove(id: string): boolean {
    const ext = this.extensions.get(id);
    if (!ext || ext.builtIn) return false;
    this.extensions.delete(id);
    this.save();
    return true;
  }

  static parseInstructionDirectives(extId: string, extName: string, md: string): ExtensionRule[] {
    const out: ExtensionRule[] = [];
    const lines = md.split(/\r?\n/);
    lines.forEach((raw, idx) => {
      const line = raw.trim();
      // Support real actionable directives inside instructions.md:
      // e.g. "avoid: `eval(` -> `JSON.parse(`" or "forbid: `using namespace std`" or "warn: `/TODO/i` - Fix before release"
      const m = line.match(/^(?:[-*]\s*)?(avoid|forbid|ban|warn)\s*:\s*`([^`]+)`(?:\s*->\s*`([^`]+)`)?(?:\s*[-–]\s*(.+))?$/i);
      if (!m) return;
      const level = m[1].toLowerCase();
      const rawPattern = m[2].trim();
      const fix = m[3]?.trim() || "";
      const note = m[4]?.trim() || `Instruction from ${extName}: avoid "${rawPattern}"`;
      const escaped = rawPattern.startsWith("/") && rawPattern.endsWith("/") && rawPattern.length > 2
        ? rawPattern.slice(1, -1)
        : rawPattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      try {
        new RegExp(escaped, "i");
        out.push({
          id: `${extId}.md.${idx + 1}`,
          extensionId: extId,
          extensionName: extName,
          extensions: ["*"],
          pattern: escaped,
          flags: "i",
          category: level === "forbid" || level === "ban" ? "security" : "quality",
          severity: level === "forbid" || level === "ban" ? "high" : "medium",
          title: `${extName}: Avoid '${rawPattern}'`,
          explanation: note,
          suggested_fix: fix,
        });
      } catch {
        // Skip invalid directive
      }
    });
    return out;
  }

  getActiveCustomRules(): ExtensionRule[] {
    const active: ExtensionRule[] = [];
    for (const ext of this.extensions.values()) {
      if (!ext.enabled) continue;
      if (ext.rules) {
        for (const r of ext.rules) {
          active.push({ ...r, extensionId: r.extensionId || ext.id, extensionName: r.extensionName || ext.name });
        }
      }
      if (ext.instructionsMd) {
        active.push(...ExtensionRegistry.parseInstructionDirectives(ext.id, ext.name, ext.instructionsMd));
      }
    }
    return active;
  }

  getActiveInstructionsText(): string {
    const parts: string[] = [];
    for (const ext of this.extensions.values()) {
      if (ext.enabled && ext.instructionsMd?.trim()) {
        parts.push(`### Extension: ${ext.name}\n${ext.instructionsMd.trim()}`);
      }
    }
    return parts.join("\n\n");
  }
}

export const extensionRegistry = new ExtensionRegistry();
