import type { DefenseId, NodeType, ProfileId, Tactic, TechniqueId } from "./types";

/*
 * Every number in this file is a teaching assumption. None of them is measured
 * from real incidents; they are balanced so that trade-offs are visible.
 */

export interface NodeSpec {
  /** Traffic can pass through it, and it cannot be compromised. */
  passThrough: boolean;
  /** Reachable from the internet through one perimeter firewall. */
  published: boolean;
  /** Multiplier on exploit and login attempts against it. */
  exposure: number;
  /** Business cost of keeping it isolated, per hour. */
  weight: number;
}

const host = (exposure: number, weight: number, published = false): NodeSpec => ({
  passThrough: false,
  published,
  exposure,
  weight,
});

export const NODES: Record<NodeType, NodeSpec> = {
  internet: { passThrough: false, published: false, exposure: 1, weight: 0 },
  firewall: { passThrough: true, published: false, exposure: 1, weight: 8 },
  switch: { passThrough: true, published: false, exposure: 1, weight: 6 },
  vpn: host(0.8, 3, true),
  web: host(1, 4, true),
  mail: host(0.8, 4, true),
  workstation: host(1, 1),
  app: host(0.95, 4),
  file: host(0.95, 3),
  ad: host(0.7, 7),
  database: host(0.85, 5),
  backup: host(0.9, 2),
  ot: host(1.15, 6),
};

export interface TechniqueSpec {
  tactic: Tactic;
  base: number;
  /** Chance that someone notices it with no sensor in place. */
  noise: number;
  minutes: number;
}

export const TECHNIQUES: Record<TechniqueId, TechniqueSpec> = {
  T1595: { tactic: "reconnaissance", base: 0.9, noise: 0.05, minutes: 40 },
  T1589: { tactic: "reconnaissance", base: 0.85, noise: 0.01, minutes: 60 },
  T1566: { tactic: "initial-access", base: 0.5, noise: 0.08, minutes: 90 },
  T1190: { tactic: "initial-access", base: 0.42, noise: 0.08, minutes: 60 },
  T1110: { tactic: "credential-access", base: 0.4, noise: 0.12, minutes: 120 },
  T1133: { tactic: "initial-access", base: 0.8, noise: 0.04, minutes: 20 },
  T1078: { tactic: "initial-access", base: 1, noise: 0, minutes: 10 },
  T1053: { tactic: "persistence", base: 0.8, noise: 0.03, minutes: 25 },
  T1068: { tactic: "privilege-escalation", base: 0.55, noise: 0.06, minutes: 45 },
  T1685: { tactic: "defense-impairment", base: 0.5, noise: 0.08, minutes: 20 },
  T1003: { tactic: "credential-access", base: 0.75, noise: 0.06, minutes: 25 },
  T1558: { tactic: "credential-access", base: 0.35, noise: 0.03, minutes: 90 },
  "T1003.006": { tactic: "credential-access", base: 0.9, noise: 0.08, minutes: 30 },
  T1018: { tactic: "discovery", base: 0.92, noise: 0.03, minutes: 35 },
  T1021: { tactic: "lateral-movement", base: 0.7, noise: 0.05, minutes: 30 },
  T1210: { tactic: "lateral-movement", base: 0.45, noise: 0.08, minutes: 60 },
  T1005: { tactic: "collection", base: 0.88, noise: 0.03, minutes: 80 },
  T1071: { tactic: "command-and-control", base: 0.88, noise: 0.03, minutes: 20 },
  T1041: { tactic: "exfiltration", base: 0.85, noise: 0.06, minutes: 120 },
  T1567: { tactic: "exfiltration", base: 0.8, noise: 0.05, minutes: 60 },
  T1490: { tactic: "impact", base: 0.8, noise: 0.12, minutes: 30 },
  T1486: { tactic: "impact", base: 0.92, noise: 0.3, minutes: 60 },
};

export type DefenseScope = "node" | "edge" | "org";

export interface DefenseSpec {
  scope: DefenseScope;
  cost: number;
  /** Node types it fits. Only for scope "node". */
  fits?: readonly NodeType[];
  /** Multiplier on the success probability of a technique. */
  prevents: Partial<Record<TechniqueId, number>>;
  /** Chance that it notices a technique carried out without stealth. */
  detects: Partial<Record<TechniqueId, number>>;
}

const HOSTS = ["vpn", "web", "mail", "workstation", "app", "file", "ad", "database", "backup", "ot"] as const;
const DATA_HOSTS = ["mail", "app", "file", "ad", "database", "backup", "ot"] as const;

export const DEFENSES: Record<DefenseId, DefenseSpec> = {
  mfa: {
    scope: "node",
    cost: 2,
    fits: ["vpn", "web", "mail", "app", "file", "ad", "database", "backup", "ot"],
    prevents: { T1110: 0.15, T1133: 0.12, T1021: 0.3 },
    detects: { T1110: 0.2, T1133: 0.25 },
  },
  edr: {
    scope: "node",
    cost: 2,
    fits: ["workstation", "web", "mail", "app", "file", "ad", "database", "backup"],
    prevents: { T1566: 0.65, T1053: 0.6, T1068: 0.55, T1003: 0.4, T1210: 0.7, T1486: 0.5, T1490: 0.6 },
    detects: {
      T1566: 0.35,
      T1190: 0.25,
      T1053: 0.4,
      T1068: 0.45,
      T1685: 0.6,
      T1003: 0.6,
      T1210: 0.4,
      T1021: 0.2,
      T1486: 0.6,
      T1490: 0.55,
      "T1003.006": 0.35,
    },
  },
  patch: {
    scope: "node",
    cost: 1,
    fits: HOSTS,
    prevents: { T1190: 0.3, T1210: 0.25, T1068: 0.5 },
    detects: {},
  },
  hardening: {
    scope: "node",
    cost: 1,
    fits: HOSTS,
    prevents: { T1566: 0.75, T1068: 0.6, T1053: 0.7, T1685: 0.5, T1018: 0.8 },
    detects: {},
  },
  logging: {
    scope: "node",
    cost: 1,
    fits: ["firewall", ...HOSTS],
    prevents: {},
    detects: {
      T1595: 0.15,
      T1190: 0.25,
      T1110: 0.5,
      T1133: 0.25,
      T1053: 0.25,
      T1068: 0.15,
      T1685: 0.4,
      T1003: 0.25,
      T1558: 0.4,
      "T1003.006": 0.5,
      T1018: 0.2,
      T1021: 0.35,
      T1210: 0.3,
      T1005: 0.25,
      T1071: 0.25,
      T1041: 0.35,
      T1567: 0.3,
      T1490: 0.4,
      T1486: 0.4,
    },
  },
  backup: {
    scope: "node",
    cost: 3,
    fits: DATA_HOSTS,
    prevents: { T1490: 0.15 },
    detects: {},
  },
  encryption: {
    scope: "node",
    cost: 2,
    fits: ["mail", "app", "file", "database", "ot"],
    prevents: { T1005: 0.35 },
    detects: {},
  },
  waf: {
    scope: "node",
    cost: 2,
    fits: ["web", "mail", "app"],
    prevents: { T1190: 0.4 },
    detects: { T1190: 0.45, T1595: 0.25 },
  },
  decoy: {
    scope: "node",
    cost: 1,
    fits: ["workstation", "app", "file", "ad", "database", "backup", "ot"],
    prevents: {},
    detects: { T1018: 0.45, T1021: 0.35, T1210: 0.35, T1005: 0.5, T1558: 0.5, T1003: 0.3 },
  },
  emailFilter: {
    scope: "node",
    cost: 3,
    fits: ["mail"],
    prevents: { T1566: 0.45 },
    detects: { T1566: 0.3 },
  },
  segmentation: {
    scope: "edge",
    cost: 3,
    prevents: { T1018: 0.6, T1021: 0.45, T1210: 0.4, T1558: 0.6 },
    detects: { T1018: 0.15, T1021: 0.15, T1210: 0.2 },
  },
  firewallRule: {
    scope: "edge",
    cost: 2,
    prevents: { T1190: 0.75, T1021: 0.6, T1210: 0.55, T1071: 0.45, T1041: 0.45, T1567: 0.6 },
    detects: { T1071: 0.15, T1041: 0.2, T1567: 0.15 },
  },
  training: {
    scope: "org",
    cost: 3,
    prevents: { T1566: 0.55, T1110: 0.7 },
    detects: { T1566: 0.35 },
  },
  pam: {
    scope: "org",
    cost: 4,
    prevents: { T1558: 0.4, "T1003.006": 0.5 },
    detects: { "T1003.006": 0.2 },
  },
  soc: {
    scope: "org",
    cost: 6,
    prevents: {},
    detects: {},
  },
};

export interface ProfileSpec {
  skill: number;
  /** 0 is loud, 1 is nearly invisible. */
  stealth: number;
  /** Multiplier on how long each step takes. */
  pace: number;
  /** Simulated minutes after which the attacker moves on. */
  horizon: number;
  /** Consecutive failures the attacker tolerates. */
  patience: number;
  /** Times the attacker can be thrown out before giving up. */
  resilience: number;
  startsInside: boolean;
  objective: "exfiltrate" | "exfiltrateWeb" | "encrypt";
  /** Preference per technique. A technique that is absent is never used. */
  uses: Partial<Record<TechniqueId, number>>;
}

const DAY = 24 * 60;

export const PROFILES: Record<ProfileId, ProfileSpec> = {
  opportunist: {
    skill: 0.8,
    stealth: 0.15,
    pace: 0.7,
    horizon: 4 * DAY,
    patience: 7,
    resilience: 1,
    startsInside: false,
    objective: "exfiltrateWeb",
    uses: {
      T1595: 1.6,
      T1566: 0.7,
      T1190: 1.4,
      T1110: 1.3,
      T1133: 1.6,
      T1068: 0.8,
      T1003: 0.8,
      T1018: 1,
      T1021: 1,
      T1210: 1.2,
      T1005: 1,
      T1567: 1,
    },
  },
  ransomware: {
    skill: 0.95,
    stealth: 0.35,
    pace: 1.4,
    horizon: 10 * DAY,
    patience: 8,
    resilience: 2,
    startsInside: false,
    objective: "encrypt",
    uses: {
      T1595: 0.8,
      T1589: 0.6,
      T1566: 1.6,
      T1190: 1,
      T1110: 1,
      T1133: 1.6,
      T1053: 0.5,
      T1068: 1.2,
      T1685: 1.1,
      T1003: 1.3,
      T1558: 0.8,
      "T1003.006": 1,
      T1018: 1.1,
      T1021: 1.4,
      T1210: 0.8,
      T1490: 1.5,
      T1486: 1,
    },
  },
  apt: {
    skill: 1.1,
    stealth: 0.75,
    pace: 14,
    horizon: 40 * DAY,
    patience: 10,
    resilience: 2,
    startsInside: false,
    objective: "exfiltrate",
    uses: {
      T1595: 0.5,
      T1589: 1.4,
      T1566: 1.5,
      T1190: 1.1,
      T1110: 0.4,
      T1133: 1.4,
      T1053: 1.3,
      T1068: 1.1,
      T1685: 0.8,
      T1003: 1.1,
      T1558: 1.2,
      "T1003.006": 1.1,
      T1018: 1,
      T1021: 1.4,
      T1210: 0.6,
      T1005: 1,
      T1071: 1.2,
      T1041: 1,
    },
  },
  insider: {
    skill: 0.85,
    stealth: 0.55,
    pace: 5,
    horizon: 30 * DAY,
    patience: 9,
    resilience: 1,
    startsInside: true,
    objective: "exfiltrateWeb",
    uses: {
      T1068: 0.8,
      T1003: 0.7,
      T1558: 0.4,
      T1018: 1,
      T1021: 1.8,
      T1210: 0.4,
      T1005: 1,
      T1567: 1,
    },
  },
};

/** Response parameters with and without the round-the-clock SOC defense. */
export const SOC = {
  staffed: { triageMinutes: 25, accuracy: 0.92, restoreMinutes: 12 * 60, cleansPersistence: true },
  unstaffed: { triageMinutes: 360, accuracy: 0.6, restoreMinutes: 24 * 60, cleansPersistence: false },
  /** An event log on the affected node speeds up and sharpens triage. */
  loggingSpeed: 0.7,
  loggingAccuracy: 0.08,
  /** Chance that a tired analyst takes a false alarm for a real one. */
  falseVerdict: 0.08,
} as const;

export const MODEL = {
  /** Friction of each firewall that lateral traffic has to cross. */
  firewallLateral: 0.65,
  firewallEgress: 0.92,
  reconBonus: 1.25,
  /** Domain admin credentials make remote logins easier than a stolen user account. */
  domainAdminLogin: 1.2,
  userLogin: 0.75,
  /** Chance that dumped memory holds domain admin credentials. */
  domainAdminOnServer: 0.4,
  domainAdminOnWorkstation: 0.18,
  pamCredentialExposure: 0.3,
  /** Chance to recover from encryption. */
  recoverImmutable: 0.85,
  recoverBackupServer: 0.35,
  minP: 0.01,
  maxP: 0.97,
  /** False alarms and routine log lines per attacker step. */
  falseAlertRate: 0.18,
  falseAlertPerSensor: 0.012,
  routineLogRate: 0.8,
} as const;
