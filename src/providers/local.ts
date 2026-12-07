import { ModelProvider } from "./base.js";

export class LocalGemmaProvider extends ModelProvider {
  private readonly host: string;
  private readonly apiKey?: string;

  constructor(host?: string, modelName?: string, apiKey?: string) {
    const resolvedModel = modelName || process.env.LOCAL_MODEL || "gemma2:9b";
    super(resolvedModel);
    this.host = host || process.env.OLLAMA_HOST || "http://localhost:11434";
    this.apiKey = apiKey || process.env.LOCAL_API_KEY;
  }

  async analyze(
    systemPrompt: string,
    userPrompt: string,
    responseSchema?: Record<string, unknown>,
    temperature: number = 0.1
  ): Promise<Record<string, unknown>> {
    const endpoint = `${this.host.replace(/\/+$/, "")}/api/generate`;
    let schemaInstruction = "";
    if (responseSchema) {
      schemaInstruction = `\nCRITICAL: Respond ONLY with valid JSON matching:\n${JSON.stringify(responseSchema)}\nNo markdown commentary.`;
    }

    const promptCombined = `<start_of_turn>user\n${systemPrompt}\n\n${userPrompt}${schemaInstruction}<end_of_turn>\n<start_of_turn>model\n`;

    const payload = {
      model: this.modelName,
      prompt: promptCombined,
      stream: false,
      format: "json",
      options: {
        temperature,
        num_ctx: 8192,
      },
    };

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 120000);
    try {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const errorBody = await resp.text();
        throw new Error(`Ollama API error (HTTP ${resp.status}): ${errorBody}`);
      }

      const resultJson = await ModelProvider.parseJsonResponse<{ response?: string }>(resp, "Ollama");
      return ModelProvider.extractJsonFromText(resultJson.response || "");
    } catch (err) {
      throw new Error(
        `Could not connect to Local Ollama instance at ${this.host}. Ensure Ollama is running and model '${this.modelName}' is pulled. Details: ${String(err)}`
      );
    } finally {
      clearTimeout(timeout);
    }
  }
}
