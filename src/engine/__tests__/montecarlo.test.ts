import { describe, expect, it } from "vitest";
import { attackPath, emptyBatch, mergeBatch, runBatch, summarize, wilson } from "../montecarlo";
import { buildPreset } from "../presets";
import { deriveSeed } from "../rng";
import { createSimulation, runToEnd } from "../simulation";
import type { SimEvent, TechniqueId } from "../types";

const shop = buildPreset("shop");

describe("batches", () => {
  const whole = runBatch(shop, "B", 99, 0, 200);

  it("add up to the same summary however they are split and ordered", () => {
    const parts = [runBatch(shop, "B", 99, 120, 80), runBatch(shop, "B", 99, 0, 50), runBatch(shop, "B", 99, 50, 70)];
    const merged = parts.reduce(mergeBatch, emptyBatch());
    expect(summarize(merged)).toEqual(summarize(whole));
    expect(merged.examples).toEqual(whole.examples);
    expect(merged.defenses).toEqual(whole.defenses);
    expect(merged.techniques).toEqual(whole.techniques);
  });

  it("point to example runs that the player can reproduce", () => {
    for (const [outcome, index] of Object.entries(whole.examples)) {
      const state = runToEnd(createSimulation(shop, { loadout: "B", seed: deriveSeed(99, index), autopilot: true }));
      expect(state.outcome).toBe(outcome);
    }
  });

  it("count every run once and start each path at an entry point", () => {
    expect(Object.values(whole.outcomes).reduce((a, b) => a + b)).toBe(200);
    expect(Object.values(whole.paths).reduce((a, b) => a + b, 0)).toBe(whole.outcomes.breach);
    for (const { nodes } of summarize(whole).topPaths) {
      expect(["web", "vpn", "ws1", "ws2"]).toContain(nodes[0]);
      expect(nodes.at(-1)).toBe("db");
    }
  });
});

describe("summary", () => {
  it("handles an empty batch", () => {
    expect(summarize(emptyBatch())).toMatchObject({ breachRate: 0, meanDetect: null, medianDetect: null, topPaths: [] });
  });

  it("puts the rate inside a Wilson interval that narrows with more runs", () => {
    const [low, high] = wilson(30, 100);
    expect(low).toBeLessThan(0.3);
    expect(high).toBeGreaterThan(0.3);
    const [low2, high2] = wilson(3000, 10000);
    expect(high2 - low2).toBeLessThan(high - low);
    expect(wilson(0, 50)[0]).toBeCloseTo(0);
  });
});

describe("attack path", () => {
  it("keeps hosts that were cleaned on the way and leaves out detours", () => {
    const { state } = createSimulation(shop, { loadout: "A", autopilot: true });
    const step = (technique: TechniqueId, from: string, to: string, success = true) =>
      state.events.push({ kind: "attempt", success, action: { technique, from, to, edges: [], firewalls: [] } } as unknown as SimEvent);
    step("T1566", "net", "ws1");
    step("T1210", "ws1", "app", false);
    step("T1210", "ws1", "ws2");
    step("T1021", "ws2", "ws1");
    step("T1210", "ws1", "app");
    step("T1210", "app", "db");
    step("T1005", "db", "db");
    // No footholds are left at all.
    expect(attackPath(state, "db")).toEqual(["ws1", "app", "db"]);
  });
});
