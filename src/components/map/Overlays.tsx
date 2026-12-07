"use client";

import { ViewportPortal } from "@xyflow/react";
import type { Action, NetNode, Scenario, SimState } from "@/engine/types";
import { centerOf, routeNodes, smoothPath, territoryPath, trimEnd, type Point } from "./geometry";
import type { Stance } from "./symbols";

const LAYER = "pointer-events-none absolute top-0 left-0 overflow-visible";

/** Shaded areas of machines that reach each other without crossing a defense. */
export function Territories({ groups, nodes, stances }: { groups: string[][]; nodes: Map<string, NetNode>; stances: Map<string, Stance> | null }) {
  return (
    <ViewportPortal>
      <svg className={LAYER} style={{ zIndex: -1 }} width={1} height={1} aria-hidden>
        {groups.map((group) => {
          const lost = group.some((id) => stances?.get(id) === "hostile");
          const color = lost ? "var(--color-hostile)" : "var(--color-friend)";
          const d = territoryPath(group.map((id) => nodes.get(id)!));
          return (
            <g key={group[0]} strokeLinejoin="round">
              <path d={d} fill={color} stroke={color} strokeWidth={34} opacity={0.42} />
              <path d={d} fill="var(--color-map)" stroke="var(--color-map)" strokeWidth={31} />
              <path d={d} fill={color} stroke={color} strokeWidth={31} opacity={0.13} />
            </g>
          );
        })}
      </svg>
    </ViewportPortal>
  );
}

function Arrow({ points, kind }: { points: Point[]; kind: "held" | "latest" | "failed" | "moving" }) {
  const trimmed = trimEnd(points, 46);
  const end = trimmed.at(-1)!;
  const before = trimmed.at(-2) ?? end;
  const angle = (Math.atan2(end.y - before.y, end.x - before.x) * 180) / Math.PI;
  const path = smoothPath(trimmed);
  const failed = kind === "failed";
  return (
    <g opacity={kind === "held" ? 0.6 : 1} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={path} stroke="var(--color-raised)" strokeWidth={kind === "held" ? 7 : 9} opacity={0.85} />
      <path
        d={path}
        stroke="var(--color-hostile)"
        strokeWidth={kind === "held" ? 4 : 5}
        strokeDasharray={kind === "moving" ? "14 14" : failed ? "2 9" : undefined}
        className={kind === "moving" ? "attack-moving" : undefined}
      />
      <g transform={`translate(${end.x} ${end.y}) rotate(${angle})`} stroke="var(--color-hostile)">
        {failed ? (
          <path d="M-2-8l16 16M14-8l-16 16" strokeWidth={5} />
        ) : (
          <path d="M-3-11L15 0-3 11z" fill="var(--color-hostile)" stroke="var(--color-raised)" strokeWidth={2} />
        )}
      </g>
    </g>
  );
}

/** The attacker's advance: arrows it has won, the last attempt and the one under way. */
export function AttackOverlay({ state, scenario, nodes }: { state: SimState; scenario: Scenario; nodes: Map<string, NetNode> }) {
  const pointsOf = (action: Action) =>
    routeNodes(action.from, action.edges, scenario.edges).flatMap((id) => {
      const node = nodes.get(id);
      return node ? [centerOf(node)] : [];
    });
  const attempts = state.events.filter((e) => e.kind === "attempt");
  const last = attempts.at(-1);
  const held = new Map<string, Action>();
  for (const { action, success } of attempts) {
    if (success && action.edges.length > 0 && action !== last?.action) held.set(`${action.from}>${action.to}`, action);
  }
  const current = state.current;
  const still = current && current.edges.length === 0 ? nodes.get(current.to) : undefined;

  return (
    <ViewportPortal>
      <svg className={LAYER} style={{ zIndex: 5 }} width={1} height={1} aria-hidden>
        {[...held].map(([key, action]) => (
          <Arrow key={key} points={pointsOf(action)} kind="held" />
        ))}
        {last && last.action.edges.length > 0 && <Arrow points={pointsOf(last.action)} kind={last.success ? "latest" : "failed"} />}
        {current && current.edges.length > 0 && <Arrow points={pointsOf(current)} kind="moving" />}
        {still && (
          <circle
            className="attack-probing"
            cx={centerOf(still).x}
            cy={centerOf(still).y}
            r={44}
            fill="none"
            stroke="var(--color-hostile)"
            strokeWidth={4}
            strokeDasharray="10 8"
          />
        )}
      </svg>
    </ViewportPortal>
  );
}
