import type { LoadoutId, Scenario } from "@/engine/types";

/**
 * Everything that changes simulation results, for one loadout or for both.
 * Moving or renaming a node does not, and neither does the budget.
 */
export function simulationKey(scenario: Scenario, loadout?: LoadoutId): string {
  const { profile, seed, edges, loadouts } = scenario;
  return JSON.stringify([profile, seed, scenario.nodes.map((n) => [n.id, n.type, n.crown]), edges, loadout ? loadouts[loadout] : loadouts]);
}
