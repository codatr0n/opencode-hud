import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { loadShortcutHints, shortcutHintsEnabled } from "./cli-settings.js";

describe("loadShortcutHints", () => {
  it("prefers OPENCODE_CONFIG_DIR and ignores a missing file", async () => {
    const directory = await mkdtemp(join(tmpdir(), "opencode-hud-"));
    const environment = { OPENCODE_CONFIG_DIR: directory, XDG_CONFIG_HOME: "/nonexistent" };

    try {
      expect(await loadShortcutHints(environment)).toBeUndefined();
      await writeFile(join(directory, "cli.json"), '{ "prompt": { "hints": false } }');
      expect(await loadShortcutHints(environment)).toBe(false);
    } finally {
      await rm(directory, { recursive: true });
    }
  });
});

describe("shortcutHintsEnabled", () => {
  it("enables hints by default when the setting is absent", () => {
    expect(shortcutHintsEnabled({})).toBe(true);
    expect(shortcutHintsEnabled({ prompt: {} })).toBe(true);
  });

  it("disables hints only when prompt.hints is explicitly false", () => {
    expect(shortcutHintsEnabled({ prompt: { hints: false } })).toBe(false);
    expect(shortcutHintsEnabled({ prompt: { hints: true } })).toBe(true);
  });

  it("enables hints for missing or malformed config", () => {
    expect(shortcutHintsEnabled(undefined)).toBe(true);
    expect(shortcutHintsEnabled(null)).toBe(true);
    expect(shortcutHintsEnabled("not json")).toBe(true);
    expect(shortcutHintsEnabled({ prompt: null })).toBe(true);
  });
});
