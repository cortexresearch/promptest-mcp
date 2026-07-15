export type Provider = "anthropic" | "openai" | "google" | "openrouter";

export interface CategoryScore {
  category: string;
  score: number; // 0-100
  comment: string;
}

export interface TokenEfficiency {
  verdict: "efficient" | "loose" | "restrictive";
  estimatedWastedTokens: number;
  reasoning: string;
}

export interface Rewrite {
  improvedPrompt: string;
  predictedOutcome: string;
}

export interface JudgeResult {
  overallScore: number; // 0-100
  grade: string; // e.g. "A-", "B+"
  headline: string;
  categories: CategoryScore[];
  strengths: string[];
  weaknesses: string[];
  tip: string;
  tokenEfficiency: TokenEfficiency;
  rewrite: Rewrite;
}

export interface Outcome {
  taskId: string;
  promptText: string;
  gradedAt: string; // ISO timestamp of the grade_prompt call
  judgeResult: JudgeResult;
  loggedAt?: string; // ISO timestamp of the log_outcome call
  turnsToResolve?: number;
  succeeded?: boolean;
  scopeCreep?: boolean;
  filesChanged?: string[];
  namedRootCauseAndLocation?: boolean; // did the prompt name WHERE the fix belongs, not just what's wrong
  notes?: string;
}

export interface HistoryFile {
  version: 1;
  outcomes: Outcome[];
}
