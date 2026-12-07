import { describe, expect, it } from "vitest";
import { buildPreset } from "@/engine/presets";
import type { Exercise } from "@/engine/scenario";
import { createSimulation, replay } from "@/engine/simulation";
import { currentFrame, isOver, markOf, moveTo, moveToEnd, respond, startRecording } from "./exercise";

const shop = buildPreset("shop");
const exercise: Exercise = { loadout: "A", seed: 31, autopilot: false, interventions: [] };

describe("recording", () => {
  it("returns to the same frame after a rewind", () => {
    const later = moveTo(startRecording(shop, exercise), 12);
    const back = moveTo(later, 4);
    expect(back.cursor).toBe(4);
    expect(currentFrame(moveTo(back, 12))).toBe(currentFrame(later));
  });

  it("branches when the user responds in the past, and the branch replays from its interventions", () => {
    const later = moveTo(startRecording(shop, exercise), 15);
    const first = respond(moveTo(later, 10), { type: "disableAccount", account: "user:ws1" })!;
    const branch = respond(moveTo(first, 5), { type: "blockEdge", edge: "l_fw_vpn" })!;
    expect(branch.frames).toHaveLength(6);
    expect(branch.interventions).toEqual([{ step: 5, action: { type: "blockEdge", edge: "l_fw_vpn" } }]);

    const end = moveToEnd(branch);
    expect(isOver(end)).toBe(true);
    const sim = createSimulation(shop, { loadout: "A", seed: 31, autopilot: false });
    expect(currentFrame(end)).toEqual(replay(sim, branch.interventions).state);
    expect(currentFrame(moveToEnd(startRecording(shop, { ...exercise, interventions: branch.interventions })))).toEqual(
      currentFrame(end),
    );
  });

  it("does not record a response that has no effect", () => {
    expect(respond(startRecording(shop, exercise), { type: "reconnect", node: "ws1" })).toBeNull();
  });

  it("never moves outside the recording", () => {
    const end = moveToEnd(startRecording(shop, exercise));
    expect(moveTo(end, end.frames.length + 10).cursor).toBe(end.frames.length - 1);
    expect(moveTo(end, -3).cursor).toBe(0);
  });

  it("does not give attack steps away on the timeline in SOC view", () => {
    const { frames } = moveToEnd(startRecording(shop, exercise));
    const marks = (fog: boolean) => frames.slice(1).map((frame, i) => markOf(frame, frames[i], fog));
    expect(marks(false)).toContain("failed");
    expect(new Set(marks(true))).toEqual(new Set(["alert", "none"]));
    expect(marks(true).filter((m) => m === "alert")).toHaveLength(marks(false).filter((m) => m === "alert").length);
  });
});
