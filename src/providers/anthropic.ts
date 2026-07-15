import { JUDGE_SYSTEM_PROMPT, buildUserMessage } from "../rubric.js";

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

export interface ModelOption {
  id: string;
  label: string;
}

export const ANTHROPIC_MODELS: ModelOption[] = [
  { id: "claude-sonnet-5", label: "Claude Sonnet 5" },
  { id: "claude-opus-4-8", label: "Claude Opus 4.8" },
  { id: "claude-haiku-4-5", label: "Claude Haiku 4.5" },
  { id: "claude-opus-4-7", label: "Claude Opus 4.7 (legacy)" },
  { id: "claude-sonnet-4-6", label: "Claude Sonnet 4.6 (legacy)" },
];

export const DEFAULT_ANTHROPIC_MODEL = ANTHROPIC_MODELS[0].id;

export async function callAnthropic(
  apiKey: string,
  input: string,
  model: string
): Promise<string> {
  const res = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 4000,
      system: JUDGE_SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildUserMessage(input) }],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Anthropic API error (${res.status}): ${extractErrorMessage(body) || res.statusText}`
    );
  }

  const data = await res.json();
  const text = data?.content?.[0]?.text;
  if (typeof text !== "string") {
    throw new Error("Anthropic API returned an unexpected response shape.");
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
