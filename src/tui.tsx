/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui";
import { createEffect, createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { loadShortcutHints } from "./cli-settings.js";
import { type CodexUsage, codexUsageText, loadCodexUsage } from "./codex-usage.js";
import {
  activityCounts,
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
  singleLine,
  toolActivity,
} from "./hud-format.js";
import { type HudOptions, hudOptions, replacesBuiltInFooter } from "./hud-options.js";

type GitStatusProps = {
  readonly branch?: string;
  readonly context: Plugin.Context;
  readonly stats: boolean;
};

type ToolActivityProps = {
  readonly messages: ReturnType<Plugin.Context["data"]["session"]["message"]["list"]>;
  readonly context: Plugin.Context;
};

type SessionMessage = ToolActivityProps["messages"][number];
type ShellMessage = Extract<SessionMessage, { readonly type: "shell" }>;

type AgentActivityProps = {
  readonly context: Plugin.Context;
  readonly now: number;
  readonly sessionID: string;
};

type HudProps = {
  readonly commandHint: boolean;
  readonly context: Plugin.Context;
  readonly mode: "normal" | "shell";
  readonly options: HudOptions;
  readonly sessionID: () => string | undefined;
  readonly showDetails: boolean;
};

const TOOL_HISTORY_MESSAGE_LIMIT = 32;
const TOOL_HISTORY_PART_LIMIT = 24;
const SESSION_TITLE_LIMIT = 32;
const BRANCH_MIN_WIDTH = 12;
const SHORTCUT_HINTS_REFRESH_MS = 5_000;
const CODEX_USAGE_REFRESH_MS = 30 * 60 * 1_000;
const CODEX_USAGE_TIMEOUT_MS = 10 * 1_000;

function GitStatus(props: GitStatusProps) {
  const [files, setFiles] = createSignal<
    readonly { additions: number; deletions: number; status: "added" | "deleted" | "modified" }[]
  >([]);

  onMount(() => {
    let active = true;
    let generation = 0;

    const refresh = async () => {
      const request = generation + 1;
      generation = request;
      const input = vcsInput(props.context);

      try {
        const status = await props.context.client.vcs.status(input);
        if (active && request === generation) {
          setFiles(status.data);
        }
      } catch (error) {
        if (active && request === generation) {
          setFiles([]);
        }
        console.error("OpenCode HUD VCS status failed", error);
      }
    };

    const refreshStatus = () => {
      void refresh();
    };

    refreshStatus();
    const stopFilesystem = props.context.data.on("filesystem.changed", refreshStatus);
    const stopVcs = props.context.data.on("vcs.branch.updated", refreshStatus);

    onCleanup(() => {
      active = false;
      stopFilesystem();
      stopVcs();
    });
  });

  const dirty = () => files().length > 0;
  const stats = createMemo(() => gitStats(files()));

  return (
    <>
      <Show when={props.branch}>
        {(branch) => (
          <text
            flexShrink={1}
            fg={
              dirty() ? props.context.theme.text.feedback.warning.base : props.context.theme.text.feedback.success.base
            }
            minWidth={Math.min(branch().length, BRANCH_MIN_WIDTH)}
            truncate
            wrapMode="none"
          >
            {branch()}
            <Show when={dirty()}>
              <span> *</span>
            </Show>
          </text>
        )}
      </Show>
      <Show when={!props.branch && dirty()}>
        <text fg={props.context.theme.text.feedback.warning.base}> *</text>
      </Show>
      <Show when={props.stats && stats().length > 0}>
        <For each={stats()}>
          {(segment) => (
            <text flexShrink={0} fg={gitStatColor(props.context, segment.kind)} wrapMode="none">
              {" "}
              {segment.text}
            </text>
          )}
        </For>
      </Show>
    </>
  );
}

function ToolActivity(props: ToolActivityProps) {
  const activities = () => toolActivity(recentToolParts(props.messages));

  return (
    <Show when={activities().length > 0}>
      <box flexDirection="row" flexShrink={1} gap={1} minWidth={0}>
        <text flexShrink={0} fg={props.context.theme.text.muted} wrapMode="none">
          Tools
        </text>
        <box flexDirection="row" flexShrink={1} gap={1} minWidth={0}>
          <For each={activities().slice(-4)}>
            {(activity) => (
              <text flexShrink={1} fg={toolColor(props.context, activity.status)} minWidth={0} truncate wrapMode="none">
                {toolMark(activity.status)} {activity.name}
                {activity.target ? `: ${activity.target}` : ""}
                {activity.count > 1 ? ` ×${activity.count}` : ""}
              </text>
            )}
          </For>
        </box>
      </box>
    </Show>
  );
}

function ToolFailure(props: ToolActivityProps & { readonly now: number; readonly separator?: boolean }) {
  const failure = () => recentToolFailure(latestToolParts(props.messages), props.now);

  return (
    <Show when={failure()}>
      {(tool) => (
        <text flexShrink={0} fg={props.context.theme.text.feedback.error.base} wrapMode="none">
          {props.separator ? " | " : ""}! {tool().name} failed
        </text>
      )}
    </Show>
  );
}

function recentToolParts(messages: ToolActivityProps["messages"]) {
  const tools = [];
  const firstMessage = Math.max(0, messages.length - TOOL_HISTORY_MESSAGE_LIMIT);

  for (let messageIndex = messages.length - 1; messageIndex >= firstMessage; messageIndex -= 1) {
    const message = messages[messageIndex];
    if (message?.type !== "assistant") {
      continue;
    }

    for (let partIndex = message.content.length - 1; partIndex >= 0; partIndex -= 1) {
      const part = message.content[partIndex];
      if (part?.type === "tool") {
        tools.push(part);
        if (tools.length === TOOL_HISTORY_PART_LIMIT) {
          return tools.reverse();
        }
      }
    }
  }

  return tools.reverse();
}

function latestToolParts(messages: ToolActivityProps["messages"]) {
  const tools = [];

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.type === "user") {
      break;
    }

    if (message?.type === "assistant") {
      tools.unshift(...message.content.filter((part) => part.type === "tool"));
    }
  }

  return tools;
}

function runningAgents(context: Plugin.Context, sessionID: string) {
  return context.data.session
    .family(sessionID)
    .map((id) => context.data.session.get(id))
    .filter(
      (agent): agent is NonNullable<typeof agent> =>
        agent !== undefined && agent.id !== sessionID && agent.parentID !== undefined,
    )
    .filter((agent) => context.data.session.status(agent.id) === "running")
    .sort((left, right) => right.time.updated - left.time.updated);
}

function AgentActivity(props: AgentActivityProps) {
  const agents = () => runningAgents(props.context, props.sessionID);
  const usage = (agent: ReturnType<typeof agents>[number]) => {
    const percent = contextPercent({
      model: agent.model,
      models: props.context.data.location.model.list(agent.location) ?? [],
      messages: props.context.data.session.message.list(agent.id),
    });

    return percent === undefined ? undefined : ` · Context ${percent}%`;
  };
  const modelLabel = (agent: ReturnType<typeof agents>[number]) =>
    modelBadge(agent.model, props.context.data.location.model.list(agent.location) ?? [], agent.model?.variant);

  return (
    <Show when={agents().length > 0}>
      <box flexDirection="row" flexShrink={1} gap={1} minWidth={0}>
        <text flexShrink={0} fg={props.context.theme.text.muted} wrapMode="none">
          Agents
        </text>
        <box flexDirection="column" flexShrink={1} minWidth={0}>
          <For each={agents().slice(0, 3)}>
            {(agent) => (
              <text
                flexShrink={1}
                fg={props.context.theme.text.action.primary.base}
                minWidth={0}
                truncate
                wrapMode="none"
              >
                ◐ {agent.agent ?? "subagent"}
                <Show when={modelLabel(agent)}>{(badge) => ` ${badge()}`}</Show>
                {agent.title ? `: ${agent.title}` : ""}
                {` (${elapsedTime(props.now - agent.time.created)})`}
                <Show when={usage(agent)}>{(text) => text()}</Show>
              </text>
            )}
          </For>
        </box>
      </box>
    </Show>
  );
}

function CompactionActivity(props: {
  readonly context: Plugin.Context;
  readonly messages: ToolActivityProps["messages"];
  readonly threshold: number;
  readonly usage: number | undefined;
}) {
  const compaction = () =>
    props.messages.findLast((message) => message.type === "compaction" && message.status === "running");
  const count = () =>
    props.messages.filter((message) => message.type === "compaction" && message.status === "completed").length;

  return (
    <>
      <Show when={compaction()}>
        {(value) => (
          <text fg={props.context.theme.text.action.primary.base} wrapMode="none">
            ◐ Compacting ({value().reason})
          </text>
        )}
      </Show>
      <Show when={!compaction() && compactionWarning(props.usage, props.threshold)}>
        <text fg={props.context.theme.text.feedback.warning.base} wrapMode="none">
          ! Context {props.usage}% | compaction likely soon
        </text>
      </Show>
      <Show when={!compaction() && !compactionWarning(props.usage, props.threshold) && count() > 0}>
        <text fg={props.context.theme.text.muted} wrapMode="none">
          Compactions: {count()}
        </text>
      </Show>
    </>
  );
}

function ShellActivity(props: {
  readonly context: Plugin.Context;
  readonly messages: ToolActivityProps["messages"];
  readonly now: number;
}) {
  const shells = () => props.messages.filter(isRunningShell).slice(-2);

  return (
    <Show when={shells().length > 0}>
      <box flexDirection="row" flexShrink={1} gap={1} minWidth={0}>
        <text flexShrink={0} fg={props.context.theme.text.muted} wrapMode="none">
          Shell
        </text>
        <box flexDirection="column" flexShrink={1} minWidth={0}>
          <For each={shells()}>
            {(shell) => (
              <text
                flexShrink={1}
                fg={props.context.theme.text.action.primary.base}
                minWidth={0}
                truncate
                wrapMode="none"
              >
                ◐ {singleLine(shell.command)} ({elapsedTime(props.now - shell.time.created)})
              </text>
            )}
          </For>
        </box>
      </box>
    </Show>
  );
}

// CompactActivity condenses the expanded activity rows into segments of the single compact line.
function CompactActivity(props: {
  readonly context: Plugin.Context;
  readonly messages: ToolActivityProps["messages"];
  readonly now: number;
  readonly options: HudOptions;
  readonly sessionID: string | undefined;
}) {
  const compacting = () =>
    props.options.compaction &&
    props.messages.some((message) => message.type === "compaction" && message.status === "running");
  const counts = () =>
    activityCounts({
      agents: props.options.agents && props.sessionID ? runningAgents(props.context, props.sessionID).length : 0,
      shells: props.options.shell ? props.messages.filter(isRunningShell).length : 0,
      tools: props.options.tools
        ? toolActivity(latestToolParts(props.messages))
            .filter((activity) => activity.status === "running")
            .reduce((total, activity) => total + activity.count, 0)
        : 0,
    });

  return (
    <>
      <Show when={compacting()}>
        <text flexShrink={0} fg={props.context.theme.text.action.primary.base} wrapMode="none">
          {" | ◐ Compacting"}
        </text>
      </Show>
      <Show when={counts()}>
        {(text) => (
          <text flexShrink={1} fg={props.context.theme.text.action.primary.base} minWidth={0} truncate wrapMode="none">
            {" | "}
            {text()}
          </text>
        )}
      </Show>
      <Show when={props.options.tools}>
        <ToolFailure context={props.context} messages={props.messages} now={props.now} separator />
      </Show>
    </>
  );
}

function CodexUsageStatus(props: { readonly context: Plugin.Context; readonly separator: boolean }) {
  const [usage, setUsage] = createSignal<CodexUsage>();

  onMount(() => {
    let active = true;
    let generation = 0;
    let request: AbortController | undefined;
    const refresh = async () => {
      const current = generation + 1;
      generation = current;
      request?.abort();
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), CODEX_USAGE_TIMEOUT_MS);

      try {
        const value = await loadCodexUsage(controller.signal);
        if (active && current === generation) {
          setUsage(value);
        }
      } catch {
        if (active && current === generation) {
          setUsage(undefined);
        }
      } finally {
        clearTimeout(timeout);
      }
    };

    void refresh();
    const interval = setInterval(() => void refresh(), CODEX_USAGE_REFRESH_MS);
    onCleanup(() => {
      active = false;
      request?.abort();
      clearInterval(interval);
    });
  });

  return (
    <Show when={usage()}>
      {(value) => (
        <text flexShrink={1} fg={props.context.theme.text.muted} minWidth={0} truncate wrapMode="none">
          {props.separator ? " | " : ""}
          {codexUsageText(value())}
        </text>
      )}
    </Show>
  );
}

function Hud(props: HudProps) {
  const [now, setNow] = createSignal(Date.now());
  const [hintsEnabled, setHintsEnabled] = createSignal(true);
  const compact = () => props.options.layout === "compact";

  createEffect(() => {
    const sessionID = props.sessionID();
    if (!sessionID) {
      return;
    }

    void props.context.data.session.sync(sessionID);
    void props.context.data.session.message.sync(sessionID);
  });

  onMount(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    onCleanup(() => clearInterval(timer));
  });

  onMount(() => {
    let active = true;
    const refresh = async () => {
      const enabled = await loadShortcutHints();
      if (active && enabled !== undefined) {
        setHintsEnabled(enabled);
      }
    };

    void refresh();
    const interval = setInterval(() => void refresh(), SHORTCUT_HINTS_REFRESH_MS);
    onCleanup(() => {
      active = false;
      clearInterval(interval);
    });
  });

  const session = () => {
    const sessionID = props.sessionID();
    if (!sessionID) {
      return undefined;
    }

    return props.context.data.session.get(sessionID);
  };

  const messages = createMemo(() => {
    const current = session();
    if (!current) {
      return [];
    }

    const list = props.context.data.session.message.list(current.id);
    const reverted = current.revert?.messageID;
    // Undone messages stay in the list until the next prompt.
    return reverted === undefined
      ? list
      : list.slice(
          0,
          Math.max(
            0,
            list.findIndex((message) => message.id === reverted),
          ),
        );
  });
  const selectedModel = () => modelRef(session()?.model, messages());
  const models = createMemo(() => {
    const current = session();
    if (!current) {
      return undefined;
    }

    return props.context.data.location.model.list(current.location);
  });
  const projectName = createMemo(() => {
    const location = props.context.location;
    if (!location) {
      return undefined;
    }

    return projectNameFromPath(location.directory) ?? location.directory;
  });
  const branch = () => {
    const location = props.context.location;
    if (!location) {
      return undefined;
    }

    return props.context.data.location.vcs.info(location)?.branch.current;
  };
  const badge = createMemo(() => {
    const selected = props.context.ui.model.current();
    const reference = selected
      ? { providerID: selected.providerID, id: selected.modelID, variant: selected.variant }
      : selectedModel();

    return modelBadge(reference, models() ?? [], reference?.variant);
  });
  const sessionTitle = createMemo(() => {
    const title = session()?.title?.trim();
    if (!title) {
      return undefined;
    }

    return title.length > SESSION_TITLE_LIMIT ? `${title.slice(0, SESSION_TITLE_LIMIT - 1)}…` : title;
  });
  const sessionDuration = createMemo(() => {
    const current = session();
    if (!current) {
      return undefined;
    }

    return elapsedTime(now() - current.time.created);
  });
  const sessionCost = createMemo(() => {
    const sessionID = props.sessionID();
    // The native total includes subagents; session().cost does not.
    return sessionID === undefined ? undefined : costText(props.context.data.session.cost(sessionID));
  });
  const speed = createMemo(() => (props.options.speed ? outputSpeedText(messages()) : undefined));
  const sessionTokens = createMemo(() => sessionTokensText(session()?.tokens));
  const cacheHit = createMemo(() => cacheHitText(messages()));
  const context = createMemo(() => {
    const current = session();
    const available = models();
    if (!current || !available) {
      return undefined;
    }

    const input = {
      model: selectedModel(),
      models: available,
      messages: messages(),
    };

    return { percent: contextPercent(input), text: contextUsage(input) };
  });
  const contextColor = () => {
    const percent = context()?.percent;
    const theme = props.context.theme;
    if (percent !== undefined && percent >= props.options.contextCritical) {
      return theme.text.feedback.error.base;
    }

    if (percent !== undefined && percent >= props.options.contextWarning) {
      return theme.text.feedback.warning.base;
    }

    return theme.text.muted;
  };
  return (
    <box flexDirection="column" flexShrink={1} minWidth={0} width="100%">
      <Show when={projectName()}>
        <box flexDirection="row" flexShrink={1} minWidth={0} width="100%">
          <box flexDirection="row" flexGrow={1} flexShrink={1} minWidth={0} overflow="hidden">
            <Show when={props.options.model && badge()}>
              {(text) => (
                <text flexShrink={0} fg={props.context.theme.text.feedback.info.base} wrapMode="none">
                  {text()}{" "}
                </text>
              )}
            </Show>
            <text flexShrink={0} fg={props.context.theme.text.base} wrapMode="none">
              {projectName()}
            </text>
            <Show when={props.options.git && branch()}>
              <text flexShrink={0} fg={props.context.theme.text.muted} wrapMode="none">
                {" | "}
              </text>
            </Show>
            <Show when={props.options.git}>
              <GitStatus branch={branch()} context={props.context} stats={props.options.gitStats} />
            </Show>
            <Show when={!compact() && props.options.session && sessionTitle()}>
              {(title) => (
                <text flexShrink={1} fg={props.context.theme.text.muted} minWidth={0} truncate wrapMode="none">
                  {" | "}
                  {title()}
                </text>
              )}
            </Show>
            <Show when={!compact() && props.options.version}>
              <text flexShrink={0} fg={props.context.theme.text.muted} wrapMode="none">
                {" | "}
                {`OC v${props.context.app.version.replace(/^v/, "")}`}
              </text>
            </Show>
            <Show when={!compact() && props.options.session && sessionDuration()}>
              {(duration) => (
                <text flexShrink={0} fg={props.context.theme.text.muted} wrapMode="none">
                  {" | ⏱ "}
                  {duration()}
                </text>
              )}
            </Show>
            <Show when={compact() && props.options.context && context()?.percent !== undefined}>
              <text flexShrink={0} fg={props.context.theme.text.muted} wrapMode="none">
                {" | "}
              </text>
              <text flexShrink={0} fg={contextColor()} wrapMode="none">
                Context {context()?.percent}%
              </text>
            </Show>
            <Show when={props.options.cost && sessionCost()}>
              {(cost) => (
                <text flexShrink={0} fg={props.context.theme.text.muted} wrapMode="none">
                  {" | "}
                  {cost()}
                </text>
              )}
            </Show>
            <Show when={speed()}>
              {(text) => (
                <text flexShrink={0} fg={props.context.theme.text.muted} wrapMode="none">
                  {" | "}
                  {text()}
                </text>
              )}
            </Show>
            <Show when={compact()}>
              <CompactActivity
                context={props.context}
                messages={messages()}
                now={now()}
                options={props.options}
                sessionID={props.sessionID()}
              />
            </Show>
          </box>
          <Show when={props.commandHint}>
            <FooterHint
              context={props.context}
              enabled={hintsEnabled() && props.showDetails}
              shell={props.mode === "shell"}
            />
          </Show>
        </box>
      </Show>
      <Show when={!compact()}>
        <box flexDirection="row" flexShrink={1} minWidth={0}>
          <Show when={props.options.context && context()?.text}>
            {(text) => (
              <text flexShrink={1} fg={contextColor()} minWidth={0} truncate wrapMode="none">
                {text()}
              </text>
            )}
          </Show>
          <Show when={props.options.cache && cacheHit()}>
            {(text) => (
              <text flexShrink={0} fg={props.context.theme.text.muted} wrapMode="none">
                {props.options.context && context()?.text ? " | " : ""}
                {text()}
              </text>
            )}
          </Show>
          <Show when={props.options.codexUsage}>
            <CodexUsageStatus
              context={props.context}
              separator={
                (props.options.context && context()?.text !== undefined) ||
                (props.options.cache && cacheHit() !== undefined)
              }
            />
          </Show>
        </box>
        <Show when={props.options.compaction}>
          <CompactionActivity
            context={props.context}
            messages={messages()}
            threshold={props.options.contextWarning}
            usage={context()?.percent}
          />
        </Show>
        <Show when={props.options.shell}>
          <ShellActivity context={props.context} messages={messages()} now={now()} />
        </Show>
        <Show when={props.options.tools}>
          <ToolActivity context={props.context} messages={messages()} />
          <ToolFailure context={props.context} messages={messages()} now={now()} />
        </Show>
        <Show when={props.options.agents && props.sessionID()}>
          {(id) => <AgentActivity context={props.context} now={now()} sessionID={id()} />}
        </Show>
        <Show when={props.options.tokens && sessionTokens()}>
          {(text) => (
            <text flexShrink={1} fg={props.context.theme.text.muted} minWidth={0} truncate wrapMode="none">
              {text()}
            </text>
          )}
        </Show>
      </Show>
    </box>
  );
}

// FooterHint restores the built-in footer's key hint, which the HUD replaces.
function FooterHint(props: { readonly context: Plugin.Context; readonly enabled: boolean; readonly shell: boolean }) {
  const shortcut = () => {
    if (props.shell) return "esc";
    return props.enabled ? props.context.keymap.shortcuts("command.palette.show")[0] : undefined;
  };

  return (
    <Show when={shortcut()}>
      {(key) => (
        <>
          <text flexShrink={0} fg={props.context.theme.text.base} wrapMode="none">
            {" "}
            {key()}
          </text>
          <text flexShrink={0} fg={props.context.theme.text.muted} wrapMode="none">
            {props.shell ? " exit shell mode" : " commands"}
          </text>
        </>
      )}
    </Show>
  );
}

function toolColor(context: Plugin.Context, status: "completed" | "error" | "running") {
  if (status === "completed") return context.theme.text.feedback.success.base;
  if (status === "error") return context.theme.text.feedback.error.base;
  return context.theme.text.action.primary.base;
}

function toolMark(status: "completed" | "error" | "running"): string {
  if (status === "completed") return "✓";
  if (status === "error") return "!";
  return "◐";
}

// gitStatColor maps a git change segment to its theme token, matching claude-hud's
// green additions, red deletions, and yellow modifications.
function gitStatColor(context: Plugin.Context, kind: "added" | "deleted" | "modified") {
  if (kind === "added") return context.theme.text.feedback.success.base;
  if (kind === "deleted") return context.theme.text.feedback.error.base;
  return context.theme.text.feedback.warning.base;
}

function isRunningShell(message: SessionMessage): message is ShellMessage {
  return message.type === "shell" && message.status === "running";
}

function vcsInput(context: Plugin.Context): { readonly location: { readonly directory: string } } | undefined {
  const location = context.location;
  if (!location) {
    return undefined;
  }

  return { location: { directory: location.directory } };
}

export default Plugin.define({
  id: "opencode-hud",
  setup(context) {
    const options = hudOptions(context.options);
    // The built-in footer shows context tokens, percentage, cache, and cost on the prompt row.
    // Replace the whole footer only when the HUD duplicates one of them.
    const replacesFooter = replacesBuiltInFooter(options);
    const render = (input: Pick<HudProps, "mode" | "showDetails"> & { readonly sessionID?: string }) => (
      <Hud
        commandHint={replacesFooter}
        context={context}
        mode={input.mode}
        options={options}
        sessionID={() => input.sessionID}
        showDetails={input.showDetails}
      />
    );

    if (replacesFooter) {
      return context.ui.slot({ replace: "prompt.footer", render });
    }

    return context.ui.slot({ replace: "prompt.footer.status", render });
  },
});
