import type { NetEdge, NetNode, NodeType, Placement, ProfileId, Scenario } from "./types";

export const PRESET_IDS = ["agency", "shop", "hospital", "factory", "ministry", "blank"] as const;
export type PresetId = (typeof PRESET_IDS)[number];

type NodeRow = [id: string, type: NodeType, labelKey: string, x: number, y: number, crown?: true];
type PlacementRow = [defense: Placement["defense"], ...at: string[]];

interface PresetSpec {
  profile: ProfileId;
  seed: number;
  budget: number;
  nodes: NodeRow[];
  /** "a-b" pairs of node ids. */
  links: string[];
  A: PlacementRow[];
  B: PlacementRow[];
}

const linkId = (pair: string) => `l_${pair.replace("-", "_")}`;

/** A row names a link as "a-b"; anything else is a node id or "org". */
const expand = (rows: PlacementRow[]): Placement[] =>
  rows.flatMap(([defense, ...places]) => places.map((at) => ({ defense, at: at.includes("-") ? linkId(at) : at })));

const PRESETS: Record<PresetId, PresetSpec> = {
  agency: {
    profile: "opportunist",
    seed: 20,
    budget: 18,
    nodes: [
      ["net", "internet", "internet", 0, 160],
      ["fw", "firewall", "firewall", 160, 160],
      ["sw", "switch", "officeSwitch", 340, 160],
      ["vpn", "vpn", "vpn", 180, 320],
      ["mail", "mail", "mail", 340, 0],
      ["ws1", "workstation", "design", 520, 20],
      ["ws2", "workstation", "accounting", 560, 160],
      ["ws3", "workstation", "manager", 520, 300],
      ["file", "file", "projectFiles", 350, 330, true],
    ],
    links: ["net-fw", "fw-sw", "fw-vpn", "vpn-sw", "sw-mail", "sw-ws1", "sw-ws2", "sw-ws3", "sw-file"],
    A: [
      ["patch", "vpn"],
      ["logging", "file"],
    ],
    B: [
      ["mfa", "vpn", "file"],
      ["patch", "vpn", "mail", "file"],
      ["edr", "file"],
      ["segmentation", "sw-file"],
      ["logging", "vpn", "file"],
    ],
  },
  shop: {
    profile: "apt",
    seed: 22,
    budget: 26,
    nodes: [
      ["net", "internet", "internet", 0, 220],
      ["fw", "firewall", "edgeFirewall", 160, 220],
      ["web", "web", "storefront", 320, 60],
      ["app", "app", "orderService", 520, 60],
      ["db", "database", "customerDb", 720, 60, true],
      ["vpn", "vpn", "vpn", 300, 380],
      ["sw", "switch", "officeSwitch", 500, 240],
      ["ws1", "workstation", "developer", 460, 410],
      ["ws2", "workstation", "support", 620, 400],
      ["ad", "ad", "directory", 720, 250],
    ],
    links: ["net-fw", "fw-web", "web-app", "app-db", "fw-vpn", "vpn-sw", "fw-sw", "sw-ws1", "sw-ws2", "sw-ad", "sw-app", "ad-db"],
    A: [
      ["waf", "web"],
      ["patch", "web"],
      ["edr", "ws1", "ws2"],
      ["logging", "web", "db"],
    ],
    B: [
      ["waf", "web"],
      ["patch", "web", "app", "db"],
      ["mfa", "vpn", "db"],
      ["segmentation", "app-db", "ad-db"],
      ["logging", "db", "app"],
      ["pam", "org"],
      ["encryption", "db"],
    ],
  },
  hospital: {
    profile: "ransomware",
    seed: 7,
    budget: 34,
    nodes: [
      ["net", "internet", "internet", 0, 230],
      ["fw", "firewall", "firewall", 160, 230],
      ["vpn", "vpn", "vpn", 180, 60],
      ["mail", "mail", "mail", 340, 40],
      ["sw", "switch", "coreSwitch", 360, 230],
      ["ws1", "workstation", "reception", 230, 410],
      ["ws2", "workstation", "nurses", 380, 430],
      ["ws3", "workstation", "billing", 530, 410],
      ["ad", "ad", "directory", 510, 60],
      ["app", "app", "imaging", 600, 270],
      ["db", "database", "patientRecords", 770, 150, true],
      ["bak", "backup", "backupServer", 770, 340],
    ],
    links: [
      "net-fw",
      "fw-sw",
      "fw-vpn",
      "vpn-sw",
      "sw-mail",
      "sw-ws1",
      "sw-ws2",
      "sw-ws3",
      "sw-ad",
      "sw-app",
      "sw-db",
      "app-db",
      "app-bak",
    ],
    A: [
      ["emailFilter", "mail"],
      ["patch", "vpn", "mail"],
      ["edr", "ws1"],
      ["logging", "ad"],
    ],
    B: [
      ["emailFilter", "mail"],
      ["mfa", "vpn", "ad"],
      ["edr", "db", "ad", "app"],
      ["patch", "vpn", "app", "db"],
      ["segmentation", "sw-db", "app-db"],
      ["backup", "db"],
      ["logging", "ad", "db"],
      ["hardening", "db"],
    ],
  },
  factory: {
    profile: "insider",
    seed: 12,
    budget: 20,
    nodes: [
      ["net", "internet", "internet", 0, 180],
      ["fw", "firewall", "edgeFirewall", 160, 180],
      ["sw", "switch", "officeSwitch", 330, 180],
      ["ws1", "workstation", "planning", 270, 10],
      ["ws2", "workstation", "engineering", 430, 10],
      ["ad", "ad", "directory", 270, 350],
      ["file", "file", "drawings", 430, 360],
      ["fw2", "firewall", "plantFirewall", 530, 180],
      ["sw2", "switch", "plantSwitch", 700, 180],
      ["hist", "database", "recipes", 700, 10, true],
      ["plc", "ot", "lineControl", 870, 180],
      ["hmi", "workstation", "operatorPanel", 700, 350],
    ],
    links: ["net-fw", "fw-sw", "sw-ws1", "sw-ws2", "sw-ad", "sw-file", "sw-fw2", "fw2-sw2", "sw2-hist", "sw2-plc", "sw2-hmi"],
    A: [
      ["patch", "ws1"],
      ["edr", "ws2"],
      ["logging", "ad"],
    ],
    B: [
      ["firewallRule", "sw-fw2"],
      ["segmentation", "sw2-hist"],
      ["mfa", "hist"],
      ["encryption", "hist"],
      ["decoy", "file", "hist"],
      ["logging", "hist", "ad"],
      ["pam", "org"],
    ],
  },
  ministry: {
    profile: "apt",
    seed: 24,
    budget: 40,
    nodes: [
      ["net", "internet", "internet", 0, 240],
      ["fw", "firewall", "edgeFirewall", 150, 240],
      ["web", "web", "citizenPortal", 300, 80],
      ["mail", "mail", "mail", 300, 240],
      ["vpn", "vpn", "vpn", 300, 400],
      ["fw2", "firewall", "innerFirewall", 460, 240],
      ["sw", "switch", "coreSwitch", 630, 240],
      ["ws1", "workstation", "registry", 520, 420],
      ["ws2", "workstation", "analyst", 680, 430],
      ["ws3", "workstation", "admin", 840, 400],
      ["ad", "ad", "directory", 580, 70],
      ["app", "app", "caseSystem", 810, 230],
      ["db", "database", "stateArchive", 980, 110, true],
      ["bak", "backup", "backupServer", 990, 290],
    ],
    links: [
      "net-fw",
      "fw-web",
      "fw-mail",
      "fw-vpn",
      "web-fw2",
      "mail-fw2",
      "vpn-fw2",
      "fw2-sw",
      "sw-ws1",
      "sw-ws2",
      "sw-ws3",
      "sw-ad",
      "sw-app",
      "app-db",
      "app-bak",
      "ws3-db",
    ],
    A: [
      ["patch", "web", "mail", "vpn"],
      ["mfa", "vpn"],
      ["edr", "ws1", "ws2"],
      ["logging", "web", "ad"],
      ["emailFilter", "mail"],
    ],
    B: [
      ["patch", "web", "mail", "vpn", "app"],
      ["mfa", "vpn", "db"],
      ["segmentation", "app-db", "ws3-db"],
      ["pam", "org"],
      ["emailFilter", "mail"],
      ["edr", "ws3", "db"],
      ["logging", "db", "ad"],
      ["decoy", "db", "app"],
      ["soc", "org"],
    ],
  },
  blank: {
    profile: "opportunist",
    seed: 1,
    budget: 24,
    nodes: [
      ["net", "internet", "internet", 0, 160],
      ["fw", "firewall", "firewall", 200, 160],
    ],
    links: ["net-fw"],
    A: [],
    B: [],
  },
};

/** Labels that the interface translates. */
export const NODE_LABEL_KEYS = [...new Set(Object.values(PRESETS).flatMap((spec) => spec.nodes.map(([, , labelKey]) => labelKey)))];

export function buildPreset(id: PresetId): Scenario {
  const spec = PRESETS[id];
  return {
    version: 1,
    name: "",
    nameKey: id,
    profile: spec.profile,
    seed: spec.seed,
    budget: spec.budget,
    nodes: spec.nodes.map(
      ([nodeId, type, labelKey, x, y, crown]): NetNode => ({ id: nodeId, type, label: "", labelKey, x, y, crown: crown ?? false }),
    ),
    edges: spec.links.map((pair): NetEdge => {
      const [source, target] = pair.split("-") as [string, string];
      return { id: linkId(pair), source, target };
    }),
    loadouts: { A: expand(spec.A), B: expand(spec.B) },
  };
}
