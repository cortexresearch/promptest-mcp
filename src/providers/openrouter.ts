import { JUDGE_SYSTEM_PROMPT, buildUserMessage } from "../rubric.js";
import type { ModelOption } from "./anthropic.js";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

export const OPENROUTER_MODELS: ModelOption[] = [
  { id: "anthropic/claude-sonnet-5", label: "Claude Sonnet 5 (Anthropic)" },
  { id: "openai/gpt-5.1", label: "GPT-5.1 (OpenAI)" },
  { id: "google/gemini-3-pro-preview", label: "Gemini 3 Pro (Google)" },
  { id: "x-ai/grok-4", label: "Grok 4 (xAI)" },
  { id: "deepseek/deepseek-v3.2", label: "DeepSeek V3.2" },
  { id: "meta-llama/llama-4-maverick", label: "Llama 4 Maverick (Meta)" },
  { id: "mistralai/mistral-large-2411", label: "Mistral Large" },
  { id: "qwen/qwen3-max", label: "Qwen3 Max (Alibaba)" },
];

export const DEFAULT_OPENROUTER_MODEL = OPENROUTER_MODELS[0].id;

export async function callOpenRouter(
  apiKey: string,
  input: string,
  model: string
): Promise<string> {
  const res = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
      "HTTP-Referer": "https://promptest.cortexresearch.group",
      "X-Title": "Promptest MCP",
    },
    body: JSON.stringify({
      model,
      max_tokens: 4000,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: JUDGE_SYSTEM_PROMPT },
        { role: "user", content: buildUserMessage(input) },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `OpenRouter API error (${res.status}): ${extractErrorMessage(body) || res.statusText}`
    );
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string") {
    throw new Error("OpenRouter API returned an unexpected response shape.");
  }
  return text;
}

function extractErrorMessage(body: string): string | null {
  try {
    const parsed = JSON.parse(body);
    return parsed?.error?.message ?? null;
  } catch {
    return null;
  }
}
