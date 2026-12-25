import { describe, expect, it } from "vitest";

import {
  activityCounts,
  type ContextInput,
  cacheHitText,
  compactionWarning,
  contextPercent,
  contextUsage,
  costText,
  elapsedTime,
  gitStats,
  modelBadge,
  modelRef,
  outputSpeedText,
  projectNameFromPath,
  recentToolFailure,
  sessionTokensText,
  toolActivity,
  toolTarget,
} from "./hud-format.js";

const context = (input: Partial<ContextInput>): ContextInput => ({
  messages: [],
  models: [],
  ...input,
});

describe("modelRef", () => {
  it("uses the latest assistant model when the session model is unavailable", () => {
    expect(
      modelRef(undefined, [{ type: "assistant", model: { providerID: "anthropic", id: "claude-sonnet" } }]),
    ).toEqual({ providerID: "anthropic", id: "claude-sonnet" });
  });
});

describe("modelBadge", () => {
  const models = [
    {
      providerID: "anthropic",
      id: "claude-opus-4-5",
      limit: { context: 200_000 },
      name: "Claude Opus 4.5 (1M context)",
    },
  ];

  it("formats the model name without the Claude prefix or window suffix", () => {
    expect(modelBadge({ providerID: "anthropic", id: "claude-opus-4-5" }, models)).toBe("[Opus 4.5]");
  });

  it("appends the variant to the badge", () => {
    expect(modelBadge({ providerID: "anthropic", id: "claude-opus-4-5", variant: "high" }, models, "high")).toBe(
      "[Opus 4.5 high]",
    );
  });

  it("hides OpenCode's stored default variant", () => {
    expect(modelBadge({ providerID: "anthropic", id: "claude-opus-4-5" }, models, "default")).toBe("[Opus 4.5]");
  });

  it("falls back to the model id without a matching catalog entry", () => {
    expect(modelBadge({ providerID: "openai", id: "gpt-5.6" }, models)).toBe("[gpt-5.6]");
  });

  it("omits the badge without a selected model", () => {
    expect(modelBadge(undefined, models)).toBeUndefined();
  });
});

describe("costText", () => {
  it("formats native USD session cost", () => {
    expect(costText(12.344)).toBe("$12.34");
    expect(costText(0.456)).toBe("$0.46");
    expect(costText(0.0043)).toBe("$0.0043");
  });

  it("hides free, unpriced, and invalid costs", () => {
    expect(costText(0)).toBeUndefined();
    expect(costText(-1)).toBeUndefined();
    expect(costText(undefined)).toBeUndefined();
    expect(costText(Number.NaN)).toBeUndefined();
  });
});

describe("projectNameFromPath", () => {
  it("returns the trailing folder name", () => {
    expect(projectNameFromPath("/Users/dev/Documents/opencode-hud")).toBe("opencode-hud");
    expect(projectNameFromPath("/Users/dev/opencode-hud/")).toBe("opencode-hud");
  });

  it("omits the name for root or empty paths", () => {
    expect(projectNameFromPath("/")).toBeUndefined();
    expect(projectNameFromPath("")).toBeUndefined();
  });
});

describe("sessionTokensText", () => {
  it("formats cumulative tokens with an in, out, and cache breakdown", () => {
    expect(sessionTokensText({ input: 1_000, output: 500, reasoning: 0, cache: { read: 2_000, write: 100 } })).toBe(
      "Tokens 3.6k (in: 1.0k, out: 500, cache: 2.1k)",
    );
  });

  it("uses an uppercase M for millions to avoid clashing with minutes", () => {
    expect(
      sessionTokensText({ input: 2_500_000, output: 500_000, reasoning: 0, cache: { read: 1_000_000, write: 0 } }),
    ).toBe("Tokens 4.0M (in: 2.5M, out: 500k, cache: 1.0M)");
  });

  it("moves to the next unit instead of rounding up to 1000k", () => {
    expect(sessionTokensText({ input: 999_600, output: 9_960, reasoning: 0, cache: { read: 0, write: 0 } })).toBe(
      "Tokens 1.0M (in: 1.0M, out: 10k, cache: 0)",
    );
  });

  it("omits empty, missing, and invalid totals", () => {
    expect(sessionTokensText(undefined)).toBeUndefined();
    expect(sessionTokensText({ input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } })).toBeUndefined();
    expect(
      sessionTokensText({ input: Number.NaN, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }),
    ).toBeUndefined();
  });
});

describe("cacheHitText", () => {
  it("formats the cache hit rate of the latest assistant turn", () => {
    expect(
      cacheHitText([
        { type: "assistant", tokens: { input: 300, output: 0, reasoning: 0, cache: { read: 299_700, write: 0 } } },
      ]),
    ).toBe("Cache 99.9%");
  });

  it("snaps a perfect hit rate to 100 percent", () => {
    expect(
      cacheHitText([
        { type: "assistant", tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 100, write: 0 } } },
      ]),
    ).toBe("Cache 100%");
  });

  it("counts cache writes as misses", () => {
    expect(
      cacheHitText([
        { type: "assistant", tokens: { input: 10, output: 0, reasoning: 0, cache: { read: 40, write: 50 } } },
      ]),
    ).toBe("Cache 40.0%");
  });

  it("omits the rate without tokens or without cache and input", () => {
    expect(cacheHitText([])).toBeUndefined();
    expect(cacheHitText([{ type: "assistant" }])).toBeUndefined();
    expect(
      cacheHitText([
        { type: "assistant", tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } } },
      ]),
    ).toBeUndefined();
  });
});

describe("contextUsage", () => {
  it("uses input, output, reasoning, and cached tokens against the model limit", () => {
    expect(
      contextUsage(
        context({
          model: { providerID: "openai", id: "gpt-5.6" },
          models: [{ providerID: "openai", id: "gpt-5.6", limit: { context: 100_000 } }],
          messages: [
            {
              type: "assistant",
              tokens: { input: 35_000, output: 2_000, reasoning: 3_000, cache: { read: 10_000, write: 0 } },
            },
          ],
        }),
      ),
    ).toBe("Context ████████░░░░░░░░ 50%  50k / 100k");
  });

  it("caps context usage at 100 percent", () => {
    expect(
      contextUsage(
        context({
          model: { providerID: "openai", id: "gpt-5.6" },
          models: [{ providerID: "openai", id: "gpt-5.6", limit: { context: 10 } }],
          messages: [
            { type: "assistant", tokens: { input: 11, output: 0, reasoning: 0, cache: { read: 0, write: 0 } } },
          ],
        }),
      ),
    ).toBe("Context ████████████████ 100%  11 / 10");
  });

  it("uses the token-bearing assistant model after a session model switch", () => {
    expect(
      contextUsage(
        context({
          model: { providerID: "openai", id: "new-model" },
          models: [
            { providerID: "openai", id: "old-model", limit: { context: 100 } },
            { providerID: "openai", id: "new-model", limit: { context: 20 } },
          ],
          messages: [
            {
              type: "assistant",
              model: { providerID: "openai", id: "old-model" },
              tokens: { input: 50, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
            },
          ],
        }),
      ),
    ).toBe("Context ████████░░░░░░░░ 50%  50 / 100");
  });

  it("keeps the latest completed usage while a newer assistant message streams", () => {
    expect(
      contextUsage(
        context({
          model: { providerID: "openai", id: "gpt-5.6" },
          models: [{ providerID: "openai", id: "gpt-5.6", limit: { context: 100 } }],
          messages: [
            { type: "assistant", tokens: { input: 25, output: 0, reasoning: 0, cache: { read: 0, write: 0 } } },
            { type: "assistant" },
          ],
        }),
      ),
    ).toBe("Context ████░░░░░░░░░░░░ 25%  25 / 100");
  });

  it("omits usage without a matching model or assistant token usage", () => {
    expect(contextUsage(context({ messages: [{ type: "assistant" }] }))).toBeUndefined();
  });

  it("omits usage with invalid token values", () => {
    expect(
      contextUsage(
        context({
          model: { providerID: "openai", id: "gpt-5.6" },
          models: [{ providerID: "openai", id: "gpt-5.6", limit: { context: 10 } }],
          messages: [
            { type: "assistant", tokens: { input: Number.NaN, output: 0, reasoning: 0, cache: { read: 0, write: 0 } } },
          ],
        }),
      ),
    ).toBeUndefined();
  });
});

describe("contextPercent", () => {
  it("returns native usage as a compact percentage", () => {
    expect(
      contextPercent(
        context({
          model: { providerID: "openai", id: "gpt-5.6" },
          models: [{ providerID: "openai", id: "gpt-5.6", limit: { context: 100_000 } }],
          messages: [
            {
              type: "assistant",
              tokens: { input: 35_000, output: 2_000, reasoning: 3_000, cache: { read: 10_000, write: 0 } },
            },
          ],
        }),
      ),
    ).toBe(50);
  });

  it("omits the percentage when usage cannot be derived", () => {
    expect(contextPercent(context({ messages: [{ type: "assistant" }] }))).toBeUndefined();
  });
});

describe("usage after compaction", () => {
  const used = {
    type: "assistant" as const,
    tokens: { input: 92, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
  };
  const percent = (messages: ContextInput["messages"]) =>
    contextPercent({
      model: { providerID: "openai", id: "gpt-5.6" },
      models: [{ providerID: "openai", id: "gpt-5.6", limit: { context: 100 } }],
      messages,
    });

  it("drops usage recorded before a completed compaction", () => {
    expect(percent([used, { type: "compaction", status: "completed" }])).toBeUndefined();
    expect(percent([{ type: "compaction", status: "completed" }, used])).toBe(92);
  });

  it("keeps usage while a compaction runs or after it failed", () => {
    expect(percent([used, { type: "compaction", status: "running" }])).toBe(92);
    expect(percent([used, { type: "compaction", status: "failed" }])).toBe(92);
  });
});

describe("outputSpeedText", () => {
  const step = (output: number, time: { created: number; firstToken?: number; streamed?: number }, reasoning = 0) => ({
    type: "assistant" as const,
    time,
    tokens: { input: 0, output, reasoning, cache: { read: 0, write: 0 } },
  });

  it("weights every step of the latest turn by its streaming time", () => {
    expect(
      outputSpeedText([
        step(9_000, { created: 0, firstToken: 0, streamed: 10_000 }),
        { type: "user" },
        step(100, { created: 0, firstToken: 5_000, streamed: 6_000 }),
        step(200, { created: 20_000, firstToken: 21_000, streamed: 25_000 }),
      ]),
    ).toBe("out: 60.0 tok/s");
  });

  it("keeps the previous turn until a new response has streamed", () => {
    const previous = step(100, { created: 0, firstToken: 0, streamed: 2_000 });
    expect(outputSpeedText([previous, { type: "user" }, step(5, { created: 3_000 })])).toBe("out: 50.0 tok/s");
  });

  it("counts from the request for bursts, hidden reasoning, and missing first tokens", () => {
    expect(outputSpeedText([step(100, { created: 0, firstToken: 1_999, streamed: 2_000 })])).toBe("out: 50.0 tok/s");
    expect(outputSpeedText([step(20, { created: 0, firstToken: 1_000, streamed: 2_000 }, 80)])).toBe("out: 50.0 tok/s");
    expect(outputSpeedText([step(100, { created: 0, streamed: 2_000 })])).toBe("out: 50.0 tok/s");
  });

  it("omits the speed without a streamed response", () => {
    expect(outputSpeedText([])).toBeUndefined();
    expect(outputSpeedText([{ type: "assistant" }])).toBeUndefined();
    expect(outputSpeedText([step(100, { created: 5, firstToken: 5, streamed: 5 })])).toBeUndefined();
  });
});

describe("activityCounts", () => {
  it("lists only running kinds with singular and plural labels", () => {
    expect(activityCounts({ agents: 2, shells: 1, tools: 0 })).toBe("◐ 2 agents, 1 shell");
    expect(activityCounts({ agents: 0, shells: 0, tools: 0 })).toBeUndefined();
  });
});

describe("compactionWarning", () => {
  it("warns when context usage reaches the threshold", () => {
    expect(compactionWarning(79, 80)).toBe(false);
    expect(compactionWarning(80, 80)).toBe(true);
    expect(compactionWarning(100, 80)).toBe(true);
  });

  it("honors a custom threshold", () => {
    expect(compactionWarning(70, 70)).toBe(true);
    expect(compactionWarning(71, 90)).toBe(false);
  });

  it("omits the warning without a valid context percentage", () => {
    expect(compactionWarning(undefined, 80)).toBe(false);
    expect(compactionWarning(Number.NaN, 80)).toBe(false);
  });
});

describe("gitStats", () => {
  it("builds colored line and file-change segments", () => {
    expect(
      gitStats([
        { status: "modified", additions: 2, deletions: 1 },
        { status: "added", additions: 3, deletions: 0 },
        { status: "deleted", additions: 0, deletions: 4 },
      ]),
    ).toEqual([
      { text: "+5", kind: "added" },
      { text: "-5", kind: "deleted" },
      { text: "M1", kind: "modified" },
      { text: "A1", kind: "added" },
      { text: "D1", kind: "deleted" },
    ]);
  });

  it("omits zero segments and returns none for a clean worktree", () => {
    expect(gitStats([{ status: "deleted", additions: 0, deletions: 4 }])).toEqual([
      { text: "-4", kind: "deleted" },
      { text: "D1", kind: "deleted" },
    ]);
    expect(gitStats([])).toEqual([]);
  });
});

describe("toolActivity", () => {
  it("groups tool activity by state and name", () => {
    expect(
      toolActivity([
        { name: "Read", state: { status: "completed" } },
        { name: "Read", state: { status: "completed" } },
        { name: "Edit", state: { status: "running" } },
        { name: "Bash", state: { status: "error" } },
      ]),
    ).toEqual([
      { name: "Read", status: "completed", count: 2 },
      { name: "Edit", status: "running", count: 1 },
      { name: "Bash", status: "error", count: 1 },
    ]);
  });

  it("keeps a repeated latest tool at the end of the activity list", () => {
    expect(
      toolActivity([
        { name: "Read", state: { status: "completed" } },
        { name: "Bash", state: { status: "completed" } },
        { name: "Edit", state: { status: "completed" } },
        { name: "Write", state: { status: "completed" } },
        { name: "Glob", state: { status: "completed" } },
        { name: "Read", state: { status: "completed" } },
      ]),
    ).toEqual([
      { name: "Bash", status: "completed", count: 1 },
      { name: "Edit", status: "completed", count: 1 },
      { name: "Write", status: "completed", count: 1 },
      { name: "Glob", status: "completed", count: 1 },
      { name: "Read", status: "completed", count: 2 },
    ]);
  });
});

describe("toolTarget", () => {
  it("extracts the basename for path inputs", () => {
    expect(toolTarget({ path: "/Users/dev/project/src/auth.ts" })).toBe("auth.ts");
    expect(toolTarget({ path: "src/components/Button.tsx" })).toBe("Button.tsx");
  });

  it("extracts command, url, pattern, and query targets", () => {
    expect(toolTarget({ command: "pnpm test" })).toBe("pnpm test");
    expect(toolTarget({ url: "https://example.com/docs" })).toBe("https://example.com/docs");
    expect(toolTarget({ pattern: "TODO" })).toBe("TODO");
    expect(toolTarget({ query: "opencode plugin api" })).toBe("opencode plugin api");
  });

  it("prefers the pattern over the searched path and keeps commands on one line", () => {
    expect(toolTarget({ path: "src", pattern: "TODO" })).toBe("TODO");
    expect(toolTarget({ command: "cd app\n  pnpm test\n" })).toBe("cd app pnpm test");
  });

  it("truncates long non-path targets", () => {
    expect(toolTarget({ command: "a".repeat(50) })).toBe(`${"a".repeat(31)}…`);
  });

  it("omits targets for missing, non-object, or empty inputs", () => {
    expect(toolTarget(undefined)).toBeUndefined();
    expect(toolTarget("streaming partial json")).toBeUndefined();
    expect(toolTarget(null)).toBeUndefined();
    expect(toolTarget({ path: "   " })).toBeUndefined();
    expect(toolTarget({ unrelated: "value" })).toBeUndefined();
  });
});

describe("toolActivity targets", () => {
  it("attaches the target to running tools only", () => {
    expect(
      toolActivity([
        { name: "edit", state: { status: "running", input: { path: "/x/src/app.ts" } } },
        { name: "read", state: { status: "completed", input: { path: "/x/README.md" } } },
      ]),
    ).toEqual([
      { name: "edit", status: "running", count: 1, target: "app.ts" },
      { name: "read", status: "completed", count: 1 },
    ]);
  });
});

describe("toolActivity repeated targets", () => {
  it("keeps the count and shows the latest target", () => {
    expect(
      toolActivity([
        { name: "read", state: { status: "running", input: { path: "a.ts" } } },
        { name: "read", state: { status: "running", input: { path: "b.ts" } } },
        { name: "read", state: { status: "streaming", input: "{" } },
      ]),
    ).toEqual([{ name: "read", status: "running", count: 3, target: "b.ts" }]);
  });
});

describe("recentToolFailure", () => {
  it("keeps the newest error visible for 15 seconds", () => {
    const tools = [
      { name: "Read", state: { status: "error" as const }, time: { created: 10_000, completed: 12_000 } },
      { name: "Glob", state: { status: "error" as const }, time: { created: 13_000, completed: 14_000 } },
    ];

    expect(recentToolFailure(tools, 28_999)?.name).toBe("Glob");
    expect(recentToolFailure(tools, 29_001)).toBeUndefined();
  });

  it("omits failures with a future completion timestamp", () => {
    const tools = [{ name: "Read", state: { status: "error" as const }, time: { created: 11_000, completed: 12_000 } }];

    expect(recentToolFailure(tools, 10_000)).toBeUndefined();
  });

  it("omits failures without native timestamps", () => {
    expect(recentToolFailure([{ name: "Read", state: { status: "error" } }], 10_000)).toBeUndefined();
  });
});

describe("elapsedTime", () => {
  it("formats elapsed time in compact units", () => {
    expect(elapsedTime(59_900)).toBe("59s");
    expect(elapsedTime(61_000)).toBe("1m 1s");
    expect(elapsedTime(3_661_000)).toBe("1h 1m");
  });
});
