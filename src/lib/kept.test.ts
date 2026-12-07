import { describe, expect, it } from "vitest";
import { buildPreset } from "@/engine/presets";
import type { SharedDocument } from "@/engine/scenario";
import { keep, MAX_KEPT, mergeKept } from "./kept";

const doc = (name: string): SharedDocument => ({ scenario: { ...buildPreset("shop"), name } });
const names = (docs: SharedDocument[]) => docs.map((d) => d.scenario.name);

describe("kept networks", () => {
  it("are listed once, newest first, up to a limit", () => {
    let kept: SharedDocument[] = [];
    for (let i = 0; i < MAX_KEPT + 2; i++) kept = keep(kept, doc(`N${i}`));
    kept = keep(kept, doc("N5"));
    expect(kept).toHaveLength(MAX_KEPT);
    expect(names(kept).slice(0, 2)).toEqual(["N5", `N${MAX_KEPT + 1}`]);
    expect(new Set(names(kept)).size).toBe(MAX_KEPT);
  });

  it("survive what another tab stored", () => {
    expect(names(mergeKept([doc("Here"), doc("Both")], [doc("There"), doc("Both")]))).toEqual(["Here", "Both", "There"]);
  });
});
