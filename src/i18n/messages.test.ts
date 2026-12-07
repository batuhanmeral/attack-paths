import { describe, expect, it } from "vitest";
import { buildPreset, PRESET_IDS } from "@/engine/presets";
import { ROUTINE_LOG_VARIANTS } from "@/engine/simulation";
import { DEFENSE_IDS, NODE_TYPES, OUTCOMES, PROFILE_IDS, TACTICS, TECHNIQUE_IDS } from "@/engine/types";
import { LOCALES, MESSAGES } from "./messages";

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ""): Map<string, string> {
  const flat = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === "string") flat.set(prefix + key, value);
    else for (const [k, v] of flatten(value, `${prefix}${key}.`)) flat.set(k, v);
  }
  return flat;
}

/** Names of the ICU arguments in a message. */
const argumentsOf = (text: string) => [...new Set([...text.matchAll(/\{(\w+)(?=[,}])/g)].map((m) => m[1]))].sort();

describe("messages", () => {
  const [tr, en] = LOCALES.map((locale) => flatten(MESSAGES[locale] as unknown as Tree)) as [Map<string, string>, Map<string, string>];

  it("have the same keys and arguments in both languages", () => {
    expect([...en.keys()].sort()).toEqual([...tr.keys()].sort());
    for (const [key, text] of tr) expect([key, argumentsOf(en.get(key)!)]).toEqual([key, argumentsOf(text)]);
  });

  it("are never empty and use no long dashes", () => {
    for (const text of [...tr.values(), ...en.values()]) {
      expect(text.trim()).not.toBe("");
      expect(text).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it.each(LOCALES)("cover every id of the engine in %s", (locale) => {
    const m = MESSAGES[locale];
    const keys = (group: object) => Object.keys(group).sort();
    expect(keys(m.node)).toEqual([...NODE_TYPES].sort());
    expect(keys(m.defense)).toEqual([...DEFENSE_IDS].sort());
    expect(keys(m.profile)).toEqual([...PROFILE_IDS].sort());
    expect(keys(m.tactic)).toEqual([...TACTICS].sort());
    expect(keys(m.outcome)).toEqual([...OUTCOMES].sort());
    expect(keys(m.technique)).toEqual(TECHNIQUE_IDS.map((id) => id.replace(".", "_")).sort());
    expect(keys(m.routineLog)).toHaveLength(ROUTINE_LOG_VARIANTS);
    expect(keys(m.preset)).toEqual([...PRESET_IDS].sort());
    for (const id of PRESET_IDS) {
      for (const node of buildPreset(id).nodes) expect(m.nodeLabel).toHaveProperty(node.labelKey!);
    }
  });
});
