import { z } from "zod";
import { NODES } from "./catalog";
import { canPlace } from "./network";
import { NODE_LABEL_KEYS, PRESET_IDS } from "./presets";
import { DEFENSE_IDS, NODE_TYPES, ORG, PROFILE_IDS, type LoadoutId, type Scenario, type TimedIntervention } from "./types";

// Zod would otherwise probe for eval, which the Content-Security-Policy blocks and reports.
z.config({ jitless: true });

export const LIMITS = {
  nodes: 60,
  edges: 160,
  label: 32,
  name: 60,
  budget: 200,
  interventions: 500,
  seed: 0xffffffff,
  coordinate: 20000,
} as const;

const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);
const account = z.string().regex(/^[A-Za-z0-9_:-]{1,48}$/);
const seed = z.number().int().min(0).max(LIMITS.seed);
const coordinate = z.number().min(-LIMITS.coordinate).max(LIMITS.coordinate);
const placements = z
  .array(z.object({ defense: z.enum(DEFENSE_IDS), at: id }))
  .max(LIMITS.nodes * DEFENSE_IDS.length);

const scenarioSchema = z
  .object({
    version: z.literal(1),
    name: z.string().max(LIMITS.name),
    nameKey: z.enum(PRESET_IDS).optional(),
    profile: z.enum(PROFILE_IDS),
    seed,
    budget: z.number().int().min(0).max(LIMITS.budget),
    nodes: z
      .array(
        z.object({
          id,
          type: z.enum(NODE_TYPES),
          label: z.string().max(LIMITS.label),
          labelKey: z.enum(NODE_LABEL_KEYS).optional(),
          x: coordinate,
          y: coordinate,
          crown: z.boolean(),
        }),
      )
      .max(LIMITS.nodes),
    edges: z.array(z.object({ id, source: id, target: id })).max(LIMITS.edges),
    loadouts: z.object({ A: placements, B: placements }),
  })
  .superRefine((s, ctx) => {
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
    // Nodes and links share one id space because placements refer to both.
    const ids = [...s.nodes.map((n) => n.id), ...s.edges.map((e) => e.id)];
    if (new Set(ids).size !== ids.length || ids.includes(ORG)) issue(["nodes"], "duplicate or reserved id");
    if (s.nodes.filter((n) => n.type === "internet").length > 1) issue(["nodes"], "more than one internet node");
    s.nodes.forEach((n, i) => {
      if (n.crown && (n.type === "internet" || NODES[n.type].passThrough)) issue(["nodes", i], "cannot be a target");
    });
    const nodeIds = new Set(s.nodes.map((n) => n.id));
    const pairs = new Set<string>();
    s.edges.forEach((e, i) => {
      const pair = [e.source, e.target].sort().join("|");
      if (!nodeIds.has(e.source) || !nodeIds.has(e.target) || e.source === e.target) issue(["edges", i], "broken link");
      else if (pairs.has(pair)) issue(["edges", i], "duplicate link");
      pairs.add(pair);
    });
    for (const loadout of ["A", "B"] as const) {
      const seen = new Set<string>();
      s.loadouts[loadout].forEach((p, i) => {
        const place = `${p.defense}@${p.at}`;
        if (seen.has(place) || !canPlace(s, p.defense, p.at)) issue(["loadouts", loadout, i], "defense does not fit here");
        seen.add(place);
      });
    }
  });

const intervention = z.discriminatedUnion("type", [
  z.object({ type: z.literal("isolate"), node: id }),
  z.object({ type: z.literal("reconnect"), node: id }),
  z.object({ type: z.literal("disableAccount"), account }),
  z.object({ type: z.literal("enableAccount"), account }),
  z.object({ type: z.literal("blockEdge"), edge: id }),
  z.object({ type: z.literal("unblockEdge"), edge: id }),
  z.object({ type: z.literal("investigate"), alert: z.number().int().min(0) }),
]);

/** One exercise that can be replayed on a scenario. */
export interface Exercise {
  loadout: LoadoutId;
  seed: number;
  autopilot: boolean;
  interventions: TimedIntervention[];
}

/** What a link or a JSON file carries. */
export interface SharedDocument {
  scenario: Scenario;
  exercise?: Exercise;
}

const documentSchema = z.object({
  scenario: scenarioSchema,
  exercise: z
    .object({
      loadout: z.enum(["A", "B"]),
      seed,
      autopilot: z.boolean(),
      interventions: z
        .array(z.object({ step: z.number().int().min(0), action: intervention }))
        .max(LIMITS.interventions),
    })
    .optional(),
});

export class DocumentError extends Error {
  constructor(
    readonly reason: "syntax" | "schema" | "size",
    readonly detail = "",
  ) {
    super(`${reason}: ${detail}`);
    this.name = "DocumentError";
  }
}

export function parseDocument(json: string): SharedDocument {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new DocumentError("syntax");
  }
  const result = documentSchema.safeParse(raw);
  if (!result.success) {
    // Only the place: the text of the issue is English and meant for developers.
    throw new DocumentError("schema", result.error.issues[0]?.path.join(".") || "?");
  }
  return result.data;
}

export const serializeDocument = (doc: SharedDocument, pretty = false) => JSON.stringify(doc, null, pretty ? 2 : 0);
