export const NODE_TYPES = [
  "internet",
  "firewall",
  "switch",
  "vpn",
  "web",
  "mail",
  "workstation",
  "app",
  "file",
  "ad",
  "database",
  "backup",
  "ot",
] as const;
export type NodeType = (typeof NODE_TYPES)[number];

export const DEFENSE_IDS = [
  "mfa",
  "edr",
  "patch",
  "hardening",
  "logging",
  "backup",
  "encryption",
  "waf",
  "decoy",
  "emailFilter",
  "segmentation",
  "firewallRule",
  "training",
  "pam",
  "soc",
] as const;
export type DefenseId = (typeof DEFENSE_IDS)[number];

export const PROFILE_IDS = ["opportunist", "ransomware", "apt", "insider"] as const;
export type ProfileId = (typeof PROFILE_IDS)[number];

export const TACTICS = [
  "reconnaissance",
  "initial-access",
  "persistence",
  "privilege-escalation",
  "defense-impairment",
  "credential-access",
  "discovery",
  "lateral-movement",
  "collection",
  "command-and-control",
  "exfiltration",
  "impact",
] as const;
export type Tactic = (typeof TACTICS)[number];

export const TECHNIQUE_IDS = [
  "T1595",
  "T1589",
  "T1566",
  "T1190",
  "T1110",
  "T1133",
  "T1078",
  "T1053",
  "T1068",
  "T1685",
  "T1003",
  "T1558",
  "T1003.006",
  "T1018",
  "T1021",
  "T1210",
  "T1005",
  "T1071",
  "T1041",
  "T1567",
  "T1490",
  "T1486",
] as const;
export type TechniqueId = (typeof TECHNIQUE_IDS)[number];

export interface NetNode {
  id: string;
  type: NodeType;
  /** Free text typed by the user. */
  label: string;
  /** Translation key used by presets until the user renames the node. */
  labelKey?: string;
  x: number;
  y: number;
  /** The attacker's objective sits on crown nodes. */
  crown: boolean;
}

export interface NetEdge {
  id: string;
  source: string;
  target: string;
}

/** `at` is a node id, an edge id, or ORG for organisation-wide defenses. */
export interface Placement {
  defense: DefenseId;
  at: string;
}
export const ORG = "org";

export type LoadoutId = "A" | "B";

export interface Scenario {
  version: 1;
  name: string;
  /** Preset the scenario started from; the UI translates its name. */
  nameKey?: string;
  profile: ProfileId;
  seed: number;
  budget: number;
  nodes: NetNode[];
  edges: NetEdge[];
  loadouts: Record<LoadoutId, Placement[]>;
}

export type Privilege = "user" | "admin";

export interface Foothold {
  node: string;
  privilege: Privilege;
  persistent: boolean;
  /** False while the node is isolated. */
  active: boolean;
  dumped: boolean;
  collected: boolean;
}

export const DOMAIN_ADMIN = "domain-admin";

/** One multiplier that shaped a probability, kept so the UI can explain it. */
export interface Factor {
  source: "skill" | "exposure" | "recon" | "account" | "firewall" | "defense";
  multiplier: number;
  defense?: DefenseId;
  at?: string;
}

export interface Action {
  technique: TechniqueId;
  from: string;
  to: string;
  edges: string[];
  firewalls: string[];
  account?: string;
}

export type Severity = "low" | "medium" | "high";
export type AlertStatus = "open" | "investigating" | "confirmed" | "dismissed";

export interface Alert {
  id: number;
  time: number;
  /** The behaviour the sensor claims to have seen. */
  technique: TechniqueId;
  node: string;
  /** Host the activity seems to come from. */
  source?: string;
  account?: string;
  severity: Severity;
  confidence: number;
  status: AlertStatus;
  /** Ground truth. The UI must not show it before a verdict. */
  genuine: boolean;
}

export const OUTCOMES = ["breach", "mitigated", "contained", "repelled"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export type Intervention =
  | { type: "isolate"; node: string }
  | { type: "reconnect"; node: string }
  | { type: "disableAccount"; account: string }
  | { type: "enableAccount"; account: string }
  | { type: "blockEdge"; edge: string }
  | { type: "unblockEdge"; edge: string }
  | { type: "investigate"; alert: number };

/** An intervention and the number of steps that ran before it. */
export interface TimedIntervention {
  step: number;
  action: Intervention;
}

export interface AttemptEvent {
  kind: "attempt";
  seq: number;
  time: number;
  action: Action;
  success: boolean;
  p: number;
  roll: number;
  factors: Factor[];
  detectP: number;
  detectRoll: number;
  detectFactors: Factor[];
  detected: boolean;
  /** Whether a sensor left a trace that the SOC can read. */
  visible: boolean;
  alert?: number;
  /** Accounts gained by this step. */
  gained?: string[];
}

export type AbortReason = "isolated" | "blocked" | "account";

export type SimEvent =
  | { kind: "start"; seq: number; time: number }
  | AttemptEvent
  | { kind: "aborted"; seq: number; time: number; action: Action; reason: AbortReason }
  | { kind: "falseAlert"; seq: number; time: number; alert: number; node: string }
  | { kind: "log"; seq: number; time: number; node: string; variant: number }
  | { kind: "verdict"; seq: number; time: number; alert: number; genuine: boolean; by: "user" | "soc"; correct: boolean }
  | { kind: "response"; seq: number; time: number; action: Intervention; by: "user" | "soc"; justified: boolean }
  | { kind: "evicted"; seq: number; time: number; count: number }
  | { kind: "waiting"; seq: number; time: number }
  | { kind: "end"; seq: number; time: number; outcome: Outcome; target?: string };

export type QueueItem =
  | { at: number; seq: number; kind: "attack" }
  | { at: number; seq: number; kind: "wait" }
  | { at: number; seq: number; kind: "noise"; alert: boolean }
  | { at: number; seq: number; kind: "verdict"; alert: number; by: "user" | "soc" }
  | { at: number; seq: number; kind: "restore"; node: string }
  | { at: number; seq: number; kind: "restoreAccount"; account: string };

export interface RngStreams {
  attacker: number;
  outcome: number;
  noise: number;
  soc: number;
}

export interface SimState {
  seed: number;
  autopilot: boolean;
  rng: RngStreams;
  clock: number;
  steps: number;
  nextSeq: number;
  queue: QueueItem[];
  current: (Action & { startedAt: number; endsAt: number }) | null;
  footholds: Foothold[];
  known: string[];
  accounts: string[];
  sensorsDown: string[];
  sabotagedBackups: string[];
  /** Failed attempts per technique and target. */
  failures: Record<string, number>;
  discovered: string[];
  recon: { scan: boolean; identities: boolean };
  c2: string | null;
  isolated: string[];
  /** When each isolated node was cut off, to know whether its cleanup is done. */
  isolatedAt: Record<string, number>;
  disabledAccounts: string[];
  blockedEdges: string[];
  alerts: Alert[];
  events: SimEvent[];
  evictions: number;
  /** Whether the attacker achieved anything since it was last thrown out. */
  activeSinceEviction: boolean;
  waits: number;
  /** Consecutive failed attempts. */
  frustration: number;
  socBusyUntil: number;
  firstAlertAt: number | null;
  detectedAt: number | null;
  disruption: number;
  outcome: Outcome | null;
  target: string | null;
}
