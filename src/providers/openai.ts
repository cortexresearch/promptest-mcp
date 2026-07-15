import { JUDGE_SYSTEM_PROMPT, buildUserMessage } from "../rubric.js";
import type { ModelOption } from "./anthropic.js";

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";

export const OPENAI_MODELS: ModelOption[] = [
  { id: "gpt-5.6", label: "GPT-5.6" },
  { id: "gpt-5.6-terra", label: "GPT-5.6 Terra (mid-tier)" },
  { id: "gpt-5.6-luna", label: "GPT-5.6 Luna (budget)" },
  { id: "gpt-5.1", label: "GPT-5.1" },
  { id: "gpt-4o-mini", label: "GPT-4o mini (legacy)" },
];

export const DEFAULT_OPENAI_MODEL = OPENAI_MODELS[0].id;

export async function callOpenAI(
  apiKey: string,
  input: string,
  model: string
): Promise<string> {
  const res = await fetch(OPENAI_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      max_completion_tokens: 4000,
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
      `OpenAI API error (${res.status}): ${extractErrorMessage(body) || res.statusText}`
    );
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string") {
    throw new Error("OpenAI API returned an unexpected response shape.");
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
