import { beforeEach, describe, expect, it } from "vitest";
import { buildPreset } from "@/engine/presets";
import { parseDocument, serializeDocument } from "@/engine/scenario";
import { updateNode } from "@/lib/network-edit";
import { documentOf, sharedDocumentOf, useApp } from "./app";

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

describe("what is shared", () => {
  beforeEach(() => {
    useApp.setState(initial, true);
    app().setView("exercise");
    app().intervene({ type: "isolate", node: "ws1" });
    app().setView("build");
  });

  it("is the exercise of the chosen loadout, never of the other one", () => {
    expect(sharedDocumentOf(app()).exercise).toMatchObject({ loadout: "A", interventions: [{}] });
    app().setLoadout("B");
    expect(sharedDocumentOf(app())).toEqual({ scenario: app().scenario });
    // The saved session still has it, or a reload would lose it.
    expect(documentOf(app()).exercise).toMatchObject({ loadout: "A" });

    app().setView("exercise");
    expect(sharedDocumentOf(app()).exercise).toMatchObject({ loadout: "B", interventions: [] });
    app().setView("build");
    app().setLoadout("A");
    expect(sharedDocumentOf(app()).exercise).toMatchObject({ loadout: "A", interventions: [{}] });
  });

  it("has no exercise when it is left out or no longer fits the network", () => {
    expect(sharedDocumentOf(app(), false)).toEqual({ scenario: app().scenario });
    app().setPlacements("A", []);
    expect(sharedDocumentOf(app()).exercise).toBeUndefined();
  });
});

describe("shared links", () => {
  const link = (name: string) => ({ scenario: { ...buildPreset("shop"), name } });
  const rename = (name: string) => app().edit((s) => ({ ...s, name }));
  const keptNames = () => app().kept.map((k) => k.scenario.name);

  beforeEach(() => useApp.setState(initial, true));

  it("keep the network they replace and give it back", () => {
    rename("Mine");
    app().openShared(link("Link"));
    expect(app().scenario.name).toBe("Link");
    expect(app().notice?.key).toBe("openedKept");
    expect(keptNames()).toEqual(["Mine"]);

    app().reopenKept(app().notice!.kept!);
    expect(app().scenario.name).toBe("Mine");
    app().undo();
    expect(app().scenario.name).toBe("Link");
    expect(keptNames()).toEqual(["Mine"]);
  });

  it("keep the decisions of the loadout that is not on screen", () => {
    app().openShared(link("Link"));
    app().setView("exercise");
    app().intervene({ type: "isolate", node: "ws1" });
    app().setLoadout("B");
    app().openShared(link("Another"));
    expect(keptNames()).toEqual(["Link"]);
    expect(app().kept[0]!.exercise).toMatchObject({ loadout: "A", interventions: [{}] });
  });

  it("do not push out own work, however many are opened", () => {
    rename("Mine");
    for (let i = 0; i < 9; i++) app().openShared(link(`Link ${i}`));
    expect(keptNames()).toEqual(["Mine"]);
  });

  it("are kept as own work once they are changed", () => {
    rename("Mine");
    app().openShared(link("Link"));
    rename("Link, changed");
    app().openShared(link("Another"));
    expect(keptNames()).toEqual(["Link, changed", "Mine"]);
    app().reopenKept(app().kept[1]!);
    expect(keptNames()).toEqual(["Link, changed", "Mine"]);
  });

  it("are kept once the user responds to the attack", () => {
    app().openShared(link("Link"));
    app().setView("exercise");
    app().intervene({ type: "isolate", node: "ws1" });
    app().openShared(link("Another"));
    expect(keptNames()).toEqual(["Link"]);
    expect(app().kept[0]!.exercise!.interventions).toHaveLength(1);
  });

  it("do not replace responses with a copy that has none", () => {
    rename("Mine");
    app().setView("exercise");
    app().intervene({ type: "isolate", node: "ws1" });
    app().openShared({ scenario: structuredClone(app().scenario) });
    app().openShared(link("Link"));
    expect(keptNames()).toEqual(["Mine"]);
    expect(app().kept[0]!.exercise!.interventions).toHaveLength(1);
  });

  it("keep nothing when an untouched example was on screen", () => {
    app().openShared(link("Link"));
    expect(app().notice?.key).toBe("opened");
    expect(keptNames()).toEqual([]);

    // The same after a reload, which reads the keys in another order.
    const { scenario } = parseDocument(serializeDocument({ scenario: buildPreset("agency") }));
    useApp.setState({ scenario, shared: null });
    app().openShared(link("Link"));
    expect(keptNames()).toEqual([]);
  });

  it("to the network on screen leave it the user's own", () => {
    rename("Mine");
    app().openShared({ scenario: structuredClone(app().scenario) });
    expect(keptNames()).toEqual([]);
    app().openShared(link("Link"));
    expect(keptNames()).toEqual(["Mine"]);
  });
});
