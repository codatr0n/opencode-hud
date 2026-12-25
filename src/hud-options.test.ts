import { describe, expect, it } from "vitest";

import { hudOptions, replacesBuiltInFooter } from "./hud-options.js";

describe("hudOptions", () => {
  it("enables native HUD items and disables Codex usage by default", () => {
    expect(hudOptions({})).toEqual({
      agents: true,
      cache: true,
      codexUsage: false,
      compaction: true,
      context: true,
      contextCritical: 90,
      contextWarning: 80,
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
    });
  });

  it("accepts explicit booleans and defaults invalid options", () => {
    expect(
      hudOptions({ agents: false, codexUsage: true, shell: false, tools: "no", cost: 1, model: true, gitStats: true }),
    ).toMatchObject({
      agents: false,
      codexUsage: true,
      shell: false,
      tools: true,
      cost: true,
      model: true,
      gitStats: true,
    });
  });

  it("accepts the compact layout and defaults unknown layouts", () => {
    expect(hudOptions({ layout: "compact", speed: true })).toMatchObject({ layout: "compact", speed: true });
    expect(hudOptions({ layout: "tiny" }).layout).toBe("expanded");
  });

  it("accepts valid percentage thresholds and defaults invalid ones", () => {
    expect(hudOptions({ contextWarning: 70, contextCritical: 95 })).toMatchObject({
      contextWarning: 70,
      contextCritical: 95,
    });
    expect(hudOptions({ contextWarning: "80", contextCritical: 0 })).toMatchObject({
      contextWarning: 80,
      contextCritical: 90,
    });
  });
});

describe("replacesBuiltInFooter", () => {
  it("replaces the built-in footer when any duplicated segment is enabled", () => {
    expect(replacesBuiltInFooter(hudOptions({}))).toBe(true);
    expect(replacesBuiltInFooter(hudOptions({ context: false, cache: true, cost: false }))).toBe(true);
  });

  it("keeps the built-in footer when no duplicated segment is enabled", () => {
    expect(replacesBuiltInFooter(hudOptions({ context: false, cache: false, cost: false }))).toBe(false);
  });

  it("ignores the cache segment in the compact layout, which does not show it", () => {
    expect(replacesBuiltInFooter(hudOptions({ layout: "compact", context: false, cost: false }))).toBe(false);
    expect(replacesBuiltInFooter(hudOptions({ layout: "compact" }))).toBe(true);
  });
});
