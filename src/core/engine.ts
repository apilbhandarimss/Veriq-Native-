import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  Finding,
  ReviewReport,
  Severity,
  TriageSummary,
  normalizeFinding,
  normalizeTriageSummary,
} from "./schemas.js";
import { CodebaseIndexer } from "./indexer.js";
import { CacheManager } from "./cache.js";
import { extensionRegistry } from "./extensions.js";
import { StaticScanner } from "../scanners/staticScanner.js";
import { ModelProvider } from "../providers/base.js";
import {
  FINDINGS_JSON_SCHEMA,
  MEMORY_LEAK_SYSTEM_PROMPT,
  QUALITY_SYSTEM_PROMPT,
  SECURITY_SYSTEM_PROMPT,
  TRIAGE_JSON_SCHEMA,
  TRIAGE_SYSTEM_PROMPT,
} from "../prompts/templates.js";

const SEVERITY_ORDER: Record<string, number> = {
  [Severity.CRITICAL]: 0,
  [Severity.HIGH]: 1,
  [Severity.MEDIUM]: 2,
  [Severity.LOW]: 3,
  [Severity.INFO]: 4,
};

export class ReviewEngine {
  private readonly provider: ModelProvider;
  private readonly cache: CacheManager;
  private readonly enableCache: boolean;
  private readonly agentName: string;
  private readonly providerType: string;
  private readonly modelId: string;

  constructor(
    provider: ModelProvider,
    cacheManager?: CacheManager,
    enableCache: boolean = true,
    agentName?: string,
    agentMeta?: { providerType?: string; modelId?: string }
  ) {
    this.provider = provider;
    this.cache = cacheManager || new CacheManager();
    this.enableCache = enableCache;
    this.agentName = agentName || provider.modelName || "Veriq Reviewer";
    this.providerType = agentMeta?.providerType || "custom";
    this.modelId = agentMeta?.modelId || provider.modelName || "unknown";
  }

  async runReview(
    repoPath: string,
    scanTypes?: string[],
    maxChunkTokens: number = 12000,
    agentInstructions?: string
  ): Promise<ReviewReport> {
    const indexer = new CodebaseIndexer(repoPath);
    const { activeFiles, skippedFiles } = indexer.scanRepository();
    const combinedInstructions = this.collectInstructions(indexer.rootDir, activeFiles, agentInstructions);
    return this.executePipeline(
      indexer.rootDir,
      activeFiles,
      skippedFiles.length,
      scanTypes,
      maxChunkTokens,
      indexer,
      combinedInstructions
    );
  }

  async runReviewOnFiles(
    rootLabel: string,
    activeFiles: Record<string, string>,
    scanTypes?: string[],
    maxChunkTokens: number = 12000,
    agentInstructions?: string
  ): Promise<ReviewReport> {
    const indexer = new CodebaseIndexer(process.cwd());
    const combinedInstructions = this.collectInstructions(undefined, activeFiles, agentInstructions);
    return this.executePipeline(
      rootLabel,
      activeFiles,
      0,
      scanTypes,
      maxChunkTokens,
      indexer,
      combinedInstructions
    );
  }

  private collectInstructions(
    rootDir: string | undefined,
    activeFiles: Record<string, string>,
    agentInstructions?: string
  ): string {
    const sections: string[] = [];
    if (agentInstructions?.trim()) {
      sections.push(`## Active Agent Instructions\n${agentInstructions.trim()}`);
    }
    const workspaceMd =
      activeFiles["instructions.md"] ||
      activeFiles[".veriq/instructions.md"] ||
      (rootDir && fs.existsSync(path.join(rootDir, "instructions.md"))
        ? fs.readFileSync(path.join(rootDir, "instructions.md"), "utf-8")
        : "") ||
      (rootDir && fs.existsSync(path.join(rootDir, ".veriq", "instructions.md"))
        ? fs.readFileSync(path.join(rootDir, ".veriq", "instructions.md"), "utf-8")
        : "");
    if (workspaceMd?.trim()) {
      sections.push(`## Workspace instructions.md\n${workspaceMd.trim()}`);
    }
    const extMd = extensionRegistry.getActiveInstructionsText();
    if (extMd.trim()) {
      sections.push(`## Extension Instructions\n${extMd.trim()}`);
    }
    return sections.join("\n\n");
  }

  private async executePipeline(
    repoLabel: string,
    activeFiles: Record<string, string>,
    skippedFilesCount: number,
    scanTypes?: string[],
    maxChunkTokens: number = 12000,
    indexer: CodebaseIndexer = new CodebaseIndexer(process.cwd()),
    combinedInstructions: string = ""
  ): Promise<ReviewReport> {
    const startTime = Date.now();
    const types = scanTypes && scanTypes.length > 0 ? scanTypes : ["quality", "memory_leak", "security"];

    const totalTokens = Object.values(activeFiles).reduce(
      (sum, content) => sum + CodebaseIndexer.estimateTokens(content),
      0
    );
    const outline = CodebaseIndexer.generateProjectOutline(activeFiles);

    const allFindings: Finding[] = [];
    const filesToLlm: Record<string, string> = {};

    // 1. Zero-cost static checks & hash cache (skip hash cache if custom instructions exist so rule edits apply immediately)
    const canUseCache = this.enableCache && !combinedInstructions;
    for (const [relPath, content] of Object.entries(activeFiles)) {
      const cacheKey = `${repoLabel}::${relPath}`;
      const fileHash = CodebaseIndexer.computeFileHash(content);

      if (canUseCache) {
        const cached = this.cache.getCachedFindings(cacheKey, fileHash);
        if (cached !== null) {
          allFindings.push(...cached);
          continue;
        }
      }

      const staticHits = StaticScanner.scanFile(relPath, content, combinedInstructions).map((f) => ({
        ...f,
        generated_by: f.generated_by || (f.extension_name ? `${f.extension_name} (Static)` : "Veriq Static Analyzer"),
      }));
      allFindings.push(...staticHits);
      filesToLlm[relPath] = content;
    }

    // 2. Chunk files for LLM analysis
    let hadLlmFailure = false;
    let lastLlmError = "";
    let fatalLlmError = false;
    const isFatalProviderError = (msg: string): boolean => {
      const lower = msg.toLowerCase();
      return (
        lower.includes("api_key") ||
        lower.includes("api key") ||
        lower.includes("not set") ||
        lower.includes("permission denied") ||
        lower.includes("(403)") ||
        lower.includes("(401)") ||
        lower.includes("(404)") ||
        lower.includes("http 400") ||
        lower.includes("http 401") ||
        lower.includes("http 403") ||
        lower.includes("http 404") ||
        lower.includes("could not connect to local ollama")
      );
    };
    const instructionSuffix = combinedInstructions
      ? `\n\nCUSTOM REVIEW & EXTENSION INSTRUCTIONS (FOLLOW STRICTLY):\n${combinedInstructions}`
      : "";
    if (Object.keys(filesToLlm).length > 0) {
      const chunks = indexer.createChunks(filesToLlm, maxChunkTokens);
      for (const chunk of chunks) {
        if (fatalLlmError) break;
        const chunkUserPrompt = this.buildChunkPrompt(outline, chunk);

        const passTasks: Array<Promise<{ findings: Finding[]; ok: boolean; errorMessage?: string }>> = [];
        if (types.includes("quality")) {
          passTasks.push(this.runAnalysisPass(QUALITY_SYSTEM_PROMPT + instructionSuffix, chunkUserPrompt, "quality"));
        }
        if (types.includes("memory_leak")) {
          passTasks.push(this.runAnalysisPass(MEMORY_LEAK_SYSTEM_PROMPT + instructionSuffix, chunkUserPrompt, "memory_leak"));
        }
        if (types.includes("security")) {
          passTasks.push(this.runAnalysisPass(SECURITY_SYSTEM_PROMPT + instructionSuffix, chunkUserPrompt, "security"));
        }

        const results = await Promise.all(passTasks);
        for (const res of results) {
          if (!res.ok) {
            hadLlmFailure = true;
            if (res.errorMessage) {
              lastLlmError = res.errorMessage;
              if (isFatalProviderError(res.errorMessage)) {
                fatalLlmError = true;
              }
            }
          }
          allFindings.push(...res.findings);
        }
      }
    }

    // 3. Deduplicate & sort
    const dedupedFindings = ReviewEngine.deduplicateFindings(allFindings);
    dedupedFindings.sort((a, b) => {
      const sevA = SEVERITY_ORDER[a.severity.toLowerCase()] ?? 99;
      const sevB = SEVERITY_ORDER[b.severity.toLowerCase()] ?? 99;
      if (sevA !== sevB) return sevA - sevB;
      if (a.file !== b.file) return a.file.localeCompare(b.file);
      return a.line_start - b.line_start;
    });

    // Update cache only when LLM passes succeeded
    if (this.enableCache && !hadLlmFailure) {
      for (const [relPath, content] of Object.entries(filesToLlm)) {
        const cacheKey = `${repoLabel}::${relPath}`;
        const fileHash = CodebaseIndexer.computeFileHash(content);
        const fileFindings = dedupedFindings.filter((f) => f.file === relPath);
        this.cache.storeFindings(cacheKey, fileHash, fileFindings);
      }
      this.cache.save();
    }

    // 4. Triage & Explain pass (skip redundant LLM call if provider already failed fatally)
    const triageSummary = fatalLlmError
      ? this.buildAutomatedTriage(dedupedFindings, activeFiles, lastLlmError)
      : await this.runTriagePass(outline, dedupedFindings, activeFiles, lastLlmError, combinedInstructions);

    const duration = Number(((Date.now() - startTime) / 1000).toFixed(2));
    return {
      repo_path: repoLabel,
      scanned_files_count: Object.keys(activeFiles).length,
      skipped_files_count: skippedFilesCount,
      total_estimated_tokens: totalTokens,
      triage: triageSummary,
      findings: dedupedFindings,
      duration_seconds: duration,
      llm_error: hadLlmFailure && lastLlmError ? lastLlmError : undefined,
      generated_by: {
        agentName: this.agentName,
        providerType: this.providerType,
        modelId: this.modelId,
        generatedAt: new Date().toISOString(),
      },
    };
  }

  private buildChunkPrompt(outline: string, chunk: Record<string, string>): string {
    const promptParts = [
      "You are reviewing the following code snippet files in the context of the repository.",
      "",
      outline,
      "",
      "## Source Files In This Chunk:",
    ];

    for (const [filePath, code] of Object.entries(chunk)) {
      promptParts.push(`\n--- FILE: ${filePath} ---`);
      const lines = code.split(/\r?\n/);
      const numbered = lines.map((line, i) => `${String(i + 1).padStart(4, " ")} | ${line}`);
      promptParts.push(numbered.join("\n"));
      promptParts.push(`--- END FILE: ${filePath} ---\n`);
    }

    promptParts.push(
      "\nAnalyze all files thoroughly according to your system instructions. " +
        "Output your findings matching the required JSON format."
    );

    return promptParts.join("\n");
  }

  private async runAnalysisPass(
    systemPrompt: string,
    userPrompt: string,
    _categoryName: string
  ): Promise<{ findings: Finding[]; ok: boolean; errorMessage?: string }> {
    try {
      const response = await this.provider.analyze(
        systemPrompt,
        userPrompt,
        FINDINGS_JSON_SCHEMA
      );
      const rawFindings = Array.isArray(response.findings) ? response.findings : [];
      const findings = rawFindings.map((item) => {
        const obj = (item && typeof item === "object" ? { ...item } : {}) as Record<string, unknown>;
        if (!obj.id) {
          obj.id = `VRQ-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
        }
        if (!obj.extension_name) {
          obj.extension_id = `agent.${this.agentName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
          obj.extension_name = this.agentName;
        }
        if (!obj.generated_by) {
          obj.generated_by =
            this.providerType === "mock"
              ? `${this.agentName} (Offline Evaluator)`
              : `${this.agentName} (${this.modelId})`;
        }
        return normalizeFinding(obj);
      });
      return { findings, ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { findings: [], ok: false, errorMessage: msg };
    }
  }

  private async runTriagePass(
    outline: string,
    findings: Finding[],
    activeFiles: Record<string, string>,
    lastLlmError?: string,
    combinedInstructions?: string
  ): Promise<TriageSummary> {
    const critCount = findings.filter((f) => f.severity === "critical").length;
    const highCount = findings.filter((f) => f.severity === "high").length;

    const findingsSummaryLines = findings
      .slice(0, 25)
      .map((f) => `- [${f.severity.toUpperCase()}] ${f.file}:${f.line_start} - ${f.title}`);

    const userPrompt =
      `Repository Architecture Context:\n${outline}\n\n` +
      `Findings Count: Critical: ${critCount}, High: ${highCount}, Total: ${findings.length}\n` +
      `Sample Key Findings:\n${findingsSummaryLines.join("\n")}`;

    const triageSystem = combinedInstructions
      ? `${TRIAGE_SYSTEM_PROMPT}\n\nCUSTOM REVIEW & EXTENSION INSTRUCTIONS (FOLLOW STRICTLY):\n${combinedInstructions}`
      : TRIAGE_SYSTEM_PROMPT;

    try {
      const resp = await this.provider.analyze(triageSystem, userPrompt, TRIAGE_JSON_SCHEMA);
      return normalizeTriageSummary(resp);
    } catch {
      return this.buildAutomatedTriage(findings, activeFiles, lastLlmError);
    }
  }

  private buildAutomatedTriage(
    findings: Finding[],
    activeFiles: Record<string, string>,
    lastLlmError?: string
  ): TriageSummary {
    const critCount = findings.filter((f) => f.severity === "critical").length;
    const highCount = findings.filter((f) => f.severity === "high").length;
    const risk = critCount > 0 || highCount > 1 ? "high" : findings.length > 0 ? "medium" : "low";
    const note = lastLlmError ? ` (Model notice: ${lastLlmError.slice(0, 120)})` : "";
    const reason = `Automated risk calculation based on ${findings.length} findings (${critCount} critical, ${highCount} high).${note}`;
    return {
      risk_level: risk,
      reason,
      cohorts: [
        {
          name: "Workspace Files",
          description: "Active files reviewed in the current directory",
          files: Object.keys(activeFiles).sort(),
        },
      ],
      plain_english_summary: "Review completed using static analysis. See individual findings for details.",
    };
  }

  private static deduplicateFindings(findings: Finding[]): Finding[] {
    const seen = new Set<string>();
    const unique: Finding[] = [];
    for (const f of findings) {
      const key = `${f.file}::${f.line_start}::${f.category}::${f.title.toLowerCase()}`;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(f);
      }
    }
    return unique;
  }
}
