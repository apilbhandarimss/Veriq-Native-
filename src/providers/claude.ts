import { ModelProvider } from "./base.js";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class ClaudeProvider extends ModelProvider {
  private readonly apiKey?: string;

  constructor(apiKey?: string, modelName?: string) {
    const resolvedModel = modelName || process.env.ANTHROPIC_MODEL || "claude-3-5-sonnet-20241022";
    super(resolvedModel);
    this.apiKey = apiKey || process.env.ANTHROPIC_API_KEY;
  }

  async analyze(
    systemPrompt: string,
    userPrompt: string,
    responseSchema?: Record<string, unknown>,
    temperature: number = 0.1
  ): Promise<Record<string, unknown>> {
    if (!this.apiKey) {
      throw new Error("ANTHROPIC_API_KEY environment variable is not set.");
    }

    const endpoint = "https://api.anthropic.com/v1/messages";
    let augmentedPrompt = userPrompt;
    if (responseSchema) {
      augmentedPrompt +=
        `\n\nCRITICAL: Respond ONLY with a valid JSON object matching this schema:\n` +
        `${JSON.stringify(responseSchema, null, 2)}\nDo not include any explanation outside the JSON.`;
    }

    const payload = {
      model: this.modelName,
      max_tokens: 4096,
      temperature,
      system: systemPrompt,
      messages: [{ role: "user", content: augmentedPrompt }],
    };

    const maxRetries = 3;
    let backoffMs = 2000;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 60000);
      try {
        const resp = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": this.apiKey,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        if (!resp.ok) {
          const errorBody = await resp.text();
          if ([429, 500, 529].includes(resp.status) && attempt < maxRetries - 1) {
            await sleep(backoffMs);
            backoffMs *= 2;
            continue;
          }
          const nonRetryable = new Error(`Claude API error (HTTP ${resp.status}): ${errorBody.slice(0, 220)}`);
          (nonRetryable as Error & { nonRetryable?: boolean }).nonRetryable = true;
          throw nonRetryable;
        }

        const resultJson = await ModelProvider.parseJsonResponse<{
          content?: Array<{ type?: string; text?: string }>;
        }>(resp, "Claude API");
        const contentBlocks = resultJson.content || [];
        const rawText = contentBlocks
          .filter((b) => b.type === "text")
          .map((b) => b.text || "")
          .join("");
        return ModelProvider.extractJsonFromText(rawText);
      } catch (err) {
        if ((err as Error & { nonRetryable?: boolean })?.nonRetryable) {
          throw err;
        }
        if (attempt < maxRetries - 1) {
          await sleep(backoffMs);
          backoffMs *= 2;
          continue;
        }
        throw err;
      } finally {
        clearTimeout(timeout);
      }
    }

    throw new Error("Failed to complete Claude API call after retries.");
  }
}
