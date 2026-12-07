export enum Severity {
  CRITICAL = "critical",
  HIGH = "high",
  MEDIUM = "medium",
  LOW = "low",
  INFO = "info",
}

export enum Category {
  QUALITY = "quality",
  MEMORY_LEAK = "memory_leak",
  SECURITY = "security",
  PERFORMANCE = "performance",
  STYLE = "style",
}

export enum Confidence {
  CERTAIN = "certain",
  HIGH = "high",
  MEDIUM = "medium",
  LOW = "low",
}

export interface Finding {
  id: string;
  file: string;
  line_start: number;
  line_end: number;
  category: string;
  severity: string;
  confidence: string;
  title: string;
  explanation: string;
  suggested_fix: string;
  scanner: string;
  extension_id?: string;
  extension_name?: string;
  generated_by?: string;
}

export interface ChangeCohort {
  name: string;
  description: string;
  files: string[];
}

export interface TriageSummary {
  risk_level: string;
  reason: string;
  cohorts: ChangeCohort[];
  plain_english_summary: string;
}

export interface GeneratedByMeta {
  agentName: string;
  providerType: string;
  modelId: string;
  generatedAt: string;
}

export interface ReviewReport {
  repo_path: string;
  scanned_files_count: number;
  skipped_files_count: number;
  total_estimated_tokens: number;
  triage: TriageSummary;
  findings: Finding[];
  duration_seconds: number;
  llm_error?: string;
  generated_by?: GeneratedByMeta;
}

export function normalizeFinding(data: Record<string, unknown>): Finding {
  const lineStart = Number(data.line_start ?? 1) || 1;
  const lineEnd = Number(data.line_end ?? lineStart) || lineStart;
  return {
    id: String(data.id ?? ""),
    file: String(data.file ?? ""),
    line_start: lineStart,
    line_end: lineEnd,
    category: String(data.category ?? "quality").toLowerCase(),
    severity: String(data.severity ?? "medium").toLowerCase(),
    confidence: String(data.confidence ?? "high").toLowerCase(),
    title: String(data.title ?? ""),
    explanation: String(data.explanation ?? ""),
    suggested_fix: String(data.suggested_fix ?? ""),
    scanner: String(data.scanner ?? "llm"),
    extension_id: data.extension_id ? String(data.extension_id) : undefined,
    extension_name: data.extension_name ? String(data.extension_name) : undefined,
    generated_by: data.generated_by ? String(data.generated_by) : undefined,
  };
}

export function normalizeTriageSummary(data: Record<string, unknown>): TriageSummary {
  const rawCohorts = Array.isArray(data.cohorts) ? data.cohorts : [];
  const cohorts: ChangeCohort[] = rawCohorts.map((c: unknown) => {
    const obj = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
    return {
      name: String(obj.name ?? "General"),
      description: String(obj.description ?? ""),
      files: Array.isArray(obj.files) ? obj.files.map(String) : [],
    };
  });

  return {
    risk_level: String(data.risk_level ?? "low"),
    reason: String(data.reason ?? "Standard automated review"),
    cohorts,
    plain_english_summary: String(data.plain_english_summary ?? ""),
  };
}
