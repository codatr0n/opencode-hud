import { describe, expect, it } from "vitest";

import { shortcutHintsEnabled } from "./cli-settings.js";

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
