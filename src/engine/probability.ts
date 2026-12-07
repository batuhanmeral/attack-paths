import { DEFENSES, MODEL, NODES, PROFILES, TECHNIQUES } from "./catalog";
import type { Network } from "./network";
import {
  DOMAIN_ADMIN,
  ORG,
  type Action,
  type AttemptEvent,
  type DefenseId,
  type Factor,
  type SimState,
  type TechniqueId,
} from "./types";

const USES_EXPOSURE = new Set<TechniqueId>(["T1190", "T1110", "T1133", "T1021", "T1210", "T1068"]);
const LATERAL = new Set<TechniqueId>(["T1018", "T1021", "T1210", "T1558"]);
const EGRESS = new Set<TechniqueId>(["T1071", "T1041", "T1567"]);

export interface Estimate {
  p: number;
  factors: Factor[];
}

const clamp = (p: number) => Math.min(MODEL.maxP, Math.max(MODEL.minP, p));

/** Visits the defenses that stand between the attacker and this action. */
function visitDefenses(net: Network, state: SimState, action: Action, visit: (defense: DefenseId, at: string) => void): void {
  // Outbound traffic is judged at the host it leaves, not at the internet.
  const host = EGRESS.has(action.technique) ? action.from : action.to;
  const local = net.onNode.get(host);
  if (local) {
    const blind = state.sensorsDown.includes(host);
    for (const defense of local) {
      if (!blind || (defense !== "edr" && defense !== "logging")) visit(defense, host);
    }
  }
  for (const id of action.firewalls) {
    if (net.onNode.get(id)?.has("logging")) visit("logging", id);
  }
  for (const id of action.edges) {
    const onEdge = net.onEdge.get(id);
    if (onEdge) for (const defense of onEdge) visit(defense, id);
  }
  for (const defense of net.org) visit(defense, ORG);
  if (action.technique === "T1566") {
    const filter = net.mailServers.find((id) => net.onNode.get(id)?.has("emailFilter") && !state.isolated.includes(id));
    if (filter && filter !== host) visit("emailFilter", filter);
  }
}

/** Visits every multiplier on the success probability of an action. */
function visitSuccess(
  net: Network,
  state: SimState,
  action: Action,
  visit: (source: Factor["source"], multiplier: number, at?: string, defense?: DefenseId) => void,
): void {
  const { technique } = action;
  visit("skill", PROFILES[net.scenario.profile].skill);
  if (USES_EXPOSURE.has(technique)) visit("exposure", NODES[net.nodes.get(action.to)!.type].exposure);
  if ((technique === "T1190" && state.recon.scan) || (technique === "T1566" && state.recon.identities)) {
    visit("recon", MODEL.reconBonus);
  }
  if (technique === "T1021") {
    visit("account", action.account === DOMAIN_ADMIN ? MODEL.domainAdminLogin : MODEL.userLogin);
  }
  const friction = LATERAL.has(technique) ? MODEL.firewallLateral : EGRESS.has(technique) ? MODEL.firewallEgress : 1;
  if (friction !== 1) for (const at of action.firewalls) visit("firewall", friction, at);
  visitDefenses(net, state, action, (defense, at) => {
    const multiplier = DEFENSES[defense].prevents[technique];
    if (multiplier !== undefined) visit("defense", multiplier, at, defense);
  });
}

/** Success probability alone; the attacker calls it for every option it weighs. */
export function successP(net: Network, state: SimState, action: Action): number {
  let p = TECHNIQUES[action.technique].base;
  visitSuccess(net, state, action, (_source, multiplier) => {
    p *= multiplier;
  });
  return clamp(p);
}

export function successChance(net: Network, state: SimState, action: Action): Estimate {
  const factors: Factor[] = [];
  visitSuccess(net, state, action, (source, multiplier, at, defense) => {
    factors.push({ source, multiplier, ...(at && { at }), ...(defense && { defense }) });
  });
  return { p: clamp(factors.reduce((p, f) => p * f.multiplier, TECHNIQUES[action.technique].base)), factors };
}

/** For detection, `multiplier` holds the chance that this sensor alone notices the step. */
export function detectionChance(net: Network, state: SimState, action: Action): Estimate {
  const { technique } = action;
  const { stealth } = PROFILES[net.scenario.profile];
  const factors: Factor[] = [];
  let missed = 1 - TECHNIQUES[technique].noise * (1 - stealth * 0.7);
  visitDefenses(net, state, action, (defense, at) => {
    const strength = DEFENSES[defense].detects[technique];
    if (strength === undefined) return;
    const chance = strength * (1 - stealth * 0.55);
    factors.push({ source: "defense", multiplier: chance, defense, at });
    missed *= 1 - chance;
  });
  return { p: Math.min(MODEL.maxP, 1 - missed), factors };
}

const TRACING = new Set<DefenseId>(["logging", "edr", "decoy", "waf"]);

/** Whether some sensor writes this step to the log the SOC reads. */
export function leavesTrace(net: Network, state: SimState, action: Action): boolean {
  let traced = false;
  visitDefenses(net, state, action, (defense) => {
    traced ||= TRACING.has(defense);
  });
  return traced;
}

export interface Explanation {
  /** Success probability if no defense had been in place. */
  undefended: number;
  /** Removing any one of these alone would have let the step succeed. */
  decisive: Factor[];
  /** No single defense stopped the step, but all of them together did. */
  combined: boolean;
  /** The step failed on its own; defenses did not change the result. */
  luck: boolean;
  /** Sensors without which the step would have gone unnoticed. */
  decisiveSensors: Factor[];
}

/** Replays the same roll against counterfactual probabilities. */
export function explainAttempt(event: AttemptEvent): Explanation {
  const defenses = event.factors.filter((f) => f.source === "defense");
  const base = TECHNIQUES[event.action.technique].base;
  const without = (skip: (f: Factor) => boolean) =>
    clamp(event.factors.reduce((p, f) => (skip(f) ? p : p * f.multiplier), base));
  const undefended = without((f) => f.source === "defense");
  const decisive = event.success ? [] : defenses.filter((d) => event.roll < without((f) => f === d));
  const defeated = !event.success && event.roll < undefended;

  const missed = 1 - event.detectP;
  const decisiveSensors = event.detected
    ? event.detectFactors.filter((f) => event.detectRoll >= 1 - missed / (1 - f.multiplier))
    : [];
  return {
    undefended,
    decisive,
    combined: defeated && decisive.length === 0,
    luck: !event.success && !defeated,
    decisiveSensors,
  };
}
