import { compileNetwork } from "./network";
import { explainAttempt } from "./probability";
import { deriveSeed } from "./rng";
import { runToEnd, startSimulation } from "./simulation";
import type { LoadoutId, Outcome, Placement, Scenario, SimState, TechniqueId } from "./types";

export interface TechniqueTally {
  attempts: number;
  successes: number;
  detected: number;
}

export interface DefenseTally {
  /** Steps that would have succeeded without this one defense. */
  blocked: number;
  /** Steps that would have gone unnoticed without this one defense. */
  spotted: number;
}

/** Plain, mergeable result of a batch, so workers can post it as it is. */
export interface BatchResult {
  runs: number;
  outcomes: Record<Outcome, number>;
  /** Minutes until the SOC confirmed the intrusion, one entry per detected run. */
  detectTimes: number[];
  /** Minutes until the breach, one entry per breached run. */
  breachTimes: number[];
  breachedUndetected: number;
  falseAlerts: number;
  genuineAlerts: number;
  /** Outage score in whole hundredths, so that sums stay exact in any order. */
  disruption: number;
  /** Breached runs per attack path. Key: node ids joined with ">". */
  paths: Record<string, number>;
  /** Breached runs in which the attacker held a node. */
  nodeHits: Record<string, number>;
  techniques: Partial<Record<TechniqueId, TechniqueTally>>;
  defenses: Record<string, DefenseTally>;
  /** First run index that ended in each outcome, for opening it in the player. */
  examples: Partial<Record<Outcome, number>>;
}

export function emptyBatch(): BatchResult {
  return {
    runs: 0,
    outcomes: { breach: 0, mitigated: 0, contained: 0, repelled: 0 },
    detectTimes: [],
    breachTimes: [],
    breachedUndetected: 0,
    falseAlerts: 0,
    genuineAlerts: 0,
    disruption: 0,
    paths: {},
    nodeHits: {},
    techniques: {},
    defenses: {},
    examples: {},
  };
}

export const placementKey = (p: Placement) => `${p.defense}@${p.at}`;

/** Techniques that put the attacker on a new node, and whether they start from another held node. */
const ENTRIES: Partial<Record<TechniqueId, "outside" | "inside">> = {
  T1078: "outside",
  T1566: "outside",
  T1190: "outside",
  T1133: "outside",
  T1021: "inside",
  T1210: "inside",
};

/**
 * Nodes the attacker went through to reach `target`, entry point first. Read
 * from the events, because hosts cleaned on the way no longer hold a foothold.
 */
export function attackPath(state: SimState, target: string): string[] {
  const chain = [target];
  for (const event of state.events.toReversed()) {
    if (event.kind !== "attempt" || !event.success || event.action.to !== chain[0]) continue;
    const entry = ENTRIES[event.action.technique];
    if (entry === "outside") break;
    if (entry === "inside") chain.unshift(event.action.from);
  }
  // A node can be lost and taken again: keep the direct part of the route.
  const path: string[] = [];
  for (const id of chain) {
    const seen = path.indexOf(id);
    if (seen >= 0) path.length = seen;
    path.push(id);
  }
  return path;
}

/** Runs [start, start + count) of the experiment. The result depends only on the arguments. */
export function runBatch(
  scenario: Scenario,
  loadout: LoadoutId | Placement[],
  seed: number,
  start: number,
  count: number,
): BatchResult {
  const net = compileNetwork(scenario, loadout);
  const batch = emptyBatch();
  for (let i = start; i < start + count; i++) {
    record(batch, runToEnd(startSimulation(net, deriveSeed(seed, i), true)), i);
  }
  return batch;
}

const bump = (counts: Record<string, number>, key: string) => {
  counts[key] = (counts[key] ?? 0) + 1;
};

const defenseTally = (batch: BatchResult, key: string) => (batch.defenses[key] ??= { blocked: 0, spotted: 0 });

function record(batch: BatchResult, state: SimState, index: number): void {
  const outcome = state.outcome ?? "repelled";
  batch.runs++;
  batch.outcomes[outcome]++;
  batch.examples[outcome] ??= index;
  batch.disruption += Math.round(state.disruption * 100);
  if (state.detectedAt !== null) batch.detectTimes.push(state.detectedAt);
  for (const alert of state.alerts) {
    if (alert.genuine) batch.genuineAlerts++;
    else batch.falseAlerts++;
  }

  if (outcome === "breach" && state.target) {
    batch.breachTimes.push(state.clock);
    if (state.detectedAt === null) batch.breachedUndetected++;
    bump(batch.paths, attackPath(state, state.target).join(">"));
    const held = state.events.flatMap((e) => (e.kind === "attempt" && e.success && ENTRIES[e.action.technique] ? [e.action.to] : []));
    for (const node of new Set(held)) bump(batch.nodeHits, node);
  }

  for (const event of state.events) {
    if (event.kind !== "attempt") continue;
    const tally = (batch.techniques[event.action.technique] ??= { attempts: 0, successes: 0, detected: 0 });
    tally.attempts++;
    if (event.success) tally.successes++;
    if (event.detected) tally.detected++;
    if (event.success && !event.detected) continue;
    const { decisive, decisiveSensors } = explainAttempt(event);
    for (const f of decisive) defenseTally(batch, `${f.defense}@${f.at}`).blocked++;
    for (const f of decisiveSensors) defenseTally(batch, `${f.defense}@${f.at}`).spotted++;
  }
}

/** Adds `from` to `into`. Totals do not depend on the order in which batches arrive. */
export function mergeBatch(into: BatchResult, from: BatchResult): BatchResult {
  into.runs += from.runs;
  into.breachedUndetected += from.breachedUndetected;
  into.falseAlerts += from.falseAlerts;
  into.genuineAlerts += from.genuineAlerts;
  into.disruption += from.disruption;
  into.detectTimes = into.detectTimes.concat(from.detectTimes);
  into.breachTimes = into.breachTimes.concat(from.breachTimes);
  for (const key of Object.keys(from.outcomes) as Outcome[]) {
    into.outcomes[key] += from.outcomes[key];
    const example = from.examples[key];
    if (example !== undefined) into.examples[key] = Math.min(example, into.examples[key] ?? Infinity);
  }
  for (const field of ["paths", "nodeHits"] as const) {
    for (const [key, n] of Object.entries(from[field])) into[field][key] = (into[field][key] ?? 0) + n;
  }
  for (const [id, t] of Object.entries(from.techniques) as [TechniqueId, TechniqueTally][]) {
    const tally = (into.techniques[id] ??= { attempts: 0, successes: 0, detected: 0 });
    tally.attempts += t.attempts;
    tally.successes += t.successes;
    tally.detected += t.detected;
  }
  for (const [key, t] of Object.entries(from.defenses)) {
    const tally = defenseTally(into, key);
    tally.blocked += t.blocked;
    tally.spotted += t.spotted;
  }
  return into;
}

export interface Summary {
  runs: number;
  breachRate: number;
  /** 95% Wilson interval of the breach rate. */
  breachInterval: [number, number];
  detectionRate: number;
  meanDetect: number | null;
  medianDetect: number | null;
  meanBreach: number | null;
  falseAlertsPerRun: number;
  disruptionPerRun: number;
  topPaths: { nodes: string[]; share: number; count: number }[];
}

function sortedMean(sorted: number[]): number | null {
  return sorted.length === 0 ? null : sorted.reduce((a, b) => a + b, 0) / sorted.length;
}

function sortedMedian(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function wilson(hits: number, n: number): [number, number] {
  if (n === 0) return [0, 1];
  const z = 1.96;
  const p = hits / n;
  const d = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

export function summarize(batch: BatchResult): Summary {
  const { runs, outcomes } = batch;
  const share = (n: number) => (runs === 0 ? 0 : n / runs);
  // Sorting first makes the floating point sums independent of arrival order.
  const ascending = (values: number[]) => values.toSorted((a, b) => a - b);
  const detect = ascending(batch.detectTimes);
  return {
    runs,
    breachRate: share(outcomes.breach),
    breachInterval: wilson(outcomes.breach, runs),
    detectionRate: share(detect.length),
    meanDetect: sortedMean(detect),
    medianDetect: sortedMedian(detect),
    meanBreach: sortedMean(ascending(batch.breachTimes)),
    falseAlertsPerRun: share(batch.falseAlerts),
    disruptionPerRun: share(batch.disruption) / 100,
    topPaths: Object.entries(batch.paths)
      .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))
      .slice(0, 6)
      .map(([key, count]) => ({ nodes: key.split(">"), count, share: count / outcomes.breach })),
  };
}

export const breachRateOf = (batch: BatchResult) => (batch.runs === 0 ? 0 : batch.outcomes.breach / batch.runs);

/** Damage score used to rank defenses. Lower is better. */
export function lossOf(batch: BatchResult): number {
  if (batch.runs === 0) return 0;
  const { breach, mitigated } = batch.outcomes;
  return (breach + 0.35 * mitigated - 0.03 * batch.detectTimes.length) / batch.runs;
}
