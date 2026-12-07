import { describe, expect, it } from "vitest";
import { buildPreset } from "../presets";
import { deriveSeed } from "../rng";
import { accountOf, cleaningEnds, cloneState, createSimulation, intervene, replay, runToEnd, step, type Simulation } from "../simulation";
import type { AttemptEvent, Intervention, SimState, TimedIntervention } from "../types";

const shop = buildPreset("shop");
const hospital = buildPreset("hospital");
const start = (seed: number, autopilot = false) => createSimulation(shop, { loadout: "A", seed, autopilot });

/** Steps until the attacker holds a host, trying seeds until one gets that far. */
function withFoothold(autopilot = false): Simulation {
  for (let i = 0; i < 50; i++) {
    const sim = start(deriveSeed(5, i), autopilot);
    while (sim.state.footholds.length === 0 && step(sim));
    if (!sim.state.outcome) return sim;
  }
  throw new Error("no seed reached a foothold");
}

const attempts = (state: SimState) => state.events.filter((e): e is AttemptEvent => e.kind === "attempt");

describe("determinism", () => {
  it("gives the same run for the same seed and a different one for another", () => {
    const run = (seed: number) => runToEnd(start(seed, true));
    expect(run(42)).toEqual(run(42));
    expect(run(42).events).not.toEqual(run(43).events);
  });

  it("gives the same run for the same seed and interventions", () => {
    const interventions: TimedIntervention[] = [];
    const live = start(77);
    const plan: [number, Intervention][] = [
      [6, { type: "isolate", node: "ws1" }],
      [6, { type: "disableAccount", account: "user:ws2" }],
      [14, { type: "reconnect", node: "ws1" }],
      [20, { type: "blockEdge", edge: "l_fw_vpn" }],
    ];
    do {
      for (const [at, action] of plan) {
        if (at === live.state.steps && intervene(live, action)) interventions.push({ step: at, action });
      }
    } while (step(live));
    expect(interventions.length).toBeGreaterThan(1);
    expect(replay(start(77), interventions).state).toEqual(live.state);
  });

  it("continues from a snapshot exactly like the original", () => {
    const sim = start(9);
    for (let i = 0; i < 8; i++) step(sim);
    const snapshot = cloneState(sim.state);
    const frozen = structuredClone(snapshot);
    const original = runToEnd(sim);
    expect(snapshot).toEqual(frozen);
    expect(runToEnd({ net: sim.net, state: snapshot })).toEqual(original);
  });

  it("does not let false alarms change the attacker", () => {
    // Every sensor raises the false alarm rate, so only the noise stream may differ.
    const quiet = start(3).state;
    const noisy = createSimulation(shop, { loadout: "B", seed: 3, autopilot: false }).state;
    expect(noisy.rng.attacker).toBe(quiet.rng.attacker);
    expect(noisy.rng.outcome).toBe(quiet.rng.outcome);
  });
});

describe("run structure", () => {
  it("always ends, with time moving forward and rolls matching results", () => {
    for (let i = 0; i < 60; i++) {
      const state = runToEnd(createSimulation(hospital, { loadout: "B", seed: deriveSeed(1, i), autopilot: true }));
      expect(state.outcome).not.toBeNull();
      expect(state.events.at(-1)?.kind).toBe("end");
      state.events.forEach((e, k) => {
        if (k > 0) expect(e.time).toBeGreaterThanOrEqual(state.events[k - 1]!.time);
      });
      for (const e of attempts(state)) {
        expect(e.success).toBe(e.roll < e.p);
        expect(e.detected).toBe(e.detectRoll < e.detectP);
      }
    }
  });

  it("breaches only at a crown node", () => {
    let breaches = 0;
    for (let i = 0; i < 40; i++) {
      const state = runToEnd(start(deriveSeed(2, i), true));
      if (state.outcome !== "breach") continue;
      breaches++;
      expect(state.target).toBe("db");
    }
    expect(breaches).toBeGreaterThan(0);
  });

  it("starts the insider on a workstation", () => {
    const { state } = createSimulation(buildPreset("factory"), { loadout: "A", autopilot: false });
    expect(state.footholds).toHaveLength(1);
    expect(["ws1", "ws2", "hmi"]).toContain(state.footholds[0]!.node);
  });

  it("ends quietly when there is nothing to attack", () => {
    const state = runToEnd(createSimulation(buildPreset("blank"), { loadout: "A", autopilot: true }));
    expect(state.outcome).toBe("repelled");
  });
});

describe("SOC on autopilot", () => {
  /** A confirmed alert about a login with `account`, as the SOC would handle it. */
  function confirmLogin(sim: Simulation, account: string) {
    sim.state.alerts.push({ id: sim.state.alerts.length, time: sim.state.clock, technique: "T1133", node: "vpn", account, genuine: true, severity: "high", confidence: 90, status: "open" });
    const id = sim.state.alerts.length - 1;
    for (let i = 0; i < 60 && sim.state.alerts[id]!.status !== "confirmed"; i++) {
      sim.state.alerts[id]!.status = "open";
      sim.state.queue = [{ at: sim.state.clock, seq: sim.state.nextSeq++, kind: "verdict", alert: id, by: "soc" }];
      step(sim);
    }
    expect(sim.state.alerts[id]!.status).toBe("confirmed");
  }

  it("enables an account again even if there was no host to isolate", () => {
    const sim = start(6, true);
    confirmLogin(sim, "user:ws1");
    expect(sim.state.disabledAccounts).toEqual(["user:ws1"]);
    expect(sim.state.isolated).toEqual([]);
    step(sim);
    expect(sim.state.disabledAccounts).toEqual([]);
  });

  it("leaves what the user decided alone", () => {
    const sim = start(6, true);
    intervene(sim, { type: "disableAccount", account: "user:ws1" });
    confirmLogin(sim, "user:ws1");
    expect(sim.state.queue.some((item) => item.kind === "restoreAccount")).toBe(false);

    const other = start(6, true);
    confirmLogin(other, "user:ws1");
    intervene(other, { type: "enableAccount", account: "user:ws1" });
    intervene(other, { type: "disableAccount", account: "user:ws1" });
    expect(other.state.queue.some((item) => item.kind === "restoreAccount")).toBe(false);
  });
});

describe("interventions", () => {
  it("isolating a held host throws the attacker out and counts as detection", () => {
    const sim = withFoothold();
    const node = sim.state.footholds[0]!.node;
    expect(sim.state.detectedAt).toBeNull();
    expect(intervene(sim, { type: "isolate", node })).toBe(true);
    expect(sim.state.footholds[0]!.active).toBe(false);
    expect(sim.state.evictions).toBe(1);
    expect(sim.state.detectedAt).toBe(sim.state.clock);
  });

  it("marks isolating a clean host as unjustified and charges the outage", () => {
    const sim = start(11);
    intervene(sim, { type: "isolate", node: "ad" });
    expect(sim.state.events.at(-1)).toMatchObject({ kind: "response", justified: false });
    step(sim);
    step(sim);
    expect(sim.state.disruption).toBeGreaterThan(0);
  });

  it("aborts a step whose target was isolated meanwhile", () => {
    const sim = withFoothold();
    while (sim.state.current && sim.state.current.from !== sim.state.current.to) {
      if (sim.state.current.to !== "net") break;
      step(sim);
    }
    const current = sim.state.current!;
    intervene(sim, { type: "isolate", node: current.to });
    while (sim.state.current && step(sim));
    expect(sim.state.events.some((e) => e.kind === "aborted" && e.reason === "isolated")).toBe(true);
  });

  it("keeps persistent intruders after a cleanup and wipes the others", () => {
    for (const persistent of [true, false]) {
      const sim = withFoothold();
      const foothold = sim.state.footholds[0]!;
      foothold.persistent = persistent;
      intervene(sim, { type: "isolate", node: foothold.node });
      sim.state.clock = cleaningEnds(sim.net, sim.state, foothold.node);
      intervene(sim, { type: "reconnect", node: foothold.node });
      expect(sim.state.footholds.some((f) => f.node === foothold.node && f.active)).toBe(persistent);
    }
  });

  it("brings the intruder back when a host is reconnected before the cleanup ends, without counting it twice", () => {
    const sim = withFoothold();
    const { node } = sim.state.footholds[0]!;
    intervene(sim, { type: "isolate", node });
    intervene(sim, { type: "reconnect", node });
    expect(sim.state.footholds[0]).toMatchObject({ node, active: true });
    intervene(sim, { type: "isolate", node });
    expect(sim.state.evictions).toBe(1);
    expect(sim.state.outcome).toBeNull();
  });

  it("does not offer steps that could only win a disabled account", () => {
    const sim = withFoothold();
    sim.state.footholds = [{ node: "ad", privilege: "admin", persistent: true, active: true, dumped: true, collected: false }];
    intervene(sim, { type: "disableAccount", account: "domain-admin" });
    const planned = sim.state.current?.technique;
    let first = true;
    while (step(sim)) {
      const technique = sim.state.current?.technique;
      if (!first || technique !== planned) expect(["T1003.006", "T1558"]).not.toContain(technique);
      first = false;
    }
  });

  it("takes a disabled account away from the attacker for good", () => {
    const sim = withFoothold();
    const account = accountOf(sim.net, "ws1");
    sim.state.accounts.push(account);
    intervene(sim, { type: "disableAccount", account });
    intervene(sim, { type: "enableAccount", account });
    expect(sim.state.accounts).not.toContain(account);
  });

  it("stops every intrusion when the internet link is cut at the start", () => {
    for (let i = 0; i < 20; i++) {
      const sim = start(deriveSeed(8, i));
      intervene(sim, { type: "blockEdge", edge: "l_net_fw" });
      expect(runToEnd(sim).footholds).toEqual([]);
    }
  });

  it("reveals the truth about an investigated alert and rejects repeats", () => {
    const sim = start(21);
    while (sim.state.alerts.length === 0 && step(sim));
    const alert = sim.state.alerts[0]!;
    expect(intervene(sim, { type: "investigate", alert: alert.id })).toBe(true);
    expect(intervene(sim, { type: "investigate", alert: alert.id })).toBe(false);
    while (sim.state.alerts[0]!.status === "investigating" && step(sim));
    expect(sim.state.alerts[0]!.status).toBe(alert.genuine ? "confirmed" : "dismissed");
  });

  it("ignores unknown targets and anything after the end", () => {
    const sim = start(4);
    expect(intervene(sim, { type: "isolate", node: "nope" })).toBe(false);
    expect(intervene(sim, { type: "isolate", node: "net" })).toBe(false);
    expect(intervene(sim, { type: "unblockEdge", edge: "l_net_fw" })).toBe(false);
    runToEnd(sim);
    expect(intervene(sim, { type: "isolate", node: "ws1" })).toBe(false);
  });
});
