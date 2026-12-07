import { DEFENSES } from "./catalog";
import { breachRateOf, lossOf, type BatchResult } from "./montecarlo";
import { canPlace, compileNetwork, placementCost, samePlacement } from "./network";
import { DEFENSE_IDS, ORG, type Placement, type Scenario, type TechniqueId } from "./types";

/** Simulates a set of placements. Injected, so the app can hand the work to workers. */
export type Evaluate = (placements: Placement[], runs: number) => Promise<BatchResult>;

export interface Contribution {
  placement: Placement;
  /** Rise of the breach rate when this placement alone is removed. */
  breachDelta: number;
  lossDelta: number;
}

export interface Suggestion {
  placement: Placement;
  cost: number;
  /** Breach rate before and after adding it to the plan so far. */
  before: number;
  after: number;
}

export interface Plan {
  suggestions: Suggestion[];
  placements: Placement[];
  startRate: number;
  breachRate: number;
  loss: number;
}

export interface AdvisorOptions {
  /** Runs for the first, coarse look at every candidate. */
  scoutRuns: number;
  /** Runs for the finalists. */
  finalRuns: number;
  maxPicks: number;
  /** Receives the share of the budget that is planned, from 0 to 1. */
  onProgress?: (share: number) => void;
}

export const ADVISOR_DEFAULTS: AdvisorOptions = { scoutRuns: 160, finalRuns: 800, maxPicks: 16 };

/** Every placement that is allowed in this network and not used yet. */
export function openPlacements(scenario: Scenario, used: readonly Placement[]): Placement[] {
  const spots = [ORG, ...scenario.nodes.map((n) => n.id), ...scenario.edges.map((e) => e.id)];
  return DEFENSE_IDS.flatMap((defense) => spots.map((at) => ({ defense, at }))).filter(
    (p) => canPlace(scenario, p.defense, p.at) && !used.some((q) => samePlacement(p, q)),
  );
}

/** Keeps the placements that touch what the attacker really does in this network. */
export function shortlist(scenario: Scenario, used: Placement[], baseline: BatchResult, maxCost: number, limit: number): Placement[] {
  const net = compileNetwork(scenario, used);
  const hits = (id: string) => (baseline.nodeHits[id] ?? 0) / Math.max(1, baseline.outcomes.breach);
  const activity = (id: TechniqueId) => (baseline.techniques[id]?.successes ?? 0) / Math.max(1, baseline.runs);

  const score = ({ defense, at }: Placement): number => {
    const spec = DEFENSES[defense];
    let effect = 0;
    // These two act on response and recovery, which no technique multiplier shows.
    if (defense === "soc") effect = 1.2;
    if (defense === "backup") effect = activity("T1486") * 2;
    for (const [id, m] of Object.entries(spec.prevents) as [TechniqueId, number][]) effect += (1 - m) * activity(id);
    for (const [id, d] of Object.entries(spec.detects) as [TechniqueId, number][]) effect += 0.5 * d * activity(id);
    let place = 1;
    if (spec.scope === "node" && defense !== "emailFilter") {
      place = net.nodes.get(at)?.type === "firewall" ? 0.5 : 0.1 + hits(at) + (net.crowns.includes(at) ? 0.3 : 0);
    } else if (spec.scope === "edge") {
      const edge = net.edges.get(at)!;
      const ends = [edge.source, edge.target].filter((id) => net.hosts.includes(id));
      place = ends.length === 0 ? 0.8 : 0.1 + Math.max(...ends.map(hits));
    }
    return (effect * place) / Math.sqrt(spec.cost);
  };

  return openPlacements(scenario, used)
    .filter((p) => DEFENSES[p.defense].cost <= maxCost)
    .map((placement) => ({ placement, score: score(placement) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((c) => c.placement);
}

/** Measures each placed defense by taking it away. */
export async function contributions(placements: Placement[], evaluate: Evaluate, runs: number): Promise<Contribution[]> {
  const [full, ...without] = await Promise.all([
    evaluate(placements, runs),
    ...placements.map((p) => evaluate(placements.filter((q) => q !== p), runs)),
  ]);
  return placements
    .map((placement, i) => ({
      placement,
      breachDelta: breachRateOf(without[i]!) - breachRateOf(full!),
      lossDelta: lossOf(without[i]!) - lossOf(full!),
    }))
    .sort((a, b) => b.lossDelta - a.lossDelta);
}

/**
 * Greedy search: in each round the placement with the best loss reduction for
 * its cost joins the plan, until the budget runs out or nothing helps any more.
 */
export async function recommend(
  scenario: Scenario,
  start: Placement[],
  budget: number,
  evaluate: Evaluate,
  options: Partial<AdvisorOptions> = {},
): Promise<Plan> {
  const { scoutRuns, finalRuns, maxPicks, onProgress } = { ...ADVISOR_DEFAULTS, ...options };
  const placements = [...start];
  const suggestions: Suggestion[] = [];
  const spendable = budget - placementCost(start);
  let left = spendable;
  let current = await evaluate(placements, finalRuns);
  const startRate = breachRateOf(current);

  const rank = async (list: Placement[], runs: number, reference: number) => {
    const results = await Promise.all(list.map((p) => evaluate([...placements, p], runs)));
    return list
      .map((placement, i) => {
        const result = results[i]!;
        const gain = reference - lossOf(result);
        // Square root: one strong, expensive defense may beat several weak ones.
        return { placement, result, gain, value: gain / Math.sqrt(DEFENSES[placement.defense].cost) };
      })
      .sort((a, b) => b.value - a.value);
  };

  while (suggestions.length < maxPicks) {
    onProgress?.(1 - left / Math.max(spendable, 1));
    const list = shortlist(scenario, placements, current, left, 18);
    if (list.length === 0) break;
    const reference = lossOf(current);
    // Candidates and reference must share the same runs, or luck decides who is measured further.
    const scouted = await rank(list, scoutRuns, lossOf(await evaluate(placements, scoutRuns)));
    const [best] = await rank(scouted.slice(0, 5).map((c) => c.placement), finalRuns, reference);
    if (!best || best.gain < 0.004) break;

    const cost = DEFENSES[best.placement.defense].cost;
    suggestions.push({ placement: best.placement, cost, before: breachRateOf(current), after: breachRateOf(best.result) });
    placements.push(best.placement);
    left -= cost;
    current = best.result;
  }
  onProgress?.(1);
  return { suggestions, placements, startRate, breachRate: breachRateOf(current), loss: lossOf(current) };
}

/** Defenses that do little alone but multiply the worth of others. Greedy search never opens with them. */
const OPENINGS: readonly Placement[] = [
  { defense: "soc", at: ORG },
  { defense: "pam", at: ORG },
];

/**
 * Best loadout for the whole budget. Runs the greedy search from several
 * openings, compares it with `known` plans and keeps the least loss.
 */
export async function planFromScratch(
  scenario: Scenario,
  budget: number,
  evaluate: Evaluate,
  known: Plan[] = [],
  options: Partial<AdvisorOptions> = {},
): Promise<Plan> {
  const { finalRuns, onProgress } = { ...ADVISOR_DEFAULTS, ...options };
  const starts = [[], ...OPENINGS.filter((p) => DEFENSES[p.defense].cost <= budget).map((p) => [p])];
  const shares = starts.map(() => 0);
  const plans = await Promise.all(
    starts.map((start, i) =>
      recommend(scenario, start, budget, evaluate, {
        ...options,
        onProgress: (share) => {
          shares[i] = share;
          onProgress?.(shares.reduce((a, b) => a + b, 0) / shares.length);
        },
      }),
    ),
  );
  const affordable = [...plans, ...known].filter((p) => placementCost(p.placements) <= budget);
  const best = affordable.reduce((a, b) => (b.loss < a.loss ? b : a));

  // Measures every prefix, so the list shows what each addition brings.
  const prefixes = await Promise.all(
    Array.from({ length: best.placements.length + 1 }, (_, n) => evaluate(best.placements.slice(0, n), finalRuns)),
  );
  const rates = prefixes.map(breachRateOf);
  return {
    placements: best.placements,
    suggestions: best.placements.map((placement, i) => ({
      placement,
      cost: DEFENSES[placement.defense].cost,
      before: rates[i]!,
      after: rates[i + 1]!,
    })),
    startRate: rates[0]!,
    breachRate: rates.at(-1)!,
    loss: best.loss,
  };
}
