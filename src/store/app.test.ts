import { beforeEach, describe, expect, it } from "vitest";
import { updateNode } from "@/lib/network-edit";
import { useApp } from "./app";

const app = () => useApp.getState();
const initial = useApp.getState();

describe("exercise kept by the app", () => {
  beforeEach(() => {
    useApp.setState(initial, true);
    app().setView("exercise");
    app().finish();
  });
  const played = () => app().recording!.cursor;

  it("survives changes that do not affect it", () => {
    const steps = played();
    expect(steps).toBeGreaterThan(5);
    app().edit((s) => updateNode(s, "ws1", { x: 5, label: "Renamed" }));
    app().setPlacements("B", []);
    app().ensureRecording();
    expect(played()).toBe(steps);
    expect(app().recording!.scenario).toBe(app().scenario);
  });

  it("starts over when its own loadout or the network changes", () => {
    app().setPlacements("A", []);
    app().ensureRecording();
    expect(played()).toBe(0);
  });

  it("comes back after a look at the other loadout", () => {
    const steps = played();
    app().setLoadout("B");
    expect(app().recording).toMatchObject({ loadout: "B", cursor: 0 });
    app().setLoadout("A");
    expect(app().recording).toMatchObject({ loadout: "A", cursor: steps });
  });

  it("does not decide which loadout is open after a reload", () => {
    const { scenario, recording } = app();
    const { loadout, seed, autopilot, interventions } = recording!;
    app().openDocument({ scenario, exercise: { loadout, seed, autopilot, interventions } }, { view: "build", loadout: "B", cursor: 7 });
    expect(app().loadout).toBe("B");
    app().setLoadout("A");
    app().setView("report");
    expect(app().recording).toMatchObject({ loadout: "A", cursor: 7 });
  });
});
