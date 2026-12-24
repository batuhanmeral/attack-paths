import { buildPreset, PRESET_IDS } from "@/engine/presets";
import type { SharedDocument } from "@/engine/scenario";
import type { Scenario } from "@/engine/types";

export const MAX_KEPT = 10;

/** The same text for equal values, whatever the order of their keys. */
const canonical = (value: unknown) =>
  JSON.stringify(value, (_key, part: unknown) =>
    part && typeof part === "object" && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)))
      : part,
  );

export const sameScenario = (a: Scenario, b: Scenario) => a === b || canonical(a) === canonical(b);

export const sameDocument = (a: SharedDocument, b: SharedDocument) => canonical(a) === canonical(b);

export const hasResponses = ({ exercise }: SharedDocument) => (exercise?.interventions.length ?? 0) > 0;

/** Whether nothing would be lost if only `doc` was left of the two. */
export const covers = (doc: SharedDocument, other: SharedDocument) =>
  sameScenario(doc.scenario, other.scenario) && (!hasResponses(other) || canonical(doc.exercise) === canonical(other.exercise));

/** Whether the user changed the network or responded to the attack since `original` was opened. */
export const isChanged = (doc: SharedDocument, original: SharedDocument) => !covers(original, doc);

/** An example network nobody changed can be opened again at any time. */
const isUntouched = (doc: SharedDocument) => {
  const preset = PRESET_IDS.find((id) => id === doc.scenario.nameKey);
  return preset !== undefined && covers({ scenario: buildPreset(preset) }, doc);
};

/** Puts the user's own work at the front of the list that a shared link must not destroy. */
export function keep(kept: SharedDocument[], doc: SharedDocument): SharedDocument[] {
  if (isUntouched(doc)) return kept;
  const first = kept.find((k) => covers(k, doc)) ?? doc;
  return [first, ...kept.filter((k) => !covers(first, k))].slice(0, MAX_KEPT);
}

/** Adds what another tab kept in the meantime. */
export const mergeKept = (kept: SharedDocument[], stored: SharedDocument[]): SharedDocument[] => [
  ...kept,
  ...stored.filter((s) => !kept.some((k) => covers(k, s))),
].slice(0, MAX_KEPT);
