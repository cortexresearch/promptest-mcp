import { JUDGE_SYSTEM_PROMPT, buildUserMessage } from "../rubric.js";
import type { ModelOption } from "./anthropic.js";

export const GOOGLE_MODELS: ModelOption[] = [
  { id: "gemini-3.1-pro-preview", label: "Gemini 3.1 Pro (preview)" },
  { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash" },
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash Lite" },
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
];

export const DEFAULT_GOOGLE_MODEL = GOOGLE_MODELS[0].id;

export async function callGoogle(
  apiKey: string,
  input: string,
  model: string
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: JUDGE_SYSTEM_PROMPT }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: buildUserMessage(input) }],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        maxOutputTokens: 4000,
      },
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Google API error (${res.status}): ${extractErrorMessage(body) || res.statusText}`
    );
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== "string") {
    throw new Error("Google API returned an unexpected response shape.");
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
