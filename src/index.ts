#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { judgePrompt } from "./judge.js";
import { recordGrade, recordOutcome, getHistory, getStats } from "./history.js";
import { buildGuidance } from "./guidance.js";
import type { Provider } from "./types.js";
import { DEFAULT_ANTHROPIC_MODEL } from "./providers/anthropic.js";
import { DEFAULT_OPENAI_MODEL } from "./providers/openai.js";
import { DEFAULT_GOOGLE_MODEL } from "./providers/google.js";
import { DEFAULT_OPENROUTER_MODEL } from "./providers/openrouter.js";

const PROVIDER_ENV_KEYS: Record<Provider, string> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  google: "GOOGLE_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
};

const DEFAULT_MODELS: Record<Provider, string> = {
  anthropic: DEFAULT_ANTHROPIC_MODEL,
  openai: DEFAULT_OPENAI_MODEL,
  google: DEFAULT_GOOGLE_MODEL,
  openrouter: DEFAULT_OPENROUTER_MODEL,
};

function resolveProvider(): Provider {
  const configured = process.env.PROMPTEST_PROVIDER as Provider | undefined;
  if (configured && configured in PROVIDER_ENV_KEYS) return configured;
  // auto-detect from whichever key is set
  for (const p of Object.keys(PROVIDER_ENV_KEYS) as Provider[]) {
    if (process.env[PROVIDER_ENV_KEYS[p]]) return p;
  }
  return "anthropic";
}

function resolveApiKey(provider: Provider): string {
  const key = process.env[PROVIDER_ENV_KEYS[provider]];
  if (!key) {
    throw new Error(
      `No API key found for provider "${provider}". Set the ${PROVIDER_ENV_KEYS[provider]} environment variable in your MCP client config.`
    );
  }
  return key;
}

const server = new McpServer({
  name: "promptest-mcp",
  version: "0.1.0",
});

server.registerTool(
  "grade_prompt",
  {
    title: "Grade a prompt",
    description:
      "Scores a prompt you're about to send (or just sent) to an AI coding assistant against Promptest's validated 5-category rubric (Specificity, Clarity, Scope, Verification, Constraint Calibration). Returns an overall grade, category breakdown, and CRG-RIS-backed guidance. Returns a taskId — call log_outcome with that taskId once you know how it actually went, to build a personal track record of what your prompting style actually predicts.",
    inputSchema: {
      promptText: z.string().describe("The exact prompt text to grade."),
    },
  },
  async ({ promptText }) => {
    const provider = resolveProvider();
    const apiKey = resolveApiKey(provider);
    const model = process.env.PROMPTEST_MODEL || DEFAULT_MODELS[provider];

    const result = await judgePrompt(provider, apiKey, promptText, model);
    const taskId = recordGrade(promptText, result);
    const stats = getStats();
    const guidance = buildGuidance(result, stats);

    const summary = [
      `Grade: ${result.grade} (${result.overallScore}/100)`,
      result.headline,
      "",
      "Category breakdown:",
      ...result.categories.map((c) => `  - ${c.category}: ${c.score}/100 — ${c.comment}`),
      "",
      "Guidance:",
      ...guidance.map((g) => `  - ${g}`),
      "",
      `taskId: ${taskId} (pass this to log_outcome once you know how it actually went)`,
    ].join("\n");

    return {
      content: [{ type: "text", text: summary }],
      structuredContent: { taskId, result, guidance },
    };
  }
);

server.registerTool(
  "log_outcome",
  {
    title: "Log a real-world outcome for a graded prompt",
    description:
      "Records what actually happened after a prompt (previously scored via grade_prompt) was used — whether it succeeded, how many turns/messages it took to resolve, whether the fix stayed in scope, and whether the prompt named the bug's root cause and location. This is the data that lets Promptest MCP tell you what actually predicts good outcomes for YOUR prompting style, not just what the rubric guesses in the abstract.",
    inputSchema: {
      taskId: z.string().describe("The taskId returned by grade_prompt."),
      succeeded: z
        .boolean()
        .optional()
        .describe("Did the AI's response/fix actually work?"),
      turnsToResolve: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe("How many back-and-forth turns/messages it took to reach a working result."),
      scopeCreep: z
        .boolean()
        .optional()
        .describe("Did the AI change files/behavior beyond what was asked?"),
      filesChanged: z
        .array(z.string())
        .optional()
        .describe("List of files actually modified, if known."),
      namedRootCauseAndLocation: z
        .boolean()
        .optional()
        .describe(
          "Did the ORIGINAL prompt explicitly name the root cause and where the fix belongs (not just what was wrong)? This is the single strongest predictor CRG-RIS found for lower cost and correctly-scoped fixes."
        ),
      notes: z.string().optional().describe("Any free-text notes on what happened."),
    },
  },
  async (input) => {
    const updated = recordOutcome(input);
    if (!updated) {
      return {
        content: [
          {
            type: "text",
            text: `No graded prompt found with taskId "${input.taskId}". Call grade_prompt first to get a valid taskId.`,
          },
        ],
        isError: true,
      };
    }
    const stats = getStats();
    return {
      content: [
        {
          type: "text",
          text: [
            "Outcome logged.",
            `Your history: ${stats.totalGraded} prompts graded, ${stats.totalWithOutcome} with outcomes logged, ${stats.successRate !== null ? Math.round(stats.successRate * 100) + "% success rate" : "no success data yet"}.`,
          ].join("\n"),
        },
      ],
      structuredContent: { outcome: updated, stats },
    };
  }
);

server.registerTool(
  "get_prompting_history",
  {
    title: "Get your prompting history and stats",
    description:
      "Returns your personal history of graded prompts and logged outcomes, plus aggregate stats (average score, success rate, and — the key CRG-RIS finding — average turns-to-resolve when you named the root cause/fix location vs. when you didn't).",
    inputSchema: {
      limit: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe("Max number of recent entries to return. Omit for all."),
    },
  },
  async ({ limit }) => {
    const outcomes = getHistory(limit);
    const stats = getStats();
    const lines = [
      `Total prompts graded: ${stats.totalGraded}`,
      `Outcomes logged: ${stats.totalWithOutcome}`,
      `Average score: ${stats.averageScore}/100`,
      stats.successRate !== null
        ? `Success rate: ${Math.round(stats.successRate * 100)}%`
        : "Success rate: no data yet",
      stats.scopeCreepRate !== null
        ? `Scope creep rate: ${Math.round(stats.scopeCreepRate * 100)}%`
        : "Scope creep rate: no data yet",
    ];
    if (
      stats.averageTurnsWhenRootCauseNamed !== null &&
      stats.averageTurnsWhenNotNamed !== null
    ) {
      lines.push(
        `Avg turns when you named root cause/location: ${stats.averageTurnsWhenRootCauseNamed.toFixed(1)}`,
        `Avg turns when you didn't: ${stats.averageTurnsWhenNotNamed.toFixed(1)}`
      );
    }
    return {
      content: [{ type: "text", text: lines.join("\n") }],
      structuredContent: { stats, outcomes },
    };
  }
);

server.registerTool(
  "explain_rubric",
  {
    title: "Explain the prompting rubric",
    description:
      "Explains Promptest's 5-category rubric and the CRG-RIS study findings behind this MCP's guidance, without grading anything. Useful for understanding what the scores mean before you start.",
    inputSchema: {},
  },
  async () => {
    const text = [
      "Promptest scores prompts against 5 weighted categories:",
      "  - Specificity & Context (30%): concrete goals, stack, scope, constraints",
      "  - Structure & Clarity (25%): unambiguous, organized, internally consistent",
      "  - Scope Discipline (25%): one coherent change, not kitchen-sink or trivial",
      "  - Verification Awareness (15%): defines what success/tests look like",
      "  - Constraint Calibration (15%): right amount of freedom — not too vague, not over-specified",
      "",
      "CRG-RIS (Cortex Research Group Research Integrity Standard) evaluation found:",
      "  - The rubric reliably discriminates prompt quality (tight, reproducible scores; clean tier separation).",
      "  - On a real coding task, overall score alone did NOT reliably predict turns or cost.",
      "  - What DID predict lower cost (37-41% cheaper) and a correctly-scoped fix: whether the prompt",
      "    named the bug's root cause and WHERE the fix belongs, not just what was wrong.",
      "  - Full study: https://github.com/cortexresearch/promptest-crg-ris-study",
      "",
      "This MCP's guidance leans on that finding specifically, not just the rubric's own tip.",
    ].join("\n");
    return { content: [{ type: "text", text }] };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
