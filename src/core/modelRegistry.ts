import fs from "node:fs";
import path from "node:path";

export type ModelProviderType = "mock" | "gemini" | "claude" | "ollama" | "openai-compatible";

export interface ModelProfile {
  id: string;
  name: string;
  role?: string;
  providerType: ModelProviderType;
  modelId: string;
  baseUrl?: string;
  envKeyVar?: string;
  temperature?: number;
  systemInstructions?: string;
  builtIn?: boolean;
}

export interface ModelProfileView extends ModelProfile {
  envKeyConfigured: boolean;
}

const DEFAULT_MODELS: ModelProfile[] = [
  {
    id: "mock-default",
    name: "Local Rule Evaluator",
    role: "Fast Offline Reviewer",
    providerType: "mock",
    modelId: "mock-evaluator",
    temperature: 0.1,
    systemInstructions: "",
    builtIn: true,
  },
  {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen",
    role: "General Code Reviewer",
    providerType: "gemini",
    modelId: "gemini-4-hydrogen",
    envKeyVar: "GEMINI_API_KEY",
    temperature: 0.1,
    systemInstructions: "",
    builtIn: true,
  },
  {
    id: "gemini-3-1-flash-lite",
    name: "Gemini 3.1 Flash Lite",
    role: "Fast Lightweight Code Agent",
    providerType: "gemini",
    modelId: "gemini-3.1-flash-lite",
    envKeyVar: "GEMINI_API_KEY",
    temperature: 0.1,
    systemInstructions: "",
    builtIn: true,
  },
  {
    id: "claude-3-5-sonnet",
    name: "Claude 3.5 Sonnet",
    role: "Precision Refactor & Audit Agent",
    providerType: "claude",
    modelId: "claude-3-5-sonnet-20241022",
    envKeyVar: "ANTHROPIC_API_KEY",
    temperature: 0.1,
    systemInstructions: "",
    builtIn: true,
  },
  {
    id: "ollama-gemma2",
    name: "Local Gemma 2 (Ollama)",
    role: "Local Privacy Agent",
    providerType: "ollama",
    modelId: process.env.LOCAL_MODEL || "gemma2:9b",
    baseUrl: process.env.OLLAMA_HOST || "http://localhost:11434",
    temperature: 0.1,
    systemInstructions: "",
    builtIn: true,
  },
  {
    id: "openai-default",
    name: "OpenAI API",
    role: "Cloud Code Reviewer",
    providerType: "openai-compatible",
    modelId: "gpt-4o-mini",
    baseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
    envKeyVar: "OPENAI_API_KEY",
    temperature: 0.1,
    systemInstructions: "",
    builtIn: true,
  },
  {
    id: "nvidia-nim",
    name: "NVIDIA NIM (Open API)",
    role: "Cloud Reasoning & Code Agent",
    providerType: "openai-compatible",
    modelId: "nvidia/nemotron-3.5-super-vl-120b-a12b",
    baseUrl: "https://integrate.api.nvidia.com/v1",
    envKeyVar: "NVIDIA_API_KEY",
    temperature: 0.1,
    systemInstructions: "",
    builtIn: true,
  },
  {
    id: "local-openai-compat",
    name: "Local OpenAI-Compatible (LM Studio / vLLM)",
    role: "Local Endpoint Agent",
    providerType: "openai-compatible",
    modelId: "local-model",
    baseUrl: process.env.OPENAI_BASE_URL || "http://localhost:1234/v1",
    envKeyVar: "LOCAL_API_KEY",
    temperature: 0.1,
    systemInstructions: "",
    builtIn: true,
  },
];

export class ModelRegistry {
  private readonly storeFile: string;
  private models: Map<string, ModelProfile> = new Map();

  constructor(cacheDir: string = process.env.VERIQ_CACHE_DIR || ".veriq_cache") {
    this.storeFile = path.resolve(cacheDir, "models.json");
    for (const m of DEFAULT_MODELS) {
      this.models.set(m.id, { ...m });
    }
    this.load();
  }

  private load(): void {
    if (!fs.existsSync(this.storeFile)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.storeFile, "utf-8")) as ModelProfile[];
      if (Array.isArray(raw)) {
        for (const item of raw) {
          if (!item || !item.id) continue;
          const existing = this.models.get(item.id);
          if (existing && existing.builtIn) {
            if (typeof item.systemInstructions === "string") existing.systemInstructions = item.systemInstructions;
            if (typeof item.role === "string" && item.role.trim()) existing.role = item.role.trim();
            if (typeof item.envKeyVar === "string") existing.envKeyVar = item.envKeyVar.trim() || undefined;
            if (typeof item.baseUrl === "string") existing.baseUrl = item.baseUrl.trim() || undefined;
            if (typeof item.modelId === "string" && item.modelId.trim()) {
              const savedId = item.modelId.trim();
              const isLegacyNvidia =
                existing.id === "nvidia-nim" &&
                (savedId === "qwen/qwen2.5-coder-32b-instruct" ||
                  savedId === "nvidia/llama-3.1-nemotron-70b-instruct");
              existing.modelId = isLegacyNvidia
                ? "nvidia/nemotron-3.5-super-vl-120b-a12b"
                : savedId;
            }
          } else if (item.providerType && item.modelId) {
            this.models.set(item.id, item);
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
      const persist = Array.from(this.models.values());
      fs.writeFileSync(this.storeFile, JSON.stringify(persist, null, 2), "utf-8");
    } catch {
      // Ephemeral fallback
    }
  }

  list(): ModelProfileView[] {
    return Array.from(this.models.values()).map((m) => ({
      ...m,
      envKeyConfigured: m.envKeyVar ? Boolean(process.env[m.envKeyVar]) : true,
    }));
  }

  get(id: string): ModelProfile | undefined {
    return this.models.get(id);
  }

  add(input: Omit<ModelProfile, "id" | "builtIn"> & { id?: string }): ModelProfileView {
    const cleanName = String(input.name || "").trim();
    const cleanModelId = String(input.modelId || "").trim();
    if (!cleanName || !cleanModelId) {
      throw new Error("Agent name and model ID are required.");
    }
    const envKeyVar = input.envKeyVar?.trim();
    if (envKeyVar && !/^[A-Z0-9_]+$/.test(envKeyVar)) {
      throw new Error("Environment variable name must contain only uppercase letters, numbers, and underscores.");
    }
    const id =
      input.id?.trim() ||
      `agent-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString(36)}`;

    const profile: ModelProfile = {
      id,
      name: cleanName,
      role: input.role?.trim() || "Custom Agent",
      providerType: input.providerType,
      modelId: cleanModelId,
      baseUrl: input.baseUrl?.trim() || undefined,
      envKeyVar: envKeyVar || undefined,
      temperature: typeof input.temperature === "number" ? input.temperature : 0.1,
      systemInstructions: typeof input.systemInstructions === "string" ? input.systemInstructions : "",
      builtIn: false,
    };
    this.models.set(id, profile);
    this.save();
    return {
      ...profile,
      envKeyConfigured: profile.envKeyVar ? Boolean(process.env[profile.envKeyVar]) : true,
    };
  }

  update(
    id: string,
    patch: Partial<Pick<ModelProfile, "name" | "role" | "modelId" | "baseUrl" | "envKeyVar" | "temperature" | "systemInstructions">>
  ): ModelProfileView | null {
    const existing = this.models.get(id);
    if (!existing) return null;
    if (patch.envKeyVar !== undefined) {
      const envKeyVar = patch.envKeyVar.trim();
      if (envKeyVar && !/^[A-Z0-9_]+$/.test(envKeyVar)) {
        throw new Error("Environment variable name must contain only uppercase letters, numbers, and underscores.");
      }
      existing.envKeyVar = envKeyVar || undefined;
    }
    if (patch.name !== undefined && patch.name.trim() && !existing.builtIn) {
      existing.name = patch.name.trim();
    }
    if (patch.role !== undefined) existing.role = patch.role.trim() || existing.role;
    if (patch.modelId !== undefined && patch.modelId.trim()) existing.modelId = patch.modelId.trim();
    if (patch.baseUrl !== undefined) existing.baseUrl = patch.baseUrl.trim() || undefined;
    if (patch.temperature !== undefined && Number.isFinite(patch.temperature)) {
      existing.temperature = patch.temperature;
    }
    if (patch.systemInstructions !== undefined) {
      existing.systemInstructions = String(patch.systemInstructions);
    }
    this.save();
    return {
      ...existing,
      envKeyConfigured: existing.envKeyVar ? Boolean(process.env[existing.envKeyVar]) : true,
    };
  }

  upsertLocalModel(input: {
    providerType: "ollama" | "openai-compatible";
    modelId: string;
    baseUrl: string;
    name?: string;
  }): ModelProfileView {
    const cleanModelId = String(input.modelId || "").trim();
    const cleanBaseUrl = String(input.baseUrl || "").trim().replace(/\/+$/, "");
    if (!cleanModelId || !cleanBaseUrl) {
      throw new Error("Model ID and base URL are required.");
    }

    for (const existing of this.models.values()) {
      const existingUrl = (existing.baseUrl || "").replace(/\/+$/, "");
      if (
        existing.providerType === input.providerType &&
        existing.modelId === cleanModelId &&
        existingUrl === cleanBaseUrl
      ) {
        return {
          ...existing,
          envKeyConfigured: existing.envKeyVar ? Boolean(process.env[existing.envKeyVar]) : true,
        };
      }
    }

    const label =
      input.name?.trim() ||
      (input.providerType === "ollama"
        ? `Ollama · ${cleanModelId}`
        : `Local · ${cleanModelId}`);

    return this.add({
      name: label,
      role: input.providerType === "ollama" ? "Detected Local Ollama" : "Detected Local Endpoint",
      providerType: input.providerType,
      modelId: cleanModelId,
      baseUrl: cleanBaseUrl,
      temperature: 0.1,
      systemInstructions: "",
    });
  }

  remove(id: string): boolean {
    const existing = this.models.get(id);
    if (!existing || existing.builtIn) {
      return false;
    }
    this.models.delete(id);
    this.save();
    return true;
  }

  getEnvStatus(): Array<{ name: string; configured: boolean }> {
    const knownVars = new Set<string>([
      "GEMINI_API_KEY",
      "ANTHROPIC_API_KEY",
      "OPENAI_API_KEY",
      "NVIDIA_API_KEY",
      "LOCAL_API_KEY",
    ]);
    for (const m of this.models.values()) {
      if (m.envKeyVar) knownVars.add(m.envKeyVar);
    }
    return Array.from(knownVars).map((name) => ({
      name,
      configured: Boolean(process.env[name]),
    }));
  }
}
