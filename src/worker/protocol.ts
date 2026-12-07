import type { BatchResult } from "@/engine/montecarlo";
import type { Placement, Scenario } from "@/engine/types";

export interface BatchRequest {
  scenario: Scenario;
  placements: Placement[];
  seed: number;
  start: number;
  count: number;
}

export type BatchResponse = { ok: true; result: BatchResult } | { ok: false; error: string };
