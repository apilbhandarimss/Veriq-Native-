import { ModelProvider } from "./base.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class OpenAICompatibleProvider extends ModelProvider {
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly temperatureOverride?: number;

  constructor(options?: {
    baseUrl?: string;
    apiKey?: string;
    envKeyVar?: string;
    modelName?: string;
    temperature?: number;
  }) {
    const resolvedModel = options?.modelName || process.env.LOCAL_MODEL || "gpt-4o-mini";
    super(resolvedModel);
    this.baseUrl = (options?.baseUrl || process.env.OPENAI_BASE_URL || "http://localhost:1234/v1").replace(/\/+$/, "");
    const envVar = options?.envKeyVar?.trim();
    this.apiKey = options?.apiKey || (envVar ? process.env[envVar] : undefined) || process.env.OPENAI_API_KEY || process.env.LOCAL_API_KEY;
    this.temperatureOverride = options?.temperature;
  }

  async analyze(
    systemPrompt: string,
    userPrompt: string,
    responseSchema?: Record<string, unknown>,
    temperature: number = 0.1
  ): Promise<Record<string, unknown>> {
    const endpoint = this.baseUrl.endsWith("/chat/completions")
      ? this.baseUrl
      : `${this.baseUrl}/chat/completions`;

    let augmentedPrompt = userPrompt;
    if (responseSchema) {
      augmentedPrompt +=
        `\n\nCRITICAL: Respond ONLY with a valid JSON object matching this schema:\n` +
        `${JSON.stringify(responseSchema, null, 2)}\nDo not include markdown or text outside the JSON.`;
    }

    const payload: Record<string, unknown> = {
      model: this.modelName,
      temperature: this.temperatureOverride ?? temperature,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: augmentedPrompt },
      ],
    };

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    const maxRetries = 2;
    let backoffMs = 1500;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 90000);
      try {
        const resp = await fetch(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (!resp.ok) {
          const errorBody = await resp.text();
          if ([429, 500, 502, 503].includes(resp.status) && attempt < maxRetries - 1) {
            await sleep(backoffMs);
            backoffMs *= 2;
            continue;
          }
          throw new Error(`Endpoint error (HTTP ${resp.status}): ${errorBody}`);
        }

        const json = await ModelProvider.parseJsonResponse<{
          choices?: Array<{ message?: { content?: string } }>;
        }>(resp, "OpenAI-compatible endpoint");
        const rawText = json.choices?.[0]?.message?.content || "";
        return ModelProvider.extractJsonFromText(rawText);
      } catch (err) {
        if (attempt < maxRetries - 1 && err instanceof TypeError) {
          await sleep(backoffMs);
          backoffMs *= 2;
          continue;
        }
        throw err;
      } finally {
        clearTimeout(timeout);
      }
    }

    throw new Error("Failed to complete OpenAI-compatible API call.");
  }
}
