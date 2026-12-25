const BAR_WIDTH = 16;
const BLOCK_EMPTY = "░";
const BLOCK_FILLED = "█";
const TOOL_FAILURE_VISIBLE_MS = 15_000;
const MAX_DECODE_TOKENS_PER_SECOND = 3_000;

export type AssistantMessage = {
  readonly content?: readonly { readonly type: string; readonly text?: string }[];
  readonly model?: ModelRef;
  readonly time?: { readonly created: number; readonly firstToken?: number; readonly streamed?: number };
  readonly tokens?: TokenUsage;
  readonly type: "assistant";
};

export type ContextInput = {
  readonly messages: readonly Message[];
  readonly model?: ModelRef;
  readonly models: readonly ContextModel[];
};

export type ContextModel = {
  readonly id: string;
  readonly limit: { readonly context: number };
  readonly name?: string;
  readonly providerID: string;
};

export type Message = AssistantMessage | { readonly status?: string; readonly type: string };

export type ModelRef = {
  readonly id: string;
  readonly providerID: string;
  readonly variant?: string;
};

export type TokenUsage = {
  readonly cache: { readonly read: number; readonly write: number };
  readonly input: number;
  readonly output: number;
  readonly reasoning: number;
};

export type Tool = {
  readonly name: string;
  readonly state: {
    readonly status: "streaming" | "running" | "completed" | "error";
    readonly input?: unknown;
  };
  readonly time?: { readonly completed?: number; readonly created: number };
};

export type ToolActivity = {
  readonly count: number;
  readonly name: string;
  readonly status: "completed" | "error" | "running";
  readonly target?: string;
};

export type VcsFile = {
  readonly additions: number;
  readonly deletions: number;
  readonly status: "added" | "deleted" | "modified";
};

// contextUsage formats the latest native token usage against the model context limit.
export function contextUsage(input: ContextInput): string | undefined {
  const usage = contextDetails(input);
  if (!usage) {
    return undefined;
  }

  return `Context ${bar(usage.percent)} ${usage.percent}%  ${formatTokens(usage.used)} / ${formatTokens(usage.limit)}`;
}

// contextPercent returns only the native context-window percentage for compact HUD rows.
export function contextPercent(input: ContextInput): number | undefined {
  return contextDetails(input)?.percent;
}

// compactionWarning identifies context windows likely to trigger automatic compaction soon.
export function compactionWarning(percent: number | undefined, threshold: number): boolean {
  return percent !== undefined && Number.isFinite(percent) && percent >= threshold;
}

// recentToolFailure returns the newest failure until its brief HUD visibility window expires.
export function recentToolFailure(tools: readonly Tool[], now: number): Tool | undefined {
  for (let index = tools.length - 1; index >= 0; index -= 1) {
    const tool = tools[index];
    if (tool?.state.status !== "error" || !tool.time) {
      continue;
    }

    const completed = tool.time.completed ?? tool.time.created;
    if (now >= completed && now - completed <= TOOL_FAILURE_VISIBLE_MS) {
      return tool;
    }
  }
}

function contextDetails(
  input: ContextInput,
): { readonly limit: number; readonly percent: number; readonly used: number } | undefined {
  const message = latestAssistantWithTokens(input.messages);
  let modelRef = input.model;
  if (message?.model) {
    modelRef = message.model;
  }

  const model = selectedModel(modelRef, input.models);

  if (!model || !message?.tokens || !positive(model.limit.context)) {
    return undefined;
  }

  const used =
    message.tokens.input +
    message.tokens.output +
    message.tokens.reasoning +
    message.tokens.cache.read +
    message.tokens.cache.write;
  if (!positive(used)) {
    return undefined;
  }

  const percent = Math.min(100, Math.round((used / model.limit.context) * 100));

  return { used, limit: model.limit.context, percent };
}

// modelRef returns the selected session model or the latest assistant model as a fallback.
export function modelRef(model: ModelRef | undefined, messages: readonly Message[]): ModelRef | undefined {
  if (model) {
    return model;
  }

  return latestAssistant(messages)?.model;
}

// modelBadge formats the selected model as a bracketed badge, appending the variant when present.
export function modelBadge(
  model: ModelRef | undefined,
  models: readonly ContextModel[],
  variant?: string,
): string | undefined {
  if (!model) {
    return undefined;
  }

  const info = models.find((candidate) => candidate.providerID === model.providerID && candidate.id === model.id);
  const label = modelLabel(info, model.id);
  const name = variant?.trim();
  // OpenCode stores "default" when no variant is selected and hides it in its own UI.
  const suffix = name && name !== "default" ? ` ${name}` : "";

  return `[${label}${suffix}]`;
}

// costText formats a native USD session cost, hiding free or unpriced sessions.
export function costText(cost: number | undefined): string | undefined {
  if (cost === undefined || !Number.isFinite(cost) || cost <= 0) {
    return undefined;
  }

  if (cost < 0.01) {
    return `$${cost.toFixed(4)}`;
  }

  return `$${cost.toFixed(2)}`;
}

// projectNameFromPath returns the trailing folder name for the compact project segment.
export function projectNameFromPath(directory: string): string | undefined {
  const name = directory.replace(/\/+$/, "").split("/").pop();
  return name !== undefined && name.length > 0 ? name : undefined;
}

// sessionTokensText formats cumulative session token totals with an in/out/cache breakdown.
export function sessionTokensText(tokens: TokenUsage | undefined): string | undefined {
  if (!tokens) {
    return undefined;
  }

  const total = tokens.input + tokens.output + tokens.reasoning + tokens.cache.read + tokens.cache.write;
  if (!positive(total)) {
    return undefined;
  }

  const cache = tokens.cache.read + tokens.cache.write;
  return `Tokens ${formatTokens(total)} (in: ${formatTokens(tokens.input)}, out: ${formatTokens(tokens.output)}, cache: ${formatTokens(cache)})`;
}

// cacheHitText formats the prompt-cache hit rate of the latest assistant turn,
// counting prompt tokens served from cache against the whole prompt.
export function cacheHitText(messages: readonly Message[]): string | undefined {
  const tokens = latestAssistantWithTokens(messages)?.tokens;
  if (!tokens) {
    return undefined;
  }

  const prompt = tokens.input + tokens.cache.read + tokens.cache.write;
  if (!positive(prompt) || !nonNegative(tokens.cache.read)) {
    return undefined;
  }

  const percent = (tokens.cache.read / prompt) * 100;
  const text = percent.toFixed(1);
  return `Cache ${text === "100.0" ? "100" : text}%`;
}

// outputSpeedText formats the output speed of the latest turn with a streamed response,
// following OpenCode's own tok/s: time waiting for the first token or running tools is excluded.
export function outputSpeedText(messages: readonly Message[]): string | undefined {
  let tokens = 0;
  let milliseconds = 0;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.type === "user" && tokens > 0) {
      break;
    }

    if (message && isAssistant(message) && message.tokens && message.time?.streamed !== undefined) {
      tokens += message.tokens.output + message.tokens.reasoning;
      milliseconds += streamingTime(message, message.tokens, message.time.streamed);
    }
  }

  return positive(tokens) && positive(milliseconds)
    ? `out: ${(tokens / (milliseconds / 1_000)).toFixed(1)} tok/s`
    : undefined;
}

// streamingTime counts from the first token, or from the request when tokens were generated before it:
// hidden reasoning, or a buffered burst faster than any provider decodes.
function streamingTime(message: AssistantMessage, tokens: TokenUsage, streamed: number): number {
  const created = message.time?.created ?? streamed;
  const firstToken = message.time?.firstToken ?? created;
  const reasoning = (message.content ?? []).reduce(
    (total, part) => total + (part.type === "reasoning" ? (part.text?.length ?? 0) : 0),
    0,
  );
  const burst = tokens.output + tokens.reasoning > ((streamed - firstToken) / 1_000) * MAX_DECODE_TOKENS_PER_SECOND;

  return Math.max(0, streamed - (burst || reasoning < tokens.reasoning ? created : firstToken));
}

// activityCounts summarizes running work for the compact layout.
export function activityCounts(counts: {
  readonly agents: number;
  readonly shells: number;
  readonly tools: number;
}): string | undefined {
  const parts = [
    { count: counts.agents, label: "agent" },
    { count: counts.shells, label: "shell" },
    { count: counts.tools, label: "tool" },
  ]
    .filter(({ count }) => count > 0)
    .map(({ count, label }) => `${count} ${label}${count === 1 ? "" : "s"}`);

  return parts.length > 0 ? `◐ ${parts.join(", ")}` : undefined;
}

function modelLabel(info: ContextModel | undefined, fallback: string): string {
  const name = info?.name?.trim();
  if (!name) {
    return fallback;
  }

  const cleaned = name
    .replace(/^Claude\s+/i, "")
    .replace(/\s*\([^)]*\)\s*$/, "")
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

export type GitStatSegment = {
  readonly text: string;
  readonly kind: "added" | "deleted" | "modified";
};

// gitStats builds the line and file change segments shown after the git branch.
export function gitStats(files: readonly VcsFile[]): readonly GitStatSegment[] {
  if (files.length === 0) {
    return [];
  }

  let additions = 0;
  let deletions = 0;
  let added = 0;
  let deleted = 0;
  let modified = 0;

  for (const file of files) {
    additions += file.additions;
    deletions += file.deletions;

    if (file.status === "added") added += 1;
    if (file.status === "deleted") deleted += 1;
    if (file.status === "modified") modified += 1;
  }

  const segments: GitStatSegment[] = [];
  if (additions > 0) segments.push({ text: `+${additions}`, kind: "added" });
  if (deletions > 0) segments.push({ text: `-${deletions}`, kind: "deleted" });
  if (modified > 0) segments.push({ text: `M${modified}`, kind: "modified" });
  if (added > 0) segments.push({ text: `A${added}`, kind: "added" });
  if (deleted > 0) segments.push({ text: `D${deleted}`, kind: "deleted" });

  return segments;
}

// toolActivity groups a session's tool parts by state and name for a compact HUD row.
export function toolActivity(tools: readonly Tool[]): readonly ToolActivity[] {
  const activities = new Map<string, ToolActivity>();

  for (const tool of tools) {
    const status = tool.state.status === "streaming" || tool.state.status === "running" ? "running" : tool.state.status;
    const key = `${status}:${tool.name}`;
    const existing = activities.get(key);
    const target = (status === "running" ? toolTarget(tool.state.input) : undefined) ?? existing?.target;
    activities.delete(key);
    activities.set(key, { name: tool.name, status, count: (existing?.count ?? 0) + 1, target });
  }

  return [...activities.values()];
}

// "path" comes last: grep and glob also take one, but their pattern says more.
const TOOL_TARGET_KEYS = ["command", "url", "pattern", "query", "path"] as const;
const TOOL_TARGET_MAX_LENGTH = 32;

// toolTarget extracts a short human-readable target (file, command, url) from a tool input object.
export function toolTarget(input: unknown): string | undefined {
  if (typeof input !== "object" || input === null) {
    return undefined;
  }

  const record = input as Record<string, unknown>;
  for (const key of TOOL_TARGET_KEYS) {
    const value = record[key];
    if (typeof value !== "string") {
      continue;
    }

    const trimmed = singleLine(value);
    if (trimmed.length === 0) {
      continue;
    }

    if (key === "path") {
      const name = projectNameFromPath(trimmed);
      if (name !== undefined) {
        return name;
      }
    }

    return shortenValue(trimmed, TOOL_TARGET_MAX_LENGTH);
  }

  return undefined;
}

// singleLine collapses whitespace so multi-line commands cannot break a HUD row.
export function singleLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function shortenValue(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

export function elapsedTime(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1_000));
  const seconds = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutes = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }

  return `${seconds}s`;
}

function bar(percent: number): string {
  const filled = Math.round((percent / 100) * BAR_WIDTH);

  return `${BLOCK_FILLED.repeat(filled)}${BLOCK_EMPTY.repeat(BAR_WIDTH - filled)}`;
}

function formatTokens(tokens: number): string {
  if (tokens < 1_000) {
    return `${tokens}`;
  }

  if (tokens < 9_950) {
    return `${(tokens / 1_000).toFixed(1)}k`;
  }

  if (tokens < 999_500) {
    return `${Math.round(tokens / 1_000)}k`;
  }

  return `${(tokens / 1_000_000).toFixed(1)}M`;
}

function latestAssistant(messages: readonly Message[]): AssistantMessage | undefined {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message && isAssistant(message)) {
      return message;
    }
  }
}

// latestAssistantWithTokens stops at a completed compaction: older usage no longer describes the context.
function latestAssistantWithTokens(messages: readonly Message[]): AssistantMessage | undefined {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.type === "compaction" && "status" in message && message.status === "completed") {
      return undefined;
    }

    if (message && isAssistant(message) && message.tokens) {
      return message;
    }
  }
}

function isAssistant(message: Message): message is AssistantMessage {
  return message.type === "assistant";
}

function nonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function positive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function selectedModel(model: ModelRef | undefined, models: readonly ContextModel[]): ContextModel | undefined {
  if (!model) {
    return undefined;
  }

  for (const candidate of models) {
    if (candidate.providerID === model.providerID && candidate.id === model.id) {
      return candidate;
    }
  }
}
