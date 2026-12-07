import { describe, expect, it } from "vitest";
import { contributions, openPlacements, planFromScratch, recommend, type Evaluate } from "../advisor";
import { runBatch } from "../montecarlo";
import { canPlace, placementCost, samePlacement } from "../network";
import { buildPreset } from "../presets";

const agency = buildPreset("agency");
const evaluate: Evaluate = async (placements, runs) => runBatch(agency, placements, 17, 0, runs);

describe("advisor", () => {
  it("lists only placements that fit and are still free", () => {
    const open = openPlacements(agency, agency.loadouts.B);
    expect(open.length).toBeGreaterThan(20);
    for (const p of open) {
      expect(canPlace(agency, p.defense, p.at)).toBe(true);
      expect(agency.loadouts.B.some((q) => samePlacement(p, q))).toBe(false);
    }
  });

  it("finds a plan inside the budget that clearly lowers the breach rate", { timeout: 30_000 }, async () => {
    const plan = await recommend(agency, [], 10, evaluate, { scoutRuns: 60, finalRuns: 200 });
    expect(plan.suggestions.length).toBeGreaterThan(1);
    expect(placementCost(plan.placements)).toBeLessThanOrEqual(10);
    expect(plan.breachRate).toBeLessThan(plan.startRate - 0.3);
  });

  it("never plans worse from scratch than by adding to an existing loadout", { timeout: 30_000 }, async () => {
    // The guarantee holds for any number of runs, so few are enough.
    const options = { scoutRuns: 15, finalRuns: 60, maxPicks: 6 };
    const add = await recommend(agency, agency.loadouts.A, agency.budget, evaluate, options);
    const fresh = await planFromScratch(agency, agency.budget, evaluate, [add], options);
    expect(fresh.loss).toBeLessThanOrEqual(add.loss);
    expect(placementCost(fresh.placements)).toBeLessThanOrEqual(agency.budget);
    expect(fresh.suggestions.map((s) => s.placement)).toEqual(fresh.placements);
    expect(fresh.suggestions.at(-1)!.after).toBe(fresh.breachRate);
  });

  it("suggests nothing without money", async () => {
    const plan = await recommend(agency, agency.loadouts.B, placementCost(agency.loadouts.B), evaluate, { finalRuns: 50 });
    expect(plan.suggestions).toEqual([]);
  });

  it("shows what is lost when a defense is removed", async () => {
    const result = await contributions(agency.loadouts.B, evaluate, 400);
    expect(result).toHaveLength(agency.loadouts.B.length);
    expect(result[0]!.lossDelta).toBeGreaterThan(0.02);
  });
});
