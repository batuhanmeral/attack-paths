import { NODES } from "@/engine/catalog";
import { canPlace } from "@/engine/network";
import { LIMITS } from "@/engine/scenario";
import type { NetNode, NodeType, Placement, Scenario } from "@/engine/types";

/** Pure edits of the network. Each returns the same object when nothing changes. */

function freeId(scenario: Scenario, prefix: string): string {
  const taken = new Set([...scenario.nodes, ...scenario.edges].map((item) => item.id));
  let n = 1;
  while (taken.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

/** Drops placements whose place is gone or no longer fits. */
function prune(scenario: Scenario): Scenario {
  const keep = (list: Placement[]) => list.filter((p) => canPlace(scenario, p.defense, p.at));
  return { ...scenario, loadouts: { A: keep(scenario.loadouts.A), B: keep(scenario.loadouts.B) } };
}

/** The saved format has a limit too: a node outside it would make the network impossible to open again. */
const inside = (value: number) => Math.max(-LIMITS.coordinate, Math.min(LIMITS.coordinate, value));

export const canBeTarget = (type: NodeType) => type !== "internet" && !NODES[type].passThrough;

export function canAddNode(scenario: Scenario, type: NodeType): boolean {
  if (scenario.nodes.length >= LIMITS.nodes) return false;
  return type !== "internet" || !scenario.nodes.some((n) => n.type === "internet");
}

export function addNode(scenario: Scenario, type: NodeType, label: string, x: number, y: number): { scenario: Scenario; id: string } | null {
  if (!canAddNode(scenario, type)) return null;
  const node: NetNode = {
    id: freeId(scenario, "n"),
    type,
    label: label.slice(0, LIMITS.label),
    x: inside(Math.round(x)),
    y: inside(Math.round(y)),
    crown: canBeTarget(type) && type === "database" && !scenario.nodes.some((n) => n.crown),
  };
  return { scenario: { ...scenario, nodes: [...scenario.nodes, node] }, id: node.id };
}

export function updateNode(scenario: Scenario, id: string, change: Partial<Omit<NetNode, "id" | "type">>): Scenario {
  const update = (n: NetNode): NetNode => {
    const next = { ...n, ...change };
    return { ...next, x: inside(next.x), y: inside(next.y) };
  };
  return { ...scenario, nodes: scenario.nodes.map((n) => (n.id === id ? update(n) : n)) };
}

export function moveNodes(scenario: Scenario, positions: Record<string, { x: number; y: number }>): Scenario {
  const nodes = scenario.nodes.map((n) => {
    const to = positions[n.id];
    if (!to) return n;
    const [x, y] = [inside(to.x), inside(to.y)];
    return x === n.x && y === n.y ? n : { ...n, x, y };
  });
  return nodes.some((n, i) => n !== scenario.nodes[i]) ? { ...scenario, nodes } : scenario;
}

export function removeItems(scenario: Scenario, ids: readonly string[]): Scenario {
  const nodes = scenario.nodes.filter((n) => !ids.includes(n.id));
  const edges = scenario.edges.filter((e) => ![e.id, e.source, e.target].some((id) => ids.includes(id)));
  if (nodes.length === scenario.nodes.length && edges.length === scenario.edges.length) return scenario;
  return prune({ ...scenario, nodes, edges });
}

export function canConnect(scenario: Scenario, a: string, b: string): boolean {
  if (a === b || scenario.edges.length >= LIMITS.edges) return false;
  return !scenario.edges.some((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a));
}

export function connect(scenario: Scenario, source: string, target: string): Scenario {
  if (!canConnect(scenario, source, target)) return scenario;
  return { ...scenario, edges: [...scenario.edges, { id: freeId(scenario, "e"), source, target }] };
}

export type Problem = "noTarget" | "noInternet" | "noHosts";

/** Why an exercise on this network would be pointless, or null when it can run. */
export function findProblem(scenario: Scenario): Problem | null {
  if (!scenario.nodes.some((n) => canBeTarget(n.type))) return "noHosts";
  if (!scenario.nodes.some((n) => n.crown)) return "noTarget";
  // Even an insider needs it: the data has to leave.
  if (!scenario.nodes.some((n) => n.type === "internet")) return "noInternet";
  return null;
}
