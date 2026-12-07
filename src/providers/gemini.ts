import { GoogleGenAI, Schema, Type } from "@google/genai";
import { ModelProvider } from "./base.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const DEPRECATED_MODEL_MAP: Record<string, string> = {
  "gemini-1.5-flash": "gemini-4-hydrogen",
  "gemini-1.5-pro": "gemini-4-neon",
  "gemini-pro": "gemini-4-hydrogen",
  "gemini-2.0-flash": "gemini-4-hydrogen",
  "gemini-2.0-pro": "gemini-4-neon",
  "gemini-2.0-flash-thinking": "gemini-4-hydrogen",
  "gemini-2.5-flash": "gemini-4-hydrogen",
  "gemini-2.5-pro": "gemini-4-neon",
};

const GEMINI_4_MODELS = new Set([
  "gemini-4-hydrogen",
  "gemini-4-neon",
  "gemini-4-argon",
  "gemini-4-carbon",
]);

function normalizeGeminiModel(raw?: string): string {
  const candidate = (raw || process.env.GEMINI_MODEL || "gemini-4-hydrogen").trim();
  return DEPRECATED_MODEL_MAP[candidate] || candidate || "gemini-4-hydrogen";
}

function toGenAiSchema(schema: Record<string, unknown>): Schema {
  const typeMap: Record<string, Type> = {
    object: Type.OBJECT,
    array: Type.ARRAY,
    string: Type.STRING,
    integer: Type.INTEGER,
    number: Type.NUMBER,
    boolean: Type.BOOLEAN,
  };

  const out: Record<string, unknown> = {};
  if (typeof schema.type === "string") {
    out.type = typeMap[schema.type.toLowerCase()] || Type.STRING;
  }
  if (Array.isArray(schema.enum)) {
    out.enum = schema.enum;
  }
  if (typeof schema.description === "string") {
    out.description = schema.description;
  }
  if (Array.isArray(schema.required)) {
    out.required = schema.required;
  }
  if (schema.items && typeof schema.items === "object") {
    out.items = toGenAiSchema(schema.items as Record<string, unknown>);
  }
  if (schema.properties && typeof schema.properties === "object") {
    const props: Record<string, Schema> = {};
    for (const [k, v] of Object.entries(schema.properties as Record<string, unknown>)) {
      if (v && typeof v === "object") {
        props[k] = toGenAiSchema(v as Record<string, unknown>);
      }
    }
    out.properties = props;
  }
  return out as Schema;
}

function formatGeminiError(err: unknown, modelName: string): { status?: number; message: string; retryable: boolean } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch = raw.match(/\b(400|401|403|404|429|500|502|503|504)\b/);
  const status = statusMatch ? Number(statusMatch[1]) : undefined;

  if (raw.includes("API_KEY_INVALID") || raw.includes("API key not valid") || status === 400 && raw.toLowerCase().includes("api key")) {
    return {
      status: 400,
      message: "Gemini API key is invalid. Please check GEMINI_API_KEY in Settings > Secrets.",
      retryable: false,
    };
  }
  if (raw.includes("PERMISSION_DENIED") || status === 403) {
    return {
      status: 403,
      message: "Gemini API permission denied (403). Please verify your GEMINI_API_KEY in Settings > Secrets.",
      retryable: false,
    };
  }
  if (raw.includes("NOT_FOUND") || status === 404) {
    return {
      status: 404,
      message: `Gemini model '${modelName}' was not found or is unsupported (404).`,
      retryable: false,
    };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || status === 429) {
    return {
      status: 429,
      message: "Gemini API quota exceeded (429). Check your plan or quota in Settings > Secrets.",
      retryable: true,
    };
  }

  const singleLine = raw.replace(/\s+/g, " ").trim();
  const retryable = status !== undefined && [429, 500, 502, 503, 504].includes(status);
  return {
    status,
    message: singleLine.length > 220 ? `${singleLine.slice(0, 220)}...` : singleLine,
    retryable,
  };
}

export class GeminiProvider extends ModelProvider {
  private readonly apiKey?: string;
  private readonly resolvedModel: string;

  constructor(apiKey?: string, modelName?: string) {
    const resolvedModel = normalizeGeminiModel(modelName);
    super(resolvedModel);
    this.resolvedModel = resolvedModel;
    this.apiKey = (apiKey || process.env.GEMINI_API_KEY || "").trim() || undefined;
  }

  private createClient(): GoogleGenAI {
    if (!this.apiKey) {
      throw new Error("GEMINI_API_KEY environment variable is not set. Configure it in Settings > Secrets.");
    }
    return new GoogleGenAI({
      apiKey: this.apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }

  async testConnection(): Promise<{ ok: boolean; reply?: string; latencyMs?: number; message: string }> {
    const start = Date.now();
    try {
      const ai = this.createClient();
      const response = await ai.models.generateContent({
        model: this.resolvedModel,
        contents: "Reply with the single word OK.",
      });
      const text = (response.text || "").trim();
      const latencyMs = Date.now() - start;
      if (!text) {
        return {
          ok: false,
          latencyMs,
          message: `${this.resolvedModel} responded with an empty reply.`,
        };
      }
      return {
        ok: true,
        reply: text.slice(0, 80),
        latencyMs,
        message: `Confirmed (${latencyMs}ms) — ${this.resolvedModel} replied: "${text.slice(0, 60)}"`,
      };
    } catch (err) {
      const parsed = formatGeminiError(err, this.resolvedModel);
      return { ok: false, latencyMs: Date.now() - start, message: parsed.message };
    }
  }

  async analyze(
    systemPrompt: string,
    userPrompt: string,
    responseSchema?: Record<string, unknown>,
    temperature: number = 0.1
  ): Promise<Record<string, unknown>> {
    const ai = this.createClient();
    const config: Record<string, unknown> = {
      systemInstruction: systemPrompt,
      responseMimeType: "application/json",
    };

    if (!GEMINI_4_MODELS.has(this.resolvedModel)) {
      config.temperature = temperature;
    }
    if (responseSchema) {
      config.responseSchema = toGenAiSchema(responseSchema);
    }

    const maxRetries = 3;
    let backoffMs = 1500;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: this.resolvedModel,
          contents: userPrompt,
          config,
        });
        const rawText = response.text || "";
        if (!rawText.trim()) {
          throw new Error("Gemini returned empty response text.");
        }
        return ModelProvider.extractJsonFromText(rawText);
      } catch (err) {
        const parsed = formatGeminiError(err, this.resolvedModel);
        if (parsed.retryable && attempt < maxRetries - 1) {
          await sleep(backoffMs);
          backoffMs *= 2;
          continue;
        }
        throw new Error(parsed.message);
      }
    }

    throw new Error("Failed to complete Gemini API call after maximum retries.");
  }
}
