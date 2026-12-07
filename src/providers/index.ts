import { ModelProvider } from "./base.js";
import { GeminiProvider } from "./gemini.js";
import { ClaudeProvider } from "./claude.js";
import { LocalGemmaProvider } from "./local.js";
import { MockProvider } from "./mock.js";
import { OpenAICompatibleProvider } from "./openaiCompatible.js";
import { ModelProfile } from "../core/modelRegistry.js";

export {
  ModelProvider,
  GeminiProvider,
  ClaudeProvider,
  LocalGemmaProvider,
  MockProvider,
  OpenAICompatibleProvider,
};

export function getProviderFromProfile(profile: ModelProfile): ModelProvider {
  const envKey = profile.envKeyVar ? process.env[profile.envKeyVar] : undefined;

  switch (profile.providerType) {
    case "gemini":
      return new GeminiProvider(envKey, profile.modelId);
    case "claude":
      return new ClaudeProvider(envKey, profile.modelId);
    case "ollama":
      return new LocalGemmaProvider(profile.baseUrl, profile.modelId, envKey);
    case "openai-compatible":
      return new OpenAICompatibleProvider({
        baseUrl: profile.baseUrl,
        apiKey: envKey,
        envKeyVar: profile.envKeyVar,
        modelName: profile.modelId,
        temperature: profile.temperature,
      });
    case "mock":
    default:
      return new MockProvider(profile.modelId);
  }
}

export function getProvider(
  name?: string,
  apiKey?: string,
  modelName?: string
): ModelProvider {
  const providerName = (
    name ||
    process.env.VERIQ_DEFAULT_PROVIDER ||
    "mock"
  ).toLowerCase();

  if (providerName === "gemini" || providerName === "google") {
    return new GeminiProvider(apiKey, modelName);
  }
  if (providerName === "claude" || providerName === "anthropic") {
    return new ClaudeProvider(apiKey, modelName);
  }
  if (providerName === "local" || providerName === "gemma" || providerName === "ollama") {
    return new LocalGemmaProvider(undefined, modelName);
  }
  if (providerName === "openai" || providerName === "openai-compatible") {
    return new OpenAICompatibleProvider({ apiKey, modelName });
  }
  if (providerName === "mock" || providerName === "test") {
    return new MockProvider();
  }

  throw new Error(`Unknown provider: '${providerName}'. Supported: gemini, claude, local, openai-compatible, mock`);
}
