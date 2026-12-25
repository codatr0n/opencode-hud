import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

// shortcutHintsEnabled reports whether OpenCode's "Shortcut hints" setting is on.
// The setting defaults to on, so hints show unless it is explicitly disabled.
export function shortcutHintsEnabled(config: unknown): boolean {
  if (typeof config !== "object" || config === null) {
    return true;
  }

  const prompt = (config as { readonly prompt?: unknown }).prompt;
  if (typeof prompt !== "object" || prompt === null) {
    return true;
  }

  return (prompt as { readonly hints?: unknown }).hints !== false;
}

function cliSettingsPath(environment: NodeJS.ProcessEnv): string {
  if (environment.OPENCODE_CONFIG_DIR) {
    return join(environment.OPENCODE_CONFIG_DIR, "cli.json");
  }

  const configHome = environment.XDG_CONFIG_HOME?.trim();
  const base = configHome !== undefined && configHome.length > 0 ? configHome : join(homedir(), ".config");
  return join(base, "opencode", "cli.json");
}

// loadShortcutHints reads OpenCode's cli.json and reports the "Shortcut hints" value.
// Returns undefined when the file is missing or unreadable, leaving the caller's default in place.
export async function loadShortcutHints(environment: NodeJS.ProcessEnv = process.env): Promise<boolean | undefined> {
  try {
    // shortcut: plain JSON only, use a JSONC parser if users comment their cli.json.
    const source = await readFile(cliSettingsPath(environment), "utf8");
    return shortcutHintsEnabled(JSON.parse(source) as unknown);
  } catch {
    return undefined;
  }
}
