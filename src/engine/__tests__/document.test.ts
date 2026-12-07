import { describe, expect, it } from "vitest";
import { decodeDocument, encodeDocument, MAX_JSON_BYTES } from "../codec";
import { buildPreset, PRESET_IDS } from "../presets";
import { LIMITS, parseDocument, type SharedDocument } from "../scenario";
import type { Scenario } from "../types";

const shop = buildPreset("shop");
const exercise: SharedDocument["exercise"] = {
  loadout: "A",
  seed: 5,
  autopilot: false,
  interventions: [{ step: 3, action: { type: "isolate", node: "ws1" } }],
};

describe("share links", () => {
  it.each(PRESET_IDS)("round-trip preset %s", async (id) => {
    const doc: SharedDocument = { scenario: { ...buildPreset(id), name: "Şirket ağı ğüıİ" }, exercise };
    const text = await encodeDocument(doc);
    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(text.length).toBeLessThan(2500);
    expect(await decodeDocument(text)).toEqual(doc);
  });

  it("rejects damaged text", async () => {
    await expect(decodeDocument("not a link!")).rejects.toMatchObject({ reason: "syntax" });
    await expect(decodeDocument("AAAA")).rejects.toMatchObject({ reason: "syntax" });
  });

  it("stops unpacking a decompression bomb", async () => {
    const stream = new Blob([new Uint8Array(MAX_JSON_BYTES * 8)]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    const packed = Buffer.from(await new Response(stream).arrayBuffer()).toString("base64url");
    await expect(decodeDocument(packed)).rejects.toMatchObject({ reason: "size" });
  });
});

describe("validation", () => {
  const parse = (scenario: unknown) => () => parseDocument(JSON.stringify({ scenario }));
  const broken: [string, Partial<Scenario> | object][] = [
    ["a link to a missing node", { edges: [{ id: "e", source: "net", target: "ghost" }] }],
    ["duplicate ids", { nodes: [shop.nodes[0]!, shop.nodes[0]!], edges: [], loadouts: { A: [], B: [] } }],
    ["a defense that does not fit", { loadouts: { A: [{ defense: "waf", at: "ws1" }], B: [] } }],
    ["the same defense twice", { loadouts: { A: [{ defense: "waf", at: "web" }, { defense: "waf", at: "web" }], B: [] } }],
    ["an unknown profile", { profile: "alien" }],
    ["a target on the internet node", { nodes: shop.nodes.map((n) => ({ ...n, crown: n.id === "net" })) }],
    ["too many nodes", { nodes: Array.from({ length: LIMITS.nodes + 1 }, (_, i) => ({ ...shop.nodes[2]!, id: `n${i}` })) }],
    ["a newer version", { version: 2 }],
    ["an unknown scenario name", { nameKey: "constructor" }],
    ["an unknown node name", { nodes: shop.nodes.map((n) => ({ ...n, labelKey: "constructor" })) }],
  ];

  it.each(broken)("rejects %s", (_name, change) => {
    expect(parse({ ...shop, ...change })).toThrow(expect.objectContaining({ reason: "schema" }));
  });

  it("rejects text that is not JSON", () => {
    expect(() => parseDocument("{")).toThrow(expect.objectContaining({ reason: "syntax" }));
  });
});
