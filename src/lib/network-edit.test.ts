import { describe, expect, it } from "vitest";
import { buildPreset } from "@/engine/presets";
import { LIMITS, parseDocument, serializeDocument } from "@/engine/scenario";
import type { Scenario } from "@/engine/types";
import { addNode, canConnect, connect, findProblem, moveNodes, removeItems, updateNode } from "./network-edit";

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

  it("keeps nodes inside the area that can be saved", () => {
    const max = LIMITS.coordinate;
    const added = addNode(shop, "workstation", "", max + 500, -max - 500)!;
    expect(added.scenario.nodes.at(-1)).toMatchObject({ x: max, y: -max });
    valid(added.scenario);

    const updated = updateNode(shop, "db", { x: -max - 1 });
    expect(updated.nodes.find((n) => n.id === "db")!.x).toBe(-max);
    valid(updated);

    const moved = moveNodes(shop, { db: { x: 10, y: max + 1 }, web: { x: -max - 1, y: 20 } });
    expect(moved.nodes.find((n) => n.id === "db")).toMatchObject({ x: 10, y: max });
    expect(moved.nodes.find((n) => n.id === "web")).toMatchObject({ x: -max, y: 20 });
    valid(moved);
  });

  it("changes nothing when a node is dropped where it was", () => {
    const { x, y } = shop.nodes.find((n) => n.id === "db")!;
    expect(moveNodes(shop, { db: { x, y } })).toBe(shop);
  });

  it("needs an internet node, for an insider too", () => {
    const offline = removeItems(shop, ["net"]);
    expect(findProblem(offline)).toBe("noInternet");
    expect(findProblem({ ...offline, profile: "insider" })).toBe("noInternet");
    expect(findProblem(updateNode(shop, "db", { crown: false }))).toBe("noTarget");
  });
});
