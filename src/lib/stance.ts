import type { Stance } from "@/components/map/symbols";
import type { SimState } from "@/engine/types";

/**
 * What each node looks like. With `fog` the map shows only what alerts have
 * revealed, otherwise it shows where the attacker really is.
 */
export function stancesOf(state: SimState, fog: boolean): Map<string, Stance> {
  const stances = new Map<string, Stance>();
  const reconnected = new Map<string, number>();
  for (const e of state.events) {
    if (e.kind === "response" && e.action.type === "reconnect") reconnected.set(e.action.node, e.time);
  }
  for (const alert of state.alerts) {
    // An alert from before a cleanup says nothing about the node now.
    if (alert.status === "dismissed" || alert.time <= (reconnected.get(alert.node) ?? -1)) continue;
    if (alert.status !== "confirmed") {
      if (stances.get(alert.node) !== "hostile") stances.set(alert.node, "suspect");
    } else if (fog) stances.set(alert.node, "hostile");
  }
  if (!fog) for (const f of state.footholds) if (f.active) stances.set(f.node, "hostile");
  for (const id of state.isolated) stances.set(id, "isolated");
  return stances;
}
