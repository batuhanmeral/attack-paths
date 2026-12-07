import { create } from "zustand";
import { contributions, planFromScratch, recommend, type Contribution, type Evaluate, type Plan } from "@/engine/advisor";
import type { BatchResult } from "@/engine/montecarlo";
import type { LoadoutId, Placement, Scenario } from "@/engine/types";
import { simulationKey } from "@/lib/simulation-key";
import { isAbort, sharedPool } from "@/worker/pool";

export interface Comparison {
  key: string;
  scenario: Scenario;
  runs: number;
  A: BatchResult;
  B: BatchResult;
}

export interface Findings {
  key: string;
  budget: number;
  scenario: Scenario;
  loadout: LoadoutId;
  baseline: BatchResult;
  contributions: Contribution[];
  add: Plan;
  fresh: Plan;
}

interface AnalysisState {
  comparison: Comparison | null;
  findings: Findings | null;
  /** What is being computed, with its share done from 0 to 1. */
  job: { kind: "comparison" | "findings"; share: number; done: number; total: number } | null;
  failed: string | null;
  compare: (scenario: Scenario, runs: number) => Promise<void>;
  investigate: (scenario: Scenario, loadout: LoadoutId) => Promise<void>;
  cancel: () => void;
}

const BASELINE_RUNS = 2000;
const CONTRIBUTION_RUNS = 1000;

let controller: AbortController | null = null;

export const useAnalysis = create<AnalysisState>()((set, get) => {
  /** Starts a job, replacing the one that is running. */
  const launch = async (kind: "comparison" | "findings", total: number, work: (signal: AbortSignal) => Promise<Partial<AnalysisState>>) => {
    controller?.abort();
    const own = new AbortController();
    controller = own;
    set({ job: { kind, share: 0, done: 0, total }, failed: null });
    try {
      const result = await work(own.signal);
      if (controller === own) set({ ...result, job: null });
    } catch (error) {
      if (controller !== own) return;
      set({ job: null, failed: isAbort(error) ? null : String(error instanceof Error ? error.message : error) });
    }
  };
  const progress = (signal: AbortSignal, share: number, done = 0) => {
    const { job } = get();
    if (job && !signal.aborted) set({ job: { ...job, share, done } });
  };

  return {
    comparison: null,
    findings: null,
    job: null,
    failed: null,

    compare: (scenario, runs) =>
      launch("comparison", runs * 2, async (signal) => {
        const done = { A: 0, B: 0 };
        const run = (id: LoadoutId) =>
          sharedPool().run(scenario, scenario.loadouts[id], scenario.seed, runs, {
            signal,
            onBatch: (n) => {
              done[id] = n;
              progress(signal, (done.A + done.B) / (runs * 2), done.A + done.B);
            },
          });
        const [A, B] = await Promise.all([run("A"), run("B")]);
        return { comparison: { key: simulationKey(scenario), scenario, runs, A, B } };
      }),

    investigate: (scenario, loadout) =>
      launch("findings", 1, async (signal) => {
        const evaluate: Evaluate = (placements: Placement[], runs) =>
          sharedPool().run(scenario, placements, scenario.seed, runs, { signal });
        const placed = scenario.loadouts[loadout];
        const baseline = await evaluate(placed, BASELINE_RUNS);
        progress(signal, 0.08);
        const contributed = await contributions(placed, evaluate, CONTRIBUTION_RUNS);
        progress(signal, 0.25);
        const add = await recommend(scenario, placed, scenario.budget, evaluate, {
          onProgress: (share) => progress(signal, 0.25 + share * 0.25),
        });
        const fresh = await planFromScratch(scenario, scenario.budget, evaluate, [add], {
          onProgress: (share) => progress(signal, 0.5 + share * 0.5),
        });
        return {
          findings: { key: simulationKey(scenario, loadout), budget: scenario.budget, scenario, loadout, baseline, contributions: contributed, add, fresh },
        };
      }),

    cancel: () => {
      controller?.abort();
      controller = null;
      set({ job: null });
    },
  };
});
