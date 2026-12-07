import { describe, expect, it } from "vitest";
import { buildPreset } from "@/engine/presets";
import { LIMITS, parseDocument, serializeDocument } from "@/engine/scenario";
import type { Scenario } from "@/engine/types";
import { addNode, canConnect, connect, findProblem, removeItems, updateNode } from "./network-edit";

const shop = buildPreset("shop");
const valid = (scenario: Scenario) => expect(() => parseDocument(serializeDocument({ scenario }))).not.toThrow();

describe("network edits", () => {
  it("builds a valid network from the empty map", () => {
    let s = buildPreset("blank");
    expect(findProblem(s)).toBe("noHosts");
    const ws = addNode(s, "workstation", "PC", 10.4, 20.6)!;
    s = connect(ws.scenario, "fw", ws.id);
    expect(findProblem(s)).toBe("noTarget");
    const db = addNode(s, "database", "x".repeat(99), 0, 0)!;
    s = connect(db.scenario, ws.id, db.id);
    expect(findProblem(s)).toBeNull();
    expect(new Set([...s.nodes, ...s.edges].map((i) => i.id)).size).toBe(s.nodes.length + s.edges.length);
    valid(s);
  });

  it("removes links and defenses together with a node", () => {
    const s = removeItems(shop, ["db"]);
    expect(s.edges.some((e) => e.source === "db" || e.target === "db")).toBe(false);
    expect(s.loadouts.B.some((p) => p.at === "db" || p.at === "l_app_db")).toBe(false);
    expect(findProblem(s)).toBe("noTarget");
    valid(s);
  });

  it("refuses a second internet, duplicate links and links to itself", () => {
    expect(addNode(shop, "internet", "", 0, 0)).toBeNull();
    expect(canConnect(shop, "app", "web")).toBe(false);
    expect(canConnect(shop, "web", "web")).toBe(false);
    expect(connect(shop, "app", "web")).toBe(shop);
  });

  it("stops at the node limit", () => {
    let s: Scenario = buildPreset("blank");
    for (;;) {
      const next = addNode(s, "workstation", "", 0, 0);
      if (!next) break;
      s = next.scenario;
    }
    expect(s.nodes).toHaveLength(LIMITS.nodes);
    valid(s);
  });

  it("needs an internet node, for an insider too", () => {
    const offline = removeItems(shop, ["net"]);
    expect(findProblem(offline)).toBe("noInternet");
    expect(findProblem({ ...offline, profile: "insider" })).toBe("noInternet");
    expect(findProblem(updateNode(shop, "db", { crown: false }))).toBe("noTarget");
  });
});
