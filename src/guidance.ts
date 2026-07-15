import type { JudgeResult } from "./types.js";
import type { HistoryStats } from "./history.js";

/**
 * Guidance grounded in the CRG-RIS study of Promptest's rubric
 * (github.com/cortexresearch/promptest-crg-ris-study). That study found the
 * rubric's overall score reliably discriminates prompt quality (Layer 1),
 * but on a real coding task, the single dimension that predicted lower cost
 * and a correctly-scoped fix was NOT overall score — it was whether the
 * prompt named the bug's root cause and its intended fix location. This
 * function surfaces that finding directly rather than just restating the
 * rubric's own tip.
 */
export function buildGuidance(result: JudgeResult, stats: HistoryStats | null): string[] {
  const notes: string[] = [];

  const calibration = result.categories.find((c) => c.category === "Constraint Calibration");
  const specificity = result.categories.find((c) => c.category === "Specificity & Context");

  const looksVague =
    (specificity?.score ?? 100) < 60 || (calibration?.score ?? 100) < 60;

  if (looksVague) {
    notes.push(
      "CRG-RIS finding: prompts that don't name WHERE the fix belongs (not just what's wrong) cost 37-41% more in a real coding task, even when the AI still eventually got it right. If you know which file or function is likely responsible, say so explicitly."
    );
  }

  if (result.tokenEfficiency.verdict === "loose") {
    notes.push(
      `This prompt is calibrated loose: ${result.tokenEfficiency.reasoning}`
    );
  } else if (result.tokenEfficiency.verdict === "restrictive") {
    notes.push(
      `This prompt is calibrated restrictive: ${result.tokenEfficiency.reasoning} Consider trusting the AI with implementation details you don't have a hard requirement on — over-specifying can produce broader, less-reviewed changes than necessary.`
    );
  }

  if (stats && stats.totalWithOutcome >= 3) {
    if (
      stats.averageTurnsWhenRootCauseNamed !== null &&
      stats.averageTurnsWhenNotNamed !== null
    ) {
      notes.push(
        `Your own history: prompts where you named the root cause/location averaged ${stats.averageTurnsWhenRootCauseNamed.toFixed(1)} turns to resolve, vs. ${stats.averageTurnsWhenNotNamed.toFixed(1)} turns when you didn't.`
      );
    }
    if (stats.scopeCreepRate !== null && stats.scopeCreepRate > 0.3) {
      notes.push(
        `Your history shows scope creep on ${Math.round(stats.scopeCreepRate * 100)}% of logged outcomes — consider adding an explicit "don't change X" boundary to your prompts, the way the highest-scoring CRG-RIS prompts did.`
      );
    }
  }

  notes.push(result.tip);

  return notes;
}
