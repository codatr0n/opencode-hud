export type HudOptions = {
  readonly agents: boolean;
  readonly cache: boolean;
  readonly codexUsage: boolean;
  readonly compaction: boolean;
  readonly context: boolean;
  readonly contextCritical: number;
  readonly contextWarning: number;
  readonly cost: boolean;
  readonly git: boolean;
  readonly gitStats: boolean;
  readonly layout: "compact" | "expanded";
  readonly model: boolean;
  readonly session: boolean;
  readonly shell: boolean;
  readonly speed: boolean;
  readonly tokens: boolean;
  readonly tools: boolean;
  readonly version: boolean;
};

const DEFAULT_CONTEXT_WARNING = 80;
const DEFAULT_CONTEXT_CRITICAL = 90;

const DEFAULT_OPTIONS: HudOptions = {
  agents: true,
  cache: true,
  codexUsage: false,
  compaction: true,
  context: true,
  contextCritical: DEFAULT_CONTEXT_CRITICAL,
  contextWarning: DEFAULT_CONTEXT_WARNING,
  cost: true,
  git: true,
  gitStats: false,
  layout: "expanded",
  model: false,
  session: true,
  shell: true,
  speed: true,
  tokens: true,
  tools: true,
  version: false,
};

// hudOptions accepts explicit booleans and percentages so unknown or invalid options preserve the default HUD.
export function hudOptions(options: Readonly<Record<string, unknown>>): HudOptions {
  return {
    agents: enabled(options, "agents"),
    cache: enabled(options, "cache"),
    codexUsage: enabled(options, "codexUsage"),
    compaction: enabled(options, "compaction"),
    context: enabled(options, "context"),
    contextCritical: percent(options, "contextCritical", DEFAULT_CONTEXT_CRITICAL),
    contextWarning: percent(options, "contextWarning", DEFAULT_CONTEXT_WARNING),
    cost: enabled(options, "cost"),
    git: enabled(options, "git"),
    gitStats: enabled(options, "gitStats"),
    layout: options.layout === "compact" ? "compact" : DEFAULT_OPTIONS.layout,
    model: enabled(options, "model"),
    session: enabled(options, "session"),
    shell: enabled(options, "shell"),
    speed: enabled(options, "speed"),
    tokens: enabled(options, "tokens"),
    tools: enabled(options, "tools"),
    version: enabled(options, "version"),
  };
}

type BooleanOption = { [K in keyof HudOptions]: HudOptions[K] extends boolean ? K : never }[keyof HudOptions];

// replacesBuiltInFooter reports whether the HUD duplicates the built-in footer's
// context tokens, percentage, cache, or cost segments. The compact layout has no cache segment.
export function replacesBuiltInFooter(options: HudOptions): boolean {
  return options.context || options.cost || (options.cache && options.layout === "expanded");
}

function enabled(options: Readonly<Record<string, unknown>>, name: BooleanOption): boolean {
  return typeof options[name] === "boolean" ? options[name] : DEFAULT_OPTIONS[name];
}

// percent keeps valid 1-100 numbers so invalid thresholds preserve the default HUD.
function percent(options: Readonly<Record<string, unknown>>, name: string, fallback: number): number {
  const value = options[name];
  return typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 100 ? value : fallback;
}
