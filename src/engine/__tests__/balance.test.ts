import { describe, expect, it } from "vitest";
import { runBatch, summarize } from "../montecarlo";
import { placementCost } from "../network";
import { buildPreset, PRESET_IDS } from "../presets";
import { parseDocument, serializeDocument } from "../scenario";
import { createSimulation, runToEnd } from "../simulation";
import { PROFILE_IDS, type ProfileId, type Scenario } from "../types";

/** The default seed shows the lesson: alerts fire and A falls, the same attacker fails against B. */
function tellsStory(scenario: Scenario, seed: number): boolean {
  const run = (loadout: "A" | "B") => runToEnd(createSimulation(scenario, { loadout, seed, autopilot: false }));
  const [a, b] = [run("A"), run("B")];
  return (
    a.outcome === "breach" &&
    b.outcome !== "breach" &&
    a.firstAlertAt !== null &&
    a.firstAlertAt < a.clock * 0.8 &&
    a.footholds.length >= 3 &&
    a.steps >= 18 &&
    a.steps <= 60
  );
}

const RUNS = 400;
const playable = PRESET_IDS.filter((id) => id !== "blank");

/** `BALANCE=1 npm test -- balance` prints the full table while tuning the catalog. */
const profiles = (own: ProfileId) => (process.env.BALANCE ? PROFILE_IDS : [own]);

describe.each(playable)("preset %s", (id) => {
  const scenario = buildPreset(id);

  it("is a valid document within its budget", () => {
    expect(parseDocument(serializeDocument({ scenario })).scenario).toEqual(scenario);
    expect(placementCost(scenario.loadouts.A)).toBeLessThan(scenario.budget);
    expect(placementCost(scenario.loadouts.B)).toBeLessThanOrEqual(scenario.budget);
  });

  it("has a default seed that shows why the defenses matter", () => {
    if (process.env.SEEDS) {
      const found = Array.from({ length: 4000 }, (_, i) => i + 1).filter((seed) => tellsStory(scenario, seed));
      console.log(id, "seeds", found.slice(0, 12).join(" "));
    }
    expect(tellsStory(scenario, scenario.seed)).toBe(true);
  });

  it("gets safer from no defense to loadout A to loadout B", { timeout: 30_000 }, () => {
    for (const profile of profiles(scenario.profile)) {
      const [none, a, b] = ([[], "A", "B"] as const).map((loadout) => {
        const started = performance.now();
        const batch = runBatch({ ...scenario, profile }, typeof loadout === "string" ? loadout : [], 7, 0, RUNS);
        const s = summarize(batch);
        if (process.env.BALANCE) {
          const hours = (m: number | null) => (m === null ? "-" : `${Math.round(m / 60)}h`);
          const shares = Object.values(batch.outcomes).map((n) => String(Math.round((100 * n) / RUNS)).padStart(3));
          console.log(
            `${id} ${profile}${profile === scenario.profile ? "*" : ""} ${typeof loadout === "string" ? loadout : "0"}`.padEnd(26),
            `br/mi/co/re ${shares.join(" ")} | det ${Math.round(s.detectionRate * 100)}% ${hours(s.meanDetect)} ttb ${hours(s.meanBreach)}`,
            `fa ${s.falseAlertsPerRun.toFixed(1)} dis ${s.disruptionPerRun.toFixed(0)} ${((performance.now() - started) / RUNS).toFixed(2)}ms/run`,
          );
        }
        return s.breachRate;
      }) as [number, number, number];
      if (profile !== scenario.profile) continue;
      expect(none).toBeGreaterThan(0.55);
      expect(none - a).toBeGreaterThan(0.02);
      expect(a - b).toBeGreaterThan(0.2);
      expect(b).toBeGreaterThan(0.01);
    }
  });
});
