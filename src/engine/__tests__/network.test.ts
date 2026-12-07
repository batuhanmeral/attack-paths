import { describe, expect, it } from "vitest";
import { DEFENSES, TECHNIQUES } from "../catalog";
import { canPlace, compileNetwork, isExposed, routesFrom, territories } from "../network";
import { buildPreset } from "../presets";
import { detectionChance, explainAttempt, successChance, successP } from "../probability";
import { createSimulation, runToEnd } from "../simulation";
import { deriveSeed } from "../rng";
import { DEFENSE_IDS, ORG, type Action, type AttemptEvent, type Placement, type TechniqueId } from "../types";

const agency = buildPreset("agency");
const shop = buildPreset("shop");
const ministry = buildPreset("ministry");

describe("routes", () => {
  it("pass through switches and firewalls but not through hosts", () => {
    const net = compileNetwork(shop, []);
    const reach = routesFrom(net, "web", [], []);
    expect(reach.has("app")).toBe(true);
    expect(reach.has("db")).toBe(false);
    expect(reach.get("ad")?.firewalls).toEqual(["fw"]);
  });

  it("disappear when a link is blocked or a node is isolated", () => {
    const net = compileNetwork(shop, []);
    expect(routesFrom(net, "app", [], ["l_app_db"]).has("db")).toBe(false);
    expect(routesFrom(net, "web", ["app"], []).has("app")).toBe(false);
    expect(routesFrom(net, "web", ["web"], []).size).toBe(0);
  });

  it("expose only published services behind one firewall, and nothing behind two", () => {
    const exposed = (scenario: typeof shop) => {
      const net = compileNetwork(scenario, []);
      return [...routesFrom(net, "net", [], [])].filter(([id, r]) => isExposed(net, id, r)).map(([id]) => id).sort();
    };
    expect(exposed(shop)).toEqual(["vpn", "web"]);
    expect(exposed(ministry)).toEqual(["mail", "vpn", "web"]);
    const bare = { ...agency, nodes: agency.nodes.map((n) => (n.id === "fw" ? { ...n, type: "switch" as const } : n)) };
    expect(exposed(bare)).toContain("file");
  });
});

describe("exposure", () => {
  it("stays when a defense makes the open road the more expensive one", () => {
    const at = { label: "", x: 0, y: 0, crown: false };
    const scenario = {
      ...shop,
      nodes: [
        { ...at, id: "net", type: "internet" as const },
        { ...at, id: "sw", type: "switch" as const },
        { ...at, id: "fw", type: "firewall" as const },
        { ...at, id: "file", type: "file" as const, crown: true },
      ],
      edges: [
        { id: "a", source: "net", target: "sw" },
        { id: "b", source: "sw", target: "file" },
        { id: "c", source: "net", target: "fw" },
        { id: "d", source: "fw", target: "file" },
      ],
    };
    for (const placements of [[], [{ defense: "segmentation", at: "b" }]] as Placement[][]) {
      const net = compileNetwork(scenario, placements);
      const route = routesFrom(net, "net", [], []).get("file")!;
      expect(route.edges).toEqual(["a", "b"]);
      expect(isExposed(net, "file", route)).toBe(true);
    }
  });
});

describe("territories", () => {
  const groupOf = (placements: Placement[], id: string) => territories(shop, placements).find((g) => g.includes(id))!;

  it("split at a segmented link", () => {
    expect(groupOf([], "db")).toContain("ws1");
    const both = ["l_app_db", "l_ad_db"].map((at): Placement => ({ defense: "segmentation", at }));
    expect(groupOf(both, "db")).toEqual(["db"]);
  });

  it("stay whole while a bypass is open", () => {
    expect(groupOf([{ defense: "segmentation", at: "l_app_db" }], "db")).toContain("ws1");
  });
});

describe("placements", () => {
  it("accept only places where the defense makes sense", () => {
    expect(canPlace(shop, "waf", "web")).toBe(true);
    expect(canPlace(shop, "waf", "ws1")).toBe(false);
    expect(canPlace(shop, "soc", ORG)).toBe(true);
    expect(canPlace(shop, "soc", "web")).toBe(false);
    expect(canPlace(shop, "segmentation", "l_app_db")).toBe(true);
    expect(canPlace(shop, "segmentation", "l_net_fw")).toBe(false);
    expect(canPlace(shop, "firewallRule", "l_fw_web")).toBe(true);
    expect(canPlace(shop, "firewallRule", "l_app_db")).toBe(false);
    expect(canPlace(shop, "patch", "missing")).toBe(false);
  });
});

describe("probabilities", () => {
  /** An action that runs through the place where a defense sits. */
  const probe = (technique: TechniqueId): Action => ({
    technique,
    from: "ws1",
    to: "app",
    edges: ["l_sw_app"],
    firewalls: ["fw"],
    account: "user:ws1",
  });

  it.each(DEFENSE_IDS)("%s weakens or notices every technique it claims to", (defense) => {
    const spec = DEFENSES[defense];
    const at = spec.scope === "org" ? ORG : spec.scope === "edge" ? "l_sw_app" : "app";
    const plain = compileNetwork(shop, []);
    // Bypasses canPlace on purpose: the arithmetic must hold wherever the defense sits.
    const defended = compileNetwork(shop, [{ defense, at }]);
    const { state } = createSimulation(shop, { loadout: [], autopilot: false });
    for (const technique of Object.keys(TECHNIQUES) as TechniqueId[]) {
      const action = { ...probe(technique) };
      if (["T1071", "T1041", "T1567"].includes(technique)) Object.assign(action, { from: "app", to: "net" });
      const before = successChance(plain, state, action).p;
      const after = successChance(defended, state, action).p;
      if (spec.prevents[technique] !== undefined) expect(after).toBeLessThan(before);
      else expect(after).toBe(before);
      expect(successP(defended, state, action)).toBeCloseTo(after, 12);
      const seen = detectionChance(defended, state, action).p - detectionChance(plain, state, action).p;
      if (spec.detects[technique] !== undefined) expect(seen).toBeGreaterThan(0);
      else expect(seen).toBe(0);
    }
  });

  it("ignores EDR and logs on a host whose sensors were disabled", () => {
    const net = compileNetwork(shop, [{ defense: "edr", at: "app" }]);
    const { state } = createSimulation(shop, { loadout: [], autopilot: false });
    const watched = successChance(net, state, probe("T1210")).p;
    state.sensorsDown.push("app");
    expect(successChance(net, state, probe("T1210")).p).toBeGreaterThan(watched);
  });

  it("names a defense as decisive only if the same roll succeeds without it", () => {
    let blocked = 0;
    for (let i = 0; i < 30; i++) {
      const state = runToEnd(createSimulation(shop, { loadout: "B", seed: deriveSeed(4, i), autopilot: true }));
      for (const event of state.events.filter((e): e is AttemptEvent => e.kind === "attempt")) {
        const why = explainAttempt(event);
        if (event.success) expect(why.decisive).toEqual([]);
        for (const factor of why.decisive) {
          blocked++;
          expect(event.roll).toBeGreaterThanOrEqual(event.p);
          expect(event.roll).toBeLessThan(why.undefended);
          expect(factor.multiplier).toBeLessThan(1);
        }
        expect([why.decisive.length > 0, why.combined, why.luck, event.success].filter(Boolean)).toHaveLength(1);
      }
    }
    expect(blocked).toBeGreaterThan(10);
  });
});
