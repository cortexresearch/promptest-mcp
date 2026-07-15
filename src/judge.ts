import type { JudgeResult, Provider } from "./types.js";
import { CATEGORIES } from "./rubric.js";
import { callAnthropic } from "./providers/anthropic.js";
import { callOpenAI } from "./providers/openai.js";
import { callGoogle } from "./providers/google.js";
import { callOpenRouter } from "./providers/openrouter.js";

export async function judgePrompt(
  provider: Provider,
  apiKey: string,
  input: string,
  model: string
): Promise<JudgeResult> {
  const raw = await callProvider(provider, apiKey, input, model);
  return parseJudgeResult(raw);
}

function callProvider(
  provider: Provider,
  apiKey: string,
  input: string,
  model: string
): Promise<string> {
  switch (provider) {
    case "anthropic":
      return callAnthropic(apiKey, input, model);
    case "openai":
      return callOpenAI(apiKey, input, model);
    case "google":
      return callGoogle(apiKey, input, model);
    case "openrouter":
      return callOpenRouter(apiKey, input, model);
  }
}

function parseJudgeResult(raw: string): JudgeResult {
  const jsonText = extractJson(raw);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    const looksTruncated = !jsonText.trim().endsWith("}");
    throw new Error(
      looksTruncated
        ? "The judge's response was cut off before it finished (likely an output length limit). Try again, or try a shorter prompt."
        : "The model didn't return valid JSON. Try again — this can happen occasionally."
    );
  }

  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("The model returned an unexpected response.");
  }
  const p = parsed as Record<string, unknown>;

  const overallScore = clampScore(p.overallScore);
  const grade = typeof p.grade === "string" ? p.grade.slice(0, 4) : "?";
  const headline =
    typeof p.headline === "string" ? p.headline : "No verdict returned.";

  const categoriesRaw = Array.isArray(p.categories) ? p.categories : [];
  const categories = CATEGORIES.map((defined, i) => {
    const c = categoriesRaw[i] as Record<string, unknown> | undefined;
    return {
      category: defined.label,
      score: clampScore(c?.score),
      comment: typeof c?.comment === "string" ? c.comment : "",
    };
  });

  const strengths = toStringArray(p.strengths).slice(0, 6);
  const weaknesses = toStringArray(p.weaknesses).slice(0, 6);
  const tip = typeof p.tip === "string" ? p.tip : "";

  const tokenEfficiency = parseTokenEfficiency(p.tokenEfficiency);
  const rewrite = parseRewrite(p.rewrite);

  return {
    overallScore,
    grade,
    headline,
    categories,
    strengths,
    weaknesses,
    tip,
    tokenEfficiency,
    rewrite,
  };
}

function parseTokenEfficiency(value: unknown): JudgeResult["tokenEfficiency"] {
  const v = (value ?? {}) as Record<string, unknown>;
  const verdict =
    v.verdict === "loose" || v.verdict === "restrictive"
      ? v.verdict
      : "efficient";
  const rawWasted =
    typeof v.estimatedWastedTokens === "number"
      ? v.estimatedWastedTokens
      : Number(v.estimatedWastedTokens);
  const estimatedWastedTokens = Number.isFinite(rawWasted)
    ? Math.max(0, Math.round(rawWasted))
    : 0;
  const reasoning = typeof v.reasoning === "string" ? v.reasoning : "";
  return { verdict, estimatedWastedTokens, reasoning };
}

function parseRewrite(value: unknown): JudgeResult["rewrite"] {
  const v = (value ?? {}) as Record<string, unknown>;
  return {
    improvedPrompt:
      typeof v.improvedPrompt === "string" ? v.improvedPrompt : "",
    predictedOutcome:
      typeof v.predictedOutcome === "string" ? v.predictedOutcome : "",
  };
}

function extractJson(text: string): string {
  const trimmed = text.trim();
  // Only treat a fence as the JSON wrapper if it opens at the very start of the
  // response — a fence appearing later is real content (e.g. an example code
  // block inside a JSON string value like "rewrite.improvedPrompt") and must
  // not be mistaken for the outer envelope.
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```\s*$/i);
  if (fenceMatch) return fenceMatch[1].trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start !== -1 && end !== -1 && end > start) {
    return trimmed.slice(start, end + 1);
  }
  return trimmed;
}

function clampScore(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string");
}
