import { DEFENSES, NODES } from "./catalog";
import { ORG, type DefenseId, type LoadoutId, type NetEdge, type NetNode, type Placement, type Scenario } from "./types";

export interface Route {
  edges: string[];
  /** Firewalls crossed on the way. */
  firewalls: string[];
  /** Every node on the way, both ends included. */
  nodes: string[];
}

export interface Network {
  scenario: Scenario;
  loadout: Placement[];
  nodes: Map<string, NetNode>;
  edges: Map<string, NetEdge>;
  /** Nodes an attacker can hold. */
  hosts: string[];
  internet: string | null;
  crowns: string[];
  workstations: string[];
  mailServers: string[];
  adServers: string[];
  adjacency: Map<string, { edge: string; to: string }[]>;
  onNode: Map<string, Set<DefenseId>>;
  onEdge: Map<string, Set<DefenseId>>;
  org: Set<DefenseId>;
  /** Lateral hops from a host to the closest crown node. */
  distance: Map<string, number>;
  sensorCount: number;
  routeCache: Map<string, Map<string, Route>>;
}

const SENSORS: readonly DefenseId[] = ["edr", "logging", "decoy", "waf"];

export function compileNetwork(scenario: Scenario, loadout: LoadoutId | Placement[]): Network {
  const placements = typeof loadout === "string" ? scenario.loadouts[loadout] : loadout;
  const nodes = new Map(scenario.nodes.map((n) => [n.id, n]));
  const edges = new Map(scenario.edges.map((e) => [e.id, e]));
  const adjacency: Network["adjacency"] = new Map(scenario.nodes.map((n) => [n.id, []]));
  for (const e of scenario.edges) {
    adjacency.get(e.source)?.push({ edge: e.id, to: e.target });
    adjacency.get(e.target)?.push({ edge: e.id, to: e.source });
  }

  const onNode = new Map<string, Set<DefenseId>>();
  const onEdge = new Map<string, Set<DefenseId>>();
  const org = new Set<DefenseId>();
  for (const { defense, at } of placements) {
    if (at === ORG) org.add(defense);
    else {
      const index = edges.has(at) ? onEdge : onNode;
      const set = index.get(at) ?? new Set<DefenseId>();
      set.add(defense);
      index.set(at, set);
    }
  }

  const isHost = (n: NetNode) => n.type !== "internet" && !NODES[n.type].passThrough;
  const byType = (type: NetNode["type"]) => scenario.nodes.filter((n) => n.type === type).map((n) => n.id);

  const net: Network = {
    scenario,
    loadout: placements,
    nodes,
    edges,
    hosts: scenario.nodes.filter(isHost).map((n) => n.id),
    internet: byType("internet")[0] ?? null,
    crowns: scenario.nodes.filter((n) => n.crown && isHost(n)).map((n) => n.id),
    workstations: byType("workstation"),
    mailServers: byType("mail"),
    adServers: byType("ad"),
    adjacency,
    onNode,
    onEdge,
    org,
    distance: new Map(),
    sensorCount: placements.filter((p) => SENSORS.includes(p.defense)).length,
    routeCache: new Map(),
  };

  let frontier = net.crowns;
  frontier.forEach((id) => net.distance.set(id, 0));
  for (let hops = 1; frontier.length > 0; hops++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const to of routesFrom(net, id, [], []).keys()) {
        if (to !== net.internet && !net.distance.has(to)) {
          net.distance.set(to, hops);
          next.push(to);
        }
      }
    }
    frontier = next;
  }
  return net;
}

/** Relative cost of crossing an edge, so that the attacker takes the weakest road. */
function edgeCost(net: Network, edge: string): number {
  const defenses = net.onEdge.get(edge);
  let cost = 0.05;
  if (defenses?.has("segmentation")) cost += 0.8;
  if (defenses?.has("firewallRule")) cost += 0.5;
  return cost;
}

/**
 * Hosts that `from` can talk to. Only firewalls and switches forward traffic:
 * going through another host requires taking it over first.
 */
export function routesFrom(
  net: Network,
  from: string,
  isolated: readonly string[],
  blocked: readonly string[],
): Map<string, Route> {
  const key = `${from}|${isolated.join()}|${blocked.join()}`;
  const cached = net.routeCache.get(key);
  if (cached) return cached;

  const result = cheapestRoutes(net, from, isolated, blocked, 0.43);
  if (from === net.internet) {
    // A longer road with fewer firewalls can be the one that leaves a host open to the internet.
    for (const [id, route] of cheapestRoutes(net, from, isolated, blocked, 1000)) {
      if (!isExposed(net, id, result.get(id)!) && isExposed(net, id, route)) result.set(id, route);
    }
  }
  if (net.routeCache.size > 4000) net.routeCache.clear();
  net.routeCache.set(key, result);
  return result;
}

function cheapestRoutes(
  net: Network,
  from: string,
  isolated: readonly string[],
  blocked: readonly string[],
  firewallCost: number,
): Map<string, Route> {
  const result = new Map<string, Route>();
  if (!isolated.includes(from)) {
    const open: { id: string; cost: number; route: Route }[] = [
      { id: from, cost: 0, route: { edges: [], firewalls: [], nodes: [from] } },
    ];
    const done = new Set<string>();
    while (open.length > 0) {
      let best = 0;
      for (let i = 1; i < open.length; i++) if (open[i]!.cost < open[best]!.cost) best = i;
      const { id, cost, route } = open.splice(best, 1)[0]!;
      if (done.has(id)) continue;
      done.add(id);
      const node = net.nodes.get(id)!;
      const forwards = NODES[node.type].passThrough;
      if (id !== from && !forwards) {
        result.set(id, route);
        continue;
      }
      for (const { edge, to } of net.adjacency.get(id) ?? []) {
        if (done.has(to) || blocked.includes(edge) || isolated.includes(to)) continue;
        const isFirewall = net.nodes.get(to)!.type === "firewall";
        open.push({
          id: to,
          cost: cost + edgeCost(net, edge) + (isFirewall ? firewallCost : 0),
          route: {
            edges: [...route.edges, edge],
            firewalls: isFirewall ? [...route.firewalls, to] : route.firewalls,
            nodes: [...route.nodes, to],
          },
        });
      }
    }
  }
  return result;
}

/** A host answers the internet directly, or through one firewall when its service is published. */
export function isExposed(net: Network, id: string, route: Route): boolean {
  const spec = NODES[net.nodes.get(id)!.type];
  return route.firewalls.length === 0 || (route.firewalls.length === 1 && spec.published);
}

/** Whether a defense makes sense at a place in this network. */
export function canPlace(scenario: Pick<Scenario, "nodes" | "edges">, defense: DefenseId, at: string): boolean {
  const spec = DEFENSES[defense];
  if (spec.scope === "org") return at === ORG;
  if (spec.scope === "node") {
    const node = scenario.nodes.find((n) => n.id === at);
    return node !== undefined && (spec.fits?.includes(node.type) ?? false);
  }
  const edge = scenario.edges.find((e) => e.id === at);
  if (!edge) return false;
  const ends = [edge.source, edge.target].map((id) => scenario.nodes.find((n) => n.id === id)?.type);
  const touchesFirewall = ends.includes("firewall");
  return defense === "firewallRule" ? touchesFirewall : !touchesFirewall && !ends.includes("internet");
}

export function placementCost(placements: readonly Placement[]): number {
  return placements.reduce((sum, p) => sum + DEFENSES[p.defense].cost, 0);
}

export function samePlacement(a: Placement, b: Placement): boolean {
  return a.defense === b.defense && a.at === b.at;
}

/**
 * Groups of nodes that reach each other without crossing a firewall or a
 * segmented link. One foothold in a territory threatens all of it.
 */
export function territories(scenario: Pick<Scenario, "nodes" | "edges">, placements: readonly Placement[]): string[][] {
  const segmented = new Set(placements.filter((p) => p.defense === "segmentation").map((p) => p.at));
  const parent = new Map<string, string>();
  for (const n of scenario.nodes) if (n.type !== "internet" && n.type !== "firewall") parent.set(n.id, n.id);
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root)!;
    return root;
  };
  for (const e of scenario.edges) {
    if (segmented.has(e.id) || !parent.has(e.source) || !parent.has(e.target)) continue;
    parent.set(find(e.source), find(e.target));
  }
  const groups = new Map<string, string[]>();
  for (const id of parent.keys()) {
    const root = find(id);
    groups.set(root, [...(groups.get(root) ?? []), id]);
  }
  return [...groups.values()];
}
