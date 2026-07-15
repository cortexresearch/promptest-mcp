import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { HistoryFile, Outcome, JudgeResult } from "./types.js";

const HISTORY_DIR = join(homedir(), ".promptest");
const HISTORY_PATH = join(HISTORY_DIR, "history.json");

function loadHistory(): HistoryFile {
  if (!existsSync(HISTORY_PATH)) {
    return { version: 1, outcomes: [] };
  }
  try {
    const raw = readFileSync(HISTORY_PATH, "utf-8");
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.outcomes)) {
      return parsed as HistoryFile;
    }
  } catch {
    // fall through to a fresh history rather than crashing on a corrupt file
  }
  return { version: 1, outcomes: [] };
}

function saveHistory(history: HistoryFile): void {
  if (!existsSync(HISTORY_DIR)) {
    mkdirSync(HISTORY_DIR, { recursive: true });
  }
  writeFileSync(HISTORY_PATH, JSON.stringify(history, null, 2));
}

export function recordGrade(promptText: string, judgeResult: JudgeResult): string {
  const history = loadHistory();
  const taskId = randomUUID();
  const outcome: Outcome = {
    taskId,
    promptText,
    gradedAt: new Date().toISOString(),
    judgeResult,
  };
  history.outcomes.push(outcome);
  saveHistory(history);
  return taskId;
}

export interface LogOutcomeInput {
  taskId: string;
  turnsToResolve?: number;
  succeeded?: boolean;
  scopeCreep?: boolean;
  filesChanged?: string[];
  namedRootCauseAndLocation?: boolean;
  notes?: string;
}

export function recordOutcome(input: LogOutcomeInput): Outcome | null {
  const history = loadHistory();
  const idx = history.outcomes.findIndex((o) => o.taskId === input.taskId);
  if (idx === -1) return null;

  const existing = history.outcomes[idx];
  const updated: Outcome = {
    ...existing,
    loggedAt: new Date().toISOString(),
    turnsToResolve: input.turnsToResolve ?? existing.turnsToResolve,
    succeeded: input.succeeded ?? existing.succeeded,
    scopeCreep: input.scopeCreep ?? existing.scopeCreep,
    filesChanged: input.filesChanged ?? existing.filesChanged,
    namedRootCauseAndLocation:
      input.namedRootCauseAndLocation ?? existing.namedRootCauseAndLocation,
    notes: input.notes ?? existing.notes,
  };
  history.outcomes[idx] = updated;
  saveHistory(history);
  return updated;
}

export function getHistory(limit?: number): Outcome[] {
  const history = loadHistory();
  const sorted = [...history.outcomes].sort((a, b) =>
    b.gradedAt.localeCompare(a.gradedAt)
  );
  return limit ? sorted.slice(0, limit) : sorted;
}

export interface HistoryStats {
  totalGraded: number;
  totalWithOutcome: number;
  averageScore: number;
  successRate: number | null; // null if no outcomes logged yet
  averageTurnsWhenRootCauseNamed: number | null;
  averageTurnsWhenNotNamed: number | null;
  scopeCreepRate: number | null;
}

export function getStats(): HistoryStats {
  const outcomes = getHistory();
  const totalGraded = outcomes.length;
  const withOutcome = outcomes.filter((o) => o.loggedAt !== undefined);
  const totalWithOutcome = withOutcome.length;

  const averageScore =
    totalGraded > 0
      ? outcomes.reduce((sum, o) => sum + o.judgeResult.overallScore, 0) / totalGraded
      : 0;

  const succeededCount = withOutcome.filter((o) => o.succeeded === true).length;
  const successRate = totalWithOutcome > 0 ? succeededCount / totalWithOutcome : null;

  const rootCauseNamed = withOutcome.filter(
    (o) => o.namedRootCauseAndLocation === true && typeof o.turnsToResolve === "number"
  );
  const rootCauseNotNamed = withOutcome.filter(
    (o) => o.namedRootCauseAndLocation === false && typeof o.turnsToResolve === "number"
  );

  const averageTurnsWhenRootCauseNamed =
    rootCauseNamed.length > 0
      ? rootCauseNamed.reduce((sum, o) => sum + (o.turnsToResolve ?? 0), 0) /
        rootCauseNamed.length
      : null;
  const averageTurnsWhenNotNamed =
    rootCauseNotNamed.length > 0
      ? rootCauseNotNamed.reduce((sum, o) => sum + (o.turnsToResolve ?? 0), 0) /
        rootCauseNotNamed.length
      : null;

  const withScopeCreepData = withOutcome.filter((o) => o.scopeCreep !== undefined);
  const scopeCreepRate =
    withScopeCreepData.length > 0
      ? withScopeCreepData.filter((o) => o.scopeCreep === true).length /
        withScopeCreepData.length
      : null;

  return {
    totalGraded,
    totalWithOutcome,
    averageScore: Math.round(averageScore * 10) / 10,
    successRate,
    averageTurnsWhenRootCauseNamed,
    averageTurnsWhenNotNamed,
    scopeCreepRate,
  };
}

export { HISTORY_PATH };
