import { MODEL, NODES, PROFILES, SOC, TECHNIQUES } from "./catalog";
import { compileNetwork, isExposed, routesFrom, type Network, type Route } from "./network";
import { detectionChance, leavesTrace, successChance, successP } from "./probability";
import { createStreams, draw } from "./rng";
import {
  DOMAIN_ADMIN,
  type AbortReason,
  type Action,
  type Alert,
  type AttemptEvent,
  type Foothold,
  type Intervention,
  type LoadoutId,
  type NodeType,
  type Outcome,
  type Placement,
  type QueueItem,
  type Scenario,
  type Severity,
  type SimEvent,
  type SimState,
  type Tactic,
  type TechniqueId,
  type TimedIntervention,
} from "./types";

export interface Simulation {
  net: Network;
  state: SimState;
}

export interface SimOptions {
  loadout: LoadoutId | Placement[];
  seed?: number;
  /** Let the simulated SOC team triage and respond on its own. */
  autopilot: boolean;
}

type Unnumbered<T> = T extends unknown ? Omit<T, "seq" | "time"> : never;
type UnscheduledItem<T> = T extends unknown ? Omit<T, "seq"> : never;

const SEVERITY: Partial<Record<Tactic, Severity>> = {
  reconnaissance: "low",
  discovery: "low",
  "initial-access": "medium",
  persistence: "medium",
  "privilege-escalation": "medium",
  collection: "medium",
  "command-and-control": "medium",
};

/** What sensors get wrong, and the only node types where that makes sense. */
const FALSE_ALERTS: readonly { technique: TechniqueId; on?: readonly NodeType[] }[] = [
  { technique: "T1021" },
  { technique: "T1018" },
  { technique: "T1003" },
  { technique: "T1071" },
  { technique: "T1041" },
  { technique: "T1053" },
  { technique: "T1566", on: ["workstation"] },
  { technique: "T1110", on: ["vpn", "mail", "ad"] },
  { technique: "T1005", on: ["file", "database", "app", "backup"] },
];

/** Number of phrasings the UI has for routine log lines. */
export const ROUTINE_LOG_VARIANTS = 6;

/** The account an attacker finds on a node: an employee's or a service's. */
export function accountOf(net: Network, node: string): string {
  return `${net.nodes.get(node)?.type === "workstation" ? "user" : "svc"}:${node}`;
}

/** Every account in the network, for the SOC screen. */
export function accountsOf(net: Network): string[] {
  const accounts = net.hosts.map((id) => accountOf(net, id));
  return net.adServers.length > 0 ? [DOMAIN_ADMIN, ...accounts] : accounts;
}

export function createSimulation(scenario: Scenario, options: SimOptions): Simulation {
  return startSimulation(compileNetwork(scenario, options.loadout), options.seed ?? scenario.seed, options.autopilot);
}

export function startSimulation(net: Network, seed: number, autopilot: boolean): Simulation {
  const state: SimState = {
    seed,
    autopilot,
    rng: createStreams(seed),
    clock: 0,
    steps: 0,
    nextSeq: 0,
    queue: [],
    current: null,
    footholds: [],
    known: [],
    accounts: [],
    sensorsDown: [],
    sabotagedBackups: [],
    failures: {},
    discovered: [],
    recon: { scan: false, identities: false },
    c2: null,
    isolated: [],
    isolatedAt: {},
    disabledAccounts: [],
    blockedEdges: [],
    alerts: [],
    events: [],
    evictions: 0,
    activeSinceEviction: false,
    waits: 0,
    frustration: 0,
    socBusyUntil: 0,
    firstAlertAt: null,
    detectedAt: null,
    disruption: 0,
    outcome: null,
    target: null,
  };
  emit(state, { kind: "start" });
  if (PROFILES[net.scenario.profile].startsInside) placeInsider(net, state);
  planNext(net, state);
  return { net, state };
}

/** Runs the next scheduled item. Returns false once the exercise is over. */
export function step({ net, state }: Simulation): boolean {
  if (state.outcome) return false;
  let index = 0;
  for (let i = 1; i < state.queue.length; i++) {
    const a = state.queue[i]!;
    const b = state.queue[index]!;
    if (a.at < b.at || (a.at === b.at && a.seq < b.seq)) index = i;
  }
  const item = state.queue.splice(index, 1)[0];
  if (!item) {
    finish(state, giveUpOutcome(state));
    return false;
  }
  state.steps++;
  advanceClock(net, state, item.at);

  switch (item.kind) {
    case "attack":
      resolveAttack(net, state);
      break;
    case "wait":
      break;
    case "noise":
      makeNoise(net, state, item.alert);
      break;
    case "verdict":
      giveVerdict(net, state, item.alert, item.by);
      break;
    case "restore":
      restoreNode(net, state, item.node);
      break;
    case "restoreAccount":
      restoreAccount(state, item.account);
      break;
  }
  if (!state.outcome && (item.kind === "attack" || item.kind === "wait")) planNext(net, state);
  return state.outcome === null;
}

/** Applies a user decision at the current moment of the simulated clock. */
export function intervene({ net, state }: Simulation, action: Intervention): boolean {
  if (state.outcome) return false;
  return applyResponse(net, state, action, "user");
}

/** Rebuilds a run from its seed and interventions. */
export function replay(sim: Simulation, interventions: readonly TimedIntervention[], untilStep = Infinity): Simulation {
  let next = 0;
  for (;;) {
    while (next < interventions.length && interventions[next]!.step <= sim.state.steps) {
      intervene(sim, interventions[next]!.action);
      next++;
    }
    if (sim.state.steps >= untilStep || !step(sim)) return sim;
  }
}

export function runToEnd(sim: Simulation): SimState {
  while (step(sim));
  return sim.state;
}

export function cloneState(state: SimState): SimState {
  // Events are never edited after they are emitted, so sharing them is safe.
  const { events, ...rest } = state;
  return { ...structuredClone(rest), events: [...events] };
}

// Clock and bookkeeping

function emit(state: SimState, event: Unnumbered<SimEvent>): void {
  state.events.push({ ...event, seq: state.nextSeq++, time: state.clock } as SimEvent);
}

function schedule(state: SimState, item: UnscheduledItem<QueueItem>): void {
  state.queue.push({ ...item, seq: state.nextSeq++ } as QueueItem);
}

function advanceClock(net: Network, state: SimState, to: number): void {
  const hours = Math.max(0, to - state.clock) / 60;
  let rate = state.blockedEdges.length * 2 + state.disabledAccounts.length * 0.5;
  for (const id of state.isolated) rate += NODES[net.nodes.get(id)!.type].weight;
  state.disruption += rate * hours;
  state.clock = Math.max(state.clock, to);
}

function finish(state: SimState, outcome: Outcome, target?: string): void {
  state.outcome = outcome;
  state.target = target ?? null;
  state.current = null;
  state.queue = [];
  emit(state, { kind: "end", outcome, target });
}

const giveUpOutcome = (state: SimState): Outcome => (state.evictions > 0 ? "contained" : "repelled");

const activeFootholds = (state: SimState) => state.footholds.filter((f) => f.active);
const footholdOn = (state: SimState, node: string) => state.footholds.find((f) => f.node === node);
const usable = (state: SimState, account: string) =>
  state.accounts.includes(account) && !state.disabledAccounts.includes(account);
const addUnique = (list: string[], value: string) => {
  if (!list.includes(value)) list.push(value);
};
const remove = (list: string[], value: string) => {
  const i = list.indexOf(value);
  if (i >= 0) list.splice(i, 1);
};

// Attacker

function placeInsider(net: Network, state: SimState): void {
  const candidates = net.workstations.length > 0 ? net.workstations : net.hosts.filter((id) => !net.crowns.includes(id));
  if (candidates.length === 0) return;
  const node = candidates[Math.floor(draw(state.rng, "attacker") * candidates.length)]!;
  const account = accountOf(net, node);
  state.footholds.push(newFoothold(node, "user"));
  state.activeSinceEviction = true;
  state.accounts.push(account);
  emit(state, {
    kind: "attempt",
    action: { technique: "T1078", from: node, to: node, edges: [], firewalls: [], account },
    success: true,
    p: 1,
    roll: 0,
    factors: [],
    detectP: 0,
    detectRoll: 1,
    detectFactors: [],
    detected: false,
    visible: false,
    gained: [account],
  });
}

const newFoothold = (node: string, privilege: Foothold["privilege"]): Foothold => ({
  node,
  privilege,
  persistent: false,
  active: true,
  dumped: false,
  collected: false,
});

interface Candidate {
  action: Action;
  weight: number;
}

/**
 * Way out to the internet from a held host. Without a direct route the attacker
 * relays traffic through other hosts it holds, so cutting any relay cuts it off.
 */
function egressRoute(net: Network, state: SimState, from: string): Route | undefined {
  const queue: { node: string; route: Route }[] = [{ node: from, route: { edges: [], firewalls: [], nodes: [from] } }];
  const seen = new Set([from]);
  for (let i = 0; i < queue.length; i++) {
    const { node, route } = queue[i]!;
    const reach = routesFrom(net, node, state.isolated, state.blockedEdges);
    const join = (next: Route): Route => ({
      edges: [...route.edges, ...next.edges],
      firewalls: [...route.firewalls, ...next.firewalls],
      nodes: [...route.nodes, ...next.nodes.slice(1)],
    });
    const exit = net.internet ? reach.get(net.internet) : undefined;
    if (exit) return join(exit);
    for (const [id, next] of reach) {
      if (seen.has(id) || !footholdOn(state, id)?.active) continue;
      seen.add(id);
      queue.push({ node: id, route: join(next) });
    }
  }
  return undefined;
}

/** Accounts a password guess on `node` can reveal. Disabled ones are of no use. */
function guessable(net: Network, state: SimState, node: string): string[] {
  const enabled = (id: string) => !state.disabledAccounts.includes(id);
  const staff = net.workstations.map((id) => accountOf(net, id)).filter(enabled);
  return staff.length > 0 ? staff : [accountOf(net, node)].filter(enabled);
}

const failureKey = (a: Pick<Action, "technique" | "to">) => `${a.technique}|${a.to}`;

/** Every step the attacker could take now, weighted by preference, odds and progress. */
function candidates(net: Network, state: SimState): Candidate[] {
  const profile = PROFILES[net.scenario.profile];
  const list: Candidate[] = [];
  const footholds = activeFootholds(state);
  const routes = (from: string) => routesFrom(net, from, state.isolated, state.blockedEdges);

  const add = (technique: TechniqueId, from: string, to: string, goal: number, route?: Route, account?: string) => {
    const preference = profile.uses[technique];
    if (!preference || goal <= 0) return;
    const action: Action = { technique, from, to, edges: route?.edges ?? [], firewalls: route?.firewalls ?? [] };
    if (account) action.account = account;
    const failures = state.failures[failureKey(action)] ?? 0;
    const p = successP(net, state, action);
    list.push({ action, weight: (preference * goal * p ** 0.7 * 0.6 ** failures) ** 1.4 });
  };

  if (net.internet && !profile.startsInside) {
    const inside = footholds.length > 0;
    const outside = routes(net.internet);
    const exposed = [...outside].filter(([id, route]) => isExposed(net, id, route));
    const vpns = exposed.filter(([id]) => net.nodes.get(id)!.type === "vpn");
    const effort = inside ? 0.04 : 1;

    if (!state.recon.scan && exposed.length > 0) add("T1595", net.internet, exposed[0]![0], effort, exposed[0]![1]);
    const reachableStaff = net.workstations.filter((id) => outside.has(id) && !footholdOn(state, id));
    if (!state.recon.identities && reachableStaff.length > 0) {
      add("T1589", net.internet, reachableStaff[0]!, effort, outside.get(reachableStaff[0]!));
    }
    for (const id of reachableStaff) {
      add("T1566", net.internet, id, effort / Math.sqrt(reachableStaff.length), outside.get(id));
    }
    for (const [id, route] of exposed) {
      if (footholdOn(state, id)) continue;
      add("T1190", net.internet, id, effort / (0.7 + 0.3 * (net.distance.get(id) ?? 3)), route);
    }
    const stolen = state.accounts.find((a) => usable(state, a));
    for (const [id, route] of vpns) {
      if (stolen) {
        if (!footholdOn(state, id)) add("T1133", net.internet, id, effort * 3, route, stolen);
      } else if (guessable(net, state, id).length > 0) add("T1110", net.internet, id, effort * 0.9, route);
    }
  }

  const hasDomainAdmin = usable(state, DOMAIN_ADMIN);
  // A disabled domain admin account cannot be won again.
  const seeksDomainAdmin = !hasDomainAdmin && !state.disabledAccounts.includes(DOMAIN_ADMIN);
  const login = hasDomainAdmin ? DOMAIN_ADMIN : state.accounts.find((a) => usable(state, a));
  const encrypts = profile.objective === "encrypt";

  for (const f of footholds) {
    const reach = routes(f.node);
    const type = net.nodes.get(f.node)!.type;
    const onCrown = net.crowns.includes(f.node);
    const here = net.distance.get(f.node) ?? 9;

    if (!state.discovered.includes(f.node)) {
      const hidden = [...reach.keys()].some((id) => id !== net.internet && !state.known.includes(id));
      if (hidden) add("T1018", f.node, f.node, onCrown ? 0.2 : 1.8);
    }
    if (!f.persistent) add("T1053", f.node, f.node, 0.45);
    if (f.privilege === "user") {
      const wantsAdmin = onCrown && encrypts ? 4 : seeksDomainAdmin && !onCrown ? (type === "ad" ? 2 : 0.8) : 0.1;
      add("T1068", f.node, f.node, wantsAdmin);
    } else {
      const defenses = net.onNode.get(f.node);
      const watched = (defenses?.has("edr") || defenses?.has("logging")) && !state.sensorsDown.includes(f.node);
      if (watched) add("T1685", f.node, f.node, onCrown ? 1.4 : 0.6);
      if (type === "ad") {
        if (seeksDomainAdmin) add("T1003.006", f.node, f.node, 3);
      } else if (!f.dumped && !hasDomainAdmin) add("T1003", f.node, f.node, 1.2);
    }
    if (seeksDomainAdmin) {
      for (const ad of net.adServers) {
        if (state.known.includes(ad) && reach.has(ad) && ad !== f.node) {
          add("T1558", f.node, ad, 0.7, reach.get(ad));
        }
      }
    }

    for (const [id, route] of reach) {
      if (id === net.internet || !state.known.includes(id) || footholdOn(state, id)) continue;
      const progress = here - (net.distance.get(id) ?? 9);
      let goal = progress > 0 ? 1.8 : progress === 0 ? 0.2 : 0.06;
      const targetType = net.nodes.get(id)!.type;
      if (targetType === "ad" && !hasDomainAdmin) goal = Math.max(goal, 0.7);
      if (targetType === "backup" && encrypts) goal = Math.max(goal, 0.7);
      if (login) add("T1021", f.node, id, goal, route, login);
      add("T1210", f.node, id, goal, route);
    }

    if (type === "backup" && encrypts && !state.sabotagedBackups.includes(f.node)) add("T1490", f.node, f.node, 3);
    if (!onCrown) continue;
    if (encrypts) {
      if (f.privilege === "admin") add("T1486", f.node, f.node, 6);
      continue;
    }
    if (!f.collected) {
      add("T1005", f.node, f.node, 6);
      continue;
    }
    const exit = egressRoute(net, state, f.node);
    if (!net.internet || !exit) continue;
    if (profile.objective === "exfiltrateWeb") add("T1567", f.node, net.internet, 8, exit);
    else if (state.c2 === f.node) add("T1041", f.node, net.internet, 8, exit);
    else add("T1071", f.node, net.internet, 6, exit);
  }
  return list;
}

function planNext(net: Network, state: SimState): void {
  const profile = PROFILES[net.scenario.profile];
  if (state.clock > profile.horizon || state.frustration >= profile.patience) {
    finish(state, giveUpOutcome(state));
    return;
  }
  const options = candidates(net, state);
  if (options.length === 0) {
    if (state.waits >= 3) {
      finish(state, giveUpOutcome(state));
      return;
    }
    state.waits++;
    emit(state, { kind: "waiting" });
    schedule(state, { at: state.clock + Math.min(1440, 300 * profile.pace), kind: "wait" });
    return;
  }

  const total = options.reduce((sum, c) => sum + c.weight, 0);
  let pick = draw(state.rng, "attacker") * total;
  let chosen = options[options.length - 1]!;
  for (const option of options) {
    pick -= option.weight;
    if (pick < 0) {
      chosen = option;
      break;
    }
  }
  const minutes = TECHNIQUES[chosen.action.technique].minutes * profile.pace * (0.6 + 0.8 * draw(state.rng, "attacker"));
  state.current = { ...chosen.action, startedAt: state.clock, endsAt: state.clock + minutes };
  schedule(state, { at: state.clock + minutes, kind: "attack" });

  // Background activity continues while the attacker works.
  const logAt = draw(state.rng, "noise");
  if (logAt < MODEL.routineLogRate) {
    schedule(state, { at: state.clock + (minutes * logAt) / MODEL.routineLogRate, kind: "noise", alert: false });
  }
  const alertRate = Math.min(0.45, MODEL.falseAlertRate + net.sensorCount * MODEL.falseAlertPerSensor);
  if (draw(state.rng, "noise") < alertRate) {
    schedule(state, { at: state.clock + minutes * draw(state.rng, "noise"), kind: "noise", alert: true });
  }
}

/** Checks a step that was planned earlier against what the defenders did since. */
function invalidReason(net: Network, state: SimState, action: Action): AbortReason | null {
  if (state.isolated.includes(action.from) || state.isolated.includes(action.to)) return "isolated";
  if (action.from !== net.internet && !footholdOn(state, action.from)?.active) return "isolated";
  if (action.account && !usable(state, action.account)) return "account";
  if (action.from !== action.to) {
    const route =
      action.to === net.internet
        ? egressRoute(net, state, action.from)
        : routesFrom(net, action.from, state.isolated, state.blockedEdges).get(action.to);
    if (!route) return "blocked";
    action.edges = route.edges;
    action.firewalls = route.firewalls;
  }
  return null;
}

function resolveAttack(net: Network, state: SimState): void {
  const current = state.current;
  if (!current) return;
  state.current = null;
  const { startedAt: _startedAt, endsAt: _endsAt, ...action } = current;

  const reason = invalidReason(net, state, action);
  if (reason) {
    emit(state, { kind: "aborted", action, reason });
    return;
  }

  const chance = successChance(net, state, action);
  const detection = detectionChance(net, state, action);
  const roll = draw(state.rng, "outcome");
  const detectRoll = draw(state.rng, "outcome");
  const success = roll < chance.p;
  const detected = detectRoll < detection.p;
  const attempt: Unnumbered<AttemptEvent> = {
    kind: "attempt",
    action,
    success,
    p: chance.p,
    roll,
    factors: chance.factors,
    detectP: detection.p,
    detectRoll,
    detectFactors: detection.factors,
    detected,
    visible: detected || leavesTrace(net, state, action),
  };

  const before = state.accounts.length;
  let ending: { outcome: Outcome; target: string } | null = null;
  if (success) {
    state.frustration = 0;
    state.activeSinceEviction = true;
    ending = applySuccess(net, state, action);
  } else {
    state.frustration++;
    const key = failureKey(action);
    state.failures[key] = (state.failures[key] ?? 0) + 1;
  }
  if (state.accounts.length > before) attempt.gained = state.accounts.slice(before);
  if (detected) {
    attempt.alert = raiseAlert(net, state, {
      technique: action.technique,
      node: action.to === net.internet ? action.from : action.to,
      source: action.from !== action.to && action.from !== net.internet ? action.from : undefined,
      account: action.account,
      genuine: true,
    });
  }
  emit(state, attempt);
  if (ending) finish(state, ending.outcome, ending.target);
}

function applySuccess(net: Network, state: SimState, action: Action): { outcome: Outcome; target: string } | null {
  const { technique, from, to } = action;
  const here = footholdOn(state, from);
  switch (technique) {
    case "T1595":
      state.recon.scan = true;
      break;
    case "T1589":
      state.recon.identities = true;
      break;
    case "T1110": {
      const accounts = guessable(net, state, to);
      const found = accounts[Math.floor(draw(state.rng, "attacker") * accounts.length)];
      if (found) addUnique(state.accounts, found);
      break;
    }
    case "T1566":
    case "T1190":
    case "T1133":
      state.footholds.push(newFoothold(to, "user"));
      addUnique(state.known, to);
      break;
    case "T1021":
    case "T1210":
      state.footholds.push(newFoothold(to, action.account === DOMAIN_ADMIN ? "admin" : "user"));
      break;
    case "T1018":
      addUnique(state.discovered, from);
      for (const id of routesFrom(net, from, state.isolated, state.blockedEdges).keys()) {
        if (id !== net.internet) addUnique(state.known, id);
      }
      break;
    case "T1053":
      if (here) here.persistent = true;
      break;
    case "T1068":
      if (here) here.privilege = "admin";
      break;
    case "T1685":
      addUnique(state.sensorsDown, from);
      break;
    case "T1003": {
      if (here) here.dumped = true;
      const own = accountOf(net, from);
      if (!state.disabledAccounts.includes(own)) addUnique(state.accounts, own);
      const isWorkstation = net.nodes.get(from)!.type === "workstation";
      const base = isWorkstation ? MODEL.domainAdminOnWorkstation : MODEL.domainAdminOnServer;
      const chance = net.adServers.length === 0 ? 0 : base * (net.org.has("pam") ? MODEL.pamCredentialExposure : 1);
      const found = draw(state.rng, "attacker") < chance;
      if (found && !state.disabledAccounts.includes(DOMAIN_ADMIN)) addUnique(state.accounts, DOMAIN_ADMIN);
      break;
    }
    case "T1558":
    case "T1003.006":
      if (!state.disabledAccounts.includes(DOMAIN_ADMIN)) addUnique(state.accounts, DOMAIN_ADMIN);
      break;
    case "T1005":
      if (here) here.collected = true;
      break;
    case "T1071":
      state.c2 = from;
      break;
    case "T1490":
      addUnique(state.sabotagedBackups, from);
      break;
    case "T1041":
    case "T1567":
      return { outcome: "breach", target: from };
    case "T1486": {
      const recovered = draw(state.rng, "attacker") < recoveryChance(net, state, from);
      return { outcome: recovered ? "mitigated" : "breach", target: from };
    }
    case "T1078":
      break;
  }
  return null;
}

/** Offline copies survive an attack; an online backup server only if it was left alone. */
function recoveryChance(net: Network, state: SimState, node: string): number {
  if (net.onNode.get(node)?.has("backup")) return MODEL.recoverImmutable;
  const servers = net.hosts.filter((id) => net.nodes.get(id)!.type === "backup" && id !== node);
  if (servers.some((id) => net.onNode.get(id)?.has("backup"))) return MODEL.recoverImmutable;
  return servers.some((id) => !state.sabotagedBackups.includes(id)) ? MODEL.recoverBackupServer : 0;
}

// Sensors and SOC

function raiseAlert(
  net: Network,
  state: SimState,
  alert: Pick<Alert, "technique" | "node" | "source" | "account" | "genuine">,
): number {
  const id = state.alerts.length;
  const u = draw(state.rng, "noise");
  const clean = Object.fromEntries(Object.entries(alert).filter(([, v]) => v !== undefined)) as typeof alert;
  state.alerts.push({
    ...clean,
    id,
    time: state.clock,
    severity: SEVERITY[TECHNIQUES[alert.technique].tactic] ?? "high",
    confidence: Math.round(alert.genuine ? 42 + 53 * u : 15 + 58 * u),
    status: "open",
  });
  if (alert.genuine) state.firstAlertAt ??= state.clock;
  if (state.autopilot) {
    const shift = socShift(net);
    const logged = net.onNode.get(alert.node)?.has("logging") ?? false;
    const minutes = shift.triageMinutes * (logged ? SOC.loggingSpeed : 1) * (0.6 + 0.8 * draw(state.rng, "soc"));
    // Analysts take alerts one at a time, so noise delays the alerts that matter.
    state.socBusyUntil = Math.max(state.clock, state.socBusyUntil) + minutes;
    schedule(state, { at: state.socBusyUntil, kind: "verdict", alert: id, by: "soc" });
  }
  return id;
}

const socShift = (net: Network) => (net.org.has("soc") ? SOC.staffed : SOC.unstaffed);

function makeNoise(net: Network, state: SimState, alert: boolean): void {
  if (net.hosts.length === 0) return;
  const watched = net.hosts.filter((id) => net.onNode.has(id));
  const pool = alert && watched.length > 0 ? watched : net.hosts;
  const pick = <T>(items: readonly T[]) => items[Math.floor(draw(state.rng, "noise") * items.length)]!;
  const node = pick(pool);
  if (!alert) {
    emit(state, { kind: "log", node, variant: Math.floor(draw(state.rng, "noise") * ROUTINE_LOG_VARIANTS) });
    return;
  }
  const type = net.nodes.get(node)!.type;
  const { technique } = pick(FALSE_ALERTS.filter(({ on }) => !on || on.includes(type)));
  const owner = pick(net.workstations.length > 0 ? net.workstations : net.hosts);
  const usesAccount = technique === "T1021" || technique === "T1110";
  const id = raiseAlert(net, state, {
    technique,
    node,
    source: technique === "T1021" && owner !== node ? owner : undefined,
    account: usesAccount ? accountOf(net, owner) : undefined,
    genuine: false,
  });
  emit(state, { kind: "falseAlert", alert: id, node });
}

function giveVerdict(net: Network, state: SimState, id: number, by: "user" | "soc"): void {
  const alert = state.alerts[id];
  if (!alert || alert.status === "confirmed" || alert.status === "dismissed") return;
  let correct = true;
  if (by === "soc") {
    const logged = net.onNode.get(alert.node)?.has("logging") ?? false;
    const roll = draw(state.rng, "soc");
    correct = alert.genuine
      ? roll < socShift(net).accuracy + (logged ? SOC.loggingAccuracy : 0)
      : roll >= SOC.falseVerdict;
  }
  const genuine = correct ? alert.genuine : !alert.genuine;
  alert.status = genuine ? "confirmed" : "dismissed";
  if (genuine && alert.genuine) state.detectedAt ??= state.clock;
  emit(state, { kind: "verdict", alert: id, genuine, by, correct });
  if (by !== "soc" || !genuine) return;

  // The team isolates hosts that are really held, or the suspect host after a wrong call.
  const suspects = [alert.node, alert.source].filter((n): n is string => n !== undefined);
  const targets = alert.genuine ? suspects.filter((n) => footholdOn(state, n)?.active) : [alert.node];
  const account = alert.genuine ? alert.account : undefined;
  if (account && !state.disabledAccounts.includes(account)) {
    applyResponse(net, state, { type: "disableAccount", account }, "soc");
    schedule(state, { at: state.clock + socShift(net).restoreMinutes, kind: "restoreAccount", account });
  }
  for (const node of targets) {
    if (state.outcome) return;
    if (!applyResponse(net, state, { type: "isolate", node }, "soc")) continue;
    if (!state.outcome) schedule(state, { at: state.clock + socShift(net).restoreMinutes, kind: "restore", node });
  }
}

function applyResponse(net: Network, state: SimState, action: Intervention, by: "user" | "soc"): boolean {
  let justified = true;
  switch (action.type) {
    case "isolate": {
      const node = net.nodes.get(action.node);
      if (!node || node.type === "internet" || state.isolated.includes(action.node)) return false;
      const foothold = footholdOn(state, action.node);
      justified = foothold?.active ?? false;
      state.isolated.push(action.node);
      state.isolatedAt[action.node] = state.clock;
      if (state.c2 === action.node) state.c2 = null;
      if (foothold) foothold.active = false;
      break;
    }
    case "reconnect": {
      if (!state.isolated.includes(action.node)) return false;
      endIsolation(state, action.node, state.clock >= cleaningEnds(net, state, action.node) ? "wipe" : "none");
      break;
    }
    case "disableAccount":
      if (state.disabledAccounts.includes(action.account)) return false;
      justified = state.accounts.includes(action.account);
      state.disabledAccounts.push(action.account);
      remove(state.accounts, action.account);
      break;
    case "enableAccount":
      if (!state.disabledAccounts.includes(action.account)) return false;
      remove(state.disabledAccounts, action.account);
      break;
    case "blockEdge":
      if (!net.edges.has(action.edge) || state.blockedEdges.includes(action.edge)) return false;
      justified = state.current?.edges.includes(action.edge) ?? false;
      state.blockedEdges.push(action.edge);
      break;
    case "unblockEdge":
      if (!state.blockedEdges.includes(action.edge)) return false;
      remove(state.blockedEdges, action.edge);
      break;
    case "investigate": {
      const alert = state.alerts[action.alert];
      if (!alert || alert.status !== "open" || state.autopilot) return false;
      alert.status = "investigating";
      const minutes = net.org.has("soc") ? 15 : 60;
      schedule(state, { at: state.clock + minutes, kind: "verdict", alert: alert.id, by });
      break;
    }
  }
  // The SOC only undoes its own work, so a user decision about the same thing cancels the plan.
  if (by === "user" && "node" in action) {
    state.queue = state.queue.filter((item) => item.kind !== "restore" || item.node !== action.node);
  } else if (by === "user" && "account" in action) {
    state.queue = state.queue.filter((item) => item.kind !== "restoreAccount" || item.account !== action.account);
  }
  emit(state, { kind: "response", action, by, justified });

  if (action.type === "isolate" && justified) {
    state.detectedAt ??= state.clock;
    if (activeFootholds(state).length === 0 && state.activeSinceEviction) {
      state.activeSinceEviction = false;
      state.evictions++;
      emit(state, { kind: "evicted", count: state.evictions });
      if (state.evictions >= PROFILES[net.scenario.profile].resilience) finish(state, "contained");
    }
  }
  return true;
}

/** When the cleanup of an isolated node is done. Reconnecting it earlier brings the intruder back. */
export function cleaningEnds(net: Network, state: SimState, node: string): number {
  return (state.isolatedAt[node] ?? 0) + socShift(net).restoreMinutes;
}

/** Puts a node back on the network. A plain wipe misses an intruder that planted persistence. */
function endIsolation(state: SimState, node: string, cleanup: "none" | "wipe" | "thorough"): void {
  remove(state.isolated, node);
  delete state.isolatedAt[node];
  const foothold = footholdOn(state, node);
  if (foothold) {
    if (cleanup === "none" || (foothold.persistent && cleanup === "wipe")) foothold.active = true;
    else state.footholds.splice(state.footholds.indexOf(foothold), 1);
  }
  if (cleanup !== "none" && !foothold?.active) {
    remove(state.sensorsDown, node);
    remove(state.discovered, node);
  }
}

function restoreNode(net: Network, state: SimState, node: string): void {
  if (!state.isolated.includes(node)) return;
  endIsolation(state, node, socShift(net).cleansPersistence ? "thorough" : "wipe");
  emit(state, { kind: "response", action: { type: "reconnect", node }, by: "soc", justified: true });
}

function restoreAccount(state: SimState, account: string): void {
  if (!state.disabledAccounts.includes(account)) return;
  remove(state.disabledAccounts, account);
  emit(state, { kind: "response", action: { type: "enableAccount", account }, by: "soc", justified: true });
}
